import { utilityProcess, type UtilityProcess } from "electron";
export class LocalOCR {
  private child?: UtilityProcess;
  private ready?: Promise<void>;
  private readyReject?: (error: Error) => void;
  private pending?: {
    id: number;
    resolve: (value: { text: string; language: string }) => void;
    reject: (error: Error) => void;
  };
  private sequence = 0;
  private busy = false;
  private epoch = 0;
  constructor(
    private langPath: string,
    private modulePath: string,
    private runnerPath: string,
  ) {}
  private start() {
    if (this.ready) return this.ready;
    this.ready = new Promise<void>((resolve, reject) => {
      this.readyReject = reject;
      const child = utilityProcess.fork(
        this.runnerPath,
        [this.modulePath, this.langPath],
        { serviceName: "Interview Assistant Local OCR", stdio: "ignore" },
      );
      this.child = child;
      child.on(
        "message",
        (message: {
          ready?: boolean;
          fatal?: string;
          id?: number;
          text?: string;
          error?: string;
        }) => {
          if (child !== this.child) return;
          if (message.ready) {
            this.readyReject = undefined;
            resolve();
          }
          if (message.fatal) {
            reject(new Error("本地 OCR 初始化失败：" + message.fatal));
            this.stop();
          }
          if (this.pending && message.id === this.pending.id) {
            const pending = this.pending;
            this.pending = undefined;
            if (message.error)
              pending.reject(new Error("本地 OCR 失败：" + message.error));
            else
              pending.resolve({
                text: message.text || "",
                language: "eng + chi_sim（本地）",
              });
          }
        },
      );
      child.on("exit", (code) => {
        if (child !== this.child) return;
        this.child = undefined;
        this.ready = undefined;
        this.readyReject = undefined;
        reject(new Error(`本地 OCR 进程退出（${code}），可重新识别`));
        this.pending?.reject(new Error(`本地 OCR 进程退出（${code}）`));
        this.pending = undefined;
      });
      child.on("error", () => {
        if (child === this.child) this.stop();
      });
    });
    return this.ready;
  }
  async recognize(image: Buffer) {
    if (this.busy) throw new Error("OCR 正在处理中，请等待");
    this.busy = true;
    const epoch = this.epoch;
    const timer = setTimeout(
      () => this.stop("本地 OCR 超时（45 秒），请缩小选区后重试"),
      45000,
    );
    try {
      await this.start();
      if (epoch !== this.epoch || !this.child) throw new Error("OCR 已取消");
      return await new Promise<{ text: string; language: string }>(
        (resolve, reject) => {
          const id = ++this.sequence;
          this.pending = { id, resolve, reject };
          this.child!.postMessage({ id, image });
        },
      );
    } catch (error) {
      this.stop();
      throw error;
    } finally {
      clearTimeout(timer);
      this.busy = false;
    }
  }
  stop(message = "OCR 已停止") {
    this.epoch++;
    const child = this.child;
    this.child = undefined;
    this.ready = undefined;
    this.readyReject?.(new Error(message));
    this.readyReject = undefined;
    this.pending?.reject(new Error(message));
    this.pending = undefined;
    child?.kill();
  }
}
