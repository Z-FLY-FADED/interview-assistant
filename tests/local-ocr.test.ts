import { describe, it, expect, vi, beforeEach } from "vitest";
import { EventEmitter } from "node:events";
const control = vi.hoisted(() => ({ child: undefined as any, ready: true }));
vi.mock("electron", () => ({
  utilityProcess: {
    fork: () => {
      const child = new EventEmitter() as any;
      child.kill = vi.fn(() => true);
      child.postMessage = vi.fn(({ id }: any) =>
        queueMicrotask(() => child.emit("message", { id, text: "OCR QA" })),
      );
      control.child = child;
      if (control.ready)
        queueMicrotask(() => child.emit("message", { ready: true }));
      return child;
    },
  },
}));
import { LocalOCR } from "../electron/local-ocr";
describe("OCR 独立进程错误恢复", () => {
  beforeEach(() => {
    control.ready = true;
  });
  it("识别后可释放独立进程", async () => {
    const ocr = new LocalOCR("langs", "module", "runner");
    expect(await ocr.recognize(Buffer.from("fixture"))).toEqual({
      text: "OCR QA",
      language: "eng + chi_sim（本地）",
    });
    ocr.stop();
    expect(control.child.kill).toHaveBeenCalled();
  });
  it("初始化时退出只拒绝当前操作，下一次可以恢复", async () => {
    control.ready = false;
    const ocr = new LocalOCR("langs", "module", "runner");
    const failed = ocr.recognize(Buffer.from("fixture"));
    control.child.emit("exit", 1);
    await expect(failed).rejects.toThrow("进程退出");
    control.ready = true;
    expect((await ocr.recognize(Buffer.from("fixture"))).text).toBe("OCR QA");
    ocr.stop();
  });
  it("暂停时取消初始化，避免悬挂请求", async () => {
    control.ready = false;
    const ocr = new LocalOCR("langs", "module", "runner");
    const job = ocr.recognize(Buffer.from("fixture"));
    ocr.stop();
    await expect(job).rejects.toThrow("停止");
    expect(control.child.kill).toHaveBeenCalled();
  });
});
