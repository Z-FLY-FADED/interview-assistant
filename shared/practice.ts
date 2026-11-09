import { questionKey } from "./engine";
import { normalizeOCRText } from "./ocr";

export interface PracticeQuestion {
  key: string;
  text: string;
  number?: number;
  total?: number;
  section?: number;
  answer: string;
  status: "recorded" | "answering" | "answered" | "review";
  elapsedMs?: number;
}
export interface PracticeScan {
  completed: boolean;
  questions: { text: string; number?: number; total?: number }[];
}

// Read only visible OCR text. No navigation, page instrumentation or submission.
export function parsePracticeScan(raw: string): PracticeScan {
  const normalized = normalizeOCRText(raw).replace(/\r\n?/g, "\n");
  const completed = normalized.split("\n").some(line =>
    /^\s*(?:试卷已提交成功(?:[，,。\s]|$)|笔试已结束\s*$|考试已结束\s*$)/.test(line),
  );
  if (completed) return { completed: true, questions: [] };
  const progress = normalized.match(/题目列表\s*[（(]?\s*(\d{1,3})\s*\/\s*(\d{1,3})/) ||
    normalized.match(/^\s*第\s*(\d{1,3})\s*题\s*$/m);
  const number = progress ? Number(progress[1]) : undefined;
  const total = progress ? Number(progress[2]) : undefined;
  const validProgress = number && number <= 200 && (!total || number <= total && total <= 200);
  const text = normalized.split("\n").filter(line => !(
    /^\s*(?:题目列表\s*[（(]?\s*\d+\s*\/|参考用时[:：]?|\d{1,2}:\d{2}:\d{2}\s*[(（]?超时|当前时间[:：]|\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})/.test(line) ||
    /^\s*\d{1,3}\s*s\s*$/.test(line) ||
    /^\s*(?:上一题|下一题|答题区|填空\s*\d+|屏幕录制中|选择题[（(]共\d+题[)）]|填空题|问答题)\s*$/.test(line)
  )).join("\n").trim();
  // Windows OCR inserts spaces inside Chinese labels and reads dots as middle dots.
  const starts = [...text.matchAll(/^[ \t]*(\d{1,3})[ \t]*[.、·][ \t]*(?=\[[ \t]*(?:单[ \t]*选|多[ \t]*选|判[ \t]*断|填[ \t]*空)[ \t]*\]|(?:单[ \t]*选|多[ \t]*选|判[ \t]*断|填[ \t]*空)[ \t]*题)/gm)];
  if (starts.length > 1) {
    return { completed: false, questions: starts.map((match, i) => ({
      text: text.slice(match.index, starts[i + 1]?.index ?? text.length).trim(),
      number: Number(match[1]),
      total: validProgress ? total : undefined,
    })) };
  }
  return { completed: false, questions: text ? [{ text,
    number: starts.length ? Number(starts[0][1]) : validProgress ? number : undefined,
    total: validProgress ? total : undefined,
  }] : [] };
}

export function collectPracticeQuestions(
  previous: PracticeQuestion[], incoming: PracticeScan["questions"],
): PracticeQuestion[] {
  const next = [...previous];
  let section = Math.max(1, ...previous.map(q => q.section || 1));
  const first = incoming[0];
  if (first?.number === 1 && previous.at(-1)?.number !== 1 &&
      previous.some(q => (q.section || 1) === section && q.number === 1) &&
      !previous.some(q => (q.section || 1) === section && q.number === 1 && questionKey(q.text) === questionKey(first.text))) section++;
  for (const q of incoming) {
    const key = q.number ? `section:${section}:number:${q.number}` : `text:${questionKey(q.text)}`;
    const index = next.findIndex(item => item.key === key ||
      (item.number === undefined && questionKey(item.text) === questionKey(q.text)));
    const existing = next[index];
    const unchanged = existing && questionKey(existing.text) === questionKey(q.text);
    const item: PracticeQuestion = unchanged
      ? { ...existing, ...q, key, section }
      : { ...q, key, section, answer: "", status: "recorded" };
    if (index < 0) next.push(item); else next[index] = item;
  }
  return next.slice(-200);
}

export function uncollectedNumbers(questions: PracticeQuestion[]) {
  const section = Math.max(1, ...questions.map(q => q.section || 1));
  const seen = new Set(questions.filter(q => (q.section || 1) === section).flatMap(q => q.number ? [q.number] : []));
  const last = Math.max(0, ...seen);
  return Array.from({ length: last }, (_, i) => i + 1).filter(n => !seen.has(n));
}

export class StablePracticeScan {
  private key = "";
  private repeats = 0;
  reset() { this.key = ""; this.repeats = 0; }
  observe(text: string, exact = false) {
    const key = exact ? text : questionKey(text);
    this.repeats = key === this.key ? this.repeats + 1 : 1;
    this.key = key;
    return this.repeats >= 2;
  }
}

export function practiceReport(questions: PracticeQuestion[]) {
  const labels = { recorded: "已收录", answering: "回答中", answered: "已完成", review: "待核对" };
  const missing = uncollectedNumbers(questions);
  return [`本次识别记录（${questions.length}题）`,
    missing.length ? `未收录题号：${missing.join("、")}；未收录不等于未作答。` : "",
    ...questions.map(q => `\n${q.section ? `第${q.section}组 · ` : ""}${q.number ? `第${q.number}题` : "未编号题目"} · ${labels[q.status]}${q.elapsedMs !== undefined ? ` · ${(q.elapsedMs / 1000).toFixed(1)}秒` : ""}\n${q.text}\n\n回答：\n${q.answer || "尚无完成的回答"}`),
  ].filter(Boolean).join("\n");
}
