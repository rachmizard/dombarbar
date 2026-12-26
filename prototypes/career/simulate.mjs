/* PROTOTYPE, throwaway. Plays whole 5-day careers with bots, to catch dead ends and flat choices.
   Run build.mjs first, then: node prototypes/career/simulate.mjs */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Sim = require("./dist/sim.cjs");
const Career = require("./career.js");
const { RAMS } = Sim;
const FIGHTER = {
  beginner: { attackDelay: [50, 60], aimPower: [35, 45], guardChance: 0.25, reactionTicks: 20, perfectChance: 0.05, skillDelay: 120 },
  average: { attackDelay: [25, 45], aimPower: [55, 42], guardChance: 0.5, reactionTicks: 14, perfectChance: 0.2, skillDelay: 60 },
};
function fight(run, index, ai) {
  const foe = Career.OPPONENTS[index];
  const match = Sim.createMatch([run.ram, foe.look.ram], null, [
    Career.fightStats(run, RAMS[run.ram]), Career.opponentStats(foe, RAMS[foe.look.ram])]);
  const memories = [{}, {}];
  let ticks = 0;
  while (match.phase !== "over" && ticks++ < 28800) {
    Sim.step(match, [Sim.computerInput(match, 0, ai, memories[0]), Sim.computerInput(match, 1, foe.ai, memories[1])]);
  }
  return { won: match.winner === 0, ticks };
}
const next = (run) => {
  const index = Career.OPPONENTS.findIndex((_, i) => !run.beaten[i]);
  if (index >= 0 && Career.canFight(run, index)) return index;
  return -1;
};
const BOTS = {
  careful(run) {
    if (!run.feedToday) return ["feed", ["pellet", "elephant", "grass"].find((id) => Career.canFeed(run, Career.FEEDS.find((f) => f.id === id)))];
    if (run.condition.clean < 45) return ["bathe"];
    if (run.condition.happy < 45) return ["play"];
    if (next(run) >= 0 && run.actions === 1) return ["fight"];
    return ["train", run.stats.strength <= run.stats.stamina ? "strength" : "stamina"];
  },
  careless(run) {
    if (next(run) >= 0 && run.actions === 1) return ["fight"];
    return ["train", "strength"];
  },
  brawler(run) {
    if (!run.feedToday) return ["feed", "grass"];
    return [2, 1, 0].some((i) => Career.canFight(run, i)) ? ["fight"] : ["sleep"];
  },
};
function career(bot, ai, score) {
  const run = Career.createRun(Math.floor(Math.random() * 6), "Bot");
  while (!run.isOver) {
    if (run.actions === 0) { Career.sleep(run); continue; }
    if (!run.tools.includes("sack")) Career.buyTool(run, "sack");
    let [action, detail] = BOTS[bot](run);
    if (run.sickDays && (action === "train" || action === "fight")) {
      if (Career.heal(run)) continue;
      if (bot !== "careful") { Career.sleep(run); continue; }
      action = run.condition.clean < run.condition.happy ? "bathe" : "play";
    }
    if (action === "feed") Career.feed(run, detail);
    else if (action === "train") Career.train(run, detail, score);
    else if (action === "bathe") Career.bathe(run, 1);
    else if (action === "play") Career.play(run);
    else if (action === "sleep") Career.sleep(run);
    else {
      const index = next(run) >= 0 ? next(run) : [2, 1, 0].find((i) => Career.canFight(run, i));
      Career.startFight(run, index);
      Career.finishFight(run, index, fight(run, index, ai).won);
    }
  }
  return run;
}
const N = 300;
for (const [skill, ai] of Object.entries(FIGHTER)) {
  const fresh = Career.OPPONENTS.map((_, i) => {
    let wins = 0, ticks = 0;
    for (let n = 0; n < N; n++) { const r = fight(Career.createRun(n % 6, ""), i, ai); wins += r.won; ticks += r.ticks; }
    return `${Math.round((wins / N) * 100)}% (${Math.round(ticks / N / 60)}s)`;
  });
  console.log(`${skill}, untrained ram vs Cemong/Gembul/Jalu:`, fresh.join("  "));
  const versus = (strength, stamina, level) => {
    let wins = 0;
    for (let n = 0; n < N; n++) {
      const run = Career.createRun(n % 6, "");
      run.stats = { strength, stamina };
      run.condition = { fed: level, clean: level, happy: level };
      wins += fight(run, 2, ai).won;
    }
    return Math.round((wins / N) * 100) + "%";
  };
  console.log(`  vs Jalu: untrained ${versus(80, 80, 60)}, trained ${versus(95, 95, 75)}, trained but neglected ${versus(95, 95, 5)}`);
  for (const bot in BOTS) {
    const runs = Array.from({ length: N }, () => career(bot, ai, skill === "average" ? 0.7 : 0.45));
    const mean = (f) => (runs.reduce((sum, r) => sum + f(r), 0) / N).toFixed(1);
    console.log(`  ${bot.padEnd(9)} champion ${Math.round((runs.filter((r) => r.beaten[2]).length / N) * 100)}%  beaten ${mean((r) => r.beaten.filter(Boolean).length)}  strength ${mean((r) => r.stats.strength)} stamina ${mean((r) => r.stats.stamina)}  coins ${mean((r) => r.coins)}  condition ${mean(Career.average)}  sick ${mean((r) => r.counts.sick)}`);
  }
}

// a sick ram without coins must always get well with free care
let relapses = 0;
for (let n = 0; n < 2000; n++) {
  const run = Career.createRun(0, "");
  Object.assign(run, { coins: 0, sickDays: 2, condition: { fed: 0, clean: 0, happy: 0 } });
  for (let night = 0; night < 2; night++) {
    Career.feed(run, "grass");
    Career.bathe(run, 1);
    Career.play(run);
    Career.sleep(run);
  }
  // third evening, after the same free care: is it still at risk?
  Career.feed(run, "grass");
  Career.bathe(run, 1);
  Career.play(run);
  if (run.sickDays || Career.isAtRisk(run)) relapses++;
}
console.log("sick, broke and fully neglected, still sick or at risk on the third evening of free care:", relapses, "of 2000");
