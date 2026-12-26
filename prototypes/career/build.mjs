/* PROTOTYPE, throwaway. Builds one playable HTML file from the real game plus the Career loop.
   The game's own files are patched in memory, never on disk.
   Run: node prototypes/career/build.mjs     Then open prototypes/career/dist/index.html */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const read = (path) => readFileSync(join(root, path), "utf8");
const readHere = (path) => readFileSync(join(here, path), "utf8");

function patch(name, source, edits) {
  for (const [from, to, count = 1] of edits) {
    const found = source.split(from).length - 1;
    if (found !== count) throw new Error(`${name}: expected ${count}, found ${found}: ${from}`);
    source = source.split(from).join(to);
  }
  return source;
}

/* Rams can carry their own stats; an opponent can carry its own AI settings. */
const sim = patch("sim.js", read("sim.js"), [
  ["RAMS[ram.id]", "statsOf(ram)", 5],
  ["function chargePower(chargeTicks, ramId) {", "const statsOf = (ram) => ram.stats || RAMS[ram.id];\n  const enduranceOf = (ram) => statsOf(ram).endurance || 1;\n\n  function chargePower(chargeTicks, ramId, stats) {"],
  ["64 / RAMS[ramId].chargeSpeed", "64 / (stats || RAMS[ramId]).chargeSpeed"],
  ["function createRam(id, index) {\n    return {\n      id,", "function createRam(id, index, stats) {\n    return {\n      id,\n      stats: stats || null,"],
  ["hp: RAMS[id].hp,", "hp: (stats || RAMS[id]).hp,"],
  ["function createMatch(ramIds, inputs) {", "function createMatch(ramIds, inputs, stats) {"],
  ["rams: ramIds.map(createRam),", "rams: ramIds.map((id, i) => createRam(id, i, stats && stats[i])),"],
  ["createRam(previous.id, i)", "createRam(previous.id, i, previous.stats)"],
  ["RAMS[winner.id]", "statsOf(winner)"],
  ["RAMS[attacker.id]", "statsOf(attacker)"],
  ["RAMS[JAMU].hp", "statsOf(me).hp"],
  ["ram.stamina - 11 - power * 0.13", "ram.stamina - (11 + power * 0.13) / enduranceOf(ram)"],
  ["ram.stamina -= 0.24;", "ram.stamina -= 0.24 / enduranceOf(ram);"],
  ["defender.stamina -= 8 + attacker.power * 0.4;", "defender.stamina -= (8 + attacker.power * 0.4) / enduranceOf(defender);"],
  ["const level = DIFFICULTIES[difficulty];", 'const level = typeof difficulty === "object" ? difficulty : DIFFICULTIES[difficulty];'],
  ["chargePower(me.chargeTicks, me.id)", "chargePower(me.chargeTicks, me.id, me.stats)"],
]);

/* Lambs, mud, and a backdrop without the arena. */
const renderer = patch("renderer.js", read("renderer.js"), [
  ["  function drawRam(ctx, look, pose) {\n    const body = BODIES[look.ram];", `  const lambBodies = BODIES.map((body) => ({
    ...body,
    hornRadius: body.hornRadius * 0.6,
    hornWidth: body.hornWidth * 0.75,
    hornTurn: Math.min(body.hornTurn, 4.8),
  }));
  function drawRam(ctx, look, pose) {
    const body = (look.isLamb ? lambBodies : BODIES)[look.ram];`],
  ["    ctx.rotate(head.angle);\n", "    ctx.rotate(head.angle);\n    if (look.isLamb) ctx.scale(1.2, 1.2);\n"],
  ["    if (look.accessory === SARONG) drawSarong(ctx, centerY);\n", `    if (look.dirt > 0) {
      ctx.globalAlpha = Math.min(0.85, look.dirt);
      [[-58, 22, 24, 13], [-14, 34, 30, 12], [30, 18, 19, 12], [-36, -14, 13, 8], [8, -4, 11, 7], [-74, -6, 9, 7]].forEach(
        ([x, y, radiusX, radiusY]) => {
          traceEllipse(ctx, x, centerY + y, radiusX, radiusY, x * 0.01);
          fillPath(ctx, "#7a5232");
        },
      );
      ctx.globalAlpha = 1;
    }
    if (look.accessory === SARONG) drawSarong(ctx, centerY);
`],
  ["  const api = {\n    drawRam,", `  function drawBackdrop(ctx, width, height, groundY, paletteIndex, dpr) {
    updateBackdrop(width, height, groundY, paletteIndex, dpr);
    ctx.drawImage(backdrop, 0, 0, width, height);
  }

  const api = {
    drawBackdrop,
    drawRam,`],
]);

const audio = patch("audio.js", read("audio.js"), [
  ["await fetch(MATCH_SONG_URL)", "{ ok: false }"], // always the built-in beat
  ["    click(time) {", `    coin(time) {
      playTone(time, { from: 988, to: 988, duration: 0.08, volume: 0.16, type: "square" });
      playTone(time + 0.07, { from: 1319, to: 1319, duration: 0.28, volume: 0.16, type: "square" });
    },
    munch(time) {
      playNoise(time, { frequency: 1500, q: 1.4, duration: 0.07, volume: 0.35 });
      playNoise(time + 0.09, { frequency: 900, q: 1.4, duration: 0.06, volume: 0.25 });
    },
    scrub(time) {
      playNoise(time, { frequency: 2600, sweepTo: 3800, q: 1.6, duration: 0.1, volume: 0.16 });
    },
    splash(time) {
      playNoise(time, { frequency: 700, sweepTo: 2600, q: 0.7, duration: 0.5, volume: 0.5 });
      playNoise(time + 0.18, { frequency: 3000, sweepTo: 900, q: 0.8, duration: 0.5, volume: 0.25 });
    },
    boing(time) {
      playTone(time, { from: 210, to: 420, duration: 0.14, volume: 0.35, type: "triangle" });
    },
    grow(time) {
      [523, 659, 784, 1047].forEach((note, i) => {
        playTone(time + i * 0.08, { from: note, to: note, duration: 0.3, volume: 0.2, type: "triangle" });
      });
    },
    click(time) {`],
]);

const game = patch("game.js", read("game.js"), [
  ['const SCREENS = ["menu", "select", "online", "pen", "results"];', 'const SCREENS = ["menu", "select", "online", "pen", "results", "farm"];'],
  ['GameAudio.setMusic(isMatch || name === "menu" ? name : null);', 'GameAudio.setMusic(isMatch ? name : name === "menu" || name === "farm" ? "menu" : null);\n    onCareerScreen(name);'],
  ["function prepareMatch(ramIds, inputs) {\n    game.match = Sim.createMatch(ramIds, inputs);", "function prepareMatch(ramIds, inputs, stats) {\n    game.match = Sim.createMatch(ramIds, inputs, stats);"],
  ["Sim.chargePower(ram.chargeTicks, ram.id)", "Sim.chargePower(ram.chargeTicks, ram.id, ram.stats)", 3],
  ["ram.hp / RAMS[ram.id].hp", "ram.hp / (ram.stats || RAMS[ram.id]).hp"],
  ['    if (game.mode === "online") leavePen();\n    else openScreen("menu");\n  });\n  onTap("cpu-button"', '    if (game.mode === "career") endCareerFight(false);\n    else openScreen("menu");\n  });\n  onTap("cpu-button"'],
  ['    return [controls[0].input, controls[1].input];\n', '    if (game.mode === "career") {\n      const { ai } = Career.OPPONENTS[career.opponent];\n      return [controls[0].input, Sim.computerInput(match, 1, ai, computerMemory[1])];\n    }\n    return [controls[0].input, controls[1].input];\n'],
  ["      if (isDemo) startDemo();\n      else showResults();", '      if (isDemo) startDemo();\n      else if (game.mode === "career") endCareerFight(match.winner === 0);\n      else showResults();'],
  ["  function tick() {\n", "  function tick() {\n    if (career.scene) {\n      stepCareer();\n      return;\n    }\n"],
  ["  function draw(dt) {\n    const { match } = game;\n", "  function draw(dt) {\n    if (career.scene) {\n      drawCareer(dt);\n      return;\n    }\n    const { match } = game;\n"],
  ["  /* ---------- main loop ---------- */\n", readHere("screens.js") + "\n  /* ---------- main loop ---------- */\n"],
  ['    openScreen("menu");\n    readInviteLink();\n    requestAnimationFrame(frame);\n    connect();\n', '    openScreen("menu");\n    requestAnimationFrame(frame);\n'],
  ["window.__game = { game,", "window.__game = { career, game,"],
]);

let html = read("index.html");
html = html.replace(/url\((\w[\w-]*\.woff2)\)/g, (_, file) =>
  `url(data:font/woff2;base64,${readFileSync(join(root, file)).toString("base64")})`);
html = html.replace(/<claude-share[\s\S]*?<\/claude-share>/g, "");
html = html.replace(/\s*<script src="[^"]+"><\/script>/g, "");
html = html.replace(/<meta\s+name="claude:search"[\s\S]*?\/>/, '<meta name="claude:search" content="Playable prototype of a Career mode for an Indonesian ram-butting game. Raise a lamb for five days: feed, train with two mini-games, bathe, play, then fight three village rams for coins. Bright cartoon farm with a bamboo barn and a volcano; a pet-raising simulator crossed with an arcade fighter." />');
html = patch("index.html", html, [
  ["<title>Dombarbar</title>", "<title>Dombarbar Karier</title>"],
  ['        <button class="button red" id="online-button">\n          Main online<small>Lawan teman, HP masing-masing</small>\n        </button>', '        <button class="button red" id="career-button">\n          Karier<small>Prototipe: 5 hari di peternakan</small>\n        </button>\n        <button id="online-button" hidden></button>'],
  ['<button class="button blue" id="local-button">Berdua<small>Satu HP</small></button>', '<button id="local-button" hidden></button>'],
  ['      <div id="announcement" role="status"></div>', readHere("farm.html") + '\n      <div id="announcement" role="status"></div>'],
  ["<h2>Keluar dari laga?</h2>", '<h2>Keluar dari laga?</h2>\n          <p id="quit-note" hidden>Keluar sekarang dihitung kalah.</p>'],
  ["  </body>", `${[sim, renderer, audio, readHere("career.js"), game].map((code) => `<script>\n${code}\n</script>`).join("\n")}\n  </body>`],
]);
// connection.js is left out: the prototype never goes online
mkdirSync(join(here, "dist"), { recursive: true });
writeFileSync(join(here, "dist/index.html"), html);
writeFileSync(join(here, "dist/sim.cjs"), sim); // for simulate.mjs
console.log("built", (html.length / 1024).toFixed(0), "KB");
