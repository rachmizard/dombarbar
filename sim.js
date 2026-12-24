/* Dombarbar: game rules.
   Pure logic without DOM, so the host and the guest compute the same thing.
   One step = 1/60 second. Ram 0 is on the left (facing right), ram 1 is on the right. */
(function (root) {
  "use strict";

  const WALL_X = 4.4;
  const CONTACT_GAP = 2.45;
  const HOME_X = 2.3;
  const CHARGE_X = 4.0; // where a charging ram backs up to
  const READY_TICKS = 130;
  const KO_TICKS = 150;
  const ROUND_TICKS = 60 * 60;
  const WINS_NEEDED = 2;
  const MAX_EVENTS = 6;
  const STRONG_POWER = 90; // minimum power for a strong ("Mantap") strike
  const PERFECT_BLOCK_TICKS = 13; // a guard raised at most this long before impact is a perfect block
  const THUNDER_CLASH_BONUS = 45;

  const RAMS = [
    {
      name: "Guntur",
      breed: "Domba Garut",
      hp: 100,
      attack: 1.0,
      speed: 1.0,
      chargeSpeed: 1.0,
      skill: "Seruduk Guntur",
      description: "Seruduk kilat yang tidak bisa ditangkis.",
    },
    {
      name: "Bedug",
      breed: "Domba gempal",
      hp: 118,
      attack: 1.07,
      speed: 0.88,
      chargeSpeed: 0.88,
      skill: "Gempa Bumi",
      description: "Entakan kaki membuat lawan pusing.",
    },
    {
      name: "Kilat",
      breed: "Domba pelari",
      hp: 98,
      attack: 1.03,
      speed: 1.2,
      chargeSpeed: 1.16,
      skill: "Tiga Serudukan",
      description: "Tiga seruduk beruntun tanpa jeda.",
    },
    {
      name: "Jamu",
      breed: "Domba gimbal",
      hp: 102,
      attack: 0.98,
      speed: 1.0,
      chargeSpeed: 1.0,
      skill: "Minum Jamu",
      description: "Pulihkan darah dan tenaga.",
    },
    {
      name: "Baja",
      breed: "Domba bertanduk besi",
      hp: 108,
      attack: 1.04,
      speed: 0.94,
      chargeSpeed: 0.94,
      skill: "Tanduk Baja",
      description: "Kebal sebentar. Serangan lawan memantul.",
    },
    {
      name: "Jenggot",
      breed: "Kambing Etawa",
      hp: 97,
      attack: 1.0,
      speed: 1.05,
      chargeSpeed: 1.05,
      skill: "Embeee!",
      description: "Teriakan mendorong lawan sampai pagar.",
    },
  ];

  // Ram ids, in RAMS order. Every ram has its own skill.
  const GUNTUR = 0;
  const BEDUG = 1;
  const KILAT = 2;
  const JAMU = 3;
  const BAJA = 4;

  const clamp = (value, min, max) => (value < min ? min : value > max ? max : value);

  const moveToward = (value, target, amount) =>
    value < target ? Math.min(target, value + amount) : Math.max(target, value - amount);

  /* Direction a ram faces: 1 = right, -1 = left. */
  const facingOf = (index) => (index ? -1 : 1);

  /* Power gauge: rises to 100, then falls again. Releasing at the peak is strongest. */
  function chargePower(chargeTicks, ramId) {
    const halfCycle = 64 / RAMS[ramId].chargeSpeed;
    const position = chargeTicks % (halfCycle * 2);
    return 100 * (position < halfCycle ? position / halfCycle : 2 - position / halfCycle);
  }

  /* attackCount and skillCount only ever go up: a change means the button was used. */
  const createInput = () => ({
    charge: false,
    guard: false,
    attackCount: 0,
    power: 0,
    skillCount: 0,
  });

  function createRam(id, index) {
    return {
      id,
      x: -facingOf(index) * (HOME_X + 1.4),
      vx: 0,
      hp: RAMS[id].hp,
      mp: 0,
      stamina: 100,
      state: "idle",
      stateTick: 0,
      stateDuration: 0,
      power: 0,
      chargeTicks: 0,
      dashKind: "",
      dashesLeft: 0,
      guardCooldown: 0,
      armorTicks: 0,
      healTicks: 0,
      lastAttack: 0,
      lastSkill: 0,
      attackBuffer: 0,
      bufferedPower: 0,
      skillBuffer: 0,
    };
  }

  function createMatch(ramIds, inputs) {
    const match = {
      tick: 0,
      phase: "ready",
      phaseTick: 0,
      clock: ROUND_TICKS,
      round: 1,
      wins: [0, 0],
      winner: -1,
      freeze: 0,
      eventSeq: 0,
      events: [],
      rams: ramIds.map(createRam),
    };
    syncInputCounters(match, inputs || [createInput(), createInput()]);
    return match;
  }

  /* Forget earlier button presses, so they do not fire once the fight starts. */
  function syncInputCounters(match, inputs) {
    match.rams.forEach((ram, i) => {
      ram.lastAttack = inputs[i].attackCount;
      ram.lastSkill = inputs[i].skillCount;
      ram.attackBuffer = 0;
      ram.skillBuffer = 0;
    });
  }

  function startNextRound(match, inputs) {
    match.rams = match.rams.map((previous, i) => {
      const ram = createRam(previous.id, i);
      ram.mp = previous.mp * 0.5;
      return ram;
    });
    match.phase = "ready";
    match.phaseTick = 0;
    match.clock = ROUND_TICKS;
    match.round++;
    match.winner = -1;
    match.freeze = 0;
    syncInputCounters(match, inputs);
  }

  function emit(match, kind, details) {
    match.events.push({ seq: ++match.eventSeq, kind, ...details });
    if (match.events.length > MAX_EVENTS) match.events.shift();
  }

  function setState(ram, state, duration = 0) {
    ram.state = state;
    ram.stateTick = 0;
    ram.stateDuration = duration;
    if (state !== "charge") ram.chargeTicks = 0;
  }

  const canAct = (ram) => ram.state === "idle" || ram.state === "charge" || ram.state === "guard";

  /* A negative stateTick is the pause between the strikes of a triple dash. */
  const isStriking = (ram) => ram.state === "dash" && ram.stateTick >= 0;

  /* Raw damage from power. High power hurts far more than low power. */
  function strikeDamage(power, attack) {
    const strongBonus = power >= STRONG_POWER ? 1.25 : 1;
    return (3.5 + 15 * Math.pow(power / 100, 1.6)) * attack * strongBonus;
  }

  /* pierce ignores armor; nonLethal leaves at least 1 hp. Returns the rounded damage dealt. */
  function applyDamage(match, index, damage, { pierce = false, nonLethal = false } = {}) {
    const ram = match.rams[index];
    const foe = match.rams[1 - index];
    if (ram.armorTicks > 0 && !pierce) {
      const reflected = damage * 0.75;
      damage *= 0.35;
      foe.hp = Math.max(1, foe.hp - reflected);
      emit(match, "reflect", { ram: 1 - index, damage: Math.round(reflected) });
    }
    ram.hp = Math.max(nonLethal ? 1 : 0, ram.hp - damage);
    ram.mp = clamp(ram.mp + damage * 0.85, 0, 100);
    if (ram.hp <= 0 && match.phase === "fight") endRound(match, 1 - index);
    return Math.round(damage);
  }

  function endRound(match, winner) {
    match.phase = "ko";
    match.phaseTick = 0;
    match.winner = winner;
    match.wins[winner]++;
    emit(match, "ko", { ram: 1 - winner });
  }

  function startDash(ram, power, dashKind, dashCount = 1) {
    setState(ram, "dash");
    ram.dashKind = dashKind;
    ram.dashesLeft = dashCount;
    ram.vx = 0;
    if (!dashKind) {
      if (ram.stamina < 8) power *= 0.45; // out of stamina
      ram.stamina = Math.max(0, ram.stamina - 11 - power * 0.13);
    }
    ram.power = clamp(power, 6, 100);
  }

  function useSkill(match, index, predicting) {
    const ram = match.rams[index];
    if (ram.id === GUNTUR) {
      startDash(ram, 100, "thunder");
      return;
    }
    if (ram.id === KILAT) {
      startDash(ram, 62, "triple", 3);
      return;
    }
    setState(ram, "idle");
    if (predicting) return;

    if (ram.id === BEDUG) {
      quake(match, index);
    } else if (ram.id === JAMU) {
      ram.healTicks = 90;
      ram.stamina = 100;
      emit(match, "heal", { ram: index });
    } else if (ram.id === BAJA) {
      ram.armorTicks = 330;
      emit(match, "armor", { ram: index });
    } else {
      bleat(match, index);
    }
  }

  function quake(match, index) {
    const foeIndex = 1 - index;
    const foe = match.rams[foeIndex];
    const wasGuarding = foe.state === "guard";
    const damage = applyDamage(match, foeIndex, 9);
    emit(match, "quake", { ram: foeIndex, damage });
    if (match.phase === "fight") {
      setState(foe, "stun", wasGuarding ? 45 : 88);
      foe.vx = facingOf(index) * 0.05;
    }
    match.freeze = 6;
  }

  function bleat(match, index) {
    const foeIndex = 1 - index;
    const foe = match.rams[foeIndex];
    const damage = applyDamage(match, foeIndex, 7);
    emit(match, "bleat", { ram: foeIndex, damage });
    if (match.phase === "fight") setState(foe, "hurt", 44);
    foe.vx = facingOf(index) * 0.34;
    foe.mp = Math.max(0, foe.mp - 25);
    foe.stamina = Math.max(0, foe.stamina - 40);
    match.freeze = 5;
  }

  function updateRam(match, index, input, predicting) {
    const ram = match.rams[index];
    ram.stateTick++;
    updateTimers(ram);
    bufferInput(ram, input);
    if (canAct(ram)) startAction(match, index, input, predicting);
    updateState(match, index, predicting);
    ram.x = clamp(ram.x, -WALL_X, WALL_X);
  }

  function updateTimers(ram) {
    if (ram.armorTicks > 0) ram.armorTicks--;
    if (ram.healTicks > 0) {
      ram.healTicks--;
      ram.hp = Math.min(RAMS[ram.id].hp, ram.hp + 27 / 90);
    }
    if (ram.guardCooldown > 0) ram.guardCooldown--;
    if (ram.attackBuffer > 0) ram.attackBuffer--;
    if (ram.skillBuffer > 0) ram.skillBuffer--;
  }

  /* Remember presses for a few ticks, so one made slightly too early still counts. */
  function bufferInput(ram, input) {
    if (input.attackCount !== ram.lastAttack) {
      ram.lastAttack = input.attackCount;
      ram.attackBuffer = 14;
      ram.bufferedPower = clamp(+input.power || 0, 0, 100);
    }
    if (input.skillCount !== ram.lastSkill) {
      ram.lastSkill = input.skillCount;
      ram.skillBuffer = 20;
    }
  }

  function startAction(match, index, input, predicting) {
    const ram = match.rams[index];
    const previousState = ram.state;
    const wasGuarding = previousState === "guard";
    const canGuard = wasGuarding || (ram.guardCooldown <= 0 && ram.stamina > 12);

    if (ram.skillBuffer > 0 && ram.mp >= 100) {
      ram.mp = 0;
      ram.skillBuffer = 0;
      setState(ram, "cast", 26);
      if (!predicting) emit(match, "cast", { ram: index });
    } else if (ram.attackBuffer > 0) {
      ram.attackBuffer = 0;
      startDash(ram, ram.bufferedPower, "");
    } else if (input.guard && canGuard) {
      if (!wasGuarding) setState(ram, "guard");
    } else if (input.charge) {
      if (previousState !== "charge") setState(ram, "charge");
    } else if (previousState !== "idle") {
      setState(ram, "idle");
    }

    if (wasGuarding && ram.state !== "guard") ram.guardCooldown = 24;
  }

  function updateState(match, index, predicting) {
    const ram = match.rams[index];
    const { speed } = RAMS[ram.id];
    const facing = facingOf(index);
    const homeX = -facing * HOME_X;
    const finished = ram.stateTick >= ram.stateDuration;

    switch (ram.state) {
      case "idle":
        ram.x = moveToward(ram.x, homeX, 0.04 * speed);
        ram.stamina = Math.min(100, ram.stamina + 0.42);
        break;
      case "charge":
        ram.chargeTicks++;
        ram.x = moveToward(ram.x, -facing * CHARGE_X, 0.03 * speed);
        ram.stamina = Math.min(100, ram.stamina + 0.12);
        break;
      case "guard":
        ram.stamina -= 0.24;
        if (ram.stamina <= 0) {
          ram.stamina = 0;
          ram.guardCooldown = 70;
          setState(ram, "idle");
        }
        break;
      case "dash":
        updateDash(ram, facing);
        break;
      case "recover":
        ram.x = moveToward(ram.x, homeX, 0.05 * speed);
        ram.stamina = Math.min(100, ram.stamina + 0.2);
        if (finished) setState(ram, "idle");
        break;
      case "hurt":
        slide(match, index, predicting);
        if (finished) setState(ram, "idle");
        break;
      case "stun":
        slide(match, index, predicting);
        ram.stamina = Math.min(100, ram.stamina + 0.3);
        if (finished) setState(ram, "idle");
        break;
      case "cast":
        if (finished) useSkill(match, index, predicting);
        break;
    }
  }

  function updateDash(ram, facing) {
    if (ram.stateTick < 0) {
      ram.x -= facing * 0.075;
      return;
    }
    const windupTicks = ram.dashKind ? 4 : 9;
    if (ram.stateTick < windupTicks) {
      ram.x -= facing * 0.012;
      return;
    }
    const maxSpeed = dashSpeed(ram) * RAMS[ram.id].speed;
    ram.vx = Math.min(maxSpeed, ram.vx + maxSpeed / 11);
    ram.x += facing * ram.vx;
  }

  function dashSpeed(ram) {
    if (ram.dashKind === "thunder") return 0.27;
    if (ram.dashKind) return 0.19;
    return 0.105 + (0.06 * ram.power) / 100;
  }

  /* Knockback, bouncing off the wall. */
  function slide(match, index, predicting) {
    const ram = match.rams[index];
    ram.x += ram.vx;
    ram.vx *= 0.9;
    if (Math.abs(ram.x) <= WALL_X) return;

    const hitHard = Math.abs(ram.vx) > 0.075;
    ram.x = Math.sign(ram.x) * WALL_X;
    ram.vx *= -0.45;
    if (hitHard && !predicting && match.phase === "fight") {
      const damage = applyDamage(match, index, 4, { pierce: true, nonLethal: true });
      emit(match, "wall", { ram: index, damage });
    }
  }

  /* After a strike lands: the attacker recovers, or strikes again during a triple dash. */
  function finishStrike(ram, recoverTicks) {
    if (ram.dashesLeft > 1) {
      ram.dashesLeft--;
      ram.stateTick = -13;
      ram.vx = 0;
    } else {
      setState(ram, "recover", recoverTicks);
    }
  }

  function resolveContact(match) {
    const [left, right] = match.rams;
    const x = (left.x + right.x) / 2;
    const leftStrikes = isStriking(left);
    if (leftStrikes && isStriking(right)) resolveClash(match, x);
    else resolveStrike(match, leftStrikes ? 0 : 1, x);
  }

  function clashPower(ram) {
    const bonus = ram.dashKind === "thunder" ? THUNDER_CLASH_BONUS : 0;
    return (ram.power * (1 + RAMS[ram.id].attack)) / 2 + bonus;
  }

  /* Horns against horns. */
  function resolveClash(match, x) {
    const [left, right] = match.rams;
    const difference = clashPower(left) - clashPower(right);
    left.mp = clamp(left.mp + 9, 0, 100);
    right.mp = clamp(right.mp + 9, 0, 100);

    if (Math.abs(difference) < 7) {
      applyDamage(match, 0, 4, { pierce: true, nonLethal: true });
      applyDamage(match, 1, 4, { pierce: true, nonLethal: true });
      emit(match, "tie", { x, power: Math.max(left.power, right.power) });
      left.dashesLeft = 1;
      right.dashesLeft = 1;
      setState(left, "hurt", 34);
      setState(right, "hurt", 34);
      left.vx = -0.15;
      right.vx = 0.15;
    } else {
      const winnerIndex = difference > 0 ? 0 : 1;
      const loserIndex = 1 - winnerIndex;
      const winner = match.rams[winnerIndex];
      const loser = match.rams[loserIndex];
      const baseDamage = strikeDamage(winner.power, RAMS[winner.id].attack) * 0.7;
      const marginDamage = Math.min(40, Math.abs(difference)) * 0.09;
      const damage = applyDamage(match, loserIndex, baseDamage + marginDamage);
      emit(match, "clash", {
        x,
        ram: loserIndex,
        damage,
        power: winner.power,
        strong: winner.power >= STRONG_POWER ? 1 : 0,
      });
      loser.dashesLeft = 1;
      if (match.phase === "fight") setState(loser, "hurt", 40);
      loser.vx = facingOf(winnerIndex) * (0.12 + (0.15 * winner.power) / 100);
      finishStrike(winner, 30);
    }
    match.freeze = 9;
  }

  function resolveStrike(match, attackerIndex, x) {
    const defenderIndex = 1 - attackerIndex;
    const attacker = match.rams[attackerIndex];
    const defender = match.rams[defenderIndex];
    if (defender.state === "guard" && attacker.dashKind !== "thunder") {
      resolveBlock(match, attackerIndex, x);
      return;
    }

    let rawDamage = attackDamage(attacker);
    if (defender.state === "stun") rawDamage *= 1.2;
    else if (defender.state === "charge") rawDamage *= 1.1;

    const strong = attacker.power >= STRONG_POWER ? 1 : 0;
    const damage = applyDamage(match, defenderIndex, rawDamage);
    emit(match, "hit", {
      x,
      ram: defenderIndex,
      damage,
      power: attacker.power,
      strong,
      dashKind: attacker.dashKind,
    });

    const mpGain = attacker.power * (attacker.dashKind ? 0.03 : 0.17);
    attacker.mp = clamp(attacker.mp + mpGain, 0, 100);
    if (match.phase === "fight") setState(defender, "hurt", 30);
    defender.dashesLeft = 1;
    const knockback = 0.07 + (0.16 * attacker.power) / 100;
    const knockbackScale = attacker.dashKind === "triple" ? 0.6 : 1;
    defender.vx = facingOf(attackerIndex) * knockback * knockbackScale;
    match.freeze = strong ? 10 : 6;
    finishStrike(attacker, 32);
  }

  function attackDamage(attacker) {
    if (attacker.dashKind === "thunder") return 23;
    if (attacker.dashKind === "triple") return 12;
    return strikeDamage(attacker.power, RAMS[attacker.id].attack);
  }

  function resolveBlock(match, attackerIndex, x) {
    const defenderIndex = 1 - attackerIndex;
    const attacker = match.rams[attackerIndex];
    const defender = match.rams[defenderIndex];
    const facing = facingOf(attackerIndex);

    if (defender.stateTick <= PERFECT_BLOCK_TICKS) {
      defender.mp = clamp(defender.mp + 22, 0, 100);
      defender.stamina = Math.min(100, defender.stamina + 20);
      emit(match, "perfectBlock", { x, ram: attackerIndex });
      attacker.dashesLeft = 1;
      setState(attacker, "stun", 78);
      attacker.vx = -facing * 0.13;
      match.freeze = 10;
      return;
    }

    const rawDamage = attackDamage(attacker);
    defender.stamina -= 8 + attacker.power * 0.4;
    if (defender.stamina <= 0) {
      defender.stamina = 0;
      defender.guardCooldown = 40;
      const damage = applyDamage(match, defenderIndex, rawDamage * 0.7);
      emit(match, "guardBreak", { x, ram: defenderIndex, damage, power: attacker.power });
      if (match.phase === "fight") setState(defender, "stun", 58);
      defender.vx = facing * 0.14;
    } else {
      const chipRatio = attacker.power >= STRONG_POWER ? 0.36 : 0.18;
      const damage = applyDamage(match, defenderIndex, rawDamage * chipRatio, { nonLethal: true });
      emit(match, "block", { x, ram: defenderIndex, damage, power: attacker.power });
      defender.x += facing * 0.12;
    }
    attacker.mp = clamp(attacker.mp + 4, 0, 100);
    match.freeze = 6;
    finishStrike(attacker, 50);
  }

  /* predicting = true is used by the guest to guess ahead: no damage and no events. */
  function step(match, inputs, predicting) {
    match.tick++;
    if (match.freeze > 0) {
      match.freeze--;
      return;
    }
    match.phaseTick++;
    switch (match.phase) {
      case "ready":
        stepReady(match, inputs, predicting);
        break;
      case "ko":
        stepKo(match, inputs, predicting);
        break;
      case "over":
        match.rams.forEach((ram) => ram.stateTick++);
        break;
      default:
        stepFight(match, inputs, predicting);
    }
  }

  function stepReady(match, inputs, predicting) {
    match.rams.forEach((ram, i) => {
      ram.x = moveToward(ram.x, -facingOf(i) * HOME_X, 0.028);
      ram.stateTick++;
    });
    syncInputCounters(match, inputs);
    if (match.phaseTick >= READY_TICKS) {
      match.phase = "fight";
      match.phaseTick = 0;
      if (!predicting) emit(match, "go");
    }
  }

  function stepKo(match, inputs, predicting) {
    match.rams.forEach((ram, i) => {
      ram.stateTick++;
      const lost = i !== match.winner;
      if (lost && ram.state !== "ko") setState(ram, "ko");
      if (!lost && ram.state !== "win" && match.phaseTick > 30) setState(ram, "win");
      if (lost) ram.x += ram.vx;
      ram.x = clamp(ram.x, -WALL_X, WALL_X);
      ram.vx *= 0.92;
    });
    if (predicting || match.phaseTick < KO_TICKS) return;
    if (match.wins[match.winner] >= WINS_NEEDED) {
      match.phase = "over";
      match.phaseTick = 0;
    } else {
      startNextRound(match, inputs);
    }
  }

  function stepFight(match, inputs, predicting) {
    updateRam(match, 0, inputs[0], predicting);
    updateRam(match, 1, inputs[1], predicting);
    if (match.phase !== "fight") return;

    const [left, right] = match.rams;
    if (right.x - left.x <= CONTACT_GAP) {
      const anyStrike = isStriking(left) || isStriking(right);
      if (anyStrike && !predicting) resolveContact(match);
      else separate(left, right);
    }

    if (predicting) {
      if (match.clock > 1) match.clock--;
      return;
    }
    if (match.phase === "fight" && --match.clock <= 0) {
      const [leftHealth, rightHealth] = match.rams.map((ram) => ram.hp / RAMS[ram.id].hp);
      emit(match, "timeUp");
      endRound(match, leftHealth >= rightHealth ? 0 : 1);
    }
  }

  /* Undo the overlap. A lone striker is held at contact distance: this only happens while
     predicting, when the guest waits for the host to decide the outcome. */
  function separate(left, right) {
    const overlap = CONTACT_GAP - (right.x - left.x);
    const leftStrikes = isStriking(left);
    const rightStrikes = isStriking(right);
    if (leftStrikes && !rightStrikes) {
      left.x -= overlap;
    } else if (rightStrikes && !leftStrikes) {
      right.x += overlap;
    } else {
      left.x -= overlap / 2;
      right.x += overlap / 2;
    }
  }

  /* Computer opponent. It uses the same buttons as a player.
     attackDelay and aimPower are [base, random extra]; guardChance and perfectChance are odds. */
  const DIFFICULTIES = [
    {
      attackDelay: [55, 60],
      aimPower: [35, 45],
      guardChance: 0.28,
      reactionTicks: 20,
      perfectChance: 0.05,
      skillDelay: 150,
    },
    {
      attackDelay: [22, 45],
      aimPower: [55, 42],
      guardChance: 0.5,
      reactionTicks: 14,
      perfectChance: 0.2,
      skillDelay: 70,
    },
    {
      attackDelay: [6, 24],
      aimPower: [78, 22],
      guardChance: 0.72,
      reactionTicks: 9,
      perfectChance: 0.42,
      skillDelay: 25,
    },
  ];

  /* memory starts as {} and carries the computer's plans from one tick to the next. */
  function computerInput(match, index, difficulty, memory, random = Math.random) {
    const level = DIFFICULTIES[difficulty];
    const me = match.rams[index];
    const foe = match.rams[1 - index];
    if (!memory.input) memory.input = createInput();
    const input = memory.input;

    if (match.phase !== "fight") {
      input.charge = false;
      input.guard = false;
      memory.attackWait = 20 + random() * 30;
      memory.sawStrike = false;
      return input;
    }

    const foeStrikes = isStriking(foe);
    if (foeStrikes && !memory.sawStrike) {
      memory.sawStrike = true;
      memory.reaction = chooseReaction(level, random);
      memory.reactionWait = level.reactionTicks * (0.7 + random() * 0.8);
    }
    if (!foeStrikes) {
      memory.sawStrike = false;
      if (input.guard && --memory.guardHold <= 0) input.guard = false;
    }
    if (foeStrikes && memory.reaction && foe.dashKind !== "thunder") {
      memory.reactionWait--;
      const distance = Math.abs(foe.x - me.x) - CONTACT_GAP;
      const ticksToImpact = distance / Math.max(0.05, foe.vx);
      const timeToGuard = memory.reaction === "guard" || ticksToImpact < 9;
      if (memory.reactionWait <= 0 && timeToGuard) {
        input.charge = false;
        input.guard = true;
        memory.guardHold = 8;
        return input;
      }
    }

    if (me.mp >= 100 && canAct(me)) {
      if (memory.skillWait == null) memory.skillWait = level.skillDelay * (0.5 + random());
      else memory.skillWait--;
      if (memory.skillWait <= 0 && isSkillUseful(me, foe)) {
        input.skillCount++;
        memory.skillWait = null;
        input.charge = false;
        input.guard = false;
        return input;
      }
    }

    if (input.guard) return input;
    if (me.state === "charge" && input.charge) {
      releaseWhenReady(me, foe, level, memory, random);
      return input;
    }
    if (!canAct(me)) {
      input.charge = false;
      return input;
    }
    if (me.stamina < 22 && foe.state !== "stun") return input;

    if (foe.state === "stun") memory.attackWait = 0;
    memory.attackWait--;
    // NaN when the computer joins mid-fight with an empty memory: attack right away.
    if (memory.attackWait <= 0 || Number.isNaN(memory.attackWait)) {
      input.charge = true;
      memory.previousPower = 0;
      memory.targetPower = Math.min(98, chooseTargetPower(foe, level, random));
    }
    return input;
  }

  function chooseReaction(level, random) {
    if (random() >= level.guardChance) return "";
    return random() < level.perfectChance ? "perfectBlock" : "guard";
  }

  function isSkillUseful(me, foe) {
    if (me.id === JAMU) return me.hp < RAMS[JAMU].hp * 0.7;
    if (me.id === BAJA) return foe.state === "charge" || isStriking(foe);
    return foe.state !== "cast";
  }

  /* Interrupting a charging foe calls for a quick, weak strike. */
  function chooseTargetPower(foe, level, random) {
    if (foe.state === "charge" && random() < 0.35) return 38;
    const [base, extra] = level.aimPower;
    return base + random() * extra;
  }

  function releaseWhenReady(me, foe, level, memory, random) {
    const { input } = memory;
    const power = chargePower(me.chargeTicks, me.id);
    const stunIsEnding = foe.state === "stun" && foe.stateDuration - foe.stateTick < 48;
    const pastPeak = power < memory.previousPower;
    if (power >= memory.targetPower || (stunIsEnding && power > 45) || (pastPeak && power > 20)) {
      input.power = power;
      input.attackCount++;
      input.charge = false;
      const [base, extra] = level.attackDelay;
      memory.attackWait = base + random() * extra;
    }
    memory.previousPower = power;
  }

  /* Compact form for the network: each ram becomes an array in this order.
     The order is the wire format, so both players must run the same version. */
  const RAM_FIELDS = [
    "id",
    "x",
    "vx",
    "hp",
    "mp",
    "stamina",
    "state",
    "stateTick",
    "stateDuration",
    "power",
    "chargeTicks",
    "dashKind",
    "dashesLeft",
    "guardCooldown",
    "armorTicks",
    "healTicks",
    "lastAttack",
    "lastSkill",
    "attackBuffer",
    "bufferedPower",
    "skillBuffer",
  ];

  const roundValue = (value) =>
    typeof value === "number" ? Math.round(value * 1000) / 1000 : value;

  const roundValues = (object) =>
    Object.fromEntries(Object.entries(object).map(([key, value]) => [key, roundValue(value)]));

  function pack(match) {
    return {
      ...match,
      wins: match.wins.slice(),
      events: match.events.map(roundValues),
      rams: match.rams.map((ram) => RAM_FIELDS.map((field) => roundValue(ram[field]))),
    };
  }

  /* Packets come from another player: missing or mistyped ram values fall back to a new ram's. */
  function unpackRam(packedRam, index) {
    const values = Array.isArray(packedRam) ? packedRam : [];
    const id = Number.isInteger(values[0]) && RAMS[values[0]] ? values[0] : 0;
    const ram = createRam(id, index);
    RAM_FIELDS.forEach((field, i) => {
      if (field !== "id" && typeof values[i] === typeof ram[field]) ram[field] = values[i];
    });
    return ram;
  }

  function unpack(packed) {
    const match = JSON.parse(JSON.stringify(packed));
    const packedRams = Array.isArray(match.rams) ? match.rams : [];
    match.rams = [0, 1].map((i) => unpackRam(packedRams[i], i));
    return match;
  }

  const api = {
    RAMS,
    WALL_X,
    CONTACT_GAP,
    HOME_X,
    STRONG_POWER,
    READY_TICKS,
    ROUND_TICKS,
    createInput,
    chargePower,
    createMatch,
    step,
    computerInput,
    pack,
    unpack,
    canAct,
    clamp,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.Sim = api;
})(typeof self !== "undefined" ? self : this);
