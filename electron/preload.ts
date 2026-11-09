import { contextBridge, ipcRenderer } from "electron";
import type { Result } from "../shared/types";
contextBridge.exposeInMainWorld("copilot", {
  async call(method: string, data?: unknown) {
    const r: Result<unknown> = await ipcRenderer.invoke(
      "copilot",
      method,
      data,
    );
    if (!r.ok) throw new Error(r.error || "操作失败");
    return r.value;
  },
  onControl(callback: (command: string) => void) {
    const listener = (_event: unknown, command: string) => callback(command);
    ipcRenderer.on("control", listener);
    return () => ipcRenderer.removeListener("control", listener);
  },
  onStream(callback: (event: unknown) => void) {
    const listener = (_event: unknown, data: unknown) => callback(data);
    ipcRenderer.on("stream", listener);
    return () => ipcRenderer.removeListener("stream", listener);
  },
});
