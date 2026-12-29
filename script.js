(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // HUD & UI elements
  const scoreVal = document.getElementById("scoreVal");
  const bestVal = document.getElementById("bestVal");
  const timerVal = document.getElementById("timerVal");
  const stageVal = document.getElementById("stageVal");
  const playerStatusVal = document.getElementById("playerStatusVal");
  const motorHudVal = document.getElementById("motorHudVal");
  const windTokenHudVal = document.getElementById("windTokenHudVal");
  const comboVal = document.getElementById("comboVal");
  const pauseBtn = document.getElementById("pauseBtn");
  const muteBtn = document.getElementById("muteBtn");
  const startOverlay = document.getElementById("startOverlay");
  const gameOverOverlay = document.getElementById("gameOverOverlay");
  const startBtn = document.getElementById("startBtn");
  const restartBtn = document.getElementById("restartBtn");
  const finalScoreEl = document.getElementById("finalScore");
  const finalBestEl = document.getElementById("finalBest");
  const finalStageEl = document.getElementById("finalStage");
  const victoryOverlay = document.getElementById("victoryOverlay");
  const victoryScoreEl = document.getElementById("victoryScore");
  const victoryBestEl = document.getElementById("victoryBest");
  const victoryPuzzlesEl = document.getElementById("victoryPuzzles");
  const victoryMenuBtn = document.getElementById("victoryMenuBtn");
  const victoryReplayBtn = document.getElementById("victoryReplayBtn");
  const levelCompleteOverlay = document.getElementById("levelCompleteOverlay");
  const levelCompleteTitle = document.getElementById("levelCompleteTitle");
  const levelCompleteMsg = document.getElementById("levelCompleteMsg");
  const nextLevelBtn = document.getElementById("nextLevelBtn");

  // Menu navigation elements
  const menuViews = document.querySelectorAll(".menu-view");
  const levelsBtn = document.getElementById("levelsBtn");
  const instructionsBtn = document.getElementById("instructionsBtn");
  const settingsBtn = document.getElementById("settingsBtn");
  const playSelectedBtn = document.getElementById("playSelectedBtn");
  const menuReturnBtn = document.getElementById("menuReturnBtn");
  const levelCards = document.querySelectorAll(".level-card");
  const sfxToggle = document.getElementById("sfxToggle");
  const shakeToggle = document.getElementById("shakeToggle");
  const sensSlider = document.getElementById("sensSlider");
  const resetProgressBtn = document.getElementById("resetProgressBtn");

  let selectedStartStage = 1;
  let screenShakeEnabled = true;
  let dialSensitivity = 1.0;

  function showMenuView(viewId) {
    menuViews.forEach((v) => v.classList.toggle("hidden", v.id !== viewId));
  }

  levelsBtn.addEventListener("click", () => showMenuView("menuLevels"));
  instructionsBtn.addEventListener("click", () => showMenuView("menuInstructions"));
  settingsBtn.addEventListener("click", () => showMenuView("menuSettings"));

  document.querySelectorAll(".back-btn").forEach((btn) => {
    btn.addEventListener("click", () => showMenuView(btn.dataset.back));
  });

  levelCards.forEach((card) => {
    card.addEventListener("click", () => {
      levelCards.forEach((c) => c.classList.remove("active"));
      card.classList.add("active");
      selectedStartStage = Number(card.dataset.stage) || 1;
    });
  });

  sfxToggle.addEventListener("change", () => {
    audio.enabled = sfxToggle.checked;
    muteBtn.textContent = audio.enabled ? "SFX ON" : "SFX OFF";
    if (!audio.enabled) {
      audio.updateHum(false, 0, false, 0);
      audio.updateWind(false, 0);
    }
    if (audio.bgmGain && audio.ctx) {
      audio.bgmGain.gain.setTargetAtTime(audio.enabled ? 0.035 : 0, audio.ctx.currentTime, 0.08);
    }
  });

  shakeToggle.addEventListener("change", () => {
    screenShakeEnabled = shakeToggle.checked;
  });

  sensSlider.addEventListener("input", () => {
    dialSensitivity = Number(sensSlider.value) || 1.0;
  });

  // Dial arc geometry: 270 degrees from 135° to 405° (bottom-left to bottom-right)
  const ARC_START = Math.PI * 0.75;
  const ARC_SWEEP = Math.PI * 1.5;

  // Persistent best score & 5-level unlock progress
  const BEST_KEY = "obsidian_potentiometer_best_v1";
  const PROGRESS_KEY = "obsidian_potentiometer_progress_v1";
  let bestScore = Number(localStorage.getItem(BEST_KEY) || 0);
  let unlockedMaxStage = Number(localStorage.getItem(PROGRESS_KEY) || 1);
  bestVal.textContent = bestScore.toLocaleString();

  function refreshLevelCards() {
    levelCards.forEach((card) => {
      const reqStage = Number(card.dataset.stage) || 1;
      const unlocked = unlockedMaxStage >= reqStage;
      const completed = unlockedMaxStage > reqStage;
      card.disabled = !unlocked;
      card.style.opacity = unlocked ? "1" : "0.4";
      card.style.cursor = unlocked ? "pointer" : "not-allowed";
      const meta = card.querySelector(".level-meta");
      if (meta) {
        if (!card.dataset.baseMeta) card.dataset.baseMeta = meta.textContent;
        meta.textContent = completed ? `${card.dataset.baseMeta} · ✓ COMPLETED` : card.dataset.baseMeta;
      }
    });
  }
  refreshLevelCards();

  resetProgressBtn.addEventListener("click", () => {
    bestScore = 0;
    unlockedMaxStage = 1;
    selectedStartStage = 1;
    localStorage.removeItem(BEST_KEY);
    localStorage.removeItem(PROGRESS_KEY);
    bestVal.textContent = "0";
    levelCards.forEach((c) => c.classList.toggle("active", c.dataset.stage === "1"));
    refreshLevelCards();
  });

  // Audio synthesizer (Web Audio API)
  const audio = {
    ctx: null,
    enabled: true,
    humOsc: null,
    humGain: null,
    init() {
      if (this.ctx) return;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      this.humOsc = this.ctx.createOscillator();
      this.humGain = this.ctx.createGain();
      this.humOsc.type = "triangle";
      this.humOsc.frequency.value = 90;
      this.humGain.gain.value = 0;
      this.humOsc.connect(this.humGain);
      this.humGain.connect(this.ctx.destination);
      this.humOsc.start();

      // Filtered noise for wind gusts
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = noiseBuf;
      noise.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 420;
      filter.Q.value = 1.4;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      noise.connect(filter);
      filter.connect(this.windGain);
      this.windGain.connect(this.ctx.destination);
      noise.start();

      // Ambient volcanic background music pad
      this.bgmOsc = this.ctx.createOscillator();
      this.bgmGain = this.ctx.createGain();
      this.bgmOsc.type = "sine";
      this.bgmOsc.frequency.value = 55;
      this.bgmGain.gain.value = this.enabled ? 0.035 : 0;
      this.bgmOsc.connect(this.bgmGain);
      this.bgmGain.connect(this.ctx.destination);
      this.bgmOsc.start();
      } catch (e) {
        this.ctx = null;
      }
    },
    playJump() {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.12);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    },
    playStep() {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(110, now);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    },
    updateWind(active, strength) {
      if (!this.ctx || !this.windGain) return;
      const now = this.ctx.currentTime;
      const vol = this.enabled && active ? strength * 0.045 : 0;
      this.windGain.gain.setTargetAtTime(vol, now, 0.12);
    },
    updateHum(active, normValue, inBand, heat) {
      if (!this.ctx || !this.humGain) return;
      const now = this.ctx.currentTime;
      if (!this.enabled || !active) {
        this.humGain.gain.setTargetAtTime(0, now, 0.08);
        return;
      }
      const freq = 65 + normValue * 160 + heat * 65;
      const vol = inBand ? 0.025 : 0.04 + heat * 0.03;
      this.humOsc.frequency.setTargetAtTime(freq, now, 0.05);
      this.humGain.gain.setTargetAtTime(vol, now, 0.06);
    },
    playDischarge(combo) {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(280 + combo * 45, now);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.22);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    },
    playOverload() {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.55);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.62);
    },
    playStageUp() {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      [440, 554.37, 659.25].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + i * 0.06);
        gain.gain.setValueAtTime(0.07, now + i * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.22);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + i * 0.06);
        osc.stop(now + i * 0.06 + 0.24);
      });
    },
  };

  let paused = false;

  function togglePause() {
    if (state.mode === "playing") {
      state.mode = "paused";
      paused = true;
      pauseBtn.textContent = "RESUME";
      audio.updateHum(false, 0, false, 0);
      audio.updateWind(false, 0);
    } else if (state.mode === "paused") {
      state.mode = "playing";
      paused = false;
      pauseBtn.textContent = "PAUSE";
    }
  }

  pauseBtn.addEventListener("click", togglePause);

  muteBtn.addEventListener("click", () => {
    audio.enabled = !audio.enabled;
    sfxToggle.checked = audio.enabled;
    muteBtn.textContent = audio.enabled ? "SFX ON" : "SFX OFF";
    if (!audio.enabled) {
      audio.updateHum(false, 0, false, 0);
      audio.updateWind(false, 0);
    }
    if (audio.bgmGain && audio.ctx) {
      audio.bgmGain.gain.setTargetAtTime(audio.enabled ? 0.035 : 0, audio.ctx.currentTime, 0.08);
    }
  });

  // Viewport & sizing
  let width = 0;
  let height = 0;
  let cx = 0;
  let cy = 0;
  let radius = 150;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.parentElement.getBoundingClientRect();
    width = Math.max(320, rect.width);
    height = Math.max(320, rect.height);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx = width * 0.5;
    cy = height * 0.52;
    radius = Math.max(105, Math.min(width, height) * 0.27);
  }
  window.addEventListener("resize", resize);
  resize();

  // Game state
  const state = {
    mode: "menu", // menu | playing | gameover
    time: 0,
    score: 0,
    stage: 1,
    combo: 1.0,
    lockTime: 0,
    dialValue: 0.5, // 0..1 controlled by player
    dialTarget: 0.5,
    targetCenter: 0.5, // 0..1 harmonic window center
    targetVel: 0.14,
    targetWidth: 0.22,
    nextShiftTimer: 2.2,
    heat: 0, // 0..1 thermal instability
    charge: 0, // 0..1 dischargeable energy
    inBand: false,
    shake: 0,
    flash: 0,
    particles: [],
    ripples: [],
    floatingTexts: [],
    cracks: [],
    bgEmbers: [],
  };

  // Two independent motors connected to the potentiometer
  const motors = {
    a: { voltage: 6.0, active: false, angle: 0, spin: 0 },
    b: { voltage: 6.0, active: false, angle: 0, spin: 0 },
    c: { voltage: 6.0, active: false, angle: 0, spin: 0 },
    bothActive: false,
    auxTrim: 0.5,
  };

  // Dynamic wind system & lightweight token
  const wind = {
    dir: 1,
    strength: 0,
    targetStrength: 0,
    gustTimer: 3.5,
    streaks: [],
  };

  const token = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r: 11,
    grounded: false,
    safeTimer: 0,
  };

  function initWind() {
    wind.streaks = [];
    for (let i = 0; i < 18; i++) {
      wind.streaks.push({
        x: Math.random() * width,
        y: Math.random() * height,
        len: 36 + Math.random() * 64,
        speed: 180 + Math.random() * 220,
        alpha: 0.08 + Math.random() * 0.16,
      });
    }
    token.x = cx;
    token.y = height * 0.52;
    token.vx = 0;
    token.vy = 0;
  }
  initWind();
  // Guided starter level state (active on Stage 1)
  const starterGuide = {
    active: true,
    step: 1, // 1: move & jump, 2: tune potentiometer, 3: balance both motors, 4: complete
    moved: false,
    jumped: false,
    tuned: false,
    bothTimer: 0,
    completed: false,
  };

  // Advanced Puzzle Management System (multiple voltage targets)
  const puzzle = {
    targets: [3.6, 6.0, 8.4],
    locked: [false, false, false],
    currentIdx: 0,
    holdTimer: 0,
    solvedCount: 0,
  };

  function generatePuzzle() {
    const base = state.stage >= 3 ? [2.2, 5.2, 7.8, 10.0] : [2.8, 5.8, 9.0];
    puzzle.targets = base.map((v) =>
      Number(Math.max(1.4, Math.min(10.6, v + (Math.random() - 0.5) * 1.4)).toFixed(1))
    );
    puzzle.locked = puzzle.targets.map(() => false);
    puzzle.currentIdx = 0;
    puzzle.holdTimer = 0;
  }

  // 2D Quarry Explorer (walking, jumping, gravity, ground detection)
  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    w: 22,
    h: 34,
    grounded: false,
    facing: 1,
    onDangerLedge: false,
  };

  function getQuarryPlatforms() {
    const wallW = Math.max(36, Math.min(86, width * 0.075));
    const platW = Math.max(78, Math.min(145, width * 0.13));
    const movingX = cx - 55 + Math.sin(state.time * 1.4) * Math.min(120, width * 0.14);
    return {
      wallW,
      lavaTop: height - Math.max(44, height * 0.085),
      platforms:
        state.stage >= 3
          ? [
              // Shattered Glass Quarry: moving platform + split lanes + dangerous ledges
              { x: wallW * 0.85, y: height * 0.34, w: platW, h: 22, dangerous: false },
              { x: width - wallW * 0.85 - platW, y: height * 0.34, w: platW, h: 22, dangerous: false },
              { x: movingX, y: height * 0.54, w: 110, h: 18, dangerous: false },
              { x: wallW * 0.75, y: height * 0.68, w: platW * 1.1, h: 26, dangerous: true },
              { x: width - wallW * 0.75 - platW * 1.1, y: height * 0.68, w: platW * 1.1, h: 26, dangerous: true },
              { x: cx - 155, y: height * 0.78, w: 105, h: 20, dangerous: false },
              { x: cx + 50, y: height * 0.78, w: 105, h: 20, dangerous: false },
            ]
          : state.stage >= 2
          ? [
              // Split quarry lanes (Left & Right lanes with center gap)
              { x: wallW * 0.85, y: height * 0.34, w: platW, h: 22, dangerous: false },
              { x: width - wallW * 0.85 - platW, y: height * 0.34, w: platW, h: 22, dangerous: false },
              { x: wallW * 0.75, y: height * 0.68, w: platW * 1.1, h: 26, dangerous: true },
              { x: width - wallW * 0.75 - platW * 1.1, y: height * 0.68, w: platW * 1.1, h: 26, dangerous: true },
              { x: cx - 155, y: height * 0.78, w: 105, h: 20, dangerous: false },
              { x: cx + 50, y: height * 0.78, w: 105, h: 20, dangerous: false },
            ]
          : [
              // Safe platforms (upper-mid)
              { x: wallW * 0.85, y: height * 0.34, w: platW, h: 22, dangerous: false },
              { x: width - wallW * 0.85 - platW, y: height * 0.34, w: platW, h: 22, dangerous: false },
              // Dangerous ledges (lower)
              { x: wallW * 0.75, y: height * 0.68, w: platW * 1.1, h: 26, dangerous: true },
              { x: width - wallW * 0.75 - platW * 1.1, y: height * 0.68, w: platW * 1.1, h: 26, dangerous: true },
              // Center quarry bridge (safe)
              { x: cx - 70, y: height * 0.78, w: 140, h: 20, dangerous: false },
            ],
    };
  }

  function resetPlayer() {
    player.x = cx;
    player.y = height * 0.78 - player.h;
    player.vx = 0;
    player.vy = 0;
    player.grounded = true;
    player.facing = 1;
    player.onDangerLedge = false;
  }

  function initBgEmbers() {
    state.bgEmbers = [];
    for (let i = 0; i < 34; i++) {
      state.bgEmbers.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vy: 18 + Math.random() * 38,
        vx: (Math.random() - 0.5) * 14,
        size: 1.2 + Math.random() * 2.4,
        alpha: 0.25 + Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }
  initBgEmbers();

  // Pre-generate obsidian fracture lines for visual character
  function buildCracks() {
    state.cracks = [];
    const count = 9;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const pts = [];
      let r = 0.22;
      let a = angle;
      while (r < 0.94) {
        pts.push({ r, a });
        r += 0.14 + Math.random() * 0.14;
        a += (Math.random() - 0.5) * 0.28;
      }
      state.cracks.push(pts);
    }
  }
  buildCracks();

  function resetGame() {
    state.mode = "playing";
    state.time = 0;
    paused = false;
    pauseBtn.textContent = "PAUSE";
    state.score = 0;
    state.stage = selectedStartStage;
    state.combo = 1.0;
    state.lockTime = 0;
    state.dialValue = 0.5;
    state.dialTarget = 0.5;
    state.targetCenter = 0.5;
    state.targetVel = 0.14;
    state.targetWidth = 0.22;
    state.nextShiftTimer = 2.0;
    state.heat = 0;
    state.charge = 0;
    state.inBand = true;
    state.shake = 0;
    state.flash = 0;
    state.particles = [];
    state.ripples = [];
    state.floatingTexts = [];
    buildCracks();
    resetPlayer();
    starterGuide.active = selectedStartStage === 1;
    starterGuide.step = 1;
    starterGuide.moved = false;
    starterGuide.jumped = false;
    starterGuide.tuned = false;
    starterGuide.bothTimer = 0;
    starterGuide.completed = false;
    puzzle.solvedCount = 0;
    generatePuzzle();
    initWind();
    motors.auxTrim = 0.5;
    updateHud();
  }

  function updatePuzzle(dt) {
    const currentV = state.dialValue * 12;
    const targetV = puzzle.targets[puzzle.currentIdx];
    const tol = state.stage >= 3 ? 0.5 : 0.65;
    const inRange = Math.abs(currentV - targetV) <= tol;

    if (inRange) {
      puzzle.holdTimer += dt;
      if (puzzle.holdTimer >= 1.2) {
        puzzle.locked[puzzle.currentIdx] = true;
        puzzle.holdTimer = 0;
        puzzle.currentIdx += 1;

        // Automatic puzzle completion detection
        if (puzzle.currentIdx >= puzzle.targets.length) {
          puzzle.solvedCount += 1;
          state.score += 400;
          state.heat = Math.max(0, state.heat - 0.2);
          state.floatingTexts.push({
            x: cx,
            y: cy - radius * 0.55,
            vy: -38,
            text: "PUZZLE SOLVED! +400",
            color: "#4de2e6",
            life: 1.4,
          });
          audio.playStageUp();
          generatePuzzle();
        }
      }
    } else {
      puzzle.holdTimer = Math.max(0, puzzle.holdTimer - dt * 0.6);
    }
  }

  function updateWindAndToken(dt) {
    // Periodic wind gusts (stronger & tighter timing on Stage 2+)
    const stageBoost = state.stage >= 2 ? 1 + (state.stage - 1) * 0.15 : 1;
    wind.gustTimer -= dt;
    if (wind.gustTimer <= 0) {
      if (wind.targetStrength > 0.15) {
        wind.targetStrength = 0.05;
        wind.gustTimer = (state.stage >= 2 ? 1.8 : 2.8) + Math.random() * 1.8;
      } else {
        wind.dir = Math.random() < 0.5 ? -1 : 1;
        wind.targetStrength = Math.min(1.25, (0.45 + Math.random() * 0.5) * stageBoost);
        wind.gustTimer = (state.stage >= 2 ? 2.4 : 3.2) + Math.random() * 1.8;
      }
    }
    wind.strength += (wind.targetStrength - wind.strength) * Math.min(1, dt * 2.2);
    audio.updateWind(state.mode === "playing", wind.strength);

    // Wind streak animation
    for (const s of wind.streaks) {
      s.x += wind.dir * (s.speed * (0.3 + wind.strength * 1.4)) * dt;
      if (s.x > width + 80) s.x = -80;
      if (s.x < -80) s.x = width + 80;
    }

    // Lightweight token physics (gravity, wind, player push, platform collision)
    const { wallW, lavaTop, platforms } = getQuarryPlatforms();
    const prevTokenBottom = token.y + token.r;

    token.vx += wind.dir * wind.strength * 210 * dt;
    token.vx *= 0.975;
    token.vy += 680 * dt;

    // Player can nudge/push the lightweight token to protect it from wind
    const dx = token.x - player.x;
    const dy = token.y - (player.y + player.h * 0.5);
    const dist = Math.hypot(dx, dy);
    if (dist < token.r + 16 && dist > 0.01) {
      const push = 260;
      token.vx += (dx / dist) * push * dt * 6;
      token.vy = Math.min(token.vy, -180);
    }

    token.x += token.vx * dt;
    token.y += token.vy * dt;

    // Glass wall bounce
    const minX = wallW + token.r + 4;
    const maxX = width - wallW - token.r - 4;
    if (token.x < minX) {
      token.x = minX;
      token.vx = Math.abs(token.vx) * 0.6;
    } else if (token.x > maxX) {
      token.x = maxX;
      token.vx = -Math.abs(token.vx) * 0.6;
    }

    // Platform collision detection for token
    token.grounded = false;
    let onDanger = false;
    if (token.vy >= 0) {
      const currBottom = token.y + token.r;
      for (const p of platforms) {
        if (token.x + token.r * 0.6 > p.x && token.x - token.r * 0.6 < p.x + p.w) {
          if (prevTokenBottom <= p.y + 8 && currBottom >= p.y) {
            token.y = p.y - token.r;
            token.vy = -token.vy * 0.35;
            if (Math.abs(token.vy) < 25) token.vy = 0;
            token.grounded = true;
            onDanger = p.dangerous;
            break;
          }
        }
      }
    }

    // Token failure condition (dangerous ledge or lava)
    if (onDanger || token.y + token.r >= lavaTop) {
      token.safeTimer = 0;
      state.heat = Math.min(1, state.heat + 0.28);
      // Glass shattering & lava splash particles
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 160;
        state.particles.push({
          x: token.x,
          y: Math.min(token.y, lavaTop - 8),
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 40,
          life: 0.45 + Math.random() * 0.3,
          maxLife: 0.75,
          size: 2.2 + Math.random() * 3,
          color: token.y + token.r >= lavaTop ? "#ff7b3a" : "#8be9ff",
        });
      }
      state.floatingTexts.push({
        x: token.x,
        y: Math.min(token.y, lavaTop - 20),
        vy: -45,
        text: "TOKEN LOST!",
        color: "#ff5238",
        life: 1.0,
      });
      token.x = cx;
      token.y = height * 0.45;
      token.vx = 0;
      token.vy = 0;
    } else if (state.mode === "playing") {
      // Token protection success condition (survive 8s)
      token.safeTimer += dt;
      if (token.safeTimer >= 8.0) {
        token.safeTimer = 0;
        state.score += 300;
        state.heat = Math.max(0, state.heat - 0.15);
        state.floatingTexts.push({
          x: token.x,
          y: token.y - 16,
          vy: -40,
          text: "TOKEN PROTECTED! +300",
          color: "#4de2e6",
          life: 1.2,
        });
      }
    }
  }

  function updatePlayer(dt) {
    const moveSpeed = 240;
    const gravity = 1350;
    const jumpVel = -540;

    // Horizontal walking
    let dir = 0;
    if (keys.left) dir -= 1;
    if (keys.right) dir += 1;
    player.vx = dir * moveSpeed;
    if (dir !== 0) player.facing = dir;

    // Jumping when grounded
    if (keys.jump && player.grounded) {
      player.vy = jumpVel;
      player.grounded = false;
      audio.playJump();
    }
    if (player.grounded && Math.abs(player.vx) > 20 && Math.random() < 0.08) {
      audio.playStep();
    }

    // Apply gravity
    player.vy += gravity * dt;

    const prevBottom = player.y + player.h;
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    const { wallW, lavaTop, platforms } = getQuarryPlatforms();

    // Glass wall bounds
    const minX = wallW + player.w * 0.5;
    const maxX = width - wallW - player.w * 0.5;
    if (player.x < minX) player.x = minX;
    if (player.x > maxX) player.x = maxX;

    // Ground & platform collision detection (AABB top-surface landing, S/Down to drop)
    player.grounded = false;
    player.onDangerLedge = false;
    if (player.vy >= 0 && !keys.down) {
      const currBottom = player.y + player.h;
      const halfW = player.w * 0.45;
      for (const p of platforms) {
        const overlapsX = player.x + halfW > p.x && player.x - halfW < p.x + p.w;
        if (overlapsX && prevBottom <= p.y + 8 && currBottom >= p.y) {
          player.y = p.y - player.h;
          player.vy = 0;
          player.grounded = true;
          player.onDangerLedge = p.dangerous;
          break;
        }
      }
    }

    // Dangerous ledge heat penalty
    if (player.onDangerLedge) {
      state.heat = Math.min(1, state.heat + 0.12 * dt);
    }

    // Lava floor contact
    if (player.y + player.h >= lavaTop) {
      state.heat = 1;
    }
  }

  function startGame() {
    audio.init();
    if (audio.ctx && audio.ctx.state === "suspended") {
      audio.ctx.resume();
    }
    startOverlay.classList.add("hidden");
    gameOverOverlay.classList.add("hidden");
    victoryOverlay.classList.add("hidden");
    resetGame();
  }

  window.startGame = startGame;
  startBtn.disabled = false;
  startBtn.style.pointerEvents = "auto";
  nextLevelBtn.addEventListener("click", () => {
    levelCompleteOverlay.classList.add("hidden");
    state.mode = "playing";
  });

  startBtn.addEventListener("click", startGame);
  playSelectedBtn.addEventListener("click", startGame);
  restartBtn.addEventListener("click", startGame);
  victoryReplayBtn.addEventListener("click", startGame);
  victoryMenuBtn.addEventListener("click", () => {
    state.mode = "menu";
    victoryOverlay.classList.add("hidden");
    showMenuView("menuMain");
    startOverlay.classList.remove("hidden");
  });
  menuReturnBtn.addEventListener("click", () => {
    state.mode = "menu";
    gameOverOverlay.classList.add("hidden");
    showMenuView("menuMain");
    startOverlay.classList.remove("hidden");
  });

  // Input state
  const keys = { left: false, right: false, jump: false, down: false, trimL: false, trimR: false };
  let isDragging = false;
  let isDraggingSlider = false;

  function getVitricSliderRect() {
    const w = Math.min(340, width * 0.72);
    const h = 18;
    return {
      x: cx - w * 0.5,
      y: 78,
      w,
      h,
    };
  }

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  function angleToValue(px, py) {
    let a = Math.atan2(py - cy, px - cx);
    // Normalize relative to ARC_START
    let rel = a - ARC_START;
    while (rel < 0) rel += Math.PI * 2;
    while (rel >= Math.PI * 2) rel -= Math.PI * 2;
    // Handle dead zone at bottom (between 1.5*PI and 2*PI)
    if (rel > ARC_SWEEP) {
      return rel - ARC_SWEEP < (Math.PI * 2 - ARC_SWEEP) * 0.5 ? 1 : 0;
    }
    return clamp01(rel / ARC_SWEEP);
  }

  function triggerDischarge() {
    if (state.mode !== "playing") return;
    if (state.charge < 0.35) return;

    const power = state.charge;
    const bonus = Math.round(250 * power * state.combo * (1 + (state.stage - 1) * 0.15));
    state.score += bonus;
    state.heat = Math.max(0, state.heat - 0.38 * power);
    state.charge = 0;
    state.flash = 0.55;
    state.shake = Math.max(state.shake, 7 + power * 8);

    state.ripples.push({ r: radius * 0.35, alpha: 0.9, maxR: radius * 1.65, color: "#4de2e6" });
    state.floatingTexts.push({
      x: cx,
      y: cy - radius * 0.2,
      vy: -55,
      text: `+${bonus} SURGE`,
      color: "#4de2e6",
      life: 1.0,
    });

    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 210;
      state.particles.push({
        x: cx + Math.cos(a) * radius * 0.25,
        y: cy + Math.sin(a) * radius * 0.25,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
        size: 2 + Math.random() * 3.5,
        color: Math.random() < 0.7 ? "#4de2e6" : "#f5b041",
      });
    }

    audio.playDischarge(state.combo);
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (state.mode !== "playing") return;
    audio.init();
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const dist = Math.hypot(px - cx, py - cy);

    if (dist < radius * 0.42 && state.charge >= 0.35) {
      triggerDischarge();
      return;
    }

    const sRect = getVitricSliderRect();
    if (
      px >= sRect.x - 12 &&
      px <= sRect.x + sRect.w + 12 &&
      py >= sRect.y - 16 &&
      py <= sRect.y + sRect.h + 16
    ) {
      isDraggingSlider = true;
      canvas.classList.add("dragging");
      canvas.setPointerCapture(e.pointerId);
      state.dialTarget = clamp01((px - sRect.x) / sRect.w);
      return;
    }

    isDragging = true;
    canvas.classList.add("dragging");
    canvas.setPointerCapture(e.pointerId);
    state.dialTarget = angleToValue(px, py);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (state.mode !== "playing") return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (isDraggingSlider) {
      const sRect = getVitricSliderRect();
      state.dialTarget = clamp01((px - sRect.x) / sRect.w);
      return;
    }
    if (!isDragging) return;
    state.dialTarget = angleToValue(px, py);
  });

  function stopDrag() {
    isDragging = false;
    isDraggingSlider = false;
    canvas.classList.remove("dragging");
  }
  canvas.addEventListener("pointerup", stopDrag);
  canvas.addEventListener("pointercancel", stopDrag);

  canvas.addEventListener(
    "wheel",
    (e) => {
      if (state.mode !== "playing") return;
      e.preventDefault();
      state.dialTarget = clamp01(state.dialTarget - Math.sign(e.deltaY) * 0.032);
    },
    { passive: false }
  );

  window.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = true;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = true;
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") keys.jump = true;
    if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") keys.down = true;
    if (e.key === "q" || e.key === "Q") keys.trimL = true;
    if (e.key === "e" || e.key === "E") keys.trimR = true;
    if (e.key === "p" || e.key === "P" || e.key === "Escape") togglePause();
    if (e.key === "r" || e.key === "R") {
      if (state.mode !== "menu") startGame();
    }
    if (e.code === "Space") {
      if (state.mode === "playing") {
        e.preventDefault();
        keys.jump = true;
        triggerDischarge();
      } else if (state.mode === "menu" || state.mode === "gameover") {
        e.preventDefault();
        startGame();
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = false;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = false;
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W" || e.code === "Space") keys.jump = false;
    if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") keys.down = false;
    if (e.key === "q" || e.key === "Q") keys.trimL = false;
    if (e.key === "e" || e.key === "E") keys.trimR = false;
  });

  function updateHud() {
    scoreVal.textContent = Math.floor(state.score).toLocaleString();
    bestVal.textContent = Math.max(bestScore, Math.floor(state.score)).toLocaleString();
    const mins = String(Math.floor(state.time / 60)).padStart(2, "0");
    const secs = String(Math.floor(state.time % 60)).padStart(2, "0");
    timerVal.textContent = `${mins}:${secs}`;
    stageVal.textContent = state.stage;
    playerStatusVal.textContent = player.onDangerLedge ? "DANGER" : "SAFE";
    playerStatusVal.style.color = player.onDangerLedge ? "#ff5238" : "#4de2e6";
    motorHudVal.textContent = `${Math.round(state.dialValue * 100)}% · ${motors.a.voltage.toFixed(1)}V/${motors.b.voltage.toFixed(1)}V`;
    const wArrow = wind.dir > 0 ? "→" : "←";
    windTokenHudVal.textContent = `${wArrow}${Math.round(wind.strength * 100)}% · ${token.safeTimer > 0 ? "SAFE" : "WARN"}`;
    comboVal.textContent = `${state.combo.toFixed(1)}x`;
  }

  function spawnArcSpark(normValue, color, count = 1) {
    const a = ARC_START + normValue * ARC_SWEEP;
    const x = cx + Math.cos(a) * (radius * 1.08);
    const y = cy + Math.sin(a) * (radius * 1.08);
    for (let i = 0; i < count; i++) {
      const spread = a + (Math.random() - 0.5) * 1.1;
      const spd = 40 + Math.random() * 120;
      state.particles.push({
        x,
        y,
        vx: Math.cos(spread) * spd,
        vy: Math.sin(spread) * spd,
        life: 0.28 + Math.random() * 0.25,
        maxLife: 0.53,
        size: 1.8 + Math.random() * 2.2,
        color,
      });
    }
  }

  function update(dt) {
    if (state.mode === "paused") return;
    state.time += dt;

    // Animate rising volcanic embers in the background
    for (const e of state.bgEmbers) {
      e.y -= e.vy * dt;
      e.x += (e.vx + Math.sin(state.time * 1.8 + e.phase) * 10) * dt;
      if (e.y < -10) {
        e.y = height - Math.max(30, height * 0.06);
        e.x = Math.random() * width;
      }
      if (e.x < 0) e.x = width;
      if (e.x > width) e.x = 0;
    }

    // Animate particles, ripples, floating texts even on game over
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    for (let i = state.ripples.length - 1; i >= 0; i--) {
      const rp = state.ripples[i];
      rp.r += (rp.maxR - rp.r) * Math.min(1, dt * 6.5);
      rp.alpha -= dt * 1.8;
      if (rp.alpha <= 0) state.ripples.splice(i, 1);
    }

    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const ft = state.floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.life -= dt * 0.9;
      if (ft.life <= 0) state.floatingTexts.splice(i, 1);
    }

    state.shake = Math.max(0, state.shake - dt * 28);
    state.flash = Math.max(0, state.flash - dt * 1.9);

    if (state.mode !== "playing") {
      // Gentle idle drift on menu
      if (state.mode === "menu") {
        state.dialValue = 0.5 + Math.sin(state.time * 0.6) * 0.22;
        state.targetCenter = 0.5 + Math.sin(state.time * 0.38) * 0.26;
      }
      audio.updateHum(false, 0, false, 0);
      return;
    }

    // Keyboard fine-tuning
    const kbSpeed = 0.85 * dialSensitivity;
    if (keys.left) state.dialTarget = clamp01(state.dialTarget - kbSpeed * dt);
    if (keys.right) state.dialTarget = clamp01(state.dialTarget + kbSpeed * dt);

    updatePlayer(dt);
    updateWindAndToken(dt);
    updatePuzzle(dt);

    // Smooth dial needle follow for tactile potentiometer weight
    state.dialValue += (state.dialTarget - state.dialValue) * Math.min(1, dt * 16);

    // Stage progression based on score
    const newStage = selectedStartStage + Math.floor(state.score / 1200);
    if (newStage > state.stage) {
      const prevStage = state.stage;
      state.stage = newStage;
      if (state.stage > unlockedMaxStage) {
        unlockedMaxStage = state.stage;
        localStorage.setItem(PROGRESS_KEY, String(unlockedMaxStage));
        refreshLevelCards();
      }
      state.mode = "paused";
      levelCompleteTitle.textContent = `LEVEL ${prevStage} COMPLETE!`;
      levelCompleteMsg.textContent = `Advancing to Stage ${state.stage}.`;
      levelCompleteOverlay.classList.remove("hidden");
      audio.playStageUp();
    }

    // Harmonic band difficulty scaling (calm quarry on guided starter level)
    if (starterGuide.active && !starterGuide.completed) {
      state.targetWidth = 0.26;
      state.targetCenter = 0.5;
      state.targetVel = 0;
      state.heat = Math.min(state.heat, 0.35);
    } else {
      state.targetWidth = Math.max(0.085, 0.23 - (state.stage - 1) * 0.018);
      const maxSpeed = 0.16 + (state.stage - 1) * 0.045;

      state.nextShiftTimer -= dt;
      if (state.nextShiftTimer <= 0) {
        state.nextShiftTimer = Math.max(0.95, 2.5 - state.stage * 0.16) + Math.random() * 0.9;
        const dir = Math.random() < 0.5 ? -1 : 1;
        state.targetVel = dir * (maxSpeed * (0.65 + Math.random() * 0.55));
      }

      state.targetCenter += state.targetVel * dt;
      const half = state.targetWidth * 0.5;
      const minC = half + 0.02;
      const maxC = 1 - half - 0.02;
      if (state.targetCenter < minC) {
        state.targetCenter = minC;
        state.targetVel = Math.abs(state.targetVel);
      } else if (state.targetCenter > maxC) {
        state.targetCenter = maxC;
        state.targetVel = -Math.abs(state.targetVel);
      }
    }

    // Check if dial needle is inside target harmonic band
    const half = state.targetWidth * 0.5;
    const dist = Math.abs(state.dialValue - state.targetCenter);
    state.inBand = dist <= half;

    // Update two independent motors connected to the potentiometer
    motors.a.voltage = 12 * (1 - state.dialValue);
    motors.b.voltage = 12 * state.dialValue;
    const minV = 4.6;
    const maxV = 7.4;
    motors.a.active = motors.a.voltage >= minV && motors.a.voltage <= maxV;
    motors.b.active = motors.b.voltage >= minV && motors.b.voltage <= maxV;
    if (keys.trimL) motors.auxTrim = clamp01(motors.auxTrim - 0.65 * dt);
    if (keys.trimR) motors.auxTrim = clamp01(motors.auxTrim + 0.65 * dt);
    motors.c.voltage = 12 * motors.auxTrim;
    motors.c.active = motors.c.voltage >= minV && motors.c.voltage <= maxV;
    motors.c.spin += ((motors.c.active ? 9.5 : 0.6) - motors.c.spin) * Math.min(1, dt * 6);
    motors.c.angle += motors.c.spin * dt;
    motors.bothActive = motors.a.active && motors.b.active && (state.stage < 5 || motors.c.active);

    motors.a.spin += ((motors.a.active ? 9.5 : 0.6) - motors.a.spin) * Math.min(1, dt * 6);
    motors.b.spin += ((motors.b.active ? 9.5 : 0.6) - motors.b.spin) * Math.min(1, dt * 6);
    motors.a.angle += motors.a.spin * dt;
    motors.b.angle += motors.b.spin * dt;

    // Guided starter level progression & completion condition
    if (starterGuide.active && !starterGuide.completed) {
      if (starterGuide.step === 1) {
        if (Math.abs(player.vx) > 10) starterGuide.moved = true;
        if (!player.grounded) starterGuide.jumped = true;
        if (starterGuide.moved && starterGuide.jumped) starterGuide.step = 2;
      } else if (starterGuide.step === 2) {
        if (isDragging || isDraggingSlider || Math.abs(state.dialTarget - 0.5) > 0.02) {
          starterGuide.tuned = true;
        }
        if (starterGuide.tuned && state.inBand) starterGuide.step = 3;
      } else if (starterGuide.step === 3) {
        if (motors.bothActive) {
          starterGuide.bothTimer += dt;
          if (starterGuide.bothTimer >= 3.0) {
            starterGuide.completed = true;
            starterGuide.step = 4;
            state.score += 500;
            state.stage = 2;
            state.floatingTexts.push({
              x: cx,
              y: cy - radius * 0.45,
              vy: -35,
              text: "STARTER COMPLETE! +500",
              color: "#4de2e6",
              life: 1.6,
            });
            audio.playStageUp();
          }
        } else {
          starterGuide.bothTimer = Math.max(0, starterGuide.bothTimer - dt * 0.5);
        }
      }
    }

    if (state.inBand) {
      state.lockTime += dt;
      state.combo = Math.min(5.0, 1.0 + Math.floor(state.lockTime / 1.5) * 0.5);
      state.score += (55 + state.stage * 10) * state.combo * dt;
      state.charge = Math.min(1, state.charge + (0.19 + state.combo * 0.02) * dt);
      state.heat = Math.max(0, state.heat - 0.14 * dt);

      if (Math.random() < 0.35) {
        spawnArcSpark(state.dialValue, "#4de2e6", 1);
      }
    } else {
      state.lockTime = 0;
      state.combo = Math.max(1.0, state.combo - 0.45 * dt);
      const missFactor = clamp01((dist - half) / 0.35);
      state.heat = Math.min(1, state.heat + (0.17 + missFactor * 0.25 + state.stage * 0.015) * dt);
      state.shake = Math.max(state.shake, state.heat * 3.5);

      if (Math.random() < 0.55) {
        spawnArcSpark(state.dialValue, Math.random() < 0.5 ? "#ff5c4d" : "#f5b041", 1);
      }
    }

    audio.updateHum(true, state.dialValue, state.inBand, state.heat);

    // Final Victory condition (Obsidian Master: reach Stage 10 or solve 5 puzzles)
    if (state.stage >= 10 || puzzle.solvedCount >= 5) {
      state.mode = "victory";
      if (Math.floor(state.score) > bestScore) {
        bestScore = Math.floor(state.score);
        localStorage.setItem(BEST_KEY, String(bestScore));
      }
      victoryScoreEl.textContent = Math.floor(state.score).toLocaleString();
      victoryBestEl.textContent = bestScore.toLocaleString();
      victoryPuzzlesEl.textContent = String(puzzle.solvedCount);
      victoryOverlay.classList.remove("hidden");
      audio.playStageUp();
      return;
    }

    // Overload check
    if (state.heat >= 1) {
      state.mode = "gameover";
      state.heat = 1;
      state.shake = 18;
      state.flash = 0.85;
      if (Math.floor(state.score) > bestScore) {
        bestScore = Math.floor(state.score);
        localStorage.setItem(BEST_KEY, String(bestScore));
      }
      finalScoreEl.textContent = Math.floor(state.score).toLocaleString();
      finalBestEl.textContent = bestScore.toLocaleString();
      finalStageEl.textContent = String(state.stage);
      gameOverOverlay.classList.remove("hidden");
      audio.playOverload();
      spawnArcSpark(state.dialValue, "#ff4d4d", 24);
    }

    updateHud();
  }

  function updatePuzzle(dt) {
    const currentV = state.dialValue * 12;
    const targetV = puzzle.targets[puzzle.currentIdx];
    const tol = state.stage >= 3 ? 0.5 : 0.65;
    const inRange = Math.abs(currentV - targetV) <= tol;

    if (inRange) {
      puzzle.holdTimer += dt;
      if (puzzle.holdTimer >= 1.2) {
        puzzle.locked[puzzle.currentIdx] = true;
        puzzle.holdTimer = 0;
        puzzle.currentIdx += 1;

        // Automatic puzzle completion detection
        if (puzzle.currentIdx >= puzzle.targets.length) {
          puzzle.solvedCount += 1;
          state.score += 400;
          state.heat = Math.max(0, state.heat - 0.2);
          state.floatingTexts.push({
            x: cx,
            y: cy - radius * 0.55,
            vy: -38,
            text: "PUZZLE SOLVED! +400",
            color: "#4de2e6",
            life: 1.4,
          });
          audio.playStageUp();
          generatePuzzle();
        }
      }
    } else {
      puzzle.holdTimer = Math.max(0, puzzle.holdTimer - dt * 0.6);
    }
  }

  function updateWindAndToken(dt) {
    // Periodic wind gusts (stronger & tighter timing on Stage 2+)
    const stageBoost = state.stage >= 2 ? 1 + (state.stage - 1) * 0.15 : 1;
    wind.gustTimer -= dt;
    if (wind.gustTimer <= 0) {
      if (wind.targetStrength > 0.15) {
        wind.targetStrength = 0.05;
        wind.gustTimer = (state.stage >= 2 ? 1.8 : 2.8) + Math.random() * 1.8;
      } else {
        wind.dir = Math.random() < 0.5 ? -1 : 1;
        wind.targetStrength = Math.min(1.25, (0.45 + Math.random() * 0.5) * stageBoost);
        wind.gustTimer = (state.stage >= 2 ? 2.4 : 3.2) + Math.random() * 1.8;
      }
    }
    wind.strength += (wind.targetStrength - wind.strength) * Math.min(1, dt * 2.2);
    audio.updateWind(state.mode === "playing", wind.strength);

    // Wind streak animation
    for (const s of wind.streaks) {
      s.x += wind.dir * (s.speed * (0.3 + wind.strength * 1.4)) * dt;
      if (s.x > width + 80) s.x = -80;
      if (s.x < -80) s.x = width + 80;
    }

    // Lightweight token physics (gravity, wind, player push, platform collision)
    const { wallW, lavaTop, platforms } = getQuarryPlatforms();
    const prevTokenBottom = token.y + token.r;

    token.vx += wind.dir * wind.strength * 210 * dt;
    token.vx *= 0.975;
    token.vy += 680 * dt;

    // Player can nudge/push the lightweight token to protect it from wind
    const dx = token.x - player.x;
    const dy = token.y - (player.y + player.h * 0.5);
    const dist = Math.hypot(dx, dy);
    if (dist < token.r + 16 && dist > 0.01) {
      const push = 260;
      token.vx += (dx / dist) * push * dt * 6;
      token.vy = Math.min(token.vy, -180);
    }

    token.x += token.vx * dt;
    token.y += token.vy * dt;

    // Glass wall bounce
    const minX = wallW + token.r + 4;
    const maxX = width - wallW - token.r - 4;
    if (token.x < minX) {
      token.x = minX;
      token.vx = Math.abs(token.vx) * 0.6;
    } else if (token.x > maxX) {
      token.x = maxX;
      token.vx = -Math.abs(token.vx) * 0.6;
    }

    // Platform collision detection for token
    token.grounded = false;
    let onDanger = false;
    if (token.vy >= 0) {
      const currBottom = token.y + token.r;
      for (const p of platforms) {
        if (token.x + token.r * 0.6 > p.x && token.x - token.r * 0.6 < p.x + p.w) {
          if (prevTokenBottom <= p.y + 8 && currBottom >= p.y) {
            token.y = p.y - token.r;
            token.vy = -token.vy * 0.35;
            if (Math.abs(token.vy) < 25) token.vy = 0;
            token.grounded = true;
            onDanger = p.dangerous;
            break;
          }
        }
      }
    }

    // Token failure condition (dangerous ledge or lava)
    if (onDanger || token.y + token.r >= lavaTop) {
      token.safeTimer = 0;
      state.heat = Math.min(1, state.heat + 0.28);
      // Glass shattering & lava splash particles
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 160;
        state.particles.push({
          x: token.x,
          y: Math.min(token.y, lavaTop - 8),
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 40,
          life: 0.45 + Math.random() * 0.3,
          maxLife: 0.75,
          size: 2.2 + Math.random() * 3,
          color: token.y + token.r >= lavaTop ? "#ff7b3a" : "#8be9ff",
        });
      }
      state.floatingTexts.push({
        x: token.x,
        y: Math.min(token.y, lavaTop - 20),
        vy: -45,
        text: "TOKEN LOST!",
        color: "#ff5238",
        life: 1.0,
      });
      token.x = cx;
      token.y = height * 0.45;
      token.vx = 0;
      token.vy = 0;
    } else if (state.mode === "playing") {
      // Token protection success condition (survive 8s)
      token.safeTimer += dt;
      if (token.safeTimer >= 8.0) {
        token.safeTimer = 0;
        state.score += 300;
        state.heat = Math.max(0, state.heat - 0.15);
        state.floatingTexts.push({
          x: token.x,
          y: token.y - 16,
          vy: -40,
          text: "TOKEN PROTECTED! +300",
          color: "#4de2e6",
          life: 1.2,
        });
      }
    }
  }

  function updatePlayer(dt) {
    const moveSpeed = 240;
    const gravity = 1350;
    const jumpVel = -540;

    // Horizontal walking
    let dir = 0;
    if (keys.left) dir -= 1;
    if (keys.right) dir += 1;
    player.vx = dir * moveSpeed;
    if (dir !== 0) player.facing = dir;

    // Jumping when grounded
    if (keys.jump && player.grounded) {
      player.vy = jumpVel;
      player.grounded = false;
      audio.playJump();
    }
    if (player.grounded && Math.abs(player.vx) > 20 && Math.random() < 0.08) {
      audio.playStep();
    }

    // Apply gravity
    player.vy += gravity * dt;

    const prevBottom = player.y + player.h;
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    const { wallW, lavaTop, platforms } = getQuarryPlatforms();

    // Glass wall bounds
    const minX = wallW + player.w * 0.5;
    const maxX = width - wallW - player.w * 0.5;
    if (player.x < minX) player.x = minX;
    if (player.x > maxX) player.x = maxX;

    // Ground & platform collision detection (AABB top-surface landing, S/Down to drop)
    player.grounded = false;
    player.onDangerLedge = false;
    if (player.vy >= 0 && !keys.down) {
      const currBottom = player.y + player.h;
      const halfW = player.w * 0.45;
      for (const p of platforms) {
        const overlapsX = player.x + halfW > p.x && player.x - halfW < p.x + p.w;
        if (overlapsX && prevBottom <= p.y + 8 && currBottom >= p.y) {
          player.y = p.y - player.h;
          player.vy = 0;
          player.grounded = true;
          player.onDangerLedge = p.dangerous;
          break;
        }
      }
    }

    // Dangerous ledge heat penalty
    if (player.onDangerLedge) {
      state.heat = Math.min(1, state.heat + 0.12 * dt);
    }

    // Lava floor contact
    if (player.y + player.h >= lavaTop) {
      state.heat = 1;
    }
  }

  function drawBackground() {
    ctx.clearRect(0, 0, width, height);

    // Subtle radial ambient glow
    const glowColor =
      state.heat > 0.65
        ? `rgba(255, 70, 60, ${0.14 + state.heat * 0.14})`
        : state.inBand
        ? "rgba(77, 226, 230, 0.1)"
        : "rgba(245, 176, 65, 0.08)";

    const grad = ctx.createRadialGradient(cx, cy, radius * 0.25, cx, cy, radius * 2.2);
    grad.addColorStop(0, glowColor);
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle technical grid
    ctx.strokeStyle = "rgba(255, 255, 255, 0.025)";
    ctx.lineWidth = 1;
    const step = 48;
    ctx.beginPath();
    for (let x = (cx % step); x < width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = (cy % step); y < height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    drawQuarryEnvironment();
  }

  function drawQuarryEnvironment() {
    const t = state.time;
    const lavaTop = height - Math.max(44, height * 0.085);
    const wallW = Math.max(36, Math.min(86, width * 0.075));

    // 1. Volcanic Glass Walls (left & right faceted obsidian columns)
    const drawGlassWall = (isLeft) => {
      const x0 = isLeft ? 0 : width;
      const dir = isLeft ? 1 : -1;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0 + dir * wallW, 0);
      ctx.lineTo(x0 + dir * (wallW * 0.72), height * 0.28);
      ctx.lineTo(x0 + dir * (wallW * 1.12), height * 0.54);
      ctx.lineTo(x0 + dir * (wallW * 0.8), height * 0.82);
      ctx.lineTo(x0 + dir * (wallW * 1.05), height);
      ctx.lineTo(x0, height);
      ctx.closePath();

      const wallGrad = ctx.createLinearGradient(x0, 0, x0 + dir * wallW, 0);
      wallGrad.addColorStop(0, "rgba(8, 10, 15, 0.96)");
      wallGrad.addColorStop(0.7, "rgba(22, 28, 40, 0.82)");
      wallGrad.addColorStop(1, "rgba(77, 226, 230, 0.14)");
      ctx.fillStyle = wallGrad;
      ctx.fill();

      ctx.strokeStyle = "rgba(140, 220, 235, 0.24)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Specular glass facet lines
      ctx.beginPath();
      ctx.moveTo(x0 + dir * (wallW * 0.35), height * 0.12);
      ctx.lineTo(x0 + dir * (wallW * 0.72), height * 0.28);
      ctx.lineTo(x0 + dir * (wallW * 0.42), height * 0.62);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    };

    drawGlassWall(true);
    drawGlassWall(false);

    // 2. Rocky Platforms (Safe vs Dangerous Ledges)
    const drawPlatform = (x, y, w, h, dangerous) => {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w - 8, y + h);
      ctx.lineTo(x + 10, y + h * 0.88);
      ctx.closePath();

      const rockGrad = ctx.createLinearGradient(x, y, x, y + h);
      rockGrad.addColorStop(0, dangerous ? "#2b1616" : "#1c202b");
      rockGrad.addColorStop(1, "#090a0e");
      ctx.fillStyle = rockGrad;
      ctx.fill();

      // Top ledge highlight: cyan/amber for safe, molten red-orange for dangerous
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.lineWidth = 3;
      ctx.strokeStyle = dangerous ? "#ff5238" : "#4de2e6";
      ctx.shadowColor = dangerous ? "#ff3b1f" : "#4de2e6";
      ctx.shadowBlur = dangerous ? 12 : 8;
      ctx.stroke();

      // Molten cracks on dangerous ledges
      if (dangerous) {
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.moveTo(x + w * 0.25, y + 2);
        ctx.lineTo(x + w * 0.35, y + h * 0.55);
        ctx.lineTo(x + w * 0.55, y + h * 0.8);
        ctx.strokeStyle = "rgba(255, 105, 50, 0.65)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.restore();
    };

    const { platforms } = getQuarryPlatforms();
    for (const p of platforms) {
      drawPlatform(p.x, p.y, p.w, p.h, p.dangerous);
    }

    // Glass shards / additional obstacles on Stage 3+
    if (state.stage >= 3) {
      const shards = [
        { x: cx - width * 0.22, y: height * 0.46 },
        { x: cx + width * 0.22, y: height * 0.46 },
      ];
      ctx.save();
      for (const sh of shards) {
        ctx.beginPath();
        ctx.moveTo(sh.x, sh.y - 16);
        ctx.lineTo(sh.x + 12, sh.y);
        ctx.lineTo(sh.x, sh.y + 16);
        ctx.lineTo(sh.x - 12, sh.y);
        ctx.closePath();
        ctx.fillStyle = "rgba(255, 82, 56, 0.22)";
        ctx.strokeStyle = "#ff5238";
        ctx.lineWidth = 1.5;
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Molten Lava Pool along the quarry floor
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, height);
    ctx.lineTo(0, lavaTop);
    const segments = 24;
    for (let i = 0; i <= segments; i++) {
      const lx = (width * i) / segments;
      const wave = Math.sin(t * 2.4 + i * 0.65) * 4.5 + Math.cos(t * 1.5 - i * 0.4) * 2.5;
      ctx.lineTo(lx, lavaTop + wave);
    }
    ctx.lineTo(width, height);
    ctx.closePath();

    const lavaGrad = ctx.createLinearGradient(0, lavaTop - 8, 0, height);
    lavaGrad.addColorStop(0, "#ff9d3b");
    lavaGrad.addColorStop(0.28, "#e04819");
    lavaGrad.addColorStop(1, "#4a0c06");
    ctx.fillStyle = lavaGrad;
    ctx.shadowColor = "#ff551a";
    ctx.shadowBlur = 24;
    ctx.fill();

    // Glowing lava surface crust line
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const lx = (width * i) / segments;
      const wave = Math.sin(t * 2.4 + i * 0.65) * 4.5 + Math.cos(t * 1.5 - i * 0.4) * 2.5;
      if (i === 0) ctx.moveTo(lx, lavaTop + wave);
      else ctx.lineTo(lx, lavaTop + wave);
    }
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "rgba(255, 220, 120, 0.85)";
    ctx.stroke();
    ctx.restore();

    // 4. Rising Volcanic Embers
    ctx.save();
    for (const e of state.bgEmbers) {
      const fade = Math.min(1, Math.max(0, e.y / (height * 0.85)));
      ctx.globalAlpha = e.alpha * fade;
      ctx.fillStyle = e.size > 2.5 ? "#ff7b3a" : "#ffd27d";
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawWindAndToken() {
    // Wind animation streaks
    if (wind.strength > 0.08) {
      ctx.save();
      ctx.lineWidth = 1.5;
      for (const s of wind.streaks) {
        ctx.strokeStyle = `rgba(180, 235, 255, ${s.alpha * wind.strength})`;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + wind.dir * s.len, s.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Lightweight token
    if (state.mode === "playing") {
      ctx.save();
      ctx.beginPath();
      ctx.arc(token.x, token.y, token.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(77, 226, 230, 0.22)";
      ctx.strokeStyle = "#4de2e6";
      ctx.lineWidth = 2;
      ctx.shadowColor = "#4de2e6";
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Wind direction & strength indicator
    ctx.save();
    const arrow = wind.dir > 0 ? "→" : "←";
    const pct = Math.round(wind.strength * 100);
    const label = wind.strength > 0.35 ? `WIND ${arrow} ${pct}% (GUST)` : `WIND ${arrow} ${pct}% (CALM)`;
    ctx.font = "700 10px ui-monospace, Consolas, monospace";
    ctx.textAlign = "right";
    ctx.fillStyle = wind.strength > 0.35 ? "#4de2e6" : "#8b8f9c";
    ctx.fillText(label, width - 24, 72);
    ctx.restore();
  }

  function drawMotors() {
    const offset = Math.min(width * 0.34, radius * 1.95);
    const list = [
      { label: "MOTOR A", x: cx - offset, y: cy, m: motors.a },
      { label: "MOTOR B", x: cx + offset, y: cy, m: motors.b },
    ];
    if (state.stage >= 5) {
      list.push({ label: "MOTOR C (Q/E)", x: cx, y: cy - radius * 1.48, m: motors.c });
    }

    for (const item of list) {
      const { label, x, y, m } = item;
      const r = Math.max(24, radius * 0.22);
      const color = m.active ? "#4de2e6" : "#ff6b57";

      ctx.save();
      // Circuit trace connecting motor to potentiometer
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(cx, cy);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = m.active ? "rgba(77, 226, 230, 0.55)" : "rgba(255, 107, 87, 0.25)";
      ctx.stroke();

      // Motor housing
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = "#10131c";
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = m.active ? 16 : 4;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Spinning rotor blades
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(m.angle);
      ctx.strokeStyle = m.active ? "#eaffff" : "#6c7282";
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 3; i++) {
        const a = (Math.PI * 2 * i) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * (r * 0.72), Math.sin(a) * (r * 0.72));
        ctx.stroke();
      }
      ctx.restore();

      // Individual motor voltage level & status
      ctx.font = "700 10px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#b8beca";
      ctx.fillText(label, x, y - r - 12);
      ctx.fillStyle = color;
      ctx.fillText(`${m.voltage.toFixed(2)}V · ${m.active ? "ACTIVE" : "LOW/HIGH"}`, x, y + r + 16);
      ctx.restore();
    }
  }

  function drawPotentiometer() {
    const outerR = radius * 1.18;
    const trackR = radius * 1.04;
    const knobR = radius * 0.78;

    // Outer brass/obsidian bezel ring
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    const bezelGrad = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
    bezelGrad.addColorStop(0, "#242733");
    bezelGrad.addColorStop(0.5, "#0d0e14");
    bezelGrad.addColorStop(1, "#1c1f29");
    ctx.fillStyle = bezelGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(245, 176, 65, 0.22)";
    ctx.stroke();
    ctx.restore();

    // Scale tick marks
    const ticks = 40;
    for (let i = 0; i <= ticks; i++) {
      const t = i / ticks;
      const a = ARC_START + t * ARC_SWEEP;
      const major = i % 5 === 0;
      const r1 = trackR + (major ? 10 : 14);
      const r2 = trackR + 22;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.lineWidth = major ? 2.2 : 1;
      ctx.strokeStyle = major ? "rgba(245, 176, 65, 0.65)" : "rgba(255, 255, 255, 0.2)";
      ctx.stroke();
    }

    // Track trough
    ctx.beginPath();
    ctx.arc(cx, cy, trackR, ARC_START, ARC_START + ARC_SWEEP);
    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#08090d";
    ctx.stroke();

    // Target harmonic band
    const bandStart = ARC_START + clamp01(state.targetCenter - state.targetWidth * 0.5) * ARC_SWEEP;
    const bandEnd = ARC_START + clamp01(state.targetCenter + state.targetWidth * 0.5) * ARC_SWEEP;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, trackR, bandStart, bandEnd);
    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.strokeStyle = state.inBand ? "#4de2e6" : "#f5b041";
    ctx.shadowColor = state.inBand ? "#4de2e6" : "#f5b041";
    ctx.shadowBlur = state.inBand ? 22 : 12;
    ctx.stroke();

    // Dual-target secondary harmonic marker on Stage 2+
    if (state.stage >= 2) {
      const mirrorCenter = 1 - state.targetCenter;
      const mStart = ARC_START + clamp01(mirrorCenter - state.targetWidth * 0.35) * ARC_SWEEP;
      const mEnd = ARC_START + clamp01(mirrorCenter + state.targetWidth * 0.35) * ARC_SWEEP;
      ctx.beginPath();
      ctx.arc(cx, cy, trackR, mStart, mEnd);
      ctx.strokeStyle = "rgba(224, 90, 43, 0.75)";
      ctx.shadowColor = "#e05a2b";
      ctx.shadowBlur = 10;
      ctx.stroke();
    }
    ctx.restore();

    // Current dial position arc indicator
    const dialAngle = ARC_START + state.dialValue * ARC_SWEEP;
    const nx = cx + Math.cos(dialAngle) * trackR;
    const ny = cy + Math.sin(dialAngle) * trackR;
    ctx.save();
    ctx.beginPath();
    ctx.arc(nx, ny, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = state.inBand ? "#eaffff" : "#ff6b57";
    ctx.shadowColor = state.inBand ? "#4de2e6" : "#ff4d4d";
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.restore();

    // Main obsidian rotary knob
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, knobR, 0, Math.PI * 2);
    const knobGrad = ctx.createRadialGradient(
      cx - knobR * 0.3,
      cy - knobR * 0.35,
      knobR * 0.08,
      cx,
      cy,
      knobR
    );
    knobGrad.addColorStop(0, "#343848");
    knobGrad.addColorStop(0.42, "#14161e");
    knobGrad.addColorStop(1, "#07080b");
    ctx.fillStyle = knobGrad;
    ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
    ctx.shadowBlur = 28;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle =
      state.heat > 0.55
        ? `rgba(255, 77, 77, ${0.45 + state.heat * 0.45})`
        : "rgba(255, 255, 255, 0.09)";
    ctx.stroke();
    ctx.restore();

    // Obsidian fracture glow lines (brighten with thermal heat)
    if (state.heat > 0.08) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 92, 52, ${Math.min(0.85, state.heat * 0.95)})`;
      ctx.lineWidth = 1.6;
      ctx.shadowColor = "#ff4d2e";
      ctx.shadowBlur = 10 * state.heat;
      for (const pts of state.cracks) {
        ctx.beginPath();
        pts.forEach((p, idx) => {
          const px = cx + Math.cos(p.a + dialAngle * 0.35) * (knobR * p.r);
          const py = cy + Math.sin(p.a + dialAngle * 0.35) * (knobR * p.r);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }
      ctx.restore();
    }

    // Needle pointer carved into the knob
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(dialAngle) * (knobR * 0.38), cy + Math.sin(dialAngle) * (knobR * 0.38));
    ctx.lineTo(cx + Math.cos(dialAngle) * (knobR * 0.92), cy + Math.sin(dialAngle) * (knobR * 0.92));
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.strokeStyle = state.inBand ? "#4de2e6" : "#ff6b57";
    ctx.shadowColor = state.inBand ? "#4de2e6" : "#ff4d4d";
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.restore();

    // Center harmonic core / discharge button
    const coreR = knobR * 0.34;
    const ready = state.charge >= 0.35;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.fillStyle = ready ? "rgba(18, 42, 48, 0.95)" : "#0d0f15";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = ready ? "#4de2e6" : "rgba(255, 255, 255, 0.14)";
    if (ready) {
      ctx.shadowColor = "#4de2e6";
      ctx.shadowBlur = 14 + Math.sin(state.time * 8) * 6;
    }
    ctx.stroke();

    // Charge ring inside center core
    if (state.charge > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, coreR - 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * state.charge);
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#4de2e6";
      ctx.stroke();
    }

    ctx.fillStyle = ready ? "#eaffff" : "#7e8494";
    ctx.font = `700 ${Math.round(coreR * 0.34)}px ui-monospace, Consolas, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(ready ? "SURGE" : `${Math.round(state.dialValue * 100)}V`, cx, cy);
    ctx.restore();
  }

  function drawHeatBar() {
    const barW = Math.min(340, width * 0.72);
    const barH = 10;
    const x = cx - barW * 0.5;
    const y = cy + radius * 1.38;

    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    ctx.beginPath();
    ctx.roundRect(x, y, barW, barH, 5);
    ctx.fill();

    const fillW = barW * state.heat;
    if (fillW > 0) {
      const grad = ctx.createLinearGradient(x, y, x + barW, y);
      grad.addColorStop(0, "#f5b041");
      grad.addColorStop(0.6, "#ff7847");
      grad.addColorStop(1, "#ff3636");
      ctx.fillStyle = grad;
      ctx.shadowColor = state.heat > 0.6 ? "#ff3b3b" : "#f5b041";
      ctx.shadowBlur = state.heat > 0.6 ? 14 : 6;
      ctx.beginPath();
      ctx.roundRect(x, y, fillW, barH, 5);
      ctx.fill();
    }

    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(243, 238, 230, 0.55)";
    ctx.font = "600 10px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(`THERMAL INSTABILITY  ${Math.round(state.heat * 100)}%`, cx, y + 26);
    ctx.restore();
  }

  function drawEffects() {
    // Ripples
    for (const rp of state.ripples) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rp.r, 0, Math.PI * 2);
      ctx.strokeStyle = rp.color;
      ctx.globalAlpha = Math.max(0, rp.alpha);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const p of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating texts
    for (const ft of state.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life);
      ctx.fillStyle = ft.color;
      ctx.font = "800 18px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    // Screen flash
    if (state.flash > 0) {
      ctx.save();
      ctx.fillStyle =
        state.mode === "gameover"
          ? `rgba(255, 70, 60, ${state.flash * 0.35})`
          : `rgba(77, 226, 230, ${state.flash * 0.25})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  }

  function drawVitricPotentiometer() {
    const s = getVitricSliderRect();
    const half = state.targetWidth * 0.5;
    const tStart = clamp01(state.targetCenter - half);
    const tEnd = clamp01(state.targetCenter + half);
    const wiperX = s.x + state.dialValue * s.w;
    const vOut = (state.dialValue * 12).toFixed(2);
    const rTop = ((1 - state.dialValue) * 10).toFixed(1);
    const rBot = (state.dialValue * 10).toFixed(1);

    ctx.save();

    // Vitric-edge glass housing
    ctx.fillStyle = "rgba(12, 15, 22, 0.84)";
    ctx.strokeStyle = "rgba(140, 220, 235, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(s.x - 14, s.y - 22, s.w + 28, s.h + 44, 10);
    ctx.fill();
    ctx.stroke();

    // Resistance track
    const trackGrad = ctx.createLinearGradient(s.x, s.y, s.x + s.w, s.y);
    trackGrad.addColorStop(0, "#1c2230");
    trackGrad.addColorStop(state.dialValue, "#f5b041");
    trackGrad.addColorStop(1, "#2a1618");
    ctx.fillStyle = trackGrad;
    ctx.beginPath();
    ctx.roundRect(s.x, s.y, s.w, s.h, 6);
    ctx.fill();

    // Target harmonic zone on resistance track
    ctx.fillStyle = state.inBand ? "rgba(77, 226, 230, 0.45)" : "rgba(245, 176, 65, 0.35)";
    ctx.fillRect(s.x + tStart * s.w, s.y, (tEnd - tStart) * s.w, s.h);

    // Movable wiper contact
    ctx.fillStyle = state.inBand ? "#4de2e6" : "#ff5238";
    ctx.shadowColor = state.inBand ? "#4de2e6" : "#ff5238";
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.roundRect(wiperX - 5, s.y - 4, 10, s.h + 8, 3);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Dynamic voltage distribution & resistance split
    ctx.font = "600 10px ui-monospace, Consolas, monospace";
    ctx.fillStyle = "#b8beca";
    ctx.textAlign = "left";
    ctx.fillText(`V_OUT ${vOut}V  |  R1 ${rTop}kΩ / R2 ${rBot}kΩ`, s.x, s.y - 8);

    // Correct / Incorrect position indicator
    ctx.textAlign = "right";
    ctx.fillStyle = state.inBand ? "#4de2e6" : "#ff5c4d";
    ctx.fillText(state.inBand ? "● LOCKED (CORRECT)" : "▲ MISALIGNED", s.x + s.w, s.y - 8);

    ctx.restore();
  }

  function drawPuzzleStatus() {
    if (state.mode !== "playing") return;
    const currentV = state.dialValue * 12;
    const targetV = puzzle.targets[puzzle.currentIdx];
    const inRange = Math.abs(currentV - targetV) <= 0.65;

    ctx.save();
    ctx.font = "700 10px ui-monospace, Consolas, monospace";
    ctx.textAlign = "left";
    const startX = 24;
    const y = 72;

    ctx.fillStyle = "#8b8f9c";
    ctx.fillText(`PUZZLE #${puzzle.solvedCount + 1}:`, startX, y);

    puzzle.targets.forEach((tv, i) => {
      const x = startX + 74 + i * 58;
      const done = puzzle.locked[i];
      const active = i === puzzle.currentIdx;
      ctx.fillStyle = done ? "#4de2e6" : active ? (inRange ? "#f5b041" : "#ff5c4d") : "#5c6270";
      ctx.fillText(`${done ? "✓" : active ? "▶" : "•"}${tv.toFixed(1)}V`, x, y);
    });
    ctx.restore();
  }

  function drawStarterGuide() {
    if (state.mode !== "playing" || !starterGuide.active || starterGuide.completed) return;

    let msg = "";
    if (starterGuide.step === 1) {
      msg = "STEP 1/3: Walk & Jump using WASD or Arrow Keys";
    } else if (starterGuide.step === 2) {
      msg = "STEP 2/3: Drag the Dial or Vitric Slider to tune voltage";
    } else if (starterGuide.step === 3) {
      const pct = Math.min(100, Math.round((starterGuide.bothTimer / 3.0) * 100));
      msg = `STEP 3/3: Keep BOTH Motors Active (4.6V–7.4V) · ${pct}%`;
    }

    ctx.save();
    ctx.font = "700 12px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "#f5b041";
    ctx.fillText(msg, cx, 134);
    ctx.restore();
  }

  function drawPlayer() {
    if (state.mode !== "playing") return;
    ctx.save();
    const px = player.x - player.w * 0.5;
    const py = player.y;

    // Obsidian explorer body
    ctx.fillStyle = "#1b202c";
    ctx.strokeStyle = player.onDangerLedge ? "#ff5238" : "#4de2e6";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px, py, player.w, player.h, 6);
    ctx.fill();
    ctx.stroke();

    // Glowing visor
    ctx.fillStyle = player.onDangerLedge ? "#ff5238" : "#4de2e6";
    const visorX = player.facing > 0 ? player.x + 1 : player.x - 9;
    ctx.fillRect(visorX, py + 7, 8, 5);
    ctx.restore();
  }

  function render() {
    ctx.save();
    if (screenShakeEnabled && state.shake > 0.2) {
      const sx = (Math.random() - 0.5) * state.shake;
      const sy = (Math.random() - 0.5) * state.shake;
      ctx.translate(sx, sy);
    }

    drawBackground();
    drawWindAndToken();
    drawMotors();
    drawPotentiometer();
    drawVitricPotentiometer();
    drawPuzzleStatus();
    drawStarterGuide();
    drawPlayer();
    drawHeatBar();
    drawEffects();

    if (state.mode === "paused") {
      ctx.save();
      ctx.fillStyle = "rgba(6, 7, 11, 0.55)";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#f5b041";
      ctx.font = "800 28px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("PAUSED", cx, cy - 10);
      ctx.fillStyle = "#b8beca";
      ctx.font = "600 12px ui-monospace, Consolas, monospace";
      ctx.fillText("Press P / ESC to Resume  ·  R to Restart", cx, cy + 20);
      ctx.restore();
    }

    ctx.restore();
  }

  // Main loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
