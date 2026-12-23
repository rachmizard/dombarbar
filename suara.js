/* Dombarbar: semua suara dibuat langsung dengan Web Audio, tanpa berkas. */
(function (root) {
  "use strict";
  let ac = null, out = null, musik = null, nyala = true, bising = null, jadwal = 0, langkah = 0, tempo = 104, main = false;
  try { nyala = localStorage.getItem("ad-suara") !== "0"; } catch (e) { }

  function bangun() {
    if (!ac) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return;
      try { ac = new A(); } catch (e) { return; }
      const k = ac.createDynamicsCompressor(); k.connect(ac.destination);
      out = ac.createGain(); out.gain.value = nyala ? 0.9 : 0; out.connect(k);
      musik = ac.createGain(); musik.gain.value = 0.34; musik.connect(out);
      bising = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = bising.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      setInterval(kendang, 50);
    }
    if (ac.state !== "running") ac.resume().catch(() => { });
  }
  const siap = () => ac && ac.state === "running" && nyala;

  function nada(t, f0, f1, dur, vol, tipe, ke) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = tipe || "sine"; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(ke || out); o.start(t); o.stop(t + dur + 0.02);
  }
  function desis(t, f, q, dur, vol, ke, f1) {
    const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = bising; b.type = "bandpass"; b.frequency.setValueAtTime(f, t); if (f1) b.frequency.exponentialRampToValueAtTime(f1, t + dur); b.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(b); b.connect(g); g.connect(ke || out); s.start(t, Math.random() * 0.4); s.stop(t + dur + 0.02);
  }

  // pola kendang 16 ketuk: D = dung, d = dung tinggi, t = tak, p = pak pelan
  const POLA = ["D.tpd.t.D.dDt.tp", "D.tpd.t.DDd.tttp"];
  function kendang() {
    if (!main || !siap()) { jadwal = 0; return; }
    if (!jadwal || jadwal < ac.currentTime - 0.3) jadwal = ac.currentTime + 0.06;
    while (jadwal < ac.currentTime + 0.16) {
      const p = POLA[(langkah >> 4) % 4 === 3 ? 1 : 0][langkah % 16], t = jadwal;
      if (p === "D") { nada(t, 150, 62, 0.34, 0.85, "sine", musik); desis(t, 300, 1, 0.03, 0.3, musik); }
      if (p === "d") nada(t, 260, 150, 0.2, 0.55, "sine", musik);
      if (p === "t") { desis(t, 1900, 1.4, 0.06, 0.55, musik); nada(t, 520, 380, 0.06, 0.25, "triangle", musik); }
      if (p === "p") desis(t, 1100, 1, 0.04, 0.22, musik);
      if (langkah % 64 === 0) gong(t, 0.3, musik);
      langkah++; jadwal += 60 / tempo / 4;
    }
  }
  function gong(t, v, ke) { nada(t, 98, 92, 2.4, v, "sine", ke); nada(t, 147, 140, 1.8, v * 0.4, "sine", ke); nada(t, 233, 228, 1.1, v * 0.2, "triangle", ke); }

  function embe(nadaDasar, dur, vol) {
    if (!siap()) return;
    const t = ac.currentTime, o = ac.createOscillator(), am = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(), e = ac.createGain();
    const b1 = ac.createBiquadFilter(), b2 = ac.createBiquadFilter();
    o.type = "sawtooth"; o.frequency.setValueAtTime(nadaDasar * 0.85, t); o.frequency.linearRampToValueAtTime(nadaDasar * 1.1, t + dur * 0.2); o.frequency.linearRampToValueAtTime(nadaDasar * 0.88, t + dur);
    l.type = "sine"; l.frequency.value = 11; lg.gain.value = 0.45; am.gain.value = 0.55; l.connect(lg); lg.connect(am.gain);
    b1.type = "bandpass"; b1.frequency.value = 850; b1.Q.value = 2.2; b2.type = "bandpass"; b2.frequency.value = 2100; b2.Q.value = 3;
    e.gain.setValueAtTime(0.001, t); e.gain.linearRampToValueAtTime(vol, t + 0.05); e.gain.setValueAtTime(vol, t + dur * 0.7); e.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(am); am.connect(b1); am.connect(b2); b1.connect(e); b2.connect(e); e.connect(out);
    o.start(t); l.start(t); o.stop(t + dur + 0.05); l.stop(t + dur + 0.05);
  }

  const bunyi = {
    lari() { desis(ac.currentTime, 400, 1.2, 0.35, 0.22, out, 1500); for (let i = 0; i < 5; i++) nada(ac.currentTime + i * 0.075, 120, 70, 0.05, 0.25); },
    bentur(p) { const t = ac.currentTime, v = 0.45 + 0.55 * p; nada(t, 190, 42, 0.3 + 0.15 * p, v); desis(t, 900, 0.7, 0.12, v * 0.8); desis(t, 2600, 2, 0.05, v * 0.6); if (p > 0.88) { nada(t, 75, 30, 0.6, 0.8); desis(t + 0.02, 500, 0.6, 0.35, 0.3); } },
    blok() { const t = ac.currentTime; nada(t, 640, 480, 0.1, 0.4, "square"); desis(t, 1500, 2, 0.08, 0.5); nada(t, 140, 80, 0.14, 0.5); },
    pas() { const t = ac.currentTime;[880, 1320, 1760].forEach((f, i) => nada(t + i * 0.05, f, f, 0.35, 0.22, "triangle")); nada(t, 160, 60, 0.2, 0.6); },
    pagar() { const t = ac.currentTime; nada(t, 320, 180, 0.12, 0.5, "triangle"); desis(t, 700, 1.5, 0.15, 0.5); },
    gempa() { const t = ac.currentTime; for (let i = 0; i < 4; i++) nada(t + i * 0.09, 90 - i * 10, 28, 0.35, 0.8 - i * 0.12); desis(t, 180, 0.6, 0.7, 0.7); },
    jamu() { const t = ac.currentTime;[392, 494, 587, 784].forEach((f, i) => nada(t + i * 0.09, f, f, 0.3, 0.2, "sine")); },
    baja() { const t = ac.currentTime;[1180, 1770, 2490].forEach(f => nada(t, f, f * 0.99, 0.8, 0.14, "triangle")); },
    skill() { const t = ac.currentTime; nada(t, 220, 880, 0.4, 0.3, "sawtooth"); },
    gong() { gong(ac.currentTime, 0.7); },
    klik() { nada(ac.currentTime, 500, 700, 0.06, 0.18, "triangle"); },
    sorak() { const t = ac.currentTime; desis(t, 900, 0.8, 1.4, 0.28, out, 1400); desis(t + 0.1, 1500, 1, 1.1, 0.14); }
  };

  root.Suara = {
    bangun, embe,
    putar(n, p) { if (siap() && bunyi[n]) bunyi[n](p); },
    musik(on, bpm) { main = on; if (bpm) tempo = bpm; },
    get nyala() { return nyala; },
    ganti() { nyala = !nyala; if (out) out.gain.value = nyala ? 0.9 : 0; try { localStorage.setItem("ad-suara", nyala ? "1" : "0"); } catch (e) { } return nyala; }
  };
})(self);
