/* Dombarbar: layar, kontrol, tampilan laga, dan main online. */
{
  "use strict";
  const $ = id => document.getElementById(id), M = Sim, D = Gambar, { RAMS, clamp } = Sim, lerp = D.lerp;
  const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  const acak = n => Math.floor(Math.random() * n);
  const kurang = matchMedia("(prefers-reduced-motion:reduce)");
  const kanvas = $("layar"), g = kanvas.getContext("2d");

  /* ---------- pilihan pemain ---------- */
  const bawaan = r => ({ r, w: D.BADAN[r].w, h: 0 });
  const Aku = { nama: "", look: bawaan(0), lv: 1 }, Dua = { nama: "Pemain 2", look: bawaan(5) };
  const angka = (v, n) => (Number.isInteger(v) && v >= 0 && v < n) ? v : 0;
  const rapiLook = l => ({ r: angka(l && l.r, 6), w: angka(l && l.w, 8), h: angka(l && l.h, 7) });
  const rapiNama = s => typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, "").trim().slice(0, 12) : "";
  try {
    const s = JSON.parse(localStorage.getItem("ad-aku") || "null");
    if (s) { Aku.nama = rapiNama(s.nama); Aku.look = rapiLook(s.look); Aku.lv = angka(s.lv, 3); }
  } catch (e) { }
  const simpan = () => { try { localStorage.setItem("ad-aku", JSON.stringify(Aku)); } catch (e) { } };

  /* ---------- keadaan ---------- */
  const G = { mode: "demo", layar: "", S: null, looks: [], nama: ["", ""], tick: 0, evAkhir: 0, jeda: false, pajang: null, pal: 0, rekap: null, aiM: [{}, {}], hist: [], aku: -1, usai: 0 };
  const Ctl = [0, 1].map(() => ({ inp: M.INP(), idx: 0 }));
  const V = [0, 1].map(() => ({ x: 0, ph: 0, amp: 0, kep: 0, lean: 0, st: "", bunyi: 0, hp: 1, kilat: 0 }));
  const cam = { x: 0, u: 50, cx: 200, gy: 400, goyang: 0 };
  let W = 0, H = 0, dpr = 1, waktu = 0, ramai = 0.1, bebas = { l: 0, r: 0, b: 0 };
  const debu = [], kata = [];

  /* ---------- layar ---------- */
  const LAYAR = ["menu", "pilih", "online", "ruang", "hasil"];
  function buka(n) {
    G.layar = n;
    LAYAR.forEach(k => { $(k).hidden = k !== n; });
    $("papan").style.display = n === "menu" ? "" : "none";
    $("hud").hidden = $("pads").hidden = n !== "laga";
    $("jeda").hidden = true; G.jeda = false;
    Suara.musik(n === "laga" || n === "menu", n === "laga" ? 116 : 96);
    if (n === "menu") mulaiDemo();
    if (n === "pilih") gambarPilih();
    if (n === "online") { G.S = null; G.pajang = [Aku.look]; netLayar(); }
    ukur();
    const p = LAYAR.includes(n) && $(n); if (p) p.scrollTop = 0;
  }
  function ukur() {
    const r = $("main").getBoundingClientRect();
    W = r.width; H = r.height; dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (kanvas.width !== w || kanvas.height !== h) { kanvas.width = w; kanvas.height = h; }
    bebas = { l: 0, r: W, b: H };
    const el = G.layar === "laga" ? $("pads") : $(G.layar);
    if (el && !el.hidden) {
      const q = el.getBoundingClientRect(), samping = W > H && H <= 560;
      if (samping && G.layar !== "laga") bebas.r = q.left; else if (samping && $("pads").className !== "dua") { bebas.b = H - 24; const p = el.querySelector(".pad"); if (p) bebas.r = p.getBoundingClientRect().left; } else bebas.b = q.top;
    }
  }
  const ro = new ResizeObserver(ukur); ro.observe($("main")); LAYAR.forEach(k => ro.observe($(k))); ro.observe($("pads"));

  function teriak(s, lama) {
    const e = $("teriak"); e.textContent = s; e.classList.remove("main"); void e.offsetWidth;
    e.style.setProperty("--d", (lama || 1.1) + "s"); e.classList.add("main");
  }

  /* ---------- memilih domba ---------- */
  let P = { siapa: 0, untuk: "cpu" };
  const orangPilih = () => P.siapa ? Dua : Aku;
  function lukisKecil(c, look) {
    const w = 124, h = 106; c.width = w; c.height = h; const k = c.getContext("2d");
    k.translate(w * 0.42, h - 8); k.scale(0.43, 0.43); D.domba(k, look, { t: 0.4, kep: 0.05 });
  }
  function bukaPilih(untuk, siapa) { P = { untuk, siapa: siapa || 0 }; buka("pilih"); }
  function gambarPilih() {
    const o = orangPilih(), L = o.look, R = RAMS[L.r];
    $("jdPilih").textContent = P.untuk === "lokal" ? (P.siapa ? "Pemain 2, pilih domba" : "Pemain 1, pilih domba") : "Pilih domba";
    if (!$("rams").children.length) {
      $("rams").innerHTML = RAMS.map((r, i) => `<button data-r="${i}" aria-label="${r.nama}, ${r.jenis}"><canvas></canvas><span>${r.nama}</span></button>`).join("");
      $("rams").querySelectorAll("canvas").forEach((c, i) => lukisKecil(c, bawaan(i)));
      $("wol").innerHTML = D.BULU.map((b, i) => `<button data-w="${i}" aria-label="${b.n}"><span style="background:${b.c}"></span></button>`).join("");
      $("hias").innerHTML = D.HIAS.map((b, i) => `<button class="cip" data-h="${i}">${b}</button>`).join("");
      $("lv").innerHTML = ["Santai", "Biasa", "Jago"].map((b, i) => `<button class="cip" data-lv="${i}">${b}</button>`).join("");
    }
    const tekan = (id, k, v) => $(id).querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", +b.dataset[k] === v));
    tekan("rams", "r", L.r); tekan("wol", "w", L.w); tekan("hias", "h", L.h); tekan("lv", "lv", Aku.lv);
    $("lv").hidden = P.untuk !== "cpu";
    const bar = (n, v, a, b) => `<span>${n}</span><i><b style="width:${Math.round(30 + 70 * (v - a) / (b - a))}%"></b></i>`;
    $("info").innerHTML = `<div><h3>${R.nama}</h3><p>${R.jenis}</p></div><div class="ukur">${bar("Darah", R.hp, 95, 118)}${bar("Power", R.atk, 0.97, 1.07)}${bar("Lari", R.spd, 0.86, 1.2)}</div><p style="grid-column:1/-1"><b>${R.skill}.</b> ${R.ket}</p>`;
    if (document.activeElement !== $("nama")) $("nama").value = o.nama;
    $("nama").placeholder = P.siapa ? "Pemain 2" : "Namamu";
    $("bLanjut").textContent = { cpu: "Adu!", lokal: P.siapa ? "Adu!" : "Lanjut", online: "Lanjut", ruang: "Pakai" }[P.untuk];
    G.S = null; G.pajang = [L];
  }
  const ketuk = (id, f) => $(id).addEventListener("click", e => { const b = e.target.closest("button"); if (b) { Suara.bangun(); Suara.putar("klik"); f(b, e); } });
  let salam = 0;
  ketuk("rams", b => { const o = orangPilih(), r = +b.dataset.r; o.look = { r, w: D.BADAN[r].w, h: o.look.h }; salam = 1; Suara.embe([400, 270, 520, 440, 340, 610][r], 0.6, 0.3); gambarPilih(); });
  ketuk("wol", b => { orangPilih().look.w = +b.dataset.w; gambarPilih(); });
  ketuk("hias", b => { orangPilih().look.h = +b.dataset.h; gambarPilih(); });
  ketuk("lv", b => { Aku.lv = +b.dataset.lv; gambarPilih(); });
  $("nama").addEventListener("input", () => { orangPilih().nama = rapiNama($("nama").value); simpan(); });
  $("nama").addEventListener("keydown", e => { if (e.key === "Enter") $("nama").blur(); });
  ketuk("bLanjut", () => {
    simpan(); $("nama").blur();
    if (P.untuk === "cpu") return mulai("cpu");
    if (P.untuk === "lokal") return P.siapa ? mulai("lokal") : bukaPilih("lokal", 1);
    kirimDiri();
    if (P.untuk === "ruang") { G.kunciRuang = ""; buka("ruang"); } else buka("online");
  });
  ketuk("bBalik", () => { simpan(); if (P.untuk === "lokal" && P.siapa) bukaPilih("lokal", 0); else if (P.untuk === "ruang") { kirimDiri(); G.kunciRuang = ""; buka("ruang"); } else buka("menu"); });

  /* ---------- memulai laga ---------- */
  function mulaiDemo() {
    const a = acak(6), b = (a + 1 + acak(5)) % 6;
    G.mode = "demo"; G.looks = [{ ...bawaan(a), h: acak(7) }, { ...bawaan(b), h: acak(7) }]; G.nama = ["", ""]; G.aku = -1;
    siapkan([a, b], [M.INP(), M.INP()]); G.S.t = M.SIAP - 40;
  }
  function siapkan(ids, inp) {
    G.S = M.newMatch(ids, inp); G.pajang = null; G.evAkhir = 0; G.aiM = [{}, {}]; G.usai = 0; G.pal = 0;
    G.rekap = [0, 1].map(() => ({ mantap: 0, pas: 0, skill: 0, luka: 0 }));
    V.forEach((v, i) => { v.x = G.S.r[i].x; v.hp = 1; v.st = ""; v.amp = v.kep = v.lean = 0; });
    debu.length = kata.length = 0;
  }
  function mulai(mode) {
    G.mode = mode;
    if (mode === "cpu") {
      const r = (Aku.look.r + 1 + acak(5)) % 6;
      Dua.cpu = { r, w: D.BADAN[r].w, h: acak(7) };
      G.looks = [Aku.look, Dua.cpu]; G.nama = [Aku.nama || "Kamu", "Komputer"]; G.aku = 0;
    } else { G.looks = [Aku.look, Dua.look]; G.nama = [Aku.nama || "Pemain 1", Dua.nama || "Pemain 2"]; G.aku = -1; }
    Ctl[0].idx = 0; Ctl[1].idx = 1;
    siapkan(G.looks.map(l => l.r), Ctl.map(c => c.inp));
    pasangPad(mode === "lokal" ? 2 : 1); hudNama(); buka("laga");
    teriak("Ronde 1", 1.3);
  }

  /* ---------- kontrol ---------- */
  function pasangPad(n) {
    const p = $("pads"); p.className = n === 2 ? "dua" : "";
    p.innerHTML = n === 0 ? `<p id="nonton">Kamu menonton laga ini</p>` : Array.from({ length: n }, (_, i) => `<div class="pad ${(n === 2 ? i : Ctl[0].idx) ? "p2" : ""}" data-p="${i}"><button class="k" data-b="k">Skill<small></small></button><button class="t" data-b="t">Tangkis</button><button class="s" data-b="s">Seruduk<small>tahan, lalu lepas</small></button></div>`).join("");
    G.pad = [...p.querySelectorAll(".pad")].map(e => ({ k: e.querySelector(".k"), t: e.querySelector(".t"), s: e.querySelector(".s"), ks: e.querySelector(".k small"), a: {} }));
    Ctl.forEach(c => { c.inp.c = c.inp.g = false; });
  }
  function tombol(k, b, turun) {
    const c = Ctl[k], q = c.inp, S = G.S, pad = G.pad && G.pad[k];
    if (!S || G.layar !== "laga" || !pad || !pad.s) return;
    const r = S.r[c.idx];
    pad[b === "s" ? "s" : b === "t" ? "t" : "k"].classList.toggle("tekan", turun);
    if (b === "s") {
      if (turun) q.c = true;
      else if (q.c) {
        q.c = false;
        if (S.ph === "fight" && r.st === "charge" && r.c > 0) { q.p = Math.round(M.gauge(r.c, r.id) * 10) / 10; q.a++; }
        else if (S.ph === "fight" && r.st === "idle") { q.p = 8; q.a++; }
      }
    } else if (b === "t") q.g = turun;
    else if (turun && S.ph === "fight" && r.mp >= 100) q.s++;
    netInput(true);
  }
  const jari = new Map();
  $("pads").addEventListener("pointerdown", e => {
    const b = e.target.closest("button"); if (!b) return;
    e.preventDefault(); Suara.bangun();
    const k = +b.parentElement.dataset.p; jari.set(e.pointerId, [k, b.dataset.b]);
    try { b.setPointerCapture(e.pointerId); } catch (x) { }
    tombol(k, b.dataset.b, true);
  });
  const angkat = e => { const j = jari.get(e.pointerId); if (j) { jari.delete(e.pointerId); tombol(j[0], j[1], false); } };
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(n => $("pads").addEventListener(n, angkat));
  $("pads").addEventListener("contextmenu", e => e.preventDefault());
  $("pads").addEventListener("touchstart", e => e.preventDefault(), { passive: false });
  const KUNCI = { KeyA: [0, "t"], KeyS: [0, "s"], KeyD: [0, "k"], KeyJ: [1, "t"], KeyK: [1, "s"], KeyL: [1, "k"], Space: [0, "s"] };
  const papanKetik = (e, turun) => {
    if (e.target.tagName === "INPUT" || G.layar !== "laga" || e.repeat || e.ctrlKey || e.metaKey) return;
    if (e.code === "Escape" && turun) return jeda(true);
    const k = KUNCI[e.code]; if (!k) return;
    e.preventDefault(); Suara.bangun(); tombol(G.mode === "lokal" ? k[0] : 0, k[1], turun);
  };
  addEventListener("keydown", e => papanKetik(e, true)); addEventListener("keyup", e => papanKetik(e, false));
  addEventListener("blur", () => { jari.clear(); Ctl.forEach(c => { c.inp.c = c.inp.g = false; }); netInput(true); });

  function jeda(on) { $("jeda").hidden = !on; G.jeda = on && G.mode !== "online"; }
  ketuk("bJeda", () => jeda(true)); ketuk("bTerus", () => jeda(false));
  ketuk("bUdah", () => { if (G.mode === "online") keluarRuang(); else buka("menu"); });
  ketuk("bCpu", () => bukaPilih("cpu")); ketuk("bLokal", () => bukaPilih("lokal")); ketuk("bOnline", () => bukaPilih("online"));
  ketuk("bCara", () => { $("cara").hidden = false; }); ketuk("bPaham", () => { $("cara").hidden = true; });
  ketuk("bLagi", () => mulai(G.mode)); ketuk("bGanti2", () => bukaPilih(G.mode)); ketuk("bMenu", () => buka("menu")); ketuk("bBalik2", () => buka("menu"));
  const gbrSuara = () => { $("bSuara").innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/>${Suara.nyala ? '<path d="M17 9q2 3 0 6M20 6q4 6 0 12"/>' : '<path d="m17 9 5 6M22 9l-5 6"/>'}</svg>`; $("bSuara").setAttribute("aria-label", Suara.nyala ? "Matikan suara" : "Nyalakan suara"); };
  $("bSuara").addEventListener("click", () => { Suara.bangun(); Suara.ganti(); gbrSuara(); }); gbrSuara();
  addEventListener("pointerdown", () => Suara.bangun(), true);

  /* ---------- papan skor ---------- */
  const SISI = [...document.querySelectorAll("#hud .sisi")].map(e => ({ nm: e.querySelector("span"), pip: e.querySelectorAll(".pip i"), u: e.querySelector("u"), b: e.querySelector(".darah b"), t: e.querySelector(".tipis b"), k: e.querySelector(".sk b"), a: {} }));
  function hudNama() { SISI.forEach((s, i) => { s.nm.textContent = G.nama[i]; }); }
  const geser = (o, k, el, v) => { v = Math.round(clamp(v, 0, 1) * 500) / 500; if (o.a[k] !== v) { o.a[k] = v; el.style.transform = `scaleX(${v})`; } };
  function hud(dt) {
    const S = G.S;
    SISI.forEach((s, i) => {
      const r = S.r[i], v = V[i], h = r.hp / RAMS[r.id].hp;
      v.hp = v.hp < h ? h : v.hp - Math.max(0, v.hp - h) * Math.min(1, dt * 2.4);
      geser(s, "b", s.b, h); geser(s, "u", s.u, v.hp); geser(s, "t", s.t, r.sta / 100); geser(s, "k", s.k, r.mp / 100);
      if (s.a.w !== S.w[i]) { s.a.w = S.w[i]; s.pip.forEach((p, j) => p.classList.toggle("w", j < S.w[i])); }
    });
    const j = String(Math.ceil(S.clk / 60)); if ($("jam").textContent !== j) $("jam").textContent = j;
    (G.pad || []).forEach((p, k) => {
      const r = S.r[Ctl[k].idx], gz = r.st === "charge" ? Math.round(M.gauge(r.c, r.id)) : 0, mp = Math.floor(r.mp);
      if (p.a.p !== gz) { p.a.p = gz; p.s.style.setProperty("--p", gz); p.s.classList.toggle("mantap", gz >= M.MANTAP); }
      if (p.a.m !== mp) { p.a.m = mp; p.k.style.setProperty("--m", mp); p.k.classList.toggle("penuh", mp >= 100); p.ks.textContent = mp >= 100 ? RAMS[r.id].skill : mp + "%"; }
    });
  }

  /* ---------- kejadian menjadi efek ---------- */
  function percik(x, y, n, c, kuat, r) {
    if (kurang.matches) n = Math.min(n, 4);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = kuat * (0.3 + Math.random()); debu.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + kuat * 0.4, g: c === "debu" ? 1 : 7, l: 0, L: 0.35 + Math.random() * 0.4, r: r * (0.5 + Math.random()), c }); }
    if (debu.length > 240) debu.splice(0, debu.length - 240);
  }
  const tulis = (s, x, y, c, z) => { kata.push({ s, x, y, c, z, l: 0 }); if (kata.length > 7) kata.shift(); };
  const goyang = v => { if (!kurang.matches) cam.goyang = Math.max(cam.goyang, v); };
  const getar = ms => { if (G.mode !== "demo") try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { } };
  function kejadian(e) {
    const S = G.S, laga = G.mode !== "demo", bunyi = (n, p) => laga && Suara.putar(n, p);
    const x = e.x, w = e.w, rx = w >= 0 && S.r[w] ? S.r[w].x : 0, d = w ? 1 : -1, bulu = w >= 0 ? D.BULU[G.looks[w].w].c : "#fff", R = G.rekap;
    const catat = (i, k, n) => { if (R && R[i]) R[i][k] += n; };
    switch (e.k) {
      case "go": G.pal = Math.min(2, S.rd - 1); if (laga) teriak("Adu!", 0.8); bunyi("gong"); ramai = 1; break;
      case "hit": case "clash": case "jebol":
        percik(x, 1.15, 10 + e.p / 6, "#fff6c9", 3 + e.p / 28, 0.07); percik(rx, 1.2, 8 + e.p / 9, bulu, 3, 0.13); percik(x, 0.1, 8, "debu", 2, 0.22);
        tulis("-" + e.d, rx + d * 0.2, 2.5, "#fff", 0.5 + e.d / 60);
        if (e.k === "jebol") tulis("Jebol!", x, 3.1, "#ffcf1f", 0.55);
        else if (e.m) { tulis("Mantap!", x, 3.1, "#ffcf1f", 0.66); catat(1 - w, "mantap", 1); }
        else if (e.k === "clash") tulis("Kalah power", rx, 3.05, "#ffcf1f", 0.4);
        goyang(0.08 + e.p / 420); bunyi("bentur", e.p / 100); if (e.m) bunyi("sorak"); ramai = 1; V[w].kilat = 0.18; catat(1 - w, "luka", e.d); getar(e.m ? 60 : 25); break;
      case "seri": percik(x, 1.2, 22, "#fff6c9", 5, 0.08); percik(x, 0.1, 10, "debu", 2.4, 0.22); tulis("Seimbang!", x, 3, "#fff", 0.55); goyang(0.24); bunyi("bentur", 0.8); ramai = 1; getar(40); break;
      case "blok": percik(x, 1.2, 8, "#cfe9ff", 3, 0.07); tulis("Tangkis", rx, 2.7, "#cfe9ff", 0.42); if (e.d) tulis("-" + e.d, rx + d * 0.4, 2.2, "#fff", 0.4); bunyi("blok"); goyang(0.08); catat(1 - w, "luka", e.d); break;
      case "pas": percik(x, 1.4, 20, "#8df0ff", 5, 0.09); tulis("Tangkis pas!", x, 3.1, "#8df0ff", 0.58); bunyi("pas"); goyang(0.12); ramai = 1; catat(1 - w, "pas", 1); getar(30); break;
      case "pagar": percik(rx + d * 1.1, 1.1, 12, "#e2be55", 4, 0.1); tulis("Mentok pagar -" + e.d, rx * 0.86, 2.15, "#fff", 0.38); bunyi("pagar"); goyang(0.14); catat(1 - w, "luka", e.d); break;
      case "cast": if (laga) teriak(RAMS[S.r[w].id].skill, 1); bunyi("skill"); if (laga) Suara.embe([400, 250, 520, 440, 330, 620][S.r[w].id], 0.5, 0.4); catat(w, "skill", 1); break;
      case "gempa": for (let i = -4; i <= 4; i++) percik(i, 0.05, 5, "debu", 2.6, 0.26); tulis("-" + e.d, rx, 2.5, "#fff", 0.55); goyang(0.5); bunyi("gempa"); ramai = 1; catat(1 - w, "luka", e.d); getar(120); break;
      case "embe": if (laga) Suara.embe(560, 1, 0.75); tulis("Embeee!", -rx * 0.6, 3, "#ffcf1f", 0.8); tulis("-" + e.d, rx, 2.5, "#fff", 0.55); goyang(0.3); ramai = 1; catat(1 - w, "luka", e.d); break;
      case "jamu": percik(rx, 1.3, 22, "#7be08d", 3, 0.1); tulis("Segar!", rx, 2.8, "#9cf5ab", 0.55); bunyi("jamu"); break;
      case "baja": percik(rx, 1.3, 20, "#dff3ff", 4, 0.08); tulis("Kebal!", rx, 2.8, "#dff3ff", 0.55); bunyi("baja"); break;
      case "pantul": tulis("Pantul -" + e.d, rx, 2.9, "#dff3ff", 0.45); bunyi("baja"); V[w].kilat = 0.15; break;
      case "waktu": if (laga) teriak("Waktu habis!", 1.2); break;
      case "ko": if (laga) { if (e.w >= 0 && S.r[e.w].hp <= 0) teriak("Keok!", 1.6); Suara.embe(300, 1.1, 0.4); } bunyi("sorak"); goyang(0.35); ramai = 1.2; getar(150); break;
    }
  }
  function bacaKejadian() { for (const e of G.S.evs) if (e.i > G.evAkhir) { G.evAkhir = e.i; kejadian(e); } }

  /* ---------- langkah 60 kali per detik ---------- */
  let rdAkhir = 1;
  function tik() {
    const S = G.S; if (!S) return;
    G.tick++;
    if (G.mode === "online") { netLangkah(); }
    else {
      const I = G.mode === "demo" ? [M.ai(S, 0, 1, G.aiM[0]), M.ai(S, 1, 1, G.aiM[1])] : G.mode === "cpu" ? [Ctl[0].inp, M.ai(S, 1, Aku.lv, G.aiM[1])] : [Ctl[0].inp, Ctl[1].inp];
      M.step(S, I); bacaKejadian();
      if (S.ph === "over") {
        if (S.t === 1 && G.mode !== "demo") teriak(G.nama[S.wn] + " menang!", 1.8);
        if (S.t === 100) G.mode === "demo" ? mulaiDemo() : tampilHasil();
      }
    }
    if (G.S && G.S.rd !== rdAkhir) { rdAkhir = G.S.rd; if (rdAkhir > 1 && G.mode !== "demo") teriak(G.S.w[0] === 1 && G.S.w[1] === 1 ? "Penentuan" : "Ronde " + rdAkhir, 1.3); }
    if (G.S && G.S.ph === "ready" && G.S.t === 2) G.pal = Math.min(2, G.S.rd - 1);
  }
  function tampilHasil() {
    const S = G.S, R = G.rekap;
    $("jdHasil").textContent = G.nama[S.wn] + " menang " + S.w[S.wn] + " lawan " + S.w[1 - S.wn];
    const b = (a, n, c) => `<tr><td>${a}</td><td>${n}</td><td>${c}</td></tr>`;
    $("rekap").innerHTML = b(esc(G.nama[0]), "", esc(G.nama[1])) + b(R[0].luka, "Total kerusakan", R[1].luka) + b(R[0].mantap, "Seruduk Mantap", R[1].mantap) + b(R[0].pas, "Tangkis pas", R[1].pas) + b(R[0].skill, "Skill dipakai", R[1].skill);
    buka("hasil");
  }

  /* ---------- menggambar ---------- */
  function pose(i, dt) {
    const S = G.S, r = S.r[i], v = V[i], d = i ? -1 : 1, C = RAMS[r.id], k = q => 1 - Math.pow(1 - q, dt * 60);
    const lama = v.x; v.x += (r.x - v.x) * k(r.st === "dash" ? 0.6 : 0.4);
    const maju = (v.x - lama) * d;
    if (v.st !== r.st) {
      if (G.mode !== "demo" && r.st === "dash" && waktu - v.bunyi > 0.3) { v.bunyi = waktu; Suara.putar("lari"); }
      v.st = r.st;
    }
    let amp = Math.min(1, Math.abs(maju) / Math.max(dt, 0.004) / 5.5), kep = 0.08, lean = 0, mata = "biasa", buka = 0, sx = 1, sy = 1 + Math.sin(waktu * 3 + i) * 0.012, ko = 0, y = 0;
    const gz = r.st === "charge" ? M.gauge(r.c, r.id) : 0;
    switch (r.st) {
      case "charge": kep = 0.25 + gz / 260; lean = 0.04 + gz / 100 * 0.2; mata = "marah"; amp = Math.max(amp * 0.7, 0.12); if (gz > 88 && !kurang.matches) y = Math.random() * 3; if (Math.random() < dt * 9) percik(v.x - d * 0.6, 0.05, 1, "debu", 0.9, 0.16); break;
      case "guard": kep = 0.95; lean = -0.05; sx = 1.05; sy = 0.95; mata = "marah"; amp = 0; break;
      case "dash": { const naik = r.tm < (r.kd ? 4 : 9); kep = naik ? 0.4 : 1; lean = naik ? 0.38 : -0.05; mata = "marah"; amp = naik ? 0.2 : 1; if (!naik && Math.random() < dt * 26) percik(v.x - d * 0.7, 0.05, 1, "debu", 1.2, 0.2); if (r.kd === "guntur" && Math.random() < dt * 40) percik(v.x - d * 0.4, 1 + Math.random(), 1, "#fff27a", 1.4, 0.1); break; }
      case "hurt": mata = "sakit"; buka = 0.8; lean = 0.26 * Math.max(0, 1 - r.tm / 24); kep = 0; amp = 0.1; break;
      case "stun": mata = "pusing"; kep = 0.35 + Math.sin(waktu * 6) * 0.14; lean = Math.sin(waktu * 5) * 0.05; amp = 0; break;
      case "cast": lean = 0.5 * Math.min(1, r.tm / 8); buka = 1; mata = "marah"; amp = 0.1; sx = 1.04; if (Math.random() < dt * 40) percik(v.x + (Math.random() - 0.5) * 2, 0.2, 1, "#ffcf1f", 1.8, 0.09); break;
      case "ko": ko = Math.min(1, r.tm / 20); mata = "ko"; amp = 0; y = Math.sin(Math.min(1, r.tm / 20) * Math.PI) * 60; break;
      case "win": mata = "senang"; buka = 0.5 + Math.sin(waktu * 9) * 0.4; y = Math.abs(Math.sin(waktu * 6)) * 34; sy = 1 + Math.sin(waktu * 12) * 0.04; kep = 0; break;
    }
    if (r.fz) amp = 0;
    v.amp += (amp - v.amp) * k(0.3); v.kep += (kep - v.kep) * k(0.35); v.lean += (lean - v.lean) * k(0.35);
    v.ph += maju * 4.2 / Math.max(0.6, v.amp) + (r.st === "ko" ? 0 : 0); v.kilat = Math.max(0, v.kilat - dt);
    return { r, v, d, C, gz, p: { t: waktu + i * 1.7, ph: v.ph, amp: v.amp, kep: v.kep, lean: v.lean, sx, sy, mata, buka, ko, baja: r.bf > 0 }, y };
  }
  const X = x => cam.cx + (x - cam.x) * cam.u, Y = y => cam.gy - y * cam.u;
  function hurufBesar(s, x, y, z, c, miring) {
    g.save(); g.translate(x, y); if (miring) g.rotate(miring);
    g.font = `400 ${z}px "Rammetto One","Baloo 2",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    const w = g.measureText(s).width / 2 + 8; if (x - w < 0) g.translate(w - x, 0); else if (x + w > W) g.translate(W - w - x, 0);
    g.lineWidth = Math.max(4, z * 0.26); g.strokeStyle = D.INK; g.strokeText(s, 0, z * 0.05); g.fillStyle = c; g.fillText(s, 0, 0); g.restore();
  }
  function bayang(x, l) { g.fillStyle = "rgba(43,20,32,.24)"; g.beginPath(); g.ellipse(X(x), cam.gy + 2, cam.u * l, cam.u * 0.13, 0, 0, 7); g.fill(); }
  function satu(look, x, d, p, y, skala) {
    g.save(); g.translate(X(x), cam.gy - y * cam.u / 100); const k = cam.u / 100 * (skala || 1); g.scale(d * k, k); D.domba(g, look, p); g.restore();
  }

  function gambar(dt) {
    const S = G.S, tengah = (bebas.l + bebas.r) / 2, lebar = bebas.r - bebas.l;
    // kamera
    let tx = 0, tu, gy = bebas.b - Math.max(20, H * 0.035);
    if (S) {
      const a = S.r[0].x, b = S.r[1].x; tx = (a + b) / 2; tu = Math.min(lebar / (b - a + 2.85), gy / 4.6, 170);
      if (G.layar === "laga") gy -= Math.min(26, H * 0.02);
      if (G.layar === "menu") gy = bebas.b - 24;
    } else { const n = (G.pajang || []).length; tu = Math.min(lebar / (n > 1 ? 7 : 3.7), gy / 3.1, 190); }
    const k = 1 - Math.pow(0.0009, dt), kg = 1 - Math.pow(0.00001, dt);
    if (cam.siap) { cam.x += (tx - cam.x) * k; cam.u += (tu - cam.u) * k; cam.cx += (tengah - cam.cx) * kg; cam.gy += (gy - cam.gy) * kg; if (Math.abs(gy - cam.gy) < 0.5) cam.gy = gy; }
    else { cam.x = tx; cam.u = tu; cam.cx = tengah; cam.gy = gy; cam.siap = 1; }
    cam.goyang *= Math.pow(0.002, dt); ramai += ((S && S.ph === "ko" ? 0.8 : 0.12) - ramai) * Math.min(1, dt * 1.2);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const go = cam.goyang * cam.u * 0.5; if (go > 0.3) g.translate((Math.random() - 0.5) * go, (Math.random() - 0.5) * go);
    D.arena(g, W, H, S ? G.pal : 0, cam, waktu, clamp(ramai, 0, 1), dpr, M.PAGAR);

    if (!S) {
      const L = G.pajang || [], n = L.length; salam = Math.max(0, salam - dt * 1.6);
      L.forEach((l, i) => {
        const x = n > 1 ? (i ? 1.75 : -1.75) : -0.12, d = i ? -1 : 1, e = Math.sin(salam * Math.PI);
        bayang(x, 1); satu(l, x + (n > 1 ? 0 : e * 0.4), d, { t: waktu + i, kep: 0.06 + e * 0.9, lean: 0, amp: 0, mata: e > 0.3 ? "marah" : "biasa", buka: e > 0.3 ? 0.8 : 0, sy: 1 + Math.sin(waktu * 3 + i) * 0.012 }, 0);
      });
      return;
    }
    const Q = [pose(0, dt), pose(1, dt)];
    Q.forEach(q => bayang(q.v.x, q.y ? 0.85 : 1.02));
    const depan = Q[1].r.st === "dash" ? [0, 1] : [1, 0];
    depan.forEach(i => {
      const q = Q[i];
      if (q.r.st === "dash" && q.r.vx > 0.12 && !kurang.matches) { g.globalAlpha = 0.22; satu(G.looks[i], q.v.x - q.d * 0.55, q.d, q.p, q.y); g.globalAlpha = 1; }
      satu(G.looks[i], q.v.x, q.d, q.p, q.y);
      if (q.v.kilat > 0) { g.globalAlpha = q.v.kilat * 2.4; g.fillStyle = "#fff"; g.beginPath(); g.arc(X(q.v.x + q.d * 0.7), Y(1.2), cam.u * 0.95, 0, 7); g.fill(); g.globalAlpha = 1; }
      if (q.r.st === "guard") {
        const pas = q.r.tm <= 13; g.lineCap = "round"; g.lineWidth = cam.u * 0.12; g.strokeStyle = pas ? "#8df0ff" : "rgba(255,255,255,.85)";
        g.beginPath(); g.arc(X(q.v.x + q.d * 0.35), Y(1), cam.u * 1.25, q.d > 0 ? -0.75 : Math.PI - 0.75, q.d > 0 ? 0.75 : Math.PI + 0.75); g.stroke();
      }
      if (q.r.st === "stun") for (let s = 0; s < 4; s++) { const a = waktu * 5 + s * 1.57; hurufBesar("★", X(q.v.x + q.d * 0.7 + Math.cos(a) * 0.55), Y(2.25 + Math.sin(a) * 0.16), cam.u * 0.3, "#ffcf1f"); }
    });
    // pengukur power di atas domba yang sedang ancang-ancang
    Q.forEach(q => {
      if (q.r.st !== "charge" || q.r.c < 2) return;
      const w = cam.u * 1.9, h = cam.u * 0.26, x = clamp(X(q.v.x) - w / 2, 6, W - w - 6), y = Y(2.62), z = M.MANTAP / 100;
      g.fillStyle = D.INK; g.beginPath(); g.roundRect ? g.roundRect(x - 4, y - 4, w + 8, h + 8, h / 2 + 4) : g.rect(x - 4, y - 4, w + 8, h + 8); g.fill();
      g.fillStyle = "#6a4a52"; g.fillRect(x, y, w, h); g.fillStyle = "#fff"; g.fillRect(x + w * z, y, w * (1 - z), h);
      g.fillStyle = q.gz >= M.MANTAP ? "#1f9e55" : D.mix("#ffcf1f", "#e3263a", Math.round(q.gz / 10) / 10); g.fillRect(x, y, w * q.gz / 100, h);
    });
    // penanda domba milikmu
    if (G.aku >= 0 && G.mode !== "demo" && (S.ph === "ready" || (S.ph === "fight" && S.clk > M.RONDE - 180))) { const v = V[G.aku]; hurufBesar("Kamu", X(v.x), Y(2.75) + Math.sin(waktu * 6) * 4 - (S.r[G.aku].st === "charge" ? cam.u * 0.6 : 0), 20, "#ffcf1f"); }
    for (let i = debu.length - 1; i >= 0; i--) {
      const p = debu[i]; p.l += dt; if (p.l > p.L) { debu.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y = Math.max(0, p.y + p.vy * dt); p.vy -= p.g * dt; const q = 1 - p.l / p.L, d = p.c === "debu";
      g.globalAlpha = d ? q * 0.6 : 1; g.fillStyle = d ? "#fbe3c2" : p.c; g.beginPath(); g.arc(X(p.x), Y(p.y), Math.max(0.5, p.r * cam.u * (d ? 1.5 - q * 0.6 : q)), 0, 7); g.fill();
      if (!d && p.r > 0.09) { g.lineWidth = 2; g.strokeStyle = D.INK; g.stroke(); }
    }
    g.globalAlpha = 1;
    for (let i = kata.length - 1; i >= 0; i--) {
      const p = kata[i]; p.l += dt; if (p.l > 1) { kata.splice(i, 1); continue; }
      const b = p.l < 0.12 ? 0.6 + p.l * 5 : p.l < 0.2 ? 1.2 - (p.l - 0.12) * 2.5 : 1; g.globalAlpha = p.l > 0.75 ? (1 - p.l) * 4 : 1;
      hurufBesar(p.s, X(p.x), Y(p.y + p.l * 0.5), clamp(p.z * 46, 17, 46) * b, p.c, -0.05);
    }
    g.globalAlpha = 1;
    if (G.layar === "laga") hud(dt);
  }

  /* ---------- main online ----------
     Tiap HP hanya mengirim keadaannya sendiri (presence). Satu orang di kandang
     menjadi tuan rumah: ia menghitung laga dan membagikan hasilnya 20 kali per detik.
     HP lain menebak ke depan memakai aturan yang sama supaya tombol terasa langsung.
     Net.room berasal dari Claude, atau dari server sendiri lewat sambungan.js (Net.web). */
  const Net = { room: null, st: "cari", me: "", peers: [], ada: new Map(), rm: null, j: 0, hs: null, rd: 0, R: null, sepi: 0, st0: null, m: -1, role: -1, off: null, kirimSt: 0, kunci: "", mulai: Date.now(), kabar: "", web: false, putus: false, tuju: null, kunciSt: null, alasan: "" };
  const kirim = p => { if (Net.room) Net.room.presence(p).catch(() => { }); };
  const KANDANG = ["Mawar", "Melati", "Kenanga", "Cempaka", "Dahlia", "Anggrek", "Kamboja", "Flamboyan", "Teratai", "Bougenvil"];

  function orang(p) {
    const q = p.presence || {}, num = v => typeof v === "number" && isFinite(v) ? v : null;
    return { id: p.peer, nama: rapiNama(q.n) || "Tamu", look: rapiLook(q.l), rm: typeof q.rm === "string" && /^[A-Za-z]{3,12} \d{2}$/.test(q.rm) ? q.rm : null, j: num(q.j) || 0, hs: num(q.hs), rd: num(q.rd) || 0, in: q.in, st: q.st };
  }
  const kirimDiri = () => kirim({ n: Aku.nama || "Tamu", l: { ...Aku.look } });
  const warga = () => [...Net.ada.values()].filter(o => o.rm && o.rm === Net.rm).sort((a, b) => a.j - b.j || (a.id < b.id ? -1 : 1));
  const tuan = L => L.filter(o => o.hs != null).sort((a, b) => a.hs - b.hs || (a.id < b.id ? -1 : 1))[0];

  function netPeers(peers) {
    Net.peers = peers;
    for (const p of peers) { if (p.kind === "agent") continue; if (p.sameTab) Net.me = p.peer; const l = Net.ada.get(p.peer); if (!l || l.src !== p) Net.ada.set(p.peer, Object.assign(orang(p), { src: p, seen: Date.now() })); }
    if (G.layar === "online") netLayar();
  }
  async function netMulai() {
    const c = window.claude; let room = null;
    if (c && c.use) try { room = await c.use("room"); } catch (e) { }
    if (!c && window.Sambungan && /^https?:$/.test(location.protocol)) { Net.web = true; room = await Sambungan.buka(location.origin.replace(/^http/, "ws") + "/ws"); }
    if (!room) { Net.st = "tidak"; netLayar(); return; }
    Net.room = room;
    const putus = alasan => { Net.st = "tidak"; Net.alasan = alasan || ""; netLayar(); if (Net.rm) { Net.kabar = "Sambungan terputus."; if (G.mode === "online") keluarRuang(); } };
    room.onPeers(ch => { if (Net.st === "cari") Net.st = "ok"; netPeers(ch.peers); }, putus);
    kirimDiri();
  }

  function netLayar() {
    if (G.layar !== "online") return;
    const siap = Net.st === "ok" && !Net.putus;
    if (Net.tuju && siap) { const t = Net.tuju; Net.tuju = null; try { history.replaceState(null, "", location.pathname); } catch (e) { } return masukRuang(t, false); }
    const R = new Map(), lama = Date.now() - Net.mulai > 9000;
    if (siap) for (const o of Net.ada.values()) if (o.rm) { if (!R.has(o.rm)) R.set(o.rm, []); R.get(o.rm).push(o); }
    const luar = [...Net.ada.values()].filter(o => o.id !== Net.me && !o.rm && o.src.presence.n).length;
    const kabar = Net.kabar ? Net.kabar + " " : "";
    $("netInfo").textContent = kabar + (siap ? (R.size ? "Pilih kandang yang sudah buka, atau buka sendiri." : luar ? `${luar} teman sedang membuka halaman ini. Buka kandang, lalu minta mereka masuk.` : "Belum ada kandang yang buka. Buka kandang, lalu ajak teman masuk dari HP mereka.")
      : Net.st === "tidak" ? Net.alasan === "ganti" ? "Game ini dibuka di tab lain. Lanjutkan di tab itu, atau muat ulang halaman ini." : Net.web || !window.claude ? "Server online tidak ditemukan di alamat ini. Main berdua di satu HP tetap bisa." : "Online tidak tersambung di sini. Masuk dulu ke akun Claude. Lalu minta pemilik halaman mengundang akunmu dengan akses lebih dari sekadar melihat. Main berdua di satu HP tetap bisa."
        : Net.putus ? "Sambungan putus. Mencoba lagi…" : lama ? "Masih menyambungkan. Pastikan sinyal bagus" + (Net.web ? "." : " dan kamu sudah masuk ke akun Claude.") : "Menyambungkan…");
    $("bBuat").disabled = !siap;
    const kunci = JSON.stringify([...R].map(([n, L]) => [n, L.map(o => [o.nama, o.look])]));
    if (kunci === Net.kunci) return; Net.kunci = kunci;
    $("kandang").replaceChildren(...[...R].slice(0, 12).map(([n, L]) => {
      L.sort((a, b) => a.j - b.j);
      const b = document.createElement("button"); b.className = "kartu";
      b.innerHTML = `<canvas></canvas><div><b>${esc(L[0].nama)}</b>Kandang ${esc(n)}, ${L.length} orang</div><em class="ya">Masuk</em>`;
      lukisKecil(b.firstChild, L[0].look); b.addEventListener("click", () => { Suara.bangun(); Suara.putar("klik"); masukRuang(n, false); }); return b;
    }));
  }
  function masukRuang(n, buat) {
    Object.assign(Net, { rm: n, j: Date.now(), hs: buat ? Date.now() : null, rd: 0, R: null, sepi: 0, st0: null, m: -1, role: -1, off: null, kabar: "", info: "", kunciSt: null });
    kirimDiri(); kirim({ rm: n, j: Net.j, hs: Net.hs, rd: 0, st: null, in: null });
    G.mode = "online"; G.S = null; G.kunciRuang = ""; G.pajang = [Aku.look]; buka("ruang");
  }
  function keluarRuang() {
    kirim({ rm: null, hs: null, st: null, in: null, rd: 0 });
    Net.rm = null; Net.R = null; Net.hs = null; Net.kunci = ""; G.mode = "demo"; G.S = null; buka("online");
  }
  ketuk("bBuat", () => { const ada = new Set([...Net.ada.values()].map(o => o.rm)); let n; do n = KANDANG[acak(10)] + " " + (10 + acak(90)); while (ada.has(n)); masukRuang(n, true); });
  ketuk("bKeluarRuang", keluarRuang);
  ketuk("bGanti", () => { Net.rd = 0; kirim({ rd: 0 }); bukaPilih("ruang"); });
  ketuk("bSiap", () => { const st = Net.st0; if (!st) return; Net.rd = Net.rd === st.m + 1 ? 0 : st.m + 1; kirim({ rd: Net.rd }); G.kunciRuang = ""; });

  /* Link undangan, hanya untuk versi di luar Claude: alamat#mawar-27 langsung menuju kandang Mawar 27. */
  function bacaLink() {
    const q = /^#([a-z]{3,12})-(\d{2})$/.exec(location.hash.toLowerCase());
    if (window.claude || !q || G.layar === "laga" || Net.rm) return;
    Net.tuju = q[1][0].toUpperCase() + q[1].slice(1) + " " + q[2]; bukaPilih("online");
  }
  addEventListener("hashchange", bacaLink);
  ketuk("bUndang", async b => {
    const url = location.origin + location.pathname + "#" + Net.rm.toLowerCase().replace(" ", "-");
    if (navigator.share && matchMedia("(pointer:coarse)").matches) try { return await navigator.share({ title: "Dombarbar", text: "Ayo adu domba! Aku di kandang " + Net.rm + ".", url }); } catch (e) { if (e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(url); b.textContent = "Link disalin"; setTimeout(() => { b.textContent = "Undang teman"; }, 2000); }
    catch (e) { Net.info = "Kirim link ini ke temanmu: " + url; G.kunciRuang = ""; }
  });

  /* Tuan rumah: antrean, mulai, dan akhir laga. */
  function urusTuan(L) {
    const R = Net.R || (Net.R = { m: 0, q: [], pl: null, on: false, win: {}, last: null, ct: "", of: [null, null], k: [null, null] });
    const ada = id => L.some(o => o.id === id), cari = id => L.find(o => o.id === id);
    R.q = R.q.filter(ada).concat(L.map(o => o.id).filter(id => !R.q.includes(id)));
    if (R.on) {
      if (!R.pl.every(ada)) { R.on = false; R.last = null; R.ct = "Lawan keluar dari kandang."; }
      else if (G.S && G.S.ph === "over" && G.S.t > 110) {
        const w = G.S.wn, a = R.pl[w], b = R.pl[1 - w];
        R.on = false; R.ct = ""; R.last = [a, cari(a).nama, G.S.w[w], G.S.w[1 - w]]; R.win[a] = (R.win[a] || 0) + 1;
        if (R.q.length > 2) R.q = [a, ...R.q.filter(x => x !== a && x !== b), b];
      }
    } else if (R.q.length >= 2 && [0, 1].every(i => cari(R.q[i]).rd === R.m + 1)) {
      R.m++; R.pl = R.q.slice(0, 2); R.on = true; R.of = [null, null]; R.k = [null, null];
      R.lk = R.pl.map(id => cari(id).look); R.nm = R.pl.map(id => cari(id).nama);
      R.S = M.newMatch(R.lk.map(l => l.r)); 
    }
    const win = {}; R.q.forEach(id => { if (R.win[id]) win[id] = R.win[id]; });
    return { m: R.m, q: R.q.slice(0, 24), pl: R.pl, on: R.on, win, last: R.last, ct: R.ct, lk: R.lk, nm: R.nm, of: R.of };
  }
  function masukanDari(id, i) {
    const R = Net.R; if (id === Net.me) return Ctl[0].inp;
    const o = Net.ada.get(id), q = o && o.in; if (!q || typeof q !== "object" || q.m !== R.m) return R["i" + i] || (R["i" + i] = M.INP());
    if (typeof q.k === "number" && q.k !== R.k[i]) { R.k[i] = q.k; const b = G.S.tk - q.k; R.of[i] = R.of[i] == null || Math.abs(R.of[i] - b) > 30 ? b : R.of[i] * 0.8 + b * 0.2; }
    return R["i" + i] = { c: !!q.c, g: !!q.g, a: +q.a || 0, p: clamp(+q.p || 0, 0, 100), s: +q.s || 0 };
  }

  /* Kirim tombol hanya saat berubah. Tamu juga mengirim kabar 3 kali per detik supaya tuan rumah tahu jeda jaringannya. */
  let inTerakhir = 0, inIsi = "";
  function netInput(segera) {
    if (G.mode !== "online" || !Net.st0 || !Net.st0.on || Net.role < 0) return;
    const q = Ctl[0].inp, isi = [Net.m, q.c, q.g, q.a, q.s].join();
    if (!segera && isi === inIsi && (Net.R || G.tick - inTerakhir < 20)) return;
    inTerakhir = G.tick; inIsi = isi;
    kirim({ in: { m: Net.m, k: G.tick, c: q.c, g: q.g, a: q.a, p: q.p, s: q.s } });
  }

  /* Semua orang di kandang menampilkan laga dari data tuan rumah. */
  function mulaiOnline(st) {
    Net.m = st.m; Net.role = st.pl.indexOf(Net.me); Net.off = null;
    G.mode = "online"; G.looks = st.lk.map(rapiLook); G.nama = st.nm.map(n => rapiNama(n) || "Tamu"); G.aku = Net.role;
    Ctl[0].idx = Math.max(0, Net.role); G.hist = []; rdAkhir = 1;
    siapkan(G.looks.map(l => l.r)); if (Net.R && Net.hs != null) G.S = Net.R.S;
    pasangPad(Net.role < 0 ? 0 : 1); hudNama(); buka("laga"); teriak("Ronde 1", 1.3); netInput(true);
  }
  const lawanInp = (st, i) => {
    const id = st.pl[i], o = Net.ada.get(id), q = o && o.in, r = G.S.r[i];
    if (!q || q.m !== st.m) return { c: false, g: false, a: r.la, p: 0, s: r.ls };
    return { c: !!q.c, g: !!q.g, a: +q.a || 0, p: clamp(+q.p || 0, 0, 100), s: +q.s || 0 };
  };
  function terimaLaga(st) {
    if (!st.S || !Array.isArray(st.S.r) || st.S.r.length !== 2) return;
    const S = M.unpack(st.S);
    S.r.forEach((r, i) => { r.id = G.looks[i].r; });
    G.S = S; bacaKejadian();
    if (Net.role >= 0 && st.of && typeof st.of[Net.role] === "number") {
      const n = clamp(Math.round(G.tick - (S.tk - st.of[Net.role])), 0, 36);
      for (let k = G.tick - n + 1; k <= G.tick; k++) langkahTebak(st, k);
    }
  }
  function langkahTebak(st, k) {
    const h = G.hist[k & 127], I = [0, 1].map(i => i === Net.role ? (h && h.k === k ? h.q : Ctl[0].inp) : lawanInp(st, i));
    M.step(G.S, I, true);
  }
  function netLangkah() {
    const st = Net.st0; if (!st || !st.on) return;
    if (Net.role >= 0) { G.hist[G.tick & 127] = { k: G.tick, q: { ...Ctl[0].inp } }; netInput(false); }
    if (Net.R) {
      M.step(G.S, [masukanDari(Net.R.pl[0], 0), masukanDari(Net.R.pl[1], 1)]); bacaKejadian();
    } else if (G.tick - Net.terima < 90) langkahTebak(st, G.tick);
    else if ((G.tick - Net.terima) % 150 === 90) teriak("Menunggu sinyal…", 2.3);   // tuan rumah diam terlalu lama: berhenti menebak
    if (G.S.ph === "over" && !Net.teriakM) { Net.teriakM = 1; teriak(G.nama[G.S.wn] + " menang!", 1.8); }
    if (G.S.ph !== "over") Net.teriakM = 0;
  }

  function netTiap(dt) {
    if (!Net.room) return;
    const pt = !!Net.room.tersambung && !Net.room.tersambung();
    if (pt !== Net.putus) { Net.putus = pt; Net.kunci = G.kunciRuang = ""; netLayar(); }
    const kini = Date.now(), hidup = new Set(Net.peers.map(p => p.peer));
    for (const [id, o] of Net.ada) { if (hidup.has(id)) o.seen = kini; else if (kini - o.seen > 4000) { Net.ada.delete(id); if (G.layar === "online") netLayar(); } }
    if (!Net.rm) return;
    const L = warga(); if (!L.length) return;
    const T = tuan(L);
    let st = null;
    if (T && T.id === Net.me && Net.hs != null) {
      Net.sepi = 0; st = urusTuan(L); Net.kirimSt += dt;
      const kunci = st.on ? "" : JSON.stringify(st);
      if (st.on ? Net.kirimSt > 0.05 : kunci !== Net.kunciSt) { Net.kirimSt = 0; Net.kunciSt = kunci; kirim({ st: st.on ? { ...st, S: M.pack(Net.R.S) } : st }); }
    } else {
      if (Net.hs != null && T && T.id !== Net.me) { Net.hs = null; Net.R = null; kirim({ hs: null, st: null }); }
      if (!T) {
        Net.sepi += dt;
        if (Net.sepi > 0.5 && G.layar === "laga") { Net.st0 = null; Net.rd = 0; kirim({ rd: 0, in: null }); G.S = null; G.kunciRuang = ""; Net.info = "Tuan kandang keluar. Laga dihentikan."; buka("ruang"); }
        if (Net.sepi > 2.5 && !Net.putus && L[0].id === Net.me) { Net.hs = kini; Net.kunciSt = null; kirim({ hs: kini }); }
      } else { Net.sepi = 0; const q = T.st; if (q && typeof q === "object" && Array.isArray(q.q)) st = q; }
    }
    if (st) {
      const baru = st !== Net.st0; Net.st0 = st;
      if (st.on && Array.isArray(st.pl) && Array.isArray(st.lk) && Array.isArray(st.nm)) {
        if (st.m !== Net.m || (G.layar !== "laga")) { if (P.untuk !== "ruang" || G.layar !== "pilih" || st.pl.includes(Net.me)) mulaiOnline(st); }
        if (baru && !Net.R && G.layar === "laga") { Net.terima = G.tick; terimaLaga(st); }
        Net.info = "";
      } else if (G.layar === "laga" && G.mode === "online") { Net.rd = 0; kirim({ rd: 0, in: null }); G.S = null; G.kunciRuang = ""; buka("ruang"); }
    }
    if (G.layar === "ruang") ruangLayar(L, T);
  }
  function ruangLayar(L, T) {
    const st = Net.st0, urut = st ? st.q.map(id => L.find(o => o.id === id)).filter(Boolean) : [];
    L.forEach(o => { if (!urut.includes(o)) urut.push(o); });
    const main = urut.slice(0, 2).some(o => o.id === Net.me), siap = st && Net.rd === st.m + 1;
    const kunci = JSON.stringify([urut.map(o => [o.id, o.nama, o.look, o.rd, st && st.win && st.win[o.id]]), st && st.m, st && st.last, st && st.ct, siap, Net.info]);
    if (kunci === G.kunciRuang) return; G.kunciRuang = kunci;
    G.pajang = urut.slice(0, 2).map(o => o.look); G.S = null;
    $("jdRuang").textContent = "Kandang " + Net.rm;
    const berdua = urut.length > 1;
    $("ruangInfo").textContent = Net.putus ? "Sambungan putus. Mencoba lagi…" : [Net.info || (st && st.ct) || (st && Array.isArray(st.last) ? `${rapiNama(st.last[1]) || "Tamu"} menang ${+st.last[2] || 0} lawan ${+st.last[3] || 0}.` : ""),
    !berdua ? Net.web ? "Menunggu teman. Tekan Undang teman untuk mengirim link kandang ini." : "Menunggu teman. Minta mereka membuka halaman ini, pilih Main online, lalu masuk ke kandangmu." : main ? (siap ? "Menunggu lawan siap…" : "Tekan Siap adu. Laga mulai saat kedua pemain siap.") : "Kamu antre. Pemenang bertahan, yang kalah pindah ke belakang."].filter(Boolean).join(" ");
    $("antre").replaceChildren(...urut.slice(0, 12).map((o, i) => {
      const e = document.createElement("div"), w = st && st.win && +st.win[o.id] || 0; e.className = "kartu";
      const ok = st && o.rd === st.m + 1;
      e.innerHTML = `<canvas></canvas><div><b>${esc(o.nama)}${o.id === Net.me ? " (kamu)" : ""}</b>${RAMS[o.look.r].nama}${w ? `, menang ${w} kali` : ""}</div><em class="${ok ? "ya" : ""}">${i > 1 ? "Antre " + (i - 1) : ok ? "Siap" : "Belum siap"}</em>`;
      lukisKecil(e.firstChild, o.look); return e;
    }));
    $("bSiap").hidden = !main || !berdua; $("bSiap").textContent = siap ? "Batal siap" : "Siap adu";
    $("bUndang").hidden = !Net.web;
    $("bSiap").className = "tbl " + (siap ? "" : "merah");
    ukur();
  }

  /* ---------- putaran utama ---------- */
  let akhir = 0, sisa = 0;
  function bingkai(ts) {
    requestAnimationFrame(bingkai);
    const dt = Math.min(0.1, (ts - akhir) / 1000 || 0.016); akhir = ts;
    netTiap(dt);
    if (!G.jeda) { waktu += dt; sisa += dt; let n = 0; while (sisa >= 1 / 60 && n++ < 7) { sisa -= 1 / 60; tik(); } if (n > 7) sisa = 0; }
    gambar(G.jeda ? 0.0001 : dt);
  }
  function mulaiSemua(d) {
    if (d && d.look) { Aku.look = rapiLook(d.look); Aku.nama = rapiNama(d.nama) || Aku.nama; }
    buka("menu"); bacaLink(); requestAnimationFrame(bingkai); netMulai(); setInterval(() => { if (Net.st === "cari") netLayar(); }, 3000);
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ look: Aku.look, nama: Aku.nama }));
  hot && hot.ready ? hot.ready(mulaiSemua) : mulaiSemua(hot && hot.data);
  window.__ad = { G, Net, Ctl, V, cam };
}
