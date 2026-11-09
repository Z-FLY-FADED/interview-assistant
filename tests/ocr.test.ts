import { it, expect } from "vitest";
import { missingOptionLabels, needsOptionRecovery, recoverOptionText, repairAmbiguousOptionLabels } from "../shared/ocr";
import { analyze } from "../shared/engine";
it("双列网页 A 被读成人时只使用同位置且同数值的英文 OCR 证据修正",()=>{
  const text='单选题\n人 . 5\nB. 6',box={x0:40,y0:288,x1:136,y1:329};
  const primary=[{text:'人 . 5\n',bbox:box}],english=[{text:'A. 5\n',bbox:{...box,y0:287}}];
  expect(repairAmbiguousOptionLabels(text,primary,english)).toContain('A. 5');
  expect(repairAmbiguousOptionLabels(text,primary,[{...english[0],bbox:{...box,x0:829}}])).toBe(text);
  expect(repairAmbiguousOptionLabels(text,primary,[{...english[0],text:'A. 6'}])).toBe(text);
  expect(repairAmbiguousOptionLabels(text,[],english)).toBe(text);
});
it("选择题全部漏掉选项时也调用第二引擎，只有实际恢复完整选项才替换", () => {
  const first="1 · [ 单 选 ]\n2+2=?";
  expect(needsOptionRecovery(first)).toBe(true);
  expect(recoverOptionText(first,"1.[单选]\n2+2=?\nA.3\nB.4")).toContain("A.3");
  expect(recoverOptionText(first,"A.3")).toBe(first);
  expect(recoverOptionText(first+"\nA.3",first+"\nA.3\nB.4")).toContain("B.4");
  expect(needsOptionRecovery("请说明 API 设计")).toBe(false);
});
it("选项 A 误读为中文时，使用实际第二引擎的完整结果而不猜测选项内容", () => {
  const first = "单选题 2+2\n人. 弓\nB. 4\nC. 5\nD. 6";
  const second = "单选题 2+2\nA. 3\nB. 4\nC. 5\nD. 6";
  expect(missingOptionLabels(first)).toEqual(["A"]);
  expect(recoverOptionText(first, second)).toBe(second);
  expect(recoverOptionText(first, "A. 3")).toBe(first);
  expect(recoverOptionText(second, first)).toBe(second);
});
it("发现选项中间缺失并保留提醒，正文英文单词不算选项", () => {
  expect(missingOptionLabels("Apple\nB. 2\nD. 4")).toEqual(["A", "C"]);
  expect(missingOptionLabels("API design\nExplain the project")).toEqual([]);
  expect(analyze("单选题\nB. 2\nD. 4", "practice", "标准", []).warnings.some(w=>w.includes("序列缺少 A、C"))).toBe(true);
});
