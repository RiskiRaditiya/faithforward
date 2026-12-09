/**
 * Audio & SFX Engine for IMIP Wrapped | Kabinet Muharrik 2026
 * Handles dual-track BGM crossfade (Monokrom <-> Perunggu 33x) & Web Audio SFX.
 */

class SoundEngine {
  constructor() {
    this.audioCtx = null;
    this.masterGain = null;
    this.activeTrack = 'calm';
    this.trackVolumes = { calm: 0.48, upbeat: 0.28 };
    this.trackStartOffsets = { calm: 5.25, upbeat: 0 };
    this.bgmFadeDuration = 900;
    this.fadeToken = 0;
    this.upbeatUnlocked = false;
    this.isMuted = false;
    this.hasStarted = false;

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

  getTrackEl(trackName = this.activeTrack) {
    return document.getElementById(trackName === 'upbeat' ? 'bgmAudioUpbeat' : 'bgmAudio');
  }

  getBGM() {
    return this.getTrackEl(this.activeTrack);
  }

  applyStartOffset(el, trackName = this.activeTrack) {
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

  initTrackOffsets() {
    ['calm', 'upbeat'].forEach((trackName) => {
      const el = this.getTrackEl(trackName);
      const offset = this.trackStartOffsets[trackName] || 0;
      if (!el || offset <= 0 || el.dataset.offsetGuarded) return;

      el.dataset.offsetGuarded = '1';
      this.applyStartOffset(el, trackName);
      el.addEventListener('timeupdate', () => {
        if (!el.paused && el.currentTime < offset - 0.15) {
          try {
            el.currentTime = offset;
          } catch (_) {}
        }
      });
    });
  }

  primeSecondaryTrack() {
    if (this.upbeatUnlocked) return;
    const upbeat = this.getTrackEl('upbeat');
    if (!upbeat) return;
    this.upbeatUnlocked = true;
    upbeat.volume = 0;
    const p = upbeat.play();
    if (p && p.then) {
      p.then(() => {
        if (this.activeTrack !== 'upbeat') {
          upbeat.pause();
          try {
            upbeat.currentTime = this.trackStartOffsets.upbeat || 0;
          } catch (_) {}
        }
      }).catch(() => {});
    }
  }

  playBGM(trackName = this.activeTrack) {
    this.init();
    this.activeTrack = trackName;
    const bgm = this.getTrackEl(this.activeTrack);
    if (!bgm) return;

    bgm.muted = false;
    this.isMuted = false;
    if (!this.hasStarted) {
      bgm.volume = 0.24;
    }
    this.hasStarted = true;
    this.applyStartOffset(bgm, this.activeTrack);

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
    const token = ++this.fadeToken;
    const startTime = performance.now();
    const startVol = bgm.volume;
    const target = this.trackVolumes[this.activeTrack] || 0.45;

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

  preloadTrack(trackName) {
    const el = this.getTrackEl(trackName);
    if (!el || el.readyState >= 2) return;
    el.preload = 'auto';
    el.load();
  }

  fadeOutCurrent(durationMs = 2200) {
    const token = ++this.fadeToken;
    const tracks = [this.getTrackEl('calm'), this.getTrackEl('upbeat')].filter(
      (el) => el && !el.paused
    );
    if (!tracks.length) return;

    const startVolumes = tracks.map((el) => el.volume);
    const startTime = performance.now();

    const tick = (now) => {
      if (token !== this.fadeToken) return;
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / durationMs, 1);
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * progress);

      tracks.forEach((el, idx) => {
        el.volume = Math.max(0, startVolumes[idx] * (1 - eased));
      });

      if (progress < 1) {
        requestAnimationFrame(tick);
      } else {
        tracks.forEach((el) => {
          el.pause();
          el.volume = 0;
        });
      }
    };
    requestAnimationFrame(tick);
  }

  fadeCurrentTo(targetVol = 0.07, durationMs = 12800) {
    const token = ++this.fadeToken;
    const tracks = [this.getTrackEl('calm'), this.getTrackEl('upbeat')].filter(
      (el) => el && !el.paused
    );
    if (!tracks.length) return;

    const startVolumes = tracks.map((el) => el.volume);
    const startTime = performance.now();

    const tick = (now) => {
      if (token !== this.fadeToken) return;
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / durationMs, 1);
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * progress);

      tracks.forEach((el, idx) => {
        el.volume = Math.max(0, startVolumes[idx] + (targetVol - startVolumes[idx]) * eased);
      });

      if (progress < 1) {
        requestAnimationFrame(tick);
      } else {
        tracks.forEach((el) => {
          el.volume = targetVol;
        });
      }
    };
    requestAnimationFrame(tick);
  }

  startTrackWithSlowFadeIn(trackName, durationMs = 3200) {
    if (!this.trackVolumes[trackName]) return;
    const otherTrack = trackName === 'upbeat' ? 'calm' : 'upbeat';
    const otherEl = this.getTrackEl(otherTrack);
    const nextEl = this.getTrackEl(trackName);
    this.activeTrack = trackName;

    if (!this.hasStarted || this.isMuted || !nextEl) return;

    const token = ++this.fadeToken;
    const otherStartVol = otherEl && !otherEl.paused ? otherEl.volume : 0;
    const targetVol = this.trackVolumes[trackName];

    nextEl.muted = false;
    nextEl.volume = 0.005;
    this.applyStartOffset(nextEl, trackName);
    const playPromise = nextEl.play();
    if (playPromise && playPromise.catch) {
      playPromise.catch(() => {});
    }

    const startTime = performance.now();
    const tick = (now) => {
      if (token !== this.fadeToken || this.isMuted) return;
      const elapsed = now - startTime;

      if (otherEl && !otherEl.paused) {
        const outProg = Math.min(elapsed / 900, 1);
        const outEase = 0.5 - 0.5 * Math.cos(Math.PI * outProg);
        otherEl.volume = Math.max(0, otherStartVol * (1 - outEase));
        if (outProg >= 1) {
          otherEl.pause();
          otherEl.volume = 0;
        }
      }

      const inProg = Math.min(elapsed / durationMs, 1);
      const inEase = 0.5 - 0.5 * Math.cos(Math.PI * inProg);
      nextEl.volume = Math.min(1, 0.005 + (targetVol - 0.005) * inEase);

      if (inProg < 1) {
        requestAnimationFrame(tick);
      } else {
        nextEl.volume = targetVol;
      }
    };
    requestAnimationFrame(tick);
  }

  sequentialSwitch(nextTrack, fadeOutMs = 1500, gapMs = 350, fadeInMs = 2600) {
    if (!this.trackVolumes[nextTrack] || this.activeTrack === nextTrack) return;

    const prevEl = this.getTrackEl(this.activeTrack);
    const nextEl = this.getTrackEl(nextTrack);
    this.activeTrack = nextTrack;

    if (!this.hasStarted || this.isMuted || !nextEl) return;

    const token = ++this.fadeToken;
    const prevStartVol = prevEl && !prevEl.paused ? prevEl.volume : 0;

    const beginFadeIn = () => {
      if (token !== this.fadeToken || this.isMuted) return;
      const targetVol = this.trackVolumes[nextTrack];
      nextEl.muted = false;
      nextEl.volume = 0.005;
      this.applyStartOffset(nextEl, nextTrack);
      const playPromise = nextEl.play();
      if (playPromise && playPromise.catch) {
        playPromise.catch(() => {});
      }

      const inStart = performance.now();
      const tickIn = (now) => {
        if (token !== this.fadeToken || this.isMuted) return;
        const progress = Math.min((now - inStart) / fadeInMs, 1);
        const eased = 0.5 - 0.5 * Math.cos(Math.PI * progress);
        nextEl.volume = Math.min(1, 0.005 + (targetVol - 0.005) * eased);
        if (progress < 1) {
          requestAnimationFrame(tickIn);
        } else {
          nextEl.volume = targetVol;
        }
      };
      requestAnimationFrame(tickIn);
    };

    if (!prevEl || prevEl.paused || prevStartVol <= 0.005) {
      if (prevEl) {
        prevEl.pause();
        prevEl.volume = 0;
      }
      setTimeout(beginFadeIn, gapMs);
      return;
    }

    const outStart = performance.now();
    const tickOut = (now) => {
      if (token !== this.fadeToken || this.isMuted) return;
      const progress = Math.min((now - outStart) / fadeOutMs, 1);
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * progress);
      prevEl.volume = Math.max(0, prevStartVol * (1 - eased));

      if (progress < 1) {
        requestAnimationFrame(tickOut);
      } else {
        prevEl.pause();
        prevEl.volume = 0;
        setTimeout(beginFadeIn, gapMs);
      }
    };
    requestAnimationFrame(tickOut);
  }

  switchTrack(nextTrack, crossfadeMs = 1400) {
    this.sequentialSwitch(nextTrack, Math.round(crossfadeMs * 0.6), 250, crossfadeMs);
  }

  pauseBGMWithFade() {
    const token = ++this.fadeToken;
    const tracks = [this.getTrackEl('calm'), this.getTrackEl('upbeat')].filter(
      (el) => el && !el.paused
    );
    if (!tracks.length) return;

    const startVolumes = tracks.map((el) => el.volume);
    const startTime = performance.now();
    const fadeDuration = 900;

    const tick = (now) => {
      if (token !== this.fadeToken) return;
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / fadeDuration, 1);
      tracks.forEach((el, idx) => {
        el.volume = Math.max(0, startVolumes[idx] * (1 - progress));
      });

      if (progress < 1) {
        requestAnimationFrame(tick);
      } else {
        tracks.forEach((el) => el.pause());
      }
    };
    requestAnimationFrame(tick);
  }

  toggle() {
    this.init();
    const bgm = this.getBGM();
    if (!bgm) return false;

    if (this.isMuted || bgm.paused) {
      this.playBGM(this.activeTrack);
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
