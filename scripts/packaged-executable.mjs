import { existsSync } from "node:fs";
import { resolve } from "node:path";
import packageInfo from "../package.json" with { type: "json" };

export function resolvePackagedExecutable() {
  if (process.env.COPILOT_PACKAGED_EXE) {
    return resolve(process.env.COPILOT_PACKAGED_EXE);
  }
  const current = resolve("release/win-unpacked", `${packageInfo.build.productName}.exe`);
  const legacy = resolve("release/win-unpacked", "Interview Copilot.exe");
  return !existsSync(current) && existsSync(legacy) ? legacy : current;
}
