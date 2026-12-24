"""Three "phones" play online; with the mock room, network delay is simulated.

Run: python3 tests/online.py [delay_ms]                 mock network
     python3 tests/online.py http://127.0.0.1:8787      real server (npm run dev)
Screenshots are written to tests/output/.
"""

import pathlib
import sys
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "tests" / "output"
OUTPUT.mkdir(exist_ok=True)

ARGUMENT = sys.argv[1] if len(sys.argv) > 1 else "90"
SERVER = ARGUMENT.rstrip("/") if ARGUMENT.startswith("http") else None
DELAY_MS = 0 if SERVER else int(ARGUMENT)
STATIC_PORT = 8123
PAGE_URL = (SERVER or f"http://127.0.0.1:{STATIC_PORT}") + "/index.html"
MATCH_TIMEOUT_SECONDS = 240


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


# Stands in for Claude's room: every tab is a peer, connected through a BroadcastChannel.
MOCK_ROOM = """
(() => {
  const DELAY_MS = %d;
  const myId = Math.random().toString(36).slice(2, 12);
  const channel = new BroadcastChannel("dombarbar-mock");
  const listeners = [];
  const peers = new Map();
  const lastPacketNo = {};
  let myPresence = {};
  let isDirty = false;

  const createPeer = (id, presence) =>
    Object.freeze({
      peer: id,
      by: null,
      isMe: id === myId,
      sameTab: id === myId,
      kind: "viewer",
      guest: false,
      presence: Object.freeze(presence),
      updatedAt: Date.now(),
    });
  const notify = () => {
    const snapshot = Object.freeze([...peers.values()]);
    requestAnimationFrame(() =>
      listeners.forEach((fn) => fn({ peers: snapshot, joined: [], left: [], updated: [] })),
    );
  };
  peers.set(myId, createPeer(myId, {}));

  window.__packetCount = 0;
  window.__largestPacket = 0;
  setInterval(() => {
    if (!isDirty) return;
    isDirty = false;
    const json = JSON.stringify(myPresence);
    window.__packetCount++;
    window.__largestPacket = Math.max(window.__largestPacket, json.length);
    const packet = { id: myId, json, packetNo: window.__packetCount };
    const delay = DELAY_MS * (0.7 + Math.random() * 0.6);
    setTimeout(() => channel.postMessage(packet), delay);
  }, 33);
  setInterval(() => (isDirty = true), 1000);

  channel.onmessage = (e) => {
    const message = e.data;
    if (message.leftId) {
      peers.delete(message.leftId);
      return notify();
    }
    if (message.packetNo < (lastPacketNo[message.id] || 0)) return;
    lastPacketNo[message.id] = message.packetNo;
    peers.set(message.id, createPeer(message.id, JSON.parse(message.json)));
    notify();
  };
  addEventListener("pagehide", () => channel.postMessage({ leftId: myId }));

  const room = {
    presence(patch) {
      for (const field in patch) {
        if (patch[field] === null) delete myPresence[field];
        else myPresence[field] = patch[field];
      }
      myPresence = JSON.parse(JSON.stringify(myPresence));
      peers.set(myId, createPeer(myId, JSON.parse(JSON.stringify(myPresence))));
      isDirty = true;
      notify();
      return Promise.resolve();
    },
    onPeers(fn) {
      listeners.push(fn);
      notify();
      return () => {};
    },
  };
  window.claude = { use: async (name) => (name === "room" ? room : null) };
})();
""" % DELAY_MS

# Plays this phone's ram by writing the computer's input into the first player's controls.
BOT = """
(difficulty) => {
  const { game, controls, net } = __game;
  const memory = {};
  setInterval(() => {
    if (!game.match || game.screen !== "match" || net.role < 0) return;
    memory.input = controls[0].input;
    Sim.computerInput(game.match, net.role, difficulty, memory);
  }, 16);
}
"""

MATCH_SNAPSHOT = """
(() => {
  const match = __game.game.match;
  if (!match) return null;
  const hp = match.rams.map((ram) => Math.round(ram.hp));
  return { phase: match.phase, tick: match.tick, hp };
})()
"""

PEN_SNAPSHOT = """
[
  __game.game.screen,
  document.getElementById("pen-status").textContent,
  [...document.querySelectorAll("#queue .card")].map((card) => card.textContent),
]
"""

HOST_SNAPSHOT = """
[
  __game.game.screen,
  __game.net.hostSince != null,
  document.getElementById("pen-status").textContent,
]
"""

MY_OFFSETS = "__game.net.peers.find((peer) => peer.isMe)?.presence.penState?.offsets"


def evaluate_all(pages, expression):
    return [page.evaluate(expression) for page in pages]


def screenshot(page, name):
    page.screenshot(path=str(OUTPUT / name))


def open_phone(context, name, ram):
    """Open the game and fill in the select screen, without confirming it."""
    page = context.new_page()
    page.on("pageerror", lambda error: print("ERROR", name, error.stack))
    page.goto(PAGE_URL)
    page.wait_for_timeout(600)
    page.click("#online-button")
    page.click(f'#ram-list [data-ram="{ram}"]')
    page.fill("#player-name", name)
    page.wait_for_timeout(100)
    return page


def watch_match(host, guest, spectator):
    """Compare what the host and the guest see until the host is back in the pen."""
    phones = (host, guest, spectator)
    started_at = time.time()
    differences = []  # (hp difference, tick difference)
    has_screenshots = False
    while time.time() - started_at < MATCH_TIMEOUT_SECONDS:
        host.wait_for_timeout(250)
        host_match, guest_match, _ = evaluate_all(phones, MATCH_SNAPSHOT)
        if host_match and host_match["phase"] == "fight":
            if guest_match:
                hp_difference = sum(
                    abs(host_hp - guest_hp)
                    for host_hp, guest_hp in zip(host_match["hp"], guest_match["hp"])
                )
                differences.append((hp_difference, guest_match["tick"] - host_match["tick"]))
            if not has_screenshots and host_match["hp"][0] < 80:
                has_screenshots = True
                for i, page in enumerate(phones):
                    screenshot(page, f"n{4 + i}.png")
        if host.evaluate("__game.game.screen") == "pen":
            break

    count = max(1, len(differences))
    print("duration", round(time.time() - started_at))
    print("sample (hp, tick) differences", differences[:12])
    print("average tick difference", sum(ticks for _, ticks in differences) / count)
    print("average hp difference", sum(hp for hp, _ in differences) / count)


def run(context):
    host = open_phone(context, "Asep", 0)
    host.click("#select-confirm-button")
    host.wait_for_timeout(300)
    host.click("#create-pen-button")
    host.wait_for_timeout(500)
    screenshot(host, "n1.png")
    # On a real server, pens from an earlier test run can still be listed.
    pen_card = f'#pen-list button:has-text("{host.evaluate("__game.net.pen")}")'

    guest = open_phone(context, "Neng", 3)
    guest.click("#select-confirm-button")
    guest.wait_for_timeout(700)
    screenshot(guest, "n2.png")
    guest.click(pen_card)
    guest.wait_for_timeout(500)

    spectator = open_phone(context, "Ujang", 5)
    spectator.click("#select-confirm-button")
    spectator.wait_for_timeout(500)
    spectator.click(pen_card)
    spectator.wait_for_timeout(600)

    guest.click("#ready-button")
    guest.wait_for_timeout(500)
    screenshot(guest, "n3.png")
    host.bring_to_front()
    host.click("#ready-button")
    host.wait_for_timeout(800)
    phones = (host, guest, spectator)
    print("screens", evaluate_all(phones, "__game.game.screen"))
    print("roles", evaluate_all(phones, "__game.net.role"))

    host.evaluate(BOT, 1)
    guest.evaluate(BOT, 1)
    watch_match(host, guest, spectator)
    host.wait_for_timeout(700)
    print("pens", evaluate_all(phones, PEN_SNAPSHOT))
    print("largest packets", evaluate_all(phones, "window.__largestPacket"))
    print("offsets", host.evaluate(MY_OFFSETS))
    screenshot(host, "n7.png")

    # The host leaves: another player takes over the pen.
    host.close()
    guest.bring_to_front()
    guest.wait_for_timeout(8500)
    remaining = (guest, spectator)
    print("after the host left", evaluate_all(remaining, HOST_SNAPSHOT))
    for page in remaining:
        page.bring_to_front()
        page.click("#ready-button")
        page.wait_for_timeout(500)
    print("new match", evaluate_all(remaining, "[__game.game.screen, __game.net.role]"))


def main():
    handler = partial(QuietHandler, directory=str(ROOT))
    static_server = ThreadingHTTPServer(("127.0.0.1", STATIC_PORT), handler)
    threading.Thread(target=static_server.serve_forever, daemon=True).start()

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        context = browser.new_context(viewport={"width": 390, "height": 720})
        if not SERVER:
            context.add_init_script(MOCK_ROOM)
        run(context)
        browser.close()


if __name__ == "__main__":
    main()
