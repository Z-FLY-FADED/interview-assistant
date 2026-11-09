import { describe, it, expect, vi } from "vitest";
import { tmpdir } from "node:os";
const mock = vi.hoisted(() => ({
  child: undefined as any,
  written: [] as any[],
}));
vi.mock("node:child_process", async () => {
  const { EventEmitter } = await import("node:events");
  const { PassThrough } = await import("node:stream");
  return {
    spawn: () => {
      mock.written = [];
      const child = new EventEmitter() as any;
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.stdin = {
        write: (line: string) => mock.written.push(JSON.parse(line)),
      };
      child.kill = () => queueMicrotask(() => child.emit("exit", 0));
      mock.child = child;
      queueMicrotask(() =>
        child.stdout.write(JSON.stringify({ ready: true }) + "\n"),
      );
      return child;
    },
  };
});
import { Speech } from "../electron/speech";
const reply = (text: string) => {
  const job = mock.written.at(-1);
  mock.child.stdout.write(JSON.stringify({ id: job.id, text }) + "\n");
};
describe("临时转录队列", () => {
  it("已停止的旧进程迟到消息不会终止新会话", async () => {
    const speech = new Speech("worker");
    await speech.start(process.execPath, tmpdir());
    const old = mock.child;
    speech.stop();
    await speech.start(process.execPath, tmpdir());
    old.stdout.write(JSON.stringify({ fatal: "old session" }) + "\n");
    old.emit("error", new Error("old process"));
    const job = speech.transcribe("fixture");
    reply("新会话正常");
    await expect(job).resolves.toBe("新会话正常");
    speech.stop();
  });
  it("合并过时临时任务，最终分句优先，不返回原始音频", async () => {
    const speech = new Speech("worker");
    await speech.start(process.execPath, tmpdir());
    const request = {
      audio: "audio-qa",
      utteranceId: "sentence",
      revision: 1,
      final: false,
    };
    const first = speech.transcribe(request);
    const old = speech.transcribe({ ...request, revision: 2 });
    const latest = speech.transcribe({ ...request, revision: 3 });
    const final = speech.transcribe({ ...request, revision: 4, final: true });
    expect(((await old) as any).skipped).toBe(true);
    expect(((await latest) as any).skipped).toBe(true);
    expect(mock.written).toHaveLength(1);
    reply("临时文本");
    expect(((await first) as any).final).toBe(false);
    expect(mock.written).toHaveLength(2);
    expect(mock.written[1].final).toBe(true);
    reply("最终文本");
    const result = (await final) as any;
    expect(result.text).toBe("最终文本");
    expect(result.final).toBe(true);
    expect(result.audio).toBeUndefined();
    speech.stop();
  });
  it("停止时取消当前和队列中的任务", async () => {
    const speech = new Speech("worker");
    await speech.start(process.execPath, tmpdir());
    const a = speech.transcribe({
      audio: "a",
      utteranceId: "1",
      revision: 1,
      final: true,
    });
    const b = speech.transcribe({
      audio: "b",
      utteranceId: "2",
      revision: 1,
      final: true,
    });
    speech.stop();
    await expect(a).rejects.toThrow("停止");
    await expect(b).rejects.toThrow("停止");
  });
});
