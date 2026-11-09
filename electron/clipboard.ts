import { clipboard } from "electron";
import { execFile } from "node:child_process";
export async function copyVerified(text: string, scriptPath: string) {
  try {
    await clipboard.writeText(text);
    if ((await clipboard.readText()) === text) return;
  } catch {}
  if (process.platform !== "win32")
    throw new Error("剪贴板写入未能核实，请选中文字后手动复制");
  await new Promise<void>((resolve, reject) => {
    const child = execFile(
      "powershell.exe",
      [
        "-STA",
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        scriptPath,
      ],
      { windowsHide: true, timeout: 8000, maxBuffer: 2000, encoding: "utf8" },
      (error, stdout) => {
        if (error)
          return reject(
            new Error(
              "Windows 剪贴板被占用或不可用，请稍后重试或选中文字手动复制",
            ),
          );
        try {
          if (JSON.parse(stdout).verified === true) resolve();
          else reject(new Error("剪贴板写入未能核实"));
        } catch {
          reject(new Error("剪贴板写入未能核实"));
        }
      },
    );
    child.stdin?.on("error", () => {});
    child.stdin?.end(Buffer.from(text, "utf8").toString("base64"));
  });
}
