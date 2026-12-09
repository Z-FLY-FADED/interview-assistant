import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import type { NativeCaptionRead } from "../shared/types";

export function parseNativeCaption(line: string): NativeCaptionRead {
  const value = JSON.parse(line.replace(/^\uFEFF/, ""));
  if (value?.status === "ready" && typeof value.text === "string" &&
      typeof value.windowHandle === "string" && /^[1-9][0-9]{0,15}$/.test(value.windowHandle)) {
    return { status: "ready", windowHandle: value.windowHandle, text: value.text.slice(-1600) };
  }
  if (value?.status === "window-missing" || value?.status === "multiple-windows" ||
      value?.status === "text-unavailable" || value?.status === "cannot-hide") return { status: value.status };
  throw new Error("字幕控件返回格式异常，请重试或框选字幕区域");
}

type Pending = {
  promise: Promise<NativeCaptionRead>;
  resolve: (value: NativeCaptionRead) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};
type Session = {
  child: ChildProcessWithoutNullStreams;
  closed: Promise<void>;
  pending?: Pending;
};

export class WindowsCaptions {
  private session?: Session;
  private closing = Promise.resolve();
  private epoch = 0;

  constructor(private readonly script: () => string) {}

  private open(): Session {
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-MTA", "-ExecutionPolicy", "Bypass",
      "-File", this.script(), "-Source", "windows", "-Embedded"], { windowsHide: true });
    const closed = new Promise<void>(resolve => child.once("close", resolve));
    const session: Session = { child, closed };
    this.session = session;
    const fail = (message: string) => {
      const pending = session.pending;
      if (!pending) return;
      session.pending = undefined;
      clearTimeout(pending.timer);
      pending.reject(new Error(message));
    };
    child.on("error", () => fail("Windows 实时字幕启动失败"));
    child.stdin.on("error", () => fail("Windows 实时字幕连接已关闭"));
    child.stderr.resume();
    child.once("close", () => {
      if (this.session === session) this.session = undefined;
      fail("Windows 实时字幕连接已关闭");
    });
    createInterface({ input: child.stdout }).on("line", line => {
      const pending = session.pending;
      if (!pending) return;
      try {
        pending.resolve(parseNativeCaption(line));
        clearTimeout(pending.timer);
        session.pending = undefined;
      } catch {
        fail("Windows 实时字幕返回格式异常");
      }
    });
    return session;
  }

  async read(): Promise<NativeCaptionRead> {
    const epoch = this.epoch;
    await this.closing;
    if (epoch !== this.epoch) throw new Error("字幕读取已取消");
    const existing = this.session;
    const session = existing ?? this.open();
    if (session.pending) return session.pending.promise;
    let settle!: Pick<Pending, "resolve" | "reject">;
    const promise = new Promise<NativeCaptionRead>((resolve, reject) => { settle = { resolve, reject }; });
    const timer = setTimeout(() => {
      settle.reject(new Error("Windows 实时字幕连接超时，请重试"));
      if (this.session === session) void this.stop();
    }, existing ? 3500 : 11000);
    session.pending = { promise, ...settle, timer };
    if (existing) session.child.stdin.write("read\n");
    return promise;
  }

  stop(): Promise<void> {
    this.epoch++;
    const session = this.session;
    if (!session) return this.closing;
    this.session = undefined;
    if (session.pending) {
      clearTimeout(session.pending.timer);
      session.pending.reject(new Error("字幕读取已取消"));
      session.pending = undefined;
    }
    // Closing stdin also lets the worker restore the previous display state after an app exit.
    session.child.stdin.end();
    this.closing = session.closed;
    return this.closing;
  }
}
