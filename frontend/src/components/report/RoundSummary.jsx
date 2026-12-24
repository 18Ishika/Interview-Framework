import React from "react";
import { Ring } from "./viz";

/** rounds: [{ title, score?, note? }], summary?: string */
export default function RoundSummary({ rounds, summary }) {
  const items = (rounds || []).filter((r) => r?.title);
  if (items.length === 0 && !summary) return null;

  return (
    <div className="ir-card">
      <p className="ir-card__title" style={{ marginBottom: 14 }}>Round Summary</p>

      <div className="ir-rings">
        {items.map((r) => (
          <div className="ir-ring" key={r.title}>
            {r.score != null && <Ring value={r.score} size={96} label={r.title} />}
            <b>{r.title}</b>
            {r.note && <span>{r.note}</span>}
          </div>
        ))}
      </div>

      {summary && <p className="ir-qa__feedback" style={{ margin: "16px 0 0" }}>{summary}</p>}
    </div>
  );
}