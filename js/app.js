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
  const STORY_DURATION_MS = 6400;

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
    wrappedPaused: false,
    wrappedRenderToken: 0
  };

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

  /* ---------------------------------------------------------
     Organic Venom / Liquid Ink Spread (Dark -> Deep Navy)
     --------------------------------------------------------- */
  function runVenomSpread(originX, originY) {
    const canvas = document.getElementById('venomCanvas');
    if (!canvas) return;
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
        // Multi-tendril organic venom boundary that smooths out at t -> 1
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

      // Subtle glowing navy-blue rim along spreading edge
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

    document.body.classList.remove('bg-pitch-dark');
    document.body.classList.add('bg-navy-theme');

    const ox = e && typeof e.clientX === 'number' ? e.clientX : undefined;
    const oy = e && typeof e.clientY === 'number' ? e.clientY : undefined;
    runVenomSpread(ox, oy);
    preloadAllTimelinePhotos();

    await delay(1450);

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
    const openSealBtn = document.getElementById('openEnvelopeBtn');
    const paper = document.getElementById('letterPaper');
    const btnStartFilm = document.getElementById('btnStartFilm');

    state.envAngle = 0;
    let isOpened = false;
    let startX = 0;
    let swiped = false;

    const rotateBy = (deltaDeg) => {
      if (isOpened) return;
      SOUND.playSoftClick();
      state.envAngle += deltaDeg;
      envCard.style.transform = `rotateY(${state.envAngle}deg)`;
    };

    const isShowingBack = () => Math.abs((state.envAngle % 360 + 360) % 360 - 180) < 1;

    envScene.addEventListener('pointerdown', (e) => {
      startX = e.clientX;
      swiped = false;
    });

    envScene.addEventListener('pointerup', (e) => {
      if (isOpened) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 35) {
        swiped = true;
        // Right swipe (+180) rotates rightward; left swipe (-180) rotates leftward
        rotateBy(dx > 0 ? 180 : -180);
      }
    });

    // Tapping front face without dragging flips it to back
    envCard.querySelector('.envelope-face-front').addEventListener('click', () => {
      if (swiped || isOpened) return;
      if (!isShowingBack()) rotateBy(180);
    });

    openSealBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (swiped || isOpened) return;
      isOpened = true;

      SOUND.playPaperOpen();
      envCard.classList.add('is-opening');
      await delay(620);

      if (hasGSAP && !prefersReducedMotion) {
        gsap.to(envWrap, {
          opacity: 0,
          scale: 0.92,
          y: -24,
          duration: 0.52,
          ease: 'power2.in',
          onComplete: () => {
            envWrap.style.display = 'none';
            paper.classList.add('is-visible');
            paper.setAttribute('aria-hidden', 'false');
            gsap.fromTo(
              paper,
              { y: 36, scale: 0.96, opacity: 0 },
              { y: 0, scale: 1, opacity: 1, duration: 0.9, ease: 'power3.out' }
            );
          }
        });
      } else {
        envWrap.style.display = 'none';
        paper.classList.add('is-visible');
        paper.setAttribute('aria-hidden', 'false');
      }
    });

    btnStartFilm.addEventListener('click', () => {
      SOUND.playSoftClick();
      startMotionFilm();
    });
  }

  /* ---------------------------------------------------------
     PHASE 3: HYBRID CREDIT-SCENE MOTION FILM (OVERLAPPING & INTERACTIVE)
     --------------------------------------------------------- */
  function buildSceneMarkup(ev) {
    const photos = ev.photos;
    const style = ev.sceneStyle || 'gallery';
    let mediaHTML = '';

    if (style === 'cinema') {
      const floats = photos.slice(1).map(
        (p, idx) =>
          `<div class="polaroid-card cinema-float f-${idx + 1}"><img src="${p}" alt="${ev.title}"></div>`
      );
      mediaHTML = `
        <div class="scene-cinema-grid">
          <div class="cinema-hero"><img src="${photos[0]}" alt="${ev.title}"></div>
          ${floats.join('')}
        </div>`;
    } else if (style === 'filmstrip') {
      const frames = photos.map(
        (p) => `<div class="filmstrip-frame"><img src="${p}" alt="${ev.title}"></div>`
      );
      mediaHTML = `
        <div class="scene-filmstrip-wrap">
          <div class="scene-filmstrip-track">${frames.join('')}</div>
        </div>`;
    } else if (style === 'split') {
      const side = photos.slice(1, 3).map(
        (p) => `<div class="polaroid-card split-sub"><img src="${p}" alt="${ev.title}"></div>`
      );
      mediaHTML = `
        <div class="scene-split-grid">
          <div class="polaroid-card split-main"><img src="${photos[0]}" alt="${ev.title}"></div>
          <div class="split-side-col">${side.join('')}</div>
        </div>`;
    } else {
      const cards = photos.map(
        (p, idx) =>
          `<div class="polaroid-card gallery-card" style="transform: rotate(${idx % 2 === 0 ? -3.5 : 3.2}deg)"><img src="${p}" alt="${ev.title}"></div>`
      );
      mediaHTML = `<div class="scene-gallery-grid">${cards.join('')}</div>`;
    }

    return `
      <div class="scene-text-block">
        <span class="scene-date-pill">${ev.dateLabel}</span>
        <h2 class="scene-title">${ev.title}</h2>
        <p class="scene-caption">${ev.caption}</p>
      </div>
      <div class="scene-media">${mediaHTML}</div>
    `;
  }

  function animateSceneLayer(layer, ev, holdMs) {
    if (!hasGSAP || prefersReducedMotion) {
      layer.style.opacity = '1';
      return;
    }

    gsap.killTweensOf(layer);
    const textBlock = layer.querySelector('.scene-text-block');
    const imgs = layer.querySelectorAll('img');
    const style = ev.sceneStyle || 'gallery';

    gsap.fromTo(layer, { opacity: 0 }, { opacity: 1, duration: 0.7, ease: 'power2.out' });
    gsap.fromTo(textBlock, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.75, ease: 'power3.out' });

    if (style === 'filmstrip') {
      const track = layer.querySelector('.scene-filmstrip-track');
      if (track) {
        gsap.fromTo(
          track,
          { x: 35 },
          { x: -110, duration: holdMs / 1000 + 0.5, ease: 'none' }
        );
      }
    } else if (style === 'cinema') {
      const hero = layer.querySelector('.cinema-hero img');
      const floats = layer.querySelectorAll('.cinema-float');
      if (hero) gsap.fromTo(hero, { scale: 1.0 }, { scale: 1.11, duration: holdMs / 1000 + 0.5, ease: 'none' });
      floats.forEach((f, idx) => {
        gsap.fromTo(
          f,
          { opacity: 0, y: 26, scale: 0.88 },
          { opacity: 1, y: 0, scale: 1, duration: 0.75, delay: 0.16 * (idx + 1), ease: 'power3.out' }
        );
      });
    } else if (style === 'split') {
      const main = layer.querySelector('.split-main');
      const subs = layer.querySelectorAll('.split-sub');
      if (main) gsap.fromTo(main, { opacity: 0, x: -34 }, { opacity: 1, x: 0, duration: 0.8, ease: 'power3.out' });
      subs.forEach((s, idx) => {
        gsap.fromTo(
          s,
          { opacity: 0, x: 30 },
          { opacity: 1, x: 0, duration: 0.75, delay: 0.15 * (idx + 1), ease: 'power3.out' }
        );
      });
      imgs.forEach((im) => gsap.fromTo(im, { scale: 1.0 }, { scale: 1.08, duration: holdMs / 1000 + 0.4, ease: 'none' }));
    } else {
      const cards = layer.querySelectorAll('.gallery-card');
      cards.forEach((c, idx) => {
        gsap.fromTo(
          c,
          { opacity: 0, y: 34, scale: 0.9 },
          { opacity: 1, y: 0, scale: 1, duration: 0.75, delay: 0.14 * idx, ease: 'power3.out' }
        );
      });
      imgs.forEach((im) => gsap.fromTo(im, { scale: 1.0 }, { scale: 1.08, duration: holdMs / 1000 + 0.4, ease: 'none' }));
    }
  }

  async function startMotionFilm() {
    if (state.filmRunning) return;
    state.filmRunning = true;

    const bridge = document.getElementById('filmEndBridge');
    bridge.classList.remove('is-visible');
    bridge.setAttribute('aria-hidden', 'true');

    document.body.classList.add('film-locked');
    switchPhase('phaseFilm');

    const events = DATA.timelineEvents;
    const perEventMs = 3500;
    const overlapMs = 650;
    const totalMs = events.length * perEventMs;

    const progressBar = document.getElementById('filmProgressBar');
    const counterEl = document.getElementById('filmCounter');
    const sceneA = document.getElementById('filmSceneA');
    const sceneB = document.getElementById('filmSceneB');
    const layers = [sceneA, sceneB];

    if (hasGSAP && !prefersReducedMotion) {
      gsap.set(progressBar, { width: '0%' });
      gsap.to(progressBar, { width: '100%', duration: totalMs / 1000, ease: 'none' });
    } else {
      progressBar.style.width = '100%';
    }

    for (let i = 0; i < events.length; i++) {
      if (!state.filmRunning) return;
      const ev = events[i];
      const activeLayer = layers[i % 2];
      const prevLayer = layers[(i + 1) % 2];

      counterEl.textContent = `${String(i + 1).padStart(2, '0')} / ${String(events.length).padStart(2, '0')}`;

      activeLayer.innerHTML = buildSceneMarkup(ev);
      activeLayer.style.zIndex = '3';
      prevLayer.style.zIndex = '2';

      // Overlapping smooth fade out of previous scene while new one enters
      if (i > 0) {
        if (hasGSAP && !prefersReducedMotion) {
          gsap.to(prevLayer, { opacity: 0, duration: overlapMs / 1000, ease: 'power2.inOut' });
        } else {
          prevLayer.style.opacity = '0';
        }
      }

      animateSceneLayer(activeLayer, ev, perEventMs);
      await delay(perEventMs);
    }

    // Fade out final event smoothly, then pause calmly before bridge
    const lastLayer = layers[(events.length - 1) % 2];
    if (hasGSAP && !prefersReducedMotion) {
      gsap.to(lastLayer, { opacity: 0, duration: 0.75, ease: 'power2.inOut' });
    } else {
      lastLayer.style.opacity = '0';
    }
    await delay(1100);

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
    const stageEl = document.getElementById('filmStage');

    // Micro-parallax & golden sparkle response while watching (without pausing)
    filmEl.addEventListener('pointermove', (e) => {
      if (!state.filmRunning || !stageEl) return;
      const nx = (e.clientX / window.innerWidth - 0.5) * 18;
      const ny = (e.clientY / window.innerHeight - 0.5) * 14;
      stageEl.style.setProperty('--mx', `${nx.toFixed(1)}px`);
      stageEl.style.setProperty('--my', `${ny.toFixed(1)}px`);
    });

    filmEl.addEventListener('pointerdown', (e) => {
      if (!state.filmRunning) return;
      spawnSparkleBurst(e.clientX, e.clientY, 12);
    });

    document.getElementById('btnToInstagram').addEventListener('click', () => {
      SOUND.playSparkle();
      switchPhase('phaseInstagram');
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

    const img = document.getElementById('igSlideImg');
    img.src = slide.img;
    img.alt = dept.title;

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

      if (!state.wrappedPaused) {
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

    // Full-bleed background theme & optional real photo backdrop
    const backdrop = document.getElementById('wrappedBackdrop');
    const backdropImg = document.getElementById('wrappedBackdropImg');
    backdrop.className = `wrapped-backdrop theme-${s.theme || 'navy-gold'}`;
    if (s.backdropImg) {
      backdropImg.src = s.backdropImg;
      backdrop.classList.add('has-photo');
    } else {
      backdropImg.removeAttribute('src');
    }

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
    const slideDuration = s.buildUp ? 7400 : STORY_DURATION_MS;
    startWrappedTimer(slideDuration);

    // Dramatic 1-second suspense build-up for climax slides
    if (s.buildUp && !prefersReducedMotion) {
      stage.innerHTML = `<p class="wrapped-buildup">${s.buildUp}</p>`;
      if (hasGSAP) {
        gsap.fromTo(stage.firstElementChild, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.45 });
      }
      await delay(1100);
      if (token !== state.wrappedRenderToken || state.currentPhase !== 'phaseWrapped') return;
    }

    stage.innerHTML = buildSlideContentHTML(s);

    if (s.type === 'stats') {
      if (hasGSAP && !prefersReducedMotion) {
        s.stats.forEach((st, si) => {
          const obj = { val: 0 };
          gsap.to(obj, {
            val: st.value,
            duration: 1.2,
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
        { opacity: 0, y: 24, scale: 0.96 },
        { opacity: 1, y: 0, scale: 1, duration: 0.55, stagger: 0.08, ease: 'power3.out' }
      );
    }

    if (s.featured || s.type === 'winner') {
      SOUND.playSparkle();
      spawnSparkleBurst(window.innerWidth * 0.5, window.innerHeight * 0.44, 24);
    }
  }

  function initPhaseWrapped() {
    const stage = document.getElementById('wrappedStage');
    const total = DATA.wrapped.slides.length;
    let pressStartTime = 0;

    stage.addEventListener('pointerdown', () => {
      pressStartTime = performance.now();
      state.wrappedPaused = true;
    });

    const releaseHold = (e, shouldNavigate) => {
      const heldMs = performance.now() - pressStartTime;
      state.wrappedPaused = false;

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
      state.wrappedPaused = false;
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
