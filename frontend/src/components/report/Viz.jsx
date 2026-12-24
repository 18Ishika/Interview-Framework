import React from "react";
import "./ReportTheme.css";

// SVG with literal colors so it also survives html2canvas export
export function Ring({ value, size = 84, label }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const c = 2 * Math.PI * 42;

  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`${label || "Score"} ${Math.round(v)} of 100`}>
      <circle cx="50" cy="50" r="42" fill="none" stroke="#ebdfc8" strokeWidth="10" />
      {v > 0 && (
        <circle cx="50" cy="50" r="42" fill="none" stroke="#9a6a3a" strokeWidth="10"
          strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} transform="rotate(-90 50 50)" />
      )}
      <text x="50" y="59" textAnchor="middle" fontSize="26" fontWeight="700" fill="#00200b">
        {Math.round(v)}
      </text>
    </svg>
  );
}