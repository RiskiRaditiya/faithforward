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
        if (ctaEl) gsap.to(ctaEl, { opacity: 0, y: 12, duration: 0.35, ease: 'power2.in' });
        if (paperEl) gsap.to(paperEl, { opacity: 0, y: -20, scale: 1.02, duration: 0.55, ease: 'power2.inOut' });
        triggerLightFlash(380, 860);
        await delay(540);
      } else {
        triggerLightFlash(220, 560);
        await delay(220);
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

  function getAllCabinetStars() {
    if (!DATA || !Array.isArray(DATA.cabinetPosts)) return [];
    const items = [];
    const posts = DATA.cabinetPosts.filter((p) => p && p.type !== 'info');
    CONSTELLATION_DIVISIONS.forEach((div) => {
      const members = [];
      posts.forEach((post) => {
        if (!div.ids.includes(post.id)) return;
        (post.slides || []).forEach((sl) => {
          (sl.members || []).forEach((m) => {
            members.push({
              name: m.name || '',
              role: m.role || post.title,
              message: m.message || 'Terima kasih telah berjuang bersama Kabinet Muharrik 2026.',
              divKey: div.key,
              divLabel: div.key === 'pimpinan' ? 'Pimpinan Utama' : post.title,
              photo: sl.img || post.cover || '',
              focusX: typeof m.x === 'number' ? m.x : 50,
              focusY: typeof m.y === 'number' ? m.y : 30,
              isGold: div.isGold || /ketua|koordinator|kepala/i.test(String(m.role || ''))
            });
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

    if (starIdxEl) starIdxEl.textContent = `PENGGERAK ${String(safeIdx + 1).padStart(2, '0')} / ${constellationMembers.length}`;
    if (divEl) divEl.textContent = m.divLabel;
    if (nameEl) nameEl.textContent = m.name;
    if (roleEl) roleEl.textContent = m.role;
    if (bodyEl) bodyEl.textContent = `“${m.message}”`;
    if (photoEl && m.photo) {
      photoEl.src = m.photo;
      photoEl.alt = m.name;
      photoEl.style.objectPosition = `${m.focusX}% ${m.focusY}%`;
    }
    onMemberChangeCallback(safeIdx);
    SOUND.playSparkle();
    if (!dlg.open) dlg.showModal();
  }

  function prewarmMontageAssets() {
    prewarmClosingSkies();
  }

  function initTimePassage() {
    const phaseEl = document.getElementById('phaseClosing');
    const stage = document.getElementById('passageStage');
    const canvas = document.getElementById('constellationCanvas');
    const preludeEl = document.getElementById('constellationPrelude');
    const preludeText = document.getElementById('constellationPreludeText');
    const storyOverlay = document.getElementById('constellationStoryOverlay');
    const storyQuote = document.getElementById('constellationStoryQuote');
    const divBadge = document.getElementById('constellationDivBadge');
    const hintEl = document.getElementById('constellationHint');
    const toClosingBtn = document.getElementById('constellationToClosingBtn');
    const replayBtn = document.getElementById('replayPassageBtn');
    const noteDlg = document.getElementById('memberNoteDialog');
    const noteClose = document.getElementById('memberNoteClose');
    const notePrev = document.getElementById('memberNotePrev');
    const noteNext = document.getElementById('memberNoteNext');

    prewarmClosingSkies();
    initMidnightStarsCanvas();
    if (!phaseEl || !stage || !canvas) return;

    const ctx = canvas.getContext('2d');
    constellationMembers = getAllCabinetStars();

    // Load official transparent RGBA Muharrik floral & emblem assets (sharp + soft bokeh)
    const flowerOrange = new Image();
    const flowerBlue = new Image();
    const flowerOrangeBlur = new Image();
    const flowerBlueBlur = new Image();
    const muharrikEmblem = new Image();
    flowerOrange.src = 'assets/brand/bungaorangejelas.webp';
    flowerBlue.src = 'assets/brand/bungabirujelas.webp';
    flowerOrangeBlur.src = 'assets/brand/bungaoraneblur.webp';
    flowerBlueBlur.src = 'assets/brand/bungabirublur.webp';
    muharrikEmblem.src = 'assets/brand/logokabinetjelas.webp';

    let width = 0;
    let height = 0;
    let dpr = 1;
    let nodes = [];
    let ripples = [];
    let curtainFlowers = [];
    let emblemCenter = { x: 0, y: 0, radius: 140 };
    let act = 0; // 0: prelude, 1: scattered, 2: fly-in to 4-petal mandala, 3: explore
    let flyProgress = 0;
    let emblemAlpha = 0;
    let skyBloom = 0; // 0 = #050a14 dark, 1 = full Muharrik navy radial glow
    let curtainAlpha = 0;
    let curtainPart = 0; // 0 = framing top & bottom carpet, 1 = parted off-screen
    let activeDivKey = 'all';
    let visitedSet = new Set();
    let rafId = 0;
    let runToken = 0;
    let camera = { x: 0, y: 0, scale: 1 };
    let targetCam = { x: 0, y: 0, scale: 1 };
    let lastTs = 0;

    const typeQuote = (txt, token, speedMs = 34) => new Promise((resolve) => {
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
        if (token !== runToken || state.currentPhase !== 'phaseClosing') { resolve(false); return; }
        if (i < txt.length) {
          storyQuote.textContent += txt[i++];
          if (i % 4 === 0) SOUND.playTypeTick();
          setTimeout(step, speedMs);
        } else {
          resolve(true);
        }
      };
      step();
    });

    // Deterministic "hamparan bunga Muharrik" opening curtain (top & bottom clusters + drifting mid petals)
    const buildCurtainFlowers = () => {
      const items = [];
      const topCount = 13;
      const botCount = 13;
      const maxEdge = Math.max(width, height);
      const baseSz = Math.min(185, Math.max(115, width * 0.34));

      for (let i = 0; i < topCount; i++) {
        const frac = topCount <= 1 ? 0.5 : i / (topCount - 1);
        const layer = i % 3; // 0 back blur, 1 mid sharp, 2 front sharp
        const x = (frac * 1.16 - 0.08) * width + Math.sin(i * 2.1) * 14;
        const y = (layer === 0 ? 0.06 : layer === 1 ? 0.01 : -0.02) * height + Math.cos(i * 1.7) * 28;
        const sz = baseSz * (layer === 0 ? 1.18 : layer === 1 ? 0.94 : 0.78);
        items.push({
          zone: 'top',
          x,
          y,
          size: sz,
          isOrange: i % 2 === 0,
          isBlur: layer === 0,
          rot: (i * 0.75) % (Math.PI * 2),
          spin: (i % 2 === 0 ? 1 : -1) * 0.08,
          driftY: 1.0 + layer * 0.14
        });
      }

      for (let i = 0; i < botCount; i++) {
        const frac = botCount <= 1 ? 0.5 : i / (botCount - 1);
        const layer = i % 3;
        const x = (frac * 1.16 - 0.08) * width + Math.cos(i * 2.3) * 14;
        const y = height - (layer === 0 ? 0.06 : layer === 1 ? 0.01 : -0.02) * height - Math.sin(i * 1.9) * 28;
        const sz = baseSz * (layer === 0 ? 1.2 : layer === 1 ? 0.96 : 0.8);
        items.push({
          zone: 'bottom',
          x,
          y,
          size: sz,
          isOrange: i % 2 === 1,
          isBlur: layer === 0,
          rot: (i * 0.9 + 1.1) % (Math.PI * 2),
          spin: (i % 2 === 0 ? -1 : 1) * 0.075,
          driftY: 1.0 + layer * 0.14
        });
      }

      // 8 drifting mid-screen Muharrik petals for depth during the reveal
      for (let i = 0; i < 8; i++) {
        const x = (0.1 + ((i * 37) % 82) / 100) * width;
        const y = (0.28 + ((i * 23) % 46) / 100) * height;
        items.push({
          zone: i % 2 === 0 ? 'mid-up' : 'mid-down',
          x,
          y,
          size: Math.min(54, Math.max(28, maxEdge * 0.048)),
          isOrange: i % 3 === 0,
          isBlur: i % 2 === 1,
          rot: i * 1.3,
          spin: (i % 2 === 0 ? 1 : -1) * 0.42,
          driftY: 0.72 + (i % 3) * 0.16
        });
      }

      curtainFlowers = items;
    };

    // Symmetrical 4-petal teardrop mandala matching the Muharrik emblem silhouette
    const petalPoint = (cx, cy, baseR, lobeAngle, u) => {
      // u in (0, 1): parametric teardrop petal extending from inner ring outward and curving back
      const theta = u * Math.PI;
      const radial = baseR * (0.48 + 0.56 * Math.pow(Math.sin(theta), 0.78));
      const spread = 0.46 * Math.sin(theta * 2) * (0.52 + 0.48 * Math.sin(theta));
      const ang = lobeAngle + spread;
      return {
        x: cx + Math.cos(ang) * radial,
        y: cy + Math.sin(ang) * radial
      };
    };

    const layoutNodes = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const safeTop = 96;
      const safeBot = 136;
      const availH = Math.max(280, height - safeTop - safeBot);
      const availW = Math.min(width - 28, 460);
      const cx = width * 0.5;
      const cy = safeTop + availH * 0.48;
      const baseR = Math.min(availW, availH) * 0.43;
      emblemCenter = { x: cx, y: cy, radius: baseR };

      const pimpinanMembers = constellationMembers.filter((m) => m.wing === 'core');
      const outerMembers = constellationMembers.filter((m) => m.wing !== 'core');
      // 4 symmetrical lobes: NW (-135 deg), NE (-45 deg), SE (45 deg), SW (135 deg) -> 10, 10, 10, 11
      const lobeAngles = [-Math.PI * 0.75, -Math.PI * 0.25, Math.PI * 0.25, Math.PI * 0.75];
      const lobeCounts = [10, 10, 10, Math.max(1, outerMembers.length - 30)];

      const outerTargets = [];
      let cursor = 0;
      lobeAngles.forEach((lAng, lIdx) => {
        const count = lobeCounts[lIdx];
        for (let k = 0; k < count; k++) {
          if (cursor >= outerMembers.length) break;
          const u = (k + 0.55) / (count + 0.1);
          outerTargets.push(petalPoint(cx, cy, baseR, lAng, u));
          cursor++;
        }
      });

      let pIdx = 0;
      let oIdx = 0;
      nodes = constellationMembers.map((m, idx) => {
        let target = { x: cx, y: cy };
        if (m.wing === 'core') {
          const ang = -Math.PI * 0.5 + (pIdx / Math.max(1, pimpinanMembers.length)) * Math.PI * 2;
          target = {
            x: cx + Math.cos(ang) * (baseR * 0.44),
            y: cy + Math.sin(ang) * (baseR * 0.44)
          };
          pIdx++;
        } else {
          target = outerTargets[oIdx] || { x: cx, y: cy };
          oIdx++;
        }

        const scatterAng = idx * 2.39996;
        const scatterDist = 0.24 + ((idx * 19) % 100) / 280;
        const startX = cx + Math.cos(scatterAng) * width * scatterDist * 0.95;
        const startY = cy + Math.sin(scatterAng) * availH * scatterDist * 0.95;

        return {
          idx,
          ...m,
          startX,
          startY,
          targetX: target.x,
          targetY: target.y,
          x: startX,
          y: startY,
          fadeAlpha: 0,
          spinOffset: Math.random() * Math.PI * 2,
          spinSpeed: (idx % 2 === 0 ? 1 : -1) * (0.22 + (idx % 5) * 0.06),
          pulsePhase: Math.random() * Math.PI * 2
        };
      });

      buildCurtainFlowers();
    };

    const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

    const resetCameraOverview = () => {
      activeDivKey = 'all';
      targetCam = { x: 0, y: 0, scale: 1 };
      if (divBadge) divBadge.textContent = `${nodes.length} PENGGERAK | 8 DIVISI`;
    };

    const zoomToNode = (node) => {
      if (!node) return;
      const scale = 2.05;
      targetCam = {
        x: width * 0.5 - node.targetX * scale,
        y: height * 0.42 - node.targetY * scale,
        scale
      };
    };

    onMemberChangeCallback = (idx) => {
      visitedSet.add(idx);
      const node = nodes[idx];
      if (node) {
        activeDivKey = node.divKey;
        if (divBadge) divBadge.textContent = node.divLabel.toUpperCase();
        ripples.push({ x: node.x, y: node.y, r: 6, alpha: 0.85, gold: node.isGold });
        zoomToNode(node);
      }
      if (act >= 3) {
        if (visitedSet.size === 1) {
          if (hintEl) hintEl.textContent = 'Ketuk 1 kelopak lagi untuk membuka penutupan';
        } else if (visitedSet.size >= 2) {
          if (toClosingBtn) toClosingBtn.hidden = false;
          if (hintEl) hintEl.textContent = 'Ketuk kelopak lain, atau lanjut ke penutupan';
        }
      }
    };

    const drawFloralNode = (n, t, alpha, size) => {
      if (alpha <= 0.02) return;
      const isWarm = n.isGold || visitedSet.has(n.idx);
      const img = isWarm ? flowerOrange : flowerBlue;

      const haloR = size * 0.92;
      const g = ctx.createRadialGradient(n.x, n.y, 1, n.x, n.y, haloR);
      if (isWarm) {
        g.addColorStop(0, `rgba(255, 198, 92, ${(alpha * 0.36).toFixed(3)})`);
        g.addColorStop(1, 'rgba(244, 159, 42, 0)');
      } else {
        g.addColorStop(0, `rgba(138, 200, 255, ${(alpha * 0.30).toFixed(3)})`);
        g.addColorStop(1, 'rgba(106, 169, 233, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(n.x, n.y, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(n.x, n.y);
      ctx.rotate(n.spinOffset + t * n.spinSpeed);
      ctx.globalAlpha = alpha;
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, -size * 0.5, -size * 0.5, size, size);
      } else {
        ctx.fillStyle = isWarm ? '#f49f2a' : '#6aa9e9';
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const drawCurtain = (t) => {
      if (curtainAlpha <= 0.01) return;
      const partDist = height * 0.44 * easeOutCubic(curtainPart);
      const fade = curtainAlpha * (1 - curtainPart * 0.92);
      if (fade <= 0.01) return;

      curtainFlowers.forEach((f) => {
        const img = f.isBlur
          ? (f.isOrange ? flowerOrangeBlur : flowerBlueBlur)
          : (f.isOrange ? flowerOrange : flowerBlue);
        const fallback = f.isOrange ? flowerOrange : flowerBlue;
        const src = (img && img.complete && img.naturalWidth > 0) ? img : fallback;
        if (!src || !src.complete || src.naturalWidth === 0) return;

        let dy = 0;
        if (f.zone === 'top' || f.zone === 'mid-up') dy = -partDist * f.driftY;
        else dy = partDist * f.driftY;

        ctx.save();
        ctx.translate(f.x, f.y + dy);
        ctx.rotate(f.rot + t * f.spin);
        ctx.globalAlpha = fade * (f.isBlur ? 0.72 : 0.95);
        ctx.drawImage(src, -f.size * 0.5, -f.size * 0.5, f.size, f.size);
        ctx.restore();
      });
    };

    const renderFrame = (now) => {
      if (state.currentPhase !== 'phaseClosing' || !phaseEl.classList.contains('is-passage-locked')) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const t = now * 0.001;

      camera.x += (targetCam.x - camera.x) * Math.min(1, dt * 6.5);
      camera.y += (targetCam.y - camera.y) * Math.min(1, dt * 6.5);
      camera.scale += (targetCam.scale - camera.scale) * Math.min(1, dt * 6.5);

      ctx.clearRect(0, 0, width, height);

      // Smooth canvas sky bloom: #050a14 midnight -> full Muharrik navy radial glow
      ctx.fillStyle = '#050a14';
      ctx.fillRect(0, 0, width, height);
      if (skyBloom > 0.005) {
        const bgGrad = ctx.createRadialGradient(
          width * 0.5,
          height * 0.46,
          0,
          width * 0.5,
          height * 0.46,
          Math.max(width, height) * 0.78
        );
        bgGrad.addColorStop(0, `rgba(19, 44, 86, ${(skyBloom * 0.96).toFixed(3)})`);
        bgGrad.addColorStop(0.54, `rgba(9, 23, 49, ${(skyBloom * 0.92).toFixed(3)})`);
        bgGrad.addColorStop(1, `rgba(5, 10, 20, ${skyBloom.toFixed(3)})`);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);
      }

      ctx.save();
      ctx.translate(camera.x, camera.y);
      ctx.scale(camera.scale, camera.scale);

      nodes.forEach((n) => {
        if (act === 1) {
          n.x = n.startX + Math.sin(t * 0.5 + n.pulsePhase) * 6;
          n.y = n.startY + Math.cos(t * 0.42 + n.pulsePhase) * 6;
        } else if (act >= 2) {
          const delayFrac = (n.idx / Math.max(1, nodes.length)) * 0.3;
          const localP = Math.max(0, Math.min(1, (flyProgress - delayFrac) / (1 - delayFrac)));
          const eased = easeInOutCubic(localP);
          const swirl = Math.sin(eased * Math.PI) * 18 * (n.idx % 2 === 0 ? 1 : -1);
          n.x = n.startX + (n.targetX - n.startX) * eased + swirl * Math.cos(t);
          n.y = n.startY + (n.targetY - n.startY) * eased + swirl * Math.sin(t);
        }
      });

      // Draw iconic 4-petal Muharrik guide silhouette, crisp central emblem & title
      if (emblemAlpha > 0.01) {
        const { x: cx, y: cy, radius: r } = emblemCenter;
        const dimFactor = activeDivKey === 'all' ? 1 : 0.48;

        // Soft warm golden glow behind center emblem
        const glowR = r * 0.72;
        const eg = ctx.createRadialGradient(cx, cy, r * 0.06, cx, cy, glowR);
        eg.addColorStop(0, `rgba(255, 208, 120, ${(emblemAlpha * 0.24 * dimFactor).toFixed(3)})`);
        eg.addColorStop(0.5, `rgba(106, 169, 233, ${(emblemAlpha * 0.09 * dimFactor).toFixed(3)})`);
        eg.addColorStop(1, 'rgba(10, 22, 46, 0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
        ctx.fill();

        // 4 delicate translucent curved petal guide arcs outlining the 4-petal silhouette
        const lobeAngles = [-Math.PI * 0.75, -Math.PI * 0.25, Math.PI * 0.25, Math.PI * 0.75];
        ctx.lineWidth = 1.1 / Math.max(1, camera.scale * 0.7);
        lobeAngles.forEach((lAng, lIdx) => {
          ctx.strokeStyle = lIdx % 2 === 0
            ? `rgba(255, 214, 134, ${(emblemAlpha * 0.18 * dimFactor).toFixed(3)})`
            : `rgba(154, 206, 255, ${(emblemAlpha * 0.18 * dimFactor).toFixed(3)})`;
          ctx.beginPath();
          for (let s = 0; s <= 28; s++) {
            const pt = petalPoint(cx, cy, r, lAng, s / 28);
            if (s === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          ctx.stroke();
        });

        // Crisp central Muharrik emblem with gentle breathing
        if (muharrikEmblem.complete && muharrikEmblem.naturalWidth > 0) {
          const embSize = r * 0.56 * (1 + 0.018 * Math.sin(t * 1.1));
          ctx.save();
          ctx.globalAlpha = emblemAlpha * 0.92 * dimFactor;
          ctx.drawImage(muharrikEmblem, cx - embSize * 0.5, cy - embSize * 0.5, embSize, embSize);
          ctx.restore();
        }

        // Crisp emblem title beneath the 4-petal wreath
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = `700 ${Math.round(11 / Math.pow(camera.scale, 0.22))}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = `rgba(255, 212, 128, ${(emblemAlpha * 0.94 * dimFactor).toFixed(3)})`;
        ctx.fillText('K A B I N E T   M U H A R R I K', cx, cy + r * 1.16);
        ctx.font = `600 ${Math.round(9 / Math.pow(camera.scale, 0.22))}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = `rgba(202, 226, 255, ${(emblemAlpha * 0.78 * dimFactor).toFixed(3)})`;
        ctx.fillText('L D K   I M I P   2 0 2 6', cx, cy + r * 1.16 + 15);
        ctx.restore();
      }

      // Draw tap ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += dt * 78;
        rp.alpha -= dt * 1.15;
        if (rp.alpha <= 0) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = rp.gold
          ? `rgba(255, 214, 134, ${rp.alpha.toFixed(3)})`
          : `rgba(164, 212, 255, ${rp.alpha.toFixed(3)})`;
        ctx.lineWidth = 1.5 / Math.max(1, camera.scale * 0.7);
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw all 44 rotating official Muharrik floral nodes
      nodes.forEach((n) => {
        if (n.fadeAlpha <= 0.01) return;
        const focused = activeDivKey === 'all' || activeDivKey === n.divKey;
        const breath = 0.9 + 0.1 * Math.sin(t * 1.8 + n.pulsePhase);
        const baseSz = n.isGold ? 28 : 22;
        const sz = baseSz * (focused ? 1.05 : 0.76) * breath;
        const alpha = n.fadeAlpha * (focused ? 0.96 : 0.24);
        drawFloralNode(n, t, alpha, sz);
      });

      ctx.restore();

      // Opening "hamparan bunga Muharrik" carpet drawn in screen space (zero cost once parted)
      drawCurtain(t);

      rafId = requestAnimationFrame(renderFrame);
    };

    const startLoop = () => {
      if (rafId) return;
      lastTs = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const startAct2 = async (token) => {
      act = 2;
      if (hintEl) hintEl.textContent = 'Menyatukan 44 penggerak menjadi satu barisan...';
      SOUND.playSparkle();
      typeQuote('Lalu satu niat menggerakkan kita menjadi satu barisan.', token, 32);

      const flyStart = performance.now();
      const flyDur = prefersReducedMotion ? 100 : 1950;
      await new Promise((resolve) => {
        const step = (now) => {
          if (token !== runToken) { resolve(); return; }
          flyProgress = Math.min(1, (now - flyStart) / flyDur);
          if (flyProgress < 1) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      });
      if (token !== runToken) return;

      const embStart = performance.now();
      const embDur = prefersReducedMotion ? 100 : 1000;
      await new Promise((resolve) => {
        const step = (now) => {
          if (token !== runToken) { resolve(); return; }
          emblemAlpha = Math.min(1, (now - embStart) / embDur);
          if (emblemAlpha < 1) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      });
      if (token !== runToken) return;

      act = 3;
      if (storyOverlay) storyOverlay.classList.add('is-hidden');
      if (hintEl) hintEl.textContent = 'Ketuk kelopak bunga untuk membaca pesan & foto';
    };

    const animateValue = (durationMs, token, onUpdate) => new Promise((resolve) => {
      if (prefersReducedMotion || durationMs <= 0) {
        onUpdate(1);
        resolve();
        return;
      }
      const start = performance.now();
      const step = (now) => {
        if (token !== runToken) { resolve(); return; }
        const p = Math.min(1, (now - start) / durationMs);
        onUpdate(p);
        if (p < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });

    const runSequence = async () => {
      const token = ++runToken;
      act = 0;
      flyProgress = 0;
      emblemAlpha = 0;
      skyBloom = 0;
      curtainAlpha = 0;
      curtainPart = 0;
      visitedSet.clear();
      ripples = [];
      activeDivKey = 'all';
      camera = { x: 0, y: 0, scale: 1 };
      targetCam = { x: 0, y: 0, scale: 1 };
      layoutNodes();
      startLoop();

      if (toClosingBtn) toClosingBtn.hidden = true;
      if (storyOverlay) storyOverlay.classList.add('is-hidden');
      if (preludeEl) preludeEl.classList.remove('is-hidden');
      if (hintEl) hintEl.textContent = '';

      const preludeLines = [
        'Satu tahun berlalu lebih cepat dari yang kita kira.',
        'Dan ini semua penggerak di balik setiap langkahnya.'
      ];
      if (preludeText) {
        for (let i = 0; i < preludeLines.length; i++) {
          if (token !== runToken) return;
          preludeText.textContent = preludeLines[i];
          preludeText.classList.add('is-visible');
          await delay(prefersReducedMotion ? 400 : 1950);
          if (token !== runToken) return;
          preludeText.classList.remove('is-visible');
          await delay(prefersReducedMotion ? 100 : 480);
        }
      }
      if (preludeEl) preludeEl.classList.add('is-hidden');

      // Phase A: "Hamparan bunga Muharrik" blooms in while deep navy sky wakes up
      await animateValue(650, token, (p) => {
        curtainAlpha = easeOutCubic(p);
        skyBloom = 0.55 * easeInOutCubic(p);
      });
      if (token !== runToken) return;

      // Start scattering Act 1 nodes behind the parting floral carpet
      act = 1;
      nodes.forEach((n, idx) => {
        setTimeout(() => {
          if (token !== runToken) return;
          const fadeStart = performance.now();
          const fade = (now) => {
            if (token !== runToken) return;
            n.fadeAlpha = Math.min(1, (now - fadeStart) / 620);
            if (n.fadeAlpha < 1) requestAnimationFrame(fade);
          };
          requestAnimationFrame(fade);
        }, prefersReducedMotion ? 0 : idx * 32);
      });

      // Phase B: Top & bottom floral carpet glides apart, revealing the 44 Muharrik petals
      await animateValue(1150, token, (p) => {
        curtainPart = p;
        skyBloom = 0.55 + 0.45 * easeOutCubic(p);
      });
      if (token !== runToken) return;
      curtainAlpha = 0;
      skyBloom = 1;

      if (hintEl) hintEl.textContent = 'Ketuk layar untuk menyatukan langkah';
      typeQuote('Awalnya, kita hanyalah 45 langkah yang berjalan sendiri-sendiri.', token, 34);
    };

    const goToClosingScroll = () => {
      runToken += 1;
      stopLoop();
      state.passageCompleted = true;
      stage.classList.add('is-exiting');
      SOUND.playSoftClick();
      setTimeout(() => {
        stage.hidden = true;
        stage.classList.remove('is-exiting');
        phaseEl.classList.remove('is-passage-locked');
        applySkyForProgress(1);
        window.scrollTo({ top: 0, behavior: 'instant' });
        ensureClosingScrollBuilt();
      }, prefersReducedMotion ? 0 : 420);
    };

    canvas.addEventListener('click', (e) => {
      if (act === 1) {
        startAct2(runToken);
        return;
      }
      if (act !== 3) return;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const wx = (sx - camera.x) / camera.scale;
      const wy = (sy - camera.y) / camera.scale;

      let best = null;
      let bestDist = 28 / Math.max(1, camera.scale * 0.55);
      nodes.forEach((n) => {
        const d = Math.hypot(n.x - wx, n.y - wy);
        if (d < bestDist) {
          bestDist = d;
          best = n;
        }
      });

      if (best) {
        openMemberNoteByIndex(best.idx);
      } else {
        ripples.push({ x: wx, y: wy, r: 4, alpha: 0.4, gold: false });
      }
    });

    setupDialogDismiss(noteDlg, noteClose);
    if (noteDlg) {
      notePrev && notePrev.setAttribute('aria-label', 'Penggerak sebelumnya');
      noteNext && noteNext.setAttribute('aria-label', 'Penggerak selanjutnya');
      noteDlg.addEventListener('close', () => {
        resetCameraOverview();
      });
    }
    if (notePrev) {
      notePrev.addEventListener('click', () => openMemberNoteByIndex(activeMemberIdx - 1));
    }
    if (noteNext) {
      noteNext.addEventListener('click', () => openMemberNoteByIndex(activeMemberIdx + 1));
    }

    if (toClosingBtn) toClosingBtn.addEventListener('click', (e) => { e.stopPropagation(); goToClosingScroll(); });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      if (!phaseEl.classList.contains('is-passage-locked')) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const prevAct = act;
        const prevFly = flyProgress;
        const prevEmb = emblemAlpha;
        layoutNodes();
        act = prevAct;
        flyProgress = prevFly;
        emblemAlpha = prevEmb;
        if (prevAct >= 1) nodes.forEach((n) => { n.fadeAlpha = 1; });
      }, 160);
    });

    resetPassageToStart = () => {
      stage.hidden = false;
      stage.classList.remove('is-exiting');
      phaseEl.classList.add('is-passage-locked');
      window.scrollTo({ top: 0, behavior: 'instant' });
      runSequence();
    };

    if (replayBtn) {
      replayBtn.addEventListener('click', () => {
        SOUND.playSoftClick();
        if (typeof stopCreditsAutoRoll === 'function') stopCreditsAutoRoll();
        resetPassageToStart();
      });
    }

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

  function stopCreditsAutoRoll() {
    state.creditsRolling = false;
    if (state.creditsRollRAF) {
      cancelAnimationFrame(state.creditsRollRAF);
      state.creditsRollRAF = null;
    }
    const btn = document.getElementById('toggleCreditsRollBtn');
    if (btn) {
      btn.classList.remove('is-rolling');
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

  let closingScrollBuilt = false;
  function ensureClosingScrollBuilt() {
    if (closingScrollBuilt) return;
    closingScrollBuilt = true;
    state.bubbleLikes = loadBubbleLikes();
    initFloatingAutoScroll();
    renderClosingCredits();
    initCreditsAutoRoll();
    initClosingGallery();
    renderComments();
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
