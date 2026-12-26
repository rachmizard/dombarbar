/* PROTOTYPE, throwaway. Question: is the Career loop (care, train, fight, upgrade) fun?
   Career rules only: no DOM, no drawing. Every function changes `run` and returns what changed. */
(function (root) {
  "use strict";

  const DAYS = 5;
  const ACTIONS_PER_DAY = 3;
  const STAT_START = 80; // percent of a standard ram
  const STAT_CAP = 95;
  const CONDITIONS = { fed: "Kenyang", clean: "Bersih", happy: "Senang" };
  const STATS = { strength: "Kekuatan", stamina: "Tenaga" };

  const FEEDS = [
    { id: "grass", name: "Rumput", price: 0, fed: 30, note: "Dari kebun sendiri" },
    { id: "elephant", name: "Rumput gajah", price: 10, fed: 55, note: "Bikin kenyang lama" },
    { id: "tofu", name: "Ampas tahu", price: 20, fed: 40, boosts: "stamina", note: "Latihan Tenaga +30% hari ini" },
    { id: "pellet", name: "Konsentrat", price: 30, fed: 40, boosts: "strength", note: "Latihan Kekuatan +30% hari ini" },
  ];
  const TOOLS = [
    { id: "sack", name: "Karung padat", price: 90, note: "Semua latihan +25%" },
    { id: "trough", name: "Palungan", price: 70, note: "Kenyang turun lebih lambat saat tidur" },
  ];

  /* ai has the same shape as DIFFICULTIES in sim.js. */
  const OPPONENTS = [
    {
      name: "Cemong", owner: "Mang Ujang", reward: 40, power: 0.78,
      look: { ram: 2, wool: 2, accessory: 0 },
      tip: "Asal seruduk, jarang menangkis. Tangkis dulu, lalu balas.",
      ai: { attackDelay: [38, 45], aimPower: [22, 38], guardChance: 0.1, reactionTicks: 22, perfectChance: 0, skillDelay: 170 },
    },
    {
      name: "Gembul", owner: "Bu Tini", reward: 50, power: 0.8,
      look: { ram: 1, wool: 1, accessory: 1 },
      tip: "Rajin menangkis. Seruduk Mantap menguras tenaganya sampai jebol.",
      ai: { attackDelay: [80, 60], aimPower: [42, 34], guardChance: 0.45, reactionTicks: 16, perfectChance: 0.02, skillDelay: 150 },
    },
    {
      name: "Jalu", owner: "Haji Dudung", reward: 100, power: 0.95, isChampion: true,
      look: { ram: 0, wool: 4, accessory: 2 },
      tip: "Juara kampung. Seruduk Guntur miliknya tidak bisa ditangkis.",
      ai: { attackDelay: [28, 45], aimPower: [55, 40], guardChance: 0.48, reactionTicks: 14, perfectChance: 0.18, skillDelay: 70 },
    },
  ];

  const clamp = (value) => Math.max(0, Math.min(100, Math.round(value)));

  function createRun(ram, name) {
    return {
      ram,
      name,
      day: 1,
      actions: ACTIONS_PER_DAY,
      coins: 60,
      condition: { fed: 45, clean: 70, happy: 65 },
      stats: { strength: STAT_START, stamina: STAT_START },
      feedToday: null,
      sickDays: 0, // days until a sick ram recovers by itself
      tools: [],
      beaten: [false, false, false],
      foughtToday: [false, false, false], // each opponent fights once a day
      counts: { training: 0, wins: 0, losses: 0, sick: 0 },
      isOver: false,
    };
  }

  function change(run, deltas) {
    const before = { ...run.condition };
    for (const key in deltas) run.condition[key] = clamp(run.condition[key] + deltas[key]);
    const changed = {};
    for (const key in deltas) changed[key] = run.condition[key] - before[key];
    return changed;
  }
  const average = ({ condition }) => (condition.fed + condition.clean + condition.happy) / 3;
  function spendAction(run) {
    if (run.actions <= 0) throw new Error("no actions left");
    run.actions--;
  }

  /* Any condition below 25 at bedtime is a 50% risk of waking up sick. */
  const SICK_BELOW = 25;
  const MEDICINE_PRICE = 40;
  const SICK_DAYS = 2;
  const isAtRisk = ({ condition }) => Object.values(condition).some((value) => value < SICK_BELOW);
  function heal(run) {
    if (!run.sickDays || run.coins < MEDICINE_PRICE) return false;
    run.coins -= MEDICINE_PRICE;
    run.sickDays = 0;
    return true;
  }

  const canFeed = (run, feed) => !run.feedToday && run.coins >= feed.price;
  function feed(run, id) {
    const item = FEEDS.find((candidate) => candidate.id === id);
    if (!canFeed(run, item)) return null;
    run.coins -= item.price;
    run.feedToday = item;
    return change(run, { fed: item.fed });
  }

  /* score: 0..1 from the mini-game. */
  function train(run, stat, score) {
    spendAction(run);
    const conditionFactor = 0.4 + (average(run) / 100) * 0.9;
    const feedFactor = run.feedToday && run.feedToday.boosts === stat ? 1.3 : 1;
    const toolFactor = run.tools.includes("sack") ? 1.25 : 1;
    const from = run.stats[stat];
    const gain = Math.max(1, Math.round(4 * (0.35 + 0.65 * score) * conditionFactor * feedFactor * toolFactor));
    run.stats[stat] = Math.min(STAT_CAP, from + gain);
    run.counts.training++;
    const changed = change(run, { fed: -5, clean: -8, happy: -5 });
    return { from, to: run.stats[stat], conditionFactor, feedFactor, toolFactor, changed };
  }
  function bathe(run, share) {
    spendAction(run);
    return change(run, { clean: 55 * share, happy: 6 * share });
  }
  function play(run) {
    spendAction(run);
    return change(run, { happy: 38, fed: -4, clean: -4 });
  }

  /* Condition moves the stats by at most 5%. */
  const conditionBonus = (run) => ((average(run) - 50) / 50) * 0.05;
  function fightStats(run, ram) {
    const form = 1 + conditionBonus(run);
    return {
      hp: Math.round(ram.hp * 0.85 * form),
      attack: ram.attack * (run.stats.strength / 100) * form,
      speed: ram.speed * 0.92,
      chargeSpeed: ram.chargeSpeed * 0.92,
      endurance: (run.stats.stamina / 100) * form,
    };
  }
  function opponentStats({ power }, ram) {
    return {
      hp: Math.round(ram.hp * power),
      attack: ram.attack * power,
      speed: ram.speed * 0.92,
      chargeSpeed: ram.chargeSpeed * 0.92,
      endurance: power,
    };
  }
  const isUnlocked = (run, index) => index === 0 || run.beaten[index - 1];
  const canFight = (run, index) => isUnlocked(run, index) && !run.foughtToday[index];
  /* The action is spent when the fight starts, so quitting does not give it back. */
  function startFight(run, index) {
    spendAction(run);
    run.foughtToday[index] = true;
  }
  function finishFight(run, index, won) {
    const { reward } = OPPONENTS[index];
    const isRepeat = run.beaten[index];
    const full = isRepeat ? reward / 2 : reward;
    const coins = Math.round(won ? full : full / 4);
    run.coins += coins;
    if (won) run.beaten[index] = true;
    run.counts[won ? "wins" : "losses"]++;
    return { won, coins, isRepeat, changed: change(run, { happy: won ? 14 : -14, clean: -10, fed: -6 }) };
  }

  function buyTool(run, id) {
    const tool = TOOLS.find((candidate) => candidate.id === id);
    if (run.tools.includes(id) || run.coins < tool.price) return false;
    run.coins -= tool.price;
    run.tools.push(id);
    return true;
  }
  function sleep(run, random = Math.random) {
    const wasSick = run.sickDays > 0;
    const caughtIt = !wasSick && isAtRisk(run) && random() < 0.5;
    const changed = change(run, { fed: run.tools.includes("trough") ? -14 : -24, clean: -10, happy: -8 });
    if (wasSick) run.sickDays--;
    if (caughtIt) {
      run.sickDays = SICK_DAYS;
      run.counts.sick++;
    }
    if (run.day >= DAYS) run.isOver = true;
    else run.day++;
    run.actions = ACTIONS_PER_DAY;
    run.feedToday = null;
    run.foughtToday = [false, false, false];
    return { changed, caughtIt, recovered: wasSick && !run.sickDays };
  }

  const api = {
    DAYS, ACTIONS_PER_DAY, STAT_START, STAT_CAP, CONDITIONS, STATS, FEEDS, TOOLS, OPPONENTS,
    createRun, canFeed, feed, train, bathe, play, average, conditionBonus, fightStats,
    opponentStats, isUnlocked, canFight, startFight, finishFight, buyTool, sleep, isAtRisk, heal, MEDICINE_PRICE,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.Career = api;
})(typeof self !== "undefined" ? self : this);
