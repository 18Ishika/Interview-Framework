import { useEffect, useState } from "react";
import "./FollowupTrace.css";

const MAX_FOLLOWUPS = 2;
const CONTEXT = 45; // characters shown on each side of the trigger

// Highlights the words in the previous answer that led to this follow-up
function Heard({ heard, trigger }) {
  const text = heard || "";
  const at = trigger ? text.toLowerCase().indexOf(trigger.toLowerCase()) : -1;

  if (at < 0) {
    return <p>Digging into something your answer didn’t cover.</p>;
  }

  const from = Math.max(0, at - CONTEXT);
  const end = at + trigger.length;

  return (
    <blockquote>
      You said: “{from > 0 && "…"}
      {text.slice(from, at)}
      <mark>{text.slice(at, end)}</mark>
      {text.slice(end, end + CONTEXT)}
      {text.length > end + CONTEXT && "…"}”
    </blockquote>
  );
}

export default function FollowupTrace({ level, trigger, heard, concept }) {
  const current = Number(level) || 0;
  const [steps, setSteps] = useState([]);

  // Keep the chain for this question. Level 0 starts a new one.
  useEffect(() => {
    setSteps((prev) => [
      ...prev.filter((s) => s.level < current),
      { level: current, trigger, heard, concept },
    ]);
  }, [current, trigger, heard, concept]);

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
          const now = s.level === current;
          return (
            <li key={s.level} className={`fut-step${now ? " is-now" : ""}`}>
              <span className="fut-node">{s.level || "Q"}</span>

              <div className="fut-body">
                <strong>
                  {s.level ? `Follow-up ${s.level}` : "Main question"}
                </strong>

                {s.level === 0 && s.concept && <p>{s.concept}</p>}
                {s.level > 0 && <Heard heard={s.heard} trigger={s.trigger} />}
              </div>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}