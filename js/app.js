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

  const STORAGE_KEY = 'imip_muharrik_comments_v2';
  const BUBBLE_LIKES_KEY = 'imip_muharrik_bubble_likes_v1';
  const STORY_DURATION_MS = 15000;

  const state = {
    currentPhase: 'phaseOpening',
    openingStarted: false,
    assetsReady: false,
    assetsLoaded: 0,
    assetsTotal: 0,
    envAngle: 0,
    journeyBuilt: false,
    journeyPathLen: 0,
    journeyPathStartY: 0,
    journeyScrollRAF: null,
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
      await typeText(quoteEl, DATA.openingQuotes[i], 66);
      await delay(i === DATA.openingQuotes.length - 1 ? 2300 : 2000);
      if (i < DATA.openingQuotes.length - 1) {
        quoteEl.style.opacity = '0';
        await delay(600);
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
        if (ctaEl) gsap.to(ctaEl, { opacity: 0, y: 12, duration: 0.35, ease: 'power2.in' });
        if (paperEl) gsap.to(paperEl, { opacity: 0, y: -20, scale: 1.02, duration: 0.55, ease: 'power2.inOut' });
        triggerLightFlash(380, 860);
        await delay(540);
      } else {
        triggerLightFlash(220, 560);
        await delay(220);
      }
      startWrappedTransition();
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
    }
  }

  /* ---------------------------------------------------------
     UNIFIED 1-SCROLL WINDING JOURNEY ("JEJAK CAHAYA")
     --------------------------------------------------------- */
  const JOURNEY_SEASONS = {
    0: {
      badge: 'FAJAR',
      kicker: 'MUSIM I | FEBRUARI - APRIL 2026',
      title: 'Fajar Mimpi & Hangatnya Ramadhan',
      sub: 'Dari ruangan masih sedikit canggung, hingga lelah yang dibagi berubah menjadi tenang.'
    },
    3: {
      badge: 'SORE',
      kicker: 'MUSIM II | MEI - JUNI 2026',
      title: 'Runtuhnya Canggung, Lahirnya Saudara',
      sub: 'Tengah periode mengajarkan kita turun tangan tanpa sekat jabatan.'
    },
    6: {
      badge: 'SENJA',
      kicker: 'MUSIM III | AGUSTUS - OKTOBER 2026',
      title: 'Merawat Rumah & Menyalakan Syiar',
      sub: 'Pintu sekretariat terbuka lebar menyambut wajah-wajah baru.'
    },
    12: {
      badge: 'MALAM',
      kicker: 'MUSIM IV | NOVEMBER 2026',
      title: 'Malam Hening Penuh Syukur',
      sub: 'Ada doa diam-diam agar kebersamaan ini jangan cepat berlalu.'
    }
  };

  function getSeasonLabelForIdx(idx) {
    if (idx >= 12) return 'MALAM';
    if (idx >= 6) return 'SENJA';
    if (idx >= 3) return 'SORE';
    return 'FAJAR';
  }

  function buildJourneyWaypoints() {
    if (state.journeyBuilt) return;
    const container = document.getElementById('journeyWaypoints');
    if (!container || !DATA || !Array.isArray(DATA.timelineEvents)) return;

    state.journeyBuilt = true;
    container.innerHTML = '';

    const tilts = [-1.6, 1.4, -1.1, 1.2];
    const layouts4 = ['layout-4-hero3', 'layout-4-masonry', 'layout-4-filmstrip', 'layout-4-scatter'];
    const layouts3 = ['layout-3-feature', 'layout-3-side', 'layout-3-diagonal', 'layout-3-fan'];
    const layouts2 = ['layout-2-split', 'layout-2-stack'];
    const revealModes = ['reveal-drift', 'reveal-bloom', 'reveal-drop', 'reveal-rise'];
    let count4Idx = 0;
    let count3Idx = 0;
    let count2Idx = 0;

    DATA.timelineEvents.forEach((ev, idx) => {
      const season = JOURNEY_SEASONS[idx];
      if (season) {
        const interlude = document.createElement('div');
        interlude.className = 'journey-season-interlude';
        interlude.dataset.beforeIdx = String(idx);
        interlude.innerHTML = `
          <span class="season-kicker">${season.kicker}</span>
          <h4 class="season-title">${season.title}</h4>
          <p class="season-sub">${season.sub}</p>
        `;
        container.appendChild(interlude);
      }

      const sideClass = idx % 2 === 0 ? 'is-left' : 'is-right';
      const seasonClass = idx >= 12 ? 'season-midnight' : idx >= 6 ? 'season-dusk' : idx >= 3 ? 'season-afternoon' : 'season-dawn';
      const photos = Array.isArray(ev.photos) ? ev.photos : [];
      let styleClass = 'layout-1-single';
      if (photos.length >= 4) {
        styleClass = layouts4[count4Idx++ % layouts4.length];
      } else if (photos.length === 3) {
        styleClass = layouts3[count3Idx++ % layouts3.length];
      } else if (photos.length === 2) {
        styleClass = layouts2[count2Idx++ % layouts2.length];
      }

      const revealClass = revealModes[idx % revealModes.length];
      const wp = document.createElement('article');
      wp.className = idx === 0
        ? `journey-waypoint ${sideClass} ${seasonClass} ${revealClass} is-revealed`
        : `journey-waypoint ${sideClass} ${seasonClass} ${revealClass}`;
      wp.dataset.idx = String(idx);
      wp.dataset.date = ev.dateLabel || '';

      const card = document.createElement('div');
      card.className = 'waypoint-card';

      const knot = document.createElement('span');
      knot.className = 'waypoint-knot';
      knot.setAttribute('aria-hidden', 'true');

      const exitAnchor = document.createElement('span');
      exitAnchor.className = 'waypoint-exit';
      exitAnchor.setAttribute('aria-hidden', 'true');

      const head = document.createElement('header');
      head.className = 'waypoint-head';
      const dateEl = document.createElement('span');
      dateEl.className = 'waypoint-date';
      dateEl.textContent = `${String(idx + 1).padStart(2, '0')} | ${ev.dateLabel}`;
      const titleEl = document.createElement('h4');
      titleEl.className = 'waypoint-title';
      titleEl.textContent = ev.title;
      head.appendChild(dateEl);
      head.appendChild(titleEl);

      const lightboxItems = photos.map((item) => {
        const isObj = item && typeof item === 'object';
        const src = isObj ? item.src : item;
        const isVideo = (isObj && item.type === 'video') || /\.(mp4|webm|mov)(\?.*)?$/i.test(String(src || ''));
        return {
          type: isVideo ? 'video' : 'image',
          src,
          poster: isObj ? item.poster : undefined,
          caption: (isObj && item.caption) || ev.shortNote || ev.caption || ev.title
        };
      });

      const collage = document.createElement('div');
      collage.className = `wp-collage ${styleClass}`;

      const createPhotoBtn = (item, pi) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wp-photo-btn';
        btn.style.setProperty('--tilt', `${tilts[(pi + idx) % tilts.length]}deg`);
        btn.style.setProperty('--pi', String(pi));
        btn.setAttribute('aria-label', `Perbesar foto ${ev.title} (${pi + 1}/${lightboxItems.length})`);

        const frame = document.createElement('div');
        frame.className = 'wp-photo-frame';

        if (item.type === 'video') {
          const vid = document.createElement('video');
          vid.src = item.src;
          if (item.poster) vid.poster = item.poster;
          vid.muted = true;
          vid.loop = true;
          vid.playsInline = true;
          vid.preload = 'metadata';
          frame.classList.add('is-loaded');
          frame.appendChild(vid);
        } else {
          const img = document.createElement('img');
          img.src = item.src;
          img.alt = ev.title;
          img.loading = 'lazy';
          img.decoding = 'async';
          const markLoaded = () => frame.classList.add('is-loaded');
          if (img.complete && img.naturalWidth > 0) {
            markLoaded();
          } else {
            img.addEventListener('load', markLoaded, { once: true });
            img.addEventListener('error', markLoaded, { once: true });
          }
          frame.appendChild(img);
        }

        btn.appendChild(frame);
        btn.addEventListener('click', () => openMediaLightbox(ev.title, lightboxItems, pi));
        return btn;
      };

      if (styleClass === 'layout-4-masonry' && lightboxItems.length >= 4) {
        const colA = document.createElement('div');
        colA.className = 'wp-masonry-col col-a';
        colA.appendChild(createPhotoBtn(lightboxItems[0], 0));
        colA.appendChild(createPhotoBtn(lightboxItems[1], 1));

        const colB = document.createElement('div');
        colB.className = 'wp-masonry-col col-b';
        colB.appendChild(createPhotoBtn(lightboxItems[2], 2));
        colB.appendChild(createPhotoBtn(lightboxItems[3], 3));

        collage.appendChild(colA);
        collage.appendChild(colB);
      } else {
        lightboxItems.forEach((item, pi) => {
          collage.appendChild(createPhotoBtn(item, pi));
        });
      }

      card.appendChild(knot);
      card.appendChild(exitAnchor);
      card.appendChild(head);
      card.appendChild(collage);

      if (ev.shortNote) {
        const quote = document.createElement('p');
        quote.className = 'waypoint-quote';
        quote.textContent = `“${ev.shortNote}”`;
        card.appendChild(quote);
      }
      if (ev.caption) {
        const cap = document.createElement('p');
        cap.className = 'waypoint-caption';
        cap.textContent = ev.caption;
        card.appendChild(cap);
      }

      wp.appendChild(card);
      container.appendChild(wp);
    });
  }

  function buildJourneySvgPath(skipScrollSync = false) {
    const wrap = document.getElementById('journeyPathWrap');
    const svg = document.getElementById('journeySvg');
    const basePath = document.getElementById('journeyPathBase');
    const auraPath = document.getElementById('journeyPathAura');
    const glowPath = document.getElementById('journeyPathGlow');
    const sparksLayer = document.getElementById('journeySparksLayer');
    const orb = document.getElementById('journeyTravelerOrb');
    if (!wrap || !svg || !basePath || !glowPath) return;

    const wrapRect = wrap.getBoundingClientRect();
    if (wrapRect.width < 10 || wrapRect.height < 10) return;

    const waypoints = wrap.querySelectorAll('.journey-waypoint');
    if (waypoints.length === 0) return;

    const w = wrapRect.width;
    const h = wrapRect.height;
    const PAD_Y = 20;
    const centerX = w * 0.5;
    svg.setAttribute('viewBox', `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);

    // Start strictly BELOW the MUSIM I checkpoint banner (never above/across text!)
    const firstInterlude = wrap.querySelector('.journey-season-interlude[data-before-idx="0"]');
    let curX = centerX;
    let curY = firstInterlude ? firstInterlude.getBoundingClientRect().bottom - wrapRect.top : 6;
    state.journeyPathStartY = curY;
    let d = `M ${curX.toFixed(1)} ${curY.toFixed(1)}`;
    const sparks = [];

    // 4 subtle asymmetric C1-continuous silk rhythm presets for a more natural flow (zero kinks!)
    const sweepRhythms = [
      [0.46, 0.58],
      [0.32, 0.68],
      [0.64, 0.38],
      [0.54, 0.48]
    ];

    waypoints.forEach((wp, i) => {
      const card = wp.querySelector('.waypoint-card');
      if (!card) return;

      // Season checkpoint interlude: enter top-center & exit bottom-center smoothly
      if (i > 0) {
        const interlude = wrap.querySelector(`.journey-season-interlude[data-before-idx="${i}"]`);
        if (interlude) {
          const iRect = interlude.getBoundingClientRect();
          const interTop = iRect.top - wrapRect.top;
          const interBot = iRect.bottom - wrapRect.top;
          if (interTop > curY + 6) {
            const gapI = interTop - curY;
            d += ` C ${curX.toFixed(1)} ${(curY + gapI * 0.54).toFixed(1)}, ${centerX.toFixed(1)} ${(interTop - gapI * 0.54).toFixed(1)}, ${centerX.toFixed(1)} ${interTop.toFixed(1)}`;
            sparks.push({ x: (curX + centerX) * 0.5, y: curY + gapI * 0.5, kind: 'diamond' });
          }
          d += ` L ${centerX.toFixed(1)} ${interBot.toFixed(1)}`;
          curX = centerX;
          curY = interBot;
        }
      }

      const cRect = card.getBoundingClientRect();
      const cardTop = cRect.top - wrapRect.top;
      const cardBot = cRect.bottom - wrapRect.top;
      const isLeftCard = wp.classList.contains('is-left');

      const corridorMin = isLeftCard ? cRect.right - wrapRect.left + 16 : 12;
      const corridorMax = isLeftCard ? w - 12 : cRect.left - wrapRect.left - 16;
      const sideX = isLeftCard
        ? Math.max(corridorMin, Math.min(corridorMax, cRect.right - wrapRect.left + 22))
        : Math.max(corridorMin, Math.min(corridorMax, cRect.left - wrapRect.left - 22));
      const safeOuter = isLeftCard ? corridorMax - 2 : corridorMin + 2;

      const safeTopY = Math.max(curY + 8, cardTop - PAD_Y);
      const knotY = cardTop + 28;
      const safeBotY = cardBot + PAD_Y;

      // 1. Silky C1-continuous open-sky S-sweep (vertical tangent at both ends = zero elbows!)
      const gap = Math.max(8, safeTopY - curY);
      const [t1, t2] = sweepRhythms[i % sweepRhythms.length];
      d += ` C ${curX.toFixed(1)} ${(curY + gap * t1).toFixed(1)}, ${sideX.toFixed(1)} ${(safeTopY - gap * t2).toFixed(1)}, ${sideX.toFixed(1)} ${safeTopY.toFixed(1)}`;
      sparks.push({ x: (curX + sideX) * 0.5, y: curY + gap * 0.5, kind: i % 2 === 0 ? 'dot' : 'diamond' });

      // 2. Smooth vertical continuation strictly down to the knot
      const entryGap = Math.max(4, knotY - safeTopY);
      d += ` C ${sideX.toFixed(1)} ${(safeTopY + entryGap * 0.5).toFixed(1)}, ${sideX.toFixed(1)} ${(knotY - entryGap * 0.5).toFixed(1)}, ${sideX.toFixed(1)} ${knotY.toFixed(1)}`;

      // 3. Single graceful outward silk bow along the card's exterior corridor (no kinks, never pierces!)
      const bowSpan = Math.max(24, safeBotY - knotY);
      const bowPeakMode = i % 3;
      const c1Frac = bowPeakMode === 0 ? 0.28 : bowPeakMode === 1 ? 0.36 : 0.42;
      const c2Frac = bowPeakMode === 0 ? 0.62 : bowPeakMode === 1 ? 0.68 : 0.74;
      const pull = 0.52 + (i % 3) * 0.16;
      const bowX = sideX + (safeOuter - sideX) * pull;
      d += ` C ${bowX.toFixed(1)} ${(knotY + bowSpan * c1Frac).toFixed(1)}, ${bowX.toFixed(1)} ${(knotY + bowSpan * c2Frac).toFixed(1)}, ${sideX.toFixed(1)} ${safeBotY.toFixed(1)}`;
      sparks.push({
        x: sideX + (bowX - sideX) * 0.75,
        y: knotY + bowSpan * ((c1Frac + c2Frac) * 0.5),
        kind: i % 2 === 0 ? 'diamond' : 'dot'
      });

      curX = sideX;
      curY = safeBotY;
    });

    const endX = centerX;
    const endY = h - 6;
    const endGap = Math.max(8, endY - curY);
    d += ` C ${curX.toFixed(1)} ${(curY + endGap * 0.52).toFixed(1)}, ${endX.toFixed(1)} ${(endY - endGap * 0.52).toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`;

    basePath.setAttribute('d', d);
    if (auraPath) auraPath.setAttribute('d', d);
    glowPath.setAttribute('d', d);

    if (sparksLayer) {
      const SVG_NS = 'http://www.w3.org/2000/svg';
      sparksLayer.textContent = '';
      sparks.forEach((s, si) => {
        const altCls = si % 2 === 1 ? ' spark-alt' : '';
        const halo = document.createElementNS(SVG_NS, 'circle');
        halo.setAttribute('cx', s.x.toFixed(1));
        halo.setAttribute('cy', s.y.toFixed(1));
        halo.setAttribute('r', s.kind === 'diamond' ? '6.5' : '5.2');
        halo.setAttribute('class', 'journey-path-spark-halo');
        sparksLayer.appendChild(halo);

        if (s.kind === 'diamond') {
          const dStar = document.createElementNS(SVG_NS, 'path');
          const r = 4.5;
          const ri = 1.4;
          const cx = s.x;
          const cy = s.y;
          dStar.setAttribute(
            'd',
            `M ${cx.toFixed(1)} ${(cy - r).toFixed(1)} L ${(cx + ri).toFixed(1)} ${(cy - ri).toFixed(1)} L ${(cx + r).toFixed(1)} ${cy.toFixed(1)} L ${(cx + ri).toFixed(1)} ${(cy + ri).toFixed(1)} L ${cx.toFixed(1)} ${(cy + r).toFixed(1)} L ${(cx - ri).toFixed(1)} ${(cy + ri).toFixed(1)} L ${(cx - r).toFixed(1)} ${cy.toFixed(1)} L ${(cx - ri).toFixed(1)} ${(cy - ri).toFixed(1)} Z`
          );
          dStar.setAttribute('class', `journey-path-diamond${altCls}`);
          sparksLayer.appendChild(dStar);
        } else {
          const core = document.createElementNS(SVG_NS, 'circle');
          core.setAttribute('cx', s.x.toFixed(1));
          core.setAttribute('cy', s.y.toFixed(1));
          core.setAttribute('r', '2.1');
          core.setAttribute('class', `journey-path-spark${altCls}`);
          sparksLayer.appendChild(core);
        }
      });
    }

    const totalLen = glowPath.getTotalLength();
    state.journeyPathLen = totalLen;
    const lenStr = `${totalLen.toFixed(1)}`;
    glowPath.style.strokeDasharray = lenStr;
    glowPath.style.strokeDashoffset = lenStr;
    if (auraPath) {
      auraPath.style.strokeDasharray = lenStr;
      auraPath.style.strokeDashoffset = lenStr;
    }

    if (orb && totalLen > 0) {
      const pStart = glowPath.getPointAtLength(0);
      orb.style.transform = `translate3d(${pStart.x.toFixed(1)}px, ${pStart.y.toFixed(1)}px, 0)`;
    }

    if (!skipScrollSync) {
      updateJourneyOnScroll();
    }
  }

  function updateJourneyOnScroll() {
    if (state.currentPhase !== 'phaseClosing') return;

    const section = document.getElementById('journeyPathSection');
    const wrap = document.getElementById('journeyPathWrap');
    const auraPath = document.getElementById('journeyPathAura');
    const glowPath = document.getElementById('journeyPathGlow');
    const orb = document.getElementById('journeyTravelerOrb');
    const hud = document.getElementById('journeyCompassHud');
    const bar = document.getElementById('journeyProgressBar');
    if (!wrap) return;

    if (state.journeyPathLen <= 0) {
      buildJourneySvgPath(true);
    }

    const rect = wrap.getBoundingClientRect();
    const anchorY = window.innerHeight * 0.52;
    const startTop = rect.top + (state.journeyPathStartY || 0);
    const activeHeight = Math.max(1, rect.height - (state.journeyPathStartY || 0));
    const progress = Math.max(0, Math.min(1, (anchorY - startTop) / activeHeight));

    if (bar) {
      bar.style.transform = `scaleX(${progress.toFixed(4)})`;
    }

    if (glowPath && state.journeyPathLen > 0) {
      const drawn = state.journeyPathLen * progress;
      const offsetStr = `${(state.journeyPathLen - drawn).toFixed(1)}`;
      glowPath.style.strokeDashoffset = offsetStr;
      if (auraPath) auraPath.style.strokeDashoffset = offsetStr;
      if (orb) {
        const pt = glowPath.getPointAtLength(drawn);
        orb.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0)`;
      }
    }

    if (hud && section) {
      const sRect = section.getBoundingClientRect();
      const inJourney = sRect.top < window.innerHeight * 0.72 && sRect.bottom > window.innerHeight * 0.25;
      hud.classList.toggle('is-visible', inJourney);
      hud.setAttribute('aria-hidden', inJourney ? 'false' : 'true');
    }

    // Smooth vivid 4-season sky + living CSS particle FX crossfade
    const sky0 = document.getElementById('skyLayer0');
    const sky1 = document.getElementById('skyLayer1');
    const sky2 = document.getElementById('skyLayer2');
    const sky3 = document.getElementById('skyLayer3');
    const fx0 = document.getElementById('skyFx0');
    const fx1 = document.getElementById('skyFx1');
    const fx2 = document.getElementById('skyFx2');
    const fx3 = document.getElementById('skyFx3');
    const peak = 0.92;
    const lerpOp = (p, a, b) => Math.max(0, Math.min(1, (p - a) / (b - a)));

    if (sky0 && sky1 && sky2 && sky3) {
      const w0 = progress < 0.28 ? 1 : 1 - lerpOp(progress, 0.28, 0.44);
      const w1 = progress < 0.2 ? 0 : progress < 0.44 ? lerpOp(progress, 0.2, 0.36) : 1 - lerpOp(progress, 0.48, 0.64);
      const w2 = progress < 0.46 ? 0 : progress < 0.68 ? lerpOp(progress, 0.46, 0.62) : 1 - lerpOp(progress, 0.72, 0.88);
      const w3 = progress < 0.72 ? 0 : lerpOp(progress, 0.72, 0.9);
      sky0.style.opacity = (w0 * peak).toFixed(3);
      sky1.style.opacity = (w1 * peak).toFixed(3);
      sky2.style.opacity = (w2 * peak).toFixed(3);
      sky3.style.opacity = (w3 * peak).toFixed(3);
      if (fx0) fx0.style.opacity = (w0 * 0.85).toFixed(3);
      if (fx1) fx1.style.opacity = (w1 * 0.9).toFixed(3);
      if (fx2) fx2.style.opacity = (w2 * 0.92).toFixed(3);
      if (fx3) fx3.style.opacity = w3.toFixed(3);
      state.midnightSkyWeight = w3;
      if (w3 > 0.02) {
        ensureMidnightStarsRunning();
      }
    }
  }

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
      height = Math.round(window.innerHeight * 0.78);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seedStars();
    };

    resize();
    let resizeTimer = null;
    window.addEventListener('resize', () => {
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

  let journeyWaypointObserver = null;

  function initClosingJourney() {
    buildJourneyWaypoints();
    initMidnightStarsCanvas();

    const wps = document.querySelectorAll('#journeyWaypoints .journey-waypoint');
    const monthLabel = document.getElementById('journeyMonthLabel');
    if (journeyWaypointObserver) {
      journeyWaypointObserver.disconnect();
      journeyWaypointObserver = null;
    }

    if ('IntersectionObserver' in window) {
      journeyWaypointObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const el = entry.target;
            el.classList.add('is-revealed');
            const idx = Number(el.dataset.idx || 0);
            const dateText = (el.dataset.date || '').toUpperCase();
            if (monthLabel && state.currentPhase === 'phaseClosing') {
              monthLabel.textContent = `${getSeasonLabelForIdx(idx)} | ${dateText}`;
            }
          });
        },
        { threshold: 0.14, rootMargin: '0px 0px -8% 0px' }
      );
      wps.forEach((el) => journeyWaypointObserver.observe(el));
    } else {
      wps.forEach((el) => el.classList.add('is-revealed'));
    }

    window.addEventListener(
      'scroll',
      () => {
        if (state.currentPhase !== 'phaseClosing' || state.journeyScrollRAF) return;
        state.journeyScrollRAF = requestAnimationFrame(() => {
          state.journeyScrollRAF = null;
          updateJourneyOnScroll();
        });
      },
      { passive: true }
    );

    let resizeTimer = null;
    const schedulePathRebuild = () => {
      if (state.currentPhase !== 'phaseClosing') return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        buildJourneySvgPath();
      }, 120);
    };

    window.addEventListener('resize', schedulePathRebuild);

    const wrapEl = document.getElementById('journeyPathWrap');
    if (wrapEl && 'ResizeObserver' in window) {
      const ro = new ResizeObserver(schedulePathRebuild);
      ro.observe(wrapEl);
    }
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
    const overlay = document.getElementById('closingTransitionOverlay');
    const camStage = overlay ? overlay.querySelector('.closing-cam-stage') : null;
    const camIcon = document.getElementById('closingCamIcon');
    const flash = document.getElementById('closingShutterFlash');
    const caption = document.getElementById('closingTransCaption');

    if (overlay && hasGSAP && !prefersReducedMotion) {
      overlay.classList.add('is-visible');
      overlay.setAttribute('aria-hidden', 'false');
      gsap.set([overlay, camStage, camIcon, caption, flash], { clearProps: 'all' });
      gsap.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: 0.42, ease: 'power2.out' });
      gsap.fromTo(camIcon, { scale: 0.75, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.48, ease: 'back.out(1.6)' });
      await delay(520);

      // Camera shutter click & warm flash
      SOUND.playSparkle();
      gsap.to(camIcon, { scale: 0.88, duration: 0.1, yoyo: true, repeat: 1 });
      gsap.fromTo(flash, { opacity: 0 }, { opacity: 0.88, duration: 0.14, yoyo: true, repeat: 1, ease: 'power2.out' });
      gsap.fromTo(caption, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.58, delay: 0.12, ease: 'power2.out' });
      await delay(1050);

      // Continuous upward follow-up pan: activate Closing synchronously so SVG measures correctly
      ensurePhaseClosingInit();
      switchPhase('phaseClosing', { skipTransition: true });
      requestAnimationFrame(() => {
        buildJourneySvgPath();
      });
      const closingWrap = document.querySelector('#phaseClosing .closing-container');
      const heroEls = document.querySelectorAll('#phaseClosing .closing-hero > *');
      if (closingWrap) gsap.set(closingWrap, { y: 95, opacity: 0.25 });
      if (heroEls.length) gsap.set(heroEls, { opacity: 0, y: 24 });

      await new Promise((resolve) => {
        const tl = gsap.timeline({ onComplete: resolve });
        if (camStage) tl.to(camStage, { y: -60, opacity: 0, duration: 0.52, ease: 'power2.in' }, 0);
        tl.to(overlay, { yPercent: -100, duration: 0.95, ease: 'power3.inOut' }, 0.08);
        if (closingWrap) tl.to(closingWrap, { y: 0, opacity: 1, duration: 0.95, ease: 'power3.out' }, 0.12);
        if (heroEls.length) {
          tl.to(heroEls, { opacity: 1, y: 0, duration: 0.78, stagger: 0.11, ease: 'power3.out' }, 0.22);
        }
      });

      overlay.classList.remove('is-visible');
      overlay.setAttribute('aria-hidden', 'true');
      gsap.set([overlay, camStage, camIcon, caption, flash, closingWrap], { clearProps: 'all' });
      requestAnimationFrame(() => {
        buildJourneySvgPath();
      });
    } else {
      ensurePhaseClosingInit();
      switchPhase('phaseClosing', { skipTransition: true });
      requestAnimationFrame(() => {
        buildJourneySvgPath();
      });
    }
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

  function stopCreditsAutoRoll() {
    state.creditsRolling = false;
    if (state.creditsRollRAF) {
      cancelAnimationFrame(state.creditsRollRAF);
      state.creditsRollRAF = null;
    }
    const btn = document.getElementById('toggleCreditsRollBtn');
    if (btn) {
      btn.classList.remove('is-rolling');
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = 'Putar Gulungan Kredit';
    }
  }

  function openMemberNoteDialog(divTitle, member) {
    const dlg = document.getElementById('memberNoteDialog');
    if (!dlg || !member) return;
    SOUND.playSparkle();
    stopCreditsAutoRoll();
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
      { src: 'assets/dokum/raker-1.webp', cap: 'Berawal dari satu ruangan penuh mimpi.', orn: 'assets/brand/element-2.webp', tilt: '-1.8deg' },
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
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cinema-member-btn';
        btn.setAttribute('aria-label', `Baca pesan terima kasih untuk ${m.name}`);

        const nameEl = document.createElement('span');
        nameEl.className = 'cinema-member-name';
        nameEl.textContent = m.name;

        const roleEl = document.createElement('span');
        roleEl.className = 'cinema-member-role';
        roleEl.textContent = m.role || m.divLabel || group.title;

        const hintEl = document.createElement('span');
        hintEl.className = 'cinema-member-hint';
        hintEl.textContent = 'Ketuk untuk baca pesan';

        btn.appendChild(nameEl);
        btn.appendChild(roleEl);
        btn.appendChild(hintEl);
        btn.addEventListener('click', () => openMemberNoteDialog(m.divLabel || group.title, m));
        listEl.appendChild(btn);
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

  function initCreditsAutoRoll() {
    const btn = document.getElementById('toggleCreditsRollBtn');
    const section = document.getElementById('closingCreditsSection');
    const noteDlg = document.getElementById('memberNoteDialog');
    const noteClose = document.getElementById('memberNoteClose');

    setupDialogDismiss(noteDlg, noteClose);

    if (!btn || !section) return;

    let creditsCarryPx = 0;

    const pauseOnManual = (e) => {
      if (e && e.target && e.target.closest && e.target.closest('#toggleCreditsRollBtn')) return;
      if (state.creditsRolling) {
        stopCreditsAutoRoll();
        btn.textContent = 'Lanjutkan Gulungan Kredit';
      }
    };

    window.addEventListener('wheel', pauseOnManual, { passive: true });
    window.addEventListener('touchstart', pauseOnManual, { passive: true });

    const stepRoll = (ts) => {
      if (!state.creditsRolling || state.currentPhase !== 'phaseClosing') {
        stopCreditsAutoRoll();
        return;
      }
      const dt = Math.min(0.05, (ts - state.creditsLastTs) / 1000);
      state.creditsLastTs = ts;
      creditsCarryPx += 46 * dt;
      if (creditsCarryPx >= 1) {
        const wholePx = Math.floor(creditsCarryPx);
        creditsCarryPx -= wholePx;
        window.scrollBy(0, wholePx);
      }

      const sectionBottom = section.getBoundingClientRect().bottom;
      if (sectionBottom <= window.innerHeight * 0.65 || window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        stopCreditsAutoRoll();
        return;
      }
      state.creditsRollRAF = requestAnimationFrame(stepRoll);
    };

    btn.addEventListener('click', () => {
      SOUND.playSoftClick();
      if (state.creditsRolling) {
        stopCreditsAutoRoll();
        btn.textContent = 'Lanjutkan Gulungan Kredit';
      } else {
        creditsCarryPx = 0;
        state.creditsRolling = true;
        state.creditsLastTs = performance.now();
        btn.classList.add('is-rolling');
        btn.setAttribute('aria-pressed', 'true');
        btn.textContent = 'Jeda Gulungan Kredit';
        state.creditsRollRAF = requestAnimationFrame(stepRoll);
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

  function renderComments() {
    const listEl = document.getElementById('commentsList');
    if (!listEl) return;
    const comments = loadComments();
    listEl.innerHTML = '';

    comments.forEach((c, idx) => {
      const bubbleKey = `${c.name || 'Anonim'}::${c.text}`;
      const isLiked = Boolean(state.bubbleLikes[bubbleKey]);
      const baseLikes = typeof c.likes === 'number' ? c.likes : 3;
      const displayLikes = baseLikes + (isLiked ? 1 : 0);

      const card = document.createElement('article');
      const toneCls = idx % 3 === 1 ? ' is-warm' : '';
      const sideCls = idx % 2 === 1 ? ' is-right' : '';
      card.className = `bubble-item${sideCls}${toneCls}`;

      const head = document.createElement('div');
      head.className = 'bubble-head';

      const strong = document.createElement('strong');
      strong.className = 'bubble-author';
      strong.textContent = c.name || 'Anonim';

      const heartBtn = document.createElement('button');
      heartBtn.type = 'button';
      heartBtn.className = `bubble-heart-btn${isLiked ? ' is-liked' : ''}`;
      heartBtn.setAttribute('aria-pressed', isLiked ? 'true' : 'false');
      heartBtn.setAttribute('aria-label', 'Kirim reaksi hati');
      heartBtn.textContent = `${isLiked ? '❤️' : '🤍'} ${displayLikes}`;

      heartBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextLiked = !Boolean(state.bubbleLikes[bubbleKey]);
        state.bubbleLikes[bubbleKey] = nextLiked;
        saveBubbleLikes(state.bubbleLikes);

        const nextCount = baseLikes + (nextLiked ? 1 : 0);
        heartBtn.classList.toggle('is-liked', nextLiked);
        heartBtn.setAttribute('aria-pressed', nextLiked ? 'true' : 'false');
        heartBtn.textContent = `${nextLiked ? '❤️' : '🤍'} ${nextCount}`;

        if (nextLiked) {
          SOUND.playSparkle();
          spawnSparkleBurst(e.clientX, e.clientY, 10);
        } else {
          SOUND.playSoftClick();
        }
      });

      const body = document.createElement('p');
      body.className = 'bubble-text';
      body.textContent = c.text;

      head.appendChild(strong);
      head.appendChild(heartBtn);
      card.appendChild(head);
      card.appendChild(body);
      listEl.appendChild(card);
    });
  }

  function initFloatingAutoScroll() {
    const floatBtn = document.getElementById('floatingAutoScrollBtn');
    const heroBtn = document.getElementById('heroStartScrollBtn');
    if (!floatBtn) return;

    const iconEl = floatBtn.querySelector('.fas-icon');
    const labelEl = floatBtn.querySelector('.fas-label');
    let scrolling = false;
    let rafId = 0;
    let lastTs = 0;
    let carryPx = 0;

    const syncUI = (active) => {
      floatBtn.classList.toggle('is-active', active);
      floatBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (iconEl) iconEl.textContent = active ? '❚❚' : '▶';
      if (labelEl) labelEl.textContent = active ? 'Jeda Gulir' : 'Gulir Otomatis';
    };

    const stopAuto = () => {
      if (!scrolling) return;
      scrolling = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      carryPx = 0;
      syncUI(false);
    };

    const step = (ts) => {
      if (!scrolling || state.currentPhase !== 'phaseClosing') {
        stopAuto();
        return;
      }
      if (document.querySelector('dialog[open]')) {
        stopAuto();
        return;
      }
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      carryPx += 54 * dt;
      if (carryPx >= 1) {
        const whole = Math.floor(carryPx);
        carryPx -= whole;
        window.scrollBy(0, whole);
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        stopAuto();
        return;
      }
      rafId = requestAnimationFrame(step);
    };

    const startAuto = () => {
      if (state.creditsRolling && typeof stopCreditsAutoRoll === 'function') {
        stopCreditsAutoRoll();
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      scrolling = true;
      carryPx = 0;
      lastTs = performance.now();
      syncUI(true);
      rafId = requestAnimationFrame(step);
    };

    const pauseOnManual = (e) => {
      if (e && e.target && e.target.closest && (e.target.closest('#floatingAutoScrollBtn') || e.target.closest('#heroStartScrollBtn'))) {
        return;
      }
      if (scrolling) stopAuto();
    };

    window.addEventListener('wheel', pauseOnManual, { passive: true });
    window.addEventListener('touchstart', pauseOnManual, { passive: true });

    floatBtn.addEventListener('click', () => {
      SOUND.playSoftClick();
      if (scrolling) stopAuto();
      else startAuto();
    });

    if (heroBtn) {
      heroBtn.addEventListener('click', (e) => {
        e.preventDefault();
        SOUND.playSoftClick();
        startAuto();
      });
    }
  }

  function initPhaseClosing() {
    state.bubbleLikes = loadBubbleLikes();
    initClosingJourney();
    initFloatingAutoScroll();
    renderClosingCredits();
    initCreditsAutoRoll();
    initClosingGallery();
    renderComments();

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
        const comments = loadComments();
        comments.unshift({ name, text, likes: 1 });
        saveComments(comments);
        renderComments();
        form.reset();
        form.hidden = true;
        if (toggleBtn) {
          toggleBtn.setAttribute('aria-expanded', 'false');
          toggleBtn.textContent = '+ Tulis Pesanmu';
        }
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
