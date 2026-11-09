import { describe, it, expect } from "vitest";
import {
  extractProfile,
  refreshProfile,
  validateProfile,
} from "../shared/profile";
import { retrieve } from "../shared/engine";
describe("可追溯个人资料字段", () => {
  it("同一段事实不因为属于多个字段而重复挤占检索上下文", () => {
    const content =
      "我负责 React 和 TypeScript 桌面界面开发，使用 Electron 进行窗口管理。";
    const result = retrieve("React 项目的窗口管理方案", [
      {
        id: "a",
        title: "项目",
        content,
        kind: "项目",
        updatedAt: "now",
        profile: extractProfile(content),
      },
    ]);
    expect(result).toHaveLength(1);
  });
  it("按原文提取字段与行号，缺失成果保持空白", () => {
    const p = extractProfile(
      "教育背景\n某大学 机械工程硕士\n技术栈：MATLAB、Python\n个人职责\n负责温度控制建模",
    );
    expect(p.fields.education.value).toBe("某大学 机械工程硕士");
    expect(p.fields.education.sourceLines).toEqual([2]);
    expect(p.fields.skills.value).toContain("Python");
    expect(p.fields.achievements.value).toBe("");
    expect(p.fields.responsibilities.reviewed).toBe(false);
  });
  it("原文修改后更新自动字段、保留人工补充，允许清空字段", () => {
    const p = extractProfile("技术栈：Python");
    p.fields.target = {
      value: "机械工程师",
      sourceLines: [],
      origin: "manual",
      reviewed: true,
    };
    const next = refreshProfile("技术栈：MATLAB", p);
    expect(next.fields.target.value).toBe("机械工程师");
    expect(next.fields.skills.value).toBe("MATLAB");
    next.fields.target.value = "";
    expect(validateProfile(next).fields.target.value).toBe("");
  });
  it("结构化信息参与检索并标注是否已核对", () => {
    const profile = extractProfile("");
    profile.fields.education = {
      value: "机械工程硕士",
      origin: "manual",
      reviewed: true,
      sourceLines: [],
    };
    const result = retrieve("请介绍你的教育背景", [
      {
        id: "a",
        title: "简历",
        content: "个人介绍",
        kind: "简历",
        updatedAt: "now",
        profile,
      },
    ]);
    expect(result[0].excerpt).toContain("机械工程硕士");
    expect(result[0].excerpt).toContain("已人工核对");
  });
});
