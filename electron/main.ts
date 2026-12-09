import {
  normalizeBaseUrl,
  canAsk,
  canAttachImage,
  usesSearchFast,
  citationUrl,
  GPT_SEARCH_MODEL,
  OPENAI_API_URL,
  resolveProtocol,
  readModels,
  selectTextModel,
} from "../shared/connection";
import {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  net,
  safeStorage,
  screen,
  session,
  shell,
  Menu,
  Tray,
  type NativeImage,
} from "electron";
import { readFile, writeFile, unlink, stat } from "node:fs/promises";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
} from "node:fs";
import { join, extname, basename, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { execFile, type ChildProcess } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import { Store } from "./store";
import { isAccent, isTheme } from "../shared/appearance";
import { analyze, questionKey, requiresFigure } from "../shared/engine";
import {
  ApiError,
  errorFrom,
  redact,
  RequestQueue,
  streamResponse,
  isConfigurationError,
} from "./ai";
import { Speech } from "./speech";
import { LocalOCR } from "./local-ocr";
import { parseNativeCaption, WindowsCaptions } from "./windows-captions";
import type { CaptureResult, Citation, Crop, Material, NativeCaptionRead, ScreenCaptureFallback, Settings, Snapshot } from "../shared/types";
import { validateImageAttachment } from "./image";
import { askCodex, checkCodexLogin } from "./codex";
import { copyVerified } from './clipboard';
import { needsOptionRecovery, normalizeOCRText, recoverOptionText } from "../shared/ocr";

app.setName("Interview Assistant");
const userDataPath =
  process.env.COPILOT_DATA_DIR || join(app.getPath("appData"), "Interview Copilot");
mkdirSync(userDataPath, { recursive: true });
app.setPath("userData", userDataPath);
const single = app.requestSingleInstanceLock();
if (!single) app.quit();
let win: BrowserWindow;
let store: Store;
let speech: Speech;
let localOCR: LocalOCR;
let shortcutRegistered = false;
let overlayShortcutsRegistered = false;
let screenGrant = "";
let paused = false;
let tray: Tray | undefined;
let quitting = false;
let exitShortcutRegistered = false;
let visibilityFallback = "";
let windowWasShown = false;
const requests = new RequestQueue();
const cache = new Map<string, { answer: string; time: number }>();
const recognitionChildren = new Set<ChildProcess>();
let captureEpoch = 0;
let lastScreenOCR: {
  epoch: number;
  frameKey: string;
  result: { text: string; language: string };
} | undefined;
const resource = (file: string) =>
  app.isPackaged
    ? join(process.resourcesPath, file)
    : join(app.getAppPath(), file);
const windowsCaptions = new WindowsCaptions(() => resource("native/meeting-captions.ps1"));
const keyFile = () => join(app.getPath("userData"), "api-key.enc");
function getKey() {
  if (!existsSync(keyFile())) return "";
  if (!safeStorage.isEncryptionAvailable())
    throw new Error("Windows 安全存储不可用");
  const value = safeStorage.decryptString(readFileSync(keyFile()));
  try {
    const record = JSON.parse(value);
    if (record.baseUrl !== store.settings().apiBaseUrl)
      throw new Error("连接地址已变化，请重新保存对应密钥");
    return record.key as string;
  } catch (error) {
    if (
      value.startsWith("sk-") &&
      store.settings().apiBaseUrl === "https://api.openai.com/v1"
    )
      return value;
    throw error;
  }
}
function saveConnection(key: string, baseUrl: string, settings: Partial<Settings>) {
  if (!safeStorage.isEncryptionAvailable())
    throw new Error("Windows 安全存储不可用，密钥未保存");
  const file = keyFile();
  const previousSettings = store.settings();
  const previous = existsSync(file) ? readFileSync(file) : undefined;
  writeFileSync(file + ".tmp", safeStorage.encryptString(JSON.stringify({ key, baseUrl })));
  renameSync(file + ".tmp", file);
  try {
    store.setSettings({ ...settings, apiBaseUrl: baseUrl });
  } catch (error) {
    if (previous) {
      writeFileSync(file + ".tmp", previous);
      renameSync(file + ".tmp", file);
    } else unlinkSync(file);
    store.setSettings(previousSettings);
    throw error;
  }
  cache.clear();
}
async function loadModels() {
  if (!existsSync(keyFile())) throw new Error("请先保存 API URL 和 Key");
  const key = getKey();
  const base = store.settings().apiBaseUrl;
  const candidates = [base];
  if (!new URL(base).pathname || new URL(base).pathname === "/")
    candidates.push(base + "/v1");
  for (const candidate of candidates) {
    const r = await net.fetch(candidate + "/models", {
      headers: key ? { Authorization: `Bearer ${key}` } : {},
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) {
      if (r.status === 404 && candidate !== candidates.at(-1)) continue;
      throw await errorFrom(r, key);
    }
    const models = readModels(await r.json());
    if (candidate !== base) {
      const file = keyFile();
      writeFileSync(
        file + ".tmp",
        safeStorage.encryptString(JSON.stringify({ key, baseUrl: candidate })),
      );
      renameSync(file + ".tmp", file);
      store.setSettings({ apiBaseUrl: candidate });
    }
    return models;
  }
  throw new Error("未发现兼容的模型列表");
}

function auth() {
  return {
    hasKey: existsSync(keyFile()),
    encrypted: safeStorage.isEncryptionAvailable(),
  };
}
function snapshot(): Snapshot {
  return {
    settings: store.settings(),
    materials: store.materials(),
    history: store.history(),
    dataPath: store.dir,
    version: app.getVersion(),
    shortcutRegistered,
    overlayShortcutsRegistered,
    auth: auth(),
    desktop: {
      trayAvailable: Boolean(tray && !tray.isDestroyed()),
      captureProtectionSupported: process.platform === "win32",
      captureProtectionApplied: Boolean(win && !win.isDestroyed() && win.isContentProtected()),
      visible: Boolean(win && !win.isDestroyed() && win.isVisible()),
      exitShortcutRegistered,
      visibilityFallback,
      windowWasShown,
    },
  };
}
function showMainWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.setIgnoreMouseEvents(false);
  if (store.settings().clickThrough) {
    store.setSettings({ clickThrough: false });
    win.webContents.send("control", "settings");
  }
  win.show();
  win.setSkipTaskbar(!(store.settings().showTaskbarIcon || Boolean(visibilityFallback)));
  win.focus();
  refreshTray();
}
function backgroundWindow() {
  if ((!tray || tray.isDestroyed()) && !shortcutRegistered)
    throw new Error("托盘和恢复快捷键均不可用，不能隐藏窗口。");
  win.hide();
  refreshTray();
}
function refreshTray() {
  if (!tray || tray.isDestroyed() || !win || win.isDestroyed()) return;
  tray.setToolTip(`${app.name} · ${paused ? "已暂停" : "运行中"}${win.isVisible() ? "" : " · 后台"}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "显示主界面", click: showMainWindow },
    { label: "后台运行（隐藏窗口）", click: backgroundWindow },
    { type: "separator" },
    { label: "暂停 / 恢复采集", click: () => win.webContents.send("control", "toggle-pause") },
    { label: "停止全部任务", click: () => win.webContents.send("control", "emergency-stop") },
    { type: "separator" },
    { label: `退出 ${app.name}`, click: () => app.quit() },
  ]));
}
function createTray() {
  if (tray && !tray.isDestroyed()) return;
  try {
    const icon = nativeImage.createFromPath(resource("native/tray.png"));
    if (icon.isEmpty()) return;
    tray = new Tray(icon.resize({ width: 32, height: 32 }));
    tray.on("double-click", showMainWindow);
    refreshTray();
  } catch {
    tray = undefined;
  }
}
function applyDesktopVisibility(settings: Settings) {
  visibilityFallback =
    !settings.showTrayIcon && (!shortcutRegistered || !exitShortcutRegistered)
      ? "恢复或退出快捷键被占用，已显示窗口及图标，避免无法找回程序。"
      : "";
  win.setSkipTaskbar(!(settings.showTaskbarIcon || Boolean(visibilityFallback)));
  if (settings.showTrayIcon || visibilityFallback) createTray();
  else {
    tray?.destroy();
    tray = undefined;
  }
}
function stop() {
  captureEpoch++;
  lastScreenOCR = undefined;
  requests.cancel();
  speech.stop();
  localOCR?.stop();
  screenGrant = "";
  for (const c of recognitionChildren) c.kill();
  recognitionChildren.clear();
  const captionStopped = windowsCaptions.stop();
  if (win && !win.isDestroyed()) {
    win.setIgnoreMouseEvents(false);
    if (store.settings().clickThrough)
      store.setSettings({ clickThrough: false });
    win.webContents.send("control", "stop");
  }
  return captionStopped;
}
function updateOverlay(patch: Partial<Settings>) {
  const before = store.settings();
  if (patch.clickThrough && !overlayShortcutsRegistered)
    throw new Error("恢复快捷键注册失败，不能启用鼠标穿透。");
  if (patch.overlay !== undefined && patch.overlay !== before.overlay) {
    patch.clickThrough = false;
    if (patch.overlay) {
      store.setValue("normalBounds", JSON.stringify(win.getBounds()));
      win.setMinimumSize(360, 180);
      win.setSize(680, 440);
    } else {
      win.setMinimumSize(
        before.compact ? 440 : 760,
        before.compact ? 420 : 620,
      );
      const b = JSON.parse(
        store.getValue("normalBounds") || '{"width":1120,"height":820}',
      );
      win.setSize(b.width, b.height);
    }
  }
  const next = { ...before, ...patch };
  if (!next.overlay) patch.clickThrough = false;
  win.setIgnoreMouseEvents(
    Boolean(next.overlay && (patch.clickThrough ?? next.clickThrough)),
    { forward: true },
  );
  win.setOpacity(next.overlay ? 1 : next.opacity);
  if (patch.captureProtection !== undefined) {
    if (process.platform !== "win32" && patch.captureProtection)
      throw new Error("当前平台不支持窗口捕获排除");
    win.setContentProtection(next.captureProtection);
    if (win.isContentProtected() !== next.captureProtection)
      throw new Error("系统没有应用窗口捕获排除设置，请先检查共享预览");
  }
}
function registerShortcut(accelerator: string) {
  const old = store.settings().shortcut;
  if (accelerator === old && globalShortcut.isRegistered(old)) return;
  let registered = false;
  try {
    registered = globalShortcut.register(accelerator, () => {
      if (win.isVisible()) {
        backgroundWindow();
      } else {
        showMainWindow();
      }
    });
  } catch {}
  if (!registered)
    throw new Error("快捷键无效或被其他程序占用，请换一个组合。");
  if (old !== accelerator) globalShortcut.unregister(old);
  shortcutRegistered = true;
}
function validateSettings(data: unknown): Partial<Settings> {
  const d = data as Record<string, unknown>;
  const out: Partial<Settings> = {};
  if (!d || typeof d !== "object") throw new Error("设置参数无效");
  if ("theme" in d) {
    if (!isTheme(d.theme)) throw new Error("界面主题无效");
    out.theme = d.theme;
  }
  if ("accent" in d) {
    if (!isAccent(d.accent)) throw new Error("强调色无效");
    out.accent = d.accent;
  }
  for (const field of [
    "alwaysOnTop",
    "compact",
    "saveHistory",
    "autoDetect",
    "cloudEnabled",
    "overlay",
    "clickThrough",
    "visionEnabled",
    "captureProtection",
    "closeToTray",
    "startInBackground",
    "showTaskbarIcon",
    "showTrayIcon",
  ] as const)
    if (field in d) {
      if (typeof d[field] !== "boolean") throw new Error("设置类型无效");
      out[field] = d[field] as boolean;
    }
  if ("overlayBackground" in d) {
    if (
      typeof d.overlayBackground !== "number" ||
      d.overlayBackground < 0 ||
      d.overlayBackground > 0.5
    )
      throw new Error("悬浮背景不透明度范围为 0%–50%");
    out.overlayBackground = d.overlayBackground;
  }
  if ("overlayText" in d) {
    if (d.overlayText !== "light" && d.overlayText !== "dark")
      throw new Error("文字配色无效");
    out.overlayText = d.overlayText;
  }
  if ("opacity" in d) {
    if (typeof d.opacity !== "number" || d.opacity < 0.35 || d.opacity > 1)
      throw new Error("透明度应为 35%–100%");
    out.opacity = d.opacity;
  }
  if ("mode" in d) {
    if (d.mode !== "interview" && d.mode !== "practice")
      throw new Error("模式无效");
    out.mode = d.mode;
  }
  if ("answerStyle" in d) {
    if (
      !["仅答案", "短答", "标准", "详细", "技术解释", "口语回答", "答案加解析"].includes(
        String(d.answerStyle),
      )
    )
      throw new Error("回答风格无效");
    out.answerStyle = d.answerStyle as Settings["answerStyle"];
  }
  if ("gptSearchFast" in d) {
    if (d.gptSearchFast !== false) throw new Error("请通过 GPT 搜索快答入口启用");
    out.gptSearchFast = false;
  }
  if ("apiProtocol" in d) {
    if (!["auto", "responses", "chat"].includes(String(d.apiProtocol)))
      throw new Error("接口协议无效");
    out.apiProtocol = d.apiProtocol as Settings["apiProtocol"];
  }
  if ("model" in d) {
    if (typeof d.model !== "string" || d.model.length > 150)
      throw new Error("模型无效");
    out.model = d.model.trim();
  }
  if ("shortcut" in d) {
    if (typeof d.shortcut !== "string" || d.shortcut.length > 100)
      throw new Error("快捷键无效");
    registerShortcut(d.shortcut);
    out.shortcut = d.shortcut;
  }
  return out;
}
async function sources() {
  const rows = await desktopCapturer.getSources({
    types: ["screen", "window"],
    thumbnailSize: { width: 400, height: 240 },
  });
  return rows
    .filter((s) => s.name !== app.name)
    .map((s) => ({
      id: s.id,
      name: s.name,
      thumbnail: s.thumbnail.toDataURL(),
      displayId: s.display_id,
    }));
}
function readTencentCaption(windowHandle?: string): Promise<NativeCaptionRead> {
  if (process.platform !== "win32") return Promise.resolve({ status: "text-unavailable" });
  const args = ["-NoProfile", "-NonInteractive", "-MTA", "-ExecutionPolicy", "Bypass", "-File",
    resource("native/meeting-captions.ps1"), "-Source", "tencent"];
  if (windowHandle) args.push("-WindowHandle", windowHandle);
  return new Promise((resolve, reject) => {
    const child = execFile("powershell.exe", args, {
      windowsHide: true, timeout: 4000, maxBuffer: 32000, encoding: "utf8",
    }, (error, stdout) => {
      recognitionChildren.delete(child);
      if (error) return reject(new Error("字幕控件读取失败，请重试或框选字幕区域"));
      try { resolve(parseNativeCaption(stdout)); }
      catch { reject(new Error("字幕控件返回格式异常，请重试或框选字幕区域")); }
    });
    recognitionChildren.add(child);
  });
}
function cropCaptureImage(image: NativeImage, crop?: Crop) {
  if (!crop) return image;
  if (![crop.x, crop.y, crop.width, crop.height].every(Number.isFinite))
    throw new Error("选区无效");

  const size = image.getSize();
  const x = Math.max(0, Math.round(crop.x));
  const y = Math.max(0, Math.round(crop.y));
  const width = Math.min(size.width - x, Math.round(crop.width));
  const height = Math.min(size.height - y, Math.round(crop.height));
  if (width < 5 || height < 5) throw new Error("选区过小或超出图像边界");
  return image.crop({ x, y, width, height });
}

function decodeCaptureImage(data: unknown, maxLength = 35_000_000) {
  if (typeof data !== "string" || !data.startsWith("data:image/png;base64,") || data.length > maxLength)
    throw new Error("截图格式或大小无效");
  const image = nativeImage.createFromDataURL(data);
  if (image.isEmpty()) throw new Error("截图无法读取");
  return image;
}

class CaptureUnavailable extends Error {}

async function readCaptureSources(type: "screen" | "window") {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      desktopCapturer.getSources({
        types: [type],
        thumbnailSize: { width: 3840, height: 2160 },
      }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("捕获超时，请重新选择来源。")), 12000);
      }),
    ]);
  } catch (error) {
    throw new CaptureUnavailable(error instanceof Error ? error.message : "捕获来源不可读取。");
  } finally {
    clearTimeout(timeout);
  }
}

async function captureImage(id: string, crop?: Crop) {
  const type = id.startsWith("screen:") ? "screen" : "window";
  let rows = await readCaptureSources(type);
  let source = rows.find((s) => s.id === id);
  if (source?.thumbnail.isEmpty()) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    rows = await readCaptureSources(type);
    source = rows.find((s) => s.id === id);
  }
  if (!source || source.thumbnail.isEmpty())
    throw new CaptureUnavailable("捕获源已关闭或不可读取，请重新选择。");
  return cropCaptureImage(source.thumbnail, crop);
}
async function capture(id: string, crop?: Crop) {
  const image = await captureImage(id, crop);
  return { image: image.toDataURL(), ...image.getSize() };
}

function windowMonitorCenter(id: string): Promise<{ x: number; y: number } | undefined> {
  const handle = /^window:(\d{1,19}):[01]$/.exec(id)?.[1];
  if (process.platform !== "win32" || !handle) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", resource("native/window-monitor.ps1"), handle],
      { windowsHide: true, timeout: 3500, maxBuffer: 2048, encoding: "utf8" },
      (error, output) => {
        if (!error && output.trim()) {
          try {
            const { x, y } = JSON.parse(output);
            if (Number.isFinite(x) && Number.isFinite(y)) return resolve({ x, y });
          } catch {}
        }
        resolve(undefined);
      },
    );
  });
}

async function withScreenFallback<T>(
  id: string,
  options: { windowFallback?: boolean; displayId?: string },
  read: () => Promise<T>,
): Promise<CaptureResult<T>> {
  const epoch = captureEpoch;
  try {
    return await read();
  } catch (error) {
    if (!options.windowFallback || !id.startsWith("window:") || !(error instanceof CaptureUnavailable)) throw error;
    if (paused || epoch !== captureEpoch) throw new Error("识别已取消");
  }

  const displays = screen.getAllDisplays();
  const center = displays.length > 1 ? await windowMonitorCenter(id) : undefined;
  if (paused || epoch !== captureEpoch) throw new Error("识别已取消");
  const display = center
    ? screen.getDisplayNearestPoint(screen.screenToDipPoint(center))
    : displays.find((item) => String(item.id) === options.displayId) ?? screen.getPrimaryDisplay();
  const rows = await readCaptureSources("screen");
  if (paused || epoch !== captureEpoch) throw new Error("识别已取消");
  const source = rows.find((item) => item.display_id === String(display.id)) ?? rows[0];
  if (!source || source.thumbnail.isEmpty()) {
    throw new Error("窗口抓取失败，屏幕预览也无法读取，请重新选择屏幕。");
  }
  const fallback: ScreenCaptureFallback = {
    fallback: {
      source: { id: source.id, name: source.name, thumbnail: "", displayId: source.display_id },
      frame: { image: source.thumbnail.toDataURL(), ...source.thumbnail.getSize() },
    },
  };
  return fallback;
}
async function openQuestionImage() {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: "导入题目图片",
    properties: ["openFile"],
    filters: [{ name: "PNG 和 JPEG 图片", extensions: ["png", "jpg", "jpeg"] }],
  });
  const [file] = filePaths;
  if (canceled || !file) return;

  const info = await stat(file);
  if (!info.isFile() || ![".png", ".jpg", ".jpeg"].includes(extname(file).toLowerCase()))
    throw new Error("请选择 PNG 或 JPEG 图片");
  if (info.size > 25_000_000) throw new Error("图片不能超过 25 MB");
  const image = nativeImage.createFromBuffer(await readFile(file));
  if (image.isEmpty()) throw new Error("图片无法读取，请重新选择文件");

  const { width, height } = image.getSize();
  const scale = Math.min(
    1,
    3840 / Math.max(width, height),
    Math.sqrt((3840 * 2160) / (width * height)),
  );
  const preview = scale === 1 ? image : image.resize({
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
    quality: "best",
  });
  return { image: preview.toDataURL(), ...preview.getSize() };
}
async function ocr(ocrImage: NativeImage) {
  const epoch = captureEpoch;
  if (ocrImage.isEmpty()) throw new Error("截图格式或大小无效");
  const dimensions = ocrImage.getSize();
  if (Math.max(dimensions.width, dimensions.height) > 2000) {
    const ratio = 2000 / Math.max(dimensions.width, dimensions.height);
    ocrImage = ocrImage.resize({ width: Math.round(dimensions.width * ratio), height: Math.round(dimensions.height * ratio), quality: "best" });
  }
  const ocrBytes = ocrImage.toPNG();
  const file = join(app.getPath("temp"), `copilot-${randomUUID()}.png`);
  await writeFile(file, ocrBytes);
  try {
    const nativeResult = await new Promise<{ text: string; language: string }>(
      (resolve, reject) => {
        const c = execFile(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            resource("native/ocr.ps1"),
            "-ImagePath",
            file,
          ],
          {
            windowsHide: true,
            timeout: 45000,
            maxBuffer: 2_000_000,
            encoding: "utf8",
          },
          (err, stdout, stderr) => {
            recognitionChildren.delete(c);
            if (err)
              return reject(
                new Error(
                  `本地 OCR 失败：${stderr.trim().slice(0, 400) || "操作已取消或超时"}`,
                ),
              );
            try {
              const result = JSON.parse(stdout.replace(/^\uFEFF/, ""));
              resolve({...result, text: normalizeOCRText(result.text)});
            } catch {
              reject(new Error("OCR 引擎返回格式异常"));
            }
          },
        );
        recognitionChildren.add(c);
      },
    ).catch(() => undefined);
    if (epoch !== captureEpoch || paused) throw new Error("OCR 已取消");
    if (
      nativeResult &&
      ((nativeResult.text.match(/[\u4e00-\u9fff]/g) || []).length >= 4 ||
        nativeResult.language.startsWith("en"))
    ) {
      if (needsOptionRecovery(nativeResult.text)) {
        const second = await localOCR.recognize(ocrBytes);
        const text = recoverOptionText(nativeResult.text, second.text);
        return { text, language: text === nativeResult.text ? nativeResult.language : second.language };
      }
      return nativeResult;
    }
    return await localOCR.recognize(
      ocrBytes,
    );
  } finally {
    await unlink(file).catch(() => {});
  }
}
async function importMaterial() {
  const result = await dialog.showOpenDialog(win, {
    title: "导入个人资料",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "个人资料", extensions: ["pdf", "docx", "txt", "md"] }],
  });
  if (result.canceled) return [];
  const imported: Material[] = [];
  for (const file of result.filePaths) {
    if ((await stat(file)).size > 15_000_000)
      throw new Error("单份资料应小于 15 MB");
    let content = "";
    const bytes = await readFile(file);
    switch (extname(file).toLowerCase()) {
      case ".docx": {
        const mammoth = await import("mammoth");
        content = (await mammoth.extractRawText({ buffer: bytes })).value;
        break;
      }
      case ".pdf": {
        const { PDFParse } = await import("pdf-parse");
        const parser = new PDFParse({ data: bytes });
        try {
          content = (await parser.getText()).text;
        } finally {
          await parser.destroy();
        }
        break;
      }
      default:
        content = bytes.toString("utf8");
    }
    if (!content.trim())
      throw new Error(
        `${basename(file)} 没有可提取的文字。扫描 PDF 请先进行 OCR。`,
      );
    imported.push(
      store.saveMaterial({
        title: basename(file),
        kind: "简历 / 导入资料",
        content: content.slice(0, 150000),
      }),
    );
  }
  cache.clear();
  return imported;
}
async function handle(method: string, data: unknown): Promise<unknown> {
  const d = data as any;
  switch (method) {
    case "snapshot":
      return snapshot();
    case "settings": {
      const patch = validateSettings(d);
      const previous = store.settings();
      if (["showTrayIcon", "startInBackground", "shortcut"].some(field => field in patch) &&
          !(patch.showTrayIcon ?? previous.showTrayIcon) &&
          (!shortcutRegistered || !exitShortcutRegistered))
        throw new Error("恢复或退出快捷键未注册，不能关闭托盘入口。请更换快捷键或保留托盘。");
      if (
        (patch.model !== undefined && patch.model !== previous.model) ||
        (patch.apiProtocol !== undefined &&
          patch.apiProtocol !== previous.apiProtocol)
      ) {
        patch.visionEnabled = false;
        patch.gptSearchFast = false;
      }
      if (patch.gptSearchFast === false) requests.cancel();
      if (patch.visionEnabled && !previous.model)
        throw new Error("请先选择支持图片输入的模型");
      if ("cloudEnabled" in patch && !patch.cloudEnabled) requests.cancel();
      if(patch.visionEnabled===false)requests.cancel();
      if (patch.compact !== undefined && patch.compact !== previous.compact) {
        if (patch.compact) {
          store.setValue("expandedBounds", JSON.stringify(win.getBounds()));
          win.setMinimumSize(440, 420);
          win.setSize(520, 660);
        } else {
          win.setMinimumSize(760, 620);
          const b = JSON.parse(
            store.getValue("expandedBounds") || '{"width":1120,"height":800}',
          );
          win.setSize(Math.max(760, b.width), Math.max(620, b.height));
        }
      }
      updateOverlay(patch);
      const settings = store.setSettings(patch);
      win.setAlwaysOnTop(settings.alwaysOnTop, "screen-saver");
      applyDesktopVisibility(settings);
      return settings;
    }
    case "window":
      if (d === "minimize") win.minimize();
      else if (d === "background") backgroundWindow();
      else if (d === "show") showMainWindow();
      else if (d === "close") win.close();
      else if (d === "quit") app.quit();
      else if (d === "maximize") {
        win.isMaximized() ? win.unmaximize() : win.maximize();
      }
      return;
    case "pause":
      paused = Boolean(d);
      refreshTray();
      captureEpoch++;
      lastScreenOCR = undefined;
      requests.cancel();
      speech.stop();
      localOCR.stop();
      for (const c of recognitionChildren) c.kill();
      return windowsCaptions.stop();
    case "stop":
      paused = false;
      await stop();
      refreshTray();
      return;
    case "copy":
      if (typeof d !== "string" || d.length > 200000)
        throw new Error("复制内容无效");
      await copyVerified(d,resource('native/clipboard.ps1'));
      return;
    case "open-data":
      return shell.openPath(store.dir);
    case "open-citation": {
      const url = citationUrl(d);
      if (!url) throw new Error("来源链接无效");
      return shell.openExternal(url);
    }
    case "open-link": {
      const links: Record<string, string> = {
        keys: "https://platform.openai.com/api-keys",
        usage: "https://platform.openai.com/usage",
        billing:
          "https://platform.openai.com/settings/organization/billing/overview",
        docs: "https://developers.openai.com/api/docs/guides/streaming-responses",
        codex: "https://learn.chatgpt.com/docs/developer-commands#codex-login",
      };
      if (!links[d]) throw new Error("链接无效");
      return shell.openExternal(links[d]);
    }
    case "connection-codex": {
      await requests.enqueue("codex-login-check", async signal => {
        await checkCodexLogin(signal);
        if (signal.aborted) throw new Error("连接验证已取消");
        store.setSettings({ answerBackend: "codex", answerStyle: "仅答案", autoDetect: true });
        requests.cancel();
      });
      return snapshot();
    }
    case "connection-use-api":
      requests.cancel();
      store.setSettings({ answerBackend: "api" });
      return snapshot();
    case "key-save": {
      const key = typeof d === "string" ? d : d?.key;
      const baseUrl = normalizeBaseUrl(
        typeof d === "string"
          ? store.settings().apiBaseUrl
          : String(d?.baseUrl || ""),
      );
      if (
        typeof key !== "string" ||
        key.length > 4096 ||
        (!key.trim() &&
          !["localhost", "127.0.0.1", "[::1]"].includes(
            new URL(baseUrl).hostname,
          ))
      )
        throw new Error("请填写 API Key；本机接口可留空");
      requests.cancel();
      saveConnection(key.trim(), baseUrl, {
        cloudEnabled: false,
        gptSearchFast: false,
        visionEnabled: false,
        model:
          baseUrl === store.settings().apiBaseUrl ? store.settings().model : "",
      });
      return auth();
    }
    case "connection-gpt-fast": {
      if (paused) throw new Error("请先恢复任务，再测试 GPT 搜索快答");
      const previous = store.settings();
      const enteredKey = typeof d?.key === "string" ? d.key.trim() : "";
      const key = enteredKey || (previous.apiBaseUrl === OPENAI_API_URL && existsSync(keyFile()) ? getKey() : "");
      if (!key || key.length > 4096) throw new Error("请填写 OpenAI 官方 API Key");
      if (!safeStorage.isEncryptionAvailable()) throw new Error("Windows 安全存储不可用，密钥未保存");
      const oldCredential = existsSync(keyFile()) ? readFileSync(keyFile()).toString("base64") : "";
      const started = Date.now();
      await requests.enqueue("gpt-search-connect", async signal => {
        let citations: Citation[] = [];
        await streamResponse({
          key, model: GPT_SEARCH_MODEL, baseUrl: OPENAI_API_URL, protocol: "responses", gptSearchFast: true,
          prompt: "请联网核对 OpenAI 官方 Web search 工具的用途，用一句中文回答并引用官方来源。",
          signal, fetcher: net.fetch, onDelta: () => {}, onCitations: sources => { citations = sources; },
        });
        if (signal.aborted) throw new Error("连接验证已取消");
        if (!citations.length) throw new Error("搜索验证未返回可用来源，连接配置未切换");
        const current = store.settings();
        const currentCredential = existsSync(keyFile()) ? readFileSync(keyFile()).toString("base64") : "";
        if (oldCredential !== currentCredential || previous.apiBaseUrl !== current.apiBaseUrl || previous.model !== current.model || previous.apiProtocol !== current.apiProtocol)
          throw new Error("连接配置已变化，请重新验证 GPT 搜索快答");
        saveConnection(key, OPENAI_API_URL, {
          answerBackend: "api", model: GPT_SEARCH_MODEL, apiProtocol: "responses", gptSearchFast: true,
          cloudEnabled: true, autoDetect: true, answerStyle: "仅答案", visionEnabled: false,
        });
        requests.cancel();
      });
      return { model: GPT_SEARCH_MODEL, elapsedMs: Date.now() - started };
    }
    case "connection-save": {
      const base = normalizeBaseUrl(String(d?.baseUrl || ""));
      if (!String(d?.key || "").trim() && base === store.settings().apiBaseUrl && existsSync(keyFile()))
        requests.cancel();
      else await handle("key-save", d);
      try {
        const models = await loadModels();
        const previous = store.settings();
        const model = selectTextModel(models, previous.model);
        store.setSettings({ model, answerBackend: model ? "api" : previous.answerBackend,
          cloudEnabled: Boolean(model), gptSearchFast: previous.gptSearchFast && model === GPT_SEARCH_MODEL });
        return {
          models,
          model,
          warning: model ? "" : "未找到文本模型，请手动填写模型 ID。",
        };
      } catch (error) {
        return {
          models: [],
          model: store.settings().model,
          warning:
            "连接配置已加密保存，但自动识别失败：" +
            redact(
              error instanceof Error ? error.message : String(error),
              getKey(),
            ),
        };
      }
    }
    case "key-delete":
      requests.cancel();
      if (existsSync(keyFile())) unlinkSync(keyFile());
      store.setSettings({ cloudEnabled: false, gptSearchFast: false });
      cache.clear();
      return auth();
    case "models":
      return loadModels();
    case "connection-test":
    case "connection-vision-test": {
      const settings = store.settings();
      if (paused || !settings.cloudEnabled) throw new Error("请先启用 API 问答，并确保任务未暂停");
      if (!settings.model) throw new Error("请先填写模型 ID");
      const key = getKey();
      const started = Date.now();
      const visual = method === "connection-vision-test";
      const image = visual ? nativeImage.createFromPath(resource("native/vision-test.png")).toDataURL() : undefined;
      let firstTokenMs: number | undefined;
      try {
        const answer = await requests.enqueue("connection-probe", signal => streamResponse({
          key, model:settings.model, baseUrl:settings.apiBaseUrl,
          protocol:resolveProtocol(settings.apiBaseUrl,settings.apiProtocol),
          prompt:visual ? "请用中文按从左到右的顺序说明图片中三个图形的颜色与形状。仅用一句话回答。" : "连接测试：请只回答数字5，不要解释。", image, signal,
          onDelta:(text) => { if(text) firstTokenMs ??= Date.now()-started; }, fetcher:net.fetch,
        }));
        const verified = visual ? /红[\s\S]*圆[\s\S]*蓝[\s\S]*(?:方|矩形)[\s\S]*绿[\s\S]*三角/.test(answer) : answer.trim() === "5";
        if (visual) store.setSettings({visionEnabled:verified});
        return {model:settings.model, answer, elapsedMs:Date.now()-started, firstTokenMs, visual, verified};
      } catch(error) {
        if (isConfigurationError(error)) { store.setSettings({cloudEnabled:false}); requests.cancel(); }
        throw error;
      }
    }
    case "material-import":
      return importMaterial();
    case "material-save":
      if (
        typeof d?.content !== "string" ||
        d.content.length > 150000 ||
        typeof d.title !== "string" ||
        d.title.length > 200 ||
        typeof d.kind !== "string" ||
        d.kind.length > 100
      )
        throw new Error("资料格式无效或过长");
      cache.clear();
      return store.saveMaterial({
        id: typeof d.id === "string" ? d.id : undefined,
        title: d.title,
        kind: d.kind,
        content: d.content,
        profile: d.profile,
      });
    case "material-delete":
      cache.clear();
      store.deleteMaterial(String(d));
      return;
    case "history-clear":
      requests.cancel();
      cache.clear();
      store.clearHistory();
      return;
    case "delete-all": {
      const r = await dialog.showMessageBox(win, {
        type: "warning",
        buttons: ["取消", "删除全部本地资料与密钥"],
        defaultId: 0,
        cancelId: 0,
        message: "永久删除资料库、历史、设置、API Key 与本应用的数据备份？",
        detail:
          "会清理升级备份与本应用日期备份中的数据库/密钥文件。不会撤销服务商端密钥，也不会删除导入前的原始文件或项目源码备份。",
      });
      if (r.response !== 1) return false;
      stop();
      store.deleteAll();
      win.setContentProtection(false);
      applyDesktopVisibility(store.settings());
      cache.clear();
      if (existsSync(keyFile())) unlinkSync(keyFile());
      return true;
    }
    case "analyze":
      return analyze(
        String(d?.question || ""),
        store.settings().mode,
        store.settings().answerStyle,
        store.materials(),
      );
    case "ask": {
      if (paused) throw new Error("任务已暂停，请先恢复");
      const settings = store.settings();
      const codex = settings.answerBackend === "codex";
      const search = usesSearchFast(settings);
      if (!canAsk(settings))
        throw new Error("云端 API 请求已关闭，请在设置中明确启用（单独计费）");
      const key = codex ? "" : getKey();
      if (!codex && !existsSync(keyFile()))
        throw new Error("请先在设置中保存 API URL 和 Key");
      if (!codex && !settings.model) throw new Error("请选择或填写可用的文本模型");
      const image = validateImageAttachment(d, canAttachImage(settings));
      if (image && nativeImage.createFromDataURL(image).isEmpty())
        throw new Error("截图无法解码，请重新截取选区");
      if (settings.mode === "practice" && requiresFigure(String(d?.question || "")) && !image)
        throw new Error("本题依赖图示，请先预览并确认本题附图。未发送模型请求。");
      const analysis = analyze(
        String(d?.question || ""),
        settings.mode,
        search ? "仅答案" : settings.answerStyle,
        search ? [] : store.materials(),
        false,
        Boolean(image),
      );
      const id = String(d.id || randomUUID());
      const context = settings.mode === "practice" || search ? [] : store
        .history()
        .filter(
          (h) =>
            h.mode === settings.mode &&
            h.answer &&
            questionKey(h.question) !== questionKey(analysis.question),
        )
        .slice(0, 3)
        .reverse()
        .flatMap((h) => [
          { role: "user", content: h.question.slice(0, 1500) },
          { role: "assistant", content: h.answer.slice(0, 2000) },
        ]);
      const cacheKey = createHash("sha256")
        .update(
          JSON.stringify({
            prompt: analysis.prompt,
            model: settings.model,
            baseUrl: settings.apiBaseUrl,
            protocol: settings.apiProtocol,
            context,
            imageHash: image
              ? createHash("sha256").update(image).digest("hex")
              : undefined,
          }),
        )
        .digest("hex");
      const found = cache.get(cacheKey);
      if (!search && found && Date.now() - found.time < 600000 && !d.force)
        return { answer: found.answer, cached: true, analysis };
      win.webContents.send("stream", { id, type: "queued" });
      return requests.enqueue(
        questionKey(analysis.question),
        async (signal) => {
          const current = store.settings();
          if (paused || !canAsk(current) || current.answerBackend !== settings.answerBackend)
            throw new Error("请求已暂停");
          win.webContents.send("stream", { id, type: search ? "searching" : "started" });
          try {
            let citations: Citation[] = [];
            let answer: string;
            if (codex) {
              const result = await askCodex(analysis.question, image, signal);
              answer = result.answer;
              citations = result.citations;
            } else answer = await streamResponse({
              key,
              model: settings.model,
              prompt: analysis.prompt,
              image,
              baseUrl: settings.apiBaseUrl,
              protocol: resolveProtocol(
                settings.apiBaseUrl,
                settings.apiProtocol,
              ),
              context,
              gptSearchFast: settings.gptSearchFast,
              onCitations: sources => { citations = sources; },
              signal,
              fetcher: net.fetch,
              onDelta: (text) => {
                if (!win.isDestroyed())
                  win.webContents.send("stream", { id, type: "delta", text });
              },
            });
            if (signal.aborted) throw new Error("请求已取消");
            if (!search) cache.set(cacheKey, { answer, time: Date.now() });
            if (cache.size > 30) cache.delete(cache.keys().next().value!);
            if (store.settings().saveHistory)
              store.saveHistory(
                analysis.question,
                analysis.prompt,
                settings.mode,
                analysis.type,
                answer,
              );
            return { answer, cached: false, analysis, citations };
          } catch (error) {
            if (isConfigurationError(error)) {
              store.setSettings({ cloudEnabled: false });
              requests.cancel();
            }
            throw error;
          }
        },
      );
    }
    case "cancel":
      requests.cancel();
      return;
    case "sources":
      if (paused) throw new Error("任务已暂停");
      return sources();
    case "capture":
      if (paused) throw new Error("任务已暂停");
      if (typeof d?.id !== "string") throw new Error("请选择屏幕或窗口");
      return withScreenFallback(d.id, d, () => capture(d.id, d.crop));
    case "native-caption": {
      if (paused) throw new Error("任务已暂停");
      if (d?.source !== "tencent" && d?.source !== "windows") throw new Error("请选择字幕来源");
      const handle = d.windowHandle;
      if (handle !== undefined && (typeof handle !== "string" || !/^[1-9][0-9]{0,15}$/.test(handle)))
        throw new Error("字幕窗口无效，请重新选择");
      const epoch = captureEpoch;
      const result = await (d.source === "windows" && process.platform === "win32"
        ? windowsCaptions.read() : readTencentCaption(handle));
      if (epoch !== captureEpoch) throw new Error("字幕读取已取消");
      return result;
    }
    case "native-caption-stop":
      return windowsCaptions.stop();
    case "open-question-image":
      if (paused) throw new Error("任务已暂停");
      return openQuestionImage();
    case "ocr":
      if (paused) throw new Error("任务已暂停");
      return ocr(decodeCaptureImage(d));
    case "capture-ocr": {
      if (paused) throw new Error("任务已暂停");
      const id = typeof d?.id === "string" ? d.id : "";
      if (!id && d?.preview === undefined) throw new Error("请选择屏幕、窗口或题目图片");
      const captions = d?.captions === true;
      if (captions && (!id.startsWith("screen:") || !d.crop || d.preview !== undefined))
        throw new Error("请框选会议字幕区域");
      const epoch = captureEpoch;
      const image = d.preview === undefined
        ? await withScreenFallback(id, d, () => captureImage(id, d.crop))
        : cropCaptureImage(decodeCaptureImage(d.preview, 50_000_000), d.crop);
      if (epoch !== captureEpoch) throw new Error("识别已取消");
      if ("fallback" in image) return image;
      const size = image.getSize();
      const frameKey = !id ? "" : createHash("sha256")
        .update(`${captions ? "captions:" : ""}${id}:${size.width}x${size.height}:`)
        .update(image.toBitmap())
        .digest("hex");
      const cached = id && d.reuse === true && lastScreenOCR?.epoch === epoch && lastScreenOCR.frameKey === frameKey
        ? lastScreenOCR.result : undefined;
      const ocrInput = (!id || captions) && Math.max(size.width, size.height) <= 1000
        ? image.resize({ width: size.width * 2, height: size.height * 2, quality: "best" })
        : image;
      const result = cached ?? await ocr(ocrInput);
      if (epoch !== captureEpoch) throw new Error("识别已取消");
      if (id && (captions || result.text.trim())) lastScreenOCR = { epoch, frameKey, result };
      return {
        ...result, ...size, frameKey, reused: Boolean(cached),
        ...(captions || d.includeImage === false ? {} : { image: image.toDataURL() }),
      };
    }
    case "audio-grant":
      if (paused) throw new Error("任务已暂停");
      screenGrant = String(d);
      setTimeout(() => {
        screenGrant = "";
      }, 15000);
      return;
    case "speech-start":
      if (paused) throw new Error("任务已暂停");
      return speech.start(
        store.settings().pythonPath,
        store.settings().modelPath,
      );
    case "transcribe":
      if (paused) throw new Error("任务已暂停");
      if (typeof d === "string") {
        if (d.length > 5_000_000) throw new Error("音频片段无效");
        return speech.transcribe(d);
      }
      if (
        typeof d?.audio !== "string" ||
        d.audio.length > 5_000_000 ||
        typeof d.utteranceId !== "string" ||
        d.utteranceId.length > 100 ||
        !Number.isInteger(d.revision) ||
        d.revision < 1 ||
        typeof d.final !== "boolean"
      )
        throw new Error("音频片段无效");
      return speech.transcribe(d);
    case "speech-stop":
      speech.stop();
      return;
    case "choose-python": {
      const r = await dialog.showOpenDialog(win, {
        title: "选择安装了 faster-whisper 的 python.exe",
        properties: ["openFile"],
        filters: [{ name: "Python", extensions: ["exe"] }],
      });
      if (!r.canceled) {
        speech.stop();
        return store.setSettings({ pythonPath: r.filePaths[0] });
      }
      return store.settings();
    }
    case "choose-model": {
      const r = await dialog.showOpenDialog(win, {
        title: "选择 CTranslate2 Whisper 模型文件夹",
        properties: ["openDirectory"],
      });
      if (!r.canceled) {
        if (!existsSync(join(r.filePaths[0], "model.bin")))
          throw new Error(
            "目录缺少 model.bin，请选择 CTranslate2 Whisper 模型",
          );
        speech.stop();
        return store.setSettings({ modelPath: r.filePaths[0] });
      }
      return store.settings();
    }
    default:
      throw new Error("不支持的操作");
  }
}
if (single)
  app
    .whenReady()
    .then(async () => {
      store = new Store(app.getPath("userData"));
      await store.init(
        resource(
          app.isPackaged
            ? "sql-wasm.wasm"
            : "node_modules/sql.js/dist/sql-wasm.wasm",
        ),
      );
      speech = new Speech(resource("native/transcribe.py"));
      if (!existsSync(store.settings().pythonPath) || !existsSync(join(store.settings().modelPath, "model.bin"))) {
        const roots = new Set<string>();
        for (const start of [app.getAppPath(), process.cwd(), dirname(app.getPath("exe"))]) {
          let root = start;
          for (let depth = 0; depth < 4; depth++) { roots.add(root); root = dirname(root); }
        }
        for (const root of roots) {
          const pythonPath = join(root, ".venv", "Scripts", "python.exe");
          const modelPath = join(root, "models", "whisper-base");
          if (
            existsSync(pythonPath) &&
            existsSync(join(modelPath, "model.bin"))
          ) {
            store.setSettings({
              pythonPath: existsSync(store.settings().pythonPath) ? store.settings().pythonPath : pythonPath,
              modelPath: existsSync(join(store.settings().modelPath,"model.bin")) ? store.settings().modelPath : modelPath,
            });
            break;
          }
        }
      }
      localOCR = new LocalOCR(
        resource("native/ocr-data"),
        require
          .resolve("tesseract.js")
          .replace(
            "app.asar" + require("node:path").sep,
            "app.asar.unpacked" + require("node:path").sep,
          ),
        resource("native/ocr-runner.cjs"),
      );
      store.setSettings({ clickThrough: false });
      const settings = store.settings();
      let bounds = {
        width: settings.overlay ? 680 : 1120,
        height: settings.overlay ? 440 : 820,
        x: undefined as number | undefined,
        y: undefined as number | undefined,
      };
      try {
        bounds = { ...bounds, ...JSON.parse(store.getValue("bounds") || "{}") };
      } catch {}
      const display =
        screen
          .getAllDisplays()
          .find(
            (d) =>
              bounds.x !== undefined &&
              bounds.y !== undefined &&
              bounds.x >= d.workArea.x &&
              bounds.y >= d.workArea.y &&
              bounds.x + 100 < d.workArea.x + d.workArea.width &&
              bounds.y + 100 < d.workArea.y + d.workArea.height,
          ) || screen.getPrimaryDisplay();
      const area = display.workArea;
      bounds.width = Math.min(
        Math.max(
          settings.overlay ? 360 : settings.compact ? 440 : 760,
          bounds.width,
        ),
        area.width,
      );
      bounds.height = Math.min(
        Math.max(settings.overlay ? 180 : 420, bounds.height),
        area.height,
      );
      bounds.x = Math.max(
        area.x,
        Math.min(
          bounds.x ?? area.x + (area.width - bounds.width) / 2,
          area.x + area.width - bounds.width,
        ),
      );
      bounds.y = Math.max(
        area.y,
        Math.min(
          bounds.y ?? area.y + (area.height - bounds.height) / 2,
          area.y + area.height - bounds.height,
        ),
      );
      win = new BrowserWindow({
        ...bounds,
        minWidth: settings.overlay ? 360 : settings.compact ? 440 : 760,
        minHeight: settings.overlay ? 180 : settings.compact ? 420 : 620,
        frame: false,
        transparent: true,
        hasShadow: false,
        show: false,
        skipTaskbar: !settings.showTaskbarIcon,
        alwaysOnTop: settings.alwaysOnTop,
        backgroundColor: "#00000000",
        title: app.name,
        webPreferences: {
          preload: join(__dirname, "preload.cjs"),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          spellcheck: false,
          backgroundThrottling: false,
        },
      });
      win.setOpacity(settings.overlay ? 1 : settings.opacity);
      win.setContentProtection(settings.captureProtection);
      win.setMenuBarVisibility(false);
      if (settings.showTrayIcon) createTray();
      win.on("show", () => { windowWasShown = true; });
      const entry = pathToFileURL(
        join(app.getAppPath(), "dist/index.html"),
      ).href;
      win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      win.webContents.on("will-navigate", (event, url) => {
        if (url !== entry) event.preventDefault();
      });
      session.defaultSession.setPermissionRequestHandler(
        (webContents, permission, callback) =>
          callback(
            webContents === win.webContents &&
              (permission === "media" || permission === "display-capture"),
          ),
      );
      session.defaultSession.setPermissionCheckHandler(
        (webContents, permission) =>
          webContents === win.webContents &&
          (permission === "media" || permission === "display-capture"),
      );
      session.defaultSession.setDisplayMediaRequestHandler(
        async (request, callback) => {
          const sourceId = screenGrant;
          screenGrant = "";
          if (
            !sourceId ||
            paused ||
            request.frame !== win.webContents.mainFrame
          ) {
            callback({});
            return;
          }
          try {
            const list = await desktopCapturer.getSources({
              types: ["screen"],
              thumbnailSize: { width: 0, height: 0 },
            });
            const source = list.find((s) => s.id === sourceId);
            if (!source) {
              callback({});
              return;
            }
            callback({ video: source, audio: "loopback" });
          } catch {
            callback({});
          }
        },
      );
      ipcMain.handle("copilot", async (event, method, data) => {
        try {
          if (
            event.sender !== win.webContents ||
            event.senderFrame !== win.webContents.mainFrame ||
            event.senderFrame.url !== entry
          )
            throw new Error("拒绝非应用窗口访问");
          return { ok: true, value: await handle(method, data) };
        } catch (error) {
          let secret = "";
          try {
            secret = getKey();
          } catch {}
          return {
            ok: false,
            error: redact(
              error instanceof Error ? error.message : "操作失败",
              secret,
            ),
          };
        }
      });
      try {
        registerShortcut(settings.shortcut);
      } catch {
        shortcutRegistered = false;
      }
      exitShortcutRegistered = globalShortcut.register("CommandOrControl+Shift+Q", () => app.quit());
      applyDesktopVisibility(store.settings());
      const throughRegistered = globalShortcut.register(
        "CommandOrControl+Shift+I",
        () => {
          if (!store.settings().overlay) return;
          const patch = { clickThrough: !store.settings().clickThrough };
          updateOverlay(patch);
          store.setSettings(patch);
          win.webContents.send("control", "settings");
        },
      );
      const overlayRegistered = globalShortcut.register(
        "CommandOrControl+Shift+O",
        () => {
          const patch = { overlay: !store.settings().overlay };
          updateOverlay(patch);
          store.setSettings(patch);
          win.showInactive();
          win.webContents.send("control", "settings");
        },
      );
      overlayShortcutsRegistered = throughRegistered && overlayRegistered;
      globalShortcut.register("CommandOrControl+Shift+Enter", () =>
        win.webContents.send("control", "ask"),
      );
      globalShortcut.register("CommandOrControl+Shift+P", () =>
        win.webContents.send("control", "toggle-pause"),
      );
      globalShortcut.register("CommandOrControl+Shift+S", () =>
        win.webContents.send("control", "emergency-stop"),
      );
      let boundsTimer: ReturnType<typeof setTimeout>;
      const saveBounds = () => {
        clearTimeout(boundsTimer);
        boundsTimer = setTimeout(() => {
          if (!win.isDestroyed() && !win.isMinimized() && !win.isMaximized())
            store.setValue("bounds", JSON.stringify(win.getBounds()));
        }, 300);
      };
      win.on("resize", saveBounds);
      win.on("move", saveBounds);
      win.on("close", (event) => {
        if (!quitting && store.settings().closeToTray &&
            ((tray && !tray.isDestroyed()) || shortcutRegistered)) {
          event.preventDefault();
          backgroundWindow();
          return;
        }
        clearTimeout(boundsTimer);
        if (!win.isMaximized() && !win.isMinimized())
          store.setValue("bounds", JSON.stringify(win.getBounds()));
        stop();
      });
      win.once("ready-to-show", () => {
        if (!store.settings().startInBackground || visibilityFallback || process.argv.includes("--show"))
          win.show();
        win.setAlwaysOnTop(store.settings().alwaysOnTop, "screen-saver");
      });
      await win.loadFile(join(app.getAppPath(), "dist/index.html"));
    })
    .catch((error) => {
      dialog.showErrorBox(`${app.name} 启动失败`, redact(String(error)));
      app.quit();
    });
app.on("second-instance", (_event, commandLine) => {
  if (!store.settings().startInBackground || commandLine.includes("--show") || visibilityFallback)
    showMainWindow();
});
app.on("before-quit", () => { quitting = true; });
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => {
  tray?.destroy();
  globalShortcut.unregisterAll();
  speech?.stop();
  localOCR?.stop();
  void windowsCaptions.stop();
  requests.cancel();
});
