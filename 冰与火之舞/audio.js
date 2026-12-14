// Web Audio API 实时音乐合成与音效引擎（音画严格同步）
window.ADOFAIAudio = (() => {
  let ctx = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let schedulerTimer = null;

  let activeLevel = null;
  let songStartCtxTime = 0; // beat 0 对应的 AudioContext 时间
  let pauseCtxTime = 0;
  let nextTileToSchedule = 1;
  let nextCountdownToSchedule = 0;
  let countdownStartBeatTime = 0;
  let isPlaying = false;

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.85;
      masterGain.connect(ctx.destination);

      musicGain = ctx.createGain();
      musicGain.gain.value = 0.55;
      musicGain.connect(masterGain);

      sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.8;
      sfxGain.connect(masterGain);
    }
    if (ctx.state === "suspended") {
      ctx.resume();
    }
    return ctx;
  }

  function playTone(freq, startTime, duration, type, volume, targetGain) {
    if (!ctx || startTime < ctx.currentTime - 0.05) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), startTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(g);
    g.connect(targetGain || musicGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  function playKick(startTime) {
    if (!ctx || startTime < ctx.currentTime - 0.05) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(140, startTime);
    osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.12);

    g.gain.setValueAtTime(0.55, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.15);

    osc.connect(g);
    g.connect(musicGain);
    osc.start(startTime);
    osc.stop(startTime + 0.16);
  }

  function playHat(startTime) {
    if (!ctx || startTime < ctx.currentTime - 0.05) return;
    const bufferSize = Math.floor(ctx.sampleRate * 0.04);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.3));
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 6500;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.04);

    src.connect(filter);
    filter.connect(g);
    g.connect(musicGain);
    src.start(startTime);
  }

  function playCountdownTick(startTime, accent) {
    playTone(accent ? 880 : 660, startTime, 0.09, "triangle", accent ? 0.35 : 0.22, sfxGain);
  }

  function playHit(quality = "perfect") {
    ensureContext();
    const now = ctx.currentTime;
    const freq = quality === "perfect" ? 980 : quality === "early" ? 760 : 680;
    playTone(freq, now, 0.06, "triangle", 0.35, sfxGain);
    playTone(freq * 1.5, now, 0.04, "sine", 0.18, sfxGain);
  }

  function playFail() {
    ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.35);
    g.gain.setValueAtTime(0.4, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  function playClear() {
    ensureContext();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      playTone(f, now + idx * 0.09, 0.28, "triangle", 0.32, sfxGain);
    });
  }

  function scheduleAhead() {
    if (!isPlaying || !activeLevel || !ctx) return;
    const lookahead = 0.22;
    const now = ctx.currentTime;

    // 1. 倒计时节拍 (4 拍)
    const beatDur0 = 60 / activeLevel.baseBpm;
    while (nextCountdownToSchedule < 4) {
      const t = songStartCtxTime - (4 - nextCountdownToSchedule) * beatDur0;
      if (t > now + lookahead) break;
      playCountdownTick(t, nextCountdownToSchedule === 0);
      playKick(t);
      nextCountdownToSchedule++;
    }

    // 2. 关卡每个方块节拍对应的旋律与鼓点
    const tiles = activeLevel.tiles;
    const profile = activeLevel.musicProfile;
    while (nextTileToSchedule < tiles.length) {
      const tile = tiles[nextTileToSchedule];
      const t = songStartCtxTime + tile.hitTime;
      if (t > now + lookahead) break;

      const stepIdx = nextTileToSchedule - 1;
      const chord = profile.chords[Math.floor(stepIdx / 4) % profile.chords.length];
      const noteFreq = profile.scale[(stepIdx * 2 + (stepIdx % 3)) % profile.scale.length];
      const beatLen = Math.min(0.45, (60 / tile.bpm) * (tile.deltaDeg / 180));

      // 主旋律音符
      playTone(noteFreq, t, beatLen * 0.9, profile.wave, 0.16, musicGain);

      // 每 2 拍或 4 拍铺和弦/低音
      if (stepIdx % 2 === 0) {
        playKick(t);
        playTone(chord[0] * 0.5, t, beatLen * 1.4, "sine", 0.26, musicGain);
      } else {
        playHat(t);
      }

      if (stepIdx % 4 === 0) {
        chord.forEach((cFreq) => {
          playTone(cFreq, t, beatLen * 2.2, "triangle", 0.08, musicGain);
        });
      }

      nextTileToSchedule++;
    }
  }

  function start(level, countdownBeats = 4) {
    ensureContext();
    stop();
    activeLevel = level;
    const beatDur = 60 / level.baseBpm;
    countdownStartBeatTime = countdownBeats * beatDur;
    songStartCtxTime = ctx.currentTime + countdownStartBeatTime;
    nextTileToSchedule = 1;
    nextCountdownToSchedule = 0;
    isPlaying = true;
    schedulerTimer = setInterval(scheduleAhead, 30);
    scheduleAhead();
    return {
      songStartCtxTime,
      countdownDuration: countdownStartBeatTime
    };
  }

  function getSongTime(offsetMs = 0) {
    if (!ctx || !activeLevel) return -countdownStartBeatTime;
    return (ctx.currentTime - songStartCtxTime) - offsetMs / 1000;
  }

  function pause() {
    if (!isPlaying || !ctx) return;
    isPlaying = false;
    pauseCtxTime = ctx.currentTime;
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
    ctx.suspend();
  }

  function resume() {
    if (isPlaying || !ctx || !activeLevel) return;
    ctx.resume();
    const pausedDuration = ctx.currentTime - pauseCtxTime;
    songStartCtxTime += pausedDuration;
    isPlaying = true;
    schedulerTimer = setInterval(scheduleAhead, 30);
    scheduleAhead();
  }

  function stop() {
    isPlaying = false;
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume();
    }
  }

  return {
    ensureContext,
    start,
    pause,
    resume,
    stop,
    getSongTime,
    playHit,
    playFail,
    playClear
  };
})();
