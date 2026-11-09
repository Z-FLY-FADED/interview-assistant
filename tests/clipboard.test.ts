import { describe, it, expect, vi, beforeEach } from "vitest";
const mock = vi.hoisted(() => ({
  text: "",
  nativeOk: true,
  bridgeOk: true,
  args: [] as string[],
  payload: "",
  calls: 0,
}));
vi.mock("electron", () => ({
  clipboard: {
    writeText: async (text: string) => {
      if (mock.nativeOk) mock.text = text;
    },
    readText: async () => mock.text,
  },
}));
vi.mock("node:child_process", () => ({
  execFile: (
    _exe: string,
    args: string[],
    _opts: unknown,
    callback: (error: Error | null, stdout: string) => void,
  ) => {
    mock.calls++;
    mock.args = args;
    return {
      stdin: {
        on: () => {},
        end: (payload: string) => {
          mock.payload = payload;
          queueMicrotask(() =>
            callback(
              mock.bridgeOk ? null : new Error("locked"),
              mock.bridgeOk ? '{"verified":true}' : "",
            ),
          );
        },
      },
    };
  },
}));
import { copyVerified } from "../electron/clipboard";
describe("复制完成与错误真实性", () => {
  beforeEach(() => {
    mock.text = "";
    mock.nativeOk = true;
    mock.bridgeOk = true;
    mock.calls = 0;
  });
  it("原生写入必须完成并读回一致，才返回成功", async () => {
    await copyVerified("QA", "bridge.ps1");
    expect(mock.text).toBe("QA");
    expect(mock.calls).toBe(0);
  });
  it.skipIf(process.platform !== "win32")(
    "Windows 后备使用 stdin，不将用户文字拼接到命令",
    async () => {
      mock.nativeOk = false;
      const text = "中文 $() ` QA";
      await copyVerified(text, "bridge.ps1");
      expect(mock.args.join(" ")).not.toContain(text);
      expect(Buffer.from(mock.payload, "base64").toString("utf8")).toBe(text);
    },
  );
  it.skipIf(process.platform !== "win32")(
    "系统不可用时明确失败，不返回虚假复制成功",
    async () => {
      mock.nativeOk = false;
      mock.bridgeOk = false;
      await expect(copyVerified("private-text", "bridge.ps1")).rejects.toThrow(
        "不可用",
      );
    },
  );
});
