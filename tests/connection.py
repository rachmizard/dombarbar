"""Tests invite links and dropped connections during a match, against the real server.

Run `npm run dev` first, then: python3 tests/connection.py [address]
Screenshots are written to tests/output/.
"""

import pathlib
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

BASE_URL = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787").rstrip("/") + "/"
STATIC_PORT = 8124
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "tests" / "output"
OUTPUT.mkdir(exist_ok=True)

SCREEN = "__game.game.screen"

# Plays this phone's ram by writing the computer's input into the first player's controls.
BOT = """
() => {
  const { game, controls, net } = __game;
  const memory = {};
  setInterval(() => {
    if (!game.match || game.screen !== "match" || net.role < 0) return;
    memory.input = controls[0].input;
    Sim.computerInput(game.match, net.role, 1, memory);
  }, 16);
}
"""

COUNT_SENT_MESSAGES = """
(() => {
  const originalSend = WebSocket.prototype.send;
  window.__sentCount = 0;
  WebSocket.prototype.send = function (data) {
    if (data !== "ping") window.__sentCount++;
    return originalSend.call(this, data);
  };
})();
"""

# Opens connections that introduce themselves, so the server keeps them.
OPEN_CONNECTIONS = """
(count) => {
  const url = location.origin.replace(/^http/, "ws") + "/ws";
  window.__crowd = Array.from({ length: count }, () => {
    const ws = new WebSocket(url);
    const bytes = [...crypto.getRandomValues(new Uint8Array(16))];
    const key = bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");
    ws.onopen = () => ws.send(JSON.stringify({ key }));
    return ws;
  });
}
"""

MATCH_SNAPSHOT = """
(() => {
  const { game, net } = __game;
  return game.match && { screen: game.screen, matchNo: net.matchNo, tick: game.match.tick };
})()
"""

failures = 0


def check(name, passed, details=""):
    global failures
    if passed:
        print("pass  " + name)
        return
    failures += 1
    print(f"FAIL  {name}  {details}")


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def screenshot(page, name):
    page.screenshot(path=str(OUTPUT / name))


def open_phone(context, url):
    page = context.new_page()
    page.on("pageerror", lambda error: check("no page errors", False, str(error)))
    page.goto(url)
    page.wait_for_timeout(700)
    return page


def go_online(page, name):
    page.click("#online-button")
    page.fill("#player-name", name)
    page.click("#select-confirm-button")


def check_invite_link(context):
    """The host invites a guest by link; returns both, inside the same pen."""
    host = open_phone(context, BASE_URL)
    go_online(host, "Asep")
    host.click("#create-pen-button")
    host.wait_for_timeout(500)
    host.click("#invite-button")
    host.wait_for_timeout(200)
    link = host.evaluate("navigator.clipboard.readText()")
    screenshot(host, "u1.png")
    pen = host.evaluate("__game.net.pen")
    expected_link = BASE_URL + "#" + pen.lower().replace(" ", "-")
    check("the invite button copies the pen link", link == expected_link, link)

    guest = open_phone(context, link)
    check("the link opens the select screen", guest.evaluate(SCREEN) == "select")
    guest.click('#ram-list [data-ram="3"]')
    guest.fill("#player-name", "Neng")
    guest.click("#select-confirm-button")
    guest.wait_for_timeout(700)
    location = guest.evaluate("[__game.game.screen, __game.net.pen]")
    check("the guest goes straight into the pen", location == ["pen", pen], location)
    screenshot(guest, "u2.png")
    return host, guest


def check_short_disconnects(host, guest):
    guest.click("#ready-button")
    host.bring_to_front()
    host.wait_for_timeout(300)
    host.click("#ready-button")
    host.wait_for_timeout(2800)
    phones = (host, guest)
    screens = [page.evaluate(SCREEN) for page in phones]
    check("the match starts", screens == ["match", "match"], screens)
    for page in phones:
        page.evaluate(BOT)
    host.wait_for_timeout(3000)

    for name, page in (("guest", guest), ("host", host)):
        match_no = page.evaluate("__game.net.matchNo")
        page.evaluate("__game.net.room.disconnect()")
        page.wait_for_timeout(100)
        still_connected = page.evaluate("__game.net.room.isConnected()")
        page.wait_for_timeout(2500)
        snapshots = [phone.evaluate(MATCH_SNAPSHOT) for phone in phones]
        same_match = all(
            snapshot and snapshot["screen"] == "match" and snapshot["matchNo"] == match_no
            for snapshot in snapshots
        )
        in_sync = same_match and abs(snapshots[0]["tick"] - snapshots[1]["tick"]) < 60
        check(
            f"short {name} disconnect: the same match continues",
            not still_connected and in_sync,
            [still_connected, snapshots],
        )


def measure_message_rate(host, guest):
    seconds = 10
    for page in (host, guest):
        page.evaluate("window.__sentCount = 0")
    host.wait_for_timeout(seconds * 1000)
    host_rate = host.evaluate("__sentCount") / seconds
    guest_rate = guest.evaluate("__sentCount") / seconds
    print("messages per second: host", host_rate, "guest", guest_rate)


def check_opponent_leaving(host, guest):
    guest.close()
    host.wait_for_timeout(6500)
    screen = host.evaluate(SCREEN)
    check("the opponent leaves: back to the pen", screen == "pen", screen)


def open_waiting_host_pen(context):
    """A host who waits in the queue while the other two are up next."""
    host = open_phone(context, BASE_URL)
    go_online(host, "Host")
    host.click("#create-pen-button")
    host.wait_for_timeout(400)
    host.click("#invite-button")
    link = host.evaluate("navigator.clipboard.readText()")
    players = []
    for name in ("B", "C"):
        page = open_phone(context, link)
        page.click("#select-confirm-button")
        page.wait_for_timeout(500)
        players.append(page)
    host.evaluate("(({ queue }) => queue.push(queue.shift()))(__game.net.hosted)")
    host.wait_for_timeout(400)
    return host, players


def check_host_changing_ram(host, players):
    """The host keeps running the match of others while choosing another ram."""
    host.click("#change-ram-button")
    for page in players:
        page.click("#ready-button")
    host.wait_for_timeout(1500)
    ticks = [page.evaluate("__game.net.penState?.match?.tick") for page in players]
    host.wait_for_timeout(1500)
    later_ticks = [page.evaluate("__game.net.penState?.match?.tick") for page in players]
    advanced = all((later or 0) - (tick or 0) > 45 for tick, later in zip(ticks, later_ticks))
    check("the match runs while the waiting host changes ram", advanced, [ticks, later_ticks])
    check("the host is not interrupted", host.evaluate(SCREEN) == "select", host.evaluate(SCREEN))
    host.click("#select-confirm-button")
    host.wait_for_timeout(500)
    view = host.evaluate("[__game.game.screen, __game.net.role]")
    check("the host watches the match afterwards", view == ["match", -1], view)


def check_spectating_host_lost(host, players):
    """A host who only watches loses the connection for good: a player takes over."""
    host.evaluate('''() => {
      window.WebSocket = function () { return { readyState: 0, close() {} }; };
      __game.net.room.disconnect();
    }''')
    players[0].wait_for_timeout(14000)
    hosting = [page.evaluate("!!__game.net.hosted") for page in players]
    screens = [page.evaluate(SCREEN) for page in players]
    check("a lost spectating host is replaced", hosting.count(True) == 1, hosting)
    check("the players are back in the pen", screens == ["pen", "pen"], screens)


def check_replaced_tab(context):
    """The same session opened in another tab stops the old tab, which tells the player."""
    old_tab = open_phone(context, BASE_URL)
    go_online(old_tab, "E")
    old_tab.wait_for_timeout(400)
    key = old_tab.evaluate("sessionStorage.getItem('dombarbar-key')")
    new_tab = context.new_page()
    new_tab.add_init_script(f"sessionStorage.setItem('dombarbar-key', '{key}')")
    new_tab.goto(BASE_URL)
    new_tab.wait_for_timeout(1200)
    old_tab.bring_to_front()
    old_tab.wait_for_timeout(500)
    status = old_tab.inner_text("#online-status")
    check("opened in another tab: the old tab says so", "tab lain" in status, status)


def check_crowded_network(context):
    """The server refuses more connections from one IP, and the player is told why."""
    crowd = context.new_page()
    crowd.goto(BASE_URL)
    crowd.evaluate(OPEN_CONNECTIONS, 45)
    crowd.wait_for_function("__crowd.every((ws) => ws.readyState !== WebSocket.CONNECTING)")
    page = open_phone(context, BASE_URL)
    go_online(page, "F")
    page.wait_for_timeout(9000)
    status = page.inner_text("#online-status")
    check("too many players on one network: a clear message", "jaringan ini" in status, status)
    crowd.close()


def check_static_hosting(context):
    """Static hosting without a server, for example GitHub Pages."""
    handler = partial(QuietHandler, directory=str(ROOT))
    static_server = ThreadingHTTPServer(("127.0.0.1", STATIC_PORT), handler)
    threading.Thread(target=static_server.serve_forever, daemon=True).start()
    page = context.new_page()
    page.goto(f"http://127.0.0.1:{STATIC_PORT}/")
    go_online(page, "X")
    page.wait_for_timeout(9000)
    status = page.inner_text("#online-status")
    check("without a server: a clear message", "tidak ditemukan" in status, status)


def main():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        context = browser.new_context(viewport={"width": 390, "height": 720})
        context.grant_permissions(["clipboard-read", "clipboard-write"])
        context.add_init_script(COUNT_SENT_MESSAGES)

        host, guest = check_invite_link(context)
        check_short_disconnects(host, guest)
        measure_message_rate(host, guest)
        check_opponent_leaving(host, guest)
        waiting_host, players = open_waiting_host_pen(context)
        check_host_changing_ram(waiting_host, players)
        check_spectating_host_lost(waiting_host, players)
        check_replaced_tab(context)
        check_crowded_network(context)
        check_static_hosting(context)
        browser.close()

    print(f"\n{failures} tests failed" if failures else "\nAll tests passed")
    sys.exit(bool(failures))


if __name__ == "__main__":
    main()
