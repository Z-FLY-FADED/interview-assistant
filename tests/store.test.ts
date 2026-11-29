import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { Store } from "../electron/store";
describe("SQLite 本地数据", () => {
  it("中文持久化、编辑删除、设置、历史和全部清理", async () => {
    const dir = mkdtempSync(join(tmpdir(), "copilot-test-"));
    try {
      const db = new Store(dir);
      const wasm = resolve("node_modules/sql.js/dist/sql-wasm.wasm");
      await db.init(wasm);
      expect(db.settings().cloudEnabled).toBe(false);
      expect(db.settings()).toMatchObject({ theme: "dark", accent: "mint" });
      const m = db.saveMaterial({
        title: "项目",
        content: "温度控制",
        kind: "简历",
      });
      db.setSettings({ mode: "practice", opacity: 0.8, theme: "light", accent: "coral" });
      db.saveHistory(
        "问题",
        "提示词",
        "practice",
        "简答题",
        "真实已完成的答案",
      );
      const reloaded = new Store(dir);
      await reloaded.init(wasm);
      expect(reloaded.materials()[0].content).toBe("温度控制");
      expect(reloaded.history()[0].answer).toBe("真实已完成的答案");
      expect(reloaded.settings()).toMatchObject({ opacity: 0.8, theme: "light", accent: "coral" });
      reloaded.saveMaterial({ ...m, content: "修改" });
      expect(reloaded.materials()).toHaveLength(1);
      reloaded.deleteMaterial(m.id);
      expect(reloaded.materials()).toHaveLength(0);
      reloaded.clearHistory();
      expect(reloaded.history()).toHaveLength(0);
      reloaded.deleteAll();
      expect(reloaded.settings().cloudEnabled).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
