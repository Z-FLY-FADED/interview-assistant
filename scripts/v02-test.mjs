import { _electron as electron } from "playwright";
import { createServer } from "node:http";
import { strict as assert } from "node:assert";
import { resolve } from "node:path";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createCanvas, loadImage } from "@napi-rs/canvas";
const output = resolve("output/qa-v02");
await mkdir(output, { recursive: true });
const posts = [];
const results = [];
const server = createServer((req, res) => {
  if (req.url === "/v1/models") {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ data: [{ id: "qa-vision-local" }] }));
    return;
  }
  if (req.url === "/v1/chat/completions") {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", async () => {
      try {
      const body = JSON.parse(raw);
      const last = body.messages.at(-1);
      const image = Array.isArray(last.content)
        ? last.content.find((p) => p.type === "image_url")?.image_url.url
        : undefined;
      let imageCheck;
      if (image) {
        const decoded = await loadImage(Buffer.from(image.split(",")[1], "base64"));
        const canvas = createCanvas(decoded.width, decoded.height);
        const context = canvas.getContext("2d");
        context.drawImage(decoded, 0, 0);
        const pixels = context.getImageData(0, 0, decoded.width, decoded.height).data;
        let blue = 0, white = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i] < 80 && pixels[i+1] < 80 && pixels[i+2] > 170) blue++;
          if (pixels[i] > 230 && pixels[i+1] > 230 && pixels[i+2] > 230) white++;
        }
        imageCheck = { width: decoded.width, height: decoded.height, bluePixels: blue, whiteFraction: white / (pixels.length / 4) };
        assert.ok(blue > 800 && imageCheck.whiteFraction > 0.5, `Wrong or blank chart screenshot: ${JSON.stringify(imageCheck)}`);
      }
      posts.push({
        image: Boolean(image),
        imageCheck,
        text: Array.isArray(last.content) ? last.content[0].text : last.content,
      });
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(
        "data: " +
          JSON.stringify({
            choices: [
              {
                delta: {
                  content: image
                    ? "本机 QA：已接收到题目图片；蓝色曲线测试像素验证通过，预设答案为整体上升。"
                    : "本机 QA：已接收到文字问题。",
                },
                finish_reason: "stop",
              },
            ],
          }) +
          "\n\ndata: [DONE]\n\n",
      );
      } catch (error) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: error.message } }));
      }
    });
    return;
  }
  res.writeHead(404);
  res.end("{}");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/v1`;
const env = {
  ...process.env,
  COPILOT_DATA_DIR: resolve(".test-data", `v02-${Date.now()}`),
};
delete env.ELECTRON_RUN_AS_NODE;
const packaged = process.env.COPILOT_PACKAGED_EXE;
const args = [
  "--use-fake-device-for-media-stream",
  "--use-fake-ui-for-media-stream",
  `--use-file-for-fake-audio-capture=${resolve(".test-data/speech-stream.wav")}%noloop`,
];
const app = await electron.launch({
  executablePath: packaged,
  args: packaged ? args : [".", ...args],
  env,
});
const check = async (name, fn) => {
  await fn();
  results.push({ name, status: "passed" });
  console.log("PASS", name);
};
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(35000);
  await page.getByLabel("悬浮问题").waitFor();
  await page
    .getByRole("button", { name: "打开管理界面" })
    .evaluate((b) => b.click());
  await check(
    "local structured profile extraction, manual correction, persistence and retrieval",
    async () => {
      await page
        .getByRole("button", { name: "个人资料库", exact: true })
        .evaluate((b) => b.click());
      await page.getByRole("button", { name: "添加资料", exact: true }).click();
      await page.getByLabel("资料标题", { exact: true }).fill("字段核对简历");
      await page
        .getByLabel("资料内容", { exact: true })
        .fill(
          "教育背景\n某大学 机械工程硕士\n项目经历\n反应器温度控制项目\n个人职责\n负责 MATLAB 建模和控制\n技术栈：MATLAB、Python",
        );
      assert.match(
        await page.getByLabel("教育背景字段").inputValue(),
        /机械工程硕士/,
      );
      assert.equal(await page.getByLabel("项目成果字段").inputValue(), "");
      await page
        .getByLabel("项目成果字段")
        .fill("人工确认的成果：完成实验验证报告");
      await page
        .getByRole("button", { name: "保存到本机", exact: true })
        .click();
      await page.getByRole("heading", { name: "字段核对简历" }).waitFor();
      await page.getByRole("button", { name: "编辑资料", exact: true }).click();
      assert.equal(
        await page.getByLabel("项目成果字段").inputValue(),
        "人工确认的成果：完成实验验证报告",
      );
      await page.screenshot({ path: resolve(output, "profile-editor.png") });
      await page
        .getByRole("dialog", { name: "编辑个人资料" })
        .getByTitle("关闭", { exact: true })
        .click();
      await page
        .getByRole("button", { name: "辅助工作台", exact: true })
        .evaluate((b) => b.click());
      await page.getByLabel("当前问题").fill("请介绍你的项目成果");
      await page.getByRole("button", { name: "本地检索", exact: true }).click();
      await page
        .getByText(/人工确认的成果：完成实验验证报告/)
        .first()
        .waitFor();
    },
  );
  await page
    .getByRole("button", { name: "设置", exact: true })
    .evaluate((b) => b.click());
  await page.getByLabel("API URL", { exact: true }).fill(base);
  await page.getByRole("button", { name: "保存并连接", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "已连接" }).waitFor();
  await check(
    "image sending is off by default and model changes revoke its opt-in",
    async () => {
      assert.equal(
        await page.getByLabel("确认模型支持图片输入").isChecked(),
        false,
      );
      await page.getByLabel("确认模型支持图片输入").click();
      await page.waitForFunction(()=>document.querySelector('input[aria-label="确认模型支持图片输入"]')?.checked);
      assert.equal(
        (await page.evaluate(() => window.copilot.call("snapshot"))).settings
          .visionEnabled,
        true,
      );
      await page.evaluate(() =>
        window.copilot.call("settings", {
          model: "another-model",
          visionEnabled: true,
        }),
      );
      assert.equal(
        (await page.evaluate(() => window.copilot.call("snapshot"))).settings
          .visionEnabled,
        false,
      );
      await page.evaluate(() =>
        window.copilot.call("settings", { model: "qa-vision-local" }),
      );
      await page.reload();
      await page
        .getByRole("button", { name: "设置", exact: true })
        .evaluate((b) => b.click());
      await page.getByLabel("确认模型支持图片输入").click();
      await page.waitForFunction(()=>document.querySelector('input[aria-label="确认模型支持图片输入"]')?.checked);
    },
  );
  await check(
    "previewed screenshot is attached once; later requests and SQLite contain no image",
    async () => {
      await app.evaluate(async ({ BrowserWindow }) => {
        globalThis.qaDiagram = new BrowserWindow({
          width: 850,
          height: 600,
          show: true,
          webPreferences: { nodeIntegration: false },
        });
        globalThis.qaDiagram.setAlwaysOnTop(true, "screen-saver");
        await globalThis.qaDiagram.loadURL(
          "data:text/html;charset=utf-8," +
            encodeURIComponent(
              '<title>Copilot Diagram QA</title><body style="background:white;padding:45px;font:26px Arial">Diagram QA<svg width="650" height="350"><path d="M20 20V300H600" stroke="black" fill="none"/><path d="M20 250L150 200L300 110L500 70" stroke="blue" stroke-width="5" fill="none"/></svg></body>',
            ),
        );
      });
      await page
        .getByRole("button", { name: "辅助工作台", exact: true })
        .evaluate((b) => b.click());
      await page.getByRole("button", { name: "选择屏幕", exact: true }).click();
      await page
        .getByRole("dialog", { name: "选择捕获来源" })
        .getByRole("button", { name: "Copilot Diagram QA" })
        .click();
      await page
        .getByRole("button", { name: "使用完整画面", exact: true })
        .click();
      await page
        .getByRole("button", { name: "截取图片预览", exact: true })
        .click();
      await page.getByAltText("将发送前的本地截图预览").waitFor();
      assert.equal(posts.length, 0);
      await page
        .getByRole("button", { name: "确认附图到下一次手动提问", exact: true })
        .click();
      await page.getByLabel("当前问题").fill("请根据图片说明曲线变化趋势。");
      await page.getByRole("button", { name: "生成回答", exact: true }).click();
      await page.waitForFunction(() =>
        document
          .querySelector('textarea[aria-label="回答内容（可编辑）"]')
          ?.value.includes("已接收到题目图片"),
      );
      assert.equal(posts.length, 1);
      assert.equal(posts[0].image, true);
      await page.getByRole("button", { name: "重新生成", exact: true }).click();
      await page.waitForFunction(() =>
        document
          .querySelector('textarea[aria-label="回答内容（可编辑）"]')
          ?.value.includes("已接收到文字问题"),
      );
      assert.equal(posts.length, 2);
      assert.equal(posts[1].image, false);
      const s = await page.evaluate(() => window.copilot.call("snapshot"));
      const sqlite = await readFile(resolve(s.dataPath, "copilot.sqlite"));
      assert.equal(
        sqlite.includes(Buffer.from("data:image/png;base64,")),
        false,
      );
      await app.evaluate(() => {
        globalThis.qaDiagram.close();
        globalThis.qaDiagram = undefined;
      });
    },
  );
  await check(
    "microphone quick-answer enables direct answers; genuine Whisper final triggers API and stop restores auto preference",
    async () => {
      await page.evaluate(() =>
        window.copilot.call("settings", { autoDetect: false }),
      );
      await page.reload();
      await page.getByLabel("当前问题").fill("");
      const baseline = posts.length;
      await page.getByRole("button", { name: "语音快答（麦克风）", exact: true }).click();
      await page
        .locator(".speech-partial")
        .filter({ hasText: "待确认" })
        .waitFor();
      assert.equal(posts.length, baseline);
      const quick=await page.evaluate(()=>window.copilot.call('snapshot'));
      assert.equal(quick.settings.autoDetect,true);assert.equal(quick.settings.answerStyle,'仅答案');
      assert.equal(await page.getByLabel("当前问题").inputValue(), "");
      await page.screenshot({
        path: resolve(output, "interim-transcript.png"),
      });
      await page.locator(".transcript-panel").waitFor();
      await page.waitForFunction(() =>
        document
          .querySelector('textarea[aria-label="回答内容（可编辑）"]')
          ?.value.includes("本机 QA"),
      );
      assert.equal(posts.length, baseline + 1);
      assert.equal(posts.at(-1).image, false);
      await page.getByRole("button", { name: "全部停止", exact: true }).click();
      await page.waitForTimeout(1000);
      assert.equal(posts.length, baseline + 1);
      assert.equal(await page.locator(".speech-partial").count(), 0);
      assert.equal((await page.evaluate(()=>window.copilot.call('snapshot'))).settings.autoDetect,false);
    },
  );
  await page.getByRole("button", { name: "近透明悬浮", exact: true }).click();
  await page.getByLabel("悬浮问题").waitFor();
  assert.equal(await page.locator(".usage-view textarea").count(), 2);
  assert.equal(
    await app.evaluate(
      ({ BrowserWindow }) => BrowserWindow.getAllWindows().length,
    ),
    1,
  );
  await page.screenshot({
    path: resolve(output, "usage-v02.png"),
    omitBackground: true,
  });
} catch (e) {
  await app
    .firstWindow()
    .then((p) => p.screenshot({ path: resolve(output, "failure.png") }))
    .catch(() => {});
  results.push({ name: "v02 suite", status: "failed", error: e.stack });
  throw e;
} finally {
  await writeFile(
    resolve(
      output,
      packaged ? "packaged-v02-results.json" : "v02-results.json",
    ),
    JSON.stringify(
      {
        results,
        posts: posts.map((p) => ({ image: p.image, chars: p.text.length, imageCheck: p.imageCheck })),
      },
      null,
      2,
    ),
  );
  await app.close();
  await new Promise((r) => server.close(r));
}
