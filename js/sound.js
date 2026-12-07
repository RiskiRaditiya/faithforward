/**
 * Audio & SFX Engine for IMIP Wrapped — Kabinet Muharrik 2026
 * Handles BGM playback with smooth fade-in/out and lightweight Web Audio API SFX.
 */

class SoundEngine {
  constructor() {
    this.audioCtx = null;
    this.masterGain = null;
    this.bgmTargetVolume = 0.55;
    this.bgmFadeDuration = 3500;
    this.isMuted = false;
    this.hasStarted = false;
  }

  init() {
    if (this.audioCtx) {
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.audioCtx = new AudioCtx();
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    this.masterGain = this.audioCtx.createGain();
    this.masterGain.gain.setValueAtTime(0.18, this.audioCtx.currentTime);
    this.masterGain.connect(this.audioCtx.destination);
  }

  getBGM() {
    return document.getElementById('bgmAudio');
  }

  playBGM() {
    this.init();
    const bgm = this.getBGM();
    if (!bgm) return;

    bgm.muted = false;
    this.isMuted = false;
    if (!this.hasStarted) {
      bgm.volume = 0.05;
    }
    this.hasStarted = true;

    const promise = bgm.play();
    if (promise !== undefined) {
      promise
        .then(() => {
          this.fadeInBGM();
        })
        .catch(() => {
          // Autoplay blocked until user gesture
        });
    }
  }

  fadeInBGM() {
    const bgm = this.getBGM();
    if (!bgm) return;
    const startTime = performance.now();
    const startVol = bgm.volume;
    const target = this.bgmTargetVolume;

    const tick = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / this.bgmFadeDuration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      bgm.volume = Math.min(startVol + eased * (target - startVol), 1);

      if (progress < 1 && !bgm.paused && !this.isMuted) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  }

  pauseBGMWithFade() {
    const bgm = this.getBGM();
    if (!bgm || bgm.paused) return;
    const startVolume = bgm.volume;
    const startTime = performance.now();
    const fadeDuration = 900;

    const tick = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / fadeDuration, 1);
      bgm.volume = Math.max(0, startVolume * (1 - progress));

      if (progress < 1) {
        requestAnimationFrame(tick);
      } else {
        bgm.pause();
      }
    };
    requestAnimationFrame(tick);
  }

  toggle() {
    this.init();
    const bgm = this.getBGM();
    if (!bgm) return false;

    if (bgm.paused) {
      this.playBGM();
      return true;
    } else {
      this.isMuted = true;
      this.pauseBGMWithFade();
      return false;
    }
  }

  playTypeTick() {
    if (this.isMuted || !this.audioCtx || this.audioCtx.state !== 'running') return;
    const now = this.audioCtx.currentTime;
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(620 + Math.random() * 140, now);

    gain.gain.setValueAtTime(0.015, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);

    osc.connect(gain);
    gain.connect(this.masterGain || this.audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  playSoftClick() {
    this.init();
    if (this.isMuted || !this.audioCtx || this.audioCtx.state !== 'running') return;
    const now = this.audioCtx.currentTime;
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.06);

    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);

    osc.connect(gain);
    gain.connect(this.masterGain || this.audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playPaperOpen() {
    this.init();
    if (this.isMuted || !this.audioCtx || this.audioCtx.state !== 'running') return;
    const now = this.audioCtx.currentTime;

    // Soft filtered noise whoosh for paper/envelope opening
    const bufferSize = this.audioCtx.sampleRate * 0.45;
    const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }

    const noise = this.audioCtx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(800, now);
    filter.frequency.exponentialRampToValueAtTime(2200, now + 0.35);
    filter.Q.value = 1.4;

    const gain = this.audioCtx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain || this.audioCtx.destination);
    noise.start(now);

    // Warm harmonic chime overlay
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = this.audioCtx.createOscillator();
      const oGain = this.audioCtx.createGain();
      const start = now + idx * 0.07;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      oGain.gain.setValueAtTime(0.001, start);
      oGain.gain.linearRampToValueAtTime(0.045, start + 0.04);
      oGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.8);

      osc.connect(oGain);
      oGain.connect(this.masterGain || this.audioCtx.destination);
      osc.start(start);
      osc.stop(start + 0.85);
    });
  }

  playSparkle() {
    this.init();
    if (this.isMuted || !this.audioCtx || this.audioCtx.state !== 'running') return;
    const now = this.audioCtx.currentTime;
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(587.33, now); // D5
    osc.frequency.exponentialRampToValueAtTime(1174.66, now + 0.25); // D6

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

    osc.connect(gain);
    gain.connect(this.masterGain || this.audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.6);
  }
}

window.soundEngine = new SoundEngine();
