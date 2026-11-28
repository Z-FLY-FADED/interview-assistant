import { uncollectedNumbers, type PracticeQuestion } from "../shared/practice";
import "./practice.css";

export function PracticeSession({ questions, onSelect, onCopy, onClear }: {
  questions: PracticeQuestion[];
  onSelect: (question: PracticeQuestion) => void;
  onCopy: () => void;
  onClear: () => void;
}) {
  const missing = uncollectedNumbers(questions);
  const labels = { recorded: "已收录", answering: "回答中", answered: "已完成", review: "待核对" };
  return <section className="panel practice-session" aria-label="本次识别记录">
    <div className="context-header">
      <div><h2>本次识别记录</h2><span className="tag">{questions.length} 题</span></div>
      <div className="button-row">
        <button disabled={!questions.length} onClick={onCopy}>复制本次记录</button>
        <button disabled={!questions.length} onClick={onClear}>清空本轮记录</button>
      </div>
    </div>
    <p className="muted">仅保留在当前窗口内存中；点击题目只恢复文字，不自动调用 API。完成的问答是否留存由历史记录设置决定。</p>
    {missing.length > 0 && <p className="warning" role="status">当前分组未收录题号：{missing.join("、")}。请自行核对；这不表示这些题尚未作答。</p>}
    <div className="practice-question-list">
      {questions.map(q => <button key={q.key} onClick={() => onSelect(q)}>
        <b>{q.section && q.section > 1 ? `${q.section}组 · ` : ""}{q.number ? `第 ${q.number} 题` : "未编号"}</b>
        <span>{q.text}</span>
        <small>{labels[q.status]}{q.elapsedMs !== undefined ? ` · ${(q.elapsedMs / 1000).toFixed(1)}秒` : ""}</small>
      </button>)}
    </div>
    {!questions.length && <p className="muted">识别、手动提交后在这里整理题目。多题同屏时会分别收录，再选择需要处理的一题。</p>}
  </section>;
}
