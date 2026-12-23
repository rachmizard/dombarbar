/* Dombarbar: server online.
   Server ini hanya meneruskan keadaan tiap pemain ke pemain lain. Laga tetap dihitung
   oleh HP tuan rumah (lihat game.js), jadi server tidak perlu tahu aturan main.

   Pesan dari HP:   {k: kunci}            perkenalan, harus paling dulu
                    {p: {...}}            ubah keadaanku; nilai null menghapus kolom
   Pesan ke HP:     {h: id, w: [[id, keadaan], ...]}   selamat datang dan isi lobi
                    {u: id, p: {...}}     pemain id berubah sebagian
                    {u: id, f: {...}}     keadaan penuh pemain id
                    {x: id}               pemain id pergi
                    {m: 1}                tolong kirim ulang keadaanmu */
import { DurableObject } from "cloudflare:workers";

const UMUM = ["n", "l", "rm", "j", "hs", "rd"];      // terlihat semua orang di lobi
const LAGA = ["in", "st"];                           // hanya untuk teman sekandang
const MAKS_PESAN = 4096, MAKS_PEMAIN = 200, MAKS_PER_DETIK = 60;
const MAKS_PER_IP = 40;                              // longgar, karena satu operator seluler bisa berbagi satu IP
const TUNGGU_KENALAN = 5_000;                        // sambungan yang tidak memperkenalkan diri ditutup
const DIAM = 15_000;                                 // HP yang laga tapi diam selama ini dianggap putus
const TUNGGU_LAGA = 5_000, TUNGGU_KANDANG = 90_000;  // lama kursi disimpan setelah sambungan putus
const PAMIT = 4000, GANTI = 4001, NAKAL = 4002;     // kode tutup sambungan

const saring = (o, kolom) => { const h = {}; for (const k of kolom) if (o[k] != null) h[k] = o[k]; return h; };

async function idDari(kunci) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("dombarbar:" + kunci));
  return [...new Uint8Array(b)].slice(0, 8).map(x => x.toString(16).padStart(2, "0")).join("");
}

/* Satu jaringan IPv6 punya banyak alamat, jadi yang dihitung adalah /64-nya. */
function jaringan(ip) {
  if (!ip || !ip.includes(":")) return ip || "";
  const [depan, belakang] = ip.split("::"), a = depan ? depan.split(":") : [], b = belakang ? belakang.split(":") : [];
  if (belakang !== undefined) while (a.length + b.length < 8) a.push("0");
  return [...a, ...b].slice(0, 4).map(x => parseInt(x, 16).toString(16)).join(":");
}

function asalCocok(asal, host) {                     // "null" atau alamat rusak dianggap tidak cocok
  try { return new URL(asal).host === host; } catch { return false; }
}

export class Lobi extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.orang = new Map();                          // id -> {ws, q: keadaan, jatah, isi, pulang}
    this.sapu = 0;
    this.belumKenal = new Map();                     // ws -> penghitung waktu perkenalan
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    // Setelah objek ini tidur dan bangun lagi, keadaan laga hilang: minta semua HP mengirim ulang.
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && a.id) { this.orang.set(a.id, { ws, q: a.q || {}, jatah: MAKS_PER_DETIK * 2, isi: Date.now(), kabar: Date.now() }); this.kirim(ws, { m: 1 }); }
      else this.tungguKenalan(ws);
    }
  }

  async fetch(req) {
    const ip = jaringan(req.headers.get("CF-Connecting-IP")), terbuka = tag => this.ctx.getWebSockets(tag).filter(ws => ws.readyState === WebSocket.OPEN).length;
    if (terbuka() >= MAKS_PEMAIN) return new Response("Lobi penuh", { status: 503 });
    if (ip && terbuka(ip) >= MAKS_PER_IP) return new Response("Terlalu banyak sambungan", { status: 429 });
    const [luar, dalam] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(dalam, ip ? [ip] : []);
    this.tungguKenalan(dalam);
    return new Response(null, { status: 101, webSocket: luar });
  }

  tungguKenalan(ws) {
    this.belumKenal.set(ws, setTimeout(() => { this.belumKenal.delete(ws); try { ws.close(NAKAL, "tidak memperkenalkan diri"); } catch { /* sudah tutup */ } }, TUNGGU_KENALAN));
  }
  // Penghitung yang masih jalan mencegah server tidur, jadi dibatalkan begitu tidak perlu.
  batalTunggu(ws) { clearTimeout(this.belumKenal.get(ws)); this.belumKenal.delete(ws); }

  kirim(ws, o) { try { ws.send(typeof o === "string" ? o : JSON.stringify(o)); } catch { /* sudah tutup */ } }

  async webSocketMessage(ws, teks) {
    let o = null;
    if (typeof teks === "string" && teks.length <= MAKS_PESAN) try { o = JSON.parse(teks); } catch { /* bukan JSON */ }
    if (!o || typeof o !== "object") return ws.close(NAKAL, "pesan tidak dikenal");
    const a = ws.deserializeAttachment();
    if (!a) return this.kenalan(ws, o);
    const aku = this.orang.get(a.id);
    if (!aku || aku.ws !== ws) return;

    const kini = Date.now();
    aku.jatah = Math.min(MAKS_PER_DETIK * 2, aku.jatah + (kini - aku.isi) * MAKS_PER_DETIK / 1000); aku.isi = aku.kabar = kini;
    if (--aku.jatah < 0) return ws.close(NAKAL, "terlalu banyak pesan");
    if (o.p && typeof o.p === "object" && !Array.isArray(o.p)) this.ubah(a.id, aku, o.p);
    if (kini - this.sapu > 3000) { this.sapu = kini; this.sapuDiam(kini); }
  }

  async kenalan(ws, o) {
    if (typeof o.k !== "string" || !/^[a-f0-9]{32}$/.test(o.k)) return ws.close(NAKAL, "kunci salah");
    this.batalTunggu(ws);
    const id = await idDari(o.k), lama = this.orang.get(id), kini = Date.now();
    if (lama) { clearTimeout(lama.pulang); if (lama.ws && lama.ws !== ws) { lama.ws.serializeAttachment(null); try { lama.ws.close(GANTI, "dibuka di tempat lain"); } catch { /* sudah tutup */ } } }
    const aku = { ws, q: lama ? lama.q : {}, jatah: MAKS_PER_DETIK * 2, isi: kini, kabar: kini };
    this.orang.set(id, aku); ws.serializeAttachment({ id, q: saring(aku.q, UMUM) });
    this.kirim(ws, { h: id, w: [...this.orang].filter(([i]) => i !== id).map(([i, x]) => [i, this.terlihat(x, aku)]) });
    this.siar(id, x => ({ u: id, f: this.terlihat(aku, x) }));
  }

  serumah(a, b) { return a.q.rm != null && a.q.rm === b.q.rm; }
  terlihat(dari, oleh) { return saring(dari.q, this.serumah(dari, oleh) ? [...UMUM, ...LAGA] : UMUM); }
  siar(kecuali, buat) { for (const [i, x] of this.orang) if (i !== kecuali && x.ws) { const o = buat(x); if (o) this.kirim(x.ws, o); } }

  ubah(id, aku, p) {
    const rumahLama = aku.q.rm, umum = {}, laga = {};
    for (const k of UMUM) if (k in p) umum[k] = p[k];
    for (const k of LAGA) if (k in p) laga[k] = p[k];
    const baru = { ...aku.q };
    for (const [k, v] of Object.entries({ ...umum, ...laga })) if (v === null) delete baru[k]; else baru[k] = v;
    if (JSON.stringify(baru).length > MAKS_PESAN) return;
    aku.q = baru;
    if (Object.keys(umum).length) aku.ws.serializeAttachment({ id, q: saring(baru, UMUM) });

    if (rumahLama !== baru.rm) {                     // pindah kandang: tukar keadaan penuh
      this.siar(id, x => ({ u: id, f: this.terlihat(aku, x) }));
      for (const [i, x] of this.orang) if (i !== id && (x.q.rm === baru.rm || x.q.rm === rumahLama)) this.kirim(aku.ws, { u: i, f: this.terlihat(x, aku) });
      return;
    }
    const semua = Object.keys(umum).length ? JSON.stringify({ u: id, p: umum }) : "", rumah = JSON.stringify({ u: id, p: { ...umum, ...laga } });
    this.siar(id, x => this.serumah(aku, x) ? rumah : semua);
  }

  pergi(id) { const x = this.orang.get(id); if (!x) return; clearTimeout(x.pulang); this.orang.delete(id); this.siar(id, () => ({ x: id })); }

  /* Sambungan putus tanpa pamit: simpan kursinya sebentar, misalnya saat pemain pindah ke WhatsApp. */
  putus(ws, kode) {
    this.batalTunggu(ws);
    const a = ws.deserializeAttachment(); if (!a) return;
    const x = this.orang.get(a.id); if (!x || x.ws !== ws) return;
    if (kode === PAMIT || kode === NAKAL || x.q.rm == null) return this.pergi(a.id);
    x.ws = null; x.pulang = setTimeout(() => this.pergi(a.id), x.q.in ? TUNGGU_LAGA : TUNGGU_KANDANG);
  }
  async webSocketClose(ws, kode) { this.putus(ws, kode); try { ws.close(1000); } catch { /* sudah tutup */ } }
  async webSocketError(ws) { this.putus(ws, 1006); }

  sapuDiam(kini) {
    for (const [id, x] of this.orang) {
      if (!x.ws || !x.q.in) continue;
      const t = this.ctx.getWebSocketAutoResponseTimestamp(x.ws);
      if (kini - Math.max(x.kabar, t ? t.getTime() : 0) > DIAM) { const ws = x.ws; this.pergi(id); ws.serializeAttachment(null); try { ws.close(1001, "diam terlalu lama"); } catch { /* sudah tutup */ } }
    }
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== "/ws") return env.ASSETS.fetch(req);
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Butuh WebSocket", { status: 426 });
    const asal = req.headers.get("Origin");          // halaman lain tidak boleh menumpang
    if (asal && !asalCocok(asal, url.host)) return new Response("Asal tidak diizinkan", { status: 403 });
    return env.LOBI.get(env.LOBI.idFromName("lobi"), { locationHint: "apac" }).fetch(req);
  }
};
