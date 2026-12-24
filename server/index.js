/* Dombarbar: online server.
   It only relays each player's state to the other players. Matches are still computed by the
   host's phone (see game.js), so the server does not need to know the rules of the game.
   It only looks at whether a player is in a running match, to decide how long to keep a seat.

   From a client:  {key}                     introduction, must come first
                   {patch: {...}}            change my state; a null value removes the field
   To a client:    {welcome: id, players: [[id, state], ...]}   greeting and lobby contents
                   {player: id, patch: {...}}   part of player id's state changed
                   {player: id, state: {...}}   full state of player id
                   {left: id}                player id is gone
                   {resend: true}            please send your state again */
import { DurableObject } from "cloudflare:workers";

// Seen by the whole lobby
const PUBLIC_FIELDS = ["name", "look", "pen", "joinedAt", "hostSince", "readyFor"];
// Only for players in the same pen
const PEN_FIELDS = ["input", "penState"];

const MAX_MESSAGE_LENGTH = 4096;
const MAX_PLAYERS = 200;
const MAX_MESSAGES_PER_SECOND = 60;
const MAX_MESSAGE_BURST = MAX_MESSAGES_PER_SECOND * 2;
const MAX_CONNECTIONS_PER_IP = 40; // generous, because a mobile carrier can share one IP

const INTRODUCTION_TIMEOUT_MS = 5_000; // connections that do not introduce themselves are closed
const SILENCE_TIMEOUT_MS = 15_000; // a client in a match that is silent this long counts as gone
const SILENCE_SWEEP_INTERVAL_MS = 3_000;
const MATCH_SEAT_TIMEOUT_MS = 5_000; // how long a seat is kept after the connection drops
const PEN_SEAT_TIMEOUT_MS = 90_000;

const CLOSE_LEAVING = 4000;
const CLOSE_REPLACED = 4001;
const CLOSE_MISBEHAVING = 4002;
const CLOSE_LOBBY_FULL = 4003;
const CLOSE_NETWORK_FULL = 4004; // too many connections from one IP

function pickFields(state, fields) {
  const picked = {};
  for (const field of fields) {
    if (state[field] != null) picked[field] = state[field];
  }
  return picked;
}

/* A match needs its players, who send input, and its host, who may only be watching. */
function isInMatch({ input, penState }) {
  return input != null || (penState != null && penState.active === true);
}

function closeQuietly(ws, code, reason) {
  try {
    ws.close(code, reason);
  } catch {
    // already closed
  }
}

async function playerIdFromKey(key) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("dombarbar:" + key),
  );
  return [...new Uint8Array(digest)]
    .slice(0, 8)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/* One IPv6 network owns many addresses, so its /64 is what gets counted. */
function networkOf(ip) {
  if (!ip || !ip.includes(":")) return ip || "";
  const [head, tail] = ip.split("::");
  const headGroups = head ? head.split(":") : [];
  const tailGroups = tail ? tail.split(":") : [];
  if (tail !== undefined) {
    while (headGroups.length + tailGroups.length < 8) headGroups.push("0");
  }
  return [...headGroups, ...tailGroups]
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(":");
}

/* "null" and malformed origins count as a mismatch. */
function originMatchesHost(origin, host) {
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function createPlayer(ws, state, now) {
  return {
    ws, // null while disconnected
    state,
    messageAllowance: MAX_MESSAGE_BURST,
    allowanceUpdatedAt: now,
    lastHeardAt: now,
    leaveTimer: undefined,
  };
}

export class Lobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.players = new Map(); // id -> player
    this.lastSweepAt = 0;
    this.introductionTimers = new Map(); // ws -> timer
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));

    // Match state is lost when this object hibernates, so after waking up ask every client for it.
    for (const ws of ctx.getWebSockets()) {
      const attachment = ws.deserializeAttachment();
      if (attachment && attachment.id) {
        this.players.set(attachment.id, createPlayer(ws, attachment.state || {}, Date.now()));
        this.send(ws, { resend: true });
      } else {
        this.awaitIntroduction(ws);
      }
    }
  }

  async fetch(request) {
    const network = networkOf(request.headers.get("CF-Connecting-IP"));
    if (this.countOpenSockets() >= MAX_PLAYERS) {
      return this.refuse(CLOSE_LOBBY_FULL, "lobby is full");
    }
    if (network && this.countOpenSockets(network) >= MAX_CONNECTIONS_PER_IP) {
      return this.refuse(CLOSE_NETWORK_FULL, "too many connections");
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, network ? [network] : []);
    this.awaitIntroduction(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  /* Browsers hide the HTTP status of a failed WebSocket request from the page, so accept the
     connection and give the reason as a close code. */
  refuse(code, reason) {
    const [client, server] = Object.values(new WebSocketPair());
    // Not ctx.acceptWebSocket(): that would let the refused client into the lobby.
    server.accept();
    server.close(code, reason);
    return new Response(null, { status: 101, webSocket: client });
  }

  countOpenSockets(tag) {
    return this.ctx.getWebSockets(tag).filter((ws) => ws.readyState === WebSocket.OPEN).length;
  }

  awaitIntroduction(ws) {
    const timer = setTimeout(() => {
      this.introductionTimers.delete(ws);
      closeQuietly(ws, CLOSE_MISBEHAVING, "no introduction");
    }, INTRODUCTION_TIMEOUT_MS);
    this.introductionTimers.set(ws, timer);
  }

  // A pending timer keeps the server from hibernating, so cancel it as soon as it is not needed.
  cancelIntroductionTimer(ws) {
    clearTimeout(this.introductionTimers.get(ws));
    this.introductionTimers.delete(ws);
  }

  send(ws, message) {
    try {
      ws.send(typeof message === "string" ? message : JSON.stringify(message));
    } catch {
      // already closed
    }
  }

  async webSocketMessage(ws, text) {
    let message = null;
    if (typeof text === "string" && text.length <= MAX_MESSAGE_LENGTH) {
      try {
        message = JSON.parse(text);
      } catch {
        // not JSON
      }
    }
    if (!message || typeof message !== "object") {
      return ws.close(CLOSE_MISBEHAVING, "unknown message");
    }
    const attachment = ws.deserializeAttachment();
    if (!attachment) return this.introduce(ws, message);
    const player = this.players.get(attachment.id);
    if (!player || player.ws !== ws) return;

    const now = Date.now();
    const refill = ((now - player.allowanceUpdatedAt) * MAX_MESSAGES_PER_SECOND) / 1000;
    player.messageAllowance = Math.min(MAX_MESSAGE_BURST, player.messageAllowance + refill);
    player.allowanceUpdatedAt = now;
    player.lastHeardAt = now;
    player.messageAllowance--;
    if (player.messageAllowance < 0) return ws.close(CLOSE_MISBEHAVING, "too many messages");

    const { patch } = message;
    if (patch && typeof patch === "object" && !Array.isArray(patch)) {
      this.applyPatch(attachment.id, player, patch);
    }
    if (now - this.lastSweepAt > SILENCE_SWEEP_INTERVAL_MS) {
      this.lastSweepAt = now;
      this.removeSilentPlayers(now);
    }
  }

  async introduce(ws, message) {
    if (typeof message.key !== "string" || !/^[a-f0-9]{32}$/.test(message.key)) {
      return ws.close(CLOSE_MISBEHAVING, "invalid key");
    }
    this.cancelIntroductionTimer(ws);
    const id = await playerIdFromKey(message.key);
    const previous = this.players.get(id);
    if (previous) {
      clearTimeout(previous.leaveTimer);
      if (previous.ws && previous.ws !== ws) {
        previous.ws.serializeAttachment(null);
        closeQuietly(previous.ws, CLOSE_REPLACED, "opened elsewhere");
      }
    }
    const player = createPlayer(ws, previous ? previous.state : {}, Date.now());
    this.players.set(id, player);
    this.saveAttachment(id, player);

    const others = [...this.players].filter(([otherId]) => otherId !== id);
    this.send(ws, {
      welcome: id,
      players: others.map(([otherId, other]) => [otherId, this.visibleState(other, player)]),
    });
    this.broadcastFullState(id, player);
  }

  /* Attachments survive hibernation; only public fields are worth keeping there. */
  saveAttachment(id, player) {
    player.ws.serializeAttachment({ id, state: pickFields(player.state, PUBLIC_FIELDS) });
  }

  inSamePen(a, b) {
    return a.state.pen != null && a.state.pen === b.state.pen;
  }

  visibleState(player, viewer) {
    const fields = this.inSamePen(player, viewer)
      ? [...PUBLIC_FIELDS, ...PEN_FIELDS]
      : PUBLIC_FIELDS;
    return pickFields(player.state, fields);
  }

  /* createMessage(viewer) may return a falsy value to skip that viewer. */
  broadcast(exceptId, createMessage) {
    for (const [id, viewer] of this.players) {
      if (id === exceptId || !viewer.ws) continue;
      const message = createMessage(viewer);
      if (message) this.send(viewer.ws, message);
    }
  }

  broadcastFullState(id, player) {
    this.broadcast(id, (viewer) => ({ player: id, state: this.visibleState(player, viewer) }));
  }

  applyPatch(id, player, patch) {
    const previousPen = player.state.pen;
    const publicPatch = {};
    const penPatch = {};
    for (const field of PUBLIC_FIELDS) {
      if (field in patch) publicPatch[field] = patch[field];
    }
    for (const field of PEN_FIELDS) {
      if (field in patch) penPatch[field] = patch[field];
    }
    const fullPatch = { ...publicPatch, ...penPatch };
    const hasPublicChange = Object.keys(publicPatch).length > 0;

    const nextState = { ...player.state };
    for (const [field, value] of Object.entries(fullPatch)) {
      if (value === null) delete nextState[field];
      else nextState[field] = value;
    }
    if (JSON.stringify(nextState).length > MAX_MESSAGE_LENGTH) return;
    player.state = nextState;
    if (hasPublicChange) this.saveAttachment(id, player);

    if (previousPen !== nextState.pen) {
      this.exchangeFullStates(id, player, previousPen);
      return;
    }
    const lobbyMessage = hasPublicChange ? JSON.stringify({ player: id, patch: publicPatch }) : "";
    const penMessage = JSON.stringify({ player: id, patch: fullPatch });
    this.broadcast(id, (viewer) => (this.inSamePen(player, viewer) ? penMessage : lobbyMessage));
  }

  /* Moving to another pen changes what both sides may see. */
  exchangeFullStates(id, player, previousPen) {
    this.broadcastFullState(id, player);
    for (const [otherId, other] of this.players) {
      if (otherId === id) continue;
      if (other.state.pen !== player.state.pen && other.state.pen !== previousPen) continue;
      this.send(player.ws, { player: otherId, state: this.visibleState(other, player) });
    }
  }

  removePlayer(id) {
    const player = this.players.get(id);
    if (!player) return;
    clearTimeout(player.leaveTimer);
    this.players.delete(id);
    this.broadcast(id, () => ({ left: id }));
  }

  /* Dropped without saying goodbye: keep the seat for a while, for example while the player
     switches to WhatsApp. */
  handleDisconnect(ws, code) {
    this.cancelIntroductionTimer(ws);
    const attachment = ws.deserializeAttachment();
    if (!attachment) return;
    const { id } = attachment;
    const player = this.players.get(id);
    if (!player || player.ws !== ws) return;
    if (code === CLOSE_LEAVING || code === CLOSE_MISBEHAVING || player.state.pen == null) {
      return this.removePlayer(id);
    }
    player.ws = null;
    player.leaveTimer = setTimeout(
      () => this.removePlayer(id),
      isInMatch(player.state) ? MATCH_SEAT_TIMEOUT_MS : PEN_SEAT_TIMEOUT_MS,
    );
  }

  async webSocketClose(ws, code) {
    this.handleDisconnect(ws, code);
    closeQuietly(ws, 1000);
  }

  async webSocketError(ws) {
    this.handleDisconnect(ws, 1006);
  }

  removeSilentPlayers(now) {
    for (const [id, player] of this.players) {
      const { ws } = player;
      if (!ws || !isInMatch(player.state)) continue;
      const lastPing = this.ctx.getWebSocketAutoResponseTimestamp(ws);
      const lastHeardAt = Math.max(player.lastHeardAt, lastPing ? lastPing.getTime() : 0);
      if (now - lastHeardAt <= SILENCE_TIMEOUT_MS) continue;
      this.removePlayer(id);
      ws.serializeAttachment(null);
      closeQuietly(ws, 1001, "silent for too long");
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/ws") return env.ASSETS.fetch(request);
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket required", { status: 426 });
    }
    const origin = request.headers.get("Origin"); // other sites may not use this server
    if (origin && !originMatchesHost(origin, url.host)) {
      return new Response("Origin not allowed", { status: 403 });
    }
    const lobbyId = env.LOBBY.idFromName("lobby");
    return env.LOBBY.get(lobbyId, { locationHint: "apac-se" }).fetch(request);
  },
};
