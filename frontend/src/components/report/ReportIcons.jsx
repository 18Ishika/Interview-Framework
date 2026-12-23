import React from "react";

// literal colors so they survive html2canvas export
const Icon = ({ children }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9a6a3a"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    style={{ verticalAlign: "-4px", marginRight: 6 }}>
    {children}
  </svg>
);

// side view: person sitting upright on a chair
export const PostureIcon = () => (
  <Icon>
    <circle cx="10" cy="4" r="2.2" />
    <path d="M10 8.5V15h6v6" />
    <path d="M10 11.5h4.5" />
    <path d="M5 9v9h7M7 18v3" />
  </Icon>
);

export const EyeContactIcon = () => (
  <Icon>
    <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    <circle cx="12" cy="12" r="0.6" fill="#9a6a3a" />
  </Icon>
);