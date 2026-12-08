/**
 * Main Application Logic for IMIP Wrapped 2026 — Kabinet Muharrik (V3)
 * Features: Venom ink-spread opening, cumulative-angle 3D envelope + SPM letter,
 * double-buffered Credit-Scene Motion Film, invisible full-body IG hitboxes,
 * and full-bleed Spotify/YouTube Recap Wrapped.
 */

(function () {
  'use strict';

  const DATA = window.IMIP_DATA;
  const SOUND = window.soundEngine;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGSAP = typeof window.gsap !== 'undefined';

  const STORAGE_KEY = 'imip_muharrik_comments_v2';
  const STORY_DURATION_MS = 7600;

  const state = {
    currentPhase: 'phaseOpening',
    openingStarted: false,
    envAngle: 0,
    filmRunning: false,
    activeDept: null,
    activeSlideIdx: 0,
    wrappedIdx: 0,
    wrappedTimerRAF: null,
    wrappedElapsed: 0,
    wrappedLastTick: 0,
    wrappedPausedManual: false,
    wrappedHoldPaused: false,
    wrappedRenderToken: 0
  };

  const isWrappedPaused = () => state.wrappedPausedManual || state.wrappedHoldPaused;

  /* ---------------------------------------------------------
     Utilities
     --------------------------------------------------------- */
  function switchPhase(nextPhaseId) {
    const prevEl = document.getElementById(state.currentPhase);
    const nextEl = document.getElementById(nextPhaseId);
    if (!nextEl || state.currentPhase === nextPhaseId) return;

    const applyDOM = () => {
      if (prevEl) prevEl.classList.remove('phase-active');
      nextEl.classList.add('phase-active');
      state.currentPhase = nextPhaseId;
      window.scrollTo({ top: 0, behavior: 'instant' });
    };

    if (document.startViewTransition && !prefersReducedMotion) {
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

  function preloadImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(src);
      img.onerror = () => resolve(src);
      img.src = src;
    });
  }

  function preloadAllTimelinePhotos() {
    if (!DATA || !DATA.timelineEvents) return;
    DATA.timelineEvents.forEach((ev) => ev.photos.forEach((p) => preloadImage(p)));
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

    const particles = Array.from({ length: 38 }, () => ({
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
    if (state.openingStarted) return;
    state.openingStarted = true;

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
    preloadAllTimelinePhotos();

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
    if (hasGSAP && !prefersReducedMotion && envWrap) {
      gsap.fromTo(
        envWrap,
        { scale: 0.84, y: 24, opacity: 0 },
        { scale: 1, y: 0, opacity: 1, duration: 1.1, ease: 'power3.out' }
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

    envScene.addEventListener('pointerdown', (e) => {
      if (isOpened || e.target.closest('#openEnvelopeBtn')) return;
      isDragging = true;
      didDrag = false;
      startX = e.clientX;
      currentDragDeg = 0;
      if (hasGSAP) gsap.killTweensOf(envCard);
      try { envScene.setPointerCapture(e.pointerId); } catch {}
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
      try { envScene.releasePointerCapture(e.pointerId); } catch {}
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 36) {
        SOUND.playSoftClick();
        snapToAngle(state.envAngle + (dx > 0 ? 180 : -180));
      } else {
        snapToAngle(state.envAngle);
      }
      setTimeout(() => {
        didDrag = false;
      }, 60);
    };

    envScene.addEventListener('pointerup', endDrag);
    envScene.addEventListener('pointercancel', endDrag);

    const openEnvelope = async () => {
      if (isOpened || !isShowingBack()) return;
      isOpened = true;

      SOUND.playPaperOpen();
      envCard.classList.add('is-opening');

      // 1. Flap opens, miniature SPM sheet rises out -> Light Flash -> Official SPM Paper glides in!
      await delay(340);
      if (hasGSAP && !prefersReducedMotion && risingSheet) {
        gsap.fromTo(
          risingSheet,
          { opacity: 1, y: 12, scale: 0.96 },
          { opacity: 1, y: -145, scale: 1.06, duration: 0.78, ease: 'power3.out' }
        );
        await delay(720);
        triggerLightFlash(180, 560);
        await delay(180);

        envWrap.style.display = 'none';
        paper.classList.add('is-visible');
        paper.setAttribute('aria-hidden', 'false');
        if (letterCtaWrap) {
          letterCtaWrap.classList.add('is-visible');
          letterCtaWrap.setAttribute('aria-hidden', 'false');
        }
        gsap.fromTo(
          paper,
          { y: 54, scale: 0.88, opacity: 0 },
          { y: 0, scale: 1, opacity: 1, duration: 0.9, ease: 'power3.out' }
        );
        if (letterCtaWrap) {
          gsap.fromTo(
            letterCtaWrap,
            { y: 18, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.6, delay: 0.35, ease: 'power2.out' }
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

    // Quick tap on front face flips to back
    envCard.querySelector('.envelope-face-front').addEventListener('click', () => {
      if (didDrag || isOpened) return;
      if (!isShowingBack()) {
        SOUND.playSoftClick();
        snapToAngle(state.envAngle + 180);
      }
    });

    // Tapping anywhere on back face (or clicking seal) opens envelope effortlessly on 1st tap
    envCard.querySelector('.envelope-face-back').addEventListener('click', () => {
      if (!didDrag && isShowingBack() && !isOpened) {
        openEnvelope();
      }
    });

    openSealBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openEnvelope();
    });

    btnStartFilm.addEventListener('click', async () => {
      SOUND.playSoftClick();
      triggerLightFlash(180, 560);
      await delay(180);
      startMotionFilm();
    });
  }

  /* ---------------------------------------------------------
     PHASE 3: GIANT MEMORY PHOTO BOARD CAMERA WALKTHROUGH
     --------------------------------------------------------- */
  function buildMemoryBoard() {
    const clustersWrap = document.getElementById('memoryClusters');
    const svgEl = document.getElementById('memoryThreadSvg');
    if (!clustersWrap || !svgEl) return;

    const events = DATA.timelineEvents;
    clustersWrap.innerHTML = '';

    // Build smooth winding golden thread connecting all 15 clusters
    let pathD = '';
    events.forEach((ev, idx) => {
      if (idx === 0) {
        pathD += `M ${ev.bx} ${ev.by}`;
      } else {
        const prev = events[idx - 1];
        const midX = (prev.bx + ev.bx) / 2;
        const midY = (prev.by + ev.by) / 2 + (idx % 2 === 0 ? -90 : 90);
        pathD += ` Q ${midX} ${midY}, ${ev.bx} ${ev.by}`;
      }
    });

    svgEl.innerHTML = `
      <path d="${pathD}" fill="none" stroke="rgba(244,159,42,0.16)" stroke-width="14" stroke-linecap="round"/>
      <path d="${pathD}" fill="none" stroke="rgba(244,159,42,0.58)" stroke-width="4" stroke-dasharray="16 14" stroke-linecap="round"/>
    `;

    // Place all 15 clusters on the 3200x2200 Mading Board
    const tilts = [-4.5, 3.2, -2.5, 4.0];
    events.forEach((ev, idx) => {
      const cluster = document.createElement('div');
      cluster.className = 'board-cluster';
      cluster.id = `boardCluster${idx}`;
      cluster.style.left = `${ev.bx}px`;
      cluster.style.top = `${ev.by}px`;

      const photosHTML = ev.photos
        .map((src, pi) => {
          const rot = tilts[pi % tilts.length] * (idx % 2 === 0 ? 1 : -1);
          return `
            <div class="board-polaroid" style="transform: rotate(${rot}deg)">
              <span class="board-pin"></span>
              <div class="board-polaroid-frame">
                <img src="${src}" alt="${ev.title}">
              </div>
            </div>
          `;
        })
        .join('');

      cluster.innerHTML = `
        <div class="cluster-header">
          <span class="cluster-date">${ev.dateLabel}</span>
          <h3 class="cluster-title">${ev.title}</h3>
        </div>
        <div class="cluster-photos count-${ev.photos.length}">${photosHTML}</div>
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
    switchPhase('phaseFilm');

    buildMemoryBoard();

    const events = DATA.timelineEvents;
    const perEventMs = 3400;
    const introMs = 1200;
    const finaleMs = 2400;
    const totalMs = introMs + events.length * perEventMs + finaleMs;

    const progressBar = document.getElementById('filmProgressBar');
    const counterEl = document.getElementById('filmCounter');
    const viewport = document.getElementById('memoryViewport');
    const world = document.getElementById('memoryWorld');
    const captionBar = document.getElementById('filmCaptionBar');
    const barDate = document.getElementById('filmBarDate');
    const barTitle = document.getElementById('filmBarTitle');
    const barCaption = document.getElementById('filmBarCaption');

    if (hasGSAP && !prefersReducedMotion) {
      gsap.set(progressBar, { width: '0%' });
      gsap.to(progressBar, { width: '100%', duration: totalMs / 1000, ease: 'none' });
    } else {
      progressBar.style.width = '100%';
    }

    const vw = viewport.clientWidth || window.innerWidth;
    const vh = viewport.clientHeight || window.innerHeight;
    const isMobile = vw < 680;

    // Start showing the entire Mading board before swooping into Proker 01
    const overviewScale = Math.min((vw - 24) / 3260, (vh - 40) / 2260);
    const ox = (vw - 3200 * overviewScale) / 2;
    const oy = (vh - 2200 * overviewScale) / 2;

    document.querySelectorAll('.board-cluster').forEach((el) => el.classList.add('is-overview'));

    if (hasGSAP && !prefersReducedMotion) {
      gsap.set(captionBar, { opacity: 0, y: 12 });
      gsap.set(world, { x: ox, y: oy, scale: overviewScale, opacity: 0, rotation: 0 });
      gsap.to(world, { opacity: 1, duration: 0.75, ease: 'power2.out' });
      await delay(introMs);
    } else {
      world.style.transform = `translate(${ox}px, ${oy}px) scale(${overviewScale})`;
    }

    document.querySelectorAll('.board-cluster').forEach((el) => el.classList.remove('is-overview'));

    for (let i = 0; i < events.length; i++) {
      if (!state.filmRunning) return;
      const ev = events[i];

      counterEl.textContent = `${String(i + 1).padStart(2, '0')} / ${String(events.length).padStart(2, '0')}`;

      // Highlight active cluster on the board (zero transparency, contrast-only dimming)
      document.querySelectorAll('.board-cluster').forEach((el, ci) => {
        el.classList.toggle('is-active', ci === i);
      });

      // Animated per-proker kinetic caption transition
      if (hasGSAP && !prefersReducedMotion) {
        gsap.killTweensOf([captionBar, barDate, barTitle, barCaption]);
        gsap.to([barDate, barTitle, barCaption], {
          opacity: 0,
          y: -8,
          duration: 0.2,
          onComplete: () => {
            barDate.textContent = ev.dateLabel;
            barTitle.textContent = ev.title;
            barCaption.textContent = ev.caption;
            gsap.set(captionBar, { opacity: 1, y: 0 });
            gsap.fromTo(
              [barDate, barTitle, barCaption],
              { opacity: 0, y: 14 },
              { opacity: 1, y: 0, duration: 0.48, stagger: 0.08, ease: 'power3.out' }
            );
          }
        });
      } else {
        barDate.textContent = ev.dateLabel;
        barTitle.textContent = ev.title;
        barCaption.textContent = ev.caption;
      }

      // Compute camera pan & subtle varied zoom (kept comfortably above caption bar)
      const baseZoom = isMobile ? Math.min(0.68, (vw - 24) / 530) : 0.94;
      const zoom = baseZoom * (i % 3 === 0 ? 1.05 : i % 3 === 1 ? 0.95 : 1.0);
      const targetX = vw / 2 - ev.bx * zoom;
      const targetY = vh * 0.37 - ev.by * zoom;

      if (hasGSAP && !prefersReducedMotion) {
        gsap.to(world, {
          x: targetX,
          y: targetY,
          scale: zoom,
          duration: i === 0 ? 1.8 : 2.35,
          ease: 'power2.inOut'
        });
      } else {
        world.style.transform = `translate(${targetX}px, ${targetY}px) scale(${zoom})`;
      }

      await delay(perEventMs);
    }

    // Grand Finale Zoom-Out: reveal ALL 15 clusters cleanly centered inside viewport!
    document.querySelectorAll('.board-cluster').forEach((el) => {
      el.classList.remove('is-active');
      el.classList.add('is-overview');
    });
    if (hasGSAP && !prefersReducedMotion) {
      gsap.to(captionBar, { opacity: 0, y: 14, duration: 0.45 });
      gsap.to(world, {
        x: ox,
        y: oy,
        scale: overviewScale,
        duration: 1.7,
        ease: 'power3.inOut'
      });
    }
    await delay(finaleMs);

    document.body.classList.remove('film-locked');
    state.filmRunning = false;

    bridge.classList.add('is-visible');
    bridge.setAttribute('aria-hidden', 'false');

    if (hasGSAP && !prefersReducedMotion) {
      const bridgeEls = bridge.querySelectorAll('.bridge-el');
      gsap.fromTo(bridge, { opacity: 0 }, { opacity: 1, duration: 0.9, ease: 'power2.out' });
      gsap.fromTo(
        bridgeEls,
        { opacity: 0, y: 20 },
        { opacity: 1, y: 0, duration: 0.8, stagger: 0.22, delay: 0.25, ease: 'power3.out' }
      );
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

      const phoneOverlay = document.getElementById('phoneBootOverlay');
      const phoneFrame = document.getElementById('phoneBootFrame');
      const phoneScreen = document.getElementById('phoneBootScreen');

      if (phoneOverlay && hasGSAP && !prefersReducedMotion) {
        phoneOverlay.classList.add('is-visible');
        phoneOverlay.setAttribute('aria-hidden', 'false');
        gsap.fromTo(phoneOverlay, { opacity: 0 }, { opacity: 1, duration: 0.3 });
        gsap.fromTo(
          phoneFrame,
          { y: 130, scale: 0.74, rotation: -3, opacity: 0 },
          { y: 0, scale: 1, rotation: 0, opacity: 1, duration: 0.72, ease: 'power3.out' }
        );
        gsap.fromTo(
          phoneScreen,
          { opacity: 0, scale: 0.94 },
          { opacity: 1, scale: 1, duration: 0.45, delay: 0.35, ease: 'power2.out' }
        );
        await delay(1650);
        gsap.to(phoneFrame, {
          scale: 2.8,
          y: -24,
          opacity: 0,
          duration: 0.62,
          ease: 'power2.in'
        });
        await delay(520);
        switchPhase('phaseInstagram');
        phoneOverlay.classList.remove('is-visible');
        phoneOverlay.setAttribute('aria-hidden', 'true');
        gsap.set(phoneFrame, { clearProps: 'all' });
        gsap.set(phoneOverlay, { clearProps: 'opacity' });
      } else {
        switchPhase('phaseInstagram');
      }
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
          <img src="${post.cover}" alt="${post.title}" loading="lazy">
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

  function showPersonSheet(member) {
    SOUND.playSparkle();
    const stage = document.getElementById('igSlideStage');
    const sheet = document.getElementById('igPersonSheet');
    document.getElementById('igSheetRole').textContent = member.role;
    document.getElementById('igSheetName').textContent = member.name;
    document.getElementById('igSheetMessage').textContent = `“${member.message}”`;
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

    document.getElementById('deptDialogSub').textContent = dept.title;
    document.getElementById('igLikesLine').textContent = `${dept.likes} suka`;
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

    document.getElementById('btnToWrapped').addEventListener('click', () => {
      SOUND.playSparkle();
      state.wrappedIdx = 0;
      state.wrappedPausedManual = false;
      state.wrappedHoldPaused = false;
      const pauseBtn = document.getElementById('wrappedPauseBtn');
      if (pauseBtn) pauseBtn.textContent = '⏸';
      switchPhase('phaseWrapped');
      renderWrappedSlide();
    });
  }

  /* ---------------------------------------------------------
     PHASE 5: FULL-BLEED SPOTIFY/YOUTUBE RECAP WRAPPED (11 SLIDES)
     --------------------------------------------------------- */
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
    if (s.type === 'winner') {
      return `
        <span class="wrapped-hero-kicker">${s.badge}</span>
        <h2 class="wrapped-giant-title is-gold">${s.name}</h2>
        <p class="wrapped-role-line">${s.title} • ${s.role}</p>
        <p class="wrapped-desc-line">${s.note}</p>
      `;
    }
    return `
      <span class="wrapped-hero-kicker">${s.badge} • ${s.tag}</span>
      <h2 class="wrapped-giant-title ${s.featured ? 'is-gold' : ''}">${s.name}</h2>
      <p class="wrapped-desc-line">${s.desc}</p>
    `;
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
    backdrop.className = `wrapped-backdrop theme-${s.theme || 'navy-gold'}`;
    backdropImg.removeAttribute('src');

    const closingBtn = document.getElementById('wrappedToClosingBtn');
    const hintText = document.getElementById('wrappedHintText');
    if (idx === total - 1) {
      closingBtn.style.display = 'inline-flex';
      hintText.style.display = 'none';
    } else {
      closingBtn.style.display = 'none';
      hintText.style.display = 'block';
    }

    const stage = document.getElementById('wrappedStage');
    const hasSuspense = Boolean(s.buildUp || s.introTitle);
    const slideDuration = hasSuspense ? 8400 : STORY_DURATION_MS;
    startWrappedTimer(slideDuration);

    // 1. Intro beat for Slide 1 OR Mystery '?' Suspense beat for Winners & Awards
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
        gsap.fromTo(stage.firstElementChild, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.4 });
        gsap.fromTo(
          stage.querySelectorAll('.buildup-word'),
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: 0.38, stagger: 0.065, ease: 'power2.out' }
        );
      }
      const ok = await pausableDelay(1750, token);
      if (!ok) return;
      if (hasGSAP && stage.firstElementChild) {
        gsap.to(stage.firstElementChild, { opacity: 0, scale: 1.06, duration: 0.24, ease: 'power2.in' });
        const okFade = await pausableDelay(240, token);
        if (!okFade) return;
      }
    } else if (s.buildUp && !prefersReducedMotion) {
      stage.innerHTML = `
        <div class="wrapped-mystery-box">
          <div class="wrapped-mystery-q">?</div>
          <p class="wrapped-buildup">${formatWords(s.buildUp)}</p>
        </div>`;
      if (hasGSAP) {
        gsap.fromTo(stage.firstElementChild, { opacity: 0, scale: 0.92 }, { opacity: 1, scale: 1, duration: 0.45, ease: 'power3.out' });
        gsap.fromTo(
          stage.querySelectorAll('.buildup-word'),
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: 0.38, stagger: 0.065, ease: 'power2.out' }
        );
      }
      const ok = await pausableDelay(2250, token);
      if (!ok) return;
      if (hasGSAP && stage.firstElementChild) {
        gsap.to(stage.firstElementChild, { opacity: 0, scale: 1.06, duration: 0.24, ease: 'power2.in' });
        const okFade = await pausableDelay(240, token);
        if (!okFade) return;
      }
    }

    // 2. Swing Reveal + Backdrop Photo + Sparkles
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
            duration: 1.4,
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
        { opacity: 0, y: 34, scale: 0.88, rotation: -1.5 },
        { opacity: 1, y: 0, scale: 1, rotation: 0, duration: 0.65, stagger: 0.09, ease: 'back.out(1.25)' }
      );
    }

    if (s.featured || s.type === 'winner') {
      SOUND.playSparkle();
      spawnSparkleBurst(window.innerWidth * 0.5, window.innerHeight * 0.42, 30);
      setTimeout(() => spawnSparkleBurst(window.innerWidth * 0.25, window.innerHeight * 0.35, 16), 240);
      setTimeout(() => spawnSparkleBurst(window.innerWidth * 0.75, window.innerHeight * 0.38, 16), 480);
    } else if (s.type === 'award') {
      SOUND.playSoftClick();
      spawnSparkleBurst(window.innerWidth * 0.5, window.innerHeight * 0.44, 14);
    }
  }

  function initPhaseWrapped() {
    const stage = document.getElementById('wrappedStage');
    const pauseBtn = document.getElementById('wrappedPauseBtn');
    const total = DATA.wrapped.slides.length;
    let pressStartTime = 0;

    if (pauseBtn) {
      pauseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.wrappedPausedManual = !state.wrappedPausedManual;
        pauseBtn.textContent = state.wrappedPausedManual ? '▶' : '⏸';
        SOUND.playSoftClick();
      });
    }

    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#wrappedPauseBtn') || e.target.closest('#wrappedToClosingBtn')) return;
      pressStartTime = performance.now();
      state.wrappedHoldPaused = true;
    });

    const releaseHold = (e, shouldNavigate) => {
      const heldMs = performance.now() - pressStartTime;
      state.wrappedHoldPaused = false;

      if (e && (e.target.closest('#wrappedPauseBtn') || e.target.closest('#wrappedToClosingBtn'))) return;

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
            stopWrappedTimer();
            switchPhase('phaseClosing');
          }
        }
      }
    };

    stage.addEventListener('pointerup', (e) => releaseHold(e, true));
    stage.addEventListener('pointercancel', (e) => releaseHold(e, false));
    stage.addEventListener('pointerleave', () => {
      state.wrappedHoldPaused = false;
    });

    document.getElementById('wrappedToClosingBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      SOUND.playSparkle();
      stopWrappedTimer();
      switchPhase('phaseClosing');
    });
  }

  /* ---------------------------------------------------------
     PHASE 6: CLEAN 1-PAGE CLOSING HERO + ANONYMOUS GUESTBOOK
     --------------------------------------------------------- */
  function loadComments() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [...DATA.initialComments];
  }

  function saveComments(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {}
  }

  function renderComments() {
    const listEl = document.getElementById('commentsList');
    const comments = loadComments();
    listEl.innerHTML = '';

    comments.forEach((c) => {
      const card = document.createElement('article');
      card.className = 'comment-item';

      const meta = document.createElement('div');
      meta.className = 'comment-meta';

      const strong = document.createElement('strong');
      strong.textContent = c.name || 'Anonim';

      const body = document.createElement('p');
      body.textContent = c.text;

      meta.appendChild(strong);
      card.appendChild(meta);
      card.appendChild(body);
      listEl.appendChild(card);
    });
  }

  function initPhaseClosing() {
    renderComments();

    const form = document.getElementById('commentForm');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const rawName = document.getElementById('commentName').value.trim();
      const name = rawName || 'Anonim';
      const text = document.getElementById('commentMessage').value.trim();
      if (!text) return;

      SOUND.playSparkle();
      const comments = loadComments();
      comments.unshift({ name, text });
      saveComments(comments);
      renderComments();
      form.reset();
    });
  }

  /* ---------------------------------------------------------
     Bootstrap
     --------------------------------------------------------- */
  document.addEventListener('DOMContentLoaded', () => {
    initAmbientCanvas();
    initSoundToggle();
    initPhaseOpening();
    initPhaseLetter();
    initPhaseFilm();
    initPhaseInstagram();
    initPhaseWrapped();
    initPhaseClosing();
  });
})();
