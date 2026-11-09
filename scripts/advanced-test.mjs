import { _electron as electron } from "playwright";
import { strict as assert } from "node:assert";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
const output = resolve("output/qa");
await mkdir(output, { recursive: true });
const results = [];
const check = async (name, fn) => {
  const outcome = await fn();
  if (outcome?.status === "unverified") {
    results.push({ name, ...outcome });
    console.log("UNVERIFIED", name, outcome.reason);
    return;
  }
  results.push({ name, status: "passed" });
  console.log("PASS", name);
};
const env = {
  ...process.env,
  COPILOT_DATA_DIR: resolve(".test-data", `advanced-${Date.now()}`),
};
delete env.ELECTRON_RUN_AS_NODE;
const packaged = process.env.COPILOT_PACKAGED_EXE;
const app = await electron.launch({
  executablePath: packaged,
  args: packaged
    ? []
    : [
        ".",
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
      ],
  env,
});
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(25000);
  await page.getByLabel("悬浮问题").waitFor();
  await check(
    "one native window; usage view contains only question/answer; true transparent surface",
    async () => {
      assert.equal(
        await app.evaluate(
          ({ BrowserWindow }) => BrowserWindow.getAllWindows().length,
        ),
        1,
      );
      assert.equal(await page.locator(".usage-view textarea").count(), 2);
      assert.equal(await page.locator("nav").count(), 0);
      assert.equal(
        await page.evaluate(
          () =>
            getComputedStyle(document.querySelector(".usage-view"))
              .backgroundColor,
        ),
        "rgba(255, 255, 255, 0.04)",
      );
      await page.evaluate(() =>
        window.copilot.call("settings", { overlayBackground: 0 }),
      );
      await page.reload();
      await page.getByLabel("悬浮问题").waitFor();
      const image = await page.screenshot({
        omitBackground: true,
        path: resolve(
          output,
          packaged ? "packaged-transparent.png" : "04-transparent.png",
        ),
      });
      const alpha = await app.evaluate(({ nativeImage }, encoded) => {
        const image = nativeImage.createFromDataURL(
          "data:image/png;base64," + encoded,
        );
        const size = image.getSize(),
          bytes = image.toBitmap();
        return bytes[((size.height - 9) * size.width + 30) * 4 + 3];
      }, image.toString("base64"));
      assert.equal(alpha, 0);
      await page.evaluate(() =>
        window.copilot.call("settings", { overlayBackground: 0.04 }),
      );
      await page.reload();
    },
  );
  await page.getByRole("button", { name: "打开管理界面" }).click();
  await page.getByRole("heading", { name: "辅助工作台", exact: true }).waitFor();
  await check(
    "API streaming, history, secure key, dedup and 429 pause (mocked, zero real API usage)",
    async () => {
      await app.evaluate(({ net }) => {
        globalThis.qaCalls = 0;
        globalThis.qaFail = false;
        net.fetch = async (url, init) => {
          if (url.endsWith("/models"))
            return new Response(
              JSON.stringify({ data: [{ id: "qa-text-model" }] }),
            );
          globalThis.qaCalls++;
          if (globalThis.qaFail)
            return new Response(
              JSON.stringify({
                error: {
                  code: "insufficient_quota",
                  message: "QA simulated quota limit",
                },
              }),
              { status: 429 },
            );
          const body = JSON.parse(init.body);
          if (body.store !== false || body.stream !== true)
            throw new Error("privacy flags missing");
          return new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(
                  new TextEncoder().encode(
                    "data: " +
                      JSON.stringify({
                        type: "response.output_text.delta",
                        delta: "模拟接口测试：回答内容已正确流式显示。",
                      }) +
                      "\n\n",
                  ),
                );
                controller.enqueue(
                  new TextEncoder().encode(
                    "data: " +
                      JSON.stringify({ type: "response.completed" }) +
                      "\n\n",
                  ),
                );
                controller.close();
              },
            }),
          );
        };
      });
      await page.evaluate(async () => {
        await window.copilot.call(
          "key-save",
          "fixture-only-advanced-qa",
        );
        await window.copilot.call("settings", {
          model: "qa-text-model",
          cloudEnabled: true,
        });
      });
      await page.reload();
      await page.getByLabel("当前问题").fill("请说明本地资料如何保护？");
      await page.getByRole("button", { name: "生成回答", exact: true }).click();
      await page.waitForFunction(() =>
        document
          .querySelector('textarea[aria-label="回答内容（可编辑）"]')
          ?.value.includes("模拟接口测试"),
      );
      await page.waitForFunction(async () => {
        const s = await window.copilot.call("snapshot");
        return s.history.length === 1;
      });
      assert.equal(await app.evaluate(() => globalThis.qaCalls), 1);
      await page.getByRole("button", { name: "生成回答", exact: true }).click();
      await page.waitForFunction(() =>
        document.body.innerText.includes("本地缓存"),
      );
      assert.equal(await app.evaluate(() => globalThis.qaCalls), 1);
      const data = await page.evaluate(() => window.copilot.call("snapshot"));
      const encrypted = await readFile(resolve(data.dataPath, "api-key.enc"));
      assert.equal(
        encrypted.includes(Buffer.from("fixture-only-advanced-qa")),
        false,
      );
      await app.evaluate(() => {
        globalThis.qaFail = true;
      });
      await page.getByLabel("当前问题").fill("另一个问题：如何处理额度不足？");
      await page.getByRole("button", { name: "生成回答", exact: true }).click();
      await page.getByRole("alert").filter({ hasText: "429" }).waitFor();
      assert.equal(
        (await page.evaluate(() => window.copilot.call("snapshot"))).settings
          .cloudEnabled,
        false,
      );
      await page.evaluate(() => window.copilot.call("key-delete"));
    },
  );
  await check(
    "custom compatible API URL and Key automatically discover and select models (mocked)",
    async () => {
      await app.evaluate(({ net }) => {
        net.fetch = async (url, init) => {
          if (url === "https://gateway.example.test/v1/models")
            return new Response(
              JSON.stringify({
                data: [{ id: "embedding-only" }, { id: "qwen-qa-chat" }],
              }),
            );
          if (url !== "https://gateway.example.test/v1/chat/completions")
            throw new Error("Wrong configured API host or protocol");
          const body = JSON.parse(init.body);
          if (!body.messages || body.input)
            throw new Error("Wrong compatibility body");
          return new Response(
            "data: " +
              JSON.stringify({
                choices: [
                  {
                    delta: { content: "兼容服务模拟回答" },
                    finish_reason: null,
                  },
                ],
              }) +
              "\n\ndata: " +
              JSON.stringify({
                choices: [{ delta: {}, finish_reason: "stop" }],
              }) +
              "\n\ndata: [DONE]\n\n",
          );
        };
      });
      await page
        .getByRole("button", { name: "设置", exact: true })
        .evaluate((b) => b.click());
      await page
        .getByLabel("API URL", { exact: true })
        .fill("https://gateway.example.test/v1/chat/completions");
      await page
        .getByLabel("API Key", { exact: true })
        .fill("vendor-local-qa-key");
      await page
        .getByRole("button", { name: "保存并连接", exact: true })
        .click();
      await page.getByRole("status").filter({ hasText: "已连接" }).waitFor();
      assert.equal(
        await page.getByLabel("文本模型").inputValue(),
        "qwen-qa-chat",
      );
      const s = await page.evaluate(() => window.copilot.call("snapshot"));
      assert.equal(s.settings.apiBaseUrl, "https://gateway.example.test/v1");
      assert.equal(s.settings.cloudEnabled, true);
      await page
        .getByRole("button", { name: "辅助工作台", exact: true })
        .evaluate((b) => b.click());
      await page.getByLabel("当前问题").fill("兼容服务验证问题");
      await page.getByRole("button", { name: "生成回答", exact: true }).click();
      await page.waitForFunction(
        () =>
          document.querySelector('textarea[aria-label="回答内容（可编辑）"]')
            ?.value === "兼容服务模拟回答",
      );
      await page.evaluate(() => window.copilot.call("key-delete"));
    },
  );
  await check(
    "actual PDF, DOCX and TXT import without modifying originals",
    async () => {
      const files = ["resume.pdf", "resume.docx", "resume.txt"].map((name) =>
        resolve(".test-data/fixtures", name),
      );
      await app.evaluate(({ dialog }, files) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: files,
        });
      }, files);
      await page
        .getByRole("button", { name: "个人资料库", exact: true })
        .evaluate((b) => b.click());
      await page
        .getByRole("button", { name: "导入 PDF / DOCX / TXT", exact: true })
        .click();
      await page
        .getByRole("heading", { name: "resume.pdf", exact: true })
        .waitFor();
      const s = await page.evaluate(() => window.copilot.call("snapshot"));
      assert.ok(
        s.materials.some((m) => m.content.includes("PDF QA React Resume")),
      );
      assert.ok(s.materials.some((m) => m.content.includes("DOCX QA")));
      assert.ok(s.materials.some((m) => m.content.includes("TXT QA")));
    },
  );
  await check(
    "local ASR initialized and synthetic microphone audio tracks stop on pause",
    async () => {
      await app.evaluate(
        ({ dialog }, paths) => {
          dialog.showOpenDialog = async (...args) => ({
            canceled: false,
            filePaths: [
              args.at(-1).title.toLowerCase().includes("python")
                ? paths.python
                : paths.model,
            ],
          });
        },
        {
          python: resolve(".venv/Scripts/python.exe"),
          model: resolve("models/whisper-base"),
        },
      );

      await page.evaluate(() =>
        window.copilot.call("settings", { overlay: false }),
      );
      await page.reload();
      await page
        .getByRole("button", { name: "设置", exact: true })
        .evaluate((button) => button.click());
      await page.getByRole("button", { name: "语音转录", exact: true }).click();
      await page.getByRole("button", { name: "选择 python.exe" }).click();
      await page.getByRole("button", { name: "选择模型", exact: true }).click();
      await page.getByRole("button", { name: "检查转录环境" }).click();
      await page.getByRole("status").filter({ hasText: "成功加载" }).waitFor();
      if (packaged) return;
      await page.evaluate(() => {
        const get = navigator.mediaDevices.getUserMedia.bind(
          navigator.mediaDevices,
        );
        navigator.mediaDevices.getUserMedia = async (options) => {
          const stream = await get(options);
          globalThis.qaTracks = stream.getTracks();
          return stream;
        };
      });
      await page
        .getByRole("button", { name: "辅助工作台", exact: true })
        .click();
      await page.getByRole("button", { name: "麦克风", exact: true }).click();
      await page.getByText("音频：正在聆听", { exact: true }).waitFor();
      assert.equal(
        await page.evaluate(() => globalThis.qaTracks[0].readyState),
        "live",
      );
      await page.getByRole("button", { name: "暂停任务", exact: true }).click();
      await page
        .getByRole("button", { name: "恢复任务", exact: true })
        .waitFor();
      assert.equal(
        await page.evaluate(() =>
          globalThis.qaTracks.every((t) => t.readyState === "ended"),
        ),
        true,
      );
      await page.getByRole("button", { name: "全部停止", exact: true }).click();
    },
  );
  await check(
    "single-window overlay switch and mouse passthrough with recovery shortcuts",
    async () => {
      await page
        .getByRole("button", { name: "辅助工作台", exact: true })
        .click();
      await page
        .getByRole("button", { name: "近透明悬浮", exact: true })
        .click();
      await page.getByLabel("悬浮问题").waitFor();
      await page.evaluate(() =>
        window.copilot.call("settings", { clickThrough: true }),
      );
      let s = await page.evaluate(() => window.copilot.call("snapshot"));
      assert.equal(s.settings.clickThrough, true);
      assert.equal(s.overlayShortcutsRegistered, true);
      assert.equal(
        await app.evaluate(({ globalShortcut }) =>
          globalShortcut.isRegistered("CommandOrControl+Shift+I"),
        ),
        true,
      );
      await page.evaluate(() =>
        window.copilot.call("settings", { clickThrough: false }),
      );
      await page.reload();
      assert.equal(
        await app.evaluate(
          ({ BrowserWindow }) => BrowserWindow.getAllWindows().length,
        ),
        1,
      );
    },
  );
  await check(
    "desktop composite screenshot captured for native transparency review",
    async () => {
      await page
        .getByLabel("悬浮问题")
        .fill("透明效果验收：这里显示收录的问题。");
      await page
        .getByLabel("悬浮回答")
        .fill(
          "这里显示回答。背景仅有 4% 不透明度，下方软件的内容仍然可见。\n\n这是本地透明效果测试文本，不是 AI 生成结果。",
        );
      const composite = await app.evaluate(
        async ({ BrowserWindow, desktopCapturer, screen, nativeImage }) => {
          const overlay = BrowserWindow.getAllWindows().find(
            (w) => w.getTitle() === "Interview Copilot",
          );
          const b = overlay.getBounds();
          const under = new BrowserWindow({
            ...b,
            frame: false,
            show: true,
            webPreferences: { nodeIntegration: false },
          });
          await under.loadURL(
            "data:text/html;charset=utf-8," +
              encodeURIComponent(
                '<body style="background:#f4f6fa;color:#465466;font:18px Segoe UI;padding:10px;line-height:2"><h2 style="margin-top:95px">下方软件文字 · Transparency QA</h2><p>这段内容属于下方窗口，透明悬浮层不会用实色面板覆盖它。</p><p>Underlying text remains visible. 1234567890</p><button>下方软件按钮</button></body>',
              ),
          );
          under.setAlwaysOnTop(true, "screen-saver");
          under.show();
          overlay.setAlwaysOnTop(true, "screen-saver");
          overlay.showInactive();
          await new Promise((r) => setTimeout(r, 600));
          const d = screen.getDisplayMatching(b);
          const rows = await desktopCapturer.getSources({
            types: ["screen"],
            thumbnailSize: {
              width: d.size.width * d.scaleFactor,
              height: d.size.height * d.scaleFactor,
            },
          });
          const thumb = rows.find(
            (s) => s.display_id === String(d.id),
          ).thumbnail;
          const image = nativeImage.createFromBuffer(thumb.toPNG());
          const ratio = image.getSize().width / d.bounds.width;
          const cropped = image
            .crop({
              x: Math.round((b.x - d.bounds.x) * ratio),
              y: Math.round((b.y - d.bounds.y) * ratio),
              width: Math.round(b.width * ratio),
              height: Math.round(b.height * ratio),
            })
            .toPNG()
            .toString("base64");
          under.close();
          return {
            png: cropped,
            bounds: b,
            display: d.bounds,
            image: image.getSize(),
          };
        },
      );
      console.log("COMPOSITE", {
        bounds: composite.bounds,
        display: composite.display,
        image: composite.image,
      });
      await writeFile(
        resolve(
          output,
          packaged
            ? "packaged-overlay-composited.png"
            : "05-overlay-composited.png",
        ),
        Buffer.from(composite.png, "base64"),
      );
      return {
        status: "unverified",
        reason:
          "A captured desktop image does not establish that both native windows were composited. Inspect the screenshot on an interactive desktop before accepting underlying text visibility.",
      };
    },
  );
} catch (e) {
  await app
    .firstWindow()
    .then((p) =>
      p.screenshot({ path: resolve(output, "advanced-failure.png") }),
    )
    .catch(() => {});
  results.push({ name: "advanced suite", status: "failed", error: e.stack });
  throw e;
} finally {
  await writeFile(
    resolve(
      output,
      packaged ? "packaged-results.json" : "advanced-results.json",
    ),
    JSON.stringify(results, null, 2),
  );
  await app.close();
}
