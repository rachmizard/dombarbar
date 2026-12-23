// Tes server online. Jalankan `npm run dev` dulu di terminal lain, lalu `node uji/server.mjs [alamat]`.
import http from "node:http";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";

const ALAMAT = process.argv[2] || "http://127.0.0.1:8787", WS = ALAMAT.replace(/^http/, "ws") + "/ws";
const tidur = ms => new Promise(r => setTimeout(r, ms));
let gagal = 0;
const cek = (nama, benar, info = "") => { console.log((benar ? "lolos  " : "GAGAL  ") + nama + (benar ? "" : "  " + JSON.stringify(info))); if (!benar) gagal++; };

async function hp(kunci = randomBytes(16).toString("hex")) {
  const o = { kunci, masuk: [], kode: null, ws: new WebSocket(WS) };
  o.kirim = p => o.ws.send(JSON.stringify({ p }));
  o.ws.onmessage = e => o.masuk.push(e.data === "pong" ? "pong" : JSON.parse(e.data));
  o.ws.onclose = e => { o.kode = e.code; };
  await new Promise((r, x) => { o.ws.onopen = r; o.ws.onerror = x; });
  o.ws.send(JSON.stringify({ k: kunci }));
  for (let i = 0; i < 100 && !o.masuk.length && o.kode === null; i++) await tidur(20);
  o.id = o.masuk[0]?.h; o.awal = new Map(o.masuk[0]?.w || []); o.masuk = [];
  return o;
}
const dari = (o, id) => o.masuk.filter(m => m.u === id);

const R = "Mawar " + (10 + Math.floor(Math.random() * 90));
const A = await hp(), B = await hp(), C = await hp();
cek("tiap HP mendapat id berbeda", new Set([A.id, B.id, C.id]).size === 3 && /^[a-f0-9]{16}$/.test(A.id), [A.id, B.id]);

A.kirim({ n: "A", l: { r: 0 }, rm: R, j: 1, hs: 1, st: { m: 0 }, in: null }); await tidur(150);
const lihatB = Object.assign({}, ...dari(B, A.id).map(m => m.f || m.p));
cek("lobi melihat kandang baru", lihatB.n === "A" && lihatB.rm === R, lihatB);
cek("data laga tidak bocor ke luar kandang", !("st" in lihatB), lihatB);

B.masuk = []; B.kirim({ n: "B", rm: R, j: 2 }); await tidur(150);
cek("yang baru masuk menerima data laga", dari(B, A.id).some(m => m.f?.st?.m === 0), B.masuk);

B.masuk = []; C.masuk = []; A.kirim({ in: { a: 1 } }); await tidur(150);
cek("tombol sampai ke teman sekandang", dari(B, A.id).some(m => m.p?.in?.a === 1), B.masuk);
cek("tombol tidak dikirim ke luar kandang", dari(C, A.id).length === 0, C.masuk);
A.kirim({ in: null, asing: 1 }); await tidur(100);
cek("kolom asing dibuang", !JSON.stringify(B.masuk).includes("asing"), B.masuk);

A.ws.send("ping"); await tidur(100);
cek("ping dibalas", A.masuk.includes("pong"));

B.masuk = []; A.ws.close(3001); await tidur(300);
cek("putus sebentar: kursi masih disimpan", !B.masuk.some(m => m.x === A.id), B.masuk);
const D = await hp(); cek("kandang tetap terlihat saat tuan rumah putus", D.awal.get(A.id)?.rm === R, [...D.awal]);
const A2 = await hp(A.kunci); cek("sambung ulang memakai id yang sama", A2.id === A.id, [A.id, A2.id]);
await tidur(100); cek("teman menerima keadaan lama setelah sambung ulang", dari(B, A.id).some(m => m.f?.st), B.masuk);

const A3 = await hp(A.kunci); await tidur(200);
cek("kunci sama di tempat lain menutup yang lama", A2.kode === 4001 && A3.id === A.id, A2.kode);

B.masuk = []; A3.kirim({ in: { a: 2 } }); await tidur(100); A3.ws.close(3001); await tidur(5600);
cek("putus saat laga: dianggap pergi setelah 5 detik", B.masuk.some(m => m.x === A.id), B.masuk);
C.masuk = []; B.ws.close(4000); await tidur(200);
cek("pamit: langsung hilang dari lobi", C.masuk.some(m => m.x === B.id), C.masuk);

const E = await hp(); E.kirim({ n: "E", rm: R, j: 5, hs: 5, st: { m: 7 } }); await tidur(14000); E.masuk = [];
const F = await hp(); await tidur(200);
cek("setelah server tidur, kandang tetap ada", F.awal.get(E.id)?.rm === R, [...F.awal]);
if (E.masuk.some(m => m.m)) console.log("       (server sempat tidur dan meminta kirim ulang)");
E.ws.close(4000); F.ws.close(4000);

const X = await hp("bukan-kunci"); await tidur(100); cek("kunci salah ditolak", X.kode === 4002, X.kode);
C.kirim({ n: "x".repeat(5000) }); await tidur(200); cek("pesan terlalu besar ditolak", C.kode === 4002, C.kode);
for (let i = 0; i < 400 && D.ws.readyState === 1; i++) D.kirim({ j: i }); await tidur(500);
cek("banjir pesan diputus", D.kode === 4002, D.kode);

const u = new URL(ALAMAT);
if (u.protocol === "http:") {
  for (const [nama, asal] of [["situs lain tidak bisa menumpang", "https://situs-lain.example"], ["asal \"null\" ditolak", "null"]]) {
  const status = await new Promise(r => { const q = http.request({ host: u.hostname, port: u.port, path: "/ws", headers: { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": randomBytes(16).toString("base64"), Origin: asal } }, s => r(s.statusCode)); q.on("upgrade", () => r(101)); q.on("error", () => r(0)); q.end(); });
  cek(nama, status === 403, status);
  }
}
const buka = () => new Promise(r => { const ws = new WebSocket(WS); ws.onopen = () => r(ws); ws.onerror = () => r(null); });
const bisu = (await Promise.all(Array.from({ length: 60 }, buka))).filter(Boolean);
cek("satu IP tidak bisa memenuhi lobi", bisu.length > 0 && bisu.length <= 40, bisu.length);
await tidur(6500);
cek("sambungan tanpa perkenalan ditutup", bisu.every(ws => ws.readyState !== WebSocket.OPEN), bisu.map(ws => ws.readyState));
const G = await hp(); cek("pemain baru bisa masuk lagi", !!G.id, G.kode); G.ws.close(4000);

for (const p of [...(existsSync(".venv/pyvenv.cfg") ? ["/.venv/pyvenv.cfg"] : []), "/server/index.js", "/package.json", "/wrangler.jsonc", "/uji/server.mjs"]) { const s = (await fetch(ALAMAT + p)).status; cek("tidak disajikan: " + p, s === 404, s); }
console.log(gagal ? `\n${gagal} tes gagal` : "\nSemua tes lolos"); process.exit(gagal ? 1 : 0);
