/**
 * Main Application Logic for IMIP Wrapped 2026 | Kabinet Muharrik (V9)
 * Features: Venom ink-spread opening, cumulative-angle 3D envelope + SPM letter,
 * anti-flicker room-framed Detective Corkboard Mading, 3-stage Phone OS IG splash,
 * invisible full-body IG hitboxes, and bespoke Spotify/YouTube Recap Wrapped.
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
    filmRunning: false,
    activeDept: null,
    activeSlideIdx: 0,
    likedDepts: {},
    igOpenedDepts: new Set(),
    activeMemberKey: '',
    likedMembers: {},
    wrappedIdx: 0,
    wrappedTimerRAF: null,
    wrappedElapsed: 0,
    wrappedLastTick: 0,
    wrappedPaused: false,
    wrappedRenderToken: 0,
    closingGalleryTab: 'lucu',
    lightboxCatIdx: 0,
    lightboxItemIdx: 0,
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

  function collectAllAssetUrls() {
    const urls = [];
    const seen = new Set();
    const isVideoSrc = (src) => /\.(mp4|webm|mov)(\?.*)?$/i.test(String(src || ''));
    const addUrl = (src) => {
      if (!src || typeof src !== 'string') return;
      const clean = src.trim();
      if (!clean || isVideoSrc(clean) || seen.has(clean)) return;
      seen.add(clean);
      urls.push(clean);
    };

    const coreBrandAssets = [
      'assets/brand/mading-studio-room.jpg',
      'assets/brand/imip-logo.png',
      'assets/brand/logokabinetjelas.png',
      'assets/brand/logo-polimedia.png',
      'assets/brand/stempel-ldk-imip.png',
      'assets/brand/ttd-hafiz.png',
      'assets/brand/watermark-muharrik.png'
    ];
    coreBrandAssets.forEach(addUrl);

    if (DATA && Array.isArray(DATA.timelineEvents)) {
      DATA.timelineEvents.forEach((ev) => {
        if (!ev || !Array.isArray(ev.photos)) return;
        ev.photos.forEach((item) => {
          if (item && typeof item === 'object') {
            addUrl(item.poster);
            addUrl(item.src);
          } else {
            addUrl(item);
          }
        });
      });
    }

    if (DATA && Array.isArray(DATA.cabinetPosts)) {
      DATA.cabinetPosts.forEach((post) => {
        if (!post) return;
        addUrl(post.cover);
        if (Array.isArray(post.slides)) {
          post.slides.forEach((s) => addUrl(s && (s.img || s.src)));
        }
      });
    }

    if (DATA && Array.isArray(DATA.closingGallery)) {
      DATA.closingGallery.forEach((cat) => {
        if (!cat || !Array.isArray(cat.items)) return;
        cat.items.forEach((item) => {
          if (!item) return;
          addUrl(item.poster);
          addUrl(item.src);
        });
      });
    }

    if (DATA && DATA.wrapped && Array.isArray(DATA.wrapped.slides)) {
      DATA.wrapped.slides.forEach((slide) => {
        if (!slide) return;
        addUrl(slide.backdropImg);
        addUrl(slide.frameImg);
        if (Array.isArray(slide.frameImgs)) {
          slide.frameImgs.forEach(addUrl);
        }
      });
    }

    return urls;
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

  async function startGlobalAssetPreload() {
    const urls = collectAllAssetUrls();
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
    }, 7000);

    let cursor = 0;
    const concurrency = Math.min(6, urls.length);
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

    function tick() {
      if (state.currentPhase === 'phaseFilm' && bursts.length === 0) {
        requestAnimationFrame(tick);
        return;
      }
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
        if (paperEl) gsap.to(paperEl, { opacity: 0, y: -24, scale: 1.04, duration: 0.65, ease: 'power2.inOut' });
        triggerLightFlash(420, 950);
        await delay(320);
        buildMemoryBoard();
        await delay(300);
      } else {
        triggerLightFlash(240, 620);
        buildMemoryBoard();
        await delay(240);
      }
      startMotionFilm();
      if (paperEl) gsap.set(paperEl, { clearProps: 'opacity,y,scale' });
      if (ctaEl) gsap.set(ctaEl, { clearProps: 'opacity,y' });
    });
  }

  /* ---------------------------------------------------------
     PHASE 3: GIANT MEMORY PHOTO BOARD CAMERA WALKTHROUGH
     --------------------------------------------------------- */
  function buildMemoryBoard() {
    const clustersWrap = document.getElementById('memoryClusters');
    const decoWrap = document.getElementById('memoryDeco');
    const svgEl = document.getElementById('memoryThreadSvg');
    if (!clustersWrap || !svgEl) return;

    const events = DATA.timelineEvents;
    const BS = 0.8105;
    clustersWrap.innerHTML = '';

    // 1. Build crimson detective yarn + 10 cross-webbing links across native 1784x1444 board
    let pathD = '';
    events.forEach((ev, idx) => {
      const ex = (ev.bx * BS).toFixed(1);
      const ey = (ev.by * BS).toFixed(1);
      if (idx === 0) {
        pathD += `M ${ex} ${ey}`;
      } else {
        const prev = events[idx - 1];
        const midX = (((prev.bx + ev.bx) / 2) * BS).toFixed(1);
        const midY = (((prev.by + ev.by) / 2 + (idx % 2 === 0 ? -42 : 42)) * BS).toFixed(1);
        pathD += ` Q ${midX} ${midY}, ${ex} ${ey}`;
      }
    });

    const crossLinks = [
      [0, 6],
      [1, 7],
      [2, 9],
      [3, 11],
      [4, 13],
      [5, 12],
      [6, 9],
      [8, 13],
      [10, 14],
      [11, 12]
    ];
    let crossD = '';
    crossLinks.forEach(([a, b]) => {
      if (events[a] && events[b]) {
        crossD += `M ${(events[a].bx * BS).toFixed(1)} ${(events[a].by * BS).toFixed(1)} L ${(events[b].bx * BS).toFixed(1)} ${(events[b].by * BS).toFixed(1)} `;
      }
    });

    svgEl.innerHTML = `
      <path d="${crossD}" fill="none" stroke="rgba(122, 34, 24, 0.34)" stroke-width="1.3" stroke-dasharray="7 6" stroke-linecap="round"/>
      <path d="${pathD}" transform="translate(0, 2.5)" fill="none" stroke="rgba(22, 10, 4, 0.42)" stroke-width="3.6" stroke-linecap="round"/>
      <path d="${pathD}" fill="none" stroke="#96241b" stroke-width="2.0" stroke-linecap="round"/>
    `;

    // 2. Pin rich Mading collage layers with strict geometric clearance (ZERO overlap under any cluster!)
    if (decoWrap) {
      decoWrap.innerHTML = '';

      const isClearOfClusters = (x, y, padX, padY) => {
        if (Math.abs(x - 1100) < 300 && y < 140) return false;
        return !events.some((ev) => Math.abs(x - ev.bx) < padX && Math.abs(y - ev.by) < padY);
      };

      const bgPhotos = [
        { src: 'assets/dokum/raker-2.jpg', x: 695, y: 185, rot: -11 },
        { src: 'assets/dokum/halal-bihalal-2.jpg', x: 1650, y: 175, rot: -7 },
        { src: 'assets/dokum/ukm-day-2.jpg', x: 1175, y: 365, rot: -9 },
        { src: 'assets/dokum/open-house-2.jpg', x: 1118, y: 675, rot: 11 },
        { src: 'assets/dokum/rihlah-2.jpg', x: 1965, y: 1320, rot: -10 },
        { src: 'assets/dokum/stuban-ikmi-2.jpg', x: 205, y: 1335, rot: 8 }
      ];
      const bgPhotoList = isLiteDevice ? [] : bgPhotos;
      bgPhotoList.forEach((bp) => {
        if (!isClearOfClusters(bp.x, bp.y, 230, 220)) return;
        const el = document.createElement('div');
        el.className = 'mading-bg-photo';
        el.style.left = `${(bp.x * BS).toFixed(1)}px`;
        el.style.top = `${(bp.y * BS).toFixed(1)}px`;
        el.style.transform = `translate(-50%, -50%) rotate(${bp.rot}deg)`;
        el.innerHTML = `<img src="${bp.src}" alt="" decoding="async">`;
        decoWrap.appendChild(el);
      });

      const archiveProps = [
        { type: 'calendar', title: 'AGENDA UTAMA & TIMELINE', x: 695, y: 375, rot: -3.5 },
        { type: 'folder', title: 'DOKUMEN PROKER', x: 1650, y: 365, rot: 4.5 },
        { type: 'sticky-urgent', title: 'URGENT', x: 605, y: 870, rot: -4 },
        { type: 'table-absensi', title: 'ABSENSI & KADERISASI', x: 1105, y: 1065, rot: 2.5 },
        { type: 'chart', title: 'GRAFIK PARTISIPASI', x: 205, y: 1525, rot: -3.5 },
        { type: 'blueprint', title: 'DENAH ACARA', x: 1965, y: 1510, rot: 3 }
      ];
      archiveProps.forEach((ap) => {
        if (!isClearOfClusters(ap.x, ap.y, 232, 225)) return;
        const el = document.createElement('div');
        el.style.left = `${(ap.x * BS).toFixed(1)}px`;
        el.style.top = `${(ap.y * BS).toFixed(1)}px`;
        el.style.transform = `translate(-50%, -50%) rotate(${ap.rot}deg)`;

        if (ap.type === 'calendar') {
          el.className = 'mading-archive-card variant-calendar';
          const days = Array.from({ length: 28 }, (_, di) => {
            const d = di + 1;
            const red = d === 5 || d === 11 || d === 24 ? ' class="is-red"' : '';
            return `<span${red}>${d}</span>`;
          }).join('');
          el.innerHTML = `<span class="archive-cal-title">${ap.title}</span><div class="archive-cal-grid">${days}</div>`;
        } else if (ap.type === 'folder') {
          el.className = 'mading-archive-card variant-folder';
          el.innerHTML = `<div class="archive-folder-box">${ap.title}</div>`;
        } else if (ap.type === 'sticky-urgent') {
          el.className = 'mading-archive-card variant-sticky';
          el.innerHTML = `<span class="archive-sticky-head">${ap.title}</span><div class="archive-note-list">Finalisasi rundown<br>Koordinasi PJ acara<br>Rekap konsumsi</div>`;
        } else if (ap.type === 'table-absensi') {
          el.className = 'mading-archive-card variant-table';
          el.innerHTML = `<span class="archive-doc-title">${ap.title}</span><div class="archive-table-rows"><div class="archive-table-row"><span>Raker IMIP</span><span>Hadir 45/45</span></div><div class="archive-table-row"><span>Dauroh</span><span>Hadir 42/45</span></div><div class="archive-table-row"><span>MABIT</span><span>Hadir 40/45</span></div></div>`;
        } else if (ap.type === 'chart') {
          el.className = 'mading-archive-card variant-chart';
          el.innerHTML = `<span class="archive-doc-title">${ap.title}</span><div class="archive-bars"><span style="height:45%"></span><span style="height:72%"></span><span style="height:58%"></span><span style="height:88%"></span><span style="height:96%"></span></div>`;
        } else {
          el.className = 'mading-archive-card variant-blueprint';
          el.innerHTML = `<span class="archive-doc-title">${ap.title}</span><div class="archive-blueprint-box"><span></span><span></span></div>`;
        }
        decoWrap.appendChild(el);
      });

      const decoItems = [
        { type: 'img', src: 'assets/brand/bungaorangejelas.png', x: 1175, y: 210, w: 58, rot: -12, op: 0.48 },
        { type: 'img', src: 'assets/brand/bungabirujelas.png', x: 120, y: 680, w: 56, rot: 14, op: 0.46 },
        { type: 'tag', text: '“Satu langkah kecil tetap berarti.”', x: 1160, y: 485, rot: -2.0 },
        { type: 'tag', text: '“Rumah ini hangat karena kita saling jaga.”', x: 1625, y: 865, rot: 2.2 },
        { type: 'tag', text: '“Lelahnya sementara, ukhuwahnya selamanya.”', x: 790, y: 1260, rot: -1.8 },
        { type: 'img', src: 'assets/brand/logokabinetjelas.png', x: 205, y: 1665, w: 56, rot: -6, op: 0.56 },
        { type: 'tag', text: '“Muharrik 2026 tetap menyala.”', x: 1120, y: 1660, rot: 1.8 }
      ];
      decoItems.forEach((d) => {
        const padX = d.type === 'tag' ? 185 : 215;
        const padY = d.type === 'tag' ? 175 : 205;
        if (!isClearOfClusters(d.x, d.y, padX, padY)) return;
        const el = document.createElement('div');
        el.className = 'mading-deco-item';
        el.style.left = `${(d.x * BS).toFixed(1)}px`;
        el.style.top = `${(d.y * BS).toFixed(1)}px`;
        if (d.type === 'img') {
          el.style.width = `${Math.round(d.w * BS)}px`;
          el.style.opacity = String(d.op);
          el.style.transform = `translate(-50%, -50%) rotate(${d.rot}deg)`;
          el.innerHTML = `<img src="${d.src}" alt="" decoding="async">`;
        } else {
          el.style.transform = `translate(-50%, -50%) rotate(${d.rot}deg)`;
          el.innerHTML = `<div class="mading-deco-tag">${d.text}</div>`;
        }
        decoWrap.appendChild(el);
      });
    }

    // 3. Place all 15 main clusters cleanly on the native 1784x1444 Corkboard
    const tilts = [-4.2, 3.0, -2.2, 3.8];
    const clusterStyleOrder = [
      'style-dossier', 'style-ledger', 'style-blueprint', 'style-dossier',
      'style-blueprint', 'style-dossier', 'style-ledger', 'style-blueprint',
      'style-ledger', 'style-blueprint', 'style-dossier', 'style-ledger',
      'style-dossier', 'style-ledger', 'style-blueprint'
    ];
    events.forEach((ev, idx) => {
      const cluster = document.createElement('div');
      const styleCls = clusterStyleOrder[idx % clusterStyleOrder.length];
      cluster.className = styleCls ? `board-cluster ${styleCls}` : 'board-cluster';
      cluster.id = `boardCluster${idx}`;
      cluster.style.left = `${(ev.bx * BS).toFixed(1)}px`;
      cluster.style.top = `${(ev.by * BS).toFixed(1)}px`;

      const photosHTML = ev.photos
        .map((item, pi) => {
          const rot = tilts[pi % tilts.length] * (idx % 2 === 0 ? 1 : -1);
          const isObj = item && typeof item === 'object';
          const src = isObj ? item.src : item;
          const isVideo = (isObj && item.type === 'video') || /\.(mp4|webm|mov)(\?.*)?$/i.test(String(src || ''));
          const posterAttr = isObj && item.poster ? ` poster="${item.poster}"` : '';
          const mediaTag = isVideo
            ? `<video src="${src}"${posterAttr} autoplay muted loop playsinline preload="metadata"></video>`
            : `<img src="${src}" alt="${ev.title}" decoding="async">`;
          return `
            <div class="board-polaroid" style="transform: rotate(${rot}deg)">
              <span class="board-pin"></span>
              <div class="board-polaroid-frame">
                ${mediaTag}
              </div>
            </div>
          `;
        })
        .join('');

      const propTemplates = [
        (ev, idx) => `<div class="cluster-prop prop-stamp pos-tr">ARSIP #${String(idx + 1).padStart(2, '0')}</div>`,
        () => `<div class="cluster-prop prop-sticky pos-tr"><strong>HIGHLIGHT</strong><span>2026</span></div>`,
        () => `<div class="cluster-prop prop-tab pos-tl">DOKUMEN PROKER</div>`,
        (ev) => `<div class="cluster-prop prop-cal pos-tr"><span>${ev.dateLabel}</span></div>`,
        () => `<div class="cluster-prop prop-sticky is-mint pos-tl"><strong>TARGET</strong><span>Tercapai</span></div>`
      ];
      const clusterPropHTML = propTemplates[idx % propTemplates.length](ev, idx);

      cluster.innerHTML = `
        <div class="cluster-header">
          <span class="cluster-date">${ev.dateLabel}</span>
          <h3 class="cluster-title">${ev.title}</h3>
        </div>
        ${clusterPropHTML}
        <div class="cluster-photos count-${ev.photos.length}">${photosHTML}</div>
        <div class="cluster-note" id="clusterNote${idx}">${ev.shortNote || ev.caption}</div>
      `;

      clustersWrap.appendChild(cluster);
    });
  }

  async function startMotionFilm() {
    if (state.filmRunning) return;
    state.filmRunning = true;

    const bridge = document.getElementById('filmEndBridge');
    bridge.classList.remove('is-visible');
    bridge.setAttribute('aria-hidden', 'true');

    document.body.classList.add('film-locked');
    switchPhase('phaseFilm', { skipTransition: true });

    const clustersEl = document.getElementById('memoryClusters');
    if (!clustersEl || clustersEl.children.length === 0) {
      buildMemoryBoard();
    }

    const events = DATA.timelineEvents;
    const perEventMs = 5200;
    const introMs = 3000;
    const headerMs = 2300;
    const finaleMs = 7800;
    const totalMs = introMs + headerMs + events.length * perEventMs + finaleMs;

    const progressBar = document.getElementById('filmProgressBar');
    const counterEl = document.getElementById('filmCounter');
    const filmHud = document.querySelector('#phaseFilm .film-hud');
    const viewport = document.getElementById('memoryViewport');
    const world = document.getElementById('memoryWorld');

    if (viewport) viewport.style.visibility = '';
    if (filmHud) {
      if (hasGSAP) gsap.killTweensOf(filmHud);
      filmHud.style.opacity = '1';
      filmHud.style.visibility = 'visible';
    }
    if (counterEl) {
      counterEl.textContent = `00 / ${String(events.length).padStart(2, '0')}`;
    }

    if (hasGSAP && !prefersReducedMotion) {
      gsap.set(progressBar, { scaleX: 0 });
      gsap.to(progressBar, { scaleX: 1, duration: totalMs / 1000, ease: 'none', force3D: true });
    } else {
      progressBar.style.transform = 'scaleX(1)';
    }

    const vw = viewport.clientWidth || window.innerWidth;
    const vh = viewport.clientHeight || window.innerHeight;
    const isMobile = vw < 680;

    // Photographed Studio Room world (2400x3838 strictly under 4096px mobile GPU limit) + native Corkboard (1784x1444 at 308,1207)
    const WORLD_W = 2400;
    const WORLD_H = 3838;
    const BOARD_X = 308;
    const BOARD_Y = 1207;
    const BOARD_SCALE = 0.8105;
    const toWorldX = (bx) => BOARD_X + bx * BOARD_SCALE;
    const toWorldY = (by) => BOARD_Y + by * BOARD_SCALE;
    const overviewScale = vh > vw
      ? Math.min(vw / WORLD_W, (vh - 16) / WORLD_H)
      : Math.min((vw - 16) / WORLD_W, (vh - 16) / WORLD_H);
    const ox = (vw - WORLD_W * overviewScale) / 2;
    const oy = (vh - WORLD_H * overviewScale) / 2;

    if (hasGSAP && !prefersReducedMotion) {
      gsap.set(world, { x: ox, y: oy, scale: overviewScale, opacity: 0, rotation: 0, force3D: true });
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const introStart = performance.now();
      const roomImg = document.querySelector('#memoryWorld .memory-room-bg');
      if (roomImg && roomImg.decode) {
        await Promise.race([roomImg.decode().catch(() => {}), delay(1000)]);
      }
      gsap.to(world, { opacity: 1, duration: 1.25, ease: 'power2.out' });
      const earlyClusterImgs = Array.from(document.querySelectorAll('#boardCluster0 img, #boardCluster1 img, #boardCluster6 img, #boardCluster7 img'));
      earlyClusterImgs.forEach((img) => {
        if (img.decode) img.decode().catch(() => {});
      });
      const elapsedIntro = performance.now() - introStart;
      if (introMs > elapsedIntro) {
        await delay(introMs - elapsedIntro);
      }
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      if (!state.filmRunning) return;

      // Smooth initial glide into Mading Board Title Header before Proker #1
      const headerZoom = isMobile ? Math.min(1.06, (vw - 24) / 316) : 1.32;
      const hx = vw / 2 - toWorldX(1100) * headerZoom;
      const hy = vh * 0.44 - toWorldY(58) * headerZoom;
      gsap.to(world, {
        x: hx,
        y: hy,
        scale: headerZoom,
        duration: 2.1,
        ease: 'power1.inOut',
        force3D: true
      });
      await delay(headerMs);
    } else {
      world.style.transform = `translate(${ox}px, ${oy}px) scale(${overviewScale})`;
    }

    for (let i = 0; i < events.length; i++) {
      if (!state.filmRunning) return;
      const ev = events[i];

      counterEl.textContent = `${String(i + 1).padStart(2, '0')} / ${String(events.length).padStart(2, '0')}`;

      const zoom = isMobile ? Math.min(1.24, (vw - 24) / 242) : 1.48;
      const targetX = vw / 2 - toWorldX(ev.bx) * zoom;
      const targetY = vh * 0.48 - toWorldY(ev.by) * zoom;

      if (hasGSAP && !prefersReducedMotion) {
        gsap.to(world, {
          x: targetX,
          y: targetY,
          scale: zoom,
          duration: i === 0 ? 1.85 : 2.0,
          ease: i === 0 ? 'sine.inOut' : 'power2.inOut',
          force3D: true
        });
      } else {
        world.style.transform = `translate(${targetX}px, ${targetY}px) scale(${zoom})`;
      }

      await delay(perEventMs);
    }

    // Grand Finale Zoom-Out: hide top HUD bar cleanly and show the entire room-framed Corkboard
    if (filmHud) {
      if (hasGSAP && !prefersReducedMotion) {
        gsap.to(filmHud, {
          opacity: 0,
          duration: 0.65,
          ease: 'power2.out',
          onComplete: () => {
            filmHud.style.visibility = 'hidden';
          }
        });
      } else {
        filmHud.style.opacity = '0';
        filmHud.style.visibility = 'hidden';
      }
    }
    if (hasGSAP && !prefersReducedMotion) {
      await new Promise((resolve) => {
        gsap.to(world, {
          x: ox,
          y: oy,
          scale: overviewScale,
          duration: 2.9,
          ease: 'sine.inOut',
          force3D: true,
          onComplete: resolve
        });
      });
      await delay(1400);
      document.body.classList.remove('film-locked');
      world.style.willChange = 'auto';
      world.style.transform = `translate(${ox}px, ${oy}px) scale(${overviewScale})`;
      await new Promise((res) => requestAnimationFrame(res));
    } else {
      await delay(Math.max(1200, finaleMs));
    }
    state.filmRunning = false;

    const bridgeCard = bridge.querySelector('.bridge-card');
    const bridgeEls = bridge.querySelectorAll('.bridge-el');
    if (hasGSAP && !prefersReducedMotion) {
      gsap.set(bridge, { opacity: 0 });
      if (bridgeCard) gsap.set(bridgeCard, { opacity: 0, y: 18 });
      gsap.set(bridgeEls, { opacity: 0, y: 12 });
      bridge.classList.add('is-visible');
      bridge.setAttribute('aria-hidden', 'false');
      await new Promise((res) => requestAnimationFrame(res));
      const tl = gsap.timeline();
      tl.to(bridge, { opacity: 1, duration: 0.55, ease: 'power2.out' });
      if (bridgeCard) {
        tl.to(bridgeCard, { opacity: 1, y: 0, duration: 0.65, ease: 'power3.out' }, 0.12);
      }
      tl.to(bridgeEls, { opacity: 1, y: 0, duration: 0.55, stagger: 0.14, ease: 'power3.out' }, 0.24);
    } else {
      bridge.style.opacity = '1';
      if (bridgeCard) {
        bridgeCard.style.opacity = '1';
        bridgeCard.style.transform = 'none';
      }
      bridge.classList.add('is-visible');
      bridge.setAttribute('aria-hidden', 'false');
    }
  }

  function initPhaseFilm() {
    const filmEl = document.getElementById('phaseFilm');

    // Interactive golden sparkles on touch without pausing camera
    filmEl.addEventListener('pointerdown', (e) => {
      if (!state.filmRunning) return;
      spawnSparkleBurst(e.clientX, e.clientY, 14);
    });

    document.getElementById('btnToInstagram').addEventListener('click', async () => {
      SOUND.playSparkle();

      const bridge = document.getElementById('filmEndBridge');
      const phoneOverlay = document.getElementById('phoneBootOverlay');
      const phoneFrame = document.getElementById('phoneBootFrame');
      const phoneLock = document.getElementById('phoneLockView');
      const phoneThumb = document.getElementById('phoneSwipeThumb');
      const phoneHome = document.getElementById('phoneHomeView');
      const phoneHomeTrack = document.getElementById('phoneHomeTrack');
      const phoneDot1 = document.getElementById('phoneDot1');
      const phoneDot2 = document.getElementById('phoneDot2');
      const phoneSplash = document.getElementById('phoneSplashView');
      const phoneSplashLogo = document.getElementById('phoneSplashIgLogo');
      const phoneSplashBrand = document.getElementById('phoneSplashBrand');
      const phoneApp = document.getElementById('phoneIgAppIcon');
      const phoneRipple = document.getElementById('phoneTapRipple');
      const phoneBarTitle = document.getElementById('phoneBarTitle');

      if (bridge) {
        const bridgeCard = bridge.querySelector('.bridge-card');
        const bridgeEls = bridge.querySelectorAll('.bridge-el');
        if (hasGSAP && !prefersReducedMotion) {
          gsap.to(bridge, { opacity: 0, duration: 0.3 });
          await delay(300);
        }
        bridge.classList.remove('is-visible');
        bridge.setAttribute('aria-hidden', 'true');
        if (hasGSAP) {
          gsap.set([bridge, bridgeCard, ...bridgeEls].filter(Boolean), { clearProps: 'all' });
        }
      }

      // 3-Stage Phone Boot OVER visible Room-Framed Mading:
      // 1. Lock Screen Swipe -> 2. Home Screen Page 1 -> Slide to Page 2 -> Tap IG -> 3. Centered Animated Splash -> Direct Zoom into IG!
      if (phoneOverlay && hasGSAP && !prefersReducedMotion) {
        if (phoneBarTitle) phoneBarTitle.textContent = 'Muharrik OS';
        gsap.set(phoneLock, { opacity: 1, y: 0 });
        gsap.set(phoneThumb, { y: 0, opacity: 0.9 });
        gsap.set(phoneHome, { opacity: 0, scale: 0.96 });
        if (phoneHomeTrack) gsap.set(phoneHomeTrack, { xPercent: 0 });
        if (phoneDot1) phoneDot1.classList.add('is-active');
        if (phoneDot2) phoneDot2.classList.remove('is-active');
        gsap.set(phoneSplash, { opacity: 0 });
        gsap.set(phoneSplashLogo, { opacity: 0, y: 8, scale: 0.72 });
        gsap.set(phoneSplashBrand, { opacity: 0, y: 14, scale: 0.94 });
        gsap.set(phoneRipple, { opacity: 0, scale: 0.7 });

        phoneOverlay.classList.add('is-visible');
        phoneOverlay.setAttribute('aria-hidden', 'false');
        gsap.set(phoneFrame, { y: 72, scale: 0.9, opacity: 0, force3D: true });
        gsap.set(phoneOverlay, { opacity: 0 });
        await new Promise((res) => requestAnimationFrame(res));
        // Smooth 60 FPS GPU-composited Phone Boot entrance
        gsap.to(phoneOverlay, { opacity: 1, duration: 0.36, ease: 'power2.out' });
        gsap.to(phoneFrame, {
          y: 0,
          scale: 1,
          opacity: 1,
          duration: 0.78,
          ease: 'power3.out',
          force3D: true
        });
        await delay(760);

        // Stage 1 -> 2: Gentle upward swipe on lock screen into Home Screen Page 1
        await delay(450);
        gsap.to(phoneThumb, { y: -48, opacity: 0, duration: 0.48, ease: 'power2.inOut' });
        gsap.to(phoneLock, { y: -250, opacity: 0, duration: 0.58, ease: 'power2.inOut' });
        gsap.to(phoneHome, { opacity: 1, scale: 1, duration: 0.52, delay: 0.16, ease: 'power2.out' });
        await delay(680);

        // Stage 2B: Horizontal slide to Home Screen Page 2 where Instagram lives
        if (phoneHomeTrack) {
          gsap.to(phoneHomeTrack, { xPercent: -50, duration: 0.7, ease: 'power2.inOut' });
        }
        if (phoneDot1) phoneDot1.classList.remove('is-active');
        if (phoneDot2) phoneDot2.classList.add('is-active');
        await delay(820);

        // Stage 2C: Smooth tap pulse on Instagram App Icon
        gsap.fromTo(phoneRipple, { opacity: 0.9, scale: 0.75 }, { opacity: 0, scale: 1.6, duration: 0.52, ease: 'power2.out' });
        gsap.fromTo(phoneApp, { scale: 1 }, { scale: 0.88, duration: 0.16, yoyo: true, repeat: 1 });
        await delay(450);

        // Stage 3A: Centered Instagram Logo breathes alone first
        if (phoneBarTitle) phoneBarTitle.textContent = '';
        gsap.to(phoneHome, { opacity: 0, scale: 0.94, duration: 0.32 });
        gsap.to(phoneSplash, { opacity: 1, duration: 0.36 });
        gsap.fromTo(phoneSplashLogo, { opacity: 0, y: 8, scale: 0.72 }, { opacity: 1, y: 0, scale: 1, duration: 0.46, ease: 'power2.out' });
        await delay(680);

        // Stage 3B: Instagram Logo fades out, replaced cleanly by Kabinet Muharrik & LDK IMIP centered alone
        gsap.to(phoneSplashLogo, { opacity: 0, y: -14, scale: 0.68, duration: 0.38, ease: 'power2.in' });
        gsap.fromTo(phoneSplashBrand, { opacity: 0, y: 14, scale: 0.94 }, { opacity: 1, y: 0, scale: 1, duration: 0.58, delay: 0.18, ease: 'power2.out' });
        await delay(1200);

        // Seamless opaque transition into #phaseInstagram (NO Mading bleed-through!)
        gsap.to(phoneOverlay, { backgroundColor: '#091326', duration: 0.36, ease: 'power2.inOut' });
        gsap.to(phoneFrame, {
          scale: 2.6,
          y: -14,
          duration: 0.62,
          ease: 'power2.inOut'
        });
        await delay(460);
        const mViewport = document.getElementById('memoryViewport');
        if (mViewport) mViewport.style.visibility = 'hidden';
        switchPhase('phaseInstagram');
        await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
        await new Promise((res) =>
          gsap.to(phoneOverlay, { opacity: 0, duration: 0.36, ease: 'power2.out', onComplete: res })
        );
        phoneOverlay.classList.remove('is-visible');
        phoneOverlay.setAttribute('aria-hidden', 'true');
        gsap.set(
          [phoneFrame, phoneOverlay, phoneLock, phoneThumb, phoneHome, phoneSplash, phoneSplashLogo, phoneSplashBrand, phoneApp, phoneRipple],
          { clearProps: 'all' }
        );
      } else {
        const mViewport = document.getElementById('memoryViewport');
        if (mViewport) mViewport.style.visibility = 'hidden';
        switchPhase('phaseInstagram');
      }

      // Free Corkboard DOM/GPU memory after switching cleanly into Instagram
      document.body.classList.remove('film-locked');
      const worldEl = document.getElementById('memoryWorld');
      if (worldEl) worldEl.style.willChange = 'auto';
      const clustersEl = document.getElementById('memoryClusters');
      const decoEl = document.getElementById('memoryDeco');
      const threadEl = document.getElementById('memoryThreadSvg');
      if (clustersEl) clustersEl.innerHTML = '';
      if (decoEl) decoEl.innerHTML = '';
      if (threadEl) threadEl.innerHTML = '';
    });
  }

  /* ---------------------------------------------------------
     PHASE 4: INSTAGRAM FEED & INVISIBLE FULL-BODY HITBOXES
     --------------------------------------------------------- */
  function renderInstagramGrid() {
    const grid = document.getElementById('igFeedGrid');
    grid.innerHTML = '';

    DATA.cabinetPosts.forEach((post) => {
      const btn = document.createElement('button');
      btn.type = 'button';

      if (post.type === 'info') {
        btn.className = 'ig-tile ig-tile-info';
        btn.setAttribute('aria-label', `${post.title} Kabinet Muharrik`);
        btn.innerHTML = `
          <span class="ig-info-kicker">${post.subtitle}</span>
          <span class="ig-info-title">${post.title}</span>
          <span class="ig-info-sub">Ketuk untuk baca</span>
        `;
        btn.addEventListener('click', () => openInfoDialog(post));
      } else {
        btn.className = 'ig-tile';
        btn.setAttribute('aria-label', `${post.title}`);
        const slideCount = post.slides.length;
        const countBadge =
          slideCount > 1 ? `<span class="ig-tile-carousel-badge">1/${slideCount}</span>` : '';
        btn.innerHTML = `
          <img src="${post.cover}" alt="${post.title}">
          ${countBadge}
          <div class="ig-tile-overlay"><span>${post.title}</span></div>
        `;
        btn.addEventListener('click', () => openDeptDialog(post));
      }

      grid.appendChild(btn);
    });
  }

  function openInfoDialog(post) {
    SOUND.playSoftClick();
    const dlg = document.getElementById('infoDialog');
    document.getElementById('infoDialogBadge').textContent = post.badge;
    document.getElementById('infoDialogTitle').textContent = post.headline;

    const bodyEl = document.getElementById('infoDialogBody');
    bodyEl.innerHTML = '';

    if (post.body) {
      const p = document.createElement('p');
      p.textContent = post.body;
      bodyEl.appendChild(p);
    }
    if (post.bullets) {
      const ul = document.createElement('ul');
      post.bullets.forEach((b) => {
        const li = document.createElement('li');
        li.textContent = b;
        ul.appendChild(li);
      });
      bodyEl.appendChild(ul);
    }

    dlg.showModal();
  }

  function closePersonSheet() {
    const stage = document.getElementById('igSlideStage');
    const sheet = document.getElementById('igPersonSheet');
    stage.classList.remove('is-revealed');
    sheet.setAttribute('aria-hidden', 'true');
  }

  function updateDeptLikeUI(dept) {
    if (!dept) return;
    const liked = Boolean(state.likedDepts[dept.id]);
    const likeBtn = document.getElementById('igLikeBtn');
    const likesLine = document.getElementById('igLikesLine');
    if (likeBtn) {
      likeBtn.textContent = liked ? '❤️' : '🤍';
      likeBtn.classList.toggle('is-liked', liked);
      likeBtn.setAttribute('aria-pressed', liked ? 'true' : 'false');
    }
    if (likesLine) {
      likesLine.textContent = `${dept.likes + (liked ? 1 : 0)} suka`;
    }
  }

  function updateMemberLikeUI() {
    const btn = document.getElementById('igSheetLikeBtn');
    if (!btn) return;
    const liked = Boolean(state.likedMembers[state.activeMemberKey]);
    btn.textContent = liked ? '❤️' : '🤍';
    btn.setAttribute('aria-pressed', liked ? 'true' : 'false');
  }

  function showPersonSheet(member) {
    SOUND.playSparkle();
    const stage = document.getElementById('igSlideStage');
    const sheet = document.getElementById('igPersonSheet');
    state.activeMemberKey = `${state.activeDept ? state.activeDept.id : 'dept'}:${member.name}`;
    document.getElementById('igSheetRole').textContent = member.role;
    document.getElementById('igSheetName').textContent = member.name;
    document.getElementById('igSheetMessage').textContent = `“${member.message}”`;
    updateMemberLikeUI();
    stage.classList.add('is-revealed');
    sheet.setAttribute('aria-hidden', 'false');
  }

  function renderDeptSlide() {
    const dept = state.activeDept;
    if (!dept) return;
    const slides = dept.slides;
    const slide = slides[state.activeSlideIdx];
    if (!slide) return;

    closePersonSheet();

    // Prevent ghosting of previous department photo
    const img = document.getElementById('igSlideImg');
    img.style.opacity = '0';
    img.onload = () => {
      img.style.opacity = '1';
    };
    img.src = slide.img;
    img.alt = dept.title;
    if (img.complete && img.naturalWidth > 0) {
      img.style.opacity = '1';
    }

    // Invisible full-body hitboxes directly over each person
    const hotspotsLayer = document.getElementById('igHotspotsLayer');
    hotspotsLayer.innerHTML = '';
    slide.members.forEach((m) => {
      const spot = document.createElement('button');
      spot.type = 'button';
      spot.className = 'person-hotspot';
      spot.style.left = `${m.x}%`;
      spot.style.top = `${m.y}%`;
      spot.style.width = `${m.w || 26}%`;
      spot.style.height = `${m.h || 62}%`;
      spot.setAttribute('aria-label', `Baca pesan untuk ${m.name}`);
      spot.addEventListener('click', (e) => {
        e.stopPropagation();
        showPersonSheet(m);
      });
      hotspotsLayer.appendChild(spot);
    });

    const badge = document.getElementById('igSlideBadge');
    const prevArrow = document.getElementById('igSlidePrev');
    const nextArrow = document.getElementById('igSlideNext');
    const dotsWrap = document.getElementById('igCarouselDots');

    if (slides.length > 1) {
      badge.style.display = 'inline-block';
      badge.textContent = `${state.activeSlideIdx + 1}/${slides.length}`;
      prevArrow.style.display = 'grid';
      nextArrow.style.display = 'grid';
      dotsWrap.innerHTML = slides
        .map((_, idx) => `<span class="ig-dot${idx === state.activeSlideIdx ? ' is-active' : ''}"></span>`)
        .join('');
    } else {
      badge.style.display = 'none';
      prevArrow.style.display = 'none';
      nextArrow.style.display = 'none';
      dotsWrap.innerHTML = '';
    }
  }

  function openDeptDialog(dept) {
    SOUND.playSparkle();
    state.activeDept = dept;
    state.activeSlideIdx = 0;

    state.igOpenedDepts.add(dept.id || dept.title);
    const unlockBtn = document.getElementById('btnToWrapped');
    if (state.igOpenedDepts.size >= 2 && unlockBtn && unlockBtn.classList.contains('is-locked')) {
      unlockBtn.classList.remove('is-locked');
      if (hasGSAP && !prefersReducedMotion) {
        gsap.fromTo(unlockBtn, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' });
      }
    }

    document.getElementById('deptDialogSub').textContent = dept.title;
    updateDeptLikeUI(dept);
    document.getElementById('deptCaption').textContent = dept.caption;
    document.getElementById('igDateLine').textContent = dept.date || '12 Agustus';

    renderDeptSlide();
    document.getElementById('deptDialog').showModal();
  }

  function setupDialogDismiss(dlg, closeBtn) {
    closeBtn.addEventListener('click', () => {
      SOUND.playSoftClick();
      dlg.close();
    });
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
  }

  function initPhaseInstagram() {
    renderInstagramGrid();

    const deptDialog = document.getElementById('deptDialog');
    const infoDialog = document.getElementById('infoDialog');
    setupDialogDismiss(deptDialog, document.getElementById('deptDialogClose'));
    setupDialogDismiss(infoDialog, document.getElementById('infoDialogClose'));

    deptDialog.addEventListener('close', () => {
      const img = document.getElementById('igSlideImg');
      if (img) {
        img.style.opacity = '0';
        img.removeAttribute('src');
      }
      closePersonSheet();
    });

    document.getElementById('igPersonSheetClose').addEventListener('click', (e) => {
      e.stopPropagation();
      SOUND.playSoftClick();
      closePersonSheet();
    });

    document.getElementById('igSlideStage').addEventListener('click', (e) => {
      const stage = document.getElementById('igSlideStage');
      if (stage.classList.contains('is-revealed') && !e.target.closest('#igPersonSheet')) {
        closePersonSheet();
      }
    });

    const igLikeBtn = document.getElementById('igLikeBtn');
    if (igLikeBtn) {
      igLikeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!state.activeDept) return;
        const id = state.activeDept.id;
        const nextLiked = !state.likedDepts[id];
        state.likedDepts[id] = nextLiked;
        if (nextLiked) SOUND.playSparkle();
        else SOUND.playSoftClick();
        updateDeptLikeUI(state.activeDept);
        if (hasGSAP && !prefersReducedMotion) {
          gsap.fromTo(igLikeBtn, { scale: 0.78 }, { scale: 1.25, duration: 0.16, yoyo: true, repeat: 1, ease: 'back.out(2)' });
        }
      });
    }

    const sheetLikeBtn = document.getElementById('igSheetLikeBtn');
    if (sheetLikeBtn) {
      sheetLikeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!state.activeMemberKey) return;
        const nextLiked = !state.likedMembers[state.activeMemberKey];
        state.likedMembers[state.activeMemberKey] = nextLiked;
        if (nextLiked) SOUND.playSparkle();
        else SOUND.playSoftClick();
        updateMemberLikeUI();
        if (hasGSAP && !prefersReducedMotion) {
          gsap.fromTo(sheetLikeBtn, { scale: 0.78 }, { scale: 1.3, duration: 0.15, yoyo: true, repeat: 1 });
        }
      });
    }

    document.querySelectorAll('.ig-quick-emoji').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const emoji = btn.dataset.emoji || '❤️';
        SOUND.playSparkle();
        spawnIgEmojiReaction(emoji);
        if (hasGSAP && !prefersReducedMotion) {
          gsap.fromTo(btn, { y: 0, scale: 1 }, { y: -8, scale: 1.35, duration: 0.16, yoyo: true, repeat: 1, ease: 'power2.out' });
        }
      });
    });

    const stepSlide = (dir) => {
      if (!state.activeDept || state.activeDept.slides.length <= 1) return;
      SOUND.playSoftClick();
      const len = state.activeDept.slides.length;
      state.activeSlideIdx = (state.activeSlideIdx + dir + len) % len;
      renderDeptSlide();
    };

    document.getElementById('igSlidePrev').addEventListener('click', (e) => {
      e.stopPropagation();
      stepSlide(-1);
    });
    document.getElementById('igSlideNext').addEventListener('click', (e) => {
      e.stopPropagation();
      stepSlide(1);
    });

    let igStartX = 0;
    const mediaEl = document.getElementById('igPostMedia');
    mediaEl.addEventListener('pointerdown', (e) => {
      igStartX = e.clientX;
    });
    mediaEl.addEventListener('pointerup', (e) => {
      const dx = e.clientX - igStartX;
      if (Math.abs(dx) > 48) {
        stepSlide(dx < 0 ? 1 : -1);
      }
    });

    document.getElementById('btnToWrapped').addEventListener('click', async () => {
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
        switchPhase('phaseWrapped');
        renderWrappedSlide();
        await delay(460);
        await new Promise((res) =>
          gsap.to(curtain, { yPercent: 100, duration: 0.62, ease: 'power3.inOut', onComplete: res })
        );
        curtain.classList.remove('is-visible');
        curtain.setAttribute('aria-hidden', 'true');
        gsap.set(curtain, { clearProps: 'all' });
      } else {
        switchPhase('phaseWrapped');
        renderWrappedSlide();
      }
    });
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
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungaorangejelas.png', op: 0.38 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.png', op: 0.4 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'watch' },
      { pos: 'pos-bl', kind: 'svg', key: 'bolt' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungabirujelas.png', op: 0.36 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.png', op: 0.38 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'pen' },
      { pos: 'pos-bl', kind: 'svg', key: 'letter' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungaorangejelas.png', op: 0.38 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.png', op: 0.36 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'megaphone' },
      { pos: 'pos-bl', kind: 'svg', key: 'bubble' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungabirujelas.png', op: 0.36 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.png', op: 0.42 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'huddle' },
      { pos: 'pos-bl', kind: 'svg', key: 'lantern' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungaorangejelas.png', op: 0.38 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bungabirujelas.png', op: 0.34 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'camera' },
      { pos: 'pos-bl', kind: 'svg', key: 'bulb' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungabirujelas.png', op: 0.36 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.png', op: 0.4 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'shield' },
      { pos: 'pos-bl', kind: 'svg', key: 'pen' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/logokabinetblur.png', op: 0.36 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bungaorangejelas.png', op: 0.36 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'bulb' },
      { pos: 'pos-bl', kind: 'svg', key: 'megaphone' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungaorangejelas.png', op: 0.38 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.png', op: 0.38 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'cassette' },
      { pos: 'pos-bl', kind: 'svg', key: 'compass' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungabirujelas.png', op: 0.36 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.png', op: 0.38 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'book' },
      { pos: 'pos-bl', kind: 'svg', key: 'heart' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/bungaorangejelas.png', op: 0.38 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bungabirujelas.png', op: 0.36 }
    ],
    [
      { pos: 'pos-tr', kind: 'svg', key: 'trophy' },
      { pos: 'pos-bl', kind: 'svg', key: 'hourglass' },
      { pos: 'pos-tl', kind: 'img', src: 'assets/brand/logokabinetblur.png', op: 0.38 },
      { pos: 'pos-br', kind: 'img', src: 'assets/brand/bintangorange.png', op: 0.44 }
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

  function spawnIgEmojiReaction(emoji) {
    const stage = document.getElementById('igReactionStage');
    if (!stage) return;

    const cfgMap = {
      '🔥': {
        chars: ['🔥', '✨', '🔥', '🧡'],
        glow: 'radial-gradient(circle at 50% 62%, rgba(244, 159, 42, 0.34), transparent 72%)',
        drift: 85,
        rise: 330
      },
      '❤️': {
        chars: ['❤️', '🧡', '💖', '❤️'],
        glow: 'radial-gradient(circle at 50% 62%, rgba(255, 76, 108, 0.28), transparent 72%)',
        drift: 70,
        rise: 310
      },
      '🙌': {
        chars: ['🙌', '🌟', '✨', '🙌'],
        glow: 'radial-gradient(circle at 50% 60%, rgba(255, 210, 124, 0.3), transparent 72%)',
        drift: 110,
        rise: 320
      },
      '👏': {
        chars: ['👏', '✨', '👏', '💫'],
        glow: 'radial-gradient(circle at 50% 60%, rgba(106, 169, 233, 0.26), transparent 72%)',
        drift: 95,
        rise: 295
      },
      '🥺': {
        chars: ['🥺', '💙', '✨', '🫶'],
        glow: 'radial-gradient(circle at 50% 60%, rgba(106, 169, 233, 0.28), transparent 72%)',
        drift: 60,
        rise: 275
      }
    };
    const cfg = cfgMap[emoji] || cfgMap['❤️'];

    const glow = document.createElement('div');
    glow.className = 'ig-reaction-glow';
    glow.style.background = cfg.glow;
    stage.appendChild(glow);
    if (hasGSAP && !prefersReducedMotion) {
      gsap.fromTo(glow, { opacity: 0 }, { opacity: 1, duration: 0.22, yoyo: true, repeat: 1, ease: 'power2.out', onComplete: () => glow.remove() });
    } else {
      setTimeout(() => glow.remove(), 450);
    }

    const count = 14;
    for (let i = 0; i < count; i++) {
      const p = document.createElement('span');
      p.className = 'ig-reaction-particle';
      p.textContent = cfg.chars[i % cfg.chars.length];
      p.style.left = `${10 + Math.random() * 80}%`;
      stage.appendChild(p);

      if (hasGSAP && !prefersReducedMotion) {
        const delaySec = i * 0.04;
        const dx = (Math.random() - 0.5) * cfg.drift;
        const dy = -(cfg.rise * (0.65 + Math.random() * 0.4));
        const rot = (Math.random() - 0.5) * 44;
        gsap.fromTo(
          p,
          { y: 10, x: 0, scale: 0.45, opacity: 0, rotation: rot * 0.4 },
          {
            y: dy,
            x: dx,
            scale: 1.05 + Math.random() * 0.45,
            opacity: 0,
            rotation: rot,
            duration: 1.05 + Math.random() * 0.45,
            delay: delaySec,
            ease: 'power2.out',
            keyframes: [
              { opacity: 1, scale: 1.25, duration: 0.22 },
              { y: dy, x: dx, scale: 0.85, opacity: 0, duration: 0.95 }
            ],
            onComplete: () => p.remove()
          }
        );
      } else {
        setTimeout(() => p.remove(), 700);
      }
    }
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

      // Continuous upward follow-up pan: activate Closing behind overlay, then pan camera upward as hero rises into place
      switchPhase('phaseClosing');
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
    } else {
      switchPhase('phaseClosing');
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

  function renderClosingCredits() {
    const grid = document.getElementById('closingCreditsGrid');
    if (!grid || !DATA || !Array.isArray(DATA.cabinetPosts)) return;

    grid.innerHTML = '';
    const deptPosts = DATA.cabinetPosts.filter((p) => p && p.type !== 'info');

    deptPosts.forEach((post) => {
      const seen = new Set();
      const members = [];
      if (Array.isArray(post.slides)) {
        post.slides.forEach((s) => {
          if (!s || !Array.isArray(s.members)) return;
          s.members.forEach((m) => {
            if (!m || !m.name || seen.has(m.name)) return;
            seen.add(m.name);
            members.push(m);
          });
        });
      }
      if (members.length === 0) return;

      const groupEl = document.createElement('article');
      groupEl.className = 'credit-group';

      const titleEl = document.createElement('h4');
      titleEl.className = 'credit-group-title';
      titleEl.textContent = post.title;

      const listEl = document.createElement('div');
      listEl.className = 'credit-names';

      members.forEach((m) => {
        const pill = document.createElement('div');
        pill.className = 'credit-pill';

        const nameEl = document.createElement('strong');
        nameEl.textContent = m.name;

        const roleEl = document.createElement('span');
        roleEl.className = 'credit-role';
        roleEl.textContent = m.role || post.title;

        pill.appendChild(nameEl);
        pill.appendChild(roleEl);
        listEl.appendChild(pill);
      });

      groupEl.appendChild(titleEl);
      groupEl.appendChild(listEl);
      grid.appendChild(groupEl);
    });
  }

  function initClosingGallery() {
    const tabsEl = document.getElementById('closingGalleryTabs');
    const subEl = document.getElementById('closingGallerySub');
    const gridEl = document.getElementById('closingGalleryGrid');
    const dlg = document.getElementById('closingLightbox');
    const mediaBox = document.getElementById('closingLightboxMedia');
    const metaEl = document.getElementById('closingLightboxMeta');
    const capEl = document.getElementById('closingLightboxCaption');
    const prevBtn = document.getElementById('closingLightboxPrev');
    const nextBtn = document.getElementById('closingLightboxNext');
    const closeBtn = document.getElementById('closingLightboxClose');
    const stageEl = document.getElementById('closingLightboxStage');

    const categories = (DATA && DATA.closingGallery) || [];
    if (!tabsEl || !gridEl || categories.length === 0) return;

    state.closingGalleryTab = categories[0].id;

    const stopActiveLightboxMedia = () => {
      if (mediaBox) {
        const vid = mediaBox.querySelector('video');
        if (vid) {
          vid.pause();
          vid.removeAttribute('src');
        }
        mediaBox.innerHTML = '';
      }
      if (SOUND && SOUND.restoreBGM) SOUND.restoreBGM();
    };

    const renderLightboxItem = () => {
      const cat = categories[state.lightboxCatIdx] || categories[0];
      const items = (cat && cat.items) || [];
      if (items.length === 0 || !mediaBox) return;

      const safeIdx = ((state.lightboxItemIdx % items.length) + items.length) % items.length;
      state.lightboxItemIdx = safeIdx;
      const item = items[safeIdx];

      stopActiveLightboxMedia();

      if (metaEl) metaEl.textContent = `${cat.label} | ${safeIdx + 1} / ${items.length}`;
      if (capEl) capEl.textContent = item.caption || '';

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
        img.alt = item.caption || cat.label;
        mediaBox.appendChild(img);
      }
    };

    const openLightbox = (catIdx, itemIdx) => {
      if (!dlg) return;
      SOUND.playSoftClick();
      state.lightboxCatIdx = catIdx;
      state.lightboxItemIdx = itemIdx;
      renderLightboxItem();
      if (!dlg.open) dlg.showModal();
    };

    const closeLightbox = () => {
      stopActiveLightboxMedia();
      if (dlg && dlg.open) dlg.close();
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
    if (dlg) {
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
    }

    if (stageEl) {
      let touchStartX = null;
      stageEl.addEventListener('pointerdown', (e) => {
        touchStartX = e.clientX;
      });
      stageEl.addEventListener('pointerup', (e) => {
        if (touchStartX === null) return;
        const dx = e.clientX - touchStartX;
        touchStartX = null;
        if (Math.abs(dx) > 42) {
          SOUND.playSoftClick();
          state.lightboxItemIdx += dx < 0 ? 1 : -1;
          renderLightboxItem();
        }
      });
    }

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

      (cat.items || []).forEach((item, itemIdx) => {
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
          img.decoding = 'async';
          mediaWrap.appendChild(img);
        }

        const cap = document.createElement('span');
        cap.className = 'gallery-card-cap';
        cap.textContent = item.caption || '';

        card.appendChild(mediaWrap);
        card.appendChild(cap);
        card.addEventListener('click', () => openLightbox(catIdx, itemIdx));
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

  function initPhaseClosing() {
    state.bubbleLikes = loadBubbleLikes();
    renderClosingCredits();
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
  document.addEventListener('DOMContentLoaded', () => {
    initAmbientCanvas();
    initSoundToggle();
    initPhaseOpening();
    startGlobalAssetPreload();
    initPhaseLetter();
    initPhaseFilm();
    initPhaseInstagram();
    initPhaseWrapped();
    initPhaseClosing();
  });
})();
