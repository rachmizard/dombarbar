"""Tests the match song: fade-in, fade-out, and what plays when there is no song file.

Needs no server and no real song: python3 tests/music.py
"""

import io
import math
import pathlib
import re
import struct
import threading
import wave
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

STATIC_PORT = 8126
ROOT = pathlib.Path(__file__).resolve().parent.parent
AUDIO_CODE = (ROOT / "audio.js").read_text()


def read_constant(name):
    return float(re.search(rf"const {name} = ([\d.]+);", AUDIO_CODE).group(1))


# Read from the game, so that tuning the music does not break this test
FADE_IN_MS = read_constant("SONG_FADE_IN_SECONDS") * 1000
FADE_OUT_MS = read_constant("SONG_FADE_OUT_SECONDS") * 1000
BEAT_SECONDS = 12 * 240 / read_constant("BEAT_TEMPO")

# Records every looping source (only the song loops), and counts drum notes: everything else
# that is connected to the music volume.
SPY = """
(() => {
  window.__songs = [];
  window.__drumCount = 0;
  const { start, stop } = AudioBufferSourceNode.prototype;
  const { connect } = AudioNode.prototype;
  AudioNode.prototype.connect = function (target, ...rest) {
    if (!(this.context instanceof AudioContext)) return connect.call(this, target, ...rest);
    const song = window.__songs.find((item) => item.source === this || item.fade === this);
    if (song && this === song.source) song.isLooping = this.loop;
    if (song && this === song.source) song.fade = target;
    if (song && this === song.fade) {
      song.analyser = this.context.createAnalyser();
      connect.call(this, song.analyser);
    }
    const isSong = song && song.isLooping;
    if (!isSong && target.gain && Math.abs(target.gain.value - MUSIC_VOLUME) < 0.001) {
      window.__drumCount++;
    }
    return connect.call(this, target, ...rest);
  };
  const { createBufferSource } = BaseAudioContext.prototype;
  BaseAudioContext.prototype.createBufferSource = function () {
    const source = createBufferSource.call(this);
    if (!(this instanceof AudioContext)) return source; // the beat is being rendered
    window.__songs.push({ source, isStarted: false, stopTime: null });
    return source;
  };
  AudioBufferSourceNode.prototype.start = function (...args) {
    const song = window.__songs.find((item) => item.source === this);
    if (!song) return start.apply(this, args);
    if (this.loop) song.isStarted = true;
    else window.__songs.splice(window.__songs.indexOf(song), 1);
    return start.apply(this, args);
  };
  AudioBufferSourceNode.prototype.stop = function (time) {
    const song = window.__songs.find((item) => item.source === this);
    if (song) song.stopTime = time;
    return stop.call(this, time);
  };
  window.__level = (index) => {
    const song = window.__songs[index];
    const samples = new Float32Array(song.analyser.fftSize);
    song.analyser.getFloatTimeDomainData(samples);
    return Math.max(...samples.map(Math.abs));
  };
})();
""".replace("MUSIC_VOLUME", str(read_constant("MUSIC_VOLUME")))


def create_tone():
    """One second of a full-volume 440 Hz tone. Browsers recognise WAV data by its content."""
    rate = 44100
    samples = [int(32767 * math.sin(2 * math.pi * 440 * i / rate)) for i in range(rate)]
    output = io.BytesIO()
    with wave.open(output, "wb") as file:
        file.setparams((1, 2, rate, 0, "NONE", ""))
        file.writeframes(struct.pack(f"<{rate}h", *samples))
    return output.getvalue()


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def open_match(browser, song, script=""):
    page = browser.new_page()
    page.errors = []
    page.on("pageerror", lambda error: page.errors.append(str(error)))
    page.add_init_script(SPY + script)

    def answer(route):
        if song:
            route.fulfill(body=song, content_type="audio/mpeg")
        else:
            route.fulfill(status=404)

    page.route("**/match-song.mp3", answer)
    page.goto(f"http://127.0.0.1:{STATIC_PORT}/index.html")
    page.click("#cpu-button")
    page.wait_for_timeout(500)
    assert page.evaluate("__songs.length") == 0, "the song must not play outside a match"
    page.click("#select-confirm-button")
    page.wait_for_function("__game.game.screen === 'match'")
    return page


def level(page, index=0):
    return page.evaluate("(index) => __level(index)", index)


def decide_match(page):
    page.evaluate(
        "() => { const { match } = __game.game; match.wins[0] = 2; match.winner = 0;"
        " match.phase = 'over'; match.phaseTick = 0; }"
    )


def test_fades(browser):
    page = open_match(browser, create_tone())
    page.wait_for_function("__songs.length === 1 && __songs[0].isStarted")
    assert page.evaluate("__songs[0].source.buffer.duration") == 1, "the file must replace the beat"
    page.wait_for_timeout(FADE_IN_MS * 0.35)
    early = level(page)
    page.wait_for_timeout(FADE_IN_MS * 0.9)
    full = level(page)
    drums = page.evaluate("__drumCount")
    page.wait_for_timeout(600)
    assert page.evaluate("__drumCount") == drums, "the drums must be silent while the song plays"
    assert 0.1 < early < 0.8, f"the song must fade in, but its level was {early}"
    assert full > 0.95, f"the song must reach full volume, but its level was {full}"

    decide_match(page)
    page.wait_for_function("__songs[0].stopTime !== null")
    screen = page.evaluate("__game.game.screen")
    assert screen == "match", f"the fade-out must start with the winner, not on: {screen}"
    page.wait_for_timeout(FADE_OUT_MS * 0.4)
    fading = level(page)
    page.wait_for_timeout(FADE_OUT_MS * 0.8)
    assert 0.2 < fading < 0.9, f"the song must fade out, but its level was {fading}"
    assert level(page) < 0.01, "the song must be silent after the fade-out"
    page.wait_for_function("__game.game.screen === 'results'")

    page.click("#rematch-button")
    page.wait_for_function("__songs.length === 2 && __songs[1].isStarted")
    page.wait_for_timeout(FADE_IN_MS * 0.25)
    before_quit = level(page, 1)
    page.click("#pause-button")
    page.click("#quit-button")
    page.wait_for_timeout(150)
    after_quit = level(page, 1)
    assert 0.1 < before_quit < 0.7, before_quit
    assert after_quit < 0.75, f"quitting during the fade-in must not jump to {after_quit}"
    page.wait_for_timeout(FADE_OUT_MS + 200)
    assert level(page, 1) < 0.01, "the song must stop after quitting"
    assert page.evaluate("__songs.length") == 2
    assert not page.errors, page.errors
    page.close()
    print("ok: song fades in, fades out, and restarts on a rematch")


def set_hidden(page, is_hidden):
    page.evaluate(
        "(isHidden) => { Object.defineProperty(document, 'hidden',"
        " { value: isHidden, configurable: true });"
        " document.dispatchEvent(new Event('visibilitychange')); }",
        is_hidden,
    )


def test_hidden_tab(browser):
    page = open_match(browser, create_tone())
    page.wait_for_function("__songs.length === 1 && __songs[0].isStarted")
    page.wait_for_timeout(FADE_IN_MS * 0.75)
    set_hidden(page, True)
    page.wait_for_timeout(400)
    assert level(page) < 0.01, "the song must stop in a hidden tab"
    set_hidden(page, False)
    page.wait_for_timeout(FADE_IN_MS * 0.3)
    assert page.evaluate("__songs.length") == 2, "the song must restart in a visible tab"
    assert level(page) < 0.01, "the old song must not play over the new one"
    assert level(page, 1) > 0.1
    assert not page.errors, page.errors
    page.close()
    print("ok: song stops in a hidden tab and restarts once")


def test_beat_without_song(browser):
    page = open_match(browser, None)
    page.wait_for_function("__songs.length === 1 && __songs[0].isStarted")
    drums = page.evaluate("__drumCount")
    duration = page.evaluate("__songs[0].source.buffer.duration")
    assert abs(duration - BEAT_SECONDS) < 0.01, f"the beat must be 12 whole bars, not {duration}"
    peak = page.evaluate(
        "__songs[0].source.buffer.getChannelData(0).reduce((a, b) => Math.max(a, Math.abs(b)), 0)"
    )
    assert 0.4 < peak <= 1, f"the beat must be loud but not clipped, and its peak was {peak}"
    page.wait_for_timeout(FADE_IN_MS + 500)
    levels = []
    for _ in range(20):  # one second: longer than any rest in the beat
        levels.append(level(page))
        page.wait_for_timeout(50)
    assert max(levels) > 0.3, f"the beat must be audible, but its levels were {levels}"
    assert page.evaluate("__drumCount") == drums, "the drums must be silent while the beat plays"
    decide_match(page)
    page.wait_for_function("__songs[0].stopTime !== null")
    page.wait_for_timeout(FADE_OUT_MS + 200)
    assert level(page) < 0.01, "the beat must be silent after the fade-out"
    assert not page.errors, page.errors
    page.close()
    print("ok: the built-in beat plays when there is no song file")


def test_drums_without_beat(browser):
    page = open_match(browser, None, "delete window.OfflineAudioContext;")
    count = page.evaluate("__drumCount")
    page.wait_for_timeout(1500)
    assert page.evaluate("__drumCount") > count + 5, "the drums must play when there is no beat"
    assert page.evaluate("__songs.length") == 0
    assert not page.errors, page.errors
    page.close()
    print("ok: drums play when the browser cannot render the beat")


def main():
    handler = partial(QuietHandler, directory=str(ROOT))
    server = ThreadingHTTPServer(("127.0.0.1", STATIC_PORT), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        test_fades(browser)
        test_hidden_tab(browser)
        test_beat_without_song(browser)
        test_drums_without_beat(browser)
        browser.close()
    server.shutdown()


main()
