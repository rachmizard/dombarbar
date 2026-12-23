/* Dombarbar: gambar domba dan arena (canvas 2D).
   Domba digambar menghadap kanan, titik nol di tanah, 100 satuan = 1 satuan arena. */
(function (root) {
  "use strict";
  const INK = "#2b1420", T = Math.PI * 2;
  const BULU = [
    { n: "Putih gading", c: "#fff1d6" }, { n: "Cokelat", c: "#9a5a34" }, { n: "Arang", c: "#5a5363" }, { n: "Abu", c: "#c3cad6" },
    { n: "Karamel", c: "#e8a850" }, { n: "Merah muda", c: "#ffa3bb" }, { n: "Biru langit", c: "#82cdf0" }, { n: "Pandan", c: "#9ad66e" }
  ];
  const HIAS = ["Polos", "Lonceng", "Iket batik", "Kacamata", "Kembang", "Sarung", "Caping"];
  const TIM = ["#e3263a", "#1b62c4"];

  // rx, ry: ukuran badan; by: tinggi pusat badan; wr: besar gumpalan bulu
  const BADAN = [
    { s: 1, rx: 74, ry: 48, by: -98, wr: 25, n: 13, muka: "#6b3a2a", kaki: "#6b3a2a", tanduk: "#d9a45b", tua: "#a86f33", w: 0, hr: 29, hw: 21, putar: 7.2 },
    { s: 1.05, rx: 88, ry: 58, by: -98, wr: 27, n: 14, muka: "#3f2a2a", kaki: "#3f2a2a", tanduk: "#c9b79c", tua: "#8f7c63", w: 1, hr: 23, hw: 21, putar: 5.4 },
    { s: 1, rx: 66, ry: 37, by: -108, wr: 18, n: 15, muka: "#4b4a5c", kaki: "#4b4a5c", tanduk: "#f0c85a", tua: "#b98a26", w: 3, hr: 24, hw: 15, putar: 6.4 },
    { s: 1, rx: 74, ry: 56, by: -98, wr: 33, n: 11, muka: "#f2b9a0", kaki: "#d9977c", tanduk: "#cfa777", tua: "#94703f", w: 7, hr: 20, hw: 15, putar: 5.6 },
    { s: 1.02, rx: 78, ry: 49, by: -98, wr: 22, n: 15, muka: "#8d8f9c", kaki: "#5f6170", tanduk: "#b9c6d8", tua: "#6d7c92", w: 2, hr: 36, hw: 25, putar: 8.0 },
    { s: 1, rx: 78, ry: 42, by: -106, wr: 0, n: 0, muka: "#8a4a26", kaki: "#e9d3b4", tanduk: "#7b6650", tua: "#4d3d2e", w: 0, kambing: true }
  ];
  BADAN.forEach((B, k) => {
    B.c = [];
    for (let i = 0; i < B.n; i++) {
      const a = i / B.n * T, j = ((i * 37 + k * 11) % 10) / 10;
      B.c.push([-10 + Math.cos(a) * B.rx * 0.86, B.by + Math.sin(a) * B.ry * 0.8, B.wr * (0.9 + j * 0.22)]);
    }
  });

  const cache = {};
  function mix(a, b, t) {
    const k = a + b + t;
    if (cache[k]) return cache[k];
    const h = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), x = h(a), y = h(b);
    return cache[k] = "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
  }
  const lerp = (a, b, t) => a + (b - a) * t;
  const garis = (g, w, c) => { g.lineWidth = w; g.strokeStyle = c || INK; g.stroke(); };

  function kaki(g, B, x, y, ph, amp, jauh) {
    const sw = Math.sin(ph) * amp, naik = Math.max(0, Math.cos(ph)) * amp * 26, L = -y;
    const kx = x + Math.sin(sw * 0.7) * L * 0.5 + (amp ? 3 : 0), ky = y + L * 0.5 - naik * 0.4;
    const hx = x + Math.sin(sw) * L * 0.95, hy = -8 - naik;
    const c = jauh ? mix(B.kaki, "#2b1420", 0.4) : B.kaki;
    g.lineCap = g.lineJoin = "round";
    g.beginPath(); g.moveTo(x, y); g.lineTo(kx, ky); g.lineTo(hx, hy); garis(g, 25);
    garis(g, 16, c);
    g.beginPath(); g.moveTo(hx - 9, hy - 2); g.lineTo(hx + 9, hy - 2); g.lineTo(hx + 12, hy + 8); g.lineTo(hx - 10, hy + 8); g.closePath();
    g.fillStyle = INK; g.fill(); garis(g, 4);
  }

  function spiral(g, B, gelap) {
    // tanduk melingkar: mulai di dahi, ke belakang, turun, lalu maju
    const N = 34, luar = [], dalam = [], cx = -13, cy = -1;
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = -0.95 - t * B.putar, r = B.hr * (1 - 0.68 * t), w = B.hw * (1 - 0.8 * t) / 2 + 1;
      const e = t > 0.85 ? (t - 0.85) * 40 : 0;
      luar.push([cx + Math.cos(a) * (r + w + e), cy + Math.sin(a) * (r + w + e) * 1.04]);
      dalam.push([cx + Math.cos(a) * Math.max(1, r - w + e), cy + Math.sin(a) * Math.max(1, r - w + e) * 1.04]);
    }
    const c1 = gelap ? mix(B.tua, "#2b1420", 0.3) : B.tanduk, c2 = gelap ? "#2b1420" : B.tua;
    g.lineJoin = g.lineCap = "round";
    for (let i = N; i > 0; i--) {     // dari ujung ke pangkal, supaya lilitan luar menutup lilitan dalam
      g.beginPath(); g.moveTo(...luar[i]); g.lineTo(...luar[i - 1]); g.lineTo(...dalam[i - 1]); g.lineTo(...dalam[i]); g.closePath();
      g.fillStyle = c1; g.fill(); garis(g, 1.5, c1);
      g.beginPath(); g.moveTo(...luar[i]); g.lineTo(...luar[i - 1]); garis(g, 4.5);
      g.beginPath(); g.moveTo(...dalam[i]); g.lineTo(...dalam[i - 1]); garis(g, 3);
      if (i % 2 === 0) { g.beginPath(); g.moveTo(lerp(luar[i][0], dalam[i][0], 0.1), lerp(luar[i][1], dalam[i][1], 0.1)); g.lineTo(lerp(luar[i][0], dalam[i][0], 0.75), lerp(luar[i][1], dalam[i][1], 0.75)); garis(g, 3, c2); }
    }
    g.beginPath(); g.moveTo(...luar[0]); g.lineTo(...dalam[0]); garis(g, 4);
  }

  function pedang(g, B, gelap) {
    // tanduk kambing: melengkung ke belakang
    g.lineJoin = "round";
    g.beginPath(); g.moveTo(8, -20); g.bezierCurveTo(2, -58, -26, -84, -62, -82); g.bezierCurveTo(-38, -68, -22, -48, -16, -18); g.closePath();
    g.fillStyle = gelap ? B.tua : B.tanduk; g.fill(); garis(g, 5);
    if (!gelap) for (let i = 0; i < 5; i++) { const t = i / 5; g.beginPath(); g.moveTo(lerp(6, -28, t * t + t * 0.2), lerp(-28, -76, t)); g.lineTo(lerp(-14, -32, t), lerp(-26, -66, t)); garis(g, 3, B.tua); }
  }

  function kepala(g, B, look, p) {
    const goat = B.kambing, m = B.muka;
    g.save(); g.translate(9, -5); g.scale(0.94, 0.94); goat ? pedang(g, B, true) : spiral(g, B, true); g.restore();
    // muka
    g.beginPath(); g.moveTo(-24, -20); g.bezierCurveTo(-8, -34, 14, -30, 26, -18);
    g.bezierCurveTo(38, -8, 54, -6, 57, 6); g.bezierCurveTo(59, 20, 48, 27, 34, 25);
    g.bezierCurveTo(18, 30, -6, 34, -24, 22); g.closePath();
    g.fillStyle = m; g.fill(); garis(g, 5);
    g.save(); g.clip();
    g.beginPath(); g.ellipse(52, 12, 20, 17, 0.2, 0, T); g.fillStyle = mix(m, "#ffffff", 0.32); g.fill();
    g.beginPath(); g.ellipse(4, 32, 40, 12, 0, 0, T); g.fillStyle = mix(m, "#2b1420", 0.3); g.fill();
    if (goat) { g.beginPath(); g.moveTo(-6, -34); g.lineTo(10, -34); g.lineTo(48, -2); g.lineTo(40, 6); g.closePath(); g.fillStyle = "#fbeedb"; g.fill(); }
    g.restore();
    if (goat) { g.beginPath(); g.moveTo(24, 26); g.quadraticCurveTo(30, 56, 16, 66); g.quadraticCurveTo(12, 44, 8, 29); g.closePath(); g.fillStyle = "#fbeedb"; g.fill(); garis(g, 4); }
    g.beginPath(); g.ellipse(50, 3, 3.4, 2.4, 0.5, 0, T); g.fillStyle = INK; g.fill();
    if (p.buka) { g.beginPath(); g.ellipse(44, 19, 11, 3 + p.buka * 9, 0.1, 0, T); g.fillStyle = "#7a1024"; g.fill(); garis(g, 3.5); g.beginPath(); g.ellipse(45, 21 + p.buka * 5, 6, 2 + p.buka * 2.5, 0.1, 0, T); g.fillStyle = "#ff7d8f"; g.fill(); }
    else { g.beginPath(); g.moveTo(54, 15); g.quadraticCurveTo(44, 21, 33, 15); garis(g, 3.2); }
    // mata
    const mt = p.mata;
    if (mt === "ko") { g.beginPath(); g.moveTo(6, -12); g.lineTo(20, 2); g.moveTo(20, -12); g.lineTo(6, 2); garis(g, 5, "#fff"); }
    else if (mt === "senang") { g.beginPath(); g.arc(13, -3, 8, Math.PI * 1.1, Math.PI * 1.95); garis(g, 5, "#fff"); }
    else {
      g.beginPath(); g.ellipse(13, -5, 9.5, mt === "sakit" ? 4 : 10, 0, 0, T); g.fillStyle = "#fff"; g.fill(); garis(g, 3.4);
      if (mt === "pusing") { g.beginPath(); for (let i = 0; i < 14; i++) { const a = i * 0.8 + p.t * 9, r = i * 0.55; g.lineTo(13 + Math.cos(a) * r, -5 + Math.sin(a) * r); } garis(g, 2.2); }
      else { g.beginPath(); g.ellipse(16, -4, 4.6, mt === "sakit" ? 2.6 : 5.4, 0, 0, T); g.fillStyle = INK; g.fill(); g.beginPath(); g.arc(17.5, -6, 1.7, 0, T); g.fillStyle = "#fff"; g.fill(); }
      if (mt === "marah") { g.beginPath(); g.moveTo(0, -19); g.lineTo(24, -10); garis(g, 6); }
    }
    // jambul
    if (!goat) {
      const w = BULU[look.w].c, J = [[-14, -26, 13], [-1, -30, 13], [11, -24, 10]];
      J.forEach(j => { g.beginPath(); g.arc(j[0], j[1], j[2] + 4, 0, T); g.fillStyle = INK; g.fill(); });
      J.forEach(j => { g.beginPath(); g.arc(j[0], j[1], j[2], 0, T); g.fillStyle = w; g.fill(); });
    }
    if (look.h === 2) {               // iket batik
      g.beginPath(); g.moveTo(-26, -20); g.quadraticCurveTo(4, -46, 28, -17); g.lineTo(24, -5 - 5); g.quadraticCurveTo(2, -28, -24, -6); g.closePath();
      g.fillStyle = "#6a2a17"; g.fill(); garis(g, 4);
      g.beginPath(); g.moveTo(-4, -34); g.lineTo(6, -56); g.lineTo(16, -30); g.closePath(); g.fillStyle = "#6a2a17"; g.fill(); garis(g, 4);
      [[-14, -20], [-2, -28], [11, -25], [6, -40]].forEach(q => { g.beginPath(); g.arc(q[0], q[1], 3, 0, T); g.fillStyle = "#ffd25a"; g.fill(); });
    }
    goat ? pedang(g, B) : spiral(g, B);
    // telinga
    const go = Math.sin(p.t * 3) * 0.08 + (p.amp || 0) * 0.5;
    g.save(); g.translate(goat ? -16 : -14, goat ? -6 : 0); g.rotate(goat ? 1.45 + go : 2.6 + go);
    g.beginPath(); g.ellipse(goat ? 26 : 9, 0, goat ? 30 : 12, goat ? 11 : 6, 0, 0, T); g.fillStyle = goat ? mix(m, "#fff1d6", 0.18) : mix(m, "#ffffff", 0.15); g.fill(); garis(g, 4);
    g.restore();
    if (look.r === 3) { g.beginPath(); g.moveTo(40, 21); g.quadraticCurveTo(62, 40, 74, 22); g.quadraticCurveTo(60, 14, 40, 21); g.fillStyle = "#2ba84a"; g.fill(); garis(g, 3.5); }
    if (look.h === 3) {               // kacamata hitam
      g.beginPath(); g.moveTo(-6, -14); g.lineTo(32, -11); g.lineTo(29, 5); g.quadraticCurveTo(16, 10, 3, 4); g.closePath(); g.fillStyle = "#17131c"; g.fill(); garis(g, 4);
      g.beginPath(); g.moveTo(6, -9); g.lineTo(14, -8); g.lineTo(9, 1); garis(g, 3, "#86d6f5");
    }
    if (look.h === 4) {               // kembang
      g.save(); g.translate(-2, -42); g.rotate(Math.sin(p.t * 2) * 0.1);
      for (let i = 0; i < 6; i++) { const a = i / 6 * T; g.beginPath(); g.arc(Math.cos(a) * 11, Math.sin(a) * 11, 8, 0, T); g.fillStyle = "#ff4f7b"; g.fill(); garis(g, 3.4); }
      g.beginPath(); g.arc(0, 0, 8, 0, T); g.fillStyle = "#ffd21f"; g.fill(); garis(g, 3.4); g.restore();
    }
    if (look.h === 6) {               // caping
      g.save(); g.translate(-4, -36); g.rotate(-0.12);
      g.beginPath(); g.moveTo(-56, 10); g.quadraticCurveTo(-20, -8, 0, -40); g.quadraticCurveTo(20, -8, 56, 10); g.quadraticCurveTo(0, 26, -56, 10); g.closePath(); g.fillStyle = "#f0cf7d"; g.fill(); garis(g, 5);
      [[-36, 9], [-14, 15], [12, 15], [35, 10]].forEach(q => { g.beginPath(); g.moveTo(0, -32); g.lineTo(q[0], q[1]); garis(g, 2.4, "#b98a3a"); });
      g.restore();
    }
  }

  /* p: {t, ph, amp, kep 0..1 (1 = kepala menunduk), lean, sx, sy, mata, buka, ko 0..1, baja} */
  function domba(g, look, p) {
    const B = BADAN[look.r], w = BULU[look.w].c, tua = mix(w, "#4a1f45", 0.3), muda = mix(w, "#ffffff", 0.55);
    const ko = p.ko || 0, amp = p.amp || 0, ph = p.ph || 0;
    g.save();
    g.scale(B.s * (p.sx || 1), B.s * (p.sy || 1));
    if (ko > 0) { g.translate(-10, lerp(B.by, -(B.ry + 14), ko)); g.rotate(-ko * Math.PI * 0.94); g.translate(10, -B.by); }
    else if (p.lean) { const kx = p.lean > 0 ? -52 : 40; g.translate(kx, 0); g.rotate(-p.lean); g.translate(-kx, 0); }
    g.translate(0, -Math.abs(Math.sin(ph)) * amp * 9);
    const hy0 = B.by + B.ry * 0.5, kk = ko > 0.5 ? 0.35 : amp, kp = ko > 0.5 ? p.t * 7 : ph;
    kaki(g, B, -46, hy0, kp + 2.4, kk, 1); kaki(g, B, 40, hy0, kp + 5.2, kk, 1);
    kaki(g, B, -62, hy0, kp, kk); kaki(g, B, 26, hy0, kp + 3.2, kk);

    const h = p.kep || 0, tinggi = B.by - (B.kambing ? 46 : 38);
    const hx = lerp(78, 88, h), hy = lerp(tinggi, B.by + 8, h) + Math.sin(p.t * 2.2) * 1.5, ha = lerp(0.12, 0.92, h) - (p.angkat || 0);
    const bx = -10, by = B.by;
    const path = e => {
      g.beginPath();
      if (B.kambing) {
        g.moveTo(-86 - e, by - 16); g.bezierCurveTo(-80, by - 46 - e, 10, by - 42 - e, 40, by - 44 - e);
        g.lineTo(hx - 24, hy - 22 - e); g.lineTo(hx + 4 + e, hy + 22); g.bezierCurveTo(66 + e, by + 8, 62 + e, by + 34, 34, by + 38 + e);
        g.bezierCurveTo(0, by + 48 + e, -50, by + 44 + e, -76, by + 34 + e); g.bezierCurveTo(-94 - e, by + 20, -94 - e, by, -86 - e, by - 16); g.closePath();
        return;
      }
      B.c.forEach(c => { g.moveTo(c[0] + c[2] + e, c[1]); g.arc(c[0], c[1], c[2] + e, 0, T); });
      g.moveTo(bx + B.rx + e, by); g.ellipse(bx, by, B.rx * 0.95 + e, B.ry * 0.9 + e, 0, 0, T);
      const r = B.wr * 0.95 + 6;
      [[lerp(50, hx - 16, 0.35), lerp(by - 20, hy + 6, 0.35), r + 4], [lerp(50, hx - 16, 0.85), lerp(by - 20, hy + 6, 0.85), r]].forEach(c => { g.moveTo(c[0] + c[2] + e, c[1]); g.arc(c[0], c[1], c[2] + e, 0, T); });
      g.moveTo(-92 + 15 + e, by - 12); g.arc(-92, by - 12, 15 + e, 0, T);
    };
    if (B.kambing) { // ekor kambing tegak
      g.beginPath(); g.moveTo(-78, by - 24); g.quadraticCurveTo(-100, by - 40, -92, by - 62); g.quadraticCurveTo(-78, by - 50, -66, by - 34); g.closePath(); g.fillStyle = w; g.fill(); garis(g, 5);
    }
    path(5); g.fillStyle = INK; g.fill();
    path(0); g.fillStyle = w; g.fill();
    g.save(); path(0); g.clip();
    g.beginPath(); g.ellipse(bx + 10, by + B.ry * 1.12, B.rx * 1.35, B.ry * 0.72, 0.03, 0, T); g.fillStyle = tua; g.fill();
    if (B.kambing) {
      g.beginPath(); g.ellipse(-52, by - 22, 34, 30, 0.3, 0, T); g.fillStyle = B.muka; g.fill();
      g.beginPath(); g.ellipse(62, by - 34, 34, 46, 0.5, 0, T); g.fillStyle = B.muka; g.fill();
    } else {
      g.lineCap = "round";
      [[-58, -14], [-30, -30], [0, -12], [28, -26], [-18, 6], [-46, 14], [34, 4]].forEach((q, i) => { g.beginPath(); g.arc(q[0], by + q[1] * B.ry / 50, B.wr * 0.42, 2.7 + i * 0.3, 5.9 + i * 0.3); garis(g, 5, i < 4 ? muda : mix(w, tua, 0.6)); });
    }
    if (look.h === 5) {               // sarung kotak-kotak
      g.fillStyle = "#17804a"; g.fillRect(-52, by - 120, 66, 240);
      g.fillStyle = "rgba(255,255,255,.55)"; [-44, -22, 0].forEach(x => g.fillRect(x, by - 120, 6, 240)); for (let y = by - 90; y < by + 90; y += 24) g.fillRect(-52, y, 66, 6);
      g.fillStyle = "#ffd21f"; g.fillRect(-52, by - 120, 5, 240); g.fillRect(9, by - 120, 5, 240);
    }
    g.restore();
    if (p.baja) { g.save(); path(2); g.globalAlpha = 0.35 + Math.sin(p.t * 14) * 0.12; g.fillStyle = "#dff3ff"; g.fill(); g.restore(); }

    if (look.h === 1) {               // lonceng
      const cx = lerp(50, hx - 16, 0.7), cy = lerp(by - 20, hy + 6, 0.7) + 26;
      g.save(); g.translate(cx, cy);
      g.beginPath(); g.moveTo(-34, -22); g.quadraticCurveTo(0, 14, 30, -14); garis(g, 15); garis(g, 8, "#e3263a");
      g.translate(4, 4); g.rotate(Math.sin(p.t * 6) * (0.08 + amp * 0.4));
      g.beginPath(); g.moveTo(-13, 24); g.quadraticCurveTo(-13, 0, 0, -1); g.quadraticCurveTo(13, 0, 13, 24); g.closePath(); g.fillStyle = "#ffc928"; g.fill(); garis(g, 4);
      g.beginPath(); g.arc(0, 27, 5, 0, T); g.fillStyle = INK; g.fill(); g.restore();
    }
    g.save(); g.translate(hx, hy); g.rotate(ha); kepala(g, B, look, p); g.restore();
    g.restore();
  }

  /* ---------- arena ---------- */
  const PAL = [
    { langit: ["#27a9cf", "#a8e4e2", "#fff3bd"], surya: ["#fff6c9", 0.74, 0.2, 34], jauh: "#7cc0cb", salju: "#a9dbdc", tengah: "#4c9fa0", bukit: ["#52b25f", "#3b9450"], tanah: ["#e8ab6d", "#cf8748"], garis: "#f6cd97", malam: 0 },
    { langit: ["#d6416a", "#ff8b5c", "#ffdf9c"], surya: ["#fff1c2", 0.3, 0.42, 46], jauh: "#b8587c", salju: "#d9789a", tengah: "#8b4168", bukit: ["#6f7a3e", "#55602f"], tanah: ["#e39a60", "#bf6f42"], garis: "#f7bd88", malam: 0.12 },
    { langit: ["#0b2038", "#175070", "#4d9a97"], surya: ["#f4f7df", 0.76, 0.17, 26], jauh: "#1f5872", salju: "#3a7a92", tengah: "#16425a", bukit: ["#1f5a4a", "#174639"], tanah: ["#b57a4f", "#8a5238"], garis: "#d9a273", malam: 0.34 }
  ];
  let latar = null, kunci = "";

  function buatLatar(w, h, gy, pal, dpr) {
    const c = latar || (latar = document.createElement("canvas"));
    c.width = Math.max(1, w * dpr); c.height = Math.max(1, h * dpr);
    const g = c.getContext("2d"), P = PAL[pal]; g.scale(dpr, dpr);
    const s = g.createLinearGradient(0, 0, 0, gy); P.langit.forEach((x, i) => s.addColorStop(i / 2, x)); g.fillStyle = s; g.fillRect(0, 0, w, h);
    const [sc, sx, sy, sr] = P.surya;
    [2.1, 1.5].forEach(k => { g.globalAlpha = 0.16; g.beginPath(); g.arc(w * sx, gy * sy, sr * k, 0, T); g.fillStyle = sc; g.fill(); }); g.globalAlpha = 1;
    g.beginPath(); g.arc(w * sx, gy * sy, sr, 0, T); g.fillStyle = sc; g.fill();
    if (pal === 2) { g.fillStyle = "#fff"; for (let i = 0; i < 46; i++) { g.globalAlpha = 0.3 + (i % 5) / 8; g.fillRect((i * 97.3) % w, (i * 53.7) % (gy * 0.5), 2, 2); } g.globalAlpha = 1; }
    else { // awan
      g.fillStyle = pal ? "#ffd3b0" : "#ffffff"; g.globalAlpha = 0.75;
      [[0.16, 0.3, 1], [0.92, 0.44, 0.8], [0.55, 0.12, 0.6]].forEach(a => { const x = w * a[0], y = gy * a[1], k = a[2] * 24; g.beginPath(); g.arc(x, y, k, 0, T); g.arc(x + k, y - k * 0.5, k * 1.1, 0, T); g.arc(x + k * 2.1, y, k * 0.9, 0, T); g.rect(x, y, k * 2.1, k * 0.9); g.fill(); });
      g.globalAlpha = 1;
    }
    // gunung berapi dengan kawah
    const H = Math.min(gy * 0.62, 330), b = gy - 40, m = w * 0.5, L = Math.max(w * 0.62, 300);
    g.beginPath(); g.moveTo(m - L, b); g.bezierCurveTo(m - L * 0.45, b - H * 0.3, m - L * 0.24, b - H * 0.8, m - L * 0.13, b - H);
    g.lineTo(m - L * 0.05, b - H * 0.93); g.lineTo(m + L * 0.03, b - H * 0.96); g.lineTo(m + L * 0.1, b - H * 1.02);
    g.bezierCurveTo(m + L * 0.24, b - H * 0.72, m + L * 0.5, b - H * 0.28, m + L, b); g.closePath(); g.fillStyle = P.jauh; g.fill();
    g.save(); g.clip(); g.beginPath(); g.moveTo(m - L * 0.13, b - H * 1.1); g.lineTo(m - L * 0.02, b - H * 0.62); g.lineTo(m - L * 0.14, b - H * 0.3); g.lineTo(m - L, b); g.lineTo(m - L, b - H * 1.1); g.closePath(); g.fillStyle = P.salju; g.fill(); g.restore();
    g.fillStyle = P.tengah; g.beginPath(); g.moveTo(0, gy); g.lineTo(0, b - H * 0.3);
    g.bezierCurveTo(w * 0.14, b - H * 0.52, w * 0.24, b - H * 0.4, w * 0.4, b - H * 0.16); g.bezierCurveTo(w * 0.6, b - H * 0.1, w * 0.76, b - H * 0.5, w, b - H * 0.36); g.lineTo(w, gy); g.closePath(); g.fill();
    // kebun teh
    [[0.24, 0.3, 0], [0.12, 0.12, 1]].forEach((q, k) => {
      g.save(); g.beginPath(); g.moveTo(0, gy + 40); g.lineTo(0, b - H * q[k ? 0 : 1] + (k ? 14 : 24)); g.quadraticCurveTo(w * (k ? 0.7 : 0.3), b - H * (k ? 0.02 : 0.34), w, b - H * (k ? 0.2 : 0.06)); g.lineTo(w, gy + 40); g.closePath();
      g.fillStyle = P.bukit[k]; g.fill(); g.clip(); g.lineWidth = 3; g.strokeStyle = mix(P.bukit[k], "#0f3a24", 0.22);
      for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(-10, b - H * 0.3 + i * 15 + k * 30); g.quadraticCurveTo(w * 0.45, b - H * 0.38 + i * 15 + k * 30, w + 10, b - H * 0.02 + i * 15 + k * 20); g.stroke(); }
      g.restore();
    });
    const t = g.createLinearGradient(0, gy - 30, 0, h); t.addColorStop(0, P.tanah[0]); t.addColorStop(1, P.tanah[1]); g.fillStyle = t; g.fillRect(0, gy - 34, w, h - gy + 34);
  }

  const BAJU = ["#e3263a", "#1b62c4", "#ffcf1f", "#1f9e55", "#ff7aa8", "#ffffff", "#7a3fb0", "#ff8a2b"], KULIT = ["#c98a5a", "#a86a40", "#dca273", "#8d5735"];
  function penonton(g, i, x, y, u, t, ramai, baris) {
    const lompat = Math.abs(Math.sin(t * (5 + i % 3) + i * 1.7)) * ramai * 0.2 * u, s = u * (baris ? 0.95 : 0.84);
    const k = KULIT[(i * 7) % 4], b = BAJU[(i * 5 + baris * 3) % 8]; y -= lompat;
    const tangan = ramai > 0.35 && i % 2;
    g.lineCap = "round";
    if (tangan) { g.lineWidth = s * 0.13; g.strokeStyle = k; g.beginPath(); g.moveTo(x - s * 0.26, y - s * 0.1); g.lineTo(x - s * 0.42, y - s * 0.75); g.moveTo(x + s * 0.26, y - s * 0.1); g.lineTo(x + s * 0.42, y - s * 0.75); g.stroke(); }
    g.fillStyle = b; g.beginPath(); g.ellipse(x, y + s * 0.42, s * 0.36, s * 0.62, 0, 0, T); g.fill();
    const hy = y - s * 0.36;
    if (i % 5 === 1) { g.fillStyle = BAJU[(i * 3 + 2) % 8]; g.beginPath(); g.ellipse(x, hy + s * 0.06, s * 0.31, s * 0.38, 0, 0, T); g.fill(); }   // kerudung
    g.fillStyle = k; g.beginPath(); g.arc(x, hy, s * 0.225, 0, T); g.fill();
    if (i % 5 === 0) { g.fillStyle = "#1d1822"; g.fillRect(x - s * 0.22, hy - s * 0.3, s * 0.44, s * 0.2); }                                      // peci
    else if (i % 5 === 3) { g.fillStyle = "#efd08a"; g.beginPath(); g.moveTo(x - s * 0.42, hy - s * 0.08); g.lineTo(x, hy - s * 0.44); g.lineTo(x + s * 0.42, hy - s * 0.08); g.closePath(); g.fill(); } // caping
    else if (i % 5 !== 1) { g.fillStyle = "#2a1c1c"; g.beginPath(); g.arc(x, hy - s * 0.03, s * 0.235, Math.PI * 1.02, Math.PI * 1.98); g.fill(); }
    g.fillStyle = INK; g.fillRect(x - s * 0.1, hy, s * 0.045, s * 0.06); g.fillRect(x + s * 0.06, hy, s * 0.045, s * 0.06);
    if (ramai > 0.35) { g.beginPath(); g.arc(x, hy + s * 0.11, s * 0.06, 0, T); g.fill(); }
  }

  /* cam: {x, u (px per satuan), cx (titik tengah layar), gy (tanah)} */
  function arena(g, w, h, pal, cam, t, ramai, dpr, pagar) {
    const k = [w, h, Math.round(cam.gy / 6), pal, dpr].join();
    if (k !== kunci) { kunci = k; buatLatar(w, h, Math.round(cam.gy / 6) * 6, pal, dpr); }
    g.drawImage(latar, 0, 0, w, h);
    const P = PAL[pal], u = cam.u, X = x => cam.cx + (x - cam.x) * u, X2 = x => cam.cx + (x - cam.x * 0.8) * u * 0.9, gy = cam.gy;

    // umbul-umbul
    const ya = gy - 4.15 * u;
    g.lineCap = "round";
    [-6.2, 6.2].forEach(p => { g.lineWidth = u * 0.13; g.strokeStyle = "#8a6a2c"; g.beginPath(); g.moveTo(X2(p), gy - u); g.lineTo(X2(p), ya - u * 0.2); g.stroke(); });
    for (let r = 0; r < 2; r++) {
      const y0 = ya + r * u * 0.62, dl = u * (0.75 + r * 0.2);
      g.lineWidth = 2; g.strokeStyle = INK; g.beginPath(); g.moveTo(X2(-6.2), y0); g.quadraticCurveTo(X2(0), y0 + dl * 2, X2(6.2), y0); g.stroke();
      for (let i = 0; i < 21; i++) {
        const q = (i + 0.5) / 21, x = lerp(-6.2, 6.2, q), y = y0 + dl * 4 * q * (1 - q), ay = Math.sin(t * 2.4 + i) * u * 0.05;
        g.beginPath(); g.moveTo(X2(x - 0.24), y); g.lineTo(X2(x + 0.24), y); g.lineTo(X2(x) + ay, y + u * 0.46); g.closePath(); g.fillStyle = (i + r) % 2 ? "#ffffff" : "#e3263a"; g.fill();
        if (P.malam > 0.3 && r && i % 2) { g.beginPath(); g.arc(X2(x), y + u * 0.02, u * 0.36, 0, T); g.fillStyle = "rgba(255,224,130,.22)"; g.fill(); g.beginPath(); g.arc(X2(x), y, u * 0.1, 0, T); g.fillStyle = "#fff2b8"; g.fill(); }
      }
    }
    // penonton dan pagar bambu
    const i0 = Math.floor((-cam.cx / u / 0.9 + cam.x * 0.8) / 0.75) - 1, i1 = Math.ceil(((w - cam.cx) / u / 0.9 + cam.x * 0.8) / 0.75) + 1;
    for (let b = 0; b < 2; b++) for (let i = i0; i <= i1; i++) penonton(g, i + 120 + b * 3, X2(i * 0.75 + b * 0.38), gy - (b ? 1.32 : 1.75) * u, u * (b ? 0.98 : 0.95), t, ramai, b);
    const bambu = "#e2be55", ruas = "#a9822c";
    for (let i = Math.floor(i0 / 1.87); i <= i1 / 1.87 + 1; i++) { const x = X2(i * 1.4); g.lineWidth = u * 0.15; g.strokeStyle = ruas; g.beginPath(); g.moveTo(x, gy - 1.28 * u); g.lineTo(x, gy - 0.36 * u); g.stroke(); }
    [1.06, 0.68].forEach(q => { g.lineWidth = u * 0.17; g.strokeStyle = bambu; g.beginPath(); g.moveTo(-9, gy - q * u); g.lineTo(w + 9, gy - q * u); g.stroke(); g.lineWidth = u * 0.05; g.strokeStyle = "#f7e09a"; g.beginPath(); g.moveTo(-9, gy - (q + 0.04) * u); g.lineTo(w + 9, gy - (q + 0.04) * u); g.stroke(); });
    // gelanggang
    g.fillStyle = P.tanah[0]; g.fillRect(0, gy - 0.42 * u, w, u * 0.6);
    g.beginPath(); g.ellipse(X(0), gy + 0.18 * u, (pagar + 1.3) * u, 0.62 * u, 0, 0, T); g.fillStyle = P.garis; g.fill();
    g.beginPath(); g.ellipse(X(0), gy + 0.2 * u, (pagar + 1.12) * u, 0.5 * u, 0, 0, T); g.fillStyle = mix(P.tanah[0], P.garis, 0.35); g.fill();
    // pagar samping
    [-1, 1].forEach(d => {
      const x = X(d * (pagar + 1.42));
      [0, 1].forEach(j => { g.lineWidth = u * 0.24; g.strokeStyle = j ? bambu : ruas; g.beginPath(); g.moveTo(x + d * j * u * 0.22, gy + 0.42 * u * (j ? 1 : 0.2)); g.lineTo(x + d * j * u * 0.22, gy - 1.5 * u); g.stroke(); });
      [0.4, 0.95].forEach(q => { g.lineWidth = u * 0.13; g.strokeStyle = "#e3263a"; g.beginPath(); g.moveTo(x - d * u * 0.1, gy - q * u); g.lineTo(x + d * u * 0.34, gy - (q - 0.1) * u); g.stroke(); });
    });
  }

  const api = { domba, arena, BULU, HIAS, BADAN, PAL, TIM, INK, mix, lerp };
  if (typeof module !== "undefined") module.exports = api; else root.Gambar = api;
})(typeof self !== "undefined" ? self : this);
