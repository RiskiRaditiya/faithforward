/**
 * Main Application Logic for IMIP Wrapped 2026 — Kabinet Muharrik (V2)
 * Handles 6 cinematic phases, progressive navy ink spread, 3D flip SPM letter,
 * living Polaroid Motion Film, direct-hotspot IG Post Viewer, and Status-style Wrapped.
 */

(function () {
  'use strict';

  const DATA = window.IMIP_DATA;
  const SOUND = window.soundEngine;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGSAP = typeof window.gsap !== 'undefined';

  const STORAGE_KEY = 'imip_muharrik_comments_v2';

  const state = {
    currentPhase: 'phaseOpening',
    openingStarted: false,
    filmRunning: false,
    activeDept: null,
    activeSlideIdx: 0,
    wrappedIdx: 0,
    wrappedTimerRAF: null,
    wrappedElapsed: 0,
    wrappedLastTick: 0,
    wrappedPaused: false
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
     Ambient Particle Canvas
     --------------------------------------------------------- */
  function initAmbientCanvas() {
    const canvas = document.getElementById('ambientCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const particles = Array.from({ length: 40 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 2.0,
      vx: (Math.random() - 0.5) * 0.2,
      vy: -0.14 - Math.random() * 0.32,
      alpha: 0.14 + Math.random() * 0.42,
      gold: Math.random() > 0.45
    }));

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
     PHASE 1: OPENING (No Logo -> Progressive Navy Spread -> Slow Typewriter)
     --------------------------------------------------------- */
  async function typeText(el, text, charMs = 68) {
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

    // Origin for progressive dark -> navy ink spread
    const spreadLayer = document.getElementById('navySpreadLayer');
    if (spreadLayer && e && typeof e.clientX === 'number') {
      spreadLayer.style.setProperty('--tap-x', `${e.clientX}px`);
      spreadLayer.style.setProperty('--tap-y', `${e.clientY}px`);
    }

    SOUND.playBGM();
    const icon = document.getElementById('soundIcon');
    if (icon) icon.textContent = '🔊';

    const promptEl = document.getElementById('openingPrompt');
    if (promptEl) promptEl.style.opacity = '0';

    // Trigger CSS progressive circle spread
    document.body.classList.remove('bg-pitch-dark');
    document.body.classList.add('bg-navy-theme');

    preloadAllTimelinePhotos();

    // Let navy spread breathe before typing begins
    await delay(1400);

    const quoteEl = document.getElementById('quoteLine');
    for (let i = 0; i < DATA.openingQuotes.length; i++) {
      await typeText(quoteEl, DATA.openingQuotes[i], 68);
      await delay(i === DATA.openingQuotes.length - 1 ? 2400 : 2100);
      if (i < DATA.openingQuotes.length - 1) {
        quoteEl.style.opacity = '0';
        await delay(650);
      }
    }

    // Gentle transition to Phase 2
    switchPhase('phaseLetter');
    animateEnvelopeEntrance();
  }

  function initPhaseOpening() {
    const phaseOpening = document.getElementById('phaseOpening');
    if (!phaseOpening) return;
    phaseOpening.addEventListener('click', runOpeningSequence);
  }

  /* ---------------------------------------------------------
     PHASE 2: WHITE 3D FLIP-ABLE ENVELOPE & OFFICIAL SPM LETTER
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
        { scale: 0.84, y: 26, opacity: 0 },
        { scale: 1, y: 0, opacity: 1, duration: 1.15, ease: 'power3.out' }
      );
    }
  }

  function initPhaseLetter() {
    populateLetter();
    const envCard = document.getElementById('envelopeCard');
    const envScene = document.getElementById('envelopeScene');
    const envWrap = document.getElementById('envelopeWrap');
    const flipBtn = document.getElementById('flipEnvelopeBtn');
    const openSealBtn = document.getElementById('openEnvelopeBtn');
    const openActionBtn = document.getElementById('openEnvelopeActionBtn');
    const paper = document.getElementById('letterPaper');
    const btnStartFilm = document.getElementById('btnStartFilm');

    let isFlipped = false;
    let isOpened = false;

    const toggleFlip = () => {
      if (isOpened) return;
      SOUND.playSoftClick();
      isFlipped = !isFlipped;
      envCard.classList.toggle('is-flipped', isFlipped);
    };

    flipBtn.addEventListener('click', toggleFlip);

    // Click front face to flip to back
    envCard.querySelector('.envelope-face-front').addEventListener('click', () => {
      if (!isFlipped) toggleFlip();
    });

    // Horizontal swipe on envelope to flip front <-> back
    let swipeStartX = 0;
    envScene.addEventListener('pointerdown', (e) => {
      swipeStartX = e.clientX;
    });
    envScene.addEventListener('pointerup', (e) => {
      const dx = e.clientX - swipeStartX;
      if (Math.abs(dx) > 45) {
        toggleFlip();
      }
    });

    const triggerOpenLetter = async () => {
      if (isOpened) return;
      isOpened = true;

      // Ensure envelope is showing back seal before opening
      if (!isFlipped) {
        isFlipped = true;
        envCard.classList.add('is-flipped');
        await delay(550);
      }

      SOUND.playPaperOpen();
      envCard.classList.add('is-opening');
      await delay(600);

      if (hasGSAP && !prefersReducedMotion) {
        gsap.to(envWrap, {
          opacity: 0,
          scale: 0.92,
          y: -24,
          duration: 0.55,
          ease: 'power2.in',
          onComplete: () => {
            envWrap.style.display = 'none';
            paper.classList.add('is-visible');
            paper.setAttribute('aria-hidden', 'false');
            gsap.fromTo(
              paper,
              { y: 40, scale: 0.96, opacity: 0 },
              { y: 0, scale: 1, opacity: 1, duration: 0.95, ease: 'power3.out' }
            );
          }
        });
      } else {
        envWrap.style.display = 'none';
        paper.classList.add('is-visible');
        paper.setAttribute('aria-hidden', 'false');
      }
    };

    openSealBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerOpenLetter();
    });
    openActionBtn.addEventListener('click', triggerOpenLetter);

    btnStartFilm.addEventListener('click', () => {
      SOUND.playSoftClick();
      startMotionFilm();
    });
  }

  /* ---------------------------------------------------------
     PHASE 3: LIVING CENTERED MOTION FILM (VARIED 2-4 PHOTOS)
     --------------------------------------------------------- */
  async function startMotionFilm() {
    if (state.filmRunning) return;
    state.filmRunning = true;

    const bridge = document.getElementById('filmEndBridge');
    bridge.classList.remove('is-visible');
    bridge.setAttribute('aria-hidden', 'true');

    document.body.classList.add('film-locked');
    switchPhase('phaseFilm');

    const events = DATA.timelineEvents;
    const perEventMs = 4600;
    const totalMs = events.length * perEventMs;

    const progressBar = document.getElementById('filmProgressBar');
    const counterEl = document.getElementById('filmCounter');
    const dateEl = document.getElementById('filmDateBadge');
    const titleEl = document.getElementById('filmEventTitle');
    const captionEl = document.getElementById('filmEventCaption');
    const textOverlay = document.getElementById('filmTextOverlay');
    const wallEl = document.getElementById('polaroidWall');

    const pCards = [
      document.getElementById('polaroid1'),
      document.getElementById('polaroid2'),
      document.getElementById('polaroid3'),
      document.getElementById('polaroid4')
    ];
    const pImgs = [
      document.getElementById('polaroidImg1'),
      document.getElementById('polaroidImg2'),
      document.getElementById('polaroidImg3'),
      document.getElementById('polaroidImg4')
    ];

    if (hasGSAP && !prefersReducedMotion) {
      gsap.set(progressBar, { width: '0%' });
      gsap.to(progressBar, { width: '100%', duration: totalMs / 1000, ease: 'none' });
    } else {
      progressBar.style.width = '100%';
    }

    const rotations = [-4.2, 2.8, -2.4, 3.6];

    for (let i = 0; i < events.length; i++) {
      if (!state.filmRunning) return;
      const ev = events[i];
      const count = ev.photos.length;

      wallEl.className = `polaroid-wall layout-${ev.layout || (count === 2 ? 'duo' : count === 4 ? 'quad' : 'trio')}`;
      counterEl.textContent = `${String(i + 1).padStart(2, '0')} / ${String(events.length).padStart(2, '0')}`;
      dateEl.textContent = ev.dateLabel;
      titleEl.textContent = ev.title;
      captionEl.textContent = ev.caption;

      const activeCards = [];
      const activeImgs = [];

      pCards.forEach((card, idx) => {
        if (idx < count) {
          card.style.display = 'block';
          pImgs[idx].src = ev.photos[idx];
          pImgs[idx].alt = `${ev.title} — dokumentasi ${idx + 1}`;
          activeCards.push(card);
          activeImgs.push(pImgs[idx]);
        } else {
          card.style.display = 'none';
        }
      });

      if (hasGSAP && !prefersReducedMotion) {
        gsap.killTweensOf([textOverlay, ...pCards, ...pImgs]);
        gsap.fromTo(
          textOverlay,
          { opacity: 0, y: 18 },
          { opacity: 1, y: 0, duration: 0.75, ease: 'power3.out' }
        );

        activeCards.forEach((card, idx) => {
          const rot = rotations[idx] * (i % 2 === 0 ? 1 : -0.85);
          gsap.fromTo(
            card,
            { opacity: 0, y: 38, scale: 0.88, rotation: rot * 1.6 },
            {
              opacity: 1,
              y: 0,
              scale: 1,
              rotation: rot,
              duration: 0.85,
              delay: 0.14 * idx,
              ease: 'power3.out'
            }
          );
          gsap.fromTo(
            activeImgs[idx],
            { scale: 1.0, x: idx % 2 === 0 ? -4 : 4 },
            { scale: 1.1, x: idx % 2 === 0 ? 4 : -4, duration: 4.1, ease: 'none' }
          );
        });
      }

      await delay(perEventMs - 550);

      if (hasGSAP && !prefersReducedMotion) {
        gsap.to([textOverlay, ...activeCards], {
          opacity: 0,
          y: -14,
          duration: 0.5,
          ease: 'power2.in'
        });
      }
      await delay(550);
    }

    // Breathing pause before bridge
    await delay(1050);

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
    document.getElementById('btnToInstagram').addEventListener('click', () => {
      SOUND.playSparkle();
      switchPhase('phaseInstagram');
    });
  }

  /* ---------------------------------------------------------
     PHASE 4: INSTAGRAM FEED & AUTHENTIC POST DIALOG WITH HOTSPOTS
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

    // Render clickable hotspots right over each person in this slide
    const hotspotsLayer = document.getElementById('igHotspotsLayer');
    hotspotsLayer.innerHTML = '';
    slide.members.forEach((m) => {
      const spot = document.createElement('button');
      spot.type = 'button';
      spot.className = 'person-hotspot';
      spot.style.left = `${m.x}%`;
      spot.style.top = `${m.y}%`;
      spot.setAttribute('data-short', m.name.split(' ')[0]);
      spot.setAttribute('aria-label', `Baca pesan untuk ${m.name}`);
      spot.addEventListener('click', (e) => {
        e.stopPropagation();
        showPersonSheet(m);
      });
      hotspotsLayer.appendChild(spot);
    });

    // Update carousel badge, arrows, and dots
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

    // Clicking blurred upper image dismisses sheet back to hotspots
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

    // Swipe carousel left/right on IG photo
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
     PHASE 5: IG/WA STATUS-STYLE IMIP WRAPPED (11 SLIDES)
     --------------------------------------------------------- */
  const STORY_DURATION_MS = 6200;

  function stopWrappedTimer() {
    if (state.wrappedTimerRAF) {
      cancelAnimationFrame(state.wrappedTimerRAF);
      state.wrappedTimerRAF = null;
    }
  }

  function startWrappedTimer() {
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
        const pct = Math.min(100, (state.wrappedElapsed / STORY_DURATION_MS) * 100);
        const activeFill = document.getElementById(`wrappedFill${state.wrappedIdx}`);
        if (activeFill) activeFill.style.width = `${pct}%`;

        if (state.wrappedElapsed >= STORY_DURATION_MS) {
          if (state.wrappedIdx < total - 1) {
            state.wrappedIdx++;
            renderWrappedSlide();
            return;
          } else {
            // Stay calmly at 100% on final slide so user clicks Menuju Penutupan
            stopWrappedTimer();
            return;
          }
        }
      }

      state.wrappedTimerRAF = requestAnimationFrame(loop);
    };

    state.wrappedTimerRAF = requestAnimationFrame(loop);
  }

  function renderWrappedSlide() {
    const slides = DATA.wrapped.slides;
    const total = slides.length;
    const idx = state.wrappedIdx;
    const s = slides[idx];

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

    const card = document.getElementById('wrappedCard');
    card.classList.toggle('is-featured', Boolean(s.featured));
    card.innerHTML = '';

    if (s.type === 'stats') {
      card.innerHTML = `
        <span class="pill-tag">${s.badge}</span>
        <h2>${s.title}</h2>
        <p class="wrapped-subtitle">${s.subtitle}</p>
        <div class="stats-grid">
          ${s.stats
            .map(
              (st, si) => `
            <div class="stat-box">
              <span class="stat-num" id="statNum${si}">0${st.suffix}</span>
              <span class="stat-lbl">${st.label}</span>
            </div>`
            )
            .join('')}
        </div>
      `;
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
    } else if (s.type === 'winner') {
      card.innerHTML = `
        <span class="pill-tag">${s.badge}</span>
        <h2>${s.title}</h2>
        <div class="winner-card-solo">
          <span class="winner-crown">✦ Paling Bersinar</span>
          <h3 class="winner-name">${s.name}</h3>
          <p class="winner-role">${s.role}</p>
          <p class="winner-note">${s.note}</p>
        </div>
      `;
    } else if (s.type === 'award') {
      card.innerHTML = `
        <span class="pill-tag">${s.badge}</span>
        <div class="single-award-box">
          <span class="award-tag-lg">${s.featured ? '✦ ' : ''}${s.tag}</span>
          <h3>${s.name}</h3>
          <p>${s.desc}</p>
        </div>
      `;
    }

    if (hasGSAP && !prefersReducedMotion) {
      gsap.fromTo(card, { opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1, duration: 0.35, ease: 'power3.out' });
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

    startWrappedTimer();
  }

  function initPhaseWrapped() {
    const card = document.getElementById('wrappedCard');
    const total = DATA.wrapped.slides.length;
    let pressStartTime = 0;

    card.addEventListener('pointerdown', () => {
      pressStartTime = performance.now();
      state.wrappedPaused = true;
    });

    const releaseHold = (e, shouldNavigate) => {
      const heldMs = performance.now() - pressStartTime;
      state.wrappedPaused = false;

      // Short tap (< 240ms) navigates left (30%) / right (70%)
      if (shouldNavigate && heldMs < 240) {
        const rect = card.getBoundingClientRect();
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

    card.addEventListener('pointerup', (e) => releaseHold(e, true));
    card.addEventListener('pointercancel', (e) => releaseHold(e, false));
    card.addEventListener('pointerleave', () => {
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
     PHASE 6: FULL-PAGE CLOSING HERO + ANONYMOUS GUESTBOOK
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

    document.getElementById('btnReplay').addEventListener('click', () => {
      SOUND.playSoftClick();
      window.location.reload();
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
