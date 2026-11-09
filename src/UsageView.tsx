import { useEffect } from "react";
import type { Citation } from "../shared/types";
import { CitedAnswer } from "./CitedAnswer";
export function UsageView({
  partialText,
  question,
  answer,
  citations,
  onEditCitations,
  onQuestion,
  onAnswer,
  onAsk,
  status,
  error,
  background,
  textColor,
  onManage,
}: {
  partialText?: string;
  question: string;
  answer: string;
  citations: Citation[];
  onEditCitations: () => void;
  onQuestion: (v: string) => void;
  onAnswer: (v: string) => void;
  onAsk: () => void;
  status: string;
  error: string;
  background: number;
  textColor: "light" | "dark";
  onManage: () => void;
}) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key === "Enter") {
        event.preventDefault();
        onAsk();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onAsk]);
  return (
    <div
      className={`usage-view ${textColor}`}
      style={{ "--ghost-fill": background } as React.CSSProperties}
    >
      <section className="usage-question">
        <header title="拖动此处移动窗口。Ctrl+Shift+O 打开管理界面；Ctrl+Shift+I 切换鼠标穿透。">
          <span>收录的问题</span>
          <small title={status}>{status}</small>
          <button aria-label="打开管理界面" onClick={onManage}>
            工作台 ↗
          </button>
        </header>
        <textarea
          aria-label="悬浮问题"
          placeholder="等待收录问题…"
          value={question}
          onChange={(e) => onQuestion(e.target.value)}
        />
        {partialText && (
          <p className="speech-partial" role="status">
            识别中（待确认）：{partialText}
          </p>
        )}
      </section>
      <section className="usage-answer">
        <header title="Ctrl+Enter 或 Ctrl+Shift+Enter 生成回答；Ctrl+Shift+P 暂停；Ctrl+Shift+S 停止。">
          回答内容
        </header>
        {answer && citations.length > 0 ? (
          <CitedAnswer
            answer={answer}
            citations={citations}
            onEdit={onEditCitations}
          />
        ) : (
          <textarea
            aria-label="悬浮回答"
            placeholder="等待回答…"
            value={answer}
            onChange={(e) => onAnswer(e.target.value)}
          />
        )}
        {error && (
          <p className="usage-error" role="alert">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
