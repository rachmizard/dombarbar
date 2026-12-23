/* Dombarbar: aturan main.
   Murni tanpa DOM, supaya tuan rumah dan tamu menghitung hal yang sama.
   Satu langkah = 1/60 detik. Domba 0 di kiri (hadap kanan), domba 1 di kanan. */
(function (root) {
  "use strict";

  const PAGAR = 4.4, GAP = 2.45, RUMAH = 2.3, MUNDUR = 4.0;
  const SIAP = 130, KO = 150, RONDE = 60 * 60;
  const MANTAP = 90;            // power minimal untuk seruduk "Mantap"
  const PAS = 13;               // langkah: tangkis sesingkat ini sebelum benturan = tangkis pas

  const RAMS = [
    { nama: "Guntur", jenis: "Domba Garut", hp: 100, atk: 1.0, spd: 1.0, gs: 1.0,
      skill: "Seruduk Guntur", ket: "Seruduk kilat yang tidak bisa ditangkis." },
    { nama: "Bedug", jenis: "Domba gempal", hp: 118, atk: 1.07, spd: 0.88, gs: 0.88,
      skill: "Gempa Bumi", ket: "Entakan kaki membuat lawan pusing." },
    { nama: "Kilat", jenis: "Domba pelari", hp: 98, atk: 1.03, spd: 1.2, gs: 1.16,
      skill: "Tiga Serudukan", ket: "Tiga seruduk beruntun tanpa jeda." },
    { nama: "Jamu", jenis: "Domba gimbal", hp: 102, atk: 0.98, spd: 1.0, gs: 1.0,
      skill: "Minum Jamu", ket: "Pulihkan darah dan tenaga." },
    { nama: "Baja", jenis: "Domba bertanduk besi", hp: 108, atk: 1.04, spd: 0.94, gs: 0.94,
      skill: "Tanduk Baja", ket: "Kebal sebentar. Serangan lawan memantul." },
    { nama: "Jenggot", jenis: "Kambing Etawa", hp: 97, atk: 1.0, spd: 1.05, gs: 1.05,
      skill: "Embeee!", ket: "Teriakan mendorong lawan sampai pagar." }
  ];

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const toward = (v, to, s) => v < to ? Math.min(to, v + s) : Math.max(to, v - s);

  /* Pengukur power: naik ke 100 lalu turun lagi. Lepas di puncak = paling kuat. */
  function gauge(c, id) {
    const half = 64 / RAMS[id].gs, ph = c % (half * 2);
    return 100 * (ph < half ? ph / half : 2 - ph / half);
  }

  const INP = () => ({ c: false, g: false, a: 0, p: 0, s: 0 });

  function newRam(id, i) {
    return { id, x: (i ? 1 : -1) * (RUMAH + 1.4), vx: 0, hp: RAMS[id].hp, mp: 0, sta: 100, st: "idle", tm: 0, rt: 0,
      pw: 0, c: 0, kd: "", n: 0, gc: 0, bf: 0, hl: 0, la: 0, ls: 0, ba: 0, bp: 0, bs: 0 };
  }

  function newMatch(ids, inputs) {
    const S = { tk: 0, ph: "ready", t: 0, clk: RONDE, rd: 1, w: [0, 0], wn: -1, fz: 0, ev: 0, evs: [], r: ids.map(newRam) };
    sync(S, inputs || [INP(), INP()]);
    return S;
  }

  function sync(S, I) {
    S.r.forEach((r, i) => { r.la = I[i].a; r.ls = I[i].s; r.ba = r.bs = 0; });
  }

  function nextRound(S, I) {
    const mp = S.r.map(r => r.mp), ids = S.r.map(r => r.id);
    S.r = ids.map(newRam);
    S.r.forEach((r, i) => { r.mp = mp[i] * 0.5; });
    S.ph = "ready"; S.t = 0; S.clk = RONDE; S.rd++; S.wn = -1; S.fz = 0;
    sync(S, I);
  }

  function emit(S, k, o) {
    S.evs.push(Object.assign({ i: ++S.ev, k }, o));
    if (S.evs.length > 6) S.evs.shift();
  }

  const set = (r, st, rt) => { r.st = st; r.tm = 0; r.rt = rt || 0; if (st !== "charge") r.c = 0; };
  const bebas = r => r.st === "idle" || r.st === "charge" || r.st === "guard";

  /* Kerusakan mentah dari power. Power tinggi jauh lebih sakit daripada power rendah. */
  const sakit = (pw, atk) => (3.5 + 15 * Math.pow(pw / 100, 1.6)) * atk * (pw >= MANTAP ? 1.25 : 1);

  function luka(S, i, d, o) {
    const r = S.r[i], f = S.r[1 - i];
    o = o || {};
    if (r.bf > 0 && !o.tembus) {
      const balik = d * 0.75;
      d *= 0.35;
      f.hp = Math.max(1, f.hp - balik);
      emit(S, "pantul", { w: 1 - i, d: Math.round(balik) });
    }
    r.hp = Math.max(o.sisa ? 1 : 0, r.hp - d);
    r.mp = clamp(r.mp + d * 0.85, 0, 100);
    if (r.hp <= 0 && S.ph === "fight") tamat(S, 1 - i);
    return Math.round(d);
  }

  function tamat(S, w) {
    S.ph = "ko"; S.t = 0; S.wn = w; S.w[w]++;
    emit(S, "ko", { w: 1 - w });
  }

  function mulaiSeruduk(r, pw, kd, n) {
    set(r, "dash");
    r.kd = kd; r.n = n || 1; r.vx = 0;
    if (!kd) {
      if (r.sta < 8) pw *= 0.45;            // kehabisan tenaga
      r.sta = Math.max(0, r.sta - 11 - pw * 0.13);
    }
    r.pw = clamp(pw, 6, 100);
  }

  function skill(S, i, pred) {
    const r = S.r[i], f = S.r[1 - i], d = i ? -1 : 1;
    if (r.id === 0) return mulaiSeruduk(r, 100, "guntur");
    if (r.id === 2) return mulaiSeruduk(r, 62, "tiga", 3);
    set(r, "idle");
    if (pred) return;
    if (r.id === 1) {
      const jaga = f.st === "guard";
      emit(S, "gempa", { w: 1 - i, d: luka(S, 1 - i, 9) });
      if (S.ph === "fight") { set(f, "stun", jaga ? 45 : 88); f.vx = d * 0.05; }
      S.fz = 6;
    } else if (r.id === 3) {
      r.hl = 90; r.sta = 100; emit(S, "jamu", { w: i });
    } else if (r.id === 4) {
      r.bf = 330; emit(S, "baja", { w: i });
    } else {
      emit(S, "embe", { w: 1 - i, d: luka(S, 1 - i, 7) });
      if (S.ph === "fight") { set(f, "hurt", 44); }
      f.vx = d * 0.34; f.mp = Math.max(0, f.mp - 25); f.sta = Math.max(0, f.sta - 40);
      S.fz = 5;
    }
  }

  function gerak(S, i, inp, pred) {
    const r = S.r[i], C = RAMS[r.id], d = i ? -1 : 1, home = -d * RUMAH;
    r.tm++;
    if (r.bf > 0) r.bf--;
    if (r.hl > 0) { r.hl--; r.hp = Math.min(C.hp, r.hp + 27 / 90); }
    if (r.gc > 0) r.gc--;
    if (r.ba > 0) r.ba--;
    if (r.bs > 0) r.bs--;
    if (inp.a !== r.la) { r.la = inp.a; r.ba = 14; r.bp = clamp(+inp.p || 0, 0, 100); }
    if (inp.s !== r.ls) { r.ls = inp.s; r.bs = 20; }

    if (bebas(r)) {
      const was = r.st;
      if (r.bs > 0 && r.mp >= 100) { r.mp = 0; r.bs = 0; set(r, "cast", 26); if (!pred) emit(S, "cast", { w: i }); }
      else if (r.ba > 0) { r.ba = 0; mulaiSeruduk(r, r.bp, ""); }
      else if (inp.g && (was === "guard" || (r.gc <= 0 && r.sta > 12))) { if (was !== "guard") set(r, "guard"); }
      else if (inp.c) { if (was !== "charge") set(r, "charge"); }
      else if (was !== "idle") set(r, "idle");
      if (was === "guard" && r.st !== "guard") r.gc = 24;
    }

    const dorong = () => {
      r.x += r.vx; r.vx *= 0.9;
      if (Math.abs(r.x) > PAGAR) {
        const keras = Math.abs(r.vx) > 0.075;
        r.x = Math.sign(r.x) * PAGAR; r.vx *= -0.45;
        if (keras && !pred && S.ph === "fight") emit(S, "pagar", { w: i, d: luka(S, i, 4, { tembus: true, sisa: true }) });
      }
    };

    switch (r.st) {
      case "idle": r.x = toward(r.x, home, 0.04 * C.spd); r.sta = Math.min(100, r.sta + 0.42); break;
      case "charge": r.c++; r.x = toward(r.x, -d * MUNDUR, 0.03 * C.spd); r.sta = Math.min(100, r.sta + 0.12); break;
      case "guard":
        r.sta -= 0.24;
        if (r.sta <= 0) { r.sta = 0; r.gc = 70; set(r, "idle"); }
        break;
      case "dash": {
        if (r.tm < 0) { r.x -= d * 0.075; break; }
        const angkat = r.kd ? 4 : 9;
        if (r.tm < angkat) { r.x -= d * 0.012; break; }
        const max = (r.kd === "guntur" ? 0.27 : r.kd ? 0.19 : 0.105 + 0.06 * r.pw / 100) * C.spd;
        r.vx = Math.min(max, r.vx + max / 11);
        r.x += d * r.vx;
        break;
      }
      case "recover": r.x = toward(r.x, home, 0.05 * C.spd); r.sta = Math.min(100, r.sta + 0.2); if (r.tm >= r.rt) set(r, "idle"); break;
      case "hurt": dorong(); if (r.tm >= r.rt) set(r, "idle"); break;
      case "stun": dorong(); r.sta = Math.min(100, r.sta + 0.3); if (r.tm >= r.rt) set(r, "idle"); break;
      case "cast": if (r.tm >= r.rt) skill(S, i, pred); break;
    }
    r.x = clamp(r.x, -PAGAR, PAGAR);
  }

  /* Setelah kena: penyerang mundur, atau mengulang untuk Tiga Serudukan. */
  function lepas(r, rt) {
    if (r.n > 1) { r.n--; r.tm = -13; r.vx = 0; }
    else set(r, "recover", rt);
  }

  function bentur(S) {
    const [A, B] = S.r, ma = A.st === "dash" && A.tm >= 0, mb = B.st === "dash" && B.tm >= 0;
    const x = (A.x + B.x) / 2;

    if (ma && mb) {                                   // tanduk lawan tanduk
      const pa = A.pw * (1 + RAMS[A.id].atk) / 2 + (A.kd === "guntur" ? 45 : 0), pb = B.pw * (1 + RAMS[B.id].atk) / 2 + (B.kd === "guntur" ? 45 : 0);
      const beda = pa - pb;
      A.mp = clamp(A.mp + 9, 0, 100); B.mp = clamp(B.mp + 9, 0, 100);
      if (Math.abs(beda) < 7) {
        luka(S, 0, 4, { sisa: true, tembus: true }); luka(S, 1, 4, { sisa: true, tembus: true });
        emit(S, "seri", { x, p: Math.max(A.pw, B.pw) });
        A.n = B.n = 1; set(A, "hurt", 34); set(B, "hurt", 34); A.vx = -0.15; B.vx = 0.15;
      } else {
        const k = beda > 0 ? 1 : 0, w = 1 - k, W = S.r[w], L = S.r[k], arah = w ? -1 : 1;
        const d = luka(S, k, sakit(W.pw, RAMS[W.id].atk) * 0.7 + Math.min(40, Math.abs(beda)) * 0.09);
        emit(S, "clash", { x, w: k, d, p: W.pw, m: W.pw >= MANTAP ? 1 : 0 });
        L.n = 1;
        if (S.ph === "fight") set(L, "hurt", 40);
        L.vx = arah * (0.12 + 0.15 * W.pw / 100);
        lepas(W, 30);
      }
      S.fz = 9;
      return;
    }

    const i = ma ? 0 : 1, a = S.r[i], b = S.r[1 - i], d = i ? -1 : 1, C = RAMS[a.id];
    let dmg = a.kd === "guntur" ? 23 : a.kd === "tiga" ? 12 : sakit(a.pw, C.atk);
    const mantap = a.pw >= MANTAP ? 1 : 0;

    if (b.st === "guard" && a.kd !== "guntur") {
      if (b.tm <= PAS) {                              // tangkis pas: penyerang pusing
        b.mp = clamp(b.mp + 22, 0, 100); b.sta = Math.min(100, b.sta + 20);
        emit(S, "pas", { x, w: i });
        a.n = 1; set(a, "stun", 78); a.vx = -d * 0.13; S.fz = 10;
        return;
      }
      b.sta -= 8 + a.pw * 0.4;
      if (b.sta <= 0) {                               // tangkisan jebol
        b.sta = 0; b.gc = 40;
        const n = luka(S, 1 - i, dmg * 0.7);
        emit(S, "jebol", { x, w: 1 - i, d: n, p: a.pw });
        if (S.ph === "fight") set(b, "stun", 58);
        b.vx = d * 0.14;
      } else {
        const n = luka(S, 1 - i, dmg * (mantap ? 0.36 : 0.18), { sisa: true });
        emit(S, "blok", { x, w: 1 - i, d: n, p: a.pw });
        b.x += d * 0.12;
      }
      a.mp = clamp(a.mp + 4, 0, 100);
      S.fz = 6; lepas(a, 50);
      return;
    }

    if (b.st === "stun") dmg *= 1.2;
    else if (b.st === "charge") dmg *= 1.1;
    const n = luka(S, 1 - i, dmg);
    emit(S, "hit", { x, w: 1 - i, d: n, p: a.pw, m: mantap, kd: a.kd });
    a.mp = clamp(a.mp + a.pw * (a.kd ? 0.03 : 0.17), 0, 100);
    if (S.ph === "fight") set(b, "hurt", 30);
    b.n = 1; b.vx = d * (0.07 + 0.16 * a.pw / 100) * (a.kd === "tiga" ? 0.6 : 1);
    S.fz = mantap ? 10 : 6;
    lepas(a, 32);
  }

  /* pred = true dipakai tamu untuk menebak ke depan: tidak ada kerusakan, tidak ada kejadian. */
  function step(S, I, pred) {
    S.tk++;
    if (S.fz > 0) { S.fz--; return; }
    S.t++;
    if (S.ph === "ready") {
      S.r.forEach((r, i) => { r.x = toward(r.x, (i ? 1 : -1) * RUMAH, 0.028); r.tm++; });
      sync(S, I);
      if (S.t >= SIAP) { S.ph = "fight"; S.t = 0; if (!pred) emit(S, "go", {}); }
      return;
    }
    if (S.ph === "ko") {
      S.r.forEach((r, i) => {
        r.tm++;
        const kalah = i !== S.wn;
        if (kalah && r.st !== "ko") { const v = r.vx; set(r, "ko"); r.vx = v; }
        if (!kalah && r.st !== "win" && S.t > 30) set(r, "win");
        r.x = clamp(r.x + r.vx * (kalah ? 1 : 0), -PAGAR, PAGAR); r.vx *= 0.92;
      });
      if (!pred && S.t >= KO) { if (S.w[S.wn] >= 2) { S.ph = "over"; S.t = 0; } else nextRound(S, I); }
      return;
    }
    if (S.ph === "over") { S.r.forEach(r => r.tm++); return; }

    gerak(S, 0, I[0], pred); gerak(S, 1, I[1], pred);
    if (S.ph !== "fight") return;
    const [A, B] = S.r;
    if (B.x - A.x <= GAP) {
      const ma = A.st === "dash" && A.tm >= 0, mb = B.st === "dash" && B.tm >= 0;
      if (ma || mb) {
        if (pred) {                                   // tamu menunggu keputusan tuan rumah
          const t = (GAP - (B.x - A.x)); if (ma && !mb) A.x -= t; else if (mb && !ma) B.x += t; else { A.x -= t / 2; B.x += t / 2; }
        } else bentur(S);
      } else { const t = (GAP - (B.x - A.x)) / 2; A.x -= t; B.x += t; }
    }
    if (pred) { if (S.clk > 1) S.clk--; return; }
    if (S.ph === "fight" && --S.clk <= 0) {
      const f = S.r.map(r => r.hp / RAMS[r.id].hp);
      emit(S, "waktu", {}); tamat(S, f[0] >= f[1] ? 0 : 1);
    }
  }

  /* Lawan komputer. Memakai tombol yang sama dengan pemain. */
  const LV = [
    { jeda: [55, 60], bidik: [35, 45], jaga: 0.28, reaksi: 20, pas: 0.05, skill: 150 },
    { jeda: [22, 45], bidik: [55, 42], jaga: 0.5, reaksi: 14, pas: 0.2, skill: 70 },
    { jeda: [6, 24], bidik: [78, 22], jaga: 0.72, reaksi: 9, pas: 0.42, skill: 25 }
  ];
  function ai(S, i, lv, m, rnd) {
    rnd = rnd || Math.random;
    const L = LV[lv], me = S.r[i], op = S.r[1 - i], q = m.inp || (m.inp = INP());
    if (S.ph !== "fight") { q.c = q.g = false; m.tunggu = 20 + rnd() * 30; m.lihat = false; return q; }
    const serang = op.st === "dash" && op.tm >= 0;
    if (serang && !m.lihat) {
      m.lihat = true; m.aksi = rnd() < L.jaga ? (rnd() < L.pas ? "pas" : "jaga") : ""; m.lag = L.reaksi * (0.7 + rnd() * 0.8);
    }
    if (!serang) { m.lihat = false; if (q.g && --m.tahan <= 0) q.g = false; }
    if (serang && m.aksi && op.kd !== "guntur") {
      m.lag--;
      const eta = (Math.abs(op.x - me.x) - GAP) / Math.max(0.05, op.vx);
      if (m.lag <= 0 && (m.aksi === "jaga" || eta < 9)) { q.c = false; q.g = true; m.tahan = 8; return q; }
    }
    if (me.mp >= 100 && bebas(me)) {
      m.sk = m.sk == null ? L.skill * (0.5 + rnd()) : m.sk - 1;
      const pantas = me.id === 3 ? me.hp < RAMS[3].hp * 0.7 : me.id === 4 ? op.st === "charge" || serang : op.st !== "cast";
      if (m.sk <= 0 && pantas) { q.s++; m.sk = null; q.c = q.g = false; return q; }
    }
    if (q.g) return q;
    if (me.st === "charge" && q.c) {
      const p = gauge(me.c, me.id);
      const dekat = op.st === "stun" ? op.rt - op.tm < 48 && p > 45 : false;
      if (p >= m.bidik || dekat || (p < m.puncak && p > 20)) { q.p = p; q.a++; q.c = false; m.tunggu = L.jeda[0] + rnd() * L.jeda[1]; }
      m.puncak = p;
      return q;
    }
    if (!bebas(me)) { q.c = false; return q; }
    if (me.sta < 22 && op.st !== "stun") return q;
    if (op.st === "stun") m.tunggu = 0;
    if (--m.tunggu <= 0 || m.tunggu !== m.tunggu) { q.c = true; m.puncak = 0; m.bidik = Math.min(98, op.st === "charge" && rnd() < 0.35 ? 38 : L.bidik[0] + rnd() * L.bidik[1]); }
    return q;
  }

  /* Bentuk ringkas untuk dikirim lewat jaringan. */
  const bulat = v => typeof v === "number" ? Math.round(v * 1000) / 1000 : v;
  function pack(S) {
    return Object.assign({}, S, { w: S.w.slice(), evs: S.evs.map(e => { const o = {}; for (const k in e) o[k] = bulat(e[k]); return o; }),
      r: S.r.map(r => { const o = {}; for (const k in r) o[k] = bulat(r[k]); return o; }) });
  }
  const unpack = P => JSON.parse(JSON.stringify(P));

  const api = { RAMS, PAGAR, GAP, RUMAH, MANTAP, SIAP, RONDE, INP, gauge, newMatch, step, ai, pack, unpack, bebas, clamp };
  if (typeof module !== "undefined") module.exports = api; else root.Sim = api;
})(typeof self !== "undefined" ? self : this);
