/* Dombarbar: every sound is synthesised live with Web Audio, no audio files. */
(function (root) {
  "use strict";

  const STORAGE_KEY = "dombarbar-sound";
  const LEGACY_STORAGE_KEY = "ad-suara";
  const MASTER_VOLUME = 0.9;
  const MUSIC_VOLUME = 0.34;
  const SCHEDULER_INTERVAL_MS = 50;

  // Drum patterns of 16 steps: D = low drum, d = high drum, t = slap, p = soft tap
  const DRUM_PATTERNS = ["D.tpd.t.D.dDt.tp", "D.tpd.t.DDd.tttp"];

  let audioContext = null;
  let masterGain = null;
  let musicGain = null;
  let noiseBuffer = null;
  let enabled = readEnabled();
  let musicOn = false;
  let tempo = 104;
  let nextStepTime = 0;
  let stepIndex = 0;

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
    }
    if (audioContext.state !== "running") audioContext.resume().catch(() => {});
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
    const oscillator = audioContext.createOscillator();
    const envelope = audioContext.createGain();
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
    const source = audioContext.createBufferSource();
    const filter = audioContext.createBiquadFilter();
    const envelope = audioContext.createGain();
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

  function playDrum(symbol, time) {
    const output = musicGain;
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

  /* Queues steps slightly ahead, because interval timers are too jittery to play them directly. */
  function scheduleMusic() {
    if (!musicOn || !canPlay()) {
      nextStepTime = 0;
      return;
    }
    if (!nextStepTime || nextStepTime < audioContext.currentTime - 0.3) {
      nextStepTime = audioContext.currentTime + 0.06;
    }
    while (nextStepTime < audioContext.currentTime + 0.16) {
      const isLastBarOfFour = (stepIndex >> 4) % 4 === 3;
      const pattern = DRUM_PATTERNS[isLastBarOfFour ? 1 : 0];
      playDrum(pattern[stepIndex % 16], nextStepTime);
      if (stepIndex % 64 === 0) playGong(nextStepTime, 0.3, musicGain);
      stepIndex++;
      nextStepTime += 60 / tempo / 4;
    }
  }

  /* A sawtooth with fast tremolo, shaped by two formant filters to sound like a sheep. */
  function bleat(pitch, duration, volume) {
    if (!canPlay()) return;
    const time = audioContext.currentTime;
    const voice = audioContext.createOscillator();
    const tremoloGain = audioContext.createGain();
    const tremolo = audioContext.createOscillator();
    const tremoloDepth = audioContext.createGain();
    const envelope = audioContext.createGain();
    const lowFormant = audioContext.createBiquadFilter();
    const highFormant = audioContext.createBiquadFilter();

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
    envelope.connect(masterGain);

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
    bleat,
    play(name, strength) {
      if (canPlay() && sounds[name]) sounds[name](audioContext.currentTime, strength);
    },
    setMusic(on, bpm) {
      musicOn = on;
      if (bpm) tempo = bpm;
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
