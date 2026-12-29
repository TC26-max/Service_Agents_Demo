// Asking by voice: record up to 15 seconds, turn it into a small WAV file and have it written down. The clip is sent
// once and never stored.
import { api } from "./common.js";

const RATE = 16000,
  LONGEST = 15000;

async function toWav(blob) {
  const context = new AudioContext();
  const sound = await context.decodeAudioData(await blob.arrayBuffer());
  context.close();
  const offline = new OfflineAudioContext(1, Math.max(1, Math.floor(sound.duration * RATE)), RATE);
  const from = offline.createBufferSource();
  from.buffer = sound;
  from.connect(offline.destination);
  from.start();
  const samples = (await offline.startRendering()).getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const word = (at, text) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  word(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // plain samples
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  const bytes = new Uint8Array(view.buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const WHY = {
  NotFoundError: "No microphone was found. You can type instead.",
  NotAllowedError: "The microphone is blocked. Allow it next to the address bar, or type instead.",
};

// recorder({ onState, onText, onError }) gives back one function: the first call starts, the second stops and sends.
export function recorder({ onState, onText, onError }) {
  let recording = null;
  return async function toggle() {
    if (recording) return recording.stop();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      return onError(WHY[e.name] || "The microphone didn't start. You can type instead.");
    }
    const parts = [];
    recording = new MediaRecorder(stream);
    const limit = setTimeout(() => recording?.stop(), LONGEST);
    recording.ondataavailable = (e) => parts.push(e.data);
    recording.onstop = async () => {
      clearTimeout(limit);
      stream.getTracks().forEach((t) => t.stop());
      const clip = new Blob(parts, { type: recording.mimeType });
      recording = null;
      onState("writing");
      try {
        const { token } = await (await fetch("/api/health")).json();
        const { text } = await api(
          "/api/transcribe",
          { audio: await toWav(clip), mime: "audio/wav" },
          { "x-demo-token": token || "" },
        );
        onState("ready");
        if (text) onText(text);
        else onError("No words came through. Try again, a little closer.");
      } catch (e) {
        onState("ready");
        onError(e.message || "That didn't record. You can type instead.");
      }
    };
    recording.start();
    onState("listening");
  };
}
recorder.supported = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && window.OfflineAudioContext);
