import initSqlJs, { type Database } from "sql.js";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
  copyFileSync,
  lstatSync,
  readdirSync,
  unlinkSync,
} from "node:fs";
import {
  extractProfile,
  refreshProfile,
  validateProfile,
} from "../shared/profile";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { HistoryItem, Material, Settings } from "../shared/types";
export const defaults: Settings = {
  theme: "dark",
  accent: "mint",
  mode: "interview",
  opacity: 1,
  alwaysOnTop: true,
  compact: false,
  shortcut: "CommandOrControl+Shift+Space",
  saveHistory: true,
  answerStyle: "标准",
  pythonPath: "",
  modelPath: "",
  autoDetect: false,
  cloudEnabled: false,
  answerBackend: "api",
  gptSearchFast: false,
  model: "",
  apiBaseUrl: "https://api.openai.com/v1",
  apiProtocol: "auto",
  overlay: true,
  overlayBackground: 0.04,
  overlayText: "dark",
  clickThrough: false,
  visionEnabled: false,
  captureProtection: false,
  closeToTray: false,
  startInBackground: false,
  showTaskbarIcon: true,
  showTrayIcon: true,
};
export class Store {
  private db!: Database;
  constructor(public dir: string) {}
  async init(wasm: string) {
    mkdirSync(this.dir, { recursive: true });
    const SQL = await initSqlJs({ locateFile: () => wasm });
    const file = join(this.dir, "copilot.sqlite");
    this.db = new SQL.Database(
      existsSync(file) ? readFileSync(file) : undefined,
    );
    this.db.run(
      "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS materials (id TEXT PRIMARY KEY,title TEXT,kind TEXT,content TEXT,updatedAt TEXT); CREATE TABLE IF NOT EXISTS history (id TEXT PRIMARY KEY,question TEXT,prompt TEXT,mode TEXT,createdAt TEXT,type TEXT,answer TEXT);",
    );
    if (
      !this.rows<{ name: string }>("PRAGMA table_info(materials)").some(
        (column) => column.name === "profile",
      )
    ) {
      if (existsSync(file)) {
        const backup = join(this.dir, "copilot.pre-0.2.sqlite");
        if (!existsSync(backup)) copyFileSync(file, backup);
      }
      this.db.run(
        "ALTER TABLE materials ADD COLUMN profile TEXT NOT NULL DEFAULT '{}'",
      );
    }
    this.flush();
  }
  private rows<T>(sql: string): T[] {
    const s = this.db.prepare(sql);
    const out: T[] = [];
    try {
      while (s.step()) out.push(s.getAsObject() as T);
    } finally {
      s.free();
    }
    return out;
  }
  flush() {
    const file = join(this.dir, "copilot.sqlite");
    writeFileSync(file + ".tmp", this.db.export());
    renameSync(file + ".tmp", file);
  }
  settings(): Settings {
    const r = this.rows<{ value: string }>(
      "SELECT value FROM settings WHERE key='preferences'",
    );
    return { ...defaults, ...(r[0] ? JSON.parse(r[0].value) : {}) };
  }
  setSettings(patch: Partial<Settings>) {
    const next = { ...this.settings(), ...patch };
    this.db.run("INSERT OR REPLACE INTO settings VALUES ('preferences',?)", [
      JSON.stringify(next),
    ]);
    this.flush();
    return next;
  }
  getValue(key: string) {
    return this.rows<{ key: string; value: string }>(
      "SELECT key,value FROM settings",
    ).find((x) => x.key === key)?.value;
  }
  setValue(key: string, value: string) {
    this.db.run("INSERT OR REPLACE INTO settings VALUES (?,?)", [key, value]);
    this.flush();
  }
  materials() {
    return this.rows<Omit<Material, "profile"> & { profile: string }>(
      "SELECT * FROM materials ORDER BY updatedAt DESC",
    ).map((row) => {
      let profile;
      try {
        profile = validateProfile(JSON.parse(row.profile));
      } catch {
        profile = extractProfile(row.content);
      }
      return { ...row, profile };
    });
  }
  saveMaterial(input: Partial<Material>) {
    const item = {
      id: input.id || randomUUID(),
      title: input.title?.trim() || "未命名资料",
      kind: input.kind || "技术笔记",
      content: input.content || "",
      updatedAt: new Date().toISOString(),
      profile: input.profile
        ? validateProfile(input.profile)
        : refreshProfile(
            input.content || "",
            this.materials().find((m) => m.id === input.id)?.profile,
          ),
    };
    this.db.run(
      "INSERT OR REPLACE INTO materials (id,title,kind,content,updatedAt,profile) VALUES (?,?,?,?,?,?)",
      [
        item.id,
        item.title,
        item.kind,
        item.content,
        item.updatedAt,
        JSON.stringify(item.profile),
      ],
    );
    this.flush();
    return item;
  }
  deleteMaterial(id: string) {
    this.db.run("DELETE FROM materials WHERE id=?", [id]);
    this.flush();
  }
  history() {
    return this.rows<HistoryItem>(
      "SELECT * FROM history ORDER BY createdAt DESC LIMIT 200",
    );
  }
  saveHistory(
    question: string,
    prompt: string,
    mode: string,
    type: string,
    answer = "",
  ) {
    this.db.run("INSERT INTO history VALUES (?,?,?,?,?,?,?)", [
      randomUUID(),
      question,
      prompt,
      mode,
      new Date().toISOString(),
      type,
      answer,
    ]);
    this.db.run(
      "DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY createdAt DESC LIMIT 200)",
    );
    this.flush();
  }
  clearHistory() {
    this.db.run("DELETE FROM history");
    this.db.run("VACUUM");
    this.flush();
  }
  deleteAll() {
    this.db.run(
      "DELETE FROM materials; DELETE FROM history; DELETE FROM settings; VACUUM;",
    );
    this.flush();
    const migration = join(this.dir, "copilot.pre-0.2.sqlite");
    if (existsSync(migration)) unlinkSync(migration);
    const root = join(this.dir, "backups");
    if (existsSync(root)) {
      if (lstatSync(root).isSymbolicLink())
        throw new Error(
          "活动数据已清空，但备份目录为链接，未跟随删除；请手动处理备份",
        );
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (
          !entry.isDirectory() ||
          entry.isSymbolicLink() ||
          !/^\d{8}-\d{6}(?:-[\w-]+)?$/.test(entry.name)
        )
          continue;
        const folder = join(root, entry.name);
        for (const file of readdirSync(folder, { withFileTypes: true }))
          if (
            file.isFile() &&
            !file.isSymbolicLink() &&
            /^(copilot(?:\.pre-[\d.]+)?\.sqlite(?:\.tmp)?|api-key\.enc(?:\.tmp)?)$/.test(
              file.name,
            )
          )
            unlinkSync(join(folder, file.name));
      }
    }
  }
}
