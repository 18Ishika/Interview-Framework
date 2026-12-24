import React from "react";
import CommunicationAnalysis from "./CommunicationAnalysis";
import "./ReportTheme.css";

const VERDICTS = {
  "Strong Answer": "strong",
  "Good Attempt": "partial",
  "Needs Work": "weak",
};
const toneOf = (v) => VERDICTS[v] || "weak";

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

function Keywords({ title, mark, items, kind }) {
  if (!items.length) return null;
  return (
    <div className="ta-kw">
      <span className="ta-kw__title">{title} ({items.length})</span>
      <div className="ir-tag-row">
        {items.map((k) => (
          <span className={`ir-tag ta-tag--${kind}`} key={k}>{mark} {k}</span>
        ))}
      </div>
    </div>
  );
}

// One question, used for both main questions and follow-ups
function Question({ q, label, isFollowup }) {
  const hit = q.matched_keywords || [];
  const miss = q.missed_keywords || [];
  const total = hit.length + miss.length;

  return (
    <article className={`ta-q ta-tone--${toneOf(q.verdict)}${isFollowup ? " ta-q--follow" : ""}`}>
      <header className="ta-q__head">
        <span className="ta-q__num">{label}</span>
        <div className="ta-q__title">
          {isFollowup && <span className="ta-q__kind">Follow-up</span>}
          <p>{q.question}</p>
        </div>
        {q.verdict && <span className="ta-badge">{q.verdict}</span>}
      </header>

      <div className="ta-q__body">
        {total > 0 && (
          <div className="ta-cover">
            <div className="ta-cover__track">
              <div className="ta-cover__fill" style={{ width: `${(hit.length / total) * 100}%` }} />
            </div>
            <span>{hit.length}/{total} concepts</span>
          </div>
        )}
        <Keywords title="Covered" mark="✓" items={hit} kind="hit" />
        <Keywords title="Missed" mark="✕" items={miss} kind="miss" />
        {q.feedback && (
          <p className="ta-feedback"><b>Feedback: </b>{q.feedback}</p>
        )}
      </div>
    </article>
  );
}

export default function TechnicalAnalysis({ data }) {
  const questions = data?.questions || [];
  if (questions.length === 0) return null;

  const groups = groupQuestions(questions);
  const followupCount = questions.length - groups.length;
  const metaLine = [data?.role && `Role: ${data.role}`, data?.dateLabel].filter(Boolean).join(" · ");

  const mix = Object.entries(VERDICTS).map(([label, key]) => ({
    label,
    key,
    count: questions.filter((q) => toneOf(q.verdict) === key).length,
  }));

  return (
    <div className="ir-card ta">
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
          <div key={m.key} className={`ta-tone--${m.key} ta-fill`} style={{ flex: m.count }} />
        ))}
      </div>
      <div className="ir-legend">
        {mix.map((m) => (
          <span key={m.key}><i className={`ta-tone--${m.key} ta-fill`} />{m.label}: {m.count}</span>
        ))}
      </div>

      {/* question map: tile = main answer, dots = its follow-ups */}
      <div className="ir-map">
        {groups.map((g, i) => (
          <div className="ir-map__item" key={i}>
            <a className={`ir-map__tile ta-fill ta-tone--${toneOf(g.verdict)}`} href={`#ir-q${i + 1}`} title={g.question}>
              Q{i + 1}
            </a>
            <span className="ir-map__dots">
              {g.followups.map((f, j) => <i key={j} className={`ta-fill ta-tone--${toneOf(f.verdict)}`} />)}
            </span>
          </div>
        ))}
      </div>

      {groups.map((g, i) => (
        <section className="ta-group" id={`ir-q${i + 1}`} key={i}>
          <Question q={g} label={`Q${i + 1}`} />
          {g.followups.length > 0 && (
            <div className="ta-thread">
              {g.followups.map((f, j) => (
                <Question q={f} label={`${i + 1}.${j + 1}`} isFollowup key={j} />
              ))}
            </div>
          )}
        </section>
      ))}

      <CommunicationAnalysis data={data?.communication} title="Communication During Technical Round" />
    </div>
  );
}