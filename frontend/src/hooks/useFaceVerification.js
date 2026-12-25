import { useState, useRef, useCallback } from 'react';

const FACEAPI_ESM_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/dist/face-api.esm.js';
const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model';
const MIN_MATCH_PERCENT = 55;

let faceapiPromise = null;

async function getFaceApi() {
  if (!faceapiPromise) {
    faceapiPromise = (async () => {
      const faceapi = await import(/* @vite-ignore */ FACEAPI_ESM_URL);
      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
      ]);
      return faceapi;
    })().catch((err) => {
      faceapiPromise = null;
      throw err;
    });
  }
  return faceapiPromise;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load profile photo.'));
    img.src = url;
  });
}

export function useFaceVerification() {
  const [faceState, setFaceState] = useState('idle'); // 'idle' | 'loading' | 'pass' | 'fail'
  const [faceMsg, setFaceMsg] = useState('Not verified yet');
  const [confidence, setConfidence] = useState(null);
  const profileDescriptorRef = useRef({ url: null, descriptor: null });

  const resetFaceCheck = useCallback(() => {
    setFaceState('idle');
    setFaceMsg('Not verified yet');
    setConfidence(null);
  }, []);

  const verifyFace = useCallback(async (videoEl, profileImgUrl) => {
    if (!profileImgUrl) {
      setFaceState('fail');
      setFaceMsg('No profile photo found. Please upload one in your profile.');
      return false;
    }

    if (!videoEl || videoEl.readyState < 2) {
      setFaceState('fail');
      setFaceMsg('Camera feed not ready yet. Try again.');
      return false;
    }

    setFaceState('loading');
    setFaceMsg('Loading face verification models…');
    setConfidence(null);

    try {
      const faceapi = await getFaceApi();

      let profileDescriptor =
        profileDescriptorRef.current.url === profileImgUrl
          ? profileDescriptorRef.current.descriptor
          : null;

      if (!profileDescriptor) {
        setFaceMsg('Analyzing profile photo…');
        const profileImg = await loadImage(profileImgUrl);
        const profileDet = await faceapi
          .detectSingleFace(profileImg)
          .withFaceLandmarks()
          .withFaceDescriptor();

        if (!profileDet) {
          setFaceState('fail');
          setFaceMsg('No clear face detected in your profile photo.');
          return false;
        }
        profileDescriptor = profileDet.descriptor;
        profileDescriptorRef.current = { url: profileImgUrl, descriptor: profileDescriptor };
      }

      setFaceMsg('Matching live camera feed…');
      const liveDet = await faceapi
        .detectSingleFace(videoEl)
        .withFaceLandmarks()
        .withFaceDescriptor();

      if (!liveDet) {
        setFaceState('fail');
        setFaceMsg('No face detected on camera. Look straight at the camera and retry.');
        return false;
      }

      const distance = faceapi.euclideanDistance(profileDescriptor, liveDet.descriptor);
      const matchPct = Math.max(0, Math.min(100, Math.round((1 - distance) * 100)));
      setConfidence(matchPct);

      if (matchPct > MIN_MATCH_PERCENT) {
        setFaceState('pass');
        setFaceMsg(`Identity verified (${matchPct}% match)`);
        return true;
      }

      setFaceState('fail');
      setFaceMsg(`Face did not match profile photo (${matchPct}%). Improve lighting and retry.`);
      return false;
    } catch (err) {
      console.error('Face verification error:', err);
      setFaceState('fail');
      setFaceMsg(err.message || 'Face verification failed. Please retry.');
      return false;
    }
  }, []);

  return { faceState, faceMsg, confidence, verifyFace, resetFaceCheck };
}
