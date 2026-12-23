import React, { useEffect, useRef } from "react";
import CommunicationAnalysis from "./CommunicationAnalysis";
import "./ReportTheme.css";

const VERDICTS = {
  "Strong Answer": { key: "strong", badge: "ir-badge--strong" },
  "Good Attempt": { key: "partial", badge: "ir-badge--partial" },
  "Needs Work": { key: "weak", badge: "ir-badge--weak" },
};
const verdictOf = (v) => VERDICTS[v] || VERDICTS["Needs Work"];

// A follow-up (followup_level > 0) belongs to the main question before it
function groupQuestions(questions) {
  return questions.reduce((groups, q) => {
    if (Number(q.followup_level) > 0 && groups.length) {
      groups[groups.length - 1].followups.push(q);
    } else {
      groups.push({ ...q, followups: [] });
    }
    return groups;
  }, []);
}

function Answer({ q }) {
  const hit = q.matched_keywords || [];
  const miss = q.missed_keywords || [];
  const total = hit.length + miss.length;

  return (
    <>
      {total > 0 && (
        <div className="ir-cover">
          <div className="ir-bar-track">
            <div className="ir-bar-fill" style={{ width: `${(hit.length / total) * 100}%` }} />
          </div>
          <span>{hit.length}/{total} concepts</span>
        </div>
      )}

      {total > 0 && (
        <div className="ir-tag-row">
          {hit.map((k) => <span className="ir-tag ir-tag--hit" key={k}>✓ {k}</span>)}
          {miss.map((k) => <span className="ir-tag ir-tag--miss" key={k}>✕ {k}</span>)}
        </div>
      )}

      {q.feedback && (
        <details className="ir-more">
          <summary>Feedback</summary>
          <p className="ir-qa__feedback">{q.feedback}</p>
        </details>
      )}
    </>
  );
}

const Badge = ({ verdict }) =>
  verdict ? <span className={`ir-badge ${verdictOf(verdict).badge}`}>{verdict}</span> : null;

export default function TechnicalAnalysis({ data }) {
  const ref = useRef(null);

  // open all feedback when printing
  useEffect(() => {
    const open = () => ref.current?.querySelectorAll("details").forEach((d) => (d.open = true));
    window.addEventListener("beforeprint", open);
    return () => window.removeEventListener("beforeprint", open);
  }, []);

  const questions = data?.questions || [];
  if (questions.length === 0) return null;

  const groups = groupQuestions(questions);
  const followupCount = questions.length - groups.length;
  const metaLine = [data?.role && `Role: ${data.role}`, data?.dateLabel].filter(Boolean).join(" · ");

  const mix = Object.entries(VERDICTS).map(([label, v]) => ({
    label,
    key: v.key,
    count: questions.filter((q) => verdictOf(q.verdict) === v).length,
  }));

  return (
    <div className="ir-card" ref={ref}>
      <div className="ir-section-header">
        <div>
          <p className="ir-card__title">Technical Analysis</p>
          <p className="ir-card__subtitle" style={{ marginBottom: 0 }}>
            {groups.length} question{groups.length > 1 ? "s" : ""}
            {followupCount > 0 && `, ${followupCount} follow-up${followupCount > 1 ? "s" : ""}`}
          </p>
          {metaLine && <p className="ir-round-meta">{metaLine}</p>}
        </div>
        {data?.averageScore != null && (
          <span className="ir-section-score">{data.averageScore.toFixed(1)}%</span>
        )}
      </div>

      <div className="ir-mix">
        {mix.filter((m) => m.count).map((m) => (
          <div key={m.key} className={`ir-seg--${m.key}`} style={{ flex: m.count }} />
        ))}
      </div>
      <div className="ir-legend">
        {mix.map((m) => (
          <span key={m.key}><i className={`ir-seg--${m.key}`} />{m.label}: {m.count}</span>
        ))}
      </div>

      {/* question map: tile = main answer, dots = its follow-ups */}
      <div className="ir-map">
        {groups.map((g, i) => (
          <div className="ir-map__item" key={i}>
            <a className={`ir-map__tile ir-seg--${verdictOf(g.verdict).key}`} href={`#ir-q${i + 1}`} title={g.question}>
              Q{i + 1}
            </a>
            <span className="ir-map__dots">
              {g.followups.map((f, j) => <i key={j} className={`ir-seg--${verdictOf(f.verdict).key}`} />)}
            </span>
          </div>
        ))}
      </div>

      {groups.map((g, i) => (
        <div className="ir-qa" id={`ir-q${i + 1}`} key={i}>
          <div className="ir-qa__head">
            <p className="ir-qa__question">Q{i + 1}. {g.question}</p>
            <Badge verdict={g.verdict} />
          </div>
          <Answer q={g} />

          {g.followups.length > 0 && (
            <div className="ir-follow">
              {g.followups.map((f, j) => (
                <div className="ir-follow__item" key={j}>
                  <div className="ir-qa__head">
                    <p className="ir-qa__question">↳ Follow-up {j + 1}: {f.question}</p>
                    <Badge verdict={f.verdict} />
                  </div>
                  <Answer q={f} />
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      <CommunicationAnalysis data={data?.communication} title="Communication During Technical Round" />
    </div>
  );
}