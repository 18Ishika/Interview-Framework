import React from "react";
import { Ring } from "./Viz";
import { PostureIcon, EyeContactIcon } from "./ReportIcons";

export default function CommunicationAnalysis({
  data,
  title = "Communication During This Round",
}) {
  const eye = data?.eyeContact;

  const eyeDetail = [
    eye?.note,
    eye?.blinksPerMin != null &&
      `${eye.blinksPerMin} blinks/min${eye.blinkLevel ? ` (${eye.blinkLevel})` : ""}`,
    eye?.facingCameraPercent != null &&
      `Facing camera ${eye.facingCameraPercent}%`,
  ].filter(Boolean).join(" · ");

  const metrics = [
    {
      label: "Posture",
      value: data?.posture?.score,
      detail: data?.posture?.note,
      Icon: PostureIcon,
    },
    {
      label: "Eye Contact",
      value: eye?.score,
      detail: eyeDetail,
      Icon: EyeContactIcon,
    },
    {
      label: "Voice",
      value: data?.voice?.score,
      detail: data?.voice?.note,
    },
  ].filter((m) => m.value != null);

  if (metrics.length === 0 && data?.visualConfidenceScore == null) return null;

  return (
    <div>
      <hr className="ir-divider" />

      <div className="ir-section-header">
        <p className="ir-subsection-title" style={{ marginBottom: 0 }}>
          {title}
        </p>

        {data?.visualConfidenceScore != null && (
          <span className="ir-section-score">
            {data.visualConfidenceScore.toFixed(1)}
          </span>
        )}
      </div>

      <div className="ir-rings">
        {metrics.map((m) => {
          const Icon = m.Icon;

          return (
            <div className="ir-ring" key={m.label}>
              <Ring value={m.value} label={m.label} />

              <b className="ir-ring-label">
                {Icon && <Icon />}
                {m.label}
              </b>

              {m.detail && <span>{m.detail}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}