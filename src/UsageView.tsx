import { ArrowUpRight } from "lucide-react";
import { useEffect, type CSSProperties, type ReactNode } from "react";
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
  practiceControls,
  status,
  error,
  background,
  textColor,
  onManage,
  onQuit,
  quitHint,
}: {
  partialText?: string;
  question: string;
  answer: string;
  citations: Citation[];
  onEditCitations: () => void;
  onQuestion: (v: string) => void;
  onAnswer: (v: string) => void;
  onAsk: () => void;
  practiceControls?: ReactNode;
  status: string;
  error: string;
  background: number;
  textColor: "light" | "dark";
  onManage: () => void;
  onQuit: () => void;
  quitHint: string;
}) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (
        event.key === "Enter" &&
        event.ctrlKey &&
        !event.shiftKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.isComposing
      ) {
        event.preventDefault();
        if (!event.repeat) onAsk();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onAsk]);
  return (
    <div
      className={`usage-view ${textColor}`}
      style={{ "--overlay-fill": background } as CSSProperties}
    >
      <section className="usage-question">
        <header title="拖动此处移动窗口。Ctrl+Shift+O 打开管理界面；Ctrl+Shift+I 切换鼠标穿透。">
          <span>收录的问题</span>
          <small title={status} role="status">
            {status}
          </small>
          <button
            aria-label="打开管理界面"
            title="Ctrl+Shift+O"
            onClick={onManage}
          >
            工作台 <ArrowUpRight size={13} aria-hidden="true" />
          </button>
          <button type="button" title={quitHint} onClick={onQuit}>
            完全退出助手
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
          <span>回答内容</span>
          {practiceControls || <kbd title="生成回答">Ctrl+Enter</kbd>}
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
