import { describe, it, expect } from "vitest";
import {
  analyze,
  classify,
  isQuestion,
  questionKey,
  retrieve,
  requiresFigure,
} from "../shared/engine";
import type { Material } from "../shared/types";
const data: Material[] = [
  {
    id: "1",
    title: "温控项目",
    kind: "项目经历",
    content:
      "我负责 MATLAB 温度控制，使用 PID 对反应器进行调节。\n\n我是机械工程硕士。",
    updatedAt: "now",
  },
  {
    id: "2",
    title: "前端项目",
    kind: "项目经历",
    content: "我用 React 和 TypeScript 编写桌面界面。",
    updatedAt: "now",
  },
];
describe("题目提取与本地检索", () => {
  it("识别短追问而不把普通确认语当成问题", () => {
    expect(isQuestion("为什么？")).toBe(true);
    expect(isQuestion("怎么做？")).toBe(true);
    expect(isQuestion("好的。")).toBe(false);
  });
  it("识别转录省略礼貌词且未输出问号的面试问题", () => {
    expect(isQuestion("介绍一下你的项目经历。")).toBe(true);
    expect(isQuestion("你在项目中负责了哪些工作。")).toBe(true);
    expect(isQuestion("你是否参与过系统设计。")).toBe(true);
    expect(isQuestion("我介绍一下我的项目经历。")).toBe(false);
    expect(isQuestion("我负责项目建模和控制。")).toBe(false);
  });
  it("区分主要题型并提取完整选项", () => {
    const q = "多选题：以下哪些是编程语言？\nA. Python\nB. Java\nC. HTML";
    const a = analyze(q, "practice", "标准", []);
    expect(a.type).toBe("多选题");
    expect(a.options).toHaveLength(3);
    expect(classify("编程题：输入数组，输出最大值")).toBe("编程题");
    expect(classify("单选题\nA. a\nB. b")).toBe("单选题");
    expect(classify("判断题：是否正确？")).toBe("判断题");
  });
  it("中文和英文都能检索，仅发送相关片段", () => {
    expect(retrieve("介绍你的温度控制经验", data)[0].title).toBe("温控项目");
    const a = analyze("React 项目怎么设计？", "interview", "口语回答", data);
    expect(a.evidence[0].title).toBe("前端项目");
    expect(a.prompt).not.toContain("机械工程硕士");
    expect(a.prompt).toContain("个人事实只能引用所给资料");
  });
  it("对缺资料、缺选项和数学符号作出明确提示", () => {
    expect(
      analyze("单选题：请选择正确答案", "practice", "标准", []).warnings,
    ).toEqual(["选项可能不完整，请确认 OCR 文字和全部选项。"]);
    expect(
      analyze("计算 x²−1", "practice", "标准", []).warnings.some((x) =>
        x.includes("负号"),
      ),
    ).toBe(true);
    expect(() => analyze("", "practice", "标准", [])).toThrow();
  });
  it("归一化去重与完整问题判断", () => {
    expect(questionKey(" 什么是 PID？ ")).toBe(questionKey("什么是PID?"));
    expect(isQuestion("你好")).toBe(false);
    expect(isQuestion("请介绍一下你的项目经历。")).toBe(true);
  });
  it("仅答案先给结果，图题缺图及绘图未校核不会冒充完成", () => {
    const direct=analyze("计算车速", "practice", "仅答案", []);
    expect(direct.prompt).toContain("不重复题干");
    expect(direct.prompt).not.toContain("输出：推荐答案、解析、知识点");
    expect(requiresFigure("根据下图判断转向")).toBe(true);
    expect(analyze("根据下图画出三视图", "practice", "仅答案", []).warnings.some(w=>w.includes("没有附图"))).toBe(true);
    expect(analyze("根据下图画出三视图", "practice", "仅答案", [],false,true).warnings.some(w=>w.includes("没有附图"))).toBe(false);
  });
});
