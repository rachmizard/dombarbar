// Online server test. Run `npm run dev` in another terminal first, then
// `node tests/server.mjs [address]`.
import http from "node:http";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";

const BASE_URL = process.argv[2] || "http://127.0.0.1:8787";
const WS_URL = BASE_URL.replace(/^http/, "ws") + "/ws";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let failures = 0;
function check(name, passed, details = "") {
  if (passed) {
    console.log("pass  " + name);
    return;
  }
  failures++;
  console.log("FAIL  " + name + "  " + JSON.stringify(details));
}

/* Connects like a phone would and waits for the server's first answer. */
async function connectClient(key = randomBytes(16).toString("hex")) {
  const ws = new WebSocket(WS_URL);
  const client = { key, ws, received: [], closeCode: null };
  client.patch = (patch) => ws.send(JSON.stringify({ patch }));
  ws.onmessage = (e) => client.received.push(e.data === "pong" ? "pong" : JSON.parse(e.data));
  ws.onclose = (e) => {
    client.closeCode = e.code;
  };
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  ws.send(JSON.stringify({ key }));
  for (let i = 0; i < 100 && !client.received.length && client.closeCode === null; i++) {
    await sleep(20);
  }
  const welcome = client.received[0];
  client.id = welcome?.welcome;
  client.initialPlayers = new Map(welcome?.players || []);
  client.received = [];
  return client;
}

const messagesAbout = (client, id) => client.received.filter((message) => message.player === id);
const sawLeave = (client, id) => client.received.some((message) => message.left === id);

const penName = "Mawar " + (10 + Math.floor(Math.random() * 90));
const host = await connectClient();
const guest = await connectClient();
const outsider = await connectClient();
check(
  "every client gets a different id",
  new Set([host.id, guest.id, outsider.id]).size === 3 && /^[a-f0-9]{16}$/.test(host.id),
  [host.id, guest.id],
);

// Visibility inside and outside a pen
host.patch({
  name: "A",
  look: { ram: 0 },
  pen: penName,
  joinedAt: 1,
  hostSince: 1,
  penState: { matchNo: 0 },
  input: null,
});
await sleep(150);
const hostSeenByGuest = Object.assign(
  {},
  ...messagesAbout(guest, host.id).map((message) => message.state || message.patch),
);
check(
  "the lobby sees a new pen",
  hostSeenByGuest.name === "A" && hostSeenByGuest.pen === penName,
  hostSeenByGuest,
);
check(
  "match data does not leak outside the pen",
  !("penState" in hostSeenByGuest),
  hostSeenByGuest,
);

guest.received = [];
guest.patch({ name: "B", pen: penName, joinedAt: 2 });
await sleep(150);
check(
  "a newcomer receives the match data",
  messagesAbout(guest, host.id).some((message) => message.state?.penState?.matchNo === 0),
  guest.received,
);

guest.received = [];
outsider.received = [];
host.patch({ input: { attackCount: 1 } });
await sleep(150);
check(
  "input reaches players in the same pen",
  messagesAbout(guest, host.id).some((message) => message.patch?.input?.attackCount === 1),
  guest.received,
);
check(
  "input is not sent outside the pen",
  messagesAbout(outsider, host.id).length === 0,
  outsider.received,
);

host.patch({ input: null, unknownField: 1 });
await sleep(100);
check(
  "unknown fields are dropped",
  !JSON.stringify(guest.received).includes("unknownField"),
  guest.received,
);

host.ws.send("ping");
await sleep(100);
check("ping is answered", host.received.includes("pong"));

// Dropped connections and reconnecting
guest.received = [];
host.ws.close(3001);
await sleep(300);
check("short disconnect: the seat is kept", !sawLeave(guest, host.id), guest.received);
const lateVisitor = await connectClient();
check(
  "the pen stays visible while its host is disconnected",
  lateVisitor.initialPlayers.get(host.id)?.pen === penName,
  [...lateVisitor.initialPlayers],
);
const reconnectedHost = await connectClient(host.key);
check("reconnecting keeps the same id", reconnectedHost.id === host.id, [
  host.id,
  reconnectedHost.id,
]);
await sleep(100);
check(
  "others receive the previous state after a reconnect",
  messagesAbout(guest, host.id).some((message) => message.state?.penState),
  guest.received,
);

const replacingHost = await connectClient(host.key);
await sleep(200);
check(
  "the same key elsewhere closes the old connection",
  reconnectedHost.closeCode === 4001 && replacingHost.id === host.id,
  reconnectedHost.closeCode,
);

guest.received = [];
replacingHost.patch({ input: { attackCount: 2 } });
await sleep(100);
replacingHost.ws.close(3001);
await sleep(5600);
check("disconnect during a match: gone after 5 seconds", sawLeave(guest, host.id), guest.received);
outsider.received = [];
guest.ws.close(4000);
await sleep(200);
check("leaving: gone from the lobby right away", sawLeave(outsider, guest.id), outsider.received);

const spectatingHost = await connectClient();
const spectatedPlayer = await connectClient();
spectatingHost.patch({ pen: penName, hostSince: 1, penState: { matchNo: 1, active: true } });
spectatedPlayer.patch({ pen: penName, input: { attackCount: 0 } });
await sleep(150);
spectatedPlayer.received = [];
spectatingHost.ws.close(3001);
await sleep(5600);
check(
  "a spectating host who drops during a match is gone after 5 seconds",
  sawLeave(spectatedPlayer, spectatingHost.id),
  spectatedPlayer.received,
);
spectatedPlayer.ws.close(4000);

// Hibernation
const idleHost = await connectClient();
idleHost.patch({ name: "E", pen: penName, joinedAt: 5, hostSince: 5, penState: { matchNo: 7 } });
await sleep(14000);
idleHost.received = [];
const visitor = await connectClient();
await sleep(200);
check(
  "the pen is still there after the server hibernates",
  visitor.initialPlayers.get(idleHost.id)?.pen === penName,
  [...visitor.initialPlayers],
);
if (idleHost.received.some((message) => message.resend)) {
  console.log("      (the server hibernated and asked for a resend)");
}
idleHost.ws.close(4000);
visitor.ws.close(4000);

// Misbehaving clients
const badKeyClient = await connectClient("not-a-key");
await sleep(100);
check("an invalid key is rejected", badKeyClient.closeCode === 4002, badKeyClient.closeCode);
outsider.patch({ name: "x".repeat(5000) });
await sleep(200);
check("an oversized message is rejected", outsider.closeCode === 4002, outsider.closeCode);
for (let i = 0; i < 400 && lateVisitor.ws.readyState === WebSocket.OPEN; i++) {
  lateVisitor.patch({ joinedAt: i });
}
await sleep(500);
check("a message flood is disconnected", lateVisitor.closeCode === 4002, lateVisitor.closeCode);

function requestUpgradeStatus(url, origin) {
  return new Promise((resolve) => {
    const request = http.request(
      {
        host: url.hostname,
        port: url.port,
        path: "/ws",
        headers: {
          Connection: "Upgrade",
          Upgrade: "websocket",
          "Sec-WebSocket-Version": "13",
          "Sec-WebSocket-Key": randomBytes(16).toString("base64"),
          Origin: origin,
        },
      },
      (response) => resolve(response.statusCode),
    );
    request.on("upgrade", () => resolve(101));
    request.on("error", () => resolve(0));
    request.end();
  });
}

const baseUrl = new URL(BASE_URL);
if (baseUrl.protocol === "http:") {
  const foreignOrigins = [
    ["another site cannot use the server", "https://another-site.example"],
    ['origin "null" is rejected', "null"],
  ];
  for (const [name, origin] of foreignOrigins) {
    const status = await requestUpgradeStatus(baseUrl, origin);
    check(name, status === 403, status);
  }
}

const openSilentSocket = () =>
  new Promise((resolve) => {
    const ws = new WebSocket(WS_URL);
    const attempt = { ws, closeCode: null };
    ws.onclose = (e) => {
      attempt.closeCode = e.code;
    };
    ws.onopen = () => resolve(attempt);
    ws.onerror = () => resolve(attempt);
  });
const attempts = await Promise.all(Array.from({ length: 60 }, openSilentSocket));
await sleep(500);
const refused = attempts.filter(({ closeCode }) => closeCode !== null);
const silentSockets = attempts.filter(({ closeCode }) => closeCode === null).map(({ ws }) => ws);
check(
  "one IP cannot fill the lobby",
  silentSockets.length > 0 && silentSockets.length <= 40,
  silentSockets.length,
);
check(
  "a refused connection gets the reason",
  refused.length > 0 && refused.every(({ closeCode }) => closeCode === 4004),
  refused.map(({ closeCode }) => closeCode),
);
await sleep(6500);
check(
  "connections without an introduction are closed",
  silentSockets.every((ws) => ws.readyState !== WebSocket.OPEN),
  silentSockets.map((ws) => ws.readyState),
);
const newcomer = await connectClient();
check("a new player can join again", !!newcomer.id, newcomer.closeCode);
newcomer.ws.close(4000);

// Files that must not be public
const privatePaths = ["/server/index.js", "/package.json", "/wrangler.jsonc", "/tests/server.mjs"];
if (existsSync(".venv/pyvenv.cfg")) privatePaths.unshift("/.venv/pyvenv.cfg");
for (const path of privatePaths) {
  const { status } = await fetch(BASE_URL + path);
  check("not served: " + path, status === 404, status);
}

console.log(failures ? `\n${failures} tests failed` : "\nAll tests passed");
process.exit(failures ? 1 : 0);
