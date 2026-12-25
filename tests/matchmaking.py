"""Tests the player count and the random opponent search, against the real server.

Run `npm run dev` first, then: python3 tests/matchmaking.py [address]
Nobody else may be in the lobby. Screenshots are written to tests/output/.
"""

import sys

import connection as helpers
from connection import BASE_URL, SCREEN, check, go_online, open_phone, screenshot
from playwright.sync_api import sync_playwright

IS_PLAYING = "__game.game.screen === 'match' && __game.net.role >= 0"

# Somebody who is alone in a pen and ready, but whose phone does not respond.
ADD_ABSENT_PLAYER = """
(pen) => {
  const ws = new WebSocket(location.origin.replace(/^http/, "ws") + "/ws");
  const now = Date.now();
  const patch = { name: "Hilang", pen, joinedAt: now, hostSince: now, readyFor: 1 };
  addEventListener("pagehide", () => ws.close(4000)); // gives up the seat right away
  ws.onopen = () => {
    ws.send(JSON.stringify({ key: "ab".repeat(16) }));
    ws.send(JSON.stringify({ patch }));
  };
}
"""

# Delays everything this phone hears from the server.
SLOW_CONNECTION = """
(() => {
  const { get, set } = Object.getOwnPropertyDescriptor(WebSocket.prototype, "onmessage");
  Object.defineProperty(WebSocket.prototype, "onmessage", {
    get,
    set(handler) {
      set.call(this, (e) => setTimeout(() => handler(e), 200));
    },
  });
})();
"""

# Browsers run the timers of a background tab about once per minute: here the clock skips a minute
# before every run, so that the test does not have to wait for it.
BACKGROUND_TIMERS = """
(() => {
  const { now } = Date;
  const originalSetInterval = window.setInterval;
  let skippedMs = 0;
  Date.now = () => now() + skippedMs;
  window.setInterval = (fn, ms) =>
    originalSetInterval(() => {
      if (ms >= 1000) skippedMs += 60_000;
      fn();
    }, ms);
})();
"""


def open_lobby(context, *names):
    phones = [open_phone(context, BASE_URL) for _ in names]
    for phone, name in zip(phones, names):
        go_online(phone, name)
        phone.wait_for_selector("#random-opponent-button:enabled")
    return phones


def search(phone):
    # does not wait for the click to finish, so that several phones can search at once
    phone.evaluate("document.getElementById('random-opponent-button').click()")


def is_true_soon(phone, expression, seconds=5):
    try:
        phone.wait_for_function(expression, timeout=seconds * 1000)
        return True
    except Exception:
        return False


def describe(phones):
    return [phone.evaluate(f"[{SCREEN}, __game.net.pen, __game.net.role]") for phone in phones]


def close(phones):
    for phone in phones:
        phone.goto("about:blank")  # leaving the page tells the server, closing it may not
        phone.close()


def shows_player_count(phone, count, seconds=5):
    expression = f"document.getElementById('player-count').innerText === '{count} pemain'"
    return is_true_soon(phone, expression, seconds)


def check_player_count(context):
    (first,) = open_lobby(context, "A")
    check("alone in the lobby: one player", shows_player_count(first, 1))
    (second,) = open_lobby(context, "B")
    on_menu = open_phone(context, BASE_URL)
    counted = [shows_player_count(phone, 3) for phone in (first, second)]
    check("everyone who has the game open is counted", all(counted), counted)
    second.click("#create-pen-button")
    first.wait_for_selector("#pen-list .card")
    check("a player in a pen still counts", shows_player_count(first, 3))
    screenshot(first, "m0.png")

    first.evaluate("__game.net.room.disconnect()")
    hidden = is_true_soon(first, "document.getElementById('player-count').hidden")
    check("no count while disconnected", hidden)
    check("the count returns after reconnecting", shows_player_count(first, 3))

    first.bring_to_front()
    close([second, on_menu])
    check("players who leave are no longer counted", shows_player_count(first, 1, 9))
    close([first])


def check_background_tab(context):
    (first,) = open_lobby(context, "A")
    background = context.new_page()
    background.add_init_script(BACKGROUND_TIMERS)
    sockets = []
    background.on("websocket", sockets.append)
    background.goto(BASE_URL)
    background.wait_for_timeout(8500)  # three pings
    check("a background tab stays connected", len(sockets) == 1, len(sockets))
    check("a background tab still counts", shows_player_count(first, 2))
    close([first, background])


def check_two_searchers(context):
    first, second = open_lobby(context, "A", "B")
    search(first)
    first.wait_for_timeout(800)
    status = first.inner_text("#pen-status")
    check("nobody there: wait in our own pen", "Mencari lawan" in status, status)
    screenshot(first, "m1.png")
    search(second)
    playing = [is_true_soon(phone, IS_PLAYING) for phone in (first, second)]
    check("the match starts without tapping ready", all(playing), describe([first, second]))

    first.bring_to_front()
    second.close()
    back = is_true_soon(first, f"{SCREEN} === 'pen'", 9)
    check("the opponent leaves: back to the pen", back, describe([first]))
    check("not searching by itself again", not first.evaluate("__game.net.isSearching"))
    pen = first.evaluate("__game.net.pen")
    first.wait_for_selector("#pen-random-opponent-button:visible", timeout=9000)
    screenshot(first, "m2.png")
    first.click("#pen-random-opponent-button")
    first.wait_for_timeout(500)
    state = first.evaluate("[__game.net.isSearching, __game.net.pen]")
    check("searching again from the same pen", state == [True, pen], state)
    (third,) = open_lobby(context, "C")
    search(third)
    playing = [is_true_soon(phone, IS_PLAYING) for phone in (first, third)]
    check("the next opponent is found", all(playing), describe([first, third]))
    close([first, third])


def check_simultaneous_searchers(context):
    phones = open_lobby(context, "A", "B", "C", "D")
    for phone in phones:
        search(phone)
    playing = [is_true_soon(phone, IS_PLAYING, 20) for phone in phones]
    check("four people searching at once all play", all(playing), describe(phones))
    pens = {phone.evaluate("__game.net.pen") for phone in phones}
    check("they play in two pens", len(pens) == 2, sorted(pens))
    close(phones)


def check_pen_opened_by_hand(context):
    host, guest = open_lobby(context, "A", "B")
    host.click("#create-pen-button")
    host.wait_for_timeout(500)
    search(guest)
    guest.wait_for_timeout(800)
    pens = [phone.evaluate("__game.net.pen") for phone in (host, guest)]
    check("the search joins an open pen", pens[0] == pens[1], pens)
    check("the host still decides when to start", host.evaluate(SCREEN) == "pen")
    host.click("#ready-button")
    playing = [is_true_soon(phone, IS_PLAYING) for phone in (host, guest)]
    check("the match starts once the host is ready", all(playing), describe([host, guest]))
    close([host, guest])


def check_cancel(context):
    host, guest = open_lobby(context, "A", "B")
    host.click("#create-pen-button")
    host.wait_for_timeout(500)
    search(guest)
    guest.wait_for_timeout(800)
    guest.click("#ready-button")
    guest.wait_for_timeout(500)
    state = guest.evaluate("[__game.net.isSearching, __game.net.readyFor]")
    check("cancelling ready stops the search", state == [False, 0], state)
    close([host, guest])


def check_absent_player(context):
    absent = context.new_page()
    absent.goto(BASE_URL)
    absent.evaluate(ADD_ABSENT_PLAYER, "Mawar 11")
    first, second = open_lobby(context, "A", "B")
    first.wait_for_timeout(500)
    search(first)
    first.wait_for_timeout(500)
    pen = first.evaluate("__game.net.pen")
    check("the absent player is tried first", pen == "Mawar 11", pen)
    check("no inviting to their pen", not first.is_visible("#invite-button"))
    moved = is_true_soon(first, "__game.net.pen !== 'Mawar 11'", 9)
    check("a player who does not respond is skipped", moved, describe([first]))
    search(second)
    playing = [is_true_soon(phone, IS_PLAYING, 12) for phone in (first, second)]
    check("the others still find each other", all(playing), describe([first, second]))
    close([first, second, absent])


def check_slow_third_searcher(browser):
    """The third searcher hears too late that the pen is taken, and must not become a spectator."""
    context = browser.new_context(viewport={"width": 390, "height": 720})
    slow_context = browser.new_context(viewport={"width": 390, "height": 720})
    slow_context.add_init_script(SLOW_CONNECTION)
    first, second = open_lobby(context, "A", "B")
    (slow,) = open_lobby(slow_context, "C")
    search(first)
    first.wait_for_timeout(1000)
    search(second)
    slow.wait_for_timeout(60)
    search(slow)
    playing = [is_true_soon(phone, IS_PLAYING) for phone in (first, second)]
    check("the first two play", all(playing), describe([first, second]))
    slow.wait_for_timeout(2000)
    is_waiting = slow.evaluate(
        "__game.game.screen === 'pen' && __game.net.isSearching && __game.net.people.size === 3"
    )
    alone = slow.evaluate("__game.net.pen") != first.evaluate("__game.net.pen")
    check("the slow third keeps searching", is_waiting and alone, describe([first, slow]))

    second.bring_to_front()
    second.close()
    slow.wait_for_timeout(2500)
    same_pen = slow.evaluate("__game.net.pen") == first.evaluate("__game.net.pen")
    check("not pulled to a player who is not searching", not same_pen, describe([first, slow]))
    close([first, slow])
    context.close()
    slow_context.close()


def check_return_after_absence(context):
    first, second = open_lobby(context, "A", "B")
    search(first)
    first.wait_for_timeout(500)
    first.click("#change-ram-button")
    first.wait_for_timeout(300)
    search(second)
    second.wait_for_timeout(500)
    first_pen = first.evaluate("__game.net.pen")
    moved = is_true_soon(second, f"__game.net.pen !== '{first_pen}'", 18)
    check("the search moves on from someone choosing a ram", moved, describe([second]))
    first.click("#select-confirm-button")
    playing = [is_true_soon(phone, IS_PLAYING, 6) for phone in (first, second)]
    check("they still find each other afterwards", all(playing), describe([first, second]))
    close([first, second])


def check_invite_while_searching(context):
    """A link that was sent must keep leading to the person who sent it."""
    first, guest = open_lobby(context, "A", "B")
    search(first)
    first.wait_for_timeout(500)
    first.click("#invite-button")
    pen = first.evaluate("__game.net.pen")
    guest.locator("#pen-list .card", has_text=pen).click()
    first.wait_for_timeout(32000)  # longer than a searching host waits for a guest
    location = first.evaluate("__game.net.pen")
    check("stays in the pen of the invite link", location == pen, [pen, location])
    guest.click("#ready-button")
    playing = [is_true_soon(phone, IS_PLAYING) for phone in (first, guest)]
    check("the invited guest can still start", all(playing), describe([first, guest]))
    close([first, guest])


def check_double_tap(context):
    host, guest = open_lobby(context, "A", "B")
    host.click("#create-pen-button")
    guest.wait_for_selector("#pen-list .card")
    box = guest.locator("#random-opponent-button").bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    guest.mouse.click(x, y)
    guest.wait_for_timeout(200)
    guest.mouse.click(x, y)
    guest.wait_for_timeout(600)
    state = guest.evaluate("[__game.net.isSearching, __game.net.readyFor]")
    check("a double tap does not cancel the search", state == [True, 1], state)
    close([host, guest])


def main():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        for run in (
            check_player_count,
            check_background_tab,
            check_two_searchers,
            check_simultaneous_searchers,
            check_pen_opened_by_hand,
            check_cancel,
            check_absent_player,
            check_return_after_absence,
            check_invite_while_searching,
            check_double_tap,
        ):
            context = browser.new_context(viewport={"width": 390, "height": 720})
            run(context)
            context.close()
        check_slow_third_searcher(browser)
        browser.close()

    print(f"\n{helpers.failures} tests failed" if helpers.failures else "\nAll tests passed")
    sys.exit(bool(helpers.failures))


if __name__ == "__main__":
    main()
