import type { SpeechRequest, SpeechResult } from "../shared/types";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { existsSync, readdirSync, unlinkSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
export class Speech {
  private child?: ChildProcessWithoutNullStreams;
  private ready?: Promise<void>;
  private queue: {
    id: string;
    request: SpeechRequest;
    resolve: (result: SpeechResult) => void;
    reject: (error: Error) => void;
  }[] = [];
  private active?: string;
  private pending = new Map<
    string,
    {
      resolve: (value: SpeechResult) => void;
      request: SpeechRequest;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  constructor(private script: string) {}
  async start(python: string, model: string) {
    if (this.ready) return this.ready;
    if (!existsSync(python) || !existsSync(model))
      throw new Error("请在设置中选择有效的 Python 和本地 Whisper 模型目录。");
    this.ready = new Promise((resolve, reject) => {
      const runtimeId = randomUUID();
      const child = spawn(python, ["-u", this.script, model, runtimeId], {
        windowsHide: true,
        env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      });
      this.child = child;
      const timer = setTimeout(() => {
        reject(new Error("本地转录引擎初始化超时，请检查依赖和模型。"));
        this.stop();
      }, 90000);
      createInterface({ input: child.stdout }).on("line", (line) => {
        if (this.child !== child) return;
        try {
          const r = JSON.parse(line);
          if (r.ready) {
            clearTimeout(timer);
            resolve();
          }
          if (r.fatal) {
            clearTimeout(timer);
            reject(new Error(r.fatal));
            this.stop();
          }
          if (r.id) {
            const job = this.pending.get(r.id);
            if (job) {
              clearTimeout(job.timer);
              this.pending.delete(r.id);
              r.error
                ? job.reject(new Error(r.error))
                : job.resolve({
                    text: r.text,
                    utteranceId: job.request.utteranceId,
                    revision: job.request.revision,
                    final: job.request.final,
                  });
              this.active = undefined;
              this.dispatch();
            }
          }
        } catch {
          /* third party output is not protocol */
        }
      });
      child.stderr.on("data", () => {
        /* Do not retain third-party diagnostics containing user paths */
      });
      child.on("error", () => {
        clearTimeout(timer);
        reject(new Error("无法启动 Python，请检查路径和本地依赖。"));
        if (this.child === child) this.stop();
      });
      child.on("exit", () => {
        clearTimeout(timer);
        reject(new Error("本地转录引擎已退出，请检查 faster-whisper 和模型。"));
        if (this.child === child) {
          this.child = undefined;
          this.ready = undefined;
          for (const job of this.pending.values()) {
            clearTimeout(job.timer);
            job.reject(new Error("转录已停止"));
          }
          this.pending.clear();
          this.active = undefined;
          for (const queued of this.queue)
            queued.reject(new Error("转录已停止"));
          this.queue = [];
        }
        try {
          for (const file of readdirSync(tmpdir()))
            if (
              file.startsWith(`interview-copilot-audio-${runtimeId}-`) &&
              file.endsWith(".wav")
            ) {
              try {
                unlinkSync(join(tmpdir(), file));
              } catch {}
            }
        } catch {}
      });
    });
    return this.ready;
  }
  async transcribe(
    input: string | SpeechRequest,
  ): Promise<string | SpeechResult> {
    const legacy = typeof input === "string";
    const request: SpeechRequest = legacy
      ? { audio: input, utteranceId: randomUUID(), revision: 1, final: true }
      : input;
    if (!this.child) throw new Error("转录引擎未就绪");
    const result = await new Promise<SpeechResult>((resolve, reject) => {
      const kept: typeof this.queue = [];
      for (const job of this.queue) {
        if (
          job.request.utteranceId === request.utteranceId &&
          !job.request.final
        )
          job.resolve({
            text: "",
            utteranceId: job.request.utteranceId,
            revision: job.request.revision,
            final: false,
            skipped: true,
          });
        else kept.push(job);
      }
      this.queue = kept;
      if (!request.final && this.queue.length >= 2) {
        resolve({
          text: "",
          utteranceId: request.utteranceId,
          revision: request.revision,
          final: false,
          skipped: true,
        });
        return;
      }
      if (this.queue.length >= 8) {
        reject(new Error("本地转录无法跟上音频，请使用较小模型"));
        return;
      }
      this.queue.push({ id: randomUUID(), request, resolve, reject });
      this.dispatch();
    });
    return legacy ? result.text : result;
  }
  private dispatch() {
    if (this.active || !this.child) return;
    const next = this.queue.shift();
    if (!next) return;
    this.active = next.id;
    const timer = setTimeout(() => this.stop(), 90000);
    this.pending.set(next.id, { ...next, timer });
    const child = this.child;
    child.stdin.write(
      JSON.stringify({
        id: next.id,
        audio: next.request.audio,
        final: next.request.final,
      }) + "\n",
      (error) => {
        if (error && this.child === child && this.active === next.id) {
          this.pending.get(next.id)?.reject(new Error("本地转录连接中断"));
          this.stop();
        }
      },
    );
  }
  stop() {
    this.child?.kill();
    this.child = undefined;
    this.ready = undefined;
    for (const job of this.pending.values()) {
      clearTimeout(job.timer);
      job.reject(new Error("转录已停止"));
    }
    this.pending.clear();
    this.active = undefined;
    for (const job of this.queue) job.reject(new Error("转录已停止"));
    this.queue = [];
  }
}
