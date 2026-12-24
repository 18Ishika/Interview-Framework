export default function CoachAlerts({ alerts }) {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: "fixed", left: "50%", top: 16, transform: "translateX(-50%)",
        width: "min(360px, 40vw)", display: "grid", gap: 10,
        zIndex: 50, pointerEvents: "none",
      }}
    >
      {alerts.map(([id, message]) => (
        <div
          key={id}
          style={{
            display: "flex", alignItems: "flex-start", gap: 12,
            padding: "12px 16px", background: "#F3EADA", borderRadius: 10,
            boxShadow: "0 8px 24px rgba(0, 32, 11, 0.14)",
            color: "#b42318", fontSize: 14, fontWeight: 600, lineHeight: 1.45,
          }}
        >
          <svg
            aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round"
            style={{ flexShrink: 0 }}
          >
            <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
            <path d="M12 9v4M12 17h.01" />
          </svg>
          <span>{message}</span>
        </div>
      ))}
    </div>
  );
}