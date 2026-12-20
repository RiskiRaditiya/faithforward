/**
 * Audio & SFX Engine for IMIP Wrapped | Kabinet Muharrik 2026
 * Handles Monokrom BGM playback & Web Audio SFX.
 */

class SoundEngine {
  constructor() {
    this.audioCtx = null;
    this.masterGain = null;
    this.activeTrack = 'calm';
    this.trackVolumes = { calm: 0.46 };
    this.trackStartOffsets = { calm: 0 };
    this.bgmFadeDuration = 900;
    this.fadeToken = 0;
    this.isMuted = false;
    this.hasStarted = false;
    this.audioPrimed = false;
    this.gestureRetryBound = false;
    this.sourceAttached = false;
    this.retryCount = 0;
    this.maxRetries = 3;
    this.retryTimer = null;

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.initTrackOffsets(), { once: true });
    } else {
      this.initTrackOffsets();
    }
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

  getTrackEl() {
    return document.getElementById('bgmAudio');
  }

  getBGM() {
    return this.getTrackEl();
  }

  applyStartOffset(el, trackName = 'calm') {
    const offset = this.trackStartOffsets[trackName] || 0;
    if (offset <= 0 || !el) return;

    const seekIfNeeded = () => {
      if (el.currentTime < offset - 0.05) {
        try {
          el.currentTime = offset;
        } catch (_) {}
      }
    };

    if (el.readyState >= 1) {
      seekIfNeeded();
    } else {
      el.addEventListener('loadedmetadata', seekIfNeeded, { once: true });
    }
  }

  attachSource(el, cacheBust = '') {
    if (!el) return;
    const base = el.dataset.src || el.getAttribute('src') || '';
    if (!base) return;
    el.src = base + cacheBust;
    el.preload = 'auto';
    this.sourceAttached = true;
  }

  syncIcon(playing) {
    const icon = document.getElementById('soundIcon');
    if (icon) icon.textContent = playing ? '🔊' : '🔇';
  }

  initTrackOffsets() {
    const el = this.getTrackEl();
    if (!el || el.dataset.offsetGuarded) return;

    el.dataset.offsetGuarded = '1';
    el.loop = true;

    el.addEventListener('playing', () => {
      this.retryCount = 0;
      this.syncIcon(true);
      this.fadeInBGM();
    });

    el.addEventListener('canplay', () => {
      if (this.hasStarted && !this.isMuted && el.paused) {
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    });

    el.addEventListener('error', () => {
      if (!this.hasStarted || this.isMuted || !this.sourceAttached) return;
      if (this.retryCount >= this.maxRetries) {
        this.syncIcon(false);
        return;
      }
      const resumeTime = el.currentTime || 0;
      this.retryCount += 1;
      clearTimeout(this.retryTimer);
      this.retryTimer = setTimeout(() => {
        if (this.isMuted || !this.hasStarted) return;
        this.attachSource(el, `&r=${this.retryCount}`);
        if (resumeTime > 0.5) {
          const seekOnce = () => {
            try {
              el.currentTime = resumeTime;
            } catch (_) {}
          };
          el.addEventListener('loadedmetadata', seekOnce, { once: true });
        }
        el.load();
        const p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => this.bindGestureRetry());
        }
      }, 900);
    });
  }

  waitForAudioBuffer(maxWaitMs = 10000) {
    const el = this.getTrackEl();
    if (!el || el.readyState >= 4) return Promise.resolve();
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        el.removeEventListener('canplaythrough', finish);
        el.removeEventListener('error', finish);
        resolve();
      };
      const timer = setTimeout(finish, maxWaitMs);
      el.addEventListener('canplaythrough', finish, { once: true });
      el.addEventListener('error', finish, { once: true });
    });
  }

  primeAudio() {
    // Intentionally deferred until first user gesture so initial cold load
    // never stalls HTML/CSS/JS behind a media download on slow 4G.
  }

  primeSecondaryTrack() {}

  preloadTrack() {}

  fadeOutCurrent() {}

  fadeCurrentTo() {}

  startTrackWithSlowFadeIn() {}

  sequentialSwitch() {}

  switchTrack() {}

  bindGestureRetry() {
    if (this.gestureRetryBound) return;
    this.gestureRetryBound = true;
    const retry = () => {
      this.gestureRetryBound = false;
      document.removeEventListener('pointerdown', retry, true);
      document.removeEventListener('click', retry, true);
      const bgm = this.getBGM();
      if (bgm && this.hasStarted && !this.isMuted && bgm.paused) {
        const p = bgm.play();
        if (p && typeof p.then === 'function') {
          p.then(() => this.fadeInBGM()).catch(() => {});
        }
      }
    };
    document.addEventListener('pointerdown', retry, { capture: true, once: true });
    document.addEventListener('click', retry, { capture: true, once: true });
  }

  playBGM() {
    this.init();
    this.activeTrack = 'calm';
    const bgm = this.getBGM();
    if (!bgm) return;

    bgm.muted = false;
    this.isMuted = false;
    if (!this.hasStarted) {
      bgm.volume = 0.24;
    }
    this.hasStarted = true;
    if (!this.sourceAttached) {
      this.attachSource(bgm);
    }
    bgm.preload = 'auto';
    this.audioPrimed = true;

    const promise = bgm.play();
    if (promise !== undefined) {
      promise
        .then(() => {
          this.syncIcon(true);
          this.fadeInBGM();
        })
        .catch(() => {
          this.bindGestureRetry();
        });
    }
  }

  fadeInBGM() {
    const bgm = this.getBGM();
    if (!bgm) return;
    const token = ++this.fadeToken;
    const startTime = performance.now();
    const startVol = bgm.volume;
    const target = this.trackVolumes.calm || 0.46;

    const tick = (now) => {
      if (token !== this.fadeToken || this.isMuted || bgm.paused) return;
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / this.bgmFadeDuration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      bgm.volume = Math.min(startVol + eased * (target - startVol), 1);

      if (progress < 1) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  }

  pauseBGMWithFade() {
    const token = ++this.fadeToken;
    const bgm = this.getBGM();
    if (!bgm || bgm.paused) return;

    const startVol = bgm.volume;
    const startTime = performance.now();
    const fadeDuration = 900;

    const tick = (now) => {
      if (token !== this.fadeToken) return;
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / fadeDuration, 1);
      bgm.volume = Math.max(0, startVol * (1 - progress));

      if (progress < 1) {
        requestAnimationFrame(tick);
      } else {
        bgm.pause();
      }
    };
    requestAnimationFrame(tick);
  }

  fadeToVolume(targetVol, durationMs = 500) {
    const bgm = this.getBGM();
    if (!bgm || this.isMuted || bgm.paused) return;
    const token = ++this.fadeToken;
    const startTime = performance.now();
    const startVol = bgm.volume;
    const clampedTarget = Math.max(0, Math.min(1, targetVol));

    const tick = (now) => {
      if (token !== this.fadeToken || this.isMuted || bgm.paused) return;
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / durationMs, 1);
      const eased = 1 - Math.pow(1 - progress, 2);
      bgm.volume = startVol + (clampedTarget - startVol) * eased;
      if (progress < 1) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  }

  duckBGM(level = 0.08) {
    this.fadeToVolume(level, 480);
  }

  restoreBGM() {
    this.fadeToVolume(this.trackVolumes.calm || 0.46, 650);
  }

  toggle() {
    this.init();
    const bgm = this.getBGM();
    if (!bgm) return false;

    if (this.isMuted || bgm.paused) {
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
