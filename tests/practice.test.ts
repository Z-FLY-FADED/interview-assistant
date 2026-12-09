import { describe, it, expect } from "vitest";
import { collectPracticeQuestions, parseFormPracticeQuestions, parsePracticeScan, practiceReport, StablePracticeScan, uncollectedNumbers } from "../shared/practice";

describe("两类页面的题号与连续识别记录", () => {
  it("兼容实际 Windows OCR 的中点题号和中文标签空格", () => {
    expect(parsePracticeScan("1 · [ 单 选 ]\n2+2=?\n2 · [ 单 选 ]\n3+3=?").questions.map(q=>q.number)).toEqual([1,2]);
  });
  it("分离同屏选择题，并保留总题数，不将页脚当作题干", () => {
    const scan=parsePracticeScan("选择题（共2题）\n1.[单选]\n2+2=?\nA.3\nB.4\n2.[单选]\n3+3=?\nA.6\nB.7\n题目列表 (1/25)\n参考用时：20分钟\n下一题");
    expect(scan.questions.map(q=>q.number)).toEqual([1,2]);
    expect(scan.questions.every(q=>q.total===25&&!q.text.includes("参考用时"))).toBe(true);
  });
  it("读取单题页面题号，计时变化不改变正文", () => {
    const a=parsePracticeScan("第6题\n根据下表回答问题。\nA.1\nB.2\n58s\n当前时间：\n2026-11-01 20:03:33 （北京时间）");
    const b=parsePracticeScan("第6题\n根据下表回答问题。\nA.1\nB.2\n57s\n当前时间：\n2026-11-01 20:03:34 （北京时间）");
    expect(a.questions[0].number).toBe(6);
    expect(a.questions[0].text).toBe(b.questions[0].text);
  });
  it("手动识别可拆分普通表单题号和选项，同时保留进度", () => {
    const text = [
      "1. 哪项是网络协议？",
      "○ TCP",
      "○ PNG",
      "2. 哪些是文档格式？",
      "☐ PDF",
      "☐ DOCX",
      "题目列表 (2/4)",
    ].join("\n");
    const scan = parsePracticeScan(text, { formLayout: true });
    expect(scan.questions).toEqual([
      { number: 1, total: 4, text: "1. 哪项是网络协议?\nA. TCP\nB. PNG" },
      { number: 2, total: 4, text: "[多选]\n2. 哪些是文档格式?\nA. PDF\nB. DOCX" },
    ]);
  });
  it("跨部分题号归一时保留两组记录；相同截图不重复计题", () => {
    let rows=collectPracticeQuestions([], [{number:1,text:"第一部分题1"},{number:2,text:"第一部分题2"}]);
    rows=collectPracticeQuestions(rows,[{number:1,text:"第二部分题1"}]);
    expect(rows).toHaveLength(3);
    expect(rows.at(-1)?.section).toBe(2);
    expect(collectPracticeQuestions(rows,[{number:1,text:"第二部分题1"}])).toHaveLength(3);
  });
  it("识别不到的题号明确列出，更新题干时不保留旧答案", () => {
    let rows=collectPracticeQuestions([],[{number:1,text:"题1"},{number:3,text:"题3"}]);
    rows[1]={...rows[1],status:"answered",answer:"旧答案"};
    expect(uncollectedNumbers(rows)).toEqual([2]);
    rows=collectPracticeQuestions(rows,[{number:3,text:"题3修改"}]);
    expect(rows[1].answer).toBe("");
    expect(practiceReport(rows)).toContain("未收录不等于未作答");
  });
  it("提交成功页结束采集；题干中的相同词句不误判结束", () => {
    expect(parsePracticeScan("试卷已提交成功，你可以放心关闭当前页面了").completed).toBe(true);
    expect(parsePracticeScan("试 卷 已 提 交 成 功 , 你 可 以 放 心 关 闭 当 前 页 面 了").completed).toBe(true);
    expect(parsePracticeScan("判断题：出现‘试卷已提交成功’提示代表什么？").completed).toBe(false);
  });
  it("两次稳定才允许自动请求；图像身份比较区分大小写", () => {
    const scan=new StablePracticeScan();
    expect(scan.observe("题1？")).toBe(false);
    expect(scan.observe("题1? ")).toBe(true);
    expect(scan.observe("题2")).toBe(false);
    scan.reset(); expect(scan.observe("abcDEF",true)).toBe(false);
    expect(scan.observe("abcdef",true)).toBe(false);
    expect(scan.observe("abcdef",true)).toBe(true);
  });
  it("小数点变化会重新确认题目并清除同题号的旧答案", () => {
    const scan = new StablePracticeScan();
    expect(scan.observe("求 1.5 的平方")).toBe(false);
    expect(scan.observe("求 15 的平方")).toBe(false);
    expect(scan.observe("求 15 的平方")).toBe(true);
    const prior = collectPracticeQuestions([], [{number: 1, text: "求 1.5 的平方"}]);
    prior[0] = {...prior[0], status: "answered", answer: "2.25"};
    expect(collectPracticeQuestions(prior, [{number: 1, text: "求 15 的平方"}])[0].answer).toBe("");
  });
});

describe("手动粘贴练习题", () => {
  it("按题号分开单选、多选及问答并保留选项文字", () => {
    const questions = parseFormPracticeQuestions([
      "１．【单选题】下列哪项是网络协议？",
      "○ TCP",
      "○ PNG",
      "第 2 题 请判断哪些是文档格式？",
      "☐ PDF",
      "☑ DOCX",
      "☐ JPEG",
      "第 3 题 说明为什么需要校验文件。",
    ].join("\r\n"));

    expect(questions.map(question => question.number)).toEqual([1, 2, 3]);
    expect(questions[0].text).toContain("A. TCP\nB. PNG");
    expect(questions[1].text).toBe("[多选]\n第 2 题 请判断哪些是文档格式？\nA. PDF\nB. DOCX\nC. JPEG");
    expect(questions[2].text).toBe("第 3 题 说明为什么需要校验文件。");
  });

  it("统一原有选项标签，也能整理明确标记的无字母选项", () => {
    expect(parseFormPracticeQuestions("判断题：1.5 大于 1.05。\n（Ａ）正确\nＢ、错误")[0].text)
      .toBe("判断题：1.5 大于 1.05。\nA. 正确\nB. 错误");
    expect(parseFormPracticeQuestions("选择一个方法\n选项：\n方法甲\n方法乙")[0].text)
      .toBe("选择一个方法\n选项：\nA. 方法甲\nB. 方法乙");
  });

  it("保留没有选项标记的题干、小数点和代码块", () => {
    const text = "1.5 和 1.05 哪个更大？\n给出理由。";
    expect(parseFormPracticeQuestions(text)).toEqual([{ text }]);
    const code = "解释代码输出。\n```md\n1. 示例\n2. 示例\n```";
    expect(parseFormPracticeQuestions(code)).toEqual([{ text: code }]);
    expect(parseFormPracticeQuestions(" \r\n ")).toEqual([]);
  });

  it("新粘贴批次保留已有同题号的练习和答案", () => {
    const previous = collectPracticeQuestions([], parseFormPracticeQuestions("1. 第一批练习"));
    previous[0] = { ...previous[0], status: "answered", answer: "已核对的答案" };
    const next = collectPracticeQuestions(previous, parseFormPracticeQuestions("1. 第二批练习"), true);
    expect(next.map(question => question.section)).toEqual([1, 2]);
    expect(next[0].answer).toBe("已核对的答案");
  });
});
