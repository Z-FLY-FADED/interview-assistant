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
export function parsePracticeScan(raw: string, { formLayout = false } = {}): PracticeScan {
  const normalized = normalizeOCRText(raw).replace(/\r\n?/g, "\n");
  const completed = normalized.split("\n").some(line =>
    /^\s*(?:试卷已提交成功(?:[，,。\s]|$)|笔试已结束\s*$|考试已结束\s*$)/.test(line),
  );
  if (completed) return { completed: true, questions: [] };
  const progress = normalized.match(/题目列表\s*[（(]?\s*(\d{1,3})\s*\/\s*(\d{1,3})/) ||
    normalized.match(/^\s*第\s*(\d{1,3})\s*题\s*$/m);
  const number = progress ? Number(progress[1]) : undefined;
  const total = progress?.[2] ? Number(progress[2]) : undefined;
  const validProgress = number && number <= 200 && (!total || number <= total && total <= 200);
  const text = normalized.split("\n").filter(line => !(
    /^\s*(?:题目列表\s*[（(]?\s*\d+\s*\/|参考用时[:：]?|\d{1,2}:\d{2}:\d{2}\s*[(（]?超时|当前时间[:：]|\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})/.test(line) ||
    /^\s*\d{1,3}\s*s\s*$/.test(line) ||
    /^\s*(?:上一题|下一题|答题区|填空\s*\d+|屏幕录制中|选择题[（(]共\d+题[)）]|填空题|问答题)\s*$/.test(line)
  )).join("\n").trim();
  if (!text) return { completed: false, questions: [] };
  // Windows OCR inserts spaces inside Chinese labels and reads dots as middle dots.
  const starts = [...text.matchAll(/^[ \t]*(\d{1,3})[ \t]*[.、·][ \t]*(?=\[[ \t]*(?:单[ \t]*选|多[ \t]*选|判[ \t]*断|填[ \t]*空)[ \t]*\]|(?:单[ \t]*选|多[ \t]*选|判[ \t]*断|填[ \t]*空)[ \t]*题)/gm)];
  const questions = starts.length > 1
    ? starts.map((match, i) => ({
        text: text.slice(match.index, starts[i + 1]?.index ?? text.length).trim(),
        number: Number(match[1]),
        total: validProgress ? total : undefined,
      }))
    : [{ text,
        number: starts.length ? Number(starts[0][1]) : validProgress ? number : undefined,
        total: validProgress ? total : undefined,
      }];
  return {
    completed: false,
    questions: formLayout
      ? questions.flatMap(question =>
          parseFormPracticeQuestions(question.text).map(form => ({ ...question, ...form })),
        )
      : questions,
  };
}

const formQuestionNumber = /^(?:第\s*(\d{1,3})\s*题|(\d{1,3})\s*[.、)](?!\d))/;
const formQuestionType = /^(?:[\[(【]\s*(?:单选|多选|判断|填空|简答|问答)题?\s*[\])】]|(?:单选|多选|判断|填空|简答|问答)题\s*:)/;
const formOptionControl = /^\s*((?:[-*]\s+)?\[[ xX]\]|[○◯●◉□■☐☑☒])\s*(\S.*)$/u;
const formOptionLabel = /^\s*(?:[(（]([A-HＡ-Ｈ])[)）]|([A-HＡ-Ｈ])[.．、:：)）])\s*(\S.*)$/iu;
const declaredChoiceType = /[\[(（【]\s*(?:单选|多选|判断)题?\s*[\])）】]|(?:单选|多选|判断)题\s*(?:[:：]|$)/u;
const choiceLetters = "ABCDEFGH";

function formatFormQuestion(lines: string[]) {
  const optionsHeading = lines.findIndex(line => /^\s*(?:选项|备选项)\s*[:：]?\s*$/.test(line));
  const parts = lines.map((line, index) => {
    const control = line.match(formOptionControl);
    const value = control?.[2] ?? line.trim();
    const letter = value.match(formOptionLabel);
    return {
      line,
      marker: control?.[1],
      label: (letter?.[1] ?? letter?.[2])?.normalize("NFKC").toUpperCase(),
      value: letter?.[3] ?? value,
      choice: Boolean(value && (control || letter || (optionsHeading >= 0 && index > optionsHeading))),
    };
  });
  const choices = parts.filter(part => part.choice);
  const assignLetters = choices.length >= 2 && choices.length <= choiceLetters.length &&
    choices.every(part => !part.label);
  let nextLetter = 0;
  const text = parts.map(part => {
    const label = part.label ?? (assignLetters && part.choice ? choiceLetters[nextLetter++] : undefined);
    return label ? `${label}. ${part.value}` : part.line;
  }).join("\n").trim();
  const checkboxList = choices.length >= 2 && choices.every(part =>
    part.marker && /[\[□■☐☑☒]/u.test(part.marker),
  );
  const hasChoiceType = parts.some(part => !part.choice && declaredChoiceType.test(part.line));
  return checkboxList && !hasChoiceType ? `[多选]\n${text}` : text;
}

export function parseFormPracticeQuestions(raw: string): PracticeScan["questions"] {
  const text = raw.replace(/\r\n?/g, "\n").trim();
  if (!text) return [];
  if (/(?:^|\n) {0,3}(?:`{3,}|~{3,})/.test(text)) return [{ text }];

  const lines = text.split("\n");
  const headings = lines.flatMap((line, index) => {
    const lineForMatching = line.trim().normalize("NFKC");
    const match = lineForMatching.match(formQuestionNumber);
    if (!match) return [];
    const number = Number(match[1] ?? match[2]);
    const previous = lines[index - 1]?.trim();
    const typed = formQuestionType.test(lineForMatching.slice(match[0].length).trimStart());
    const followsChoice = previous && (formOptionLabel.test(previous) || formOptionControl.test(previous));
    if (number < 1 || number > 200 ||
        (!match[1] && previous && !typed && !followsChoice))
      return [];
    return [{ index, number }];
  });
  if (headings[0]?.index === 0 && headings.every((heading, index) =>
    index === 0 || heading.number > headings[index - 1].number,
  )) {
    return headings.map(({ index, number }, position) => ({
      number,
      text: formatFormQuestion(lines.slice(index, headings[position + 1]?.index)),
    }));
  }
  return [{ text: formatFormQuestion(lines) }];
}

export function collectPracticeQuestions(
  previous: PracticeQuestion[], incoming: PracticeScan["questions"],
  newSection = false,
): PracticeQuestion[] {
  const next = [...previous];
  let section = Math.max(1, ...previous.map(q => q.section || 1));
  const first = incoming[0];
  if (newSection && previous.length) section++;
  else if (first?.number === 1 && previous.at(-1)?.number !== 1 &&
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
