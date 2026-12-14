(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // UI 元素
  const hud = document.getElementById("hud");
  const menuOverlay = document.getElementById("menuOverlay");
  const pauseOverlay = document.getElementById("pauseOverlay");
  const resultOverlay = document.getElementById("resultOverlay");

  const hudLevelCode = document.getElementById("hudLevelCode");
  const hudLevelName = document.getElementById("hudLevelName");
  const progressBar = document.getElementById("progressBar");
  const hudProgressText = document.getElementById("hudProgressText");
  const hudBpmText = document.getElementById("hudBpmText");
  const hudAccuracy = document.getElementById("hudAccuracy");
  const hudCombo = document.getElementById("hudCombo");

  const chkPractice = document.getElementById("chkPractice");
  const offsetValueEl = document.getElementById("offsetValue");

  // 游戏状态
  let state = "menu"; // menu | playing | paused | result
  let currentLevel = null;
  let pivotIndex = 0; // 当前圆心所在方块索引
  let offsetMs = Number(localStorage.getItem("adofai_offset_ms") || 0);
  let practiceMode = false;

  // 统计
  let stats = { perfect: 0, early: 0, late: 0, miss: 0, combo: 0, maxCombo: 0 };

  // 摄像机与特效
  let camX = 0;
  let camY = 0;
  let particles = [];
  let floatingTexts = [];
  let trail = [];
  let stars = [];
  let bgPulse = 0;
  let rafId = null;

  // 初始化星空背景
  function initStars() {
    stars = [];
    for (let i = 0; i < 90; i++) {
      stars.push({
        x: Math.random() * 2000 - 1000,
        y: Math.random() * 2000 - 1000,
        r: Math.random() * 1.8 + 0.5,
        alpha: Math.random() * 0.6 + 0.2
      });
    }
  }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resize);
  resize();
  initStars();

  function refreshBestScores() {
    ["easy", "medium", "hard"].forEach((id) => {
      const val = localStorage.getItem(`adofai_best_${id}`);
      const el = document.getElementById(`best-${id}`);
      if (el) el.textContent = val ? `最高准度: ${val}%` : "最高准度: --";
    });
    offsetValueEl.textContent = `${offsetMs} ms`;
  }
  refreshBestScores();

  // 偏移校准
  document.getElementById("btnOffsetDec").addEventListener("click", () => {
    offsetMs = Math.max(-200, offsetMs - 10);
    localStorage.setItem("adofai_offset_ms", String(offsetMs));
    offsetValueEl.textContent = `${offsetMs} ms`;
  });
  document.getElementById("btnOffsetInc").addEventListener("click", () => {
    offsetMs = Math.min(200, offsetMs + 10);
    localStorage.setItem("adofai_offset_ms", String(offsetMs));
    offsetValueEl.textContent = `${offsetMs} ms`;
  });

  // 启动关卡
  function startLevel(levelId) {
    currentLevel = window.ADOFAI_LEVELS[levelId];
    if (!currentLevel) return;

    practiceMode = chkPractice.checked;
    state = "playing";
    pivotIndex = 0;
    camX = 0;
    camY = 0;
    particles = [];
    floatingTexts = [];
    trail = [];
    bgPulse = 0;
    stats = { perfect: 0, early: 0, late: 0, miss: 0, combo: 0, maxCombo: 0 };

    menuOverlay.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    resultOverlay.classList.add("hidden");
    hud.classList.remove("hidden");

    hudLevelCode.textContent = currentLevel.code;
    hudLevelName.textContent = currentLevel.name;
    hudBpmText.textContent = `${currentLevel.baseBpm} BPM`;
    updateHud();

    window.ADOFAIAudio.start(currentLevel, 4);
    if (!rafId) {
      rafId = requestAnimationFrame(loop);
    }
  }

  function updateHud() {
    if (!currentLevel) return;
    const total = currentLevel.tiles.length - 1;
    const pct = Math.min(100, Math.round((pivotIndex / total) * 100));
    progressBar.style.width = `${pct}%`;
    hudProgressText.textContent = `${pct}%`;

    const activeTile = currentLevel.tiles[Math.min(pivotIndex + 1, total)];
    hudBpmText.textContent = `${activeTile.bpm} BPM`;

    const hits = stats.perfect + stats.early + stats.late + stats.miss;
    const acc = hits === 0
      ? 100
      : ((stats.perfect * 1 + stats.early * 0.75 + stats.late * 0.75) / hits) * 100;
    hudAccuracy.textContent = `${acc.toFixed(1)}%`;
    hudCombo.textContent = String(stats.combo);
  }

  function spawnBurst(x, y, color, count = 16) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
      const spd = 80 + Math.random() * 190;
      particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.65,
        r: 2.5 + Math.random() * 3,
        color
      });
    }
  }

  function spawnText(x, y, text, color) {
    floatingTexts.push({ x, y: y - 24, text, color, life: 0.75, maxLife: 0.75 });
  }

  function finishGame(cleared) {
    state = "result";
    window.ADOFAIAudio.stop();
    if (cleared) {
      window.ADOFAIAudio.playClear();
    } else {
      window.ADOFAIAudio.playFail();
    }

    const total = currentLevel.tiles.length - 1;
    const pct = Math.min(100, Math.round((pivotIndex / total) * 100));
    const hits = stats.perfect + stats.early + stats.late + stats.miss;
    const acc = hits === 0
      ? 0
      : ((stats.perfect * 1 + stats.early * 0.75 + stats.late * 0.75) / hits) * 100;

    if (cleared) {
      const prev = Number(localStorage.getItem(`adofai_best_${currentLevel.id}`) || 0);
      if (acc > prev) {
        localStorage.setItem(`adofai_best_${currentLevel.id}`, acc.toFixed(1));
        refreshBestScores();
      }
    }

    const badge = document.getElementById("resultBadge");
    badge.textContent = cleared ? "CLEAR!" : "FAILED";
    badge.className = cleared ? "result-badge" : "result-badge fail";

    document.getElementById("resultTitle").textContent = cleared ? "恭喜通关！" : "行星碎裂了...";
    document.getElementById("resultSub").textContent = `${currentLevel.code} · ${currentLevel.name}`;
    document.getElementById("resAccuracy").textContent = `${acc.toFixed(1)}%`;
    document.getElementById("resCombo").textContent = String(stats.maxCombo);
    document.getElementById("resProgress").textContent = `${pct}%`;
    document.getElementById("resPerfect").textContent = String(stats.perfect);
    document.getElementById("resEarly").textContent = String(stats.early);
    document.getElementById("resLate").textContent = String(stats.late);
    document.getElementById("resMiss").textContent = String(stats.miss);

    hud.classList.add("hidden");
    resultOverlay.classList.remove("hidden");
  }

  function handleHitInput() {
    if (state !== "playing" || !currentLevel) return;
    const songTime = window.ADOFAIAudio.getSongTime(offsetMs);
    const nextIdx = pivotIndex + 1;
    if (nextIdx >= currentLevel.tiles.length) return;

    const targetTile = currentLevel.tiles[nextIdx];
    const err = songTime - targetTile.hitTime;

    // 倒计时阶段或距离首个方块太远时忽略误触
    if (pivotIndex === 0 && err < -0.22) return;

    // 过早按压 (超过 150ms)
    if (err < -0.15) {
      if (practiceMode) {
        stats.miss++;
        stats.combo = 0;
        spawnText(targetTile.x, targetTile.y, "过早!", "#fb7185");
        updateHud();
        return;
      }
      stats.miss++;
      spawnBurst(targetTile.x, targetTile.y, "#ff5733", 28);
      finishGame(false);
      return;
    }

    // 有效判定窗口
    if (Math.abs(err) <= 0.155) {
      let quality = "perfect";
      let label = "完美!";
      let color = "#fbbf24";

      if (Math.abs(err) <= 0.065) {
        stats.perfect++;
      } else if (err < 0) {
        quality = "early";
        label = "偏早";
        color = "#38bdf8";
        stats.early++;
      } else {
        quality = "late";
        label = "偏晚";
        color = "#c084fc";
        stats.late++;
      }

      stats.combo++;
      stats.maxCombo = Math.max(stats.maxCombo, stats.combo);
      bgPulse = 1;

      window.ADOFAIAudio.playHit(quality);
      spawnBurst(targetTile.x, targetTile.y, color, quality === "perfect" ? 18 : 10);
      spawnText(targetTile.x, targetTile.y, label, color);

      pivotIndex = nextIdx;
      updateHud();

      if (pivotIndex >= currentLevel.tiles.length - 1) {
        setTimeout(() => {
          if (state === "playing") finishGame(true);
        }, 280);
      }
    }
  }

  function pauseGame() {
    if (state !== "playing") return;
    state = "paused";
    window.ADOFAIAudio.pause();
    document.getElementById("pauseLevelInfo").textContent = `${currentLevel.code} · ${currentLevel.name}`;
    pauseOverlay.classList.remove("hidden");
  }

  function resumeGame() {
    if (state !== "paused") return;
    state = "playing";
    pauseOverlay.classList.add("hidden");
    window.ADOFAIAudio.resume();
  }

  function backToMenu() {
    state = "menu";
    window.ADOFAIAudio.stop();
    hud.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    resultOverlay.classList.add("hidden");
    menuOverlay.classList.remove("hidden");
  }

  // 按钮绑定
  document.querySelectorAll(".play-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      startLevel(btn.dataset.level);
    });
  });
  document.getElementById("btnPause").addEventListener("click", pauseGame);
  document.getElementById("btnResume").addEventListener("click", resumeGame);
  document.getElementById("btnRestartPause").addEventListener("click", () => startLevel(currentLevel.id));
  document.getElementById("btnBackMenuPause").addEventListener("click", backToMenu);
  document.getElementById("btnRetryResult").addEventListener("click", () => startLevel(currentLevel.id));
  document.getElementById("btnMenuResult").addEventListener("click", backToMenu);

  // 键盘与鼠标输入
  const VALID_KEYS = new Set(["Space", "KeyJ", "KeyK", "KeyF", "KeyD", "Enter", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.code === "Escape") {
      if (state === "playing") pauseGame();
      else if (state === "paused") resumeGame();
      return;
    }
    if (e.code === "KeyR" && (state === "playing" || state === "paused" || state === "result")) {
      startLevel(currentLevel.id);
      return;
    }
    if (state === "playing" && VALID_KEYS.has(e.code)) {
      e.preventDefault();
      handleHitInput();
    }
  });

  canvas.addEventListener("mousedown", (e) => {
    if (e.button === 0 && state === "playing") {
      handleHitInput();
    }
  });
  canvas.addEventListener("touchstart", (e) => {
    if (state === "playing") {
      e.preventDefault();
      handleHitInput();
    }
  }, { passive: false });

  // 渲染辅助
  function drawPlanet(x, y, radius, innerColor, glowColor) {
    const grad = ctx.createRadialGradient(x, y, radius * 0.2, x, y, radius * 2.1);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.35, innerColor);
    grad.addColorStop(0.7, glowColor);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius * 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = innerColor;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  let lastFrameTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;

    const w = window.innerWidth;
    const h = window.innerHeight;

    // 背景渲染
    if (currentLevel) {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, currentLevel.theme.bgTop);
      bg.addColorStop(1, currentLevel.theme.bgBottom);
      ctx.fillStyle = bg;
    } else {
      ctx.fillStyle = "#090b14";
    }
    ctx.fillRect(0, 0, w, h);

    if (bgPulse > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${bgPulse * 0.04})`;
      ctx.fillRect(0, 0, w, h);
      bgPulse = Math.max(0, bgPulse - dt * 4);
    }

    // 视差星空
    ctx.fillStyle = "#ffffff";
    for (const s of stars) {
      const sx = ((s.x - camX * 0.15) % w + w) % w;
      const sy = ((s.y - camY * 0.15) % h + h) % h;
      ctx.globalAlpha = s.alpha;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (state === "playing" && currentLevel) {
      const songTime = window.ADOFAIAudio.getSongTime(offsetMs);
      const tiles = currentLevel.tiles;
      const nextIdx = Math.min(pivotIndex + 1, tiles.length - 1);
      const targetTile = tiles[nextIdx];
      const pivotTile = tiles[pivotIndex];

      // 检查是否漏拍 (超时未按)
      if (pivotIndex < tiles.length - 1 && songTime - targetTile.hitTime > 0.16) {
        if (practiceMode) {
          stats.miss++;
          stats.combo = 0;
          spawnText(targetTile.x, targetTile.y, "漏拍", "#94a3b8");
          pivotIndex = nextIdx;
          updateHud();
          if (pivotIndex >= tiles.length - 1) finishGame(true);
        } else {
          stats.miss++;
          spawnBurst(targetTile.x, targetTile.y, "#ff5733", 28);
          finishGame(false);
        }
      }

      // 平滑摄像机追踪当前圆心
      camX += (pivotTile.x - camX) * Math.min(1, dt * 8);
      camY += (pivotTile.y - camY) * Math.min(1, dt * 8);

      ctx.save();
      ctx.translate(w / 2 - camX, h / 2 - camY);

      // 绘制轨道连线与方块
      const visibleStart = Math.max(0, pivotIndex - 10);
      const visibleEnd = Math.min(tiles.length - 1, pivotIndex + 22);

      for (let i = visibleStart; i < visibleEnd; i++) {
        const a = tiles[i];
        const b = tiles[i + 1];
        ctx.strokeStyle = i < pivotIndex ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.3)";
        ctx.lineWidth = 10;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      for (let i = visibleStart; i <= visibleEnd; i++) {
        const t = tiles[i];
        const isCurrent = i === pivotIndex;
        const isTarget = i === pivotIndex + 1;
        const isPassed = i < pivotIndex;

        ctx.save();
        ctx.translate(t.x, t.y);
        ctx.rotate((t.inDir * Math.PI) / 180);

        const size = isTarget ? 28 : 24;
        ctx.fillStyle = isPassed
          ? "rgba(30, 41, 59, 0.55)"
          : isCurrent
          ? currentLevel.theme.tileActive
          : currentLevel.theme.tileFill;
        ctx.strokeStyle = isTarget ? "#ffffff" : currentLevel.theme.tileStroke;
        ctx.lineWidth = isTarget ? 3 : 2;

        ctx.beginPath();
        ctx.roundRect(-size / 2, -size / 2, size, size, 6);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // 特效图标：漩涡 / 变速
        if (t.swirl) {
          ctx.strokeStyle = "#c084fc";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(t.x, t.y, 18, 0, Math.PI * 1.5);
          ctx.stroke();
        }
        if (t.speedTag) {
          ctx.fillStyle = t.speedTag === "fast" ? "#fb923c" : "#38bdf8";
          ctx.font = "bold 12px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(t.speedTag === "fast" ? "⚡加速" : "🐢减速", t.x, t.y - 22);
        }
      }

      // 计算旋转行星角度
      let orbitDeg = targetTile.startAngle;
      if (pivotIndex < tiles.length - 1) {
        if (songTime < 0) {
          orbitDeg = targetTile.startAngle + targetTile.cw * (songTime * (currentLevel.baseBpm / 60) * 180);
        } else {
          const t0 = pivotTile.hitTime;
          const t1 = targetTile.hitTime;
          const p = (songTime - t0) / Math.max(0.001, t1 - t0);
          orbitDeg = targetTile.startAngle + targetTile.cw * targetTile.deltaDeg * p;
        }
      }

      const orbitRad = (orbitDeg * Math.PI) / 180;
      const ox = pivotTile.x + Math.cos(orbitRad) * currentLevel.orbitRadius;
      const oy = pivotTile.y + Math.sin(orbitRad) * currentLevel.orbitRadius;

      // 轨道虚线圆环
      ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.arc(pivotTile.x, pivotTile.y, currentLevel.orbitRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 连杆
      ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pivotTile.x, pivotTile.y);
      ctx.lineTo(ox, oy);
      ctx.stroke();

      // 拖尾粒子
      const fireIsPivot = pivotIndex % 2 === 0;
      trail.push({
        x: ox,
        y: oy,
        color: fireIsPivot ? "#38bdf8" : "#ff5733",
        life: 0.25
      });
      for (let i = trail.length - 1; i >= 0; i--) {
        const tr = trail[i];
        tr.life -= dt;
        if (tr.life <= 0) {
          trail.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = tr.life * 2;
        ctx.fillStyle = tr.color;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, 7 * (tr.life / 0.25), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 绘制火球与冰球
      if (fireIsPivot) {
        drawPlanet(pivotTile.x, pivotTile.y, 13, "#ff5733", "rgba(255, 87, 51, 0.35)");
        drawPlanet(ox, oy, 13, "#38bdf8", "rgba(56, 189, 248, 0.35)");
      } else {
        drawPlanet(pivotTile.x, pivotTile.y, 13, "#38bdf8", "rgba(56, 189, 248, 0.35)");
        drawPlanet(ox, oy, 13, "#ff5733", "rgba(255, 87, 51, 0.35)");
      }

      // 粒子与浮动判定文字
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const ft = floatingTexts[i];
        ft.life -= dt;
        if (ft.life <= 0) {
          floatingTexts.splice(i, 1);
          continue;
        }
        ft.y -= 28 * dt;
        ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
        ctx.fillStyle = ft.color;
        ctx.font = "bold 18px 'Microsoft YaHei', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;

      // 倒计时提示
      if (songTime < 0) {
        const beatDur = 60 / currentLevel.baseBpm;
        const beatsLeft = Math.ceil(-songTime / beatDur);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 46px 'Microsoft YaHei', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(beatsLeft <= 1 ? "开始!" : String(beatsLeft - 1), pivotTile.x, pivotTile.y - 95);
      }

      ctx.restore();
    }

    rafId = requestAnimationFrame(loop);
  }

  rafId = requestAnimationFrame(loop);
})();
