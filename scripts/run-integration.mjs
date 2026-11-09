import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
const python = resolve(
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python",
);
if (!existsSync(python)) {
  console.error("请先按 README 初始化本地语音环境。");
  process.exit(1);
}
for (const script of [
  "scripts/create-fixtures.py",
  "scripts/prepare-speech-fixture.py",
]) {
  const result = spawnSync(python, [script], { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
for (const script of [
  "scripts/desktop-test.mjs",
  "scripts/advanced-test.mjs",
  "scripts/v02-test.mjs",
  "scripts/compatible-network-test.mjs",
  "scripts/loopback-test.mjs",
  "scripts/privacy-test.mjs",
  "scripts/recognition-chain-test.mjs",
  "scripts/background-start-test.mjs",
]) {
  const result = spawnSync(process.execPath, [script], { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
