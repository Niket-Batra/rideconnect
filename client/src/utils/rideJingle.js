// Ride confirmation announcement.
// Plays a short, generated confirmation chime (Web Audio API — no audio
// file involved) followed by the browser's speech synthesis saying
// "Your Rider Provider is confirmed." No copyrighted song/audio is used.

let didPrepare = false;
let cachedVoice = null;

// --- Voice selection -------------------------------------------------
// Browsers ship several voices of very different quality. Prefer a
// natural/"Neural"-sounding one where available, otherwise fall back to
// any local English voice, otherwise whatever the browser defaults to.
function pickVoice() {
  if (cachedVoice) return cachedVoice;
  if (!("speechSynthesis" in window)) return null;

  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const rank = (v) => {
    const name = v.name.toLowerCase();
    let score = 0;
    if (/natural|neural|premium|enhanced/.test(name)) score += 3;
    if (/google/.test(name)) score += 2;
    if (v.localService) score += 1;
    if (v.lang?.startsWith("en")) score += 1;
    return score;
  };

  cachedVoice = [...voices].sort((a, b) => rank(b) - rank(a))[0] || null;
  return cachedVoice;
}

// --- Confirmation chime ------------------------------------------------
// A brief, pleasant two-note rise (like a soft notification "ding"),
// synthesized on the fly — not a recorded/licensed sound.
function playChime(audioContext) {
  const now = audioContext.currentTime;
  const notes = [
    { freq: 880, start: 0, duration: 0.16 },   // A5
    { freq: 1318.5, start: 0.14, duration: 0.28 }, // E6
  ];

  notes.forEach(({ freq, start, duration }) => {
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;

    const t0 = now + start;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(0.25, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);

    osc.connect(gain).connect(audioContext.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  });

  return notes.reduce((max, n) => Math.max(max, n.start + n.duration), 0);
}

// Call this during the rider's Book action. Browsers only allow audio /
// speech synthesis to start after a user gesture, so this "warms up" both
// the AudioContext and the speech engine while we still have that
// gesture — so the later confirmation (triggered by the realtime socket
// event) isn't blocked. It also pre-loads the voice list.
export function prepareRideJingle() {
  if (didPrepare) return;
  didPrepare = true;

  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (AudioContext) {
    window.__rideAudioCtx ||= new AudioContext();
    if (window.__rideAudioCtx.state === "suspended") {
      window.__rideAudioCtx.resume();
    }
  }

  if ("speechSynthesis" in window) {
    // Voice list loads asynchronously in some browsers.
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = () => {
      cachedVoice = null;
    };
    const warmup = new SpeechSynthesisUtterance(" ");
    warmup.volume = 0;
    window.speechSynthesis.speak(warmup);
  }
}

// Plays the chime, then speaks the ride confirmation message aloud in a
// calm, professional register.
export function playRideJingle() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  let chimeDuration = 0;

  if (AudioContext) {
    window.__rideAudioCtx ||= new AudioContext();
    const ctx = window.__rideAudioCtx;
    if (ctx.state === "suspended") ctx.resume();
    try {
      chimeDuration = playChime(ctx);
    } catch {
      chimeDuration = 0;
    }
  }

  if (!("speechSynthesis" in window)) {
    return Promise.resolve();
  }

  window.speechSynthesis.cancel(); // stop anything already queued/speaking

  window.setTimeout(() => {
    const utterance = new SpeechSynthesisUtterance("Your Rider Provider is confirmed.");
    const voice = pickVoice();
    if (voice) utterance.voice = voice;
    utterance.rate = 0.92;   // slightly slower — calmer, easier to follow
    utterance.pitch = 0.95;  // marginally lower — steadier, less "chirpy"
    utterance.volume = 1;
    window.speechSynthesis.speak(utterance);
  }, chimeDuration * 1000 + 120);

  return Promise.resolve();
}