/**
 * Main Application Logic for IMIP Wrapped 2026 | Kabinet Muharrik (V12)
 * Features: Fast progressive preloader, Venom ink-spread opening, cumulative 3D envelope
 * + SPM letter, 11-slide Wrapped Recap, and Unified 1-Scroll Winding Journey
 * ("Jejak Cahaya" + 4-season sky crossfade) + Cinematic Rolling End-Credits + Guestbook.
 */

(function () {
  'use strict';

  const DATA = window.IMIP_DATA;
  const SOUND = window.soundEngine;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGSAP = typeof window.gsap !== 'undefined';
  const isLiteDevice = Boolean(
    (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4)
  );
  if (isLiteDevice) {
    document.body.classList.add('is-lite-device');
  }

  const STORAGE_KEY = 'imip_muharrik_comments_v3';
  const BUBBLE_LIKES_KEY = 'imip_muharrik_bubble_likes_v1';
  const STORY_DURATION_MS = 15000;

  const state = {
    currentPhase: 'phaseOpening',
    openingStarted: false,
    assetsReady: false,
    assetsLoaded: 0,
    assetsTotal: 0,
    envAngle: 0,
    passageProgress: 0,
    passageCompleted: false,
    midnightSkyWeight: 0,
    wrappedIdx: 0,
    wrappedTimerRAF: null,
    wrappedElapsed: 0,
    wrappedLastTick: 0,
    wrappedPaused: false,
    wrappedRenderToken: 0,
    closingGalleryTab: 'lucu',
    lightboxMode: 'gallery',
    lightboxLabel: '',
    lightboxItems: [],
    lightboxItemIdx: 0,
    creditsRolling: false,
    creditsRollRAF: null,
    creditsLastTs: 0,
    bubbleLikes: {}
  };

  const isWrappedPaused = () => state.wrappedPaused;

  /* ---------------------------------------------------------
     Utilities
     --------------------------------------------------------- */
  function switchPhase(nextPhaseId, opts = {}) {
    const prevEl = document.getElementById(state.currentPhase);
    const nextEl = document.getElementById(nextPhaseId);
    if (!nextEl || state.currentPhase === nextPhaseId) return;

    state.currentPhase = nextPhaseId;

    const applyDOM = () => {
      if (prevEl) prevEl.classList.remove('phase-active');
      nextEl.classList.add('phase-active');
      window.scrollTo({ top: 0, behavior: 'instant' });
    };

    if (document.startViewTransition && !prefersReducedMotion && !opts.skipTransition) {
      document.startViewTransition(applyDOM);
    } else {
      applyDOM();
    }
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function pausableDelay(ms, token) {
    if (prefersReducedMotion) return Promise.resolve(true);
    return new Promise((resolve) => {
      let elapsed = 0;
      let last = performance.now();
      const tick = (now) => {
        if (token !== state.wrappedRenderToken || state.currentPhase !== 'phaseWrapped') {
          resolve(false);
          return;
        }
        const dt = now - last;
        last = now;
        if (!isWrappedPaused()) elapsed += dt;
        if (elapsed >= ms) {
          resolve(true);
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  function collectPrimaryAssetUrls() {
    const urls = [
      'assets/brand/imip-logo.webp',
      'assets/brand/logokabinetjelas.webp',
      'assets/brand/logo-polimedia.webp',
      'assets/brand/stempel-ldk-imip.webp',
      'assets/brand/ttd-hafiz.webp',
      'assets/brand/watermark-muharrik.webp',
      'assets/brand/bungabirublur.webp'
    ];
    return urls;
  }

  function collectBackgroundAssetUrls() {
    // Only pre-warm the 8 lightweight Phase 4 sky/cloud/divider assets (~230 KB total)
    // so dokum/IG/gallery images never starve BGM audio on slow 4G connections.
    return [
      'assets/brand/sky-dawn.webp',
      'assets/brand/sky-afternoon.webp',
      'assets/brand/sky-dusk-journey.webp',
      'assets/brand/sky-midnight.webp',
      'assets/brand/cloud-wisps-cool.webp',
      'assets/brand/cloud-wisps-warm.webp',
      'assets/brand/cloud-wisps-dusk.webp',
      'assets/brand/credits-still-divider.webp'
    ];
  }

  function preloadSingleImage(src, timeoutMs = 10000) {
    return new Promise((resolve) => {
      let settled = false;
      const img = new Image();
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(src);
      };
      const timer = setTimeout(finish, timeoutMs);
      img.onload = finish;
      img.onerror = finish;
      img.src = src;
    });
  }

  async function startBackgroundAssetPreload() {
    const bgUrls = collectBackgroundAssetUrls();
    if (bgUrls.length === 0) return;

    // Give BGM audio full network priority before fetching the 8 lightweight sky/cloud assets
    if (SOUND && typeof SOUND.waitForAudioBuffer === 'function') {
      await SOUND.waitForAudioBuffer(10000);
    }

    for (let i = 0; i < bgUrls.length; i++) {
      await preloadSingleImage(bgUrls[i], 12000);
      await delay(350);
    }
  }

  async function startGlobalAssetPreload() {
    const urls = collectPrimaryAssetUrls();
    state.assetsLoaded = 0;
    state.assetsTotal = urls.length;

    const loaderEl = document.getElementById('openingLoader');
    const pctEl = document.getElementById('openingLoaderPct');
    const fillEl = document.getElementById('openingLoaderFill');
    const trackEl = document.getElementById('openingLoaderTrack');
    const countEl = document.getElementById('openingLoaderCount');
    const skipBtn = document.getElementById('openingSkipLoadBtn');
    const promptEl = document.getElementById('openingPrompt');
    const bgPill = document.getElementById('bgPreloadPill');

    const syncProgressUI = () => {
      const total = state.assetsTotal;
      const loaded = state.assetsLoaded;
      const pct = total > 0 ? Math.round((loaded / total) * 100) : 100;
      if (pctEl) pctEl.textContent = `${pct}%`;
      if (fillEl) fillEl.style.width = `${pct}%`;
      if (trackEl) trackEl.setAttribute('aria-valuenow', String(pct));
      if (countEl) countEl.textContent = `Memuat ${loaded} / ${total} aset`;
      if (bgPill && bgPill.classList.contains('is-visible')) {
        bgPill.textContent = `Memuat foto ${pct}%`;
      }
    };

    const completePreload = () => {
      state.assetsReady = true;
      if (loaderEl) loaderEl.classList.add('is-done');
      if (promptEl) promptEl.classList.remove('is-waiting');
      if (bgPill) bgPill.classList.remove('is-visible');
      if (skipBtn) skipBtn.hidden = true;
    };

    if (urls.length === 0) {
      syncProgressUI();
      completePreload();
      return;
    }

    syncProgressUI();

    const skipTimer = setTimeout(() => {
      if (state.assetsLoaded < state.assetsTotal && skipBtn && !state.assetsReady) {
        skipBtn.hidden = false;
      }
    }, 5000);

    let cursor = 0;
    const concurrency = Math.min(4, urls.length);
    const worker = async () => {
      while (cursor < urls.length) {
        const idx = cursor++;
        await preloadSingleImage(urls[idx]);
        state.assetsLoaded += 1;
        syncProgressUI();
      }
    };

    await Promise.all(Array.from({ length: concurrency }, worker));
    clearTimeout(skipTimer);
    completePreload();
  }

  function triggerLightFlash(peakMs = 220, fadeMs = 680) {
    const flash = document.getElementById('lightFlashOverlay');
    if (!flash || prefersReducedMotion) return;
    if (hasGSAP) {
      gsap.killTweensOf(flash);
      gsap.fromTo(
        flash,
        { opacity: 0 },
        {
          opacity: 0.94,
          duration: peakMs / 1000,
          ease: 'power2.out',
          onComplete: () => {
            gsap.to(flash, { opacity: 0, duration: fadeMs / 1000, ease: 'power2.inOut' });
          }
        }
      );
    }
  }

  /* ---------------------------------------------------------
     Organic Venom / Liquid Ink Spread (Dark -> Deep Navy)
     --------------------------------------------------------- */
  function runVenomSpread(originX, originY, onComplete) {
    const canvas = document.getElementById('venomCanvas');
    if (!canvas) {
      if (onComplete) onComplete();
      return;
    }
    const ctx = canvas.getContext('2d');
    const w = (canvas.width = window.innerWidth);
    const h = (canvas.height = window.innerHeight);

    const drawStaticNavy = () => {
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.32, 0, w * 0.5, h * 0.4, Math.hypot(w, h) * 0.85);
      grad.addColorStop(0, '#163363');
      grad.addColorStop(0.55, '#0b1a33');
      grad.addColorStop(1, '#061021');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    };

    window.addEventListener('resize', () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      if (document.body.classList.contains('bg-navy-theme')) drawStaticNavy();
    });

    if (prefersReducedMotion) {
      drawStaticNavy();
      if (onComplete) onComplete();
      return;
    }

    const ox = typeof originX === 'number' ? originX : w * 0.5;
    const oy = typeof originY === 'number' ? originY : h * 0.5;
    const maxRadius = Math.hypot(Math.max(ox, w - ox), Math.max(oy, h - oy)) * 1.18;
    const lobes = 28;
    const phases = Array.from({ length: lobes }, () => Math.random() * Math.PI * 2);
    const duration = 2300;
    const start = performance.now();

    function frame(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const baseR = eased * maxRadius;

      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.beginPath();

      const steps = 140;
      for (let i = 0; i <= steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const tendrilFade = 1 - Math.pow(t, 2.2);
        const wave =
          Math.sin(ang * 7 + t * 5 + phases[0]) * 0.16 +
          Math.sin(ang * 13 - t * 7 + phases[4]) * 0.11 +
          Math.cos(ang * 21 + t * 9 + phases[9]) * 0.07;
        const r = Math.max(0, baseR * (1 + wave * tendrilFade));
        const px = ox + Math.cos(ang) * r;
        const py = oy + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      ctx.shadowColor = 'rgba(72, 146, 235, 0.55)';
      ctx.shadowBlur = 28 * (1 - t * 0.7);

      const grad = ctx.createRadialGradient(ox, oy, 0, w * 0.5, h * 0.4, Math.max(10, baseR));
      grad.addColorStop(0, '#193b72');
      grad.addColorStop(0.6, '#0b1a33');
      grad.addColorStop(1, '#061021');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();

      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        drawStaticNavy();
        if (onComplete) onComplete();
      }
    }

    requestAnimationFrame(frame);
  }

  /* ---------------------------------------------------------
     Ambient Particle & Sparkle Burst Canvas
     --------------------------------------------------------- */
  let spawnSparkleBurst = () => {};

  function initAmbientCanvas() {
    const canvas = document.getElementById('ambientCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const particles = Array.from({ length: isLiteDevice ? 16 : 38 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 2.0,
      vx: (Math.random() - 0.5) * 0.2,
      vy: -0.14 - Math.random() * 0.32,
      alpha: 0.14 + Math.random() * 0.42,
      gold: Math.random() > 0.45
    }));

    const bursts = [];

    spawnSparkleBurst = (x, y, count = 16) => {
      if (prefersReducedMotion) return;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 0.8 + Math.random() * 2.8;
        bursts.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 0.6,
          r: 1.5 + Math.random() * 2.4,
          life: 1,
          decay: 0.018 + Math.random() * 0.018
        });
      }
    };

    window.addEventListener('resize', () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });

    if (prefersReducedMotion) return;

    let ambientCleared = false;
    function tick() {
      if ((state.currentPhase === 'phaseClosing' || state.currentPhase === 'phaseWrapped') && bursts.length === 0) {
        if (!ambientCleared) {
          ctx.clearRect(0, 0, width, height);
          ambientCleared = true;
        }
        requestAnimationFrame(tick);
        return;
      }
      ambientCleared = false;
      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -10) {
          p.y = height + 10;
          p.x = Math.random() * width;
        }
        if (p.x < -10) p.x = width + 10;
        if (p.x > width + 10) p.x = -10;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.gold
          ? `rgba(244, 159, 42, ${p.alpha})`
          : `rgba(106, 169, 233, ${p.alpha})`;
        ctx.fill();
      }

      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.x += b.vx;
        b.y += b.vy;
        b.life -= b.decay;
        if (b.life <= 0) {
          bursts.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * b.life, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 206, 112, ${b.life * 0.85})`;
        ctx.fill();
      }

      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function initSoundToggle() {
    const btn = document.getElementById('soundToggleBtn');
    const icon = document.getElementById('soundIcon');
    if (!btn || !icon) return;

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const playing = SOUND.toggle();
      icon.textContent = playing ? '🔊' : '🔇';
    });
  }

  /* ---------------------------------------------------------
     PHASE 1: OPENING (Venom Spread + Bottom Hint Vanishes)
     --------------------------------------------------------- */
  async function typeText(el, text, charMs = 66) {
    el.style.opacity = '1';
    el.classList.add('typing');
    el.textContent = '';
    for (let i = 0; i < text.length; i++) {
      el.textContent += text[i];
      if (i % 3 === 0) SOUND.playTypeTick();
      await delay(prefersReducedMotion ? 5 : charMs);
    }
    el.classList.remove('typing');
  }

  async function runOpeningSequence(e) {
    if (!state.assetsReady || state.openingStarted) return;
    state.openingStarted = true;

    const loaderEl = document.getElementById('openingLoader');
    if (loaderEl) loaderEl.classList.add('is-done');

    const promptEl = document.getElementById('openingPrompt');
    if (promptEl) promptEl.classList.add('is-hidden');

    SOUND.playBGM();
    const icon = document.getElementById('soundIcon');
    if (icon) icon.textContent = '🔊';

    // Keep background pitch-black while Venom tendrils spread; add bg-navy-theme ONLY after full coverage!
    const ox = e && typeof e.clientX === 'number' ? e.clientX : undefined;
    const oy = e && typeof e.clientY === 'number' ? e.clientY : undefined;
    runVenomSpread(ox, oy, () => {
      document.documentElement.classList.remove('bg-pitch-dark');
      document.documentElement.classList.add('bg-navy-theme');
      document.body.classList.remove('bg-pitch-dark');
      document.body.classList.add('bg-navy-theme');
    });

    await delay(1950);

    const quoteEl = document.getElementById('quoteLine');
    for (let i = 0; i < DATA.openingQuotes.length; i++) {
      await typeText(quoteEl, DATA.openingQuotes[i], 74);
      await delay(i === DATA.openingQuotes.length - 1 ? 3100 : 2700);
      if (i < DATA.openingQuotes.length - 1) {
        quoteEl.style.opacity = '0';
        await delay(850);
      }
    }

    switchPhase('phaseLetter');
    animateEnvelopeEntrance();
  }

  function initPhaseOpening() {
    const phaseOpening = document.getElementById('phaseOpening');
    if (!phaseOpening) return;
    phaseOpening.addEventListener('click', runOpeningSequence);

    const skipBtn = document.getElementById('openingSkipLoadBtn');
    if (skipBtn) {
      skipBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.assetsReady = true;
        const loaderEl = document.getElementById('openingLoader');
        const promptEl = document.getElementById('openingPrompt');
        const bgPill = document.getElementById('bgPreloadPill');
        if (loaderEl) loaderEl.classList.add('is-done');
        if (promptEl) promptEl.classList.remove('is-waiting');
        if (bgPill && state.assetsLoaded < state.assetsTotal) {
          const pct = state.assetsTotal > 0 ? Math.round((state.assetsLoaded / state.assetsTotal) * 100) : 100;
          bgPill.textContent = `Memuat foto ${pct}%`;
          bgPill.classList.add('is-visible');
        }
        runOpeningSequence(e);
      });
    }
  }

  /* ---------------------------------------------------------
     PHASE 2: TEXTURED 3D ENVELOPE (CUMULATIVE SWIPE) & SPM LETTER
     --------------------------------------------------------- */
  function populateLetter() {
    const l = DATA.letter;
    document.getElementById('envFrontGreeting').textContent = l.frontGreeting;
    document.getElementById('envFrontSub').textContent = l.frontSub;

    document.getElementById('letterDate').textContent = l.date;
    document.getElementById('letterNomor').textContent = l.nomor;
    document.getElementById('letterHal').textContent = l.hal;
    document.getElementById('letterLampiran').textContent = l.lampiran;
    document.getElementById('letterRecipientTitle').textContent = l.recipientTitle;
    document.getElementById('letterRecipientPlace').textContent = l.recipientPlace;
    document.getElementById('letterSalutation').textContent = l.salutation;

    const pWrap = document.getElementById('letterParagraphs');
    pWrap.innerHTML = '';
    l.paragraphs.forEach((txt) => {
      const p = document.createElement('p');
      p.textContent = txt;
      pWrap.appendChild(p);
    });

    document.getElementById('letterClosingLine').textContent = l.closingLine;
    document.getElementById('letterSignerTitle').textContent = l.signerTitle;
    document.getElementById('letterSignerName').textContent = l.signerName;
    document.getElementById('letterSignerNim').textContent = l.signerNim;
    document.getElementById('letterSignature').src = l.signatureImg;
    document.getElementById('letterStamp').src = l.stampImg;
  }

  function animateEnvelopeEntrance() {
    const envWrap = document.getElementById('envelopeWrap');
    const envCard = document.getElementById('envelopeCard');
    if (envCard) {
      if (hasGSAP) {
        gsap.set(envCard, { rotationY: 0, force3D: true });
      }
      envCard.querySelectorAll('img').forEach((img) => {
        if (img.decode) img.decode().catch(() => {});
      });
    }
    if (hasGSAP && !prefersReducedMotion && envWrap) {
      gsap.fromTo(
        envWrap,
        { scale: 0.84, y: 24, opacity: 0 },
        { scale: 1, y: 0, opacity: 1, duration: 1.45, ease: 'power2.out' }
      );
    }
  }

  function initPhaseLetter() {
    populateLetter();
    const envCard = document.getElementById('envelopeCard');
    const envScene = document.getElementById('envelopeScene');
    const envWrap = document.getElementById('envelopeWrap');
    const risingSheet = document.getElementById('envRisingSheet');
    const openSealBtn = document.getElementById('openEnvelopeBtn');
    const paper = document.getElementById('letterPaper');
    const letterCtaWrap = document.getElementById('letterCtaWrap');
    const btnStartFilm = document.getElementById('btnStartFilm');

    state.envAngle = 0;
    let isOpened = false;
    let isDragging = false;
    let startX = 0;
    let currentDragDeg = 0;
    let didDrag = false;

    const snapToAngle = (targetAngle) => {
      state.envAngle = targetAngle;
      if (hasGSAP && !prefersReducedMotion) {
        gsap.to(envCard, {
          rotationY: state.envAngle,
          duration: 0.65,
          ease: 'power2.out'
        });
      } else {
        envCard.style.transform = `rotateY(${state.envAngle}deg)`;
      }
    };

    const isShowingBack = () => Math.abs(((state.envAngle % 360) + 360) % 360 - 180) < 1;

    const openEnvelope = async () => {
      if (isOpened || !isShowingBack()) return;
      isOpened = true;

      SOUND.playPaperOpen();
      envCard.classList.add('is-opening');

      // 1. Flap opens, miniature SPM sheet rises out -> Soft Light Flash -> Official SPM Paper glides in!
      await delay(380);
      if (hasGSAP && !prefersReducedMotion && risingSheet) {
        gsap.fromTo(
          risingSheet,
          { opacity: 1, y: 12, scale: 0.96 },
          { opacity: 1, y: -145, scale: 1.06, duration: 1.05, ease: 'power2.out' }
        );
        await delay(960);
        triggerLightFlash(300, 820);
        await delay(260);

        envWrap.style.display = 'none';
        paper.classList.add('is-visible');
        paper.setAttribute('aria-hidden', 'false');
        if (letterCtaWrap) {
          letterCtaWrap.classList.add('is-visible');
      prewarmMontageAssets();
          letterCtaWrap.setAttribute('aria-hidden', 'false');
        }
        gsap.fromTo(
          paper,
          { y: 42, scale: 0.92, rotation: 0, opacity: 0 },
          { y: 0, scale: 1, rotation: 0, opacity: 1, duration: 1.25, ease: 'power2.out' }
        );
        if (letterCtaWrap) {
          gsap.fromTo(
            letterCtaWrap,
            { y: 18, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.75, delay: 0.45, ease: 'power2.out' }
          );
        }
      } else {
        envWrap.style.display = 'none';
        paper.classList.add('is-visible');
        paper.setAttribute('aria-hidden', 'false');
        if (letterCtaWrap) {
          letterCtaWrap.classList.add('is-visible');
          letterCtaWrap.setAttribute('aria-hidden', 'false');
        }
      }
    };

    envScene.addEventListener('pointerdown', (e) => {
      if (isOpened || e.target.closest('#openEnvelopeBtn')) return;
      isDragging = true;
      didDrag = false;
      startX = e.clientX;
      currentDragDeg = 0;
      if (hasGSAP) gsap.killTweensOf(envCard);
    });

    envScene.addEventListener('pointermove', (e) => {
      if (!isDragging || isOpened) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 6) didDrag = true;
      currentDragDeg = Math.max(-145, Math.min(145, dx * 0.55));
      if (hasGSAP) {
        gsap.set(envCard, { rotationY: state.envAngle + currentDragDeg });
      } else {
        envCard.style.transform = `rotateY(${state.envAngle + currentDragDeg}deg)`;
      }
    });

    const endDrag = (e) => {
      if (!isDragging || isOpened) return;
      isDragging = false;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 36) {
        SOUND.playSoftClick();
        snapToAngle(state.envAngle + (dx > 0 ? 180 : -180));
      } else if (Math.abs(dx) <= 10) {
        if (!isShowingBack()) {
          SOUND.playSoftClick();
          snapToAngle(state.envAngle + 180);
        } else {
          openEnvelope();
        }
      } else {
        snapToAngle(state.envAngle);
      }
      setTimeout(() => {
        didDrag = false;
      }, 60);
    };

    envScene.addEventListener('pointerup', endDrag);
    envScene.addEventListener('pointercancel', endDrag);

    openSealBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openEnvelope();
    });

    btnStartFilm.addEventListener('click', async () => {
      SOUND.playSoftClick();
      const paperEl = document.getElementById('letterPaper');
      const ctaEl = document.getElementById('letterCtaWrap');
      if (hasGSAP && !prefersReducedMotion) {
        if (ctaEl) gsap.to(ctaEl, { opacity: 0, y: 10, duration: 0.55, ease: 'power2.inOut' });
        if (paperEl) gsap.to(paperEl, { opacity: 0, y: -14, scale: 0.99, duration: 0.95, ease: 'power2.inOut' });
        await delay(950);
      } else {
        await delay(350);
      }
      await transitionToClosing();
      if (hasGSAP) {
        if (paperEl) gsap.set(paperEl, { clearProps: 'opacity,y,scale' });
        if (ctaEl) gsap.set(ctaEl, { clearProps: 'opacity,y' });
      }
    });
  }

  /* ---------------------------------------------------------
     SHARED LIGHTBOX CONTROLLER (Used by Scrapbook & Closing Gallery)
     --------------------------------------------------------- */
  let openMediaLightbox = () => {};

  function setupDialogDismiss(dlg, closeBtn) {
    if (!dlg || !closeBtn) return;
    closeBtn.addEventListener('click', () => {
      SOUND.playSoftClick();
      dlg.close();
    });
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
  }

  function initSharedLightbox() {
    const dlg = document.getElementById('closingLightbox');
    const mediaBox = document.getElementById('closingLightboxMedia');
    const metaEl = document.getElementById('closingLightboxMeta');
    const capEl = document.getElementById('closingLightboxCaption');
    const prevBtn = document.getElementById('closingLightboxPrev');
    const nextBtn = document.getElementById('closingLightboxNext');
    const closeBtn = document.getElementById('closingLightboxClose');
    const stageEl = document.getElementById('closingLightboxStage');
    if (!dlg || !mediaBox) return;

    const stopActiveLightboxMedia = () => {
      const vid = mediaBox.querySelector('video');
      if (vid) {
        vid.pause();
        vid.removeAttribute('src');
      }
      mediaBox.innerHTML = '';
      if (SOUND && SOUND.restoreBGM) SOUND.restoreBGM();
    };

    const renderLightboxItem = () => {
      const items = state.lightboxItems || [];
      if (items.length === 0) return;

      const safeIdx = ((state.lightboxItemIdx % items.length) + items.length) % items.length;
      state.lightboxItemIdx = safeIdx;
      const item = items[safeIdx];

      stopActiveLightboxMedia();

      if (metaEl) metaEl.textContent = `${state.lightboxLabel} | ${safeIdx + 1} / ${items.length}`;
      if (capEl) capEl.textContent = item.caption || '';

      const hasMultiple = items.length > 1;
      if (prevBtn) prevBtn.style.display = hasMultiple ? 'grid' : 'none';
      if (nextBtn) nextBtn.style.display = hasMultiple ? 'grid' : 'none';

      const isVideo = item.type === 'video' || /\.(mp4|webm|mov)(\?.*)?$/i.test(String(item.src || ''));
      if (isVideo) {
        const video = document.createElement('video');
        video.src = item.src;
        if (item.poster) video.poster = item.poster;
        video.controls = true;
        video.playsInline = true;
        video.autoplay = true;
        video.addEventListener('play', () => {
          if (SOUND && SOUND.duckBGM) SOUND.duckBGM(0.08);
        });
        video.addEventListener('pause', () => {
          if (SOUND && SOUND.restoreBGM) SOUND.restoreBGM();
        });
        video.addEventListener('ended', () => {
          if (SOUND && SOUND.restoreBGM) SOUND.restoreBGM();
        });
        mediaBox.appendChild(video);
      } else {
        const img = document.createElement('img');
        img.src = item.src;
        img.alt = item.caption || state.lightboxLabel;
        mediaBox.appendChild(img);
      }
    };

    openMediaLightbox = (label, items, startIdx = 0) => {
      if (!Array.isArray(items) || items.length === 0) return;
      SOUND.playSoftClick();
      state.lightboxLabel = label || 'Dokumentasi';
      state.lightboxItems = items;
      state.lightboxItemIdx = startIdx;
      renderLightboxItem();
      if (!dlg.open) dlg.showModal();
    };

    const closeLightbox = () => {
      stopActiveLightboxMedia();
      if (dlg.open) dlg.close();
    };

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        SOUND.playSoftClick();
        state.lightboxItemIdx -= 1;
        renderLightboxItem();
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        SOUND.playSoftClick();
        state.lightboxItemIdx += 1;
        renderLightboxItem();
      });
    }
    if (closeBtn) closeBtn.addEventListener('click', closeLightbox);

    dlg.addEventListener('close', stopActiveLightboxMedia);
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) closeLightbox();
    });
    dlg.addEventListener('keydown', (e) => {
      if (!dlg.open) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        state.lightboxItemIdx -= 1;
        renderLightboxItem();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        state.lightboxItemIdx += 1;
        renderLightboxItem();
      }
    });

    if (stageEl) {
      let touchStartX = null;
      stageEl.addEventListener('pointerdown', (e) => {
        touchStartX = e.clientX;
      });
      stageEl.addEventListener('pointerup', (e) => {
        if (touchStartX === null) return;
        const dx = e.clientX - touchStartX;
        touchStartX = null;
        if (Math.abs(dx) > 42 && state.lightboxItems.length > 1) {
          SOUND.playSoftClick();
          state.lightboxItemIdx += dx < 0 ? 1 : -1;
          renderLightboxItem();
        }
      });
    }
  }

  /* ---------------------------------------------------------
     TRANSITION: LETTER -> WRAPPED
     --------------------------------------------------------- */
  async function startWrappedTransition() {
    SOUND.playSparkle();
    state.wrappedIdx = 0;
    state.wrappedPaused = false;

    const curtain = document.getElementById('wrappedTransitionCurtain');
    if (curtain && hasGSAP && !prefersReducedMotion) {
      curtain.classList.add('is-visible');
      curtain.setAttribute('aria-hidden', 'false');
      gsap.set(curtain, { yPercent: -100, opacity: 1 });
      await new Promise((res) =>
        gsap.to(curtain, { yPercent: 0, duration: 0.56, ease: 'power3.inOut', onComplete: res })
      );
      switchPhase('phaseWrapped', { skipTransition: true });
      renderWrappedSlide();
      if (!backgroundPreloadStarted) {
        backgroundPreloadStarted = true;
        setTimeout(() => {
          startBackgroundAssetPreload();
          prewarmClosingSkies();
        }, 1400);
      }
      await delay(460);
      await new Promise((res) =>
        gsap.to(curtain, { yPercent: 100, duration: 0.62, ease: 'power3.inOut', onComplete: res })
      );
      curtain.classList.remove('is-visible');
      curtain.setAttribute('aria-hidden', 'true');
      gsap.set(curtain, { clearProps: 'all' });
    } else {
      switchPhase('phaseWrapped', { skipTransition: true });
      renderWrappedSlide();
      if (!backgroundPreloadStarted) {
        backgroundPreloadStarted = true;
        setTimeout(() => {
          startBackgroundAssetPreload();
          prewarmClosingSkies();
        }, 900);
      }
    }
  }

  /* ---------------------------------------------------------
     PHASE 4A: TIME-LAPSE HORIZON PASSAGE ("TAHAN UNTUK MELANGKAH")
     --------------------------------------------------------- */
  const PASSAGE_MONTH_META = [
    { short: 'FEB', name: 'FEBRUARI', days: 28, whisper: 'Rapat Kerja Pertama' },
    { short: 'MAR', name: 'MARET', days: 31, whisper: 'Buka & Malam I’tikaf' },
    { short: 'APR', name: 'APRIL', days: 30, whisper: 'Saling Memaafkan' },
    { short: 'MEI', name: 'MEI', days: 31, whisper: 'Tiga Hari Dauroh' },
    { short: 'JUN', name: 'JUNI', days: 30, whisper: 'Terik Idul Adha' },
    { short: 'JUL', name: 'JULI', days: 31, whisper: 'Jeda & Penguatan' },
    { short: 'AGU', name: 'AGUSTUS', days: 31, whisper: 'Jaga Booth Seharian' },
    { short: 'SEP', name: 'SEPTEMBER', days: 30, whisper: 'Bebenah Sekretariat' },
    { short: 'OKT', name: 'OKTOBER', days: 31, whisper: 'Syiar Maulid Hangat' },
    { short: 'NOV', name: 'NOVEMBER', days: 30, whisper: 'Tawa Adik-Adik' },
    { short: 'DES', name: 'DESEMBER', days: 20, whisper: 'Malam Rasa Syukur' }
  ];

  const PASSAGE_CHAPTERS = [
    {
      rangeEnd: 0.27,
      badge: 'FAJAR | FEBRUARI - APRIL',
      text: 'Berawal dari satu ruangan yang masih penuh canggung.'
    },
    {
      rangeEnd: 0.56,
      badge: 'SIANG | MEI - JULI',
      text: 'Lelah rapat dan kuliah yang diam-diam kita bagi.'
    },
    {
      rangeEnd: 0.80,
      badge: 'SENJA | AGUSTUS - OKTOBER',
      text: 'Sampai tempat ini pelan-pelan berubah jadi rumah.'
    },
    {
      rangeEnd: 1.01,
      badge: 'MALAM | NOVEMBER - DESEMBER',
      text: '310 hari berlalu. Terima kasih sudah bertahan.'
    }
  ];

  let skiesPrewarmed = false;
  function prewarmClosingSkies() {
    if (skiesPrewarmed) return;
    skiesPrewarmed = true;
    const imgs = document.querySelectorAll('#journeySkyBackdrop img');
    imgs.forEach((img) => {
      img.removeAttribute('loading');
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
    });
  }

  function applySkyForProgress(progress) {
    const p = Math.max(0, Math.min(1, progress));
    const sky0 = document.getElementById('skyLayer0');
    const sky1 = document.getElementById('skyLayer1');
    const sky2 = document.getElementById('skyLayer2');
    const sky3 = document.getElementById('skyLayer3');
    const fx0 = document.getElementById('skyFx0');
    const fx1 = document.getElementById('skyFx1');
    const fx2 = document.getElementById('skyFx2');
    const fx3 = document.getElementById('skyFx3');
    const wash = document.getElementById('passageSkyWash');
    const peak = 0.94;
    const lerpOp = (val, a, b) => Math.max(0, Math.min(1, (val - a) / (b - a)));

    if (sky0 && sky1 && sky2 && sky3) {
      const w0 = p < 0.18 ? 1 : 1 - lerpOp(p, 0.18, 0.32);
      const w1 = p < 0.16 ? 0 : p < 0.42 ? lerpOp(p, 0.16, 0.30) : 1 - lerpOp(p, 0.42, 0.58);
      const w2 = p < 0.42 ? 0 : p < 0.64 ? lerpOp(p, 0.42, 0.56) : 1 - lerpOp(p, 0.64, 0.80);
      const w3 = p < 0.66 ? 0 : lerpOp(p, 0.66, 0.86);
      sky0.style.opacity = (w0 * peak).toFixed(3);
      sky1.style.opacity = (w1 * peak).toFixed(3);
      sky2.style.opacity = (w2 * peak).toFixed(3);
      sky3.style.opacity = (w3 * peak).toFixed(3);
      if (fx0) fx0.style.opacity = (w0 * 0.88).toFixed(3);
      if (fx1) fx1.style.opacity = (w1 * 0.92).toFixed(3);
      if (fx2) fx2.style.opacity = (w2 * 0.94).toFixed(3);
      if (fx3) fx3.style.opacity = w3.toFixed(3);
      state.midnightSkyWeight = w3;
      if (w3 > 0.02) {
        ensureMidnightStarsRunning();
      }

      // Distinct daylight / sunset atmospheric wash so Fajar -> Siang -> Senja -> Malam read instantly
      if (wash) {
        if (p < 0.24) {
          wash.style.background = 'radial-gradient(circle at 18% 76%, rgba(255, 166, 108, 0.36) 0%, rgba(255, 134, 92, 0.08) 46%, rgba(8, 20, 42, 0) 76%)';
          wash.style.opacity = (0.95 - lerpOp(p, 0.14, 0.24) * 0.4).toFixed(2);
        } else if (p < 0.52) {
          wash.style.background = 'linear-gradient(180deg, rgba(82, 162, 245, 0.36) 0%, rgba(168, 218, 255, 0.24) 56%, rgba(14, 30, 58, 0.18) 100%)';
          const bell = p < 0.36 ? lerpOp(p, 0.24, 0.36) : 1 - lerpOp(p, 0.44, 0.52) * 0.35;
          wash.style.opacity = (0.45 + 0.5 * bell).toFixed(2);
        } else if (p < 0.80) {
          wash.style.background = 'radial-gradient(circle at 82% 76%, rgba(255, 118, 54, 0.42) 0%, rgba(196, 88, 128, 0.16) 44%, rgba(12, 20, 46, 0) 78%)';
          wash.style.opacity = (1 - lerpOp(p, 0.68, 0.80)).toFixed(2);
        } else {
          wash.style.opacity = '0';
        }
      }
    }
  }

  let resetPassageToStart = () => {};

  let ensureMidnightStarsRunning = () => {};

  function initMidnightStarsCanvas() {
    const canvas = document.getElementById('midnightStarsCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let stars = [];
    let rafId = null;
    let nextMeteorAt = performance.now() + 3500;
    let meteor = null;

    const palette = [
      [255, 255, 255],
      [204, 228, 255],
      [255, 238, 198],
      [182, 216, 255]
    ];

    const seedStars = () => {
      const count = isLiteDevice ? 130 : 210;
      stars = Array.from({ length: count }, (_, idx) => {
        const yRatio = Math.random() * 0.96;
        // Soft natural attenuation above the hill horizon so 0 stars hit the ground
        const horizonFade = yRatio > 0.72 ? Math.max(0, 1 - (yRatio - 0.72) / 0.28) : 1;
        const isHero = idx < (isLiteDevice ? 9 : 16) && yRatio < 0.62;
        return {
          x: Math.random() * width,
          y: yRatio * height,
          baseR: isHero ? 1.35 + Math.random() * 0.55 : 0.55 + Math.random() * 1.1,
          minA: 0.08 + Math.random() * 0.16,
          maxA: (0.72 + Math.random() * 0.28) * horizonFade,
          phase: Math.random() * Math.PI * 2,
          speed: 0.85 + Math.random() * 2.25,
          vx: 0.008 + Math.random() * 0.025,
          color: palette[idx % palette.length],
          isHero
        };
      });
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      const stableH = Math.max(window.innerHeight, (window.screen && window.screen.height) || window.innerHeight);
      height = Math.round(stableH * 0.78);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seedStars();
    };

    resize();
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      if (Math.abs(window.innerWidth - width) < 4) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 160);
    });

    const spawnMeteor = (now) => {
      const startX = width * (0.04 + Math.random() * 0.55);
      const startY = height * (0.06 + Math.random() * 0.34);
      const len = 72 + Math.random() * 54;
      meteor = {
        x: startX,
        y: startY,
        vx: 4.8 + Math.random() * 2.4,
        vy: 2.3 + Math.random() * 1.2,
        len,
        born: now,
        lifeMs: 780 + Math.random() * 280
      };
      nextMeteorAt = now + 7500 + Math.random() * 6000;
    };

    const renderStatic = () => {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const a = (s.minA + s.maxA) * 0.55;
        if (a < 0.02) continue;
        ctx.fillStyle = `rgba(${s.color[0]},${s.color[1]},${s.color[2]},${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.baseR, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (now) => {
      if (state.currentPhase !== 'phaseClosing' || state.midnightSkyWeight <= 0.02 || document.hidden) {
        rafId = null;
        ctx.clearRect(0, 0, width, height);
        return;
      }

      const t = now * 0.001;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        s.x += s.vx;
        if (s.x > width + 4) s.x = -4;

        // Independent per-star pulse (modulates BOTH alpha AND radius)
        const wave = 0.5 + 0.5 * Math.sin(t * s.speed + s.phase);
        const twinkle = wave * wave;
        const alpha = s.minA * (s.maxA > 0 ? 1 : 0) + (s.maxA - s.minA * (s.maxA > 0 ? 1 : 0)) * twinkle;
        if (alpha <= 0.02) continue;

        const r = s.baseR * (0.74 + 0.44 * twinkle);
        const [cr, cg, cb] = s.color;

        if (s.isHero && twinkle > 0.48) {
          // Soft luminous halo
          ctx.fillStyle = `rgba(${cr},${cg},${cb},${(alpha * 0.22).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, r * 2.8, 0, Math.PI * 2);
          ctx.fill();

          // Delicate 4-point cross sparkle
          const arm = r * (2.6 + twinkle * 2.4);
          ctx.strokeStyle = `rgba(${cr},${cg},${cb},${(alpha * 0.58).toFixed(3)})`;
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(s.x - arm, s.y);
          ctx.lineTo(s.x + arm, s.y);
          ctx.moveTo(s.x, s.y - arm);
          ctx.lineTo(s.x, s.y + arm);
          ctx.stroke();
        }

        ctx.fillStyle = `rgba(${cr},${cg},${cb},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Occasional graceful shooting star strictly in upper sky (0% - 48%)
      if (!isLiteDevice) {
        if (!meteor && now >= nextMeteorAt) {
          spawnMeteor(now);
        }
        if (meteor) {
          const age = now - meteor.born;
          if (age >= meteor.lifeMs) {
            meteor = null;
          } else {
            const p = age / meteor.lifeMs;
            const fade = p < 0.18 ? p / 0.18 : 1 - (p - 0.18) / 0.82;
            const hx = meteor.x + meteor.vx * (age * 0.06);
            const hy = meteor.y + meteor.vy * (age * 0.06);
            const norm = Math.hypot(meteor.vx, meteor.vy);
            const tx = hx - (meteor.vx / norm) * meteor.len;
            const ty = hy - (meteor.vy / norm) * meteor.len;
            const grad = ctx.createLinearGradient(tx, ty, hx, hy);
            grad.addColorStop(0, 'rgba(216,238,255,0)');
            grad.addColorStop(1, `rgba(255,255,255,${(fade * 0.88).toFixed(3)})`);
            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(hx, hy);
            ctx.stroke();
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    ensureMidnightStarsRunning = () => {
      if (prefersReducedMotion) {
        renderStatic();
        return;
      }
      if (!rafId && state.currentPhase === 'phaseClosing' && state.midnightSkyWeight > 0.02 && !document.hidden) {
        rafId = requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.currentPhase === 'phaseClosing' && state.midnightSkyWeight > 0.02) {
        ensureMidnightStarsRunning();
      }
    });
  }

  const CONSTELLATION_DIVISIONS = [
    { key: 'pimpinan', label: 'Pimpinan', ids: ['ketum', 'koor-akhwat', 'sekjen'], wing: 'core', isGold: true },
    { key: 'kesekretariatan', label: 'Sekretariat', ids: ['kesekretariatan'], wing: 'nw-inner', isGold: false },
    { key: 'kaderisasi', label: 'Kaderisasi', ids: ['kaderisasi'], wing: 'nw-outer', isGold: false },
    { key: 'bendahara', label: 'Bendahara', ids: ['bendahara'], wing: 'ne-inner', isGold: false },
    { key: 'syiar', label: 'Syiar', ids: ['syiar'], wing: 'ne-outer', isGold: false },
    { key: 'humed', label: 'Humed', ids: ['humed'], wing: 'sw-outer', isGold: false },
    { key: 'sosmas', label: 'Sosmas', ids: ['sosmas'], wing: 'sw-inner', isGold: false },
    { key: 'uus', label: 'UUS', ids: ['uus'], wing: 'se', isGold: false }
  ];

  function getShortNickname(fullName) {
    const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '';
    if (/^(muhammad|muhamad|m\.?|abdul|ahmad)$/i.test(parts[0]) && parts.length > 1) {
      return parts[1];
    }
    return parts[0];
  }

  function getAllCabinetStars() {
    if (!DATA || !Array.isArray(DATA.cabinetPosts)) return [];
    const items = [];
    const posts = DATA.cabinetPosts.filter((p) => p && p.type !== 'info');
    let globalIdx = 0;
    CONSTELLATION_DIVISIONS.forEach((div) => {
      const members = [];
      posts.forEach((post) => {
        if (!div.ids.includes(post.id)) return;
        (post.slides || []).forEach((sl) => {
          const slideMembers = sl.members || [];
          slideMembers.forEach((m) => {
            members.push({
              name: m.name || '',
              role: m.role || post.title,
              message: m.message || 'Terima kasih telah berjuang bersama Kabinet Muharrik 2026.',
              divKey: div.key,
              divLabel: div.key === 'pimpinan' ? 'Pimpinan Utama' : post.title,
              photo: sl.img || post.cover || '',
              portrait: `assets/members/member-${String(globalIdx + 1).padStart(2, '0')}.webp`,
              isGold: div.isGold || /ketua|koordinator|kepala/i.test(String(m.role || ''))
            });
            globalIdx++;
          });
        });
      });
      members.forEach((m, localIdx) => {
        items.push({ ...m, localIdx, divTotal: members.length, wing: div.wing });
      });
    });
    return items;
  }

  let constellationMembers = [];
  let activeMemberIdx = 0;
  let onMemberChangeCallback = () => {};

  const RISKI_PREFIX = '[Untuk Riski] ';
  let visibleCommentsCount = 5;

  function openMemberNoteByIndex(idx) {
    const dlg = document.getElementById('memberNoteDialog');
    if (!dlg || constellationMembers.length === 0) return;
    const safeIdx = ((idx % constellationMembers.length) + constellationMembers.length) % constellationMembers.length;
    activeMemberIdx = safeIdx;
    const m = constellationMembers[safeIdx];
    const starIdxEl = document.getElementById('memberNoteStarIdx');
    const divEl = document.getElementById('memberNoteDiv');
    const nameEl = document.getElementById('memberNoteName');
    const roleEl = document.getElementById('memberNoteRole');
    const bodyEl = document.getElementById('memberNoteBody');
    const photoEl = document.getElementById('memberNotePhoto');
    const riskiBox = document.getElementById('riskiCommentBox');
    const riskiStatus = document.getElementById('riskiCommentStatus');

    if (starIdxEl) starIdxEl.textContent = `PENGGERAK ${String(safeIdx + 1).padStart(2, '0')} / ${constellationMembers.length}`;
    if (divEl) divEl.textContent = m.divLabel;
    if (nameEl) nameEl.textContent = m.name;
    if (roleEl) roleEl.textContent = m.role;
    if (bodyEl) bodyEl.textContent = m.message && m.message.includes('\n') ? m.message : `“${m.message}”`;
    if (photoEl && (m.portrait || m.photo)) {
      photoEl.src = m.portrait || m.photo;
      photoEl.alt = m.name;
      photoEl.style.objectPosition = '50% 25%';
      photoEl.style.transform = '';
    }
    if (riskiBox) {
      const isRiski = /riski\s+raditiya/i.test(String(m.name || ''));
      riskiBox.hidden = !isRiski;
      if (isRiski) {
        if (riskiStatus) riskiStatus.textContent = '';
        renderRiskiComments();
        if (typeof syncRemoteComments === 'function') syncRemoteComments(false);
      }
    }
    onMemberChangeCallback(safeIdx);
    SOUND.playSparkle();
    if (!dlg.open) dlg.showModal();
  }

  function prewarmMontageAssets() {
    prewarmClosingSkies();
  }

  function seededShuffle(arr, seedInit = 2026044) {
    const copy = arr.slice();
    let s = seedInit >>> 0;
    const nextRand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(nextRand() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function initTimePassage() {
    const phaseEl = document.getElementById('phaseClosing');
    const stage = document.getElementById('passageStage');
    const canvas = document.getElementById('constellationCanvas');
    const warmGlow = document.getElementById('monochromeWarmGlow');
    const monoWorld = document.getElementById('monochromeWorld');
    const cardsLayer = document.getElementById('monochromeCardsLayer');
    const monoTitle = document.getElementById('monochromeTitle');
    const preludeEl = document.getElementById('constellationPrelude');
    const preludeText = document.getElementById('constellationPreludeText');
    const storyOverlay = document.getElementById('constellationStoryOverlay');
    const storyQuote = document.getElementById('constellationStoryQuote');
    const divBadge = document.getElementById('constellationDivBadge');
    const hintEl = document.getElementById('constellationHint');
    const toClosingBtn = document.getElementById('constellationToClosingBtn');
    const noteDlg = document.getElementById('memberNoteDialog');
    const noteClose = document.getElementById('memberNoteClose');

    prewarmClosingSkies();
    initMidnightStarsCanvas();
    if (!phaseEl || !stage || !monoWorld || !cardsLayer) return;

    const ctx = canvas ? canvas.getContext('2d') : null;
    constellationMembers = getAllCabinetStars();

    // Build 44 monochrome polaroid cards with solo close-up crop + thin nickname label
    cardsLayer.innerHTML = '';
    const cardEls = constellationMembers.map((m, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mono-card';
      btn.dataset.idx = String(idx);
      btn.setAttribute('aria-label', `Buka foto dan pesan ${m.name}`);

      const frame = document.createElement('span');
      frame.className = 'mono-card-frame';

      const img = document.createElement('img');
      img.src = m.portrait || m.photo;
      img.alt = m.name;
      img.loading = 'eager';
      img.decoding = 'async';

      const label = document.createElement('span');
      label.className = 'mono-card-name';
      label.textContent = getShortNickname(m.name);

      frame.appendChild(img);
      btn.appendChild(frame);
      btn.appendChild(label);
      cardsLayer.appendChild(btn);
      return btn;
    });

    let width = 0;
    let height = 0;
    let dpr = 1;
    let cardLayouts = [];
    let dust = [];
    let act = 0; // 0: prelude, 1: scattered monochrome, 2: slow gather, 3: explore & color
    let canTriggerAct2 = false;
    let isExiting = false;
    let visitedSet = new Set();
    let focusedIdx = -1;
    let rafId = 0;
    let runToken = 0;
    let quoteToken = 0;
    let dialogOpenTimer = null;
    let lastTs = 0;

    const updateWarmGlow = (overrideOpacity) => {
      if (!warmGlow) return;
      if (typeof overrideOpacity === 'number') {
        warmGlow.style.opacity = overrideOpacity.toFixed(2);
        return;
      }
      const warmStrength = Math.min(1, visitedSet.size * 0.22);
      warmGlow.style.opacity = warmStrength.toFixed(2);
    };

    const typeQuote = (txt, token, speedMs = 64) => new Promise((resolve) => {
      const myQuoteToken = ++quoteToken;
      if (!storyQuote) { resolve(true); return; }
      if (storyOverlay) storyOverlay.classList.remove('is-hidden');
      storyQuote.textContent = '';
      if (prefersReducedMotion) {
        storyQuote.textContent = txt;
        resolve(true);
        return;
      }
      let i = 0;
      const step = () => {
        if (token !== runToken || myQuoteToken !== quoteToken || state.currentPhase !== 'phaseClosing') { resolve(false); return; }
        if (i < txt.length) {
          storyQuote.textContent += txt[i++];
          if (i % 5 === 0) SOUND.playTypeTick();
          setTimeout(step, speedMs);
        } else {
          resolve(true);
        }
      };
      step();
    });

    const buildDust = () => {
      const count = isLiteDevice ? 10 : 14;
      dust = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.7 + (i % 3) * 0.45,
        vx: (Math.random() - 0.5) * 0.14,
        vy: -(0.12 + Math.random() * 0.2),
        alpha: 0.08 + Math.random() * 0.15,
        warm: i % 2 === 0
      }));
    };

    const getRowCounts = (total) => {
      if (total === 44) return [6, 6, 7, 6, 7, 6, 6];
      const rows = 7;
      const base = Math.floor(total / rows);
      const rem = total % rows;
      return Array.from({ length: rows }, (_, i) => base + (i < rem ? 1 : 0));
    };

    const layoutCards = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      if (canvas && ctx) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      const rowCounts = getRowCounts(constellationMembers.length);
      const maxCols = Math.max(...rowCounts);
      const rowNum = rowCounts.length;

      const safeTop = 86;
      const safeBot = 132;
      const availW = Math.max(260, Math.min(width - 28, 520));
      const availH = Math.max(260, height - safeTop - safeBot - 44);
      const gap = Math.max(6, Math.min(10, Math.round(width * 0.018)));

      const cardWByWidth = Math.floor((availW - gap * (maxCols - 1)) / maxCols);
      const cardWByHeight = Math.floor(((availH - gap * (rowNum - 1)) / rowNum) / 1.32);
      const cardW = Math.max(42, Math.min(64, Math.min(cardWByWidth, cardWByHeight)));
      const cardH = Math.round(cardW * 1.32);

      const totalGridH = rowNum * cardH + (rowNum - 1) * gap;
      const startTop = safeTop + Math.max(0, (availH - totalGridH) * 0.46);

      const rawTargets = [];
      rowCounts.forEach((count, rIdx) => {
        const rowW = count * cardW + (count - 1) * gap;
        const rowLeft = (width - rowW) * 0.5;
        const rowTop = startTop + rIdx * (cardH + gap);
        for (let cIdx = 0; cIdx < count; cIdx++) {
          const i = rawTargets.length;
          const seed = (i * 37 + 13) % 100;
          const tilt = ((seed / 100) - 0.5) * 6.4; // -3.2 to +3.2 deg natural tilt
          rawTargets.push({
            x: rowLeft + cIdx * (cardW + gap),
            y: rowTop + (((i * 19) % 7) - 3) * 0.9,
            rot: tilt
          });
        }
      });

      // Deterministic shuffled slot order so divisions mix organically across the 7 rows
      const slotOrder = seededShuffle(rawTargets.map((_, i) => i), 2026044);

      if (monoTitle) {
        monoTitle.style.top = `${Math.round(startTop + totalGridH + 14)}px`;
        monoTitle.style.transform = 'translateX(-50%) translateY(0px)';
        monoTitle.style.transition = 'opacity 1.2s ease, transform 1.1s cubic-bezier(0.22, 1, 0.36, 1)';
      }

      // Stratified 6x8 jittered scatter across the ENTIRE viewport (zero spiral/shuriken!)
      const gridCols = 6;
      const gridRows = 8;
      const cellIndices = seededShuffle(
        Array.from({ length: gridCols * gridRows }, (_, i) => i),
        881231
      );
      const minX = -10;
      const maxX = Math.max(minX + 10, width - cardW + 10);
      const minY = Math.max(10, safeTop - 24);
      const maxY = Math.max(minY + 10, height - safeBot + 24 - cardH);
      const cellW = (maxX - minX) / gridCols;
      const cellH = (maxY - minY) / gridRows;

      let randState = 447913 >>> 0;
      const rand = () => {
        randState = (randState * 1664525 + 1013904223) >>> 0;
        return randState / 4294967296;
      };

      const cx = width * 0.5;
      const cy = safeTop + availH * 0.5;

      cardLayouts = constellationMembers.map((m, idx) => {
        const el = cardEls[idx];
        el.style.width = `${cardW}px`;
        el.style.height = `${cardH}px`;

        const target = rawTargets[slotOrder[idx]] || { x: cx - cardW * 0.5, y: cy - cardH * 0.5, rot: 0 };

        const cellIdx = cellIndices[idx % cellIndices.length];
        const col = cellIdx % gridCols;
        const row = Math.floor(cellIdx / gridCols);
        const jitterX = (rand() - 0.1) * cellW * 1.15;
        const jitterY = (rand() - 0.1) * cellH * 1.15;
        const startX = Math.max(minX, Math.min(maxX, minX + col * cellW + jitterX));
        const startY = Math.max(minY, Math.min(maxY, minY + row * cellH + jitterY));

        const depth = rand();
        const startScale = 0.74 + depth * 0.42; // 0.74..1.16
        const startRot = (rand() - 0.5) * 48; // -24..+24 deg lone scattered tilt
        const startOpacity = 0.48 + depth * 0.46; // 0.48..0.94 depth layering

        return {
          idx,
          el,
          cardW,
          cardH,
          startX,
          startY,
          startRot,
          startScale,
          startOpacity,
          driftAngle: rand() * Math.PI * 2,
          driftXAmp: 5 + rand() * 8,
          driftYAmp: 4 + rand() * 8,
          driftSpeed: 0.22 + rand() * 0.26,
          driftRotAmp: 1.5 + rand() * 3.0,
          driftPhase: rand() * Math.PI * 2,
          targetX: target.x,
          targetY: target.y,
          targetRot: target.rot
        };
      });

      buildDust();
    };

    const setCardTransform = (item, x, y, rot, scale) => {
      item.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
    };

    const applyWorldTransform = (x, y, scale) => {
      monoWorld.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
    };

    const resetWorldOverview = () => {
      const prevIdx = focusedIdx;
      focusedIdx = -1;
      monoWorld.classList.remove('has-focus');
      cardEls.forEach((el) => el.classList.remove('is-focused'));
      if (prevIdx >= 0 && cardLayouts[prevIdx] && act >= 3) {
        const prevItem = cardLayouts[prevIdx];
        setCardTransform(prevItem, prevItem.targetX, prevItem.targetY, prevItem.targetRot, 1);
      }
      applyWorldTransform(0, 0, 1);
      updateWarmGlow();
      if (divBadge) {
        divBadge.textContent = `${visitedSet.size} / ${constellationMembers.length} BERWARNA`;
      }
    };

    const focusCard = (idx) => {
      const item = cardLayouts[idx];
      const member = constellationMembers[idx];
      if (!item || !member) return;

      if (focusedIdx >= 0 && focusedIdx !== idx && cardLayouts[focusedIdx]) {
        const prevItem = cardLayouts[focusedIdx];
        setCardTransform(prevItem, prevItem.targetX, prevItem.targetY, prevItem.targetRot, 1);
      }

      focusedIdx = idx;
      visitedSet.add(idx);
      monoWorld.classList.add('has-focus');
      cardEls.forEach((el, i) => {
        el.classList.toggle('is-focused', i === idx);
      });
      item.el.classList.add('is-colored');
      setCardTransform(item, item.targetX, item.targetY - 4, 0, 1.12);

      const centerX = item.targetX + item.cardW * 0.5;
      const centerY = item.targetY + item.cardH * 0.5;
      const scale = 1.62;
      applyWorldTransform(width * 0.5 - centerX * scale, height * 0.44 - centerY * scale, scale);
      updateWarmGlow();

      if (divBadge) {
        divBadge.textContent = member.divLabel.toUpperCase();
      }
      if (act >= 3 && !isExiting) {
        if (visitedSet.size === 1) {
          if (hintEl) hintEl.textContent = 'Ketuk 1 lembar lagi untuk membuka penutupan';
        } else if (visitedSet.size >= 2) {
          if (toClosingBtn) toClosingBtn.hidden = false;
          if (hintEl) hintEl.textContent = 'Ketuk foto lain, atau lanjut ke penutupan';
        }
      }
    };

    onMemberChangeCallback = (idx) => {
      if (act >= 3 && !isExiting) {
        focusCard(idx);
      }
    };

    const focusAndOpenMember = (idx) => {
      if (act !== 3 || isExiting) return;
      if (dialogOpenTimer) {
        clearTimeout(dialogOpenTimer);
        dialogOpenTimer = null;
      }
      focusCard(idx);
      SOUND.playSoftClick();
      const openDelay = (noteDlg && noteDlg.open) ? 0 : 480;
      dialogOpenTimer = setTimeout(() => {
        dialogOpenTimer = null;
        if (state.currentPhase !== 'phaseClosing' || isExiting) return;
        openMemberNoteByIndex(idx);
      }, openDelay);
    };

    cardEls.forEach((btn, idx) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (act === 1) {
          if (canTriggerAct2) startAct2(runToken);
          return;
        }
        if (act !== 3 || isExiting) return;
        focusAndOpenMember(idx);
      });
    });

    const renderLoop = (now) => {
      if (state.currentPhase !== 'phaseClosing' || !phaseEl.classList.contains('is-passage-locked')) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const t = now * 0.001;

      if (ctx && !(noteDlg && noteDlg.open)) {
        ctx.clearRect(0, 0, width, height);
        for (let i = 0; i < dust.length; i++) {
          const d = dust[i];
          d.x += d.vx * (dt * 60);
          d.y += d.vy * (dt * 60);
          if (d.y < -8) { d.y = height + 8; d.x = Math.random() * width; }
          if (d.x < -8) d.x = width + 8;
          if (d.x > width + 8) d.x = -8;
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
          ctx.fillStyle = d.warm
            ? `rgba(235, 206, 152, ${d.alpha.toFixed(3)})`
            : `rgba(232, 228, 220, ${(d.alpha * 0.85).toFixed(3)})`;
          ctx.fill();
        }
      }

      rafId = requestAnimationFrame(renderLoop);
    };

    const startLoop = () => {
      if (rafId) return;
      lastTs = performance.now();
      rafId = requestAnimationFrame(renderLoop);
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const startAct2 = async (token) => {
      if (act !== 1 || !canTriggerAct2) return;
      canTriggerAct2 = false;
      act = 2;
      if (hintEl) hintEl.textContent = 'Menyatukan 44 lembar ke satu bingkai...';
      SOUND.playSparkle();
      typeQuote('Hingga satu niat mempertemukan kita di bingkai yang sama.', token, 72);

      await delay(prefersReducedMotion ? 60 : 1100);
      if (token !== runToken) return;

      cardLayouts.forEach((item, idx) => {
        item.el.style.transitionDelay = prefersReducedMotion ? '0ms' : `${idx * 28}ms`;
        item.el.classList.add('is-gathering');
        item.el.style.opacity = '0.94';
        setCardTransform(item, item.targetX, item.targetY, item.targetRot, 1);
      });

      await delay(prefersReducedMotion ? 120 : 4350);
      if (token !== runToken) return;

      cardLayouts.forEach((item) => {
        item.el.style.transitionDelay = '';
        item.el.classList.remove('is-gathering');
        item.el.classList.add('is-ready');
      });
      if (monoTitle) monoTitle.classList.add('is-visible');

      await delay(prefersReducedMotion ? 100 : 1600);
      if (token !== runToken) return;

      act = 3;
      if (storyOverlay) storyOverlay.classList.add('is-hidden');
      if (divBadge) divBadge.textContent = `0 / ${constellationMembers.length} BERWARNA`;
      if (hintEl) hintEl.textContent = 'Ketuk foto mana saja untuk melihat warna & pesannya';
    };

    const runSequence = async () => {
      const token = ++runToken;
      quoteToken++;
      if (dialogOpenTimer) {
        clearTimeout(dialogOpenTimer);
        dialogOpenTimer = null;
      }
      isExiting = false;
      canTriggerAct2 = false;
      act = 0;
      visitedSet.clear();
      focusedIdx = -1;
      updateWarmGlow(0);
      monoWorld.classList.remove('has-focus');
      applyWorldTransform(0, 0, 1);
      if (monoTitle) {
        monoTitle.classList.remove('is-visible');
        monoTitle.style.opacity = '';
        monoTitle.style.transform = 'translateX(-50%) translateY(0px)';
      }
      cardEls.forEach((el) => {
        el.style.transitionDelay = '';
        el.classList.remove('is-colored', 'is-focused', 'is-ready', 'is-gathering', 'is-exiting-card');
        el.style.opacity = '0';
      });

      layoutCards();
      cardLayouts.forEach((item) => {
        setCardTransform(item, item.startX, item.startY, item.startRot, item.startScale);
      });
      startLoop();

      if (toClosingBtn) {
        toClosingBtn.hidden = true;
        toClosingBtn.style.opacity = '';
      }
      if (hintEl) {
        hintEl.style.opacity = '';
        hintEl.textContent = '';
      }
      if (storyOverlay) storyOverlay.classList.add('is-hidden');
      if (preludeEl) preludeEl.classList.remove('is-hidden');
      if (divBadge) divBadge.textContent = '44 LEMBAR MONOKROM';

      await delay(prefersReducedMotion ? 100 : 700);
      if (token !== runToken) return;

      const preludeLines = [
        'Satu tahun berlalu lebih cepat dari yang kita kira.',
        'Dan inilah wajah-wajah yang memberi warna di setiap langkahnya.'
      ];
      if (preludeText) {
        for (let i = 0; i < preludeLines.length; i++) {
          if (token !== runToken) return;
          preludeText.textContent = preludeLines[i];
          preludeText.classList.add('is-visible');
          await delay(prefersReducedMotion ? 300 : 3400);
          if (token !== runToken) return;
          preludeText.classList.remove('is-visible');
          await delay(prefersReducedMotion ? 100 : 1000);
          if (i < preludeLines.length - 1) {
            await delay(prefersReducedMotion ? 80 : 800);
          }
        }
      }
      if (preludeEl) preludeEl.classList.add('is-hidden');
      await delay(prefersReducedMotion ? 100 : 650);
      if (token !== runToken) return;

      act = 1;
      cardLayouts.forEach((item, idx) => {
        setTimeout(() => {
          if (token !== runToken) return;
          item.el.style.opacity = item.startOpacity.toFixed(2);
        }, prefersReducedMotion ? 0 : idx * 65);
      });

      await typeQuote('Awalnya, kita hanyalah 45 lembar cerita yang berjalan sendiri-sendiri.', token, 68);
      if (token !== runToken) return;
      await delay(prefersReducedMotion ? 100 : 1300);
      if (token !== runToken) return;
      if (act === 1 && hintEl) {
        canTriggerAct2 = true;
        hintEl.textContent = 'Ketuk layar untuk menyatukan cerita';
      }
    };

    const goToClosingScroll = () => {
      if (isExiting) return;
      isExiting = true;
      runToken += 1;
      quoteToken++;
      if (dialogOpenTimer) {
        clearTimeout(dialogOpenTimer);
        dialogOpenTimer = null;
      }
      state.passageCompleted = true;
      SOUND.playSoftClick();

      // 1. Gently hide hints & button
      if (storyOverlay) storyOverlay.classList.add('is-hidden');
      if (hintEl) hintEl.style.opacity = '0';
      if (toClosingBtn) toClosingBtn.style.opacity = '0';

      // 2. Swell warm glow
      updateWarmGlow(1);

      const cx = width * 0.5;
      const cy = height * 0.48;
      const maxDist = Math.hypot(cx, cy) || 400;

      // 3. Staggered color-bloom ripple from screen center (0..850ms)
      if (!prefersReducedMotion) {
        cardLayouts.forEach((item) => {
          const dist = Math.hypot(item.targetX + item.cardW * 0.5 - cx, item.targetY + item.cardH * 0.5 - cy);
          const delayMs = Math.round((dist / maxDist) * 850);
          setTimeout(() => {
            item.el.classList.add('is-colored');
          }, delayMs);
        });
      }

      // 4. Slow upward & outward parting float + title lift
      const partDelay = prefersReducedMotion ? 0 : 900;
      setTimeout(() => {
        if (monoTitle) {
          monoTitle.style.opacity = '0';
          monoTitle.style.transform = 'translateX(-50%) translateY(-32px)';
        }
        cardLayouts.forEach((item, idx) => {
          const dxFromCenter = (item.targetX + item.cardW * 0.5) - cx;
          const outX = item.targetX + dxFromCenter * 0.48;
          const outY = item.targetY - 110 - (idx % 5) * 26;
          const rotDrift = item.targetRot + (dxFromCenter >= 0 ? 11 : -11);
          item.el.classList.add('is-exiting-card');
          setCardTransform(item, outX, outY, rotDrift, 1.06);
          item.el.style.opacity = '0';
        });
        stage.classList.add('is-exiting');
      }, partDelay);

      // 5. Reveal Closing Scroll with staggered breathing Hero entrance
      const totalExitMs = prefersReducedMotion ? 0 : (partDelay + 1650);
      setTimeout(() => {
        stopLoop();
        stage.hidden = true;
        stage.classList.remove('is-exiting');
        phaseEl.classList.remove('is-passage-locked');
        applySkyForProgress(1);
        window.scrollTo({ top: 0, behavior: 'instant' });
        ensureClosingScrollBuilt();
        animateClosingHeroEntrance();
      }, totalExitMs);
    };

    stage.addEventListener('click', (e) => {
      if (act === 1 && canTriggerAct2 && !e.target.closest('button')) {
        startAct2(runToken);
      }
    });

    setupDialogDismiss(noteDlg, noteClose);
    if (noteDlg) {
      noteDlg.addEventListener('close', () => {
        if (!isExiting) resetWorldOverview();
      });
    }

    if (toClosingBtn) toClosingBtn.addEventListener('click', (e) => { e.stopPropagation(); goToClosingScroll(); });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      if (!phaseEl.classList.contains('is-passage-locked') || isExiting) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        layoutCards();
        cardLayouts.forEach((item) => {
          if (act >= 2) {
            setCardTransform(item, item.targetX, item.targetY, item.targetRot, 1);
          } else {
            setCardTransform(item, item.startX, item.startY, item.startRot, item.startScale);
          }
        });
        if (focusedIdx >= 0 && noteDlg && noteDlg.open) {
          focusCard(focusedIdx);
        }
      }, 160);
    });

    resetPassageToStart = () => {
      stage.hidden = false;
      stage.classList.remove('is-exiting');
      phaseEl.classList.add('is-passage-locked');
      const heroEl = document.querySelector('#closingScrollContainer .closing-hero');
      if (heroEl) {
        heroEl.classList.add('is-staged');
        heroEl.querySelectorAll('.closing-brand-title, .closing-headline, .closing-sub, .scroll-cue-clean').forEach((el) => {
          el.classList.remove('is-revealed');
        });
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
      runSequence();
    };

    resetPassageToStart();
  }

  /* ---------------------------------------------------------
     PHASE 5: FULL-BLEED SPOTIFY/YOUTUBE RECAP WRAPPED (11 SLIDES)
     --------------------------------------------------------- */
  const STICKER_SVGS = {
    watch: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><circle cx="32" cy="35" r="20" fill="rgba(16,37,74,0.85)" stroke="#f49f2a" stroke-width="2.5"/><rect x="27" y="9" width="10" height="5" rx="2" fill="#ffd27c"/><line class="svg-hand-hr" x1="32" y1="35" x2="32" y2="23" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/><line class="svg-hand-min" x1="32" y1="35" x2="42" y2="39" stroke="#f49f2a" stroke-width="2.2" stroke-linecap="round"/><circle cx="32" cy="35" r="2.2" fill="#ffd27c"/></svg>',
    bolt: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><circle cx="32" cy="32" r="23" fill="rgba(22,51,99,0.82)" stroke="#f49f2a" stroke-width="2"/><polygon class="svg-bolt-core" points="35,12 20,34 31,34 27,52 44,29 33,29" fill="#ffd27c" stroke="#f49f2a" stroke-width="1.5"/></svg>',
    pen: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><g class="svg-pen-body"><path d="M14 50 L20 34 L44 10 L54 20 L30 44 Z" fill="rgba(244,159,42,0.22)" stroke="#ffd27c" stroke-width="2.5" stroke-linejoin="round"/><line x1="38" y1="16" x2="48" y2="26" stroke="#6aa9e9" stroke-width="2.5"/><circle cx="15" cy="49" r="2.5" fill="#ffd27c"/></g></svg>',
    letter: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><rect x="10" y="16" width="44" height="32" rx="4" fill="rgba(16,37,74,0.86)" stroke="#6aa9e9" stroke-width="2.2"/><polyline points="12,18 32,35 52,18" fill="none" stroke="#ffd27c" stroke-width="2.2"/><circle class="svg-letter-seal" cx="32" cy="35" r="4.5" fill="#f49f2a"/></svg>',
    megaphone: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><polygon points="12,26 24,26 44,14 44,50 24,38 12,38" fill="rgba(244,159,42,0.28)" stroke="#ffd27c" stroke-width="2.2" stroke-linejoin="round"/><rect x="18" y="38" width="6" height="12" rx="2" fill="#6aa9e9"/><path class="svg-wave-1" d="M50 24 Q55 32 50 40" stroke="#ffd27c" stroke-width="2.5" fill="none" stroke-linecap="round"/><path class="svg-wave-2" d="M55 19 Q62 32 55 45" stroke="#6aa9e9" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
    huddle: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><polygon class="svg-huddle-tri" points="32,14 49,44 15,44" fill="rgba(106,169,233,0.14)" stroke="#6aa9e9" stroke-width="2" stroke-linejoin="round"/><circle class="svg-huddle-n1" cx="32" cy="14" r="5" fill="#f49f2a" stroke="#fff4d8" stroke-width="1.6"/><circle class="svg-huddle-n2" cx="49" cy="44" r="5" fill="#6aa9e9" stroke="#fff4d8" stroke-width="1.6"/><circle class="svg-huddle-n3" cx="15" cy="44" r="5" fill="#ffd27c" stroke="#fff4d8" stroke-width="1.6"/><circle cx="32" cy="34" r="3.5" fill="#ffd27c"/></svg>',
    lantern: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><line x1="32" y1="8" x2="32" y2="16" stroke="#ffd27c" stroke-width="2.2" stroke-linecap="round"/><rect x="20" y="16" width="24" height="30" rx="8" fill="rgba(244,159,42,0.22)" stroke="#ffd27c" stroke-width="2.2"/><circle class="svg-lantern-glow" cx="32" cy="31" r="7" fill="#ffd27c"/><rect x="23" y="46" width="18" height="5" rx="2" fill="#6aa9e9"/></svg>',
    bubble: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><path d="M12 16 H52 V42 H28 L16 52 V42 H12 Z" fill="rgba(16,37,74,0.85)" stroke="#ffd27c" stroke-width="2.2" stroke-linejoin="round"/><circle class="svg-dot-1" cx="24" cy="29" r="2.8" fill="#f49f2a"/><circle class="svg-dot-2" cx="32" cy="29" r="2.8" fill="#ffd27c"/><circle class="svg-dot-3" cx="40" cy="29" r="2.8" fill="#6aa9e9"/></svg>',
    camera: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><rect x="8" y="20" width="48" height="30" rx="6" fill="rgba(16,37,74,0.9)" stroke="#ffd27c" stroke-width="2.4"/><path d="M22 20 L26 13 H38 L42 20" fill="rgba(244,159,42,0.3)" stroke="#ffd27c" stroke-width="2"/><circle cx="32" cy="35" r="9" fill="#09152b" stroke="#6aa9e9" stroke-width="2.5"/><circle cx="32" cy="35" r="4" fill="#ffd27c"/><circle cx="47" cy="26" r="2.2" fill="#f49f2a"/></svg><span class="wrapped-shutter-flash"></span>',
    bulb: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><path class="svg-bulb-glass" d="M24 40 C17 34 17 20 32 14 C47 20 47 34 40 40 L38 46 H26 Z" fill="rgba(244,159,42,0.28)" stroke="#ffd27c" stroke-width="2.2"/><rect x="26" y="47" width="12" height="5" rx="2" fill="#6aa9e9"/><g class="svg-bulb-rays"><line x1="32" y1="6" x2="32" y2="10" stroke="#ffd27c" stroke-width="2.2" stroke-linecap="round"/><line x1="14" y1="14" x2="18" y2="18" stroke="#ffd27c" stroke-width="2" stroke-linecap="round"/><line x1="50" y1="14" x2="46" y2="18" stroke="#ffd27c" stroke-width="2" stroke-linecap="round"/></g></svg>',
    shield: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><polygon points="32,8 52,16 48,38 32,54 16,38 12,16" fill="rgba(244,159,42,0.24)" stroke="#ffd27c" stroke-width="2.4"/><polyline class="svg-check" points="23,31 30,38 42,24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    cassette: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><rect x="8" y="18" width="48" height="30" rx="4" fill="rgba(16,37,74,0.9)" stroke="#ffd27c" stroke-width="2.2"/><rect x="14" y="23" width="36" height="14" rx="2" fill="rgba(255,255,255,0.08)" stroke="#6aa9e9" stroke-width="1.5"/><g class="svg-reel-l"><circle cx="24" cy="30" r="4" fill="none" stroke="#ffd27c" stroke-width="2"/><line x1="24" y1="26" x2="24" y2="34" stroke="#ffd27c" stroke-width="1.4"/></g><g class="svg-reel-r"><circle cx="40" cy="30" r="4" fill="none" stroke="#ffd27c" stroke-width="2"/><line x1="40" y1="26" x2="40" y2="34" stroke="#ffd27c" stroke-width="1.4"/></g><polygon points="18,48 22,42 42,42 46,48" fill="rgba(244,159,42,0.35)"/></svg>',
    compass: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><circle cx="32" cy="32" r="22" fill="rgba(16,37,74,0.84)" stroke="#6aa9e9" stroke-width="2.2"/><polygon class="svg-needle" points="32,14 38,32 32,50 26,32" fill="rgba(244,159,42,0.55)" stroke="#ffd27c" stroke-width="1.8"/></svg>',
    book: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><g class="svg-book-body"><path d="M10 18 Q22 14 32 20 Q42 14 54 18 V48 Q42 43 32 49 Q22 43 10 48 Z" fill="rgba(16,37,74,0.88)" stroke="#ffd27c" stroke-width="2.2"/><line x1="32" y1="20" x2="32" y2="49" stroke="#6aa9e9" stroke-width="2"/></g></svg>',
    heart: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><path class="svg-heart-path" d="M32 52 C14 39 10 25 18 17 C24 11 30 16 32 21 C34 16 40 11 46 17 C54 25 50 39 32 52 Z" fill="rgba(244,159,42,0.28)" stroke="#ffd27c" stroke-width="2.2"/></svg>',
    trophy: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><path d="M18 14 H46 V28 C46 37 40 42 32 42 C24 42 18 37 18 28 Z" fill="rgba(244,159,42,0.32)" stroke="#ffd27c" stroke-width="2.4"/><rect x="29" y="42" width="6" height="8" fill="#ffd27c"/><rect x="22" y="50" width="20" height="4" rx="2" fill="#f49f2a"/><polygon class="svg-trophy-star" points="32,20 34,26 40,26 35,29 37,35 32,31 27,35 29,29 24,26 30,26" fill="#fff4d8"/></svg>',
    hourglass: '<svg viewBox="0 0 64 64" class="wrapped-corner-svg"><path class="svg-glass-body" d="M18 12 H46 M18 52 H46 M21 12 L32 32 L43 12 M21 52 L32 32 L43 52" fill="rgba(244,159,42,0.18)" stroke="#6aa9e9" stroke-width="2.2" stroke-linejoin="round"/></svg>'
  };

  const WRAPPED_CORNER_PLAN = [
    [
      { pos: 'pos-tr', kind: 'svg', key: 'watch' },
      { pos: 'pos-bl', kind: 'svg', key: 'compass' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungaorangejelas.webp', op: 0.38 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.webp', op: 0.4 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'watch' },
      { pos: 'pos-bl', kind: 'svg', key: 'bolt' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungabirujelas.webp', op: 0.36 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.webp', op: 0.38 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'pen' },
      { pos: 'pos-bl', kind: 'svg', key: 'letter' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungaorangejelas.webp', op: 0.38 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.webp', op: 0.36 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'megaphone' },
      { pos: 'pos-bl', kind: 'svg', key: 'bubble' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungabirujelas.webp', op: 0.36 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.webp', op: 0.42 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'huddle' },
      { pos: 'pos-bl', kind: 'svg', key: 'lantern' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungaorangejelas.webp', op: 0.38 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bungabirujelas.webp', op: 0.34 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'camera' },
      { pos: 'pos-bl', kind: 'svg', key: 'bulb' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungabirujelas.webp', op: 0.36 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.webp', op: 0.4 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'shield' },
      { pos: 'pos-bl', kind: 'svg', key: 'pen' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/logokabinetblur.webp', op: 0.36 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bungaorangejelas.webp', op: 0.36 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'bulb' },
      { pos: 'pos-bl', kind: 'svg', key: 'megaphone' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungaorangejelas.webp', op: 0.38 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.webp', op: 0.38 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'cassette' },
      { pos: 'pos-bl', kind: 'svg', key: 'compass' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungabirujelas.webp', op: 0.36 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.webp', op: 0.38 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'book' },
      { pos: 'pos-bl', kind: 'svg', key: 'heart' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungaorangejelas.webp', op: 0.38 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bungabirujelas.webp', op: 0.36 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'trophy' },
      { pos: 'pos-bl', kind: 'svg', key: 'hourglass' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/logokabinetblur.webp', op: 0.38 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.webp', op: 0.44 }
    ]
  ];

  function animateWrappedSvgMotion(box, key, delaySec) {
    if (!hasGSAP || prefersReducedMotion) return;

    if (key === 'watch') {
      const minHand = box.querySelector('.svg-hand-min');
      const hrHand = box.querySelector('.svg-hand-hr');
      if (minHand) {
        gsap.to(minHand, { rotation: 360, svgOrigin: '32 35', duration: 3.2, delay: delaySec, repeat: -1, ease: 'none' });
      }
      if (hrHand) {
        gsap.to(hrHand, { rotation: 60, svgOrigin: '32 35', duration: 1.8, delay: delaySec, repeat: -1, yoyo: true, ease: 'sine.inOut' });
      }
    } else if (key === 'bolt') {
      const core = box.querySelector('.svg-bolt-core');
      if (core) {
        gsap.fromTo(
          core,
          { scale: 0.82, opacity: 0.5, svgOrigin: '32 32' },
          { scale: 1.24, opacity: 1, duration: 0.22, delay: delaySec + 0.15, repeat: 3, yoyo: true, ease: 'power2.out' }
        );
      }
    } else if (key === 'pen') {
      const penBody = box.querySelector('.svg-pen-body');
      if (penBody) {
        gsap.to(penBody, {
          keyframes: [
            { x: -4, y: 3, rotation: -6, duration: 0.18 },
            { x: 3, y: -2, rotation: 5, duration: 0.18 },
            { x: -3, y: 2, rotation: -4, duration: 0.18 },
            { x: 0, y: 0, rotation: 0, duration: 0.24 }
          ],
          svgOrigin: '32 32',
          delay: delaySec + 0.2,
          repeat: -1,
          repeatDelay: 2.2
        });
      }
    } else if (key === 'letter') {
      const seal = box.querySelector('.svg-letter-seal');
      if (seal) {
        gsap.to(seal, { scale: 1.35, svgOrigin: '32 35', duration: 0.45, delay: delaySec + 0.2, repeat: -1, yoyo: true, ease: 'sine.inOut' });
      }
    } else if (key === 'megaphone') {
      const w1 = box.querySelector('.svg-wave-1');
      const w2 = box.querySelector('.svg-wave-2');
      if (w1) gsap.fromTo(w1, { opacity: 0.25, x: -2 }, { opacity: 1, x: 2, duration: 0.55, delay: delaySec, repeat: -1, yoyo: true, ease: 'sine.inOut' });
      if (w2) gsap.fromTo(w2, { opacity: 0.2, x: -3 }, { opacity: 1, x: 3, duration: 0.55, delay: delaySec + 0.22, repeat: -1, yoyo: true, ease: 'sine.inOut' });
    } else if (key === 'huddle') {
      const tri = box.querySelector('.svg-huddle-tri');
      if (tri) gsap.to(tri, { rotation: 360, svgOrigin: '32 34', duration: 9, delay: delaySec, repeat: -1, ease: 'none' });
    } else if (key === 'lantern') {
      const glow = box.querySelector('.svg-lantern-glow');
      if (glow) gsap.fromTo(glow, { scale: 0.78, opacity: 0.65, svgOrigin: '32 31' }, { scale: 1.25, opacity: 1, duration: 0.9, delay: delaySec, repeat: -1, yoyo: true, ease: 'sine.inOut' });
    } else if (key === 'bubble') {
      const dots = box.querySelectorAll('.svg-dot-1, .svg-dot-2, .svg-dot-3');
      if (dots.length) {
        gsap.to(dots, { y: -4, duration: 0.35, stagger: 0.14, delay: delaySec, repeat: -1, yoyo: true, ease: 'sine.inOut' });
      }
    } else if (key === 'bulb') {
      const rays = box.querySelector('.svg-bulb-rays');
      if (rays) {
        gsap.fromTo(rays, { opacity: 0.3, scale: 0.85, svgOrigin: '32 14' }, { opacity: 1, scale: 1.2, duration: 0.65, delay: delaySec, repeat: -1, yoyo: true, ease: 'sine.inOut' });
      }
    } else if (key === 'shield') {
      const chk = box.querySelector('.svg-check');
      if (chk) {
        gsap.fromTo(chk, { scale: 0.65, svgOrigin: '32 31' }, { scale: 1.18, duration: 0.4, delay: delaySec + 0.2, yoyo: true, repeat: 1, ease: 'back.out(2)' });
      }
    } else if (key === 'cassette') {
      const rL = box.querySelector('.svg-reel-l');
      const rR = box.querySelector('.svg-reel-r');
      if (rL) gsap.to(rL, { rotation: 360, svgOrigin: '24 30', duration: 2.2, delay: delaySec, repeat: -1, ease: 'none' });
      if (rR) gsap.to(rR, { rotation: 360, svgOrigin: '40 30', duration: 2.2, delay: delaySec, repeat: -1, ease: 'none' });
    } else if (key === 'compass') {
      const needle = box.querySelector('.svg-needle');
      if (needle) {
        gsap.fromTo(needle, { rotation: -38, svgOrigin: '32 32' }, { rotation: 24, svgOrigin: '32 32', duration: 1.35, delay: delaySec, repeat: -1, yoyo: true, ease: 'sine.inOut' });
      }
    } else if (key === 'book') {
      const body = box.querySelector('.svg-book-body');
      if (body) {
        gsap.fromTo(body, { scaleX: 0.9, svgOrigin: '32 33' }, { scaleX: 1.06, svgOrigin: '32 33', duration: 1.2, delay: delaySec, repeat: -1, yoyo: true, ease: 'sine.inOut' });
      }
    } else if (key === 'heart') {
      const heart = box.querySelector('.svg-heart-path');
      if (heart) {
        gsap.to(heart, { scale: 1.18, svgOrigin: '32 33', duration: 0.45, delay: delaySec, repeat: -1, yoyo: true, ease: 'sine.inOut' });
      }
    } else if (key === 'trophy') {
      const star = box.querySelector('.svg-trophy-star');
      if (star) {
        gsap.to(star, { rotation: 360, scale: 1.2, svgOrigin: '32 28', duration: 3.6, delay: delaySec, repeat: -1, ease: 'none' });
      }
    } else if (key === 'hourglass') {
      const glass = box.querySelector('.svg-glass-body');
      if (glass) {
        gsap.to(glass, { rotation: 180, svgOrigin: '32 32', duration: 1.1, delay: delaySec + 0.5, repeat: -1, repeatDelay: 2.0, ease: 'power2.inOut' });
      }
    }
  }

  function populateWrappedDeco(idx) {
    const wrap = document.getElementById('wrappedSlideDeco');
    if (!wrap) return;
    if (hasGSAP) {
      gsap.killTweensOf(wrap.querySelectorAll('*'));
    }
    wrap.innerHTML = '';

    const items = WRAPPED_CORNER_PLAN[idx % WRAPPED_CORNER_PLAN.length];
    items.forEach((item, ii) => {
      const box = document.createElement('div');
      box.className = `wrapped-corner-el ${item.pos}`;
      if (item.kind === 'svg') {
        box.innerHTML = STICKER_SVGS[item.key] || '';
      } else {
        box.innerHTML = `<img src="${item.src}" alt="" style="opacity:${item.op}">`;
      }
      wrap.appendChild(box);

      if (!hasGSAP || prefersReducedMotion) return;

      const baseDelay = ii * 0.22;
      if (item.kind === 'svg') {
        animateWrappedSvgMotion(box, item.key, baseDelay);
      }

      // Smooth flowing edge arcs (no center overlap, organic multi-axis breathing)
      const entryVectors = {
        'pos-tr': { x: 75, y: -35, rot: 18 },
        'pos-bl': { x: -75, y: 35, rot: -18 },
        'pos-tl': { x: -65, y: -30, rot: -14 },
        'pos-br': { x: 65, y: 30, rot: 14 }
      };
      const vec = entryVectors[item.pos] || { x: 40, y: 20, rot: 12 };
      const targetOp = item.kind === 'img' ? 1 : 0.88;
      const startFloating = () => {
        gsap.to(box, {
          y: ii % 2 === 0 ? -10 : 10,
          duration: 3.1 + ii * 0.42,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut'
        });
        gsap.to(box, {
          x: ii % 2 === 0 ? 6 : -6,
          duration: 3.8 + ii * 0.48,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut'
        });
        gsap.to(box, {
          rotation: ii % 2 === 0 ? 6 : -6,
          duration: 4.3 + ii * 0.38,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut'
        });

        if (item.key === 'camera') {
          const flash = box.querySelector('.wrapped-shutter-flash');
          if (flash) {
            gsap.fromTo(
              flash,
              { opacity: 0.95, scale: 0.55 },
              { opacity: 0, scale: 2.3, duration: 0.42, repeat: -1, repeatDelay: 3.4, ease: 'power2.out' }
            );
          }
        }
      };

      gsap.fromTo(
        box,
        { x: vec.x, y: vec.y, scale: 0.55, rotation: vec.rot, opacity: 0 },
        {
          x: 0,
          y: 0,
          scale: 1,
          rotation: ii % 2 === 0 ? -3 : 3,
          opacity: targetOp,
          duration: 0.95,
          delay: baseDelay,
          ease: 'power3.out',
          onComplete: startFloating
        }
      );
    });
  }

  function spawnClimaxCelebration() {
    const layer = document.getElementById('wrappedConfettiLayer');
    if (!layer || prefersReducedMotion) return;
    layer.innerHTML = '';

    for (let r = 0; r < 2; r++) {
      const ring = document.createElement('div');
      ring.className = 'wrapped-climax-ring';
      layer.appendChild(ring);
      if (hasGSAP) {
        gsap.fromTo(
          ring,
          { scale: 0.35, opacity: 0.92 },
          { scale: 5.8, opacity: 0, duration: 1.4, delay: r * 0.24, ease: 'power2.out', onComplete: () => ring.remove() }
        );
      }
    }

    const palette = ['#ffd479', '#f49f2a', '#6aa9e9', '#fff4d8'];
    for (let p = 0; p < 28; p++) {
      const petal = document.createElement('div');
      petal.className = 'wrapped-petal';
      const w = 7 + Math.random() * 8;
      petal.style.width = `${w}px`;
      petal.style.height = `${w * 1.45}px`;
      petal.style.left = `${6 + Math.random() * 88}%`;
      petal.style.top = '-24px';
      petal.style.background = palette[p % palette.length];
      layer.appendChild(petal);
      if (hasGSAP) {
        gsap.fromTo(
          petal,
          { y: -20, x: 0, rotation: Math.random() * 180, opacity: 0.92 },
          {
            y: window.innerHeight + 60,
            x: (Math.random() - 0.5) * 160,
            rotation: 360 + Math.random() * 240,
            opacity: 0,
            duration: 2.2 + Math.random() * 1.5,
            delay: Math.random() * 0.45,
            ease: 'power1.in',
            onComplete: () => petal.remove()
          }
        );
      }
    }
  }
  function stopWrappedTimer() {
    if (state.wrappedTimerRAF) {
      cancelAnimationFrame(state.wrappedTimerRAF);
      state.wrappedTimerRAF = null;
    }
  }

  function startWrappedTimer(durationMs) {
    stopWrappedTimer();
    const total = DATA.wrapped.slides.length;
    state.wrappedElapsed = 0;
    state.wrappedLastTick = performance.now();

    const loop = (now) => {
      if (state.currentPhase !== 'phaseWrapped') {
        stopWrappedTimer();
        return;
      }

      const dt = now - state.wrappedLastTick;
      state.wrappedLastTick = now;

      if (!isWrappedPaused()) {
        state.wrappedElapsed += dt;
        const pct = Math.min(100, (state.wrappedElapsed / durationMs) * 100);
        const activeFill = document.getElementById(`wrappedFill${state.wrappedIdx}`);
        if (activeFill) activeFill.style.width = `${pct}%`;

        if (state.wrappedElapsed >= durationMs) {
          if (state.wrappedIdx < total - 1) {
            state.wrappedIdx++;
            renderWrappedSlide();
            return;
          } else {
            stopWrappedTimer();
            return;
          }
        }
      }

      state.wrappedTimerRAF = requestAnimationFrame(loop);
    };

    state.wrappedTimerRAF = requestAnimationFrame(loop);
  }

  function buildWrappedFrameHTML(s) {
    let mediaHTML = '';
    if (s.frameType === 'portrait' && s.frameImg) {
      mediaHTML = `
        <div class="wrapped-dynamic-frame is-portrait">
          <img src="${s.frameImg}" alt="${s.name}">
          <span class="wrapped-frame-sheen"></span>
        </div>`;
    } else if (s.frameType === 'dept' && s.frameImg) {
      mediaHTML = `
        <div class="wrapped-dynamic-frame is-dept ${s.featured ? 'is-featured' : ''}">
          <img src="${s.frameImg}" alt="${s.name}">
          <span class="wrapped-frame-sheen"></span>
        </div>`;
    } else if (s.frameType === 'collage' && Array.isArray(s.frameImgs) && s.frameImgs.length) {
      const imgs = s.frameImgs;
      if (s.collageStyle === 'bento') {
        mediaHTML = `
          <div class="wrapped-proker-stage wrapped-proker-bento">
            <div class="bento-tile b-hero"><img src="${imgs[0]}" alt="${s.name}"></div>
            <div class="bento-tile"><img src="${imgs[1] || imgs[0]}" alt="${s.name}"></div>
            <div class="bento-sub-split">
              <div class="bento-tile"><img src="${imgs[2] || imgs[0]}" alt="${s.name}"></div>
              <div class="bento-tile"><img src="${imgs[3] || imgs[1] || imgs[0]}" alt="${s.name}"></div>
            </div>
          </div>`;
      } else if (s.collageStyle === 'scatter') {
        mediaHTML = `
          <div class="wrapped-proker-stage wrapped-proker-scatter">
            ${imgs
              .slice(0, 4)
              .map(
                (src, idx) => `
              <div class="scatter-card s${idx + 1}">
                <img src="${src}" alt="${s.name}">
              </div>`
              )
              .join('')}
          </div>`;
      } else if (s.collageStyle === 'filmstrip') {
        mediaHTML = `
          <div class="wrapped-proker-stage wrapped-proker-filmstrip">
            <div class="filmstrip-hero"><img src="${imgs[0]}" alt="${s.name}"></div>
            <div class="filmstrip-reel-bar">
              ${imgs
                .slice(1, 4)
                .map(
                  (src) => `
                <div class="filmstrip-thumb"><img src="${src}" alt="${s.name}"></div>`
                )
                .join('')}
            </div>
          </div>`;
      } else {
        mediaHTML = `
          <div class="wrapped-proker-stage wrapped-proker-climax">
            ${imgs
              .slice(0, 4)
              .map(
                (src) => `
              <div class="climax-quad-card">
                <img src="${src}" alt="${s.name}">
              </div>`
              )
              .join('')}
          </div>`;
      }
    }
    if (!mediaHTML) return '';

    const icons = Array.isArray(s.frameIcons) ? s.frameIcons : [];
    const tlBadge = icons[0] ? `<span class="wrapped-editorial-stamp pos-tl">${icons[0]}</span>` : '';
    const brBadge = icons[1] ? `<span class="wrapped-editorial-stamp pos-br">${icons[1]}</span>` : '';
    const pill = s.frameBadge ? `<span class="wrapped-frame-pill">${s.frameBadge}</span>` : '';
    const extraClass = s.mysteryType ? `is-${s.mysteryType}` : '';

    return `
      <div class="wrapped-frame-showcase ${extraClass}">
        ${tlBadge}
        ${mediaHTML}
        ${brBadge}
        ${pill}
      </div>`;
  }

  function buildSlideContentHTML(s) {
    if (s.type === 'stats') {
      return `
        <span class="wrapped-hero-kicker">${s.badge}</span>
        <h2 class="wrapped-giant-title">${s.title}</h2>
        <p class="wrapped-subtitle">${s.subtitle}</p>
        <div class="stats-grid-full">
          ${s.stats
            .map(
              (st, si) => `
            <div class="stat-box-full">
              <span class="stat-num-full" id="statNum${si}">0${st.suffix}</span>
              <span class="stat-lbl-full">${st.label}</span>
            </div>`
            )
            .join('')}
        </div>
      `;
    }
    const frameHTML = buildWrappedFrameHTML(s);
    if (s.type === 'winner') {
      return `
        <span class="wrapped-hero-kicker">${s.badge}</span>
        ${frameHTML}
        <h2 class="wrapped-giant-title is-gold">${s.name}</h2>
        <p class="wrapped-role-line">${s.title}</p>
        <p class="wrapped-dept-line">${s.role}</p>
        <p class="wrapped-desc-line">${s.note}</p>
      `;
    }
    return `
      <span class="wrapped-hero-kicker">${s.tag}</span>
      ${frameHTML}
      <h2 class="wrapped-giant-title ${s.featured ? 'is-gold' : ''}">${s.name}</h2>
      <p class="wrapped-desc-line">${s.desc}</p>
    `;
  }

  function renderSuspenseBeat(stage, s, formatWords) {
    const style = s.suspenseStyle || 'notif';
    const wordsHTML = formatWords(s.buildUp);

    if (style === 'twin-clone') {
      stage.innerHTML = `
        <div class="wrapped-mystery-box">
          <div class="mystery-twin-stage">
            <div class="mystery-twin-pair">
              <div class="mystery-twin-disc t-left">?</div>
              <div class="mystery-twin-disc t-right">?</div>
            </div>
            <span class="mystery-twin-tag">2x TERDETEKSI</span>
          </div>
          <p class="wrapped-buildup">${wordsHTML}</p>
        </div>`;
      if (hasGSAP) {
        gsap.fromTo(stage.querySelector('.t-left'), { x: 0, scale: 0.5, opacity: 0 }, { x: -34, scale: 1, opacity: 1, duration: 0.85, ease: 'back.out(1.6)' });
        gsap.fromTo(stage.querySelector('.t-right'), { x: 0, scale: 0.5, opacity: 0 }, { x: 34, scale: 1, opacity: 1, duration: 0.85, ease: 'back.out(1.6)' });
        gsap.fromTo(stage.querySelector('.mystery-twin-tag'), { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.45, delay: 0.4 });
        gsap.fromTo(stage.querySelectorAll('.buildup-word'), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.1, delay: 0.42, ease: 'power2.out' });
      }
    } else if (style === 'notif') {
      stage.innerHTML = `
        <div class="wrapped-mystery-box">
          <div class="mystery-notif-card">
            <div class="mystery-notif-head">
              <span class="mystery-notif-badge">!</span>
              <span class="mystery-notif-meta">Notifikasi Kabinet | Baru saja</span>
            </div>
            <p class="wrapped-buildup">${wordsHTML}</p>
          </div>
        </div>`;
      if (hasGSAP) {
        gsap.fromTo(stage.querySelector('.mystery-notif-card'), { opacity: 0, y: -36, scale: 0.92 }, { opacity: 1, y: 0, scale: 1, duration: 0.65, ease: 'back.out(1.5)' });
        gsap.fromTo(stage.querySelectorAll('.buildup-word'), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.48, stagger: 0.1, delay: 0.35, ease: 'power2.out' });
      }
    } else if (style === 'full-calendar') {
      const weekdays = ['S', 'S', 'R', 'K', 'J', 'S', 'M'].map((d) => `<b>${d}</b>`).join('');
      const cells = Array.from({ length: 21 }, (_, idx) => `<span class="cal-c${idx}">${idx + 1}</span>`).join('');
      stage.innerHTML = `
        <div class="wrapped-mystery-box">
          <div class="mystery-cal-card">
            <div class="mystery-cal-head"><span>KALENDER KABINET 2026</span><span class="cal-full-pill">FULL</span></div>
            <div class="mystery-cal-weekdays">${weekdays}</div>
            <div class="mystery-cal-dots">${cells}</div>
          </div>
          <p class="wrapped-buildup">${wordsHTML}</p>
        </div>`;
      if (hasGSAP) {
        gsap.fromTo(stage.querySelector('.mystery-cal-card'), { opacity: 0, scale: 0.9, y: 14 }, { opacity: 1, scale: 1, y: 0, duration: 0.55, ease: 'power2.out' });
        const dots = stage.querySelectorAll('.mystery-cal-dots span');
        dots.forEach((d, di) => {
          if (di % 3 !== 1 || di > 10) d.classList.add('is-busy');
        });
        gsap.fromTo(dots, { scale: 0.45, opacity: 0.15 }, { scale: 1, opacity: 1, duration: 0.32, stagger: 0.035, delay: 0.2, ease: 'back.out(1.5)' });
        gsap.fromTo(stage.querySelectorAll('.buildup-word'), { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.48, stagger: 0.1, delay: 0.4, ease: 'power2.out' });
      }
    } else if (style === 'solid-squad') {
      stage.innerHTML = `
        <div class="wrapped-mystery-box">
          <div class="mystery-squad-crest">
            <div class="squad-crest-ring">
              <span class="squad-node n1"></span>
              <span class="squad-node n2"></span>
              <span class="squad-node n3"></span>
              <span class="squad-node n4"></span>
              <div class="squad-core" aria-hidden="true">
                <svg viewBox="0 0 36 36" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round">
                  <path d="M18 4 L30 9 V18 C30 25 24.5 30 18 32 C11.5 30 6 25 6 18 V9 Z"/>
                  <polyline points="12.5,18.5 16.5,22.5 24,14.5"/>
                </svg>
              </div>
            </div>
            <span class="squad-sync-pill">100% SOLID | 1 RUMAH</span>
          </div>
          <p class="wrapped-buildup">${wordsHTML}</p>
        </div>`;
      if (hasGSAP) {
        gsap.fromTo(stage.querySelector('.squad-crest-ring'), { scale: 0.5, rotation: -35, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: 0.82, ease: 'back.out(1.6)' });
        gsap.fromTo(stage.querySelectorAll('.squad-node'), { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.36, stagger: 0.1, delay: 0.28, ease: 'back.out(2)' });
        gsap.fromTo(stage.querySelector('.squad-sync-pill'), { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.42, delay: 0.55 });
        gsap.fromTo(stage.querySelectorAll('.buildup-word'), { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.1, delay: 0.4, ease: 'power2.out' });
      }
    } else if (style === 'late-night') {
      stage.innerHTML = `
        <div class="wrapped-mystery-box">
          <div class="mystery-midnight">
            <div class="midnight-win-bar">
              <div class="midnight-win-dots"><span></span><span></span><span></span></div>
              <span class="midnight-file-tag">FEED_REVISI_FINAL.PSD</span>
            </div>
            <div class="midnight-time-hero">
              <strong>02:47</strong>
              <span>WIB</span>
            </div>
            <div class="midnight-render-bar"><div class="midnight-render-fill"></div></div>
            <div class="midnight-render-foot">
              <span>LAYER 48 / 48</span>
              <span>EXPORTING 99%</span>
            </div>
          </div>
          <p class="wrapped-buildup">${wordsHTML}</p>
        </div>`;
      if (hasGSAP) {
        gsap.fromTo(stage.querySelector('.mystery-midnight'), { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.55, ease: 'power2.out' });
        gsap.to(stage.querySelector('.midnight-render-fill'), { width: '99%', duration: 2.2, ease: 'power2.inOut' });
        gsap.fromTo(stage.querySelectorAll('.buildup-word'), { opacity: 0, x: 14 }, { opacity: 1, x: 0, duration: 0.48, stagger: 0.1, delay: 0.35, ease: 'power2.out' });
      }
    } else if (style === 'crown-spotlight') {
      stage.innerHTML = `
        <div class="wrapped-mystery-box">
          <div class="mystery-crown-stage">
            <div class="crown-emblem-box" aria-hidden="true">
              <svg viewBox="0 0 40 32" width="38" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round">
                <path d="M4 26 H36 L34 10 L26 18 L20 6 L14 18 L6 10 Z"/>
                <line x1="6" y1="30" x2="34" y2="30"/>
              </svg>
            </div>
          </div>
          <p class="wrapped-buildup">${wordsHTML}</p>
        </div>`;
      if (hasGSAP) {
        gsap.fromTo(stage.querySelector('.crown-emblem-box'), { opacity: 0, scale: 0.3, y: -24 }, { opacity: 1, scale: 1, y: 0, duration: 0.8, ease: 'back.out(1.7)' });
        gsap.fromTo(stage.querySelectorAll('.buildup-word'), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.11, delay: 0.4, ease: 'power2.out' });
      }
    } else if (style === 'crowd-meter') {
      const heights = [48, 72, 92, 100, 88, 76, 62];
      stage.innerHTML = `
        <div class="wrapped-mystery-box">
          <div class="mystery-crowd-card">
            <div class="mystery-crowd-head"><span>KAPASITAS AULA</span><span class="crowd-peak-pill">100%+ FULL</span></div>
            <div class="mystery-crowd-bars">
              ${heights.map((h) => `<span style="height:${h}%"></span>`).join('')}
            </div>
          </div>
          <p class="wrapped-buildup">${wordsHTML}</p>
        </div>`;
      if (hasGSAP) {
        gsap.fromTo(stage.querySelector('.mystery-crowd-card'), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' });
        gsap.fromTo(stage.querySelectorAll('.mystery-crowd-bars span'), { scaleY: 0 }, { scaleY: 1, duration: 0.65, stagger: 0.07, delay: 0.12, ease: 'back.out(1.5)' });
        gsap.fromTo(stage.querySelectorAll('.buildup-word'), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.48, stagger: 0.1, delay: 0.36, ease: 'power2.out' });
      }
    } else if (style === 'roadtrip-ticket') {
      stage.innerHTML = `
        <div class="wrapped-mystery-box">
          <div class="mystery-ticket">
            <strong>KABINET ESCAPE PASS</strong>
            <span>TANPA REVISI PROPOSAL</span>
          </div>
          <p class="wrapped-buildup">${wordsHTML}</p>
        </div>`;
      if (hasGSAP) {
        gsap.fromTo(stage.querySelector('.mystery-ticket'), { opacity: 0, rotation: -10, scale: 0.78 }, { opacity: 1, rotation: -2, scale: 1, duration: 0.68, ease: 'back.out(1.6)' });
        gsap.fromTo(stage.querySelectorAll('.buildup-word'), { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.48, stagger: 0.1, delay: 0.35, ease: 'power2.out' });
      }
    } else if (style === 'warm-pulse') {
      stage.innerHTML = `
        <div class="wrapped-mystery-box">
          <div class="mystery-warm-card">
            <div class="mystery-warm-head">
              <span>CATATAN HATI 2026</span>
              <span class="warm-pill">TERHANGAT</span>
            </div>
            <div class="mystery-warm-stage">
              <svg class="warm-ecg-line" viewBox="0 0 260 50" fill="none" stroke="rgba(255, 212, 121, 0.72)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="0,28 56,28 72,28 84,12 96,42 110,8 124,36 138,28 188,28 202,18 214,28 260,28"/>
              </svg>
              <span class="warm-ring r1"></span>
              <span class="warm-ring r2"></span>
              <span class="warm-heart-core" aria-hidden="true">
                <svg viewBox="0 0 36 32" width="28" height="25" fill="rgba(244, 159, 42, 0.28)" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round">
                  <path d="M18 29 C7 21 3 13.5 8 8.5 C11.5 5 16 7.5 18 11 C20 7.5 24.5 5 28 8.5 C33 13.5 29 21 18 29 Z"/>
                </svg>
              </span>
            </div>
            <div class="mystery-warm-foot">
              <span>MOMEN PENUH SYUKUR</span>
              <span>2026</span>
            </div>
          </div>
          <p class="wrapped-buildup">${wordsHTML}</p>
        </div>`;
      if (hasGSAP) {
        gsap.fromTo(stage.querySelector('.mystery-warm-card'), { opacity: 0, y: 16, scale: 0.94 }, { opacity: 1, y: 0, scale: 1, duration: 0.55, ease: 'power2.out' });
        gsap.to(stage.querySelector('.warm-heart-core'), { scale: 1.12, duration: 0.75, repeat: -1, yoyo: true, ease: 'sine.inOut' });
        gsap.fromTo(stage.querySelectorAll('.warm-ring'), { scale: 0.5, opacity: 0.85 }, { scale: 2.1, opacity: 0, duration: 1.8, stagger: 0.7, repeat: -1, ease: 'power1.out' });
        gsap.fromTo(stage.querySelectorAll('.buildup-word'), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.52, stagger: 0.11, delay: 0.36, ease: 'power2.out' });
      }
    } else {
      stage.innerHTML = `
        <div class="wrapped-mystery-box">
          <div class="mystery-viewfinder">
            <span class="vf-corner tl"></span>
            <span class="vf-corner tr"></span>
            <span class="vf-corner bl"></span>
            <span class="vf-corner br"></span>
            <span class="mystery-rec-pill"><span class="mystery-rec-dot"></span>REC 2026</span>
            <p class="wrapped-buildup">${wordsHTML}</p>
          </div>
        </div>`;
      if (hasGSAP) {
        gsap.fromTo(stage.querySelector('.mystery-viewfinder'), { opacity: 0, scale: 1.28 }, { opacity: 1, scale: 1, duration: 0.62, ease: 'expo.out' });
        gsap.fromTo(stage.querySelectorAll('.buildup-word'), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.48, stagger: 0.1, delay: 0.34, ease: 'power2.out' });
      }
    }
  }

  async function renderWrappedSlide() {
    const slides = DATA.wrapped.slides;
    const total = slides.length;
    const idx = state.wrappedIdx;
    const s = slides[idx];
    const token = ++state.wrappedRenderToken;

    // 11 Progress Segments
    const barsWrap = document.getElementById('wrappedProgressBars');
    barsWrap.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const seg = document.createElement('div');
      seg.className = 'wrapped-seg' + (i < idx ? ' is-done' : '');
      seg.innerHTML = `<div class="wrapped-seg-fill" id="wrappedFill${i}" style="width:${i < idx ? '100%' : '0%'}"></div>`;
      barsWrap.appendChild(seg);
    }

    document.getElementById('wrappedSlideLabel').textContent = `${idx + 1} / ${total}`;

    // Full-bleed background theme; hold photo hidden during mystery '?' suspense
    const backdrop = document.getElementById('wrappedBackdrop');
    const backdropImg = document.getElementById('wrappedBackdropImg');
    const climaxGlow = document.getElementById('wrappedClimaxGlow');
    backdrop.className = `wrapped-backdrop theme-${s.theme || 'navy-gold'}`;
    backdropImg.removeAttribute('src');
    if (climaxGlow) {
      if (hasGSAP) gsap.killTweensOf(climaxGlow);
      climaxGlow.style.opacity = '0';
    }
    const confettiLayer = document.getElementById('wrappedConfettiLayer');
    if (confettiLayer) confettiLayer.innerHTML = '';
    populateWrappedDeco(idx);

    const closingBtn = document.getElementById('wrappedToClosingBtn');
    const hintText = document.getElementById('wrappedHintText');
    if (idx === total - 1) {
      closingBtn.style.display = 'inline-flex';
      hintText.style.display = 'none';
    } else {
      closingBtn.style.display = 'none';
      hintText.style.display = 'block';
    }

    setWrappedPaused(false);
    const stage = document.getElementById('wrappedStage');
    const slideDuration = STORY_DURATION_MS;
    startWrappedTimer(slideDuration);

    // 1. Intro beat for Slide 1 OR 4 Distinct Suspense Layouts (4.4s suspense + 10.6s reveal = 15s total)
    const formatWords = (str) =>
      String(str)
        .split(/\s+/)
        .map((w) => `<span class="buildup-word">${w}</span>`)
        .join(' ');

    if (s.introTitle && !prefersReducedMotion) {
      stage.innerHTML = `
        <div class="wrapped-mystery-box">
          <span class="wrapped-hero-kicker">${s.introKicker}</span>
          <p class="wrapped-buildup">${formatWords(s.introTitle)}</p>
        </div>`;
      if (hasGSAP) {
        gsap.fromTo(stage.firstElementChild, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.65 });
        gsap.fromTo(
          stage.querySelectorAll('.buildup-word'),
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: 0.55, stagger: 0.13, ease: 'power2.out' }
        );
      }
      const ok = await pausableDelay(4160, token);
      if (!ok) return;
      if (hasGSAP && stage.firstElementChild) {
        gsap.to(stage.firstElementChild, { opacity: 0, scale: 1.06, duration: 0.24, ease: 'power2.in' });
        const okFade = await pausableDelay(240, token);
        if (!okFade) return;
      }
    } else if (s.buildUp && !prefersReducedMotion) {
      renderSuspenseBeat(stage, s, formatWords);
      const ok = await pausableDelay(4160, token);
      if (!ok) return;
      if (hasGSAP && stage.firstElementChild) {
        gsap.to(stage.firstElementChild, { opacity: 0, scale: 1.06, duration: 0.24, ease: 'power2.in' });
        const okFade = await pausableDelay(240, token);
        if (!okFade) return;
      }
    }

    // 2. Gentle Breathing Reveal + Backdrop Photo + Climax Light & Sparkles
    if (s.backdropImg) {
      backdropImg.src = s.backdropImg;
      backdrop.classList.add('has-photo');
    }

    stage.innerHTML = buildSlideContentHTML(s);

    if (s.type === 'stats') {
      if (hasGSAP && !prefersReducedMotion) {
        s.stats.forEach((st, si) => {
          const obj = { val: 0 };
          gsap.to(obj, {
            val: st.value,
            duration: 1.6,
            ease: 'power2.out',
            onUpdate: () => {
              const el = document.getElementById(`statNum${si}`);
              if (el) el.textContent = Math.round(obj.val) + st.suffix;
            }
          });
        });
      } else {
        s.stats.forEach((st, si) => {
          const el = document.getElementById(`statNum${si}`);
          if (el) el.textContent = st.value + st.suffix;
        });
      }
    }

    if (hasGSAP && !prefersReducedMotion) {
      gsap.fromTo(
        stage.children,
        { opacity: 0, y: 26, scale: 0.94 },
        { opacity: 1, y: 0, scale: 1, duration: 0.78, stagger: 0.15, ease: 'power3.out' }
      );
      const bentoTiles = stage.querySelectorAll('.bento-tile');
      if (bentoTiles.length) {
        gsap.fromTo(
          bentoTiles,
          { opacity: 0, scale: 0.86, y: 18 },
          { opacity: 1, scale: 1, y: 0, duration: 0.65, stagger: 0.11, delay: 0.1, ease: 'power3.out' }
        );
      }
      const scatterCards = stage.querySelectorAll('.scatter-card');
      if (scatterCards.length) {
        gsap.fromTo(
          scatterCards,
          { opacity: 0, scale: 0.78, y: 32 },
          { opacity: 1, scale: 1, y: 0, duration: 0.72, stagger: 0.13, delay: 0.1, ease: 'back.out(1.45)' }
        );
      }
      const filmHero = stage.querySelector('.filmstrip-hero');
      const filmThumbs = stage.querySelectorAll('.filmstrip-thumb');
      if (filmHero) {
        gsap.fromTo(filmHero, { opacity: 0, scale: 1.08 }, { opacity: 1, scale: 1, duration: 0.85, ease: 'power2.out' });
      }
      if (filmThumbs.length) {
        gsap.fromTo(
          filmThumbs,
          { opacity: 0, x: 48 },
          { opacity: 1, x: 0, duration: 0.68, stagger: 0.14, delay: 0.18, ease: 'power2.out' }
        );
      }
      const climaxCards = stage.querySelectorAll('.climax-quad-card');
      if (climaxCards.length) {
        gsap.fromTo(
          climaxCards,
          { opacity: 0, scale: 0.68 },
          { opacity: 1, scale: 1, duration: 0.72, stagger: 0.11, delay: 0.12, ease: 'back.out(1.6)' }
        );
      }
      const showcaseDecor = stage.querySelectorAll('.wrapped-clue-badge, .wrapped-frame-pill');
      if (showcaseDecor.length) {
        gsap.fromTo(
          showcaseDecor,
          { opacity: 0, scale: 0.55 },
          { opacity: 1, scale: 1, duration: 0.55, stagger: 0.1, delay: 0.25, ease: 'back.out(1.7)' }
        );
      }
    }

    if (s.featured) {
      SOUND.playSparkle();
      triggerLightFlash(280, 1000);
      spawnClimaxCelebration();
      if (climaxGlow && hasGSAP && !prefersReducedMotion) {
        gsap.fromTo(
          climaxGlow,
          { opacity: 0 },
          {
            opacity: 1,
            duration: 0.45,
            ease: 'power2.out',
            onComplete: () => gsap.to(climaxGlow, { opacity: 0.45, duration: 0.95, ease: 'power2.inOut' })
          }
        );
      }
      spawnSparkleBurst(window.innerWidth * 0.5, window.innerHeight * 0.4, 34);
      setTimeout(() => spawnSparkleBurst(window.innerWidth * 0.22, window.innerHeight * 0.34, 18), 260);
      setTimeout(() => spawnSparkleBurst(window.innerWidth * 0.78, window.innerHeight * 0.36, 18), 520);
    } else if (s.type === 'winner') {
      SOUND.playSparkle();
      spawnSparkleBurst(window.innerWidth * 0.5, window.innerHeight * 0.42, 26);
      setTimeout(() => spawnSparkleBurst(window.innerWidth * 0.25, window.innerHeight * 0.35, 14), 260);
    } else if (s.type === 'award') {
      SOUND.playSoftClick();
      spawnSparkleBurst(window.innerWidth * 0.5, window.innerHeight * 0.44, 14);
    }
  }

  async function transitionToClosing() {
    stopWrappedTimer();
    ensurePhaseClosingInit();
    switchPhase('phaseClosing', { skipTransition: true });
    resetPassageToStart();
  }

  function setWrappedPaused(paused) {
    state.wrappedPaused = paused;
    const deck = document.getElementById('phaseWrapped');
    if (deck) deck.classList.toggle('is-paused', paused);
    if (hasGSAP) {
      const targets = document.querySelectorAll(
        '#wrappedStage, #wrappedStage *, #wrappedSlideDeco, #wrappedSlideDeco *, #wrappedClimaxGlow, #wrappedConfettiLayer *'
      );
      targets.forEach((el) => {
        gsap.getTweensOf(el).forEach((tw) => {
          if (paused) tw.pause();
          else tw.resume();
        });
      });
    }
  }

  function initPhaseWrapped() {
    const stage = document.getElementById('wrappedStage');
    const total = DATA.wrapped.slides.length;
    let pressStartTime = 0;

    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#wrappedToClosingBtn')) return;
      pressStartTime = performance.now();
      setWrappedPaused(true);
    });

    const releaseHold = (e, shouldNavigate) => {
      const heldMs = performance.now() - pressStartTime;
      setWrappedPaused(false);

      if (e && e.target.closest('#wrappedToClosingBtn')) return;

      if (shouldNavigate && heldMs < 240) {
        const rect = stage.getBoundingClientRect();
        const relX = (e.clientX - rect.left) / rect.width;

        if (relX < 0.3) {
          if (state.wrappedIdx > 0) {
            SOUND.playSoftClick();
            state.wrappedIdx--;
            renderWrappedSlide();
          }
        } else {
          SOUND.playSparkle();
          if (state.wrappedIdx < total - 1) {
            state.wrappedIdx++;
            renderWrappedSlide();
          } else {
            transitionToClosing();
          }
        }
      }
    };

    stage.addEventListener('pointerup', (e) => releaseHold(e, true));
    stage.addEventListener('pointercancel', (e) => releaseHold(e, false));
    stage.addEventListener('pointerleave', () => {
      setWrappedPaused(false);
    });

    document.getElementById('wrappedToClosingBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      SOUND.playSparkle();
      transitionToClosing();
    });
  }

  /* ---------------------------------------------------------
     PHASE 6: 32-SERPENS FAREWELL (CREDITS + 4-TAB GALLERY + BUBBLE WALL)
     --------------------------------------------------------- */
  function loadComments() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return DATA.initialComments.map((c) => ({ ...c }));
  }

  function saveComments(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {}
  }

  function loadBubbleLikes() {
    try {
      const raw = localStorage.getItem(BUBBLE_LIKES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {}
    return {};
  }

  function saveBubbleLikes(map) {
    try {
      localStorage.setItem(BUBBLE_LIKES_KEY, JSON.stringify(map));
    } catch {}
  }

  function openMemberNoteDialog(divTitle, member) {
    const dlg = document.getElementById('memberNoteDialog');
    if (!dlg || !member) return;
    SOUND.playSparkle();
    const divEl = document.getElementById('memberNoteDiv');
    const nameEl = document.getElementById('memberNoteName');
    const roleEl = document.getElementById('memberNoteRole');
    const bodyEl = document.getElementById('memberNoteBody');
    if (divEl) divEl.textContent = divTitle || 'Kabinet Muharrik';
    if (nameEl) nameEl.textContent = member.name || '';
    if (roleEl) roleEl.textContent = member.role || divTitle || '';
    if (bodyEl) bodyEl.textContent = member.message ? `“${member.message}”` : 'Terima kasih telah berjuang bersama Kabinet Muharrik 2026.';
    if (!dlg.open) dlg.showModal();
  }

  function renderClosingCredits() {
    const rollEl = document.getElementById('closingCreditsRoll');
    if (!rollEl || !DATA || !Array.isArray(DATA.cabinetPosts)) return;

    rollEl.innerHTML = '';
    const deptPosts = DATA.cabinetPosts.filter((p) => p && p.type !== 'info');

    const pimpinanIds = new Set(['ketum', 'koor-akhwat', 'sekjen']);
    const groups = [];
    const pimpinanMembers = [];

    deptPosts.forEach((post) => {
      const seen = new Set();
      const members = [];
      if (Array.isArray(post.slides)) {
        post.slides.forEach((s) => {
          if (!s || !Array.isArray(s.members)) return;
          s.members.forEach((m) => {
            if (!m || !m.name || seen.has(m.name)) return;
            seen.add(m.name);
            members.push({ ...m, divLabel: post.title });
          });
        });
      }
      if (members.length === 0) return;

      if (pimpinanIds.has(post.id)) {
        pimpinanMembers.push(...members);
      } else {
        groups.push({ title: post.title, members });
      }
    });

    if (pimpinanMembers.length > 0) {
      groups.unshift({ title: 'Pimpinan Utama', members: pimpinanMembers });
    }

    const interludes = [
      { src: 'assets/dokum/raker-2.webp', cap: 'Berawal dari satu ruangan penuh mimpi.', orn: 'assets/brand/element-2.webp', tilt: '-1.8deg' },
      { src: 'assets/dokum/dauroh-1.webp', cap: 'Lelah yang akhirnya meluruhkan rasa canggung.', orn: 'assets/brand/element-3.webp', tilt: '1.6deg' },
      { src: 'assets/dokum/open-house-1.webp', cap: 'Pintu yang selalu terbuka bagi yang ingin pulang.', orn: 'assets/brand/element-2.webp', tilt: '-1.4deg' },
      { src: 'assets/dokum/rihlah-1.webp', cap: 'Menepi sebentar, tertawa tanpa beban.', orn: 'assets/brand/element-3.webp', tilt: '1.8deg' },
      { src: 'assets/dokum/mabit-1.webp', cap: 'Malam hening yang merangkum rasa syukur.', orn: 'assets/brand/element-2.webp', tilt: '-1.2deg' }
    ];

    groups.forEach((group, gIdx) => {
      const block = document.createElement('div');
      block.className = 'cinema-dept-block';

      const titleEl = document.createElement('h4');
      titleEl.className = 'cinema-dept-title';
      titleEl.textContent = group.title;

      const listEl = document.createElement('div');
      listEl.className = 'cinema-member-list';

      group.members.forEach((m) => {
        const row = document.createElement('div');
        row.className = 'cinema-member-row';

        const nameEl = document.createElement('span');
        nameEl.className = 'cinema-member-name';
        nameEl.textContent = m.name;

        const roleEl = document.createElement('span');
        roleEl.className = 'cinema-member-role';
        roleEl.textContent = m.role || m.divLabel || group.title;

        row.appendChild(nameEl);
        row.appendChild(roleEl);
        listEl.appendChild(row);
      });

      block.appendChild(titleEl);
      block.appendChild(listEl);
      rollEl.appendChild(block);

      if ((gIdx + 1) % 2 === 0 && gIdx < groups.length - 1) {
        const interludeData = interludes[Math.floor(gIdx / 2) % interludes.length];
        const interlude = document.createElement('figure');
        interlude.className = 'cinema-candid-interlude';
        interlude.innerHTML = `
          <img src="${interludeData.orn}" alt="" class="cinema-interlude-orn" aria-hidden="true">
          <div class="cinema-interlude-frame" style="--tilt: ${interludeData.tilt}">
            <img src="${interludeData.src}" alt="${interludeData.cap}" loading="lazy" decoding="async">
          </div>
          <figcaption class="cinema-interlude-cap">${interludeData.cap}</figcaption>
        `;
        rollEl.appendChild(interlude);
      }
    });
  }

  function initClosingGallery() {
    const tabsEl = document.getElementById('closingGalleryTabs');
    const subEl = document.getElementById('closingGallerySub');
    const gridEl = document.getElementById('closingGalleryGrid');

    const categories = (DATA && DATA.closingGallery) || [];
    if (!tabsEl || !gridEl || categories.length === 0) return;

    state.closingGalleryTab = categories[0].id;

    const renderGalleryGrid = (catIdx) => {
      const cat = categories[catIdx] || categories[0];
      if (!cat) return;
      state.closingGalleryTab = cat.id;

      tabsEl.querySelectorAll('.gallery-tab-btn').forEach((btn, idx) => {
        const active = idx === catIdx;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });

      if (subEl) subEl.textContent = cat.subtitle || '';
      gridEl.innerHTML = '';

      const catItems = cat.items || [];
      catItems.forEach((item, itemIdx) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'gallery-card';
        card.setAttribute('aria-label', `${cat.label}: ${item.caption || 'Foto dokumentasi'}`);

        const mediaWrap = document.createElement('div');
        mediaWrap.className = 'gallery-card-media';

        const isVideo = item.type === 'video' || /\.(mp4|webm|mov)(\?.*)?$/i.test(String(item.src || ''));
        if (isVideo) {
          if (item.poster) {
            const img = document.createElement('img');
            img.src = item.poster;
            img.alt = item.caption || cat.label;
            img.loading = 'lazy';
            img.decoding = 'async';
            mediaWrap.appendChild(img);
          } else {
            const vid = document.createElement('video');
            vid.src = item.src;
            vid.muted = true;
            vid.playsInline = true;
            vid.preload = 'metadata';
            mediaWrap.appendChild(vid);
          }
          const badge = document.createElement('span');
          badge.className = 'gallery-video-badge';
          badge.textContent = '▶';
          mediaWrap.appendChild(badge);
        } else {
          const img = document.createElement('img');
          img.src = item.src;
          img.alt = item.caption || cat.label;
          img.loading = 'lazy';
          img.decoding = 'async';
          mediaWrap.appendChild(img);
        }

        const cap = document.createElement('span');
        cap.className = 'gallery-card-cap';
        cap.textContent = item.caption || '';

        card.appendChild(mediaWrap);
        card.appendChild(cap);
        card.addEventListener('click', () => openMediaLightbox(cat.label, catItems, itemIdx));
        gridEl.appendChild(card);
      });

      if (hasGSAP && !prefersReducedMotion) {
        gsap.fromTo(gridEl, { opacity: 0.4, y: 8 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out' });
      }
    };

    tabsEl.innerHTML = '';
    categories.forEach((cat, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gallery-tab-btn';
      btn.setAttribute('role', 'tab');
      btn.textContent = cat.label;
      btn.addEventListener('click', () => {
        if (state.closingGalleryTab === cat.id) return;
        SOUND.playSoftClick();
        renderGalleryGrid(idx);
      });
      tabsEl.appendChild(btn);
    });

    renderGalleryGrid(0);
  }

  const REACTIONS_KEY = 'imip_muharrik_reactions_v1';

  function loadReactionsMap() {
    try {
      const raw = localStorage.getItem(REACTIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
    return {};
  }

  function saveReactionsMap(map) {
    try {
      localStorage.setItem(REACTIONS_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function parseReactions(rawLikes, rawReactions) {
    if (rawReactions && typeof rawReactions === 'object') {
      return {
        heart: Math.max(0, Number(rawReactions.heart) || 0),
        cry: Math.max(0, Number(rawReactions.cry) || 0),
        fire: Math.max(0, Number(rawReactions.fire) || 0)
      };
    }
    if (typeof rawLikes === 'string' && rawLikes.trim().startsWith('{')) {
      try {
        const obj = JSON.parse(rawLikes);
        return {
          heart: Math.max(0, Number(obj.heart) || 0),
          cry: Math.max(0, Number(obj.cry) || 0),
          fire: Math.max(0, Number(obj.fire) || 0)
        };
      } catch (_) {}
    }
    const n = Number(rawLikes);
    return {
      heart: Number.isFinite(n) && n > 0 ? n : 0,
      cry: 0,
      fire: 0
    };
  }

  let remoteComments = null;
  let lastCommentsSig = '';
  let commentsPollTimer = null;
  let commentsVisBound = false;

  async function postCommentPayload(payload) {
    if (!DATA || !DATA.commentsApiUrl) return;
    try {
      await fetch(DATA.commentsApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
    } catch (_) {
      // Fallback silently to local UI state
    }
  }

  async function syncRemoteComments(forceRender = false) {
    if (!DATA || !DATA.commentsApiUrl) return;
    try {
      const sep = DATA.commentsApiUrl.includes('?') ? '&' : '?';
      const res = await fetch(`${DATA.commentsApiUrl}${sep}t=${Date.now()}`, { cache: 'no-store' });
      const rawText = await res.text();
      if (!rawText || rawText.trim().startsWith('<')) return;
      const json = JSON.parse(rawText);
      const arr = Array.isArray(json) ? json : (json && Array.isArray(json.comments) ? json.comments : null);
      if (!arr) return;

      const normalized = arr
        .map((c) => {
          const reactions = parseReactions(c.likes, c.reactions);
          return {
            id: String(c.id || ''),
            name: String(c.name || 'Anonim').trim() || 'Anonim',
            text: String(c.text || '').trim(),
            likes: reactions.heart,
            reactions
          };
        })
        .filter((c) => c.text.length > 0);

      const sig = JSON.stringify(normalized);
      if (forceRender || sig !== lastCommentsSig) {
        lastCommentsSig = sig;
        remoteComments = normalized;
        renderComments();
        const riskiBox = document.getElementById('riskiCommentBox');
        if (riskiBox && !riskiBox.hidden) renderRiskiComments();
      }
    } catch (_) {
      // Keep existing local/remote comments cleanly
    }
  }

  function startCommentsPolling() {
    if (!DATA || !DATA.commentsApiUrl) return;
    syncRemoteComments(true);
    if (!commentsPollTimer) {
      commentsPollTimer = setInterval(() => {
        if (!document.hidden && state.currentPhase === 'phaseClosing') {
          syncRemoteComments(false);
        }
      }, 15000);
    }
    if (!commentsVisBound) {
      commentsVisBound = true;
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && state.currentPhase === 'phaseClosing') {
          syncRemoteComments(false);
        }
      });
    }
  }

  function renderRiskiComments() {
    const listEl = document.getElementById('riskiCommentList');
    if (!listEl) return;
    const all = Array.isArray(remoteComments) ? remoteComments : loadComments();
    const riskiItems = all
      .filter((c) => typeof c.text === 'string' && c.text.startsWith(RISKI_PREFIX))
      .map((c) => ({
        name: c.name || 'Anonim',
        text: c.text.slice(RISKI_PREFIX.length).trim()
      }))
      .filter((c) => c.text.length > 0);

    listEl.innerHTML = '';
    if (riskiItems.length === 0) {
      const emptyEl = document.createElement('p');
      emptyEl.className = 'riski-comment-empty';
      emptyEl.textContent = 'Belum ada pesan buat Riski.';
      listEl.appendChild(emptyEl);
      return;
    }

    riskiItems.forEach((c) => {
      const item = document.createElement('div');
      item.className = 'riski-comment-item';
      const author = document.createElement('span');
      author.className = 'riski-comment-author';
      author.textContent = c.name;
      const body = document.createElement('p');
      body.className = 'riski-comment-text';
      body.textContent = c.text;
      item.appendChild(author);
      item.appendChild(body);
      listEl.appendChild(item);
    });
  }

  function renderComments() {
    const listEl = document.getElementById('commentsList');
    const moreWrap = document.getElementById('commentsMoreWrap');
    const moreBtn = document.getElementById('commentsMoreBtn');
    if (!listEl) return;
    const allComments = Array.isArray(remoteComments) ? remoteComments : loadComments();
    const comments = allComments.filter((c) => !(typeof c.text === 'string' && c.text.startsWith(RISKI_PREFIX)));
    listEl.innerHTML = '';

    if (comments.length === 0) {
      const emptyEl = document.createElement('p');
      emptyEl.className = 'bubble-empty';
      emptyEl.textContent = 'Belum ada pesan tertulis. Jadilah yang pertama meninggalkan jejak.';
      listEl.appendChild(emptyEl);
      if (moreWrap) moreWrap.hidden = true;
      return;
    }

    const reactionsMap = loadReactionsMap();
    const REACTION_DEFS = [
      { key: 'heart', on: '❤️', off: '🤍', label: 'Suka' },
      { key: 'cry', on: '😭', off: '😭', label: 'Terharu' },
      { key: 'fire', on: '🔥', off: '🔥', label: 'Menyala' }
    ];

    const shown = comments.slice(0, visibleCommentsCount);
    shown.forEach((c, idx) => {
      const bubbleKey = `${c.name || 'Anonim'}::${c.text}`;
      if (!c.reactions) c.reactions = parseReactions(c.likes, c.reactions);
      const chosen = reactionsMap[bubbleKey] || '';

      const card = document.createElement('article');
      const toneCls = idx % 3 === 1 ? ' is-warm' : '';
      const sideCls = idx % 2 === 1 ? ' is-right' : '';
      card.className = `bubble-item${sideCls}${toneCls}`;

      const head = document.createElement('div');
      head.className = 'bubble-head';

      const strong = document.createElement('strong');
      strong.className = 'bubble-author';
      strong.textContent = c.name || 'Anonim';

      const reactWrap = document.createElement('div');
      reactWrap.className = 'bubble-reactions';

      const btnRefs = {};
      const syncReactionButtons = (activeKey) => {
        REACTION_DEFS.forEach((def) => {
          const btn = btnRefs[def.key];
          if (!btn) return;
          const isActive = activeKey === def.key;
          const count = Math.max(0, Number(c.reactions[def.key]) || 0);
          btn.className = `bubble-heart-btn${isActive ? ` is-liked is-${def.key}` : ''}`;
          btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
          btn.textContent = `${isActive ? def.on : def.off} ${count}`;
        });
      };

      REACTION_DEFS.forEach((def) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-label', def.label);
        btnRefs[def.key] = btn;

        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const prevKey = reactionsMap[bubbleKey] || '';
          const nextKey = prevKey === def.key ? '' : def.key;

          if (prevKey && c.reactions[prevKey] > 0) c.reactions[prevKey] -= 1;
          if (nextKey) c.reactions[nextKey] = (c.reactions[nextKey] || 0) + 1;
          c.likes = c.reactions.heart;

          reactionsMap[bubbleKey] = nextKey;
          saveReactionsMap(reactionsMap);
          syncReactionButtons(nextKey);

          if (Array.isArray(remoteComments)) {
            lastCommentsSig = JSON.stringify(remoteComments);
          }

          if (nextKey) {
            SOUND.playSparkle();
            spawnSparkleBurst(e.clientX, e.clientY, 8);
          } else {
            SOUND.playSoftClick();
          }

          postCommentPayload({
            action: 'react',
            id: c.id || '',
            name: c.name || 'Anonim',
            text: c.text || '',
            add: nextKey,
            remove: prevKey
          });
        });

        reactWrap.appendChild(btn);
      });

      syncReactionButtons(chosen);

      const body = document.createElement('p');
      body.className = 'bubble-text';
      body.textContent = c.text;

      head.appendChild(strong);
      head.appendChild(reactWrap);
      card.appendChild(head);
      card.appendChild(body);
      listEl.appendChild(card);
    });

    if (moreWrap && moreBtn) {
      if (comments.length <= 5) {
        moreWrap.hidden = true;
      } else if (visibleCommentsCount < comments.length) {
        moreWrap.hidden = false;
        moreBtn.textContent = `Lihat lebih banyak (${comments.length - visibleCommentsCount} lainnya)`;
      } else {
        moreWrap.hidden = false;
        moreBtn.textContent = 'Sembunyikan';
      }
    }
  }

  let heroAnimToken = 0;
  async function animateClosingHeroEntrance() {
    const heroEl = document.querySelector('#closingScrollContainer .closing-hero');
    if (!heroEl) return;
    const token = ++heroAnimToken;
    const titleEl = heroEl.querySelector('.closing-brand-title');
    const headlineEl = heroEl.querySelector('.closing-headline');
    const subEl = heroEl.querySelector('.closing-sub');
    const cueEl = heroEl.querySelector('.scroll-cue-clean');

    const fullTitle = titleEl ? (titleEl.dataset.fullText || titleEl.textContent.trim()) : '';
    if (titleEl && !titleEl.dataset.fullText) titleEl.dataset.fullText = fullTitle;

    if (prefersReducedMotion) {
      heroEl.classList.remove('is-staged');
      if (titleEl) titleEl.textContent = fullTitle;
      [titleEl, headlineEl, subEl, cueEl].forEach((el) => el && el.classList.add('is-revealed'));
      return;
    }

    heroEl.classList.add('is-staged');
    [titleEl, headlineEl, subEl, cueEl].forEach((el) => el && el.classList.remove('is-revealed'));
    if (titleEl) titleEl.textContent = '';

    await delay(200);
    if (token !== heroAnimToken) return;

    if (titleEl) {
      titleEl.classList.add('is-revealed');
      for (let i = 0; i < fullTitle.length; i++) {
        if (token !== heroAnimToken) return;
        titleEl.textContent += fullTitle[i];
        await delay(62);
      }
    }

    await delay(450);
    if (token !== heroAnimToken) return;
    if (headlineEl) headlineEl.classList.add('is-revealed');

    await delay(750);
    if (token !== heroAnimToken) return;
    if (subEl) subEl.classList.add('is-revealed');

    await delay(650);
    if (token !== heroAnimToken) return;
    if (cueEl) cueEl.classList.add('is-revealed');
  }

  let closingScrollBuilt = false;
  function ensureClosingScrollBuilt() {
    if (closingScrollBuilt) return;
    closingScrollBuilt = true;
    state.bubbleLikes = loadBubbleLikes();
    renderClosingCredits();
    initClosingGallery();
    renderComments();
    startCommentsPolling();
  }

  function initPhaseClosing() {
    initTimePassage();

    const toggleBtn = document.getElementById('toggleBubbleComposerBtn');
    const form = document.getElementById('commentForm');
    if (toggleBtn && form) {
      toggleBtn.addEventListener('click', () => {
        SOUND.playSoftClick();
        const opening = form.hidden;
        form.hidden = !opening;
        toggleBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
        toggleBtn.textContent = opening ? 'Tutup Form Pesan' : '+ Tulis Pesanmu';
        if (opening) {
          const msgInput = document.getElementById('commentMessage');
          if (msgInput) msgInput.focus();
        }
      });
    }

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const rawName = document.getElementById('commentName').value.trim();
        const name = rawName || 'Anonim';
        const text = document.getElementById('commentMessage').value.trim();
        if (!text) return;

        SOUND.playSparkle();
        const id = `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newEntry = { id, name, text, likes: 0, reactions: { heart: 0, cry: 0, fire: 0 } };
        const comments = loadComments();
        comments.unshift(newEntry);
        saveComments(comments);
        if (Array.isArray(remoteComments)) {
          remoteComments.unshift(newEntry);
          lastCommentsSig = JSON.stringify(remoteComments);
        }
        renderComments();
        form.reset();
        form.hidden = true;
        if (toggleBtn) {
          toggleBtn.setAttribute('aria-expanded', 'false');
          toggleBtn.textContent = '+ Tulis Pesanmu';
        }
        postCommentPayload({ action: 'add', id, name, text });
        setTimeout(() => syncRemoteComments(false), 1200);
      });
    }

    const moreBtn = document.getElementById('commentsMoreBtn');
    if (moreBtn) {
      moreBtn.addEventListener('click', () => {
        SOUND.playSoftClick();
        const allComments = Array.isArray(remoteComments) ? remoteComments : loadComments();
        const totalMain = allComments.filter((c) => !(typeof c.text === 'string' && c.text.startsWith(RISKI_PREFIX))).length;
        if (visibleCommentsCount < totalMain) visibleCommentsCount += 5;
        else visibleCommentsCount = 5;
        renderComments();
      });
    }

    const riskiForm = document.getElementById('riskiCommentForm');
    if (riskiForm) {
      riskiForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const nameEl = document.getElementById('riskiCommentName');
        const msgEl = document.getElementById('riskiCommentMsg');
        const statusEl = document.getElementById('riskiCommentStatus');
        const name = (nameEl && nameEl.value.trim()) || 'Anonim';
        const rawMsg = (msgEl && msgEl.value.trim()) || '';
        if (!rawMsg) return;

        SOUND.playSparkle();
        const id = `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const storedText = `${RISKI_PREFIX}${rawMsg}`;
        const entry = { id, name, text: storedText, likes: 0, reactions: { heart: 0, cry: 0, fire: 0 } };
        const comments = loadComments();
        comments.unshift(entry);
        saveComments(comments);
        if (Array.isArray(remoteComments)) {
          remoteComments.unshift(entry);
          lastCommentsSig = JSON.stringify(remoteComments);
        }
        renderRiskiComments();
        riskiForm.reset();
        if (statusEl) statusEl.textContent = 'Terkirim!';
        postCommentPayload({ action: 'add', id, name, text: storedText });
        setTimeout(() => syncRemoteComments(false), 1200);
      });
    }
  }

  /* ---------------------------------------------------------
     Bootstrap
     --------------------------------------------------------- */
  let phaseClosingInitialized = false;
  let backgroundPreloadStarted = false;
  function ensurePhaseClosingInit() {
    if (phaseClosingInitialized) return;
    phaseClosingInitialized = true;
    initPhaseClosing();
    if (!backgroundPreloadStarted) {
      backgroundPreloadStarted = true;
      startBackgroundAssetPreload();
    }
    setTimeout(() => ensureClosingScrollBuilt(), 650);
  }

  document.addEventListener('DOMContentLoaded', () => {
    initAmbientCanvas();
    initSoundToggle();
    initPhaseOpening();
    startGlobalAssetPreload();
    initPhaseLetter();
    initSharedLightbox();
    initPhaseWrapped();
  });
})();
