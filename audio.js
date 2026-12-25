/* Dombarbar: every sound is synthesised with Web Audio. The only audio file is the optional match
   song; without it, a match plays the beat that is composed below. */
(function (root) {
  "use strict";

  const STORAGE_KEY = "dombarbar-sound";
  const LEGACY_STORAGE_KEY = "ad-suara";
  const MASTER_VOLUME = 0.9;
  const MUSIC_VOLUME = 0.34;
  const SCHEDULER_INTERVAL_MS = 50;
  const TEMPOS = { menu: 96, match: 116 };
  const MATCH_SONG_URL = "match-song.mp3";
  const SONG_FADE_IN_SECONDS = 2;
  const SONG_FADE_OUT_SECONDS = 2.5;
  const SONG_HIDE_SECONDS = 0.1;

  // Drum patterns of 16 steps: D = low drum, d = high drum, t = slap, p = soft tap
  const DRUM_PATTERNS = ["D.tpd.t.D.dDt.tp", "D.tpd.t.DDd.tttp"];

  /* The match beat, in "jedag jedug" style: a build-up and two drops of four bars, then it loops.
     Every string is one bar of 16 steps, and a dot is a rest.
     kicks: K = "dag", B = "dug" (tuned to the bar's chord), k = soft pickup before either
     claps: s, hats: h, bass: r, chords: c, bleats: m, drums: as in DRUM_PATTERNS
     lead: a letter of LEAD_NOTES */
  const BEAT_TEMPO = 128;
  const BEAT_VOLUME = 0.7;
  // Higher is louder and rougher. The kicks get their own distortion before that of the whole beat.
  const BEAT_DRIVE = 2.2;
  const KICK_DRIVE = 6;
  const BEAT_CHORDS = [
    { root: 43.65, notes: [349.2, 440, 523.3] }, // F
    { root: 49, notes: [392, 493.9, 587.3] }, // G
    { root: 41.2, notes: [329.6, 392, 493.9] }, // Em
    { root: 55, notes: [329.6, 440, 523.3] }, // Am
  ];
  // The five tones of the Sundanese pelog degung scale, plus a high E
  const LEAD_NOTES = { e: 659.3, f: 698.5, g: 784, b: 987.8, c: 1046.5, E: 1318.5 };
  const LEAD_THEME = [
    "c.ccb..c.cg.f.g.",
    "b.bbg..b.bf.g...",
    "g.ggf..g.ge.f.g.",
    "e.eef..g.gb.....",
  ];
  const LEAD_ANSWER = [
    "c.cE.c.b.bc.g.f.",
    "b.bc.b.g.gb.f.g.",
    "g.gb.g.f.fg.e.f.",
    "e.eg.b.c........",
  ];
  const repeatBar = (bar, lastBar) => [bar, bar, bar, lastBar || bar];
  const BEAT_SECTIONS = [
    {
      kicks: ["K.......K.......", "K.......K.......", "K...K...K...K...", "K.K.K.K.KKKK...."],
      claps: ["................", "....s.......s...", "....s.......s...", "s.s.s.s.ssss...."],
      hats: repeatBar("..h...h...h...h.", "................"),
      chords: repeatBar("c.....c.....c...", "c..............."),
      bleats: repeatBar("................", "............m..."),
      lead: LEAD_THEME,
    },
    {
      kicks: repeatBar("K..kB..kK..kB..k", "K..kB..kKKK.B..."),
      claps: repeatBar("....s.......s...", "....s.......s.s."),
      hats: repeatBar("..h...h...h...h."),
      bass: repeatBar("..r..rr...r..rr.", "..r..rr........."),
      chords: repeatBar("..c...c...c...c."),
      bleats: ["................", "..........m.mm..", "................", "................"],
      lead: LEAD_THEME,
    },
    {
      kicks: repeatBar("K.KkB..kK.KkB.kk", "K.KkB..kKKKK...."),
      claps: repeatBar("....s.......s...", "....s...ssss...."),
      hats: repeatBar("h.hhh.hhh.hhh.hh", "h.hhh.hhh......."),
      bass: repeatBar(".r...rr..r...rr.", ".r...rr........."),
      chords: repeatBar("..c...c...c...c.", "..c...c........."),
      drums: repeatBar(".t.t.d.t.t.t.dt.", ".t.t.d.t........"),
      bleats: ["......m.......m.", "..........m.mm..", "......m.......m.", "............m..."],
      lead: LEAD_ANSWER,
    },
  ];

  let audioContext = null;
  let masterGain = null;
  let musicGain = null;
  let noiseBuffer = null;
  let enabled = readEnabled();
  let track = null; // "menu", "match", or null for silence
  let nextStepTime = 0;
  let stepIndex = 0;
  let isSongRequested = false;
  let isSongEnded = false; // the match is decided, but its screen is still open
  let songBuffer = null;
  let playingSong = null; // { source, fade, startTime }

  function readEnabled() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
      return saved !== "0";
    } catch (e) {
      return true;
    }
  }

  function saveEnabled() {
    try {
      localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
    } catch (e) {
      // Storage may be blocked; the setting then only lasts for this visit.
    }
  }

  /* Browsers only allow audio after a user gesture, so call this from input handlers. */
  function unlock() {
    if (!audioContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      try {
        audioContext = new AudioContextClass();
      } catch (e) {
        return;
      }
      createOutputs();
      createNoiseBuffer();
      setInterval(scheduleMusic, SCHEDULER_INTERVAL_MS);
      document.addEventListener("visibilitychange", updateSong);
    }
    if (audioContext.state !== "running") audioContext.resume().catch(() => {});
    if (enabled) loadSong();
  }

  function createOutputs() {
    const compressor = audioContext.createDynamicsCompressor();
    compressor.connect(audioContext.destination);
    masterGain = audioContext.createGain();
    masterGain.gain.value = enabled ? MASTER_VOLUME : 0;
    masterGain.connect(compressor);
    musicGain = audioContext.createGain();
    musicGain.gain.value = MUSIC_VOLUME;
    musicGain.connect(masterGain);
  }

  function createNoiseBuffer() {
    noiseBuffer = audioContext.createBuffer(1, audioContext.sampleRate, audioContext.sampleRate);
    const samples = noiseBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }

  const canPlay = () => audioContext && audioContext.state === "running" && enabled;

  /* An oscillator gliding between two frequencies while it fades out. */
  function playTone(time, { from, to, duration, volume, type = "sine", output = masterGain }) {
    const oscillator = output.context.createOscillator();
    const envelope = output.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, time);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), time + duration);
    envelope.gain.setValueAtTime(volume, time);
    envelope.gain.exponentialRampToValueAtTime(0.001, time + duration);
    oscillator.connect(envelope);
    envelope.connect(output);
    oscillator.start(time);
    oscillator.stop(time + duration + 0.02);
  }

  /* A burst of band-passed noise that fades out, optionally sweeping to another frequency. */
  function playNoise(time, { frequency, sweepTo, q, duration, volume, output = masterGain }) {
    const source = output.context.createBufferSource();
    const filter = output.context.createBiquadFilter();
    const envelope = output.context.createGain();
    source.buffer = noiseBuffer;
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(frequency, time);
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, time + duration);
    filter.Q.value = q;
    envelope.gain.setValueAtTime(volume, time);
    envelope.gain.exponentialRampToValueAtTime(0.001, time + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(output);
    source.start(time, Math.random() * 0.4);
    source.stop(time + duration + 0.02);
  }

  /* Sawtooth waves whose bright start is quickly filtered away, like a plucked string. */
  function playPluck(time, { notes, cutoff, duration, volume, output }) {
    const filter = output.context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoff, time);
    filter.frequency.exponentialRampToValueAtTime(cutoff / 5, time + duration);
    filter.connect(output);
    notes.forEach((note) => {
      playTone(time, { from: note, to: note, duration, volume, type: "sawtooth", output: filter });
    });
  }

  function playGong(time, volume, output) {
    playTone(time, { from: 98, to: 92, duration: 2.4, volume, output });
    playTone(time, { from: 147, to: 140, duration: 1.8, volume: volume * 0.4, output });
    playTone(time, {
      from: 233,
      to: 228,
      duration: 1.1,
      volume: volume * 0.2,
      type: "triangle",
      output,
    });
  }

  function playDrum(symbol, time, output) {
    switch (symbol) {
      case "D":
        playTone(time, { from: 150, to: 62, duration: 0.34, volume: 0.85, output });
        playNoise(time, { frequency: 300, q: 1, duration: 0.03, volume: 0.3, output });
        break;
      case "d":
        playTone(time, { from: 260, to: 150, duration: 0.2, volume: 0.55, output });
        break;
      case "t":
        playNoise(time, { frequency: 1900, q: 1.4, duration: 0.06, volume: 0.55, output });
        playTone(time, {
          from: 520,
          to: 380,
          duration: 0.06,
          volume: 0.25,
          type: "triangle",
          output,
        });
        break;
      case "p":
        playNoise(time, { frequency: 1100, q: 1, duration: 0.04, volume: 0.22, output });
        break;
    }
  }

  /* Each kick is a knock that small phone speakers can play, a fast drop in pitch for the punch,
     and a long low note for the body. */
  function playKick(symbol, time, root, output) {
    if (symbol === "k") {
      playTone(time, { from: 220, to: 80, duration: 0.1, volume: 0.35, output });
      return;
    }
    if (symbol === "K") {
      playTone(time, { from: 420, to: 52, duration: 0.09, volume: 0.6, output });
      playTone(time, { from: 58, to: 44, duration: 0.6, volume: 0.9, output });
    } else {
      playTone(time, { from: root * 9, to: root * 2, duration: 0.12, volume: 0.6, output });
      playTone(time, { from: root * 2, to: root * 1.8, duration: 0.8, volume: 0.9, output });
    }
    playTone(time, { from: 900, to: 260, duration: 0.16, volume: 0.7, type: "triangle", output });
    playNoise(time, { frequency: 3200, q: 0.8, duration: 0.03, volume: 0.6, output });
  }

  function playClap(time, volume, output) {
    [0, 0.012, 0.026].forEach((delay) => {
      playNoise(time + delay, { frequency: 1700, q: 0.9, duration: 0.2, volume, output });
    });
  }

  /* Soft clipping rounds off loud peaks. That sounds louder, and adds overtones to low notes. */
  const softClip = (sample, drive) => Math.tanh(sample * drive);

  function createKickDistortion(context) {
    const distortion = context.createWaveShaper();
    distortion.curve = Float32Array.from({ length: 1025 }, (_, i) =>
      softClip(i / 512 - 1, KICK_DRIVE),
    );
    return distortion;
  }

  /* Outputs for the beat: "kicks" is distorted, and "mix" is everything together. "ducked" gets
     quieter on every kick, which gives the pumping sound, and "echoed" adds an echo to that. */
  function createBeatOutputs(context, stepSeconds, kickVolume) {
    const mix = context.createGain();
    const kicks = createKickDistortion(context);
    const kickGain = context.createGain();
    const ducked = context.createGain();
    const echoed = context.createGain();
    const echo = context.createDelay();
    const echoVolume = context.createGain();
    mix.gain.value = 0.6;
    mix.connect(context.destination);
    kickGain.gain.value = kickVolume;
    kicks.connect(kickGain);
    kickGain.connect(mix);
    ducked.connect(mix);
    echoed.connect(ducked);
    echo.delayTime.value = stepSeconds * 3;
    echoVolume.gain.value = 0.3;
    echoed.connect(echo);
    echo.connect(echoVolume);
    echoVolume.connect(echo);
    echoVolume.connect(ducked);
    return { mix, kicks, ducked, echoed };
  }

  function playBeatStep(section, bar, step, time, { mix, kicks, ducked, echoed }) {
    const { root, notes } = BEAT_CHORDS[bar];
    const symbolOf = (part) => (section[part] ? section[part][bar][step] : ".");
    const isBuildUp = section === BEAT_SECTIONS[0];
    const melodyVolume = isBuildUp ? 0.7 : 1;
    const kick = symbolOf("kicks");
    const lead = symbolOf("lead");

    if (kick !== ".") playKick(kick, time, root, kicks);
    if (kick === "K" || kick === "B") {
      ducked.gain.setValueAtTime(0.15, time);
      ducked.gain.linearRampToValueAtTime(1, time + 0.2);
    }
    if (symbolOf("claps") === "s") {
      const isRoll = isBuildUp && bar === 3; // gets louder towards the drop
      playClap(time, isRoll ? 0.15 + step * 0.025 : 0.4, mix);
    }
    if (symbolOf("hats") === "h") {
      playNoise(time, { frequency: 9000, q: 0.6, duration: 0.09, volume: 0.5, output: mix });
    }
    playDrum(symbolOf("drums"), time, ducked);
    if (symbolOf("bass") === "r") {
      playPluck(time, {
        notes: [root * 2, root * 4], // the upper octave stays audible over the kicks
        cutoff: 2200,
        duration: 0.35,
        volume: 0.45,
        output: ducked,
      });
    }
    if (symbolOf("chords") === "c") {
      const duration = isBuildUp ? 1.2 : 0.35;
      const volume = 0.15 * melodyVolume;
      playPluck(time, { notes, cutoff: 3000, duration, volume, output: ducked });
    }
    if (lead !== ".") {
      const note = LEAD_NOTES[lead];
      playPluck(time, {
        notes: [note, note * 1.006],
        cutoff: 6000,
        duration: 0.5,
        volume: 0.22 * melodyVolume,
        output: echoed,
      });
    }
    if (symbolOf("bleats") === "m") {
      const isInSilence = bar === 3; // one long bleat instead of chops
      const duration = isInSilence ? 0.42 : 0.15;
      playBleat(time, { pitch: 440, duration, volume: 0.55, output: mix });
    }
  }

  function renderBeatBar(section, bar, sampleCount) {
    const stepSeconds = 60 / BEAT_TEMPO / 4;
    const context = new OfflineAudioContext(1, sampleCount, audioContext.sampleRate);
    const isBuildUp = section === BEAT_SECTIONS[0];
    // The build-up holds back, or the drop after its kick roll is no louder on a phone speaker.
    const outputs = createBeatOutputs(context, stepSeconds, isBuildUp ? 0.5 : 1);
    if (bar === 0 && !isBuildUp) {
      const crash = { frequency: 5000, q: 0.4, duration: 2, volume: 0.35, output: outputs.mix };
      playGong(0, 0.3, outputs.mix);
      playNoise(0, crash);
    }
    for (let step = 0; step < 16; step++) {
      playBeatStep(section, bar, step, step * stepSeconds, outputs);
    }
    return context.startRendering();
  }

  /* Renders the beat once, so that it can loop and fade exactly like a song from a file. Bar by
     bar is much faster than all at once. What still sounds after the end of a bar is added to the
     next one, and from the last bar to the first, so the loop has no audible seam. */
  async function renderBeat() {
    const { sampleRate } = audioContext;
    const barLength = Math.round((240 / BEAT_TEMPO) * sampleRate);
    const beat = audioContext.createBuffer(1, BEAT_SECTIONS.length * 4 * barLength, sampleRate);
    const samples = beat.getChannelData(0);
    let barStart = 0;
    for (const section of BEAT_SECTIONS) {
      for (let bar = 0; bar < 4; bar++) {
        const rendered = await renderBeatBar(section, bar, barLength + sampleRate);
        rendered.getChannelData(0).forEach((sample, i) => {
          samples[(barStart + i) % samples.length] += sample;
        });
        barStart += barLength;
      }
    }
    samples.forEach((sample, i) => {
      samples[i] = BEAT_VOLUME * softClip(sample, BEAT_DRIVE);
    });
    return beat;
  }

  async function fetchSong() {
    try {
      const response = await fetch(MATCH_SONG_URL);
      return response.ok ? await audioContext.decodeAudioData(await response.arrayBuffer()) : null;
    } catch (e) {
      return null; // missing or unreadable
    }
  }

  async function loadSong() {
    if (isSongRequested) return;
    isSongRequested = true;
    try {
      songBuffer = (await fetchSong()) || (await renderBeat());
      updateSong();
    } catch (e) {
      // This browser cannot render the beat: the drums keep playing.
    }
  }

  /* A hidden tab freezes the match, so the song stops there too. It stops almost at once, or the
     rest of a long fade-out would play over the restarted song when the player comes back. */
  function updateSong() {
    const shouldPlay = songBuffer && track === "match" && !isSongEnded && !document.hidden;
    if (shouldPlay && !playingSong) startSong();
    else if (!shouldPlay && playingSong) {
      fadeOutSong(document.hidden ? SONG_HIDE_SECONDS : SONG_FADE_OUT_SECONDS);
    }
  }

  function startSong() {
    const source = audioContext.createBufferSource();
    const fade = audioContext.createGain();
    const startTime = audioContext.currentTime;
    source.buffer = songBuffer;
    source.loop = true;
    fade.gain.setValueAtTime(0, startTime);
    fade.gain.linearRampToValueAtTime(1, startTime + SONG_FADE_IN_SECONDS);
    source.connect(fade);
    fade.connect(musicGain);
    source.start(startTime);
    playingSong = { source, fade, startTime };
  }

  function fadeOutSong(duration) {
    const { source, fade, startTime } = playingSong;
    const time = audioContext.currentTime;
    // The fade-in may still be running. Not every browser reports gain.value during a ramp.
    const level = Math.min(1, (time - startTime) / SONG_FADE_IN_SECONDS);
    fade.gain.cancelScheduledValues(time);
    fade.gain.setValueAtTime(level, time);
    fade.gain.linearRampToValueAtTime(0, time + duration);
    source.stop(time + duration);
    playingSong = null;
  }

  /* Queues steps slightly ahead, because interval timers are too jittery to play them directly. */
  function scheduleMusic() {
    const isSongTurn = track === "match" && songBuffer;
    if (!track || isSongTurn || !canPlay()) {
      nextStepTime = 0;
      return;
    }
    if (!nextStepTime || nextStepTime < audioContext.currentTime - 0.3) {
      nextStepTime = audioContext.currentTime + 0.06;
    }
    while (nextStepTime < audioContext.currentTime + 0.16) {
      const isLastBarOfFour = (stepIndex >> 4) % 4 === 3;
      const pattern = DRUM_PATTERNS[isLastBarOfFour ? 1 : 0];
      playDrum(pattern[stepIndex % 16], nextStepTime, musicGain);
      if (stepIndex % 64 === 0) playGong(nextStepTime, 0.3, musicGain);
      stepIndex++;
      nextStepTime += 60 / TEMPOS[track] / 4;
    }
  }

  /* A sawtooth with fast tremolo, shaped by two formant filters to sound like a sheep. */
  function playBleat(time, { pitch, duration, volume, output = masterGain }) {
    const { context } = output;
    const voice = context.createOscillator();
    const tremoloGain = context.createGain();
    const tremolo = context.createOscillator();
    const tremoloDepth = context.createGain();
    const envelope = context.createGain();
    const lowFormant = context.createBiquadFilter();
    const highFormant = context.createBiquadFilter();

    voice.type = "sawtooth";
    voice.frequency.setValueAtTime(pitch * 0.85, time);
    voice.frequency.linearRampToValueAtTime(pitch * 1.1, time + duration * 0.2);
    voice.frequency.linearRampToValueAtTime(pitch * 0.88, time + duration);

    tremolo.type = "sine";
    tremolo.frequency.value = 11;
    tremoloDepth.gain.value = 0.45;
    tremoloGain.gain.value = 0.55;
    tremolo.connect(tremoloDepth);
    tremoloDepth.connect(tremoloGain.gain);

    lowFormant.type = "bandpass";
    lowFormant.frequency.value = 850;
    lowFormant.Q.value = 2.2;
    highFormant.type = "bandpass";
    highFormant.frequency.value = 2100;
    highFormant.Q.value = 3;

    envelope.gain.setValueAtTime(0.001, time);
    envelope.gain.linearRampToValueAtTime(volume, time + 0.05);
    envelope.gain.setValueAtTime(volume, time + duration * 0.7);
    envelope.gain.exponentialRampToValueAtTime(0.001, time + duration);

    voice.connect(tremoloGain);
    tremoloGain.connect(lowFormant);
    tremoloGain.connect(highFormant);
    lowFormant.connect(envelope);
    highFormant.connect(envelope);
    envelope.connect(output);

    voice.start(time);
    tremolo.start(time);
    voice.stop(time + duration + 0.05);
    tremolo.stop(time + duration + 0.05);
  }

  /* Each sound gets the start time; strength (0..1) only matters for impact. */
  const sounds = {
    run(time) {
      playNoise(time, { frequency: 400, sweepTo: 1500, q: 1.2, duration: 0.35, volume: 0.22 });
      for (let i = 0; i < 5; i++) {
        playTone(time + i * 0.075, { from: 120, to: 70, duration: 0.05, volume: 0.25 });
      }
    },
    impact(time, strength) {
      const volume = 0.45 + 0.55 * strength;
      playTone(time, { from: 190, to: 42, duration: 0.3 + 0.15 * strength, volume });
      playNoise(time, { frequency: 900, q: 0.7, duration: 0.12, volume: volume * 0.8 });
      playNoise(time, { frequency: 2600, q: 2, duration: 0.05, volume: volume * 0.6 });
      if (strength > 0.88) {
        playTone(time, { from: 75, to: 30, duration: 0.6, volume: 0.8 });
        playNoise(time + 0.02, { frequency: 500, q: 0.6, duration: 0.35, volume: 0.3 });
      }
    },
    block(time) {
      playTone(time, { from: 640, to: 480, duration: 0.1, volume: 0.4, type: "square" });
      playNoise(time, { frequency: 1500, q: 2, duration: 0.08, volume: 0.5 });
      playTone(time, { from: 140, to: 80, duration: 0.14, volume: 0.5 });
    },
    perfectBlock(time) {
      [880, 1320, 1760].forEach((note, i) => {
        playTone(time + i * 0.05, {
          from: note,
          to: note,
          duration: 0.35,
          volume: 0.22,
          type: "triangle",
        });
      });
      playTone(time, { from: 160, to: 60, duration: 0.2, volume: 0.6 });
    },
    wall(time) {
      playTone(time, { from: 320, to: 180, duration: 0.12, volume: 0.5, type: "triangle" });
      playNoise(time, { frequency: 700, q: 1.5, duration: 0.15, volume: 0.5 });
    },
    quake(time) {
      for (let i = 0; i < 4; i++) {
        playTone(time + i * 0.09, {
          from: 90 - i * 10,
          to: 28,
          duration: 0.35,
          volume: 0.8 - i * 0.12,
        });
      }
      playNoise(time, { frequency: 180, q: 0.6, duration: 0.7, volume: 0.7 });
    },
    heal(time) {
      [392, 494, 587, 784].forEach((note, i) => {
        playTone(time + i * 0.09, { from: note, to: note, duration: 0.3, volume: 0.2 });
      });
    },
    armor(time) {
      [1180, 1770, 2490].forEach((note) => {
        playTone(time, {
          from: note,
          to: note * 0.99,
          duration: 0.8,
          volume: 0.14,
          type: "triangle",
        });
      });
    },
    skill(time) {
      playTone(time, { from: 220, to: 880, duration: 0.4, volume: 0.3, type: "sawtooth" });
    },
    gong(time) {
      playGong(time, 0.7);
    },
    click(time) {
      playTone(time, { from: 500, to: 700, duration: 0.06, volume: 0.18, type: "triangle" });
    },
    cheer(time) {
      playNoise(time, { frequency: 900, sweepTo: 1400, q: 0.8, duration: 1.4, volume: 0.28 });
      playNoise(time + 0.1, { frequency: 1500, q: 1, duration: 1.1, volume: 0.14 });
    },
  };

  root.GameAudio = {
    unlock,
    bleat(pitch, duration, volume) {
      if (canPlay()) playBleat(audioContext.currentTime, { pitch, duration, volume });
    },
    play(name, strength) {
      if (canPlay() && sounds[name]) sounds[name](audioContext.currentTime, strength);
    },
    /* name: "menu", "match", or null for silence. */
    setMusic(name) {
      track = name;
      isSongEnded = false;
      updateSong();
    },
    endMatchSong() {
      isSongEnded = true;
      updateSong();
    },
    get enabled() {
      return enabled;
    },
    toggle() {
      enabled = !enabled;
      if (masterGain) masterGain.gain.value = enabled ? MASTER_VOLUME : 0;
      saveEnabled();
      return enabled;
    },
  };
})(self);
