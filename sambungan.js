/* Dombarbar: sambungan ke server online sendiri (server/index.js).
   Bentuknya sama dengan "room" milik Claude, jadi game.js tidak perlu tahu bedanya:
   presence(patch), onPeers(fn, gagal), dan tersambung(). */
(function (root) {
  "use strict";
  const JEDA = 33, PING = 5000, BATAS = 9000, SENDIRI = 4000, PAMIT = 4000, GANTI = 4001;

  function kunciTab() {                              // tetap sama saat halaman dimuat ulang, beda di tiap tab
    try { const k = sessionStorage.getItem("db-kunci"); if (/^[a-f0-9]{32}$/.test(k)) return k; } catch (e) { }
    const k = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");
    try { sessionStorage.setItem("db-kunci", k); } catch (e) { }
    return k;
  }

  function buka(url) {
    const kunci = kunciTab(), lain = new Map(), pendengar = [];
    let ws = null, aku = "", milikku = {}, tunda = {}, siap = false, pernah = false, coba = 0, ulang = 0, kabar = 0, kirimAkhir = 0, jam = 0, jadwal = 0, selesai = false, putusSejak = 0;
    const peer = (id, presence) => ({ peer: id, by: null, isMe: id === aku, sameTab: id === aku, kind: "viewer", guest: false, presence });
    let foto = [], akuPeer = null;

    function siar() {
      if (jadwal) return;
      jadwal = requestAnimationFrame(() => { jadwal = 0; foto = akuPeer ? [akuPeer, ...lain.values()] : []; pendengar.forEach(f => f.fn({ peers: foto })); });
    }
    const tulis = o => { if (ws && ws.readyState === 1) ws.send(typeof o === "string" ? o : JSON.stringify(o)); };
    function kuras() {
      clearTimeout(jam); jam = 0;
      if (!siap || !Object.keys(tunda).length) return;
      const sisa = JEDA - (performance.now() - kirimAkhir);
      if (sisa > 1) { jam = setTimeout(kuras, sisa); return; }
      kirimAkhir = performance.now(); tulis({ p: tunda }); tunda = {};
    }

    function terima(e) {
      kabar = Date.now(); if (e.data === "pong") return;
      let o; try { o = JSON.parse(e.data); } catch (x) { return; }
      if (o.h) {
        aku = o.h; siap = true; pernah = true; coba = 0; putusSejak = 0; akuPeer = peer(aku, { ...milikku });
        lain.clear(); o.w.forEach(([id, q]) => lain.set(id, peer(id, q)));
        // kolom yang tidak lagi kupunya dihapus di server, sisanya dikirim penuh
        tunda = { n: null, l: null, rm: null, j: null, hs: null, rd: null, in: null, st: null, ...milikku }; kuras();
      } else if (o.x) lain.delete(o.x);
      else if (o.m) { tunda = { ...milikku }; kuras(); return; }
      else if (o.u && o.f) lain.set(o.u, peer(o.u, o.f));
      else if (o.u && o.p) { const l = lain.get(o.u), q = { ...(l ? l.presence : {}) }; for (const k in o.p) if (o.p[k] === null) delete q[k]; else q[k] = o.p[k]; lain.set(o.u, peer(o.u, q)); }
      siar();
    }
    function sambung() {
      clearTimeout(ulang); if (selesai || (ws && ws.readyState < 2)) return;
      let s; try { s = new WebSocket(url); } catch (e) { return gagal(); }
      ws = s; kabar = Date.now();
      s.onopen = () => { if (s === ws) tulis({ k: kunci }); };
      s.onmessage = e => { if (s === ws) terima(e); };
      s.onclose = e => {
        if (s !== ws) return;
        if (siap) putusSejak = Date.now(); siap = false; ws = null;
        if (e.code === GANTI) { selesai = true; gagal(); } else nanti();
      };
    }
    function nanti() { coba++; if (!pernah && coba > 4) return gagal(); ulang = setTimeout(sambung, Math.min(8000, 400 * 2 ** (coba - 1))); }
    function gagal() { selesai = true; akuPeer = null; lain.clear(); pendengar.splice(0).forEach(f => f.gagal && f.gagal()); if (belum) { belum(null); belum = null; } }

    setInterval(() => {
      if (siap) { tulis("ping"); if (Date.now() - kabar > BATAS && ws) { const s = ws; ws = null; siap = false; putusSejak = Date.now(); try { s.close(); } catch (e) { } nanti(); } }
      else if (putusSejak && Date.now() - putusSejak > SENDIRI && lain.size) { lain.clear(); siar(); }   // terlalu lama putus: yang lain dianggap pergi
    }, PING / 2);
    const bangun = () => { if (!document.hidden && !siap && !selesai && pernah) { coba = 0; sambung(); } };
    document.addEventListener("visibilitychange", bangun); addEventListener("online", bangun);
    addEventListener("pagehide", e => { if (!e.persisted && ws) ws.close(PAMIT); });

    let belum = null;
    const room = {
      presence(patch) {
        for (const k in patch) { if (patch[k] === null) delete milikku[k]; else milikku[k] = patch[k]; tunda[k] = patch[k]; }
        if (akuPeer) { akuPeer = peer(aku, { ...milikku }); siar(); }
        kuras(); return Promise.resolve();
      },
      onPeers(fn, g) { const f = { fn, gagal: g }; pendengar.push(f); siar(); return () => { const i = pendengar.indexOf(f); if (i >= 0) pendengar.splice(i, 1); }; },
      tersambung: () => siap,
      putuskan() { if (ws) ws.close(); }             // hanya untuk tes
    };
    return new Promise(beres => {
      belum = beres; sambung();
      const cek = setInterval(() => { if (siap && belum) { belum(room); belum = null; } if (!belum) clearInterval(cek); }, 50);
    });
  }
  root.Sambungan = { buka };
})(self);
