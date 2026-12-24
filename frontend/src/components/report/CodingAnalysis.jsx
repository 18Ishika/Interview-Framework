import React from "react";
import { Ring } from "./viz";

export default function CodingAnalysis({ data }) {
  const stats = [
    { label: "Test Case Pass Rate", value: data?.testCasePassRate },
    { label: "Code Quality", value: data?.codeQuality },
    { label: "Time Complexity", value: data?.timeComplexity },
  ].filter((s) => s.value);

  const questions = data?.questions || [];
  const correctness = data?.correctnessScore;
  if (!stats.length && !questions.length && correctness == null) return null;

  // "100% (16/16)" -> one cell per test case
  const m = /(\d+)\s*\/\s*(\d+)/.exec(data?.testCasePassRate || "");
  const passed = m ? Number(m[1]) : 0;
  const total = m ? Number(m[2]) : 0;

  return (
    <div className="ir-card">
      <p className="ir-card__title">Coding Analysis</p>
      {data?.dateLabel && <p className="ir-round-meta" style={{ marginBottom: 16 }}>{data.dateLabel}</p>}

      {correctness != null && (
        <div className="ir-rings" style={{ marginBottom: 16 }}>
          <div className="ir-ring">
            <Ring value={correctness} size={96} label="Correctness" />
            <b>Correctness</b>
          </div>
        </div>
      )}

      <div className="ir-stat-grid">
        {stats.map((s) => (
          <div className="ir-stat" key={s.label}>
            <p className="ir-stat__label">{s.label}</p>
            <p className="ir-stat__value">{s.value}</p>
          </div>
        ))}
      </div>

      {total > 0 && total <= 100 && (
        <div className="ir-cells" aria-label={`${passed} of ${total} test cases passed`}>
          {Array.from({ length: total }, (_, i) => (
            <i key={i} className={i < passed ? "is-pass" : ""} />
          ))}
        </div>
      )}

      {questions.map((q, idx) => (
        <div className="ir-qa" key={idx}>
          <div className="ir-qa__head">
            <p className="ir-qa__question">{idx + 1}. {q.title}</p>
            {q.score != null && <span className="ir-badge ir-badge--strong">{q.score}/100</span>}
          </div>

          {q.tags?.length > 0 && (
            <div className="ir-tag-row">
              {q.tags.map((t) => <span className="ir-tag ir-tag--hit" key={t}>{t}</span>)}
            </div>
          )}

          {(q.prompt || q.excerpt || q.summary) && (
            <details className="ir-more">
              <summary>Details</summary>
              {q.prompt && <p className="ir-qa__feedback">{q.prompt}</p>}
              {q.excerpt && <p className="ir-qa__feedback"><em>“{q.excerpt}”</em></p>}
              {q.summary && <p className="ir-qa__feedback">{q.summary}</p>}
            </details>
          )}
        </div>
      ))}
    </div>
  );
}