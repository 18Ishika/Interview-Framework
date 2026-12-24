import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth, useUser } from "@clerk/clerk-react";
import { getInterviewHistory } from "../../api/interviewApi";
import { fetchReportData } from "../../utils/buildInterviewReport";
import { downloadReportAsPdf } from "../../utils/exportReportPdf";
import ReportPreviewModal from "../../components/report/ReportPreviewModal";
import InterviewReport from "./InterviewReport";
import "./InterviewSession.css";
import "./InterviewHistory.css";

const HIDDEN_PDF_ROOT_ID = "pdf-export-hidden-root";
const STALE_AFTER_MS = 2 * 60 * 60 * 1000;

// Still "evaluating" 2 hours after submission: stop showing it as in progress.
function isStale(status, since) {
  return status === "evaluating" && Date.now() - new Date(since).getTime() > STALE_AFTER_MS;
}

const PATHS = {
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z M14.6 12a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0Z",
  download: "M12 3v12m0 0-4-4m4 4 4-4M4 19.5h16",
  spinner: "M12 3a9 9 0 1 0 9 9",
  technical: "M4 5h16v11H4z M2 19.5h20 M9 8.5 7 10.5l2 2 M15 8.5l2 2-2 2",
  hr: "M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z M5 20c.6-3.6 3.4-5.5 7-5.5s6.4 1.9 7 5.5",
  coding: "M8 7l-5 5 5 5 M16 7l5 5-5 5 M13.5 5l-3 14",
  calendar: "M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5",
  check: "M5 12.5 10 17l9-10",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 7.5V12l3 2",
  layers: "M12 3 3 8l9 5 9-5-9-5Z M3 13l9 5 9-5",
  back: "M19 12H5m0 0 6-6m-6 6 6 6",
};

function Icon({ name, size = 16, spin = false }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={spin ? "ih-spin" : undefined}
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

// One entry per attempted round in a session.
function toRounds(session) {
  const rounds = [];
  const add = (type, title, submittedAt, status, extra = {}) =>
    rounds.push({
      id: `${session.session_id}-${type}`,
      type,
      title,
      dateTime: submittedAt || session.created_at,
      status,
      session,
      ...extra,
    });
  const role = session.target_role;
  const isHr = role?.toLowerCase() === "hr";

  if (session.tech_status && session.tech_status !== "pending") {
    add("technical", role && !isHr ? role : "Technical", session.technical_submitted_at, session.tech_status);
  }
  if (session.hr_status && session.hr_status !== "pending") {
    add("hr", "HR", session.hr_submitted_at, session.hr_status);
  }
  if (session.coding_status && session.coding_status !== "pending") {
    add("coding", "Coding", session.coding_submitted_at, session.coding_status, { score: session.coding_score });
  }
  if (rounds.length === 0) {
    add(isHr ? "hr" : "technical", isHr ? "HR" : role || "Technical", null, session.overall_status);
  }
  return rounds;
}

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function StatusChip({ status }) {
  if (!status) return null;
  const done = status === "completed";
  const label = status.replace(/_/g, " ");
  return (
    <span className={`ih-chip ${done ? "ih-chip--done" : "ih-chip--wait"}`}>
      <Icon name={done ? "check" : "clock"} size={12} />
      {label.charAt(0).toUpperCase() + label.slice(1)}
    </span>
  );
}

export default function InterviewHistory() {
  const { getToken } = useAuth();
  const { user: clerkUser } = useUser();
  const navigate = useNavigate();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [preview, setPreview] = useState(null); // { sessionId, roundType, role } | null
  const [downloadingKey, setDownloadingKey] = useState(null); // `${sessionId}:${roundType}` | null
  const [hiddenReport, setHiddenReport] = useState(null);

  useEffect(() => {
    let timer;
    async function fetchHistory() {
      try {
        const res = await getInterviewHistory(getToken);
        const list = res.history || [];
        setHistory(list);

        const hasEvaluating = list.some(item =>
          [
            [item.tech_status, item.technical_submitted_at],
            [item.hr_status, item.hr_submitted_at],
          ].some(([status, at]) => status === "evaluating" && !isStale(status, at || item.created_at))
        );
        if (hasEvaluating) {
          timer = setTimeout(fetchHistory, 5000);
        }
      } catch (err) {
        setError(err.message || "Failed to load history");
      } finally {
        setLoading(false);
      }
    }
    fetchHistory();
    return () => clearTimeout(timer);
  }, [getToken]);

  async function handleDownload(item, roundType) {
    const key = `${item.session_id}:${roundType}`;
    setDownloadingKey(key);
    try {
      const data = await fetchReportData({
        sessionId: item.session_id,
        roundType,
        getToken,
        role: item.target_role,
        clerkFullName: clerkUser?.fullName,
      });
      if (!data) {
        alert("This round isn't fully evaluated yet.");
        return;
      }
      setHiddenReport(data);
      // Let the hidden container actually paint before capturing it.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const name = data?.candidate?.name ? `${data.candidate.name}-` : "";
      await downloadReportAsPdf(HIDDEN_PDF_ROOT_ID, `${name}${roundType}-interview-report.pdf`);
    } catch (err) {
      console.error("PDF export failed:", err);
      alert("Couldn't generate the PDF — check the console for details.");
    } finally {
      setHiddenReport(null);
      setDownloadingKey(null);
    }
  }

  if (loading) {
    return (
      <div className="ih-page ih-loading">
        <Icon name="spinner" size={28} spin />
        <p>Loading previous interviews...</p>
      </div>
    );
  }

  const rounds = history.flatMap(toRounds);
  const completed = rounds.filter((r) => r.status === "completed").length;
  return (
    <div className="ih-page">
      <header className="ih-header">
        <h2>Previous interviews</h2>
        <p>Review your reports and track how you're doing.</p>
      </header>

      {error && <div className="is-error-banner">⚠️ {error}</div>}

      {!error && rounds.length === 0 && (
        <div className="ih-empty">
          <Icon name="layers" size={32} />
          <p>No past interviews yet. Start one from your dashboard.</p>
        </div>
      )}

      {rounds.length > 0 && (
        <div className="ih-stats">
          {[
            ["layers", rounds.length, "Rounds"],
            ["check", completed, "Completed"],
          ].map(([icon, value, label]) => (
            <div key={label} className="ih-stat">
              <span className="ih-tile"><Icon name={icon} size={18} /></span>
              <div>
                <strong>{value}</strong>
                <span>{label}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <ul className="ih-list">
        {rounds.map((round) => {
          const { session, type, status } = round;
          const key = `${session.session_id}:${type}`;
          const busy = downloadingKey === key;
          const date = formatDate(round.dateTime);
          const showScore = type === "coding" && status !== "evaluating";
          const score = Number(round.score) || 0;
          const tone = score <= 40 ? "low" : score <= 80 ? "mid" : "high";

          return (
            <li key={round.id} className="ih-card">
              <span className="ih-tile ih-tile--lg"><Icon name={type} size={22} /></span>

              <div className="ih-info">
                <h3>{round.title}</h3>
                <div className="ih-meta">
                  {date && (
                    <span className="ih-date"><Icon name="calendar" size={13} />{date}</span>
                  )}
                  {!isStale(status, round.dateTime) && <StatusChip status={status} />}
                </div>
              </div>

              {type !== "coding" && status === "completed" && (
                <div className="ih-actions">
                  <button
                    type="button"
                    className="ih-btn"
                    onClick={() => setPreview({ sessionId: session.session_id, roundType: type, role: session.target_role })}
                  >
                    <Icon name="eye" />
                    Preview
                  </button>
                  <button
                    type="button"
                    className="ih-btn"
                    disabled={downloadingKey !== null}
                    onClick={() => handleDownload(session, type)}
                  >
                    <Icon name={busy ? "spinner" : "download"} spin={busy} />
                    PDF
                  </button>
                </div>
              )}

              {showScore && (
                <div className={`ih-score ih-score--${tone}`} style={{ "--pct": score }} aria-label={`Score ${score}%`}>
                  <span>{score}%</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <button type="button" className="ih-btn ih-back" onClick={() => navigate("/dashboard")}>
        <Icon name="back" />
        Back to dashboard
      </button>

      {preview && (
        <ReportPreviewModal
          sessionId={preview.sessionId}
          roundType={preview.roundType}
          role={preview.role}
          onClose={() => setPreview(null)}
        />
      )}

      {/* Off-screen render target for one-click PDF export — never visible,
          just needs to actually paint so html2canvas can capture it. */}
      <div style={{ position: "fixed", top: 0, left: "-10000px", width: 880 }}>
        {hiddenReport && <InterviewReport report={hiddenReport} rootId={HIDDEN_PDF_ROOT_ID} />}
      </div>
    </div>
  );
}