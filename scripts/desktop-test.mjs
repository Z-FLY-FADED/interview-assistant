import { _electron as electron } from "playwright";
import { strict as assert } from "node:assert";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const output = resolve("output/qa");
await mkdir(output, { recursive: true });
const results = [];
const checks = async (name, fn) => {
  await fn();
  results.push({ name, status: "passed" });
  console.log("PASS", name);
};
const launchEnv = {
  ...process.env,
  COPILOT_DATA_DIR: resolve(".test-data", `desktop-${Date.now()}`),
};
delete launchEnv.ELECTRON_RUN_AS_NODE;
const application = await electron.launch({
  executablePath:
    process.env.COPILOT_PACKAGED_EXE || process.env.COPILOT_ELECTRON_PATH,
  args: process.env.COPILOT_PACKAGED_EXE ? [] : ["."],
  env: launchEnv,
});
try {
  const page = await application.firstWindow();
  page.setDefaultTimeout(15000);
  const consoleErrors = [];
  page.on("pageerror", (e) => consoleErrors.push(e.message));
  await page.getByLabel("悬浮问题").waitFor();
  await page.screenshot({
    path: resolve(output, "00-default-usage.png"),
    omitBackground: true,
  });
  await page.getByRole("button", { name: "打开管理界面" }).click();
  await page.getByRole("heading", { name: "辅助工作台", exact: true }).waitFor();
  await page.waitForTimeout(800);
  await checks(
    "native launch, secure renderer and API disabled by default",
    async () => {
      const state = await page.evaluate(async () => ({
        s: await window.copilot.call("snapshot"),
        node: typeof window.require,
      }));
      assert.equal(state.node, "undefined");
      assert.equal(state.s.settings.cloudEnabled, false);
      assert.equal(state.s.auth.hasKey, false);
      assert.equal(
        await application.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0].isAlwaysOnTop(),
        ),
        true,
      );
    },
  );
  await page.screenshot({ path: resolve(output, "01-workspace.png") });
  await checks("question classification and no-key guard", async () => {
    await page.getByRole("button", { name: "线上测试", exact: true }).click();
    await page
      .getByLabel("当前问题")
      .fill("多选题：以下哪些属于编程语言？\nA. Python\nB. Java\nC. CSS");
    await page.getByRole("button", { name: "本地检索", exact: true }).click();
    await page.getByText("多选题", { exact: true }).waitFor();
    await page.getByRole("button", { name: "生成回答", exact: true }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "云端 API 请求已关闭" })
      .waitFor();
  });
  await checks("manually pasted practice questions can be selected and analyzed locally", async () => {
    const question = page.getByLabel("当前问题");
    await question.fill([
      "1. 【单选】哪个设备用于采集图像？",
      "○ 相机",
      "○ 扬声器",
      "2. 哪些是文档格式？",
      "☐ PDF",
      "☐ DOCX",
      "☐ PNG",
    ].join("\n"));
    await page.getByRole("button", { name: "整理粘贴题目", exact: true }).click();
    const session = page.getByRole("region", { name: "本次识别记录" });
    await session.getByRole("button", { name: /哪个设备用于采集图像/ }).waitFor();
    assert.match(await question.inputValue(), /A\. 相机\nB\. 扬声器/);
    await session.getByRole("button", { name: /哪些是文档格式/ }).click();
    assert.match(await question.inputValue(), /\[多选\][\s\S]*A\. PDF\nB\. DOCX\nC\. PNG/);
    await page.getByRole("button", { name: "本地检索", exact: true }).click();
    await page.getByText("多选题", { exact: true }).waitFor();
    assert.equal((await page.evaluate(() => window.copilot.call("snapshot"))).history.length, 0);
  });
  await checks(
    "material create, edit and relevant retrieval through UI",
    async () => {
      await page
        .getByRole("button", { name: "个人资料库", exact: true })
        .click();
      await page.getByRole("button", { name: "添加资料", exact: true }).click();
      await page
        .getByLabel("资料标题", { exact: true })
        .fill("真实 React 项目");
      await page
        .getByLabel("资料内容", { exact: true })
        .fill(
          "我负责 React 和 TypeScript 桌面界面开发，使用 Electron 进行窗口管理。",
        );
      await page.getByRole("button", { name: "保存到本机" }).click();
      await page.getByRole("heading", { name: "真实 React 项目" }).waitFor();
      await page
        .getByRole("button", { name: "辅助工作台", exact: true })
        .click();
      await page
        .getByLabel("当前问题")
        .fill("请介绍 React 项目的窗口管理方案？");
      await page.getByRole("button", { name: "本地检索", exact: true }).click();
      await page.getByText("真实 React 项目", { exact: true }).waitFor();
    },
  );
  await checks("pause, resume, stop, bounds and transparency", async () => {
    await page.getByRole("button", { name: "暂停任务", exact: true }).click();
    await page.getByRole("button", { name: "恢复任务", exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "生成回答", exact: true })
        .isDisabled(),
      true,
    );
    await page.getByRole("button", { name: "恢复任务", exact: true }).click();
    await page.getByRole("button", { name: "暂停任务", exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "生成回答", exact: true })
        .isEnabled(),
      true,
    );
    await page.getByRole("button", { name: "全部停止", exact: true }).click();
    await page.evaluate(() =>
      window.copilot.call("settings", { opacity: 0.8 }),
    );
    assert.ok(
      Math.abs(
        (await application.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0].getOpacity(),
        )) - 0.8,
      ) < 0.02,
    );
    await page.evaluate(() => window.copilot.call("settings", { opacity: 1 }));
  });
  await checks(
    "shortcut registration, compact mode and restoration",
    async () => {
      assert.equal(
        await application.evaluate(({ globalShortcut }) =>
          globalShortcut.isRegistered("CommandOrControl+Shift+Space"),
        ),
        true,
      );
      await page.getByTitle("紧凑模式", { exact: true }).click();
      await page.waitForTimeout(300);
      assert.equal(
        await application.evaluate(
          ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getSize()[0],
        ),
        520,
      );
      await page.screenshot({ path: resolve(output, "02-compact.png") });
      await page.getByTitle("展开窗口", { exact: true }).click();
    },
  );
  await checks("a selected window preview is cropped, recognized and analyzed locally", async () => {
    await application.evaluate(async ({ BrowserWindow }) => {
      const fixture = new BrowserWindow({
        width: 900,
        height: 600,
        title: "Copilot OCR QA",
        show: true,
        alwaysOnTop: true,
        webPreferences: { nodeIntegration: false, contextIsolation: true },
      });
      globalThis.qaOCRFixture = fixture;
      fixture.setAlwaysOnTop(true, "screen-saver");
      await fixture.loadURL(
        "data:text/html;charset=utf-8," +
          encodeURIComponent(
            '<html><head><title>Copilot OCR QA</title><style>body{margin:0;background:white;color:black;font:30px Arial}h2{font-size:34px;margin:0 0 12px}p{margin:4px 0}</style></head><body><span style="position:absolute;left:90px;top:20px">Outside crop marker</span><main style="position:absolute;left:90px;top:125px"><h2>What is 2 + 2?</h2><p>A. 3</p><p>B. 4</p><p>C. 5</p><p>D. 6</p></main></body></html>',
          ),
      );
    });
    await page.getByRole("button", { name: "选择屏幕", exact: true }).click();
    await page.getByRole("dialog", { name: "选择捕获来源" })
      .getByRole("button", { name: /Copilot OCR QA/ }).click();
    const cropDialog = page.getByRole("dialog", { name: "设置题目区域" });
    await cropDialog.getByAltText("题目截图").evaluate(image => image.decode());
    const surface = await cropDialog.locator(".crop-surface").boundingBox();
    assert.ok(surface);
    await page.mouse.move(surface.x + surface.width * 0.05, surface.y + surface.height * 0.18);
    await page.mouse.down();
    await page.mouse.move(surface.x + surface.width * 0.91, surface.y + surface.height * 0.86, { steps: 8 });
    await page.mouse.up();
    assert.equal(await cropDialog.getByRole("button", { name: "使用选区", exact: true }).isEnabled(), true);
    await application.evaluate(() => globalThis.qaOCRFixture.webContents.executeJavaScript(
      'document.querySelector("h2").textContent = "What is 9 + 9?"',
    ));
    await cropDialog.getByRole("button", { name: "识别并分析", exact: true }).click();
    await page.getByText("屏幕：本地分析完成 · 单选题", { exact: true }).waitFor();
    const text = await page.getByLabel("当前问题", { exact: true }).inputValue();
    const preview = await page.getByAltText("将发送前的本地截图预览").getAttribute("src");
    assert.ok(preview);
    await writeFile(
      resolve(output, "ocr-capture.png"),
      Buffer.from(preview.split(",")[1], "base64"),
    );
    await writeFile(resolve(output, "ocr-result.txt"), text);
    assert.match(text, /2\s*\+\s*2/);
    assert.match(text, /B[.、]?\s*4/);
    assert.doesNotMatch(text, /outside|9\s*\+\s*9/i);
    assert.equal(await page.getByRole("checkbox", { name: "连续识别", exact: true }).isChecked(), false);
  });
  await checks("numbered questions in the same preview open separate local analyses", async () => {
    await application.evaluate(() => globalThis.qaOCRFixture.webContents.executeJavaScript(
      'document.querySelector("main").innerHTML = "<h2>1. What is 2 + 2?</h2><p>A. 3</p><p>B. 4</p><h2>2. Which file is a document?</h2><p>A. PDF</p><p>B. PNG</p>"',
    ));
    await page.getByRole("button", { name: "调整选区", exact: true }).click();
    await page.getByRole("dialog", { name: "设置题目区域" })
      .getByRole("button", { name: "识别并分析", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: "同屏识别到 2 题" }).waitFor();
    const records = page.getByRole("region", { name: "本次识别记录" });
    await records.getByRole("button", { name: /第\s*1\s*题.*2\s*\+\s*2/ }).waitFor();
    await records.getByRole("button", { name: /Which file is a document/i }).click();
    assert.match(await page.getByLabel("当前问题", { exact: true }).inputValue(), /A\.\s*PDF/);
    await page.locator(".answer-panel").getByText("单选题", { exact: true }).waitFor();
    await application.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.getTitle() === "Copilot OCR QA")
        ?.close(),
    );
  });
  try {
    await page.evaluate(() =>
      window.copilot.call("copy", "Interview Copilot 中文验证"),
    );
    const copied = await application.evaluate(({ clipboard }) =>
      clipboard.readText(),
    );
    assert.equal(copied, "Interview Copilot 中文验证");
    results.push({ name: "system clipboard readback", status: "passed" });
  } catch (error) {
    if (!/剪贴板/.test(error.message)) throw error;
    results.push({
      name: "system clipboard readback",
      status: "unverified",
      reason: error.message,
    });
    console.log(
      "UNVERIFIED system clipboard: actual Windows clipboard unavailable; error is surfaced",
    );
  }
  await checks("input validation and data isolation", async () => {
    const message = await page.evaluate(async () => {
      try {
        await window.copilot.call("settings", { opacity: 0 });
        return "bad";
      } catch (e) {
        return e.message;
      }
    });
    assert.match(message, /透明度/);
    assert.equal(
      (await page.evaluate(() => window.copilot.call("snapshot"))).history
        .length,
      0,
    );
  });
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.screenshot({ path: resolve(output, "03-settings.png") });
  assert.deepEqual(consoleErrors, []);
  results.push({ name: "renderer has no uncaught errors", status: "passed" });
} catch (error) {
  results.push({ name: "desktop suite", status: "failed", error: error.stack });
  throw error;
} finally {
  await writeFile(
    resolve(output, "desktop-results.json"),
    JSON.stringify(results, null, 2),
  );
  await application.close();
}
