/* Dombarbar: connection to our own online server (server/index.js).
   It has the same shape as Claude's "room", so game.js does not need to know the difference:
   presence(patch), onPeers(fn, onFail), plus isConnected().
   open() rejects with a reason when the server cannot be used: "replaced", "lobby-full",
   "network-full" or "unreachable". onFail gets the same reasons. */
(function (root) {
  "use strict";

  const SEND_INTERVAL_MS = 33;
  const PING_INTERVAL_MS = 5000;
  const SILENCE_TIMEOUT_MS = 9000;
  const ALONE_TIMEOUT_MS = 4000; // disconnected this long: treat everyone else as gone
  const MAX_FIRST_ATTEMPTS = 4;
  const CLOSE_LEAVING = 4000;
  const CLOSE_REPLACED = 4001;
  // Refusals that may pass, so they are retried before giving up.
  const REFUSAL_REASONS = { 4003: "lobby-full", 4004: "network-full" };
  const KEY_STORAGE = "dombarbar-key";

  // Every field the server keeps, set to null so that stale ones are removed on (re)connect.
  const EMPTY_PRESENCE = {
    name: null,
    look: null,
    pen: null,
    joinedAt: null,
    hostSince: null,
    readyFor: null,
    input: null,
    penState: null,
  };

  /* Stays the same when the page reloads, but differs between tabs. */
  function getTabKey() {
    try {
      const savedKey = sessionStorage.getItem(KEY_STORAGE);
      if (/^[a-f0-9]{32}$/.test(savedKey)) return savedKey;
    } catch (e) {
      // storage is blocked
    }
    const key = [...crypto.getRandomValues(new Uint8Array(16))]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    try {
      sessionStorage.setItem(KEY_STORAGE, key);
    } catch (e) {
      // storage is blocked
    }
    return key;
  }

  function applyPatch(target, patch) {
    for (const field in patch) {
      if (patch[field] === null) delete target[field];
      else target[field] = patch[field];
    }
  }

  function open(url) {
    const key = getTabKey();
    const otherPeers = new Map();
    const listeners = [];

    let ws = null;
    let isReady = false; // welcomed by the server
    let wasEverReady = false;
    let isFinished = false; // gave up for good
    let attempts = 0;
    let reconnectTimer = 0;
    let unansweredPingAt = 0; // when we sent a ping that nothing has followed yet, or 0
    let disconnectedAt = 0;

    let myId = "";
    let myPeer = null;
    let myPresence = {};
    let pendingPatch = {};
    let lastSentAt = 0;
    let sendTimer = 0;

    let notifyFrame = 0;
    let pendingOpen = null; // {resolve, reject} until the promise returned by open() settles

    function createPeer(id, presence) {
      return {
        peer: id,
        by: null,
        isMe: id === myId,
        sameTab: id === myId,
        kind: "viewer",
        guest: false,
        presence,
      };
    }

    function notifyListeners() {
      if (notifyFrame) return;
      notifyFrame = requestAnimationFrame(() => {
        notifyFrame = 0;
        const peers = myPeer ? [myPeer, ...otherPeers.values()] : [];
        listeners.forEach((listener) => listener.fn({ peers }));
      });
    }

    function send(message) {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(typeof message === "string" ? message : JSON.stringify(message));
    }

    function flushPatch() {
      clearTimeout(sendTimer);
      sendTimer = 0;
      if (!isReady || !Object.keys(pendingPatch).length) return;
      const wait = SEND_INTERVAL_MS - (performance.now() - lastSentAt);
      if (wait > 1) {
        sendTimer = setTimeout(flushPatch, wait);
        return;
      }
      lastSentAt = performance.now();
      send({ patch: pendingPatch });
      pendingPatch = {};
    }

    function handleWelcome(message) {
      myId = message.welcome;
      isReady = true;
      wasEverReady = true;
      attempts = 0;
      disconnectedAt = 0;
      myPeer = createPeer(myId, { ...myPresence });
      otherPeers.clear();
      message.players.forEach(([id, state]) => otherPeers.set(id, createPeer(id, state)));
      pendingPatch = { ...EMPTY_PRESENCE, ...myPresence };
      flushPatch();
    }

    function handleMessage(e) {
      unansweredPingAt = 0;
      if (e.data === "pong") return;
      let message;
      try {
        message = JSON.parse(e.data);
      } catch (error) {
        return;
      }

      if (message.welcome) {
        handleWelcome(message);
      } else if (message.left) {
        otherPeers.delete(message.left);
      } else if (message.resend) {
        pendingPatch = { ...myPresence };
        flushPatch();
        return;
      } else if (message.player && message.state) {
        otherPeers.set(message.player, createPeer(message.player, message.state));
      } else if (message.player && message.patch) {
        const known = otherPeers.get(message.player);
        const presence = { ...(known ? known.presence : {}) };
        applyPatch(presence, message.patch);
        otherPeers.set(message.player, createPeer(message.player, presence));
      }
      notifyListeners();
    }

    function connect() {
      clearTimeout(reconnectTimer);
      if (isFinished || (ws && ws.readyState < WebSocket.CLOSING)) return;
      let socket;
      try {
        socket = new WebSocket(url);
      } catch (e) {
        return fail("unreachable");
      }
      ws = socket;
      unansweredPingAt = 0;
      // Events from a socket that has been replaced are ignored.
      socket.onopen = () => {
        if (socket === ws) send({ key });
      };
      socket.onmessage = (e) => {
        if (socket === ws) handleMessage(e);
      };
      socket.onclose = (e) => {
        if (socket !== ws) return;
        if (isReady) disconnectedAt = Date.now();
        isReady = false;
        ws = null;
        if (e.code === CLOSE_REPLACED) fail("replaced");
        else scheduleReconnect(REFUSAL_REASONS[e.code]);
      };
    }

    function scheduleReconnect(reason = "unreachable") {
      attempts++;
      if (!wasEverReady && attempts > MAX_FIRST_ATTEMPTS) return fail(reason);
      reconnectTimer = setTimeout(connect, Math.min(8000, 400 * 2 ** (attempts - 1)));
    }

    function fail(reason) {
      isFinished = true;
      myPeer = null;
      otherPeers.clear();
      listeners.splice(0).forEach((listener) => listener.onFail && listener.onFail(reason));
      if (pendingOpen) pendingOpen.reject(new Error(reason));
      pendingOpen = null;
    }

    function dropSilentSocket() {
      const socket = ws;
      ws = null;
      isReady = false;
      disconnectedAt = Date.now();
      try {
        socket.close();
      } catch (e) {
        // already closed
      }
      scheduleReconnect();
    }

    setInterval(() => {
      if (isReady) {
        // Background tabs run this only once per minute, so count from the ping, not the last run.
        if (unansweredPingAt && Date.now() - unansweredPingAt > SILENCE_TIMEOUT_MS) {
          dropSilentSocket();
          return;
        }
        send("ping");
        unansweredPingAt = unansweredPingAt || Date.now();
        return;
      }
      const isAlone = disconnectedAt && Date.now() - disconnectedAt > ALONE_TIMEOUT_MS;
      if (isAlone && otherPeers.size) {
        otherPeers.clear();
        notifyListeners();
      }
    }, PING_INTERVAL_MS / 2);

    function reconnectNow() {
      if (document.hidden || isReady || isFinished || !wasEverReady) return;
      attempts = 0;
      connect();
    }
    document.addEventListener("visibilitychange", reconnectNow);
    addEventListener("online", reconnectNow);
    addEventListener("pagehide", (e) => {
      if (!e.persisted && ws) ws.close(CLOSE_LEAVING);
    });

    const room = {
      presence(patch) {
        applyPatch(myPresence, patch);
        Object.assign(pendingPatch, patch);
        if (myPeer) {
          myPeer = createPeer(myId, { ...myPresence });
          notifyListeners();
        }
        flushPatch();
        return Promise.resolve();
      },
      onPeers(fn, onFail) {
        const listener = { fn, onFail };
        listeners.push(listener);
        notifyListeners();
        return () => {
          const index = listeners.indexOf(listener);
          if (index >= 0) listeners.splice(index, 1);
        };
      },
      isConnected: () => isReady,
      // only used by tests
      disconnect() {
        if (ws) ws.close();
      },
    };

    return new Promise((resolve, reject) => {
      pendingOpen = { resolve, reject };
      connect();
      const readyCheck = setInterval(() => {
        if (isReady && pendingOpen) {
          pendingOpen.resolve(room);
          pendingOpen = null;
        }
        if (!pendingOpen) clearInterval(readyCheck);
      }, 50);
    });
  }

  root.Connection = { open };
})(self);
