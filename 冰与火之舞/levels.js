// 《冰与火之舞》三难度精选关卡数据与谱面生成器
// 角度约定 (屏幕坐标系 +Y 向下): 0=右, 90=下, 180=左, 270=上

window.ADOFAI_LEVELS = (() => {
  const ORBIT_RADIUS = 64;

  function normDeg(d) {
    return ((d % 360) + 360) % 360;
  }

  function buildChart(config) {
    const tiles = [{
      index: 0,
      x: 0,
      y: 0,
      inDir: 0,
      outDir: config.steps[0].dir,
      bpm: config.baseBpm,
      cw: 1,
      swirl: false,
      speedTag: null,
      deltaDeg: 180,
      hitTime: 0
    }];

    let curX = 0;
    let curY = 0;
    let curBpm = config.baseBpm;
    let curCw = 1;
    let curTime = 0;

    for (let i = 0; i < config.steps.length; i++) {
      const s = config.steps[i];
      const outDir = normDeg(s.dir);
      const rad = (outDir * Math.PI) / 180;
      curX += Math.cos(rad) * ORBIT_RADIUS;
      curY += Math.sin(rad) * ORBIT_RADIUS;

      const prevDir = i === 0 ? outDir : tiles[i].inDir;
      const startAngle = normDeg(prevDir + 180);

      let deltaDeg = curCw === 1
        ? normDeg(outDir - startAngle)
        : normDeg(startAngle - outDir);
      if (deltaDeg === 0) deltaDeg = 360;

      const stepDur = (60 / curBpm) * (deltaDeg / 180);
      curTime += stepDur;

      // 落地后触发的特效（影响下一拍）
      let nextBpm = curBpm;
      let speedTag = null;
      if (s.bpm) {
        nextBpm = s.bpm;
        speedTag = s.bpm > curBpm ? "fast" : "slow";
      }
      const nextCw = s.swirl ? -curCw : curCw;

      tiles.push({
        index: i + 1,
        x: curX,
        y: curY,
        inDir: outDir,
        startAngle,
        targetAngle: outDir,
        deltaDeg,
        cw: curCw,
        bpm: curBpm,
        nextBpm,
        nextCw,
        swirl: !!s.swirl,
        speedTag,
        hitTime: curTime,
        note: s.note || null
      });

      curBpm = nextBpm;
      curCw = nextCw;
    }

    return {
      ...config,
      orbitRadius: ORBIT_RADIUS,
      totalDuration: curTime,
      tiles
    };
  }

  // 辅助函数：按方向数组批量生成段落
  function seq(dirs, opts = {}) {
    return dirs.map((d, idx) => ({
      dir: d,
      swirl: opts.swirlAt === idx,
      bpm: opts.bpmAt && opts.bpmAt[idx] ? opts.bpmAt[idx] : undefined
    }));
  }

  // 1. 简单：World 1-X《冰与火之舞 (A Dance of Fire and Ice)》 150 BPM
  // 特点：平稳四拍直线 + 90度转弯 + 少量半拍内折，节奏清晰
  const easySteps = [
    // 前奏直线 8 拍
    ...seq([0, 0, 0, 0, 0, 0, 0, 0]),
    // 阶梯转弯 (90度交替)
    ...seq([270, 0, 270, 0, 90, 0, 90, 0]),
    // 横向推进 + 柔和折返
    ...seq([0, 0, 0, 0, 270, 270, 0, 0]),
    // 半拍小连击 (270 -> 0 -> 90 顺时针为 90°/270°/90°)
    ...seq([90, 0, 270, 0, 90, 0, 270, 0]),
    // 45度轻度斜坡
    ...seq([315, 0, 45, 0, 315, 0, 45, 0]),
    // 中段平稳旋律
    ...seq([0, 0, 90, 90, 0, 0, 270, 270]),
    // 尾声冲刺直线 + 收尾台阶
    ...seq([0, 0, 0, 0, 270, 0, 90, 0, 0, 0, 0, 0])
  ];

  // 2. 中等：World 6-X《PULSE (脉冲)》 175 BPM
  // 特点：175 BPM 动感电音，引入反向漩涡 (swirl) 与 45°/90° 切分节奏
  const mediumSteps = [
    // 开场强拍
    ...seq([0, 0, 0, 0, 270, 0, 270, 0]),
    // 反向漩涡切换
    ...seq([0, 90, 0, 90, 0, 270, 0, 270], { swirlAt: 0 }),
    // 切分 45° 斜角脉冲
    ...seq([315, 45, 315, 45, 0, 0, 270, 0]),
    // 再次反转 + 轻微减速喘息再加速
    ...seq([0, 270, 180, 270, 0, 0, 90, 0], {
      swirlAt: 0,
      bpmAt: { 2: 145, 5: 175 }
    }),
    // 高能连续转折
    ...seq([315, 0, 270, 0, 45, 0, 90, 0]),
    ...seq([0, 270, 0, 90, 0, 270, 0, 0], { swirlAt: 2 }),
    // 终段脉冲
    ...seq([315, 45, 315, 45, 0, 0, 0, 0])
  ];

  // 3. 困难：World B-X《Thanks For Playing My Game (感谢游玩)》 150 -> 300 BPM
  // 特点：阶梯连打 + 急转 + 经典翻倍加速至 300 BPM
  const hardSteps = [
    // 起手 150 BPM 热身
    ...seq([0, 0, 0, 0, 270, 0, 90, 0]),
    // 提速至 200 BPM + 连续半拍
    ...seq([0, 270, 0, 270, 0, 90, 0, 90], { bpmAt: { 0: 200 } }),
    // 反向漩涡 + 45度快打
    ...seq([315, 0, 45, 0, 315, 0, 45, 0], { swirlAt: 0 }),
    // 再度提速至 240 BPM
    ...seq([0, 0, 270, 270, 0, 0, 90, 90], { bpmAt: { 0: 240 } }),
    // 极限 300 BPM 冲刺！
    ...seq([0, 0, 0, 0, 270, 0, 270, 0, 90, 0, 90, 0], {
      bpmAt: { 0: 300 },
      swirlAt: 4
    }),
    // 300 BPM 终极阶梯 + 稳落收尾
    ...seq([0, 270, 0, 90, 0, 270, 0, 0, 0, 0], {
      swirlAt: 0,
      bpmAt: { 7: 150 }
    })
  ];

  return {
    easy: buildChart({
      id: "easy",
      code: "1-X",
      name: "冰与火之舞",
      enName: "A Dance of Fire and Ice",
      difficulty: "简单",
      baseBpm: 150,
      theme: {
        bgTop: "#130d1e",
        bgBottom: "#090b14",
        tileFill: "#1e293b",
        tileStroke: "#64748b",
        tileActive: "#fbbf24",
        accent: "#ff5733"
      },
      musicProfile: {
        scale: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25], // C 大调五声音阶
        chords: [
          [130.81, 196.0, 261.63],
          [110.0, 164.81, 220.0],
          [174.61, 220.0, 261.63],
          [196.0, 246.94, 293.66]
        ],
        wave: "triangle"
      },
      steps: easySteps
    }),
    medium: buildChart({
      id: "medium",
      code: "6-X",
      name: "PULSE (脉冲)",
      enName: "PULSE",
      difficulty: "中等",
      baseBpm: 175,
      theme: {
        bgTop: "#081c2e",
        bgBottom: "#060914",
        tileFill: "#0f2942",
        tileStroke: "#38bdf8",
        tileActive: "#f472b6",
        accent: "#38bdf8"
      },
      musicProfile: {
        scale: [293.66, 349.23, 392.0, 440.0, 523.25, 587.33], // D 小调
        chords: [
          [146.83, 220.0, 293.66],
          [116.54, 174.61, 233.08],
          [130.81, 196.0, 261.63],
          [110.0, 164.81, 220.0]
        ],
        wave: "sawtooth"
      },
      steps: mediumSteps
    }),
    hard: buildChart({
      id: "hard",
      code: "B-X",
      name: "Thanks For Playing My Game",
      enName: "感谢游玩",
      difficulty: "困难",
      baseBpm: 150,
      theme: {
        bgTop: "#240a18",
        bgBottom: "#090710",
        tileFill: "#2a1222",
        tileStroke: "#fb7185",
        tileActive: "#fde047",
        accent: "#f43f5e"
      },
      musicProfile: {
        scale: [329.63, 392.0, 440.0, 493.88, 587.33, 659.25], // E 小调高能
        chords: [
          [164.81, 246.94, 329.63],
          [130.81, 196.0, 261.63],
          [146.83, 220.0, 293.66],
          [123.47, 185.0, 246.94]
        ],
        wave: "square"
      },
      steps: hardSteps
    })
  };
})();
