import { _electron as electron } from "playwright";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { resolvePackagedExecutable } from "./packaged-executable.mjs";
const env = {
  ...process.env,
  COPILOT_DATA_DIR: resolve(".test-data", `ocr-probe-${Date.now()}`),
  ELECTRON_ENABLE_LOGGING: "1",
};
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  executablePath: resolvePackagedExecutable(),
  args: [],
  env,
});
let log = "";
app.process().stderr.on("data", (d) => {
  log += d;
  console.log(String(d).slice(0, 1500));
});
app.process().stdout.on("data", (d) => {
  log += d;
  console.log(String(d).slice(0, 1500));
});
app.process().on("exit", (code, signal) => console.log("EXIT", code, signal));
try {
  const p = await app.firstWindow();
  await p.getByLabel("悬浮问题").waitFor();
  console.log("OCR start");
  const bytes = await readFile("output/qa/ocr-capture.png");
  const result = await p.evaluate(
    (image) => window.copilot.call("ocr", image),
    "data:image/png;base64," + bytes.toString("base64"),
  );
  console.log("OCR result", result);
} finally {
  await writeFile("output/qa/packaged-ocr.log", log);
  await app.close().catch(() => {});
}
