/**
 * Main Application Logic for IMIP Wrapped 2026 — Kabinet Muharrik
 * Orchestrates 6 cinematic phases, GSAP motion timelines, View Transitions, and native <dialog> modals.
 */

(function () {
  'use strict';

  const DATA = window.IMIP_DATA;
  const SOUND = window.soundEngine;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGSAP = typeof window.gsap !== 'undefined';

  const STORAGE_KEY = 'imip_muharrik_comments_v1';

  const state = {
    currentPhase: 'phaseOpening',
    openingStarted: false,
    filmTimers: [],
    filmRunning: false,
    activeDept: null,
    activeMemberIdx: 0,
    wrappedIdx: 0
  };

  /* ---------------------------------------------------------
     Utility: View Transition wrapper & Sleep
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
    DATA.timelineEvents.forEach((ev) => {
      ev.photos.forEach((p) => preloadImage(p));
    });
  }

  /* ---------------------------------------------------------
     Global Ambient Particle Canvas
     --------------------------------------------------------- */
  function initAmbientCanvas() {
    const canvas = document.getElementById('ambientCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const particles = Array.from({ length: 42 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 2.1,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -0.15 - Math.random() * 0.35,
      alpha: 0.15 + Math.random() * 0.45,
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

  /* ---------------------------------------------------------
     Sound Toggle Button
     --------------------------------------------------------- */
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
     PHASE 1: OPENING (Dark -> Navy -> Typewriter)
     --------------------------------------------------------- */
  async function typeText(el, text, charMs = 42) {
    el.classList.add('typing');
    el.textContent = '';
    for (let i = 0; i < text.length; i++) {
      el.textContent += text[i];
      if (i % 3 === 0) SOUND.playTypeTick();
      await delay(prefersReducedMotion ? 5 : charMs);
    }
    el.classList.remove('typing');
  }

  async function runOpeningSequence() {
    if (state.openingStarted) return;
    state.openingStarted = true;

    SOUND.playBGM();
    const icon = document.getElementById('soundIcon');
    if (icon) icon.textContent = '🔊';

    const promptEl = document.getElementById('openingPrompt');
    if (promptEl) promptEl.style.opacity = '0';

    // Dark -> Deep Navy transition
    document.body.classList.remove('bg-pitch-dark');
    document.body.classList.add('bg-navy-theme');

    preloadAllTimelinePhotos();

    const emblemBlur = document.getElementById('emblemBlur');
    const emblemClear = document.getElementById('emblemClear');
    const brandTitle = document.getElementById('openingBrandTitle');

    if (hasGSAP && !prefersReducedMotion) {
      gsap.to(emblemBlur, { opacity: 0, scale: 1.06, duration: 1.8, ease: 'power2.out' });
      gsap.to(emblemClear, { opacity: 1, scale: 1, duration: 2.0, delay: 0.35, ease: 'power2.out' });
      gsap.to(brandTitle, { opacity: 1, y: 0, duration: 1.4, delay: 0.9, ease: 'power3.out' });
    } else {
      emblemBlur.style.opacity = '0';
      emblemClear.style.opacity = '1';
      brandTitle.style.opacity = '1';
      brandTitle.style.transform = 'translateY(0)';
    }

    await delay(1400);

    const quoteEl = document.getElementById('quoteLine');
    for (let i = 0; i < DATA.openingQuotes.length; i++) {
      await typeText(quoteEl, DATA.openingQuotes[i], 38);
      await delay(i === DATA.openingQuotes.length - 1 ? 1500 : 1100);
    }

    // Move to Phase 2 (Envelope rises)
    switchPhase('phaseLetter');
    animateEnvelopeEntrance();
  }

  function initPhaseOpening() {
    const phaseOpening = document.getElementById('phaseOpening');
    if (!phaseOpening) return;
    phaseOpening.addEventListener('click', runOpeningSequence);
  }

  /* ---------------------------------------------------------
     PHASE 2: ENVELOPE & LETTER
     --------------------------------------------------------- */
  function populateLetter() {
    const l = DATA.letter;
    document.getElementById('letterDate').textContent = l.date;
    document.getElementById('letterRecipient').textContent = l.recipient;

    const pWrap = document.getElementById('letterParagraphs');
    pWrap.innerHTML = '';
    l.paragraphs.forEach((txt) => {
      const p = document.createElement('p');
      p.textContent = txt;
      pWrap.appendChild(p);
    });

    document.getElementById('letterClosingLine').textContent = l.closingLine;
    document.getElementById('letterSignerName').textContent = l.signerName;
    document.getElementById('letterSignerRole').textContent = l.signerRole;
    document.getElementById('letterSignature').src = l.signatureImg;
    document.getElementById('letterStamp').src = l.stampImg;
  }

  function animateEnvelopeEntrance() {
    const envWrap = document.getElementById('envelopeWrap');
    if (hasGSAP && !prefersReducedMotion && envWrap) {
      gsap.fromTo(
        envWrap,
        { y: 90, opacity: 0 },
        { y: 0, opacity: 1, duration: 1.15, ease: 'power3.out' }
      );
    }
  }

  function initPhaseLetter() {
    populateLetter();
    const envBtn = document.getElementById('envelopeBtn');
    const envWrap = document.getElementById('envelopeWrap');
    const paper = document.getElementById('letterPaper');
    const btnStartFilm = document.getElementById('btnStartFilm');

    let opened = false;
    envBtn.addEventListener('click', async () => {
      if (opened) return;
      opened = true;
      SOUND.playPaperOpen();
      envBtn.classList.add('is-open');

      await delay(750);

      if (hasGSAP && !prefersReducedMotion) {
        gsap.to(envWrap, {
          opacity: 0,
          y: -30,
          duration: 0.5,
          onComplete: () => {
            envWrap.style.display = 'none';
            paper.classList.add('is-visible');
            paper.setAttribute('aria-hidden', 'false');
            gsap.fromTo(
              paper,
              { y: 50, opacity: 0 },
              { y: 0, opacity: 1, duration: 0.9, ease: 'power3.out' }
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
     PHASE 3: AUTO-PLAY MOTION FILM (NO PAUSE, NO SCROLL)
     --------------------------------------------------------- */
  function clearFilmTimers() {
    state.filmTimers.forEach((id) => clearTimeout(id));
    state.filmTimers = [];
  }

  async function startMotionFilm() {
    if (state.filmRunning) return;
    state.filmRunning = true;
    clearFilmTimers();

    const bridge = document.getElementById('filmEndBridge');
    bridge.classList.remove('is-visible');
    bridge.setAttribute('aria-hidden', 'true');

    document.body.classList.add('film-locked');
    switchPhase('phaseFilm');

    const events = DATA.timelineEvents;
    const perEventMs = 3650;
    const totalMs = events.length * perEventMs;

    const progressBar = document.getElementById('filmProgressBar');
    const counterEl = document.getElementById('filmCounter');
    const dateEl = document.getElementById('filmDateBadge');
    const titleEl = document.getElementById('filmEventTitle');
    const captionEl = document.getElementById('filmEventCaption');
    const textOverlay = document.getElementById('filmTextOverlay');

    const pCards = [
      document.getElementById('polaroid1'),
      document.getElementById('polaroid2'),
      document.getElementById('polaroid3')
    ];
    const pImgs = [
      document.getElementById('polaroidImg1'),
      document.getElementById('polaroidImg2'),
      document.getElementById('polaroidImg3')
    ];

    if (hasGSAP && !prefersReducedMotion) {
      gsap.set(progressBar, { width: '0%' });
      gsap.to(progressBar, {
        width: '100%',
        duration: totalMs / 1000,
        ease: 'none'
      });
    } else {
      progressBar.style.width = '100%';
    }

    const tilts = [-4.5, 2.5, -2.5];

    for (let i = 0; i < events.length; i++) {
      if (!state.filmRunning) return;
      const ev = events[i];

      counterEl.textContent = `${String(i + 1).padStart(2, '0')} / ${String(events.length).padStart(2, '0')}`;
      dateEl.textContent = ev.dateLabel;
      titleEl.textContent = ev.title;
      captionEl.textContent = ev.caption;

      pImgs.forEach((img, idx) => {
        img.src = ev.photos[idx % ev.photos.length];
        img.alt = `${ev.title} — dokumentasi ${idx + 1}`;
      });

      if (hasGSAP && !prefersReducedMotion) {
        gsap.killTweensOf([textOverlay, ...pCards, ...pImgs]);
        gsap.fromTo(
          textOverlay,
          { opacity: 0, y: 18 },
          { opacity: 1, y: 0, duration: 0.65, ease: 'power3.out' }
        );

        pCards.forEach((card, idx) => {
          const rot = tilts[idx] + (i % 2 === 0 ? 1 : -1) * 1.2;
          gsap.fromTo(
            card,
            { opacity: 0, y: 36, scale: 0.92, rotation: rot * 1.5 },
            {
              opacity: 1,
              y: idx === 1 ? -8 : 8,
              scale: 1,
              rotation: rot,
              duration: 0.8,
              delay: 0.14 * idx,
              ease: 'power3.out'
            }
          );
          gsap.fromTo(
            pImgs[idx],
            { scale: 1.0 },
            { scale: 1.09, duration: 3.2, ease: 'none' }
          );
        });
      }

      await delay(perEventMs - 450);

      if (hasGSAP && !prefersReducedMotion && i < events.length - 1) {
        gsap.to([textOverlay, ...pCards], {
          opacity: 0,
          y: -14,
          duration: 0.4,
          ease: 'power2.in'
        });
      }
      await delay(450);
    }

    document.body.classList.remove('film-locked');
    state.filmRunning = false;

    bridge.classList.add('is-visible');
    bridge.setAttribute('aria-hidden', 'false');
    if (hasGSAP && !prefersReducedMotion) {
      gsap.fromTo(bridge, { opacity: 0 }, { opacity: 1, duration: 0.9, ease: 'power2.out' });
    }
  }

  function initPhaseFilm() {
    document.getElementById('btnToInstagram').addEventListener('click', () => {
      SOUND.playSparkle();
      switchPhase('phaseInstagram');
    });
  }

  /* ---------------------------------------------------------
     PHASE 4: INTERACTIVE INSTAGRAM FEED & DIALOGS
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
        btn.setAttribute('aria-label', `${post.title} — ${post.members.length} pengurus`);
        const countBadge =
          post.members.length > 1
            ? `<span class="ig-tile-carousel-badge">1/${post.members.length}</span>`
            : '';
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

  function renderActiveMember(revealImmediately = false) {
    const dept = state.activeDept;
    if (!dept) return;
    const member = dept.members[state.activeMemberIdx];
    if (!member) return;

    const spotlight = document.getElementById('memberSpotlight');
    const img = document.getElementById('spotlightImg');
    const roleEl = document.getElementById('spotlightRole');
    const nameEl = document.getElementById('spotlightName');
    const msgEl = document.getElementById('spotlightMessage');
    const counterEl = document.getElementById('memberCounter');

    img.src = member.photo;
    img.alt = member.name;
    roleEl.textContent = member.role;
    nameEl.textContent = member.name;
    msgEl.textContent = `“${member.message}”`;
    counterEl.textContent = `${state.activeMemberIdx + 1} / ${dept.members.length}`;

    if (revealImmediately) {
      spotlight.classList.add('is-revealed');
    } else {
      spotlight.classList.remove('is-revealed');
    }

    // Update chip active states
    const chips = document.querySelectorAll('#memberSelectorList .member-chip');
    chips.forEach((c, idx) => {
      c.classList.toggle('is-active', idx === state.activeMemberIdx);
    });

    document.getElementById('prevMemberBtn').disabled = dept.members.length <= 1;
    document.getElementById('nextMemberBtn').disabled = dept.members.length <= 1;
  }

  function openDeptDialog(dept) {
    SOUND.playSparkle();
    state.activeDept = dept;
    state.activeMemberIdx = 0;

    const dlg = document.getElementById('deptDialog');
    document.getElementById('deptDialogSub').textContent = dept.subtitle;
    document.getElementById('deptDialogTitle').textContent = dept.title;
    document.getElementById('deptCaption').textContent = dept.caption;

    const chipsWrap = document.getElementById('memberSelectorList');
    chipsWrap.innerHTML = '';
    dept.members.forEach((m, idx) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'member-chip' + (idx === 0 ? ' is-active' : '');
      chip.textContent = m.name.split(' ').slice(0, 2).join(' ');
      chip.addEventListener('click', () => {
        SOUND.playSoftClick();
        state.activeMemberIdx = idx;
        renderActiveMember(true); // Clicking a person blurs photo & reveals message immediately
      });
      chipsWrap.appendChild(chip);
    });

    renderActiveMember(false);
    dlg.showModal();
  }

  function setupDialogDismiss(dlg, closeBtn) {
    closeBtn.addEventListener('click', () => {
      SOUND.playSoftClick();
      dlg.close();
    });
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) {
        dlg.close();
      }
    });
  }

  function initPhaseInstagram() {
    renderInstagramGrid();

    const deptDialog = document.getElementById('deptDialog');
    const infoDialog = document.getElementById('infoDialog');
    setupDialogDismiss(deptDialog, document.getElementById('deptDialogClose'));
    setupDialogDismiss(infoDialog, document.getElementById('infoDialogClose'));

    const spotlight = document.getElementById('memberSpotlight');
    const toggleReveal = () => {
      SOUND.playSoftClick();
      spotlight.classList.toggle('is-revealed');
    };
    spotlight.addEventListener('click', toggleReveal);
    spotlight.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleReveal();
      }
    });

    document.getElementById('prevMemberBtn').addEventListener('click', () => {
      if (!state.activeDept) return;
      SOUND.playSoftClick();
      const len = state.activeDept.members.length;
      state.activeMemberIdx = (state.activeMemberIdx - 1 + len) % len;
      renderActiveMember(true);
    });

    document.getElementById('nextMemberBtn').addEventListener('click', () => {
      if (!state.activeDept) return;
      SOUND.playSoftClick();
      const len = state.activeDept.members.length;
      state.activeMemberIdx = (state.activeMemberIdx + 1) % len;
      renderActiveMember(true);
    });

    document.getElementById('btnToWrapped').addEventListener('click', () => {
      SOUND.playSparkle();
      state.wrappedIdx = 0;
      renderWrappedSlide();
      switchPhase('phaseWrapped');
    });
  }

  /* ---------------------------------------------------------
     PHASE 5: IMIP WRAPPED 2026 (5 STORY SLIDES)
     --------------------------------------------------------- */
  function renderWrappedSlide() {
    const w = DATA.wrapped;
    const idx = state.wrappedIdx;
    const total = 5;

    const barsWrap = document.getElementById('wrappedProgressBars');
    barsWrap.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const seg = document.createElement('div');
      seg.className = 'wrapped-seg' + (i < idx ? ' is-done' : i === idx ? ' is-active' : '');
      seg.innerHTML = '<div class="wrapped-seg-fill"></div>';
      barsWrap.appendChild(seg);
    }

    document.getElementById('wrappedSlideLabel').textContent = `${idx + 1} / ${total}`;

    const card = document.getElementById('wrappedCard');
    card.innerHTML = '';

    if (idx === 0) {
      card.innerHTML = `
        <span class="pill-tag">REKAP 1 PERIODE</span>
        <h2>Perjalanan Kabinet Muharrik dalam Angka</h2>
        <div class="stats-grid">
          ${w.overviewStats
            .map(
              (s, si) => `
            <div class="stat-box">
              <span class="stat-num" id="statNum${si}">0${s.suffix}</span>
              <span class="stat-lbl">${s.label}</span>
            </div>`
            )
            .join('')}
        </div>
      `;
      if (hasGSAP && !prefersReducedMotion) {
        w.overviewStats.forEach((s, si) => {
          const obj = { val: 0 };
          gsap.to(obj, {
            val: s.value,
            duration: 1.2,
            ease: 'power2.out',
            onUpdate: () => {
              const el = document.getElementById(`statNum${si}`);
              if (el) el.textContent = Math.round(obj.val) + s.suffix;
            }
          });
        });
      } else {
        w.overviewStats.forEach((s, si) => {
          const el = document.getElementById(`statNum${si}`);
          if (el) el.textContent = s.value + s.suffix;
        });
      }
    } else if (idx === 1 || idx === 2) {
      const personAward = idx === 1 ? w.ikhwanAktif : w.akhwatAktif;
      card.innerHTML = `
        <span class="pill-tag">${personAward.badge}</span>
        <h2>${personAward.title}</h2>
        <div class="winner-card">
          <span class="winner-crown">✦ Paling Bersinar</span>
          <h3 class="winner-name">${personAward.winner.name}</h3>
          <p class="winner-role">${personAward.winner.role}</p>
          <p class="winner-note">${personAward.winner.note}</p>
        </div>
        <div class="nominee-list">
          ${personAward.nominees
            .map(
              (n) => `
            <div class="nominee-row">
              <strong>${n.name}</strong>
              <span>${n.role}</span>
            </div>`
            )
            .join('')}
        </div>
      `;
    } else if (idx === 3 || idx === 4) {
      const groupAward = idx === 3 ? w.departemenAwards : w.prokerAwards;
      card.innerHTML = `
        <span class="pill-tag">${groupAward.badge}</span>
        <h2>${groupAward.title}</h2>
        <div class="award-grid">
          ${groupAward.items
            .map(
              (it) => `
            <div class="award-item">
              <span class="award-tag">${it.tag}</span>
              <h4>${it.name}</h4>
              <p>${it.desc}</p>
            </div>`
            )
            .join('')}
        </div>
      `;
    }

    if (hasGSAP && !prefersReducedMotion) {
      gsap.fromTo(card, { opacity: 0, y: 16, scale: 0.98 }, { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: 'power3.out' });
    }

    const prevBtn = document.getElementById('wrappedPrevBtn');
    const nextBtn = document.getElementById('wrappedNextBtn');
    prevBtn.disabled = idx === 0;
    nextBtn.textContent = idx === total - 1 ? 'Menuju Penutupan →' : 'Selanjutnya →';
  }

  function initPhaseWrapped() {
    document.getElementById('wrappedPrevBtn').addEventListener('click', () => {
      if (state.wrappedIdx > 0) {
        SOUND.playSoftClick();
        state.wrappedIdx--;
        renderWrappedSlide();
      }
    });

    document.getElementById('wrappedNextBtn').addEventListener('click', () => {
      SOUND.playSparkle();
      if (state.wrappedIdx < 4) {
        state.wrappedIdx++;
        renderWrappedSlide();
      } else {
        switchPhase('phaseClosing');
      }
    });
  }

  /* ---------------------------------------------------------
     PHASE 6: CLOSING & GUESTBOOK COMMENTS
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
      strong.textContent = c.name;

      const badge = document.createElement('span');
      badge.textContent = c.divisi;

      const body = document.createElement('p');
      body.textContent = c.text;

      meta.appendChild(strong);
      meta.appendChild(badge);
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
      const name = document.getElementById('commentName').value.trim();
      const divisi = document.getElementById('commentDivision').value;
      const text = document.getElementById('commentMessage').value.trim();
      if (!name || !text) return;

      SOUND.playSparkle();
      const comments = loadComments();
      comments.unshift({ name, divisi, text });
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
