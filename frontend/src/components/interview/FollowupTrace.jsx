import { useEffect, useState } from "react";
import "./FollowupTrace.css";

const MAX_FOLLOWUPS = 2;

export default function FollowupTrace({ level, trigger, concept }) {
  const current = Number(level) || 0;
  const [steps, setSteps] = useState([]);

  // Keep the chain for this question. Level 0 starts a new one.
  useEffect(() => {
    setSteps((prev) => [
      ...prev.filter((s) => s.level < current),
      { level: current, trigger, concept },
    ]);
  }, [current, trigger, concept]);

  if (!steps.length) return null;

  return (
    <aside className="fut" aria-label="Follow-up trail">
      <header className="fut-head">
        <h3>Question trail</h3>
        <span className="fut-depth">
          {current ? `${current} of ${MAX_FOLLOWUPS}` : "Opening"}
        </span>
      </header>

      <ol className="fut-list">
        {steps.map((s) => {
          const keyword = s.level ? s.trigger || s.concept : s.concept;
          return (
            <li key={s.level} className={`fut-step${s.level === current ? " is-now" : ""}`}>
              <span className="fut-node">{s.level || "Q"}</span>

              <div className="fut-body">
                <strong>{s.level ? `Follow-up ${s.level}` : "Main question"}</strong>
                {keyword && <span className="fut-key">{keyword}</span>}
              </div>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}