import { createServer } from "node:http";
import { _electron as electron } from "playwright";
import { strict as assert } from "node:assert";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
const calls = [];
const server = createServer((req, res) => {
  calls.push({ method: req.method, url: req.url });
  if (req.url === "/v1/models") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        data: [{ id: "embedding-test" }, { id: "local-qa-text" }],
      }),
    );
    return;
  }
  if (req.url === "/v1/chat/completions") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      try {
        const json = JSON.parse(body);
        assert.equal(json.model, "local-qa-text");
        assert.equal(json.stream, true);
        assert.ok(json.messages.some((m) => m.role === "user"));
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(
          "data: " +
            JSON.stringify({
              choices: [
                {
                  delta: { content: "本地 HTTP 兼容接口验证通过。" },
                  finish_reason: null,
                },
              ],
            }) +
            "\n\n",
        );
        res.end(
          "data: " +
            JSON.stringify({
              choices: [{ delta: {}, finish_reason: "stop" }],
            }) +
            "\n\ndata: [DONE]\n\n",
        );
      } catch (e) {
        res.writeHead(400);
        res.end(JSON.stringify({ error: { message: e.message } }));
      }
    });
    return;
  }
  res.writeHead(404);
  res.end("{}");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}`;
const env = {
  ...process.env,
  COPILOT_DATA_DIR: resolve(".test-data", `network-${Date.now()}`),
};
delete env.ELECTRON_RUN_AS_NODE;
const packaged = process.env.COPILOT_PACKAGED_EXE;
const app = await electron.launch({
  executablePath: packaged,
  args: packaged ? [] : ["."],
  env,
});
try {
  const page = await app.firstWindow();
  await page.getByLabel("悬浮问题").waitFor();
  await page
    .getByRole("button", { name: "打开管理界面" })
    .evaluate((b) => b.click());
  await page
    .getByRole("button", { name: "设置", exact: true })
    .evaluate((b) => b.click());
  await page.getByLabel("API URL", { exact: true }).fill(url);
  await page.getByRole("button", { name: "保存并连接", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "已连接" }).waitFor();
  assert.equal(await page.getByLabel("文本模型").inputValue(), "local-qa-text");
  assert.equal(
    (await page.evaluate(() => window.copilot.call("snapshot"))).settings
      .apiBaseUrl,
    url + "/v1",
  );
  await page
    .getByRole("button", { name: "辅助工作台", exact: true })
    .evaluate((b) => b.click());
  await page.getByLabel("当前问题").fill("请验证兼容接口。");
  await page.getByRole("button", { name: "生成回答", exact: true }).click();
  await page.waitForFunction(() =>
    document
      .querySelector('textarea[aria-label="回答内容（可编辑）"]')
      ?.value.includes("HTTP 兼容接口验证通过"),
  );
  assert.equal(calls.filter((c) => c.method === "POST").length, 1);
  await writeFile(
    "output/qa/network-results.json",
    JSON.stringify(
      {
        status: "passed",
        calls,
        note: "Real HTTP against local QA server; no external provider request or fee",
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS real local HTTP model discovery, /v1 fallback, automatic model selection and Chat SSE",
  );
} finally {
  await app.close();
  await new Promise((r) => server.close(r));
}
