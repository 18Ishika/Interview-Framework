import { useEffect, useState } from "react";
import { FaceLandmarker, PoseLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODELS = "https://storage.googleapis.com/mediapipe-models";

// Tune these after testing on your own webcam
const RAISE_MS = 2000; // problem must persist this long before alerting
const CLEAR_MS = 1000; // correction must hold this long before clearing
const BLINK_WINDOW_MS = 20000;
const RULES = {
  // show: value that triggers. ok: stricter value needed to clear (stops flicker)
  shoulder: { show: 7, ok: 4 }, // degrees
  head: { show: 12, ok: 8 }, // degrees
  slouch: { show: 0.2, ok: 0.1 }, // fraction of head height lost vs. start
  blink: { show: 35, ok: 28 }, // blinks per minute
};

const angle = (dx, dy) => (Math.atan2(dy, dx) * 180) / Math.PI;

export default function usePostureCoach(videoRef, active) {
  const [alerts, setAlerts] = useState({});

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timer, face, pose;
    const current = {}; // id -> message
    const since = {}; // id -> when the opposite state started
    const baseline = [];
    let blinks = [];
    let eyesClosed = false;
    let blinkStart = null;

    // value is signed for tilts: positive means the candidate's left
    function check(id, value, message, now, delay = true) {
      const on = id in current;
      const flipping = on ? Math.abs(value) < RULES[id].ok : Math.abs(value) > RULES[id].show;
      if (!flipping) {
        delete since[id];
        if (on) current[id] = message(value);
        return;
      }
      since[id] ??= now;
      if (delay && now - since[id] < (on ? CLEAR_MS : RAISE_MS)) return;
      delete since[id];
      if (on) delete current[id];
      else current[id] = message(value);
    }

    function tick() {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      const now = performance.now();
      const { videoWidth: w, videoHeight: h } = video;

      const p = pose.detectForVideo(video, now).landmarks[0];
      // 0 = nose, 11 = left shoulder, 12 = right shoulder
      if (p && p[11].visibility > 0.6 && p[12].visibility > 0.6) {
        const dx = (p[11].x - p[12].x) * w;
        const dy = (p[11].y - p[12].y) * h;
        check("shoulder", angle(dx, dy), (v) =>
          `Your posture is tilted to the ${v > 0 ? "left" : "right"}. Please sit straight.`, now);

        const height = (((p[11].y + p[12].y) / 2 - p[0].y) * h) / Math.abs(dx);
        if (baseline.length < 30) baseline.push(height); // first ~2 seconds
        else {
          const base = [...baseline].sort((a, b) => a - b)[15];
          check("slouch", Math.max(0, 1 - height / base), () =>
            "You are slouching. Please sit upright.", now);
        }
      } else {
        delete since.shoulder;
        delete since.slouch;
      }

      const result = face.detectForVideo(video, now);
      const f = result.faceLandmarks[0];
      if (!f) {
        delete since.head;
        blinks = [];
        blinkStart = null;
      } else {
        // 33 = right eye outer corner, 263 = left eye outer corner
        check("head", angle((f[263].x - f[33].x) * w, (f[263].y - f[33].y) * h), (v) =>
          `Your head is tilted to the ${v > 0 ? "left" : "right"}. Please keep it level.`, now);

        const shapes = result.faceBlendshapes[0].categories;
        const score = (name) => shapes.find((c) => c.categoryName === name).score;
        const closed = (score("eyeBlinkLeft") + score("eyeBlinkRight")) / 2;
        blinkStart ??= now;
        if (!eyesClosed && closed > 0.5) {
          eyesClosed = true;
          blinks.push(now);
        } else if (eyesClosed && closed < 0.3) eyesClosed = false;
        blinks = blinks.filter((t) => now - t < BLINK_WINDOW_MS);
        if (now - blinkStart >= BLINK_WINDOW_MS) {
          check("blink", blinks.length * (60000 / BLINK_WINDOW_MS), () =>
            "You are blinking a lot. Relax your eyes and look at the screen.", now, false);
        }
      }

      setAlerts((prev) =>
        JSON.stringify(prev) === JSON.stringify(current) ? prev : { ...current });
    }

    async function start() {
      const files = await FilesetResolver.forVisionTasks(WASM);
      face = await FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: `${MODELS}/face_landmarker/face_landmarker/float16/1/face_landmarker.task` },
        runningMode: "VIDEO",
        outputFaceBlendshapes: true,
      });
      pose = await PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: `${MODELS}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task` },
        runningMode: "VIDEO",
      });
      if (cancelled) {
        face.close();
        pose.close();
        return;
      }
      timer = setInterval(tick, 66); // about 15 checks per second
    }

    start().catch((err) => console.error("Posture coach failed to start:", err));

    return () => {
      cancelled = true;
      if (timer) {
        clearInterval(timer);
        face.close();
        pose.close();
      }
      setAlerts({});
    };
  }, [active, videoRef]);

  return Object.entries(alerts);
}