import { it, expect } from "vitest";
import initSqlJs from "sql.js";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Store } from "../electron/store";
it("0.1.1 数据库升级保留原文、历史、设置并备份旧文件", async () => {
  const dir = mkdtempSync(join(tmpdir(), "copilot-upgrade-"));
  try {
    const wasm = resolve("node_modules/sql.js/dist/sql-wasm.wasm");
    const SQL = await initSqlJs({ locateFile: () => wasm });
    const old = new SQL.Database();
    old.run(
      "CREATE TABLE materials(id TEXT PRIMARY KEY,title TEXT,kind TEXT,content TEXT,updatedAt TEXT);",
    );
    old.run("CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);");
    old.run("INSERT INTO settings VALUES ('preferences', ?)", [JSON.stringify({ compact: true })]);
    old.run("INSERT INTO materials VALUES (?,?,?,?,?)", [
      "resume",
      "简历",
      "简历",
      "教育背景\n某大学硕士",
      "now",
    ]);
    const original = Buffer.from(old.export());
    writeFileSync(join(dir, "copilot.sqlite"), original);
    const store = new Store(dir);
    await store.init(wasm);
    expect(store.settings()).toMatchObject({ compact: true, theme: "dark", accent: "mint" });
    expect(store.materials()[0].content).toBe("教育背景\n某大学硕士");
    expect(store.materials()[0].profile?.fields.education.value).toBe(
      "某大学硕士",
    );
    expect(existsSync(join(dir, "copilot.pre-0.2.sqlite"))).toBe(true);
    expect(readFileSync(join(dir, "copilot.pre-0.2.sqlite"))).toEqual(original);
    const item = store.materials()[0];
    item.profile!.fields.target = {
      value: "机械工程师",
      origin: "manual",
      reviewed: true,
      sourceLines: [],
    };
    store.saveMaterial(item);
    const reopened = new Store(dir);
    await reopened.init(wasm);
    expect(reopened.materials()[0].profile?.fields.target.value).toBe(
      "机械工程师",
    );
    const backup = join(dir, "backups", "20261030-000001");
    mkdirSync(backup, { recursive: true });
    writeFileSync(join(backup, "copilot.sqlite"), "backup");
    writeFileSync(join(backup, "api-key.enc"), "encrypted-fixture");
    writeFileSync(join(backup, "original.txt"), "preserve");
    reopened.deleteAll();
    expect(existsSync(join(dir, "copilot.pre-0.2.sqlite"))).toBe(false);
    expect(existsSync(join(backup, "copilot.sqlite"))).toBe(false);
    expect(existsSync(join(backup, "api-key.enc"))).toBe(false);
    expect(existsSync(join(backup, "original.txt"))).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
