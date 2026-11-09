import { useState, type ReactNode } from "react";
import type { Citation } from "../shared/types";

export function CitedAnswer({ answer, citations, onEdit }: {
  answer: string;
  citations: Citation[];
  onEdit: () => void;
}) {
  const [error, setError] = useState("");
  const parts: ReactNode[] = [];
  let offset = 0;
  citations.forEach((citation, index) => {
    const end = Math.max(offset, Math.min(answer.length, citation.end));
    parts.push(answer.slice(offset, end));
    parts.push(
      <a key={`${citation.url}:${index}`} href={citation.url} title={citation.title}
        aria-label={`来源 ${index + 1} ${citation.title}`}
        onClick={event => {
          event.preventDefault();
          void window.copilot.call("open-citation", citation.url).catch(error => setError(error.message));
        }}>[{index + 1}]</a>,
    );
    offset = end;
  });
  parts.push(answer.slice(offset));
  return (
    <div className="answer-content cited-answer" aria-label="带来源的回答">
      <div className="cited-answer-text">{parts}</div>
      <button type="button" onClick={onEdit}>编辑回答</button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
