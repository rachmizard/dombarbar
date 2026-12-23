/* Balance report: the computer plays itself with every ram pairing.
   Prints win rates and event counts; it does not assert anything. */
"use strict";

const Sim = require("../sim.js");

const { RAMS } = Sim;
const MAX_TICKS = 60 * 60 * 8;
const MATCHES_PER_PAIRING = 120;
const MATCHES_PER_DIFFICULTY_PAIR = 200;

function playMatch(ramIds, difficulties) {
  const memories = [{}, {}];
  const match = Sim.createMatch(ramIds);
  const eventCounts = {};
  let ticks = 0;
  let lastSeq = 0;

  while (match.phase !== "over" && ticks < MAX_TICKS) {
    const inputs = difficulties.map((difficulty, i) =>
      Sim.computerInput(match, i, difficulty, memories[i]),
    );
    Sim.step(match, inputs);
    ticks++;
    for (const event of match.events) {
      if (event.seq <= lastSeq) continue;
      lastSeq = event.seq;
      eventCounts[event.kind] = (eventCounts[event.kind] || 0) + 1;
    }
  }

  return {
    winner: match.wins[0] > match.wins[1] ? 0 : 1,
    rounds: match.round,
    ticks,
    eventCounts,
    finished: match.phase === "over",
  };
}

function reportPairings(difficulty) {
  const wins = RAMS.map(() => 0);
  const played = RAMS.map(() => 0);
  const eventTotals = {};
  let totalTicks = 0;
  let totalRounds = 0;
  let unfinished = 0;

  console.log("difficulty", difficulty);
  for (let left = 0; left < RAMS.length; left++) {
    const row = [];
    for (let right = 0; right < RAMS.length; right++) {
      let leftWins = 0;
      for (let i = 0; i < MATCHES_PER_PAIRING; i++) {
        const result = playMatch([left, right], [difficulty, difficulty]);
        if (!result.finished) unfinished++;
        if (result.winner === 0) leftWins++;
        // Mirror matches say nothing about which ram is stronger.
        if (left !== right) {
          wins[result.winner === 0 ? left : right]++;
          played[left]++;
          played[right]++;
        }
        totalTicks += result.ticks;
        totalRounds += result.rounds;
        for (const [kind, count] of Object.entries(result.eventCounts)) {
          eventTotals[kind] = (eventTotals[kind] || 0) + count;
        }
      }
      row.push(`${Math.trunc((leftWins / MATCHES_PER_PAIRING) * 100)}%`);
    }
    console.log(RAMS[left].name.padEnd(9), row.join("\t"));
  }

  const winRates = RAMS.map((ram, i) => `${ram.name} ${((wins[i] / played[i]) * 100).toFixed(1)}`);
  const secondsPerRound = (totalTicks / totalRounds / 60).toFixed(1);
  console.log(winRates.join(" | "), "seconds/round", secondsPerRound, "unfinished", unfinished);

  const eventsPerRound = Object.fromEntries(
    Object.entries(eventTotals).map(([kind, total]) => [kind, +(total / totalRounds).toFixed(2)]),
  );
  console.log("events/round", eventsPerRound);
}

function reportDifficulties() {
  const pairs = [
    { label: "normal>easy", difficulties: [1, 0], wins: 0 },
    { label: "hard>normal", difficulties: [2, 1], wins: 0 },
    { label: "hard>easy", difficulties: [2, 0], wins: 0 },
  ];
  for (let i = 0; i < MATCHES_PER_DIFFICULTY_PAIR; i++) {
    for (const pair of pairs) {
      if (playMatch([0, 0], pair.difficulties).winner === 0) pair.wins++;
    }
  }
  const winRates = pairs.map(
    ({ label, wins }) => `${label} ${(wins / MATCHES_PER_DIFFICULTY_PAIR) * 100}%`,
  );
  console.log(winRates.join(" "));
}

reportPairings(1);
reportPairings(2);
reportDifficulties();
console.log("packet size", JSON.stringify(Sim.pack(Sim.createMatch([0, 1]))).length);
