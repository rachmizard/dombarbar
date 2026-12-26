  /* ---------- PROTOTYPE, throwaway: the Career farm, mini-games and panels ----------
     build.mjs puts this file inside game.js, so it shares its canvas, camera and effects. */
  const career = {
    run: null,
    scene: null, // what the canvas shows; null hands it back to the match view
    t: 0, // ticks since the scene started
    view: "home", // what the panel shows
    opponent: 0,
    result: null,
    log: [],
    startedAt: 0,
    mini: null,
    palette: 0,
    fade: 0, // covers the change of daylight
    foam: [],
  };
  const LAMB_SIZE = 0.86;
  const BREED_LABELS = ["Garut", "Gempal", "Pelari", "Gimbal", "Tanduk besi", "Etawa"];
  const START_NAMES = ["Ucok", "Bejo", "Kliwon", "Sapri", "Otong", "Entis"];
  const newRamChoice = { ram: 0, name: START_NAMES[randomInt(START_NAMES.length)] };
  const actor = {
    x: 0, facing: 1, gaitPhase: 0, gait: 0, headDown: 0.08, lean: 0, lift: 0,
    eyes: "normal", mouth: 0, scaleX: 1, scaleY: 1, lying: 0,
    goal: { gait: 0, headDown: 0.08, lean: 0, lift: 0, scaleX: 1, scaleY: 1, lying: 0 },
    plan: null,
  };
  const ease = (t) => t * t * (3 - 2 * t);
  const careerLook = () => {
    const { run } = career;
    if (!run) return { ...defaultLook(newRamChoice.ram), isLamb: true };
    return {
      ...defaultLook(run.ram),
      isLamb: true,
      dirt: clamp((62 - run.condition.clean) / 50, 0, 0.85),
    };
  };
  const note = (text) => career.log.push(`Hari ${career.run.day}: ${text}`);

  /* ---------- scenes: one step per tick ---------- */
  function setScene(name) {
    career.scene = name;
    career.t = 0;
    career.foam = [];
    actor.plan = null;
  }
  function walkTo(x, speed = 0.022) {
    const distance = x - actor.x;
    if (Math.abs(distance) <= speed) {
      actor.x = x;
      return true;
    }
    actor.facing = Math.sign(distance);
    actor.x += actor.facing * speed;
    actor.goal.gait = clamp(speed * 16, 0.35, 1);
    actor.gaitPhase += speed * 6.5;
    return false;
  }
  function planIdle() {
    const { happy, fed } = career.run.condition;
    const roll = Math.random();
    if (roll < 0.4) actor.plan = { kind: "walk", x: -1.1 + Math.random() * 2.2, until: career.t + 400 };
    else if (roll < 0.62) actor.plan = { kind: "graze", until: career.t + 130 };
    else if (roll < 0.8 && happy > 60) actor.plan = { kind: "hop", until: career.t + 60 };
    else actor.plan = { kind: "stand", until: career.t + 90 + randomInt(120) };
    if (fed < 30 && roll > 0.7) floatText("Laper...", actor.x, 2.35, "#fff", 0.42);
  }
  const SCENES = {
    choose() {
      if (career.t % 210 === 150) actor.plan = { kind: "hop", until: career.t + 40 };
      followPlan();
    },
    farm() {
      if (career.run.sickDays) {
        actor.eyes = "hurt";
        actor.goal.headDown = 0.5;
        actor.goal.lying = 1;
        return;
      }
      if (!actor.plan || career.t > actor.plan.until) planIdle();
      followPlan();
      if (career.run.condition.happy < 30) {
        actor.eyes = "hurt";
        actor.goal.headDown = Math.max(actor.goal.headDown, 0.4);
      }
    },
    eat() {
      if (career.t < 10) return;
      if (!career.eating) {
        if (!walkTo(0.85, 0.045)) return;
        career.eating = career.t;
      }
      const t = career.t - career.eating;
      actor.facing = 1;
      actor.goal.headDown = 0.86 + Math.sin(t * 0.5) * 0.08;
      actor.mouth = Math.abs(Math.sin(t * 0.4));
      if (t % 14 === 5) {
        GameAudio.play("munch");
        burst(1.95, 0.85, 3, "#7ccb3f", 1.6, 0.07);
      }
      if (t === 40) {
        floatText(`+${career.gained} Kenyang`, actor.x, 2.35, "#c9f58d", 0.5);
        renderFarm();
      }
      if (t > 115) finishScene(true);
    },
    bath() {
      if (!walkTo(0, 0.05)) return;
      actor.facing = 1;
      actor.eyes = career.t % 90 < 60 ? "happy" : "normal";
      if (career.rinse) {
        career.rinse++;
        if (career.rinse === 26) career.foam = [];
        if (career.rinse > 30 && career.rinse < 70) {
          actor.goal.lean = Math.sin(career.rinse * 0.9) * 0.12; // shakes itself dry
          if (career.rinse % 3 === 0) burst(actor.x, 1.2, 2, "#bfefff", 4, 0.06);
        }
        if (career.rinse > 90) finishScene(true);
      }
    },
    play() {
      const cycle = 44;
      if (career.t < 20) return void walkTo(-0.9, 0.05);
      const t = career.t - 20;
      const phase = (t % cycle) / cycle;
      actor.facing = 1;
      if (phase < 0.2) actor.goal.lift = 34 * Math.sin((phase / 0.2) * Math.PI);
      actor.goal.headDown = phase > 0.8 || phase < 0.1 ? 0.6 : 0;
      actor.eyes = "happy";
      if (t % cycle === 0 && t < cycle * 4) {
        GameAudio.play("boing");
        GameAudio.bleat(520 + t, 0.18, 0.18);
        burst(0.2, 1.45, 5, "#fff6c9", 2, 0.06);
      }
      if (t === cycle * 2) {
        floatText(`+${career.gained} Senang`, actor.x, 2.6, "#ffcf1f", 0.5);
        renderFarm();
      }
      if (t > cycle * 4) finishScene(true);
    },
    sleep() {
      if (career.t === 20) setDaylight(2);
      if (career.t < 30) return void walkTo(-0.6, 0.05);
      actor.eyes = "happy";
      actor.goal.lying = 1;
      actor.goal.headDown = 0.55;
      actor.goal.scaleY = 1 + Math.sin(career.t * 0.05) * 0.03;
      if (career.t % 48 === 0) floatText("z", actor.x + 0.9, 1.5, "#fff", 0.5);
      if (career.t === 200) {
        setDaylight(0);
        showMorning();
      }
    },
    strength: stepStrength,
    stamina: stepStamina,
  };
  function followPlan() {
    const { plan } = actor;
    if (!plan) return;
    if (plan.kind === "walk" && walkTo(plan.x)) plan.until = Math.min(plan.until, career.t + 60);
    if (plan.kind === "graze") {
      actor.goal.headDown = 0.95;
      actor.mouth = Math.abs(Math.sin(career.t * 0.25)) * 0.5;
    }
    if (plan.kind === "hop") {
      actor.goal.lift = Math.abs(Math.sin(career.t * 0.16)) * 26;
      actor.eyes = "happy";
    }
  }
  function stepCareer() {
    career.t++;
    Object.assign(actor.goal, { gait: 0, headDown: 0.08, lean: 0, lift: 0, scaleX: 1, scaleY: 1, lying: 0 });
    actor.goal.scaleY = 1 + Math.sin(time * 3) * 0.012;
    actor.eyes = "normal";
    actor.mouth = 0;
    SCENES[career.scene]();
    actor.gait += (actor.goal.gait - actor.gait) * 0.3;
    actor.headDown += (actor.goal.headDown - actor.headDown) * 0.25;
    actor.lean += (actor.goal.lean - actor.lean) * 0.35;
    actor.lift += (actor.goal.lift - actor.lift) * 0.5;
    actor.scaleX += (actor.goal.scaleX - actor.scaleX) * 0.35;
    actor.scaleY += (actor.goal.scaleY - actor.scaleY) * 0.35;
    actor.lying += (actor.goal.lying - actor.lying) * 0.08;
    career.fade = Math.max(0, career.fade - 0.035);
  }
  function setDaylight(palette) {
    if (career.palette === palette) return;
    career.palette = palette;
    career.fade = 1;
  }
  const daylight = () => (career.run && career.run.actions <= 1 ? 1 : 0);
  function finishScene(isHappy) {
    career.eating = 0;
    career.rinse = 0;
    setScene("farm");
    setDaylight(daylight());
    if (isHappy) {
      actor.plan = { kind: "hop", until: 40 };
      GameAudio.bleat(470, 0.3, 0.22);
    }
    showView("home");
  }

  /* ---------- mini-game: strength ----------
     Same button and gauge as a match: hold, release near the top. */
  const POST_X = 1.5;
  const STRENGTH_SPEEDS = [0.85, 1.05, 1.25, 1.45, 1.7];
  const STRENGTH_HOME = -1.1;
  function gaugePower({ chargeTicks, round }) {
    return Sim.chargePower(chargeTicks, 0, { chargeSpeed: STRENGTH_SPEEDS[Math.min(round, 4)] });
  }
  function startStrength() {
    career.mini = { kind: "strength", round: 0, phase: "ready", wait: 0, chargeTicks: 0, power: 0, scores: [], tilt: 0, tiltSpeed: 0 };
    setScene("strength");
  }
  function stepStrength() {
    const { mini } = career;
    mini.tiltSpeed += -mini.tilt * 0.09 - mini.tiltSpeed * 0.09;
    mini.tilt += mini.tiltSpeed;
    if (mini.phase === "ready") {
      if (walkTo(STRENGTH_HOME, 0.06)) actor.facing = 1;
      else return;
      if (mini.held) {
        mini.phase = "charge";
        mini.chargeTicks = 0;
      }
    } else if (mini.phase === "charge") {
      mini.chargeTicks++;
      const power = gaugePower(mini);
      actor.goal.headDown = 0.25 + power / 260;
      actor.goal.lean = 0.04 + power / 500;
      actor.goal.gait = 0.15;
      actor.eyes = "angry";
      if (power > 88 && !reducedMotion.matches) actor.goal.lift = Math.random() * 5;
      actor.x = Math.max(STRENGTH_HOME - 0.35, actor.x - 0.008);
      if (Math.random() < 0.15) burst(actor.x - 0.6, 0.05, 1, DUST, 0.9, 0.16);
      if (!mini.held) {
        mini.power = power;
        mini.phase = "dash";
        GameAudio.play("run");
      }
    } else if (mini.phase === "dash") {
      actor.goal.headDown = 1;
      actor.eyes = "angry";
      actor.goal.gait = 1;
      actor.gaitPhase += 0.8;
      actor.x += 0.12 + mini.power / 900;
      if (Math.random() < 0.4) burst(actor.x - 0.7, 0.05, 1, DUST, 1.2, 0.2);
      if (actor.x >= POST_X - 1.28) {
        actor.x = POST_X - 1.28;
        hitPost(mini);
      }
    } else if (mini.phase === "recoil") {
      actor.goal.headDown = 0.2;
      actor.x -= 0.02 * Math.max(0, 1 - mini.wait / 14);
      if (++mini.wait > 34) {
        mini.wait = 0;
        mini.phase = mini.round >= STRENGTH_SPEEDS.length ? "done" : "ready";
        renderFarm();
      }
    } else {
      actor.eyes = "happy";
      if (++mini.wait > 45) finishTraining();
    }
  }
  function hitPost(mini) {
    const { power } = mini;
    const isStrong = power >= Sim.STRONG_POWER;
    mini.scores.push(isStrong ? 1 : (power / 100) * 0.7);
    mini.round++;
    mini.phase = "recoil";
    mini.wait = 0;
    mini.tiltSpeed += 0.05 + power / 900;
    burst(POST_X - 0.35, 1.15, 8 + power / 8, "#e8c98d", 2 + power / 30, 0.08);
    burst(POST_X - 0.35, 1.15, 6, "#fff6c9", 3 + power / 28, 0.06);
    if (isStrong) floatText("Mantap!", POST_X - 0.5, 2.7, "#ffcf1f", 0.72);
    else floatText(power < 45 ? "Kurang lama" : "Hampir", POST_X - 0.5, 2.6, "#fff", 0.46);
    shakeCamera(0.06 + power / 420);
    GameAudio.play("impact", power / 100);
    if (isStrong) GameAudio.play("cheer");
    vibrate(isStrong ? 50 : 20);
  }

  /* ---------- mini-game: stamina ----------
     A sack swings at the ram: raise the guard just before it lands. */
  const PIVOT = { x: 1.42, y: 3.95, length: 2.7 };
  const SWING_TICKS = [58, 48, 54, 40, 46, 34];
  const PULLED_ANGLE = 0.95;
  function startStamina() {
    career.mini = { kind: "stamina", round: 0, phase: "ready", wait: 0, delay: 50, angle: 0.1, scores: [], held: false, heldTicks: 0 };
    setScene("stamina");
  }
  function stepStamina() {
    const { mini } = career;
    if (!walkTo(0.1, 0.06)) return;
    actor.facing = 1;
    mini.heldTicks = mini.held ? mini.heldTicks + 1 : 0;
    if (mini.held) {
      actor.goal.headDown = 0.95;
      actor.goal.lean = -0.05;
      actor.goal.scaleX = 1.05;
      actor.goal.scaleY = 0.95;
      actor.eyes = "angry";
    }
    mini.wait++;
    if (mini.phase === "ready") {
      mini.angle += (PULLED_ANGLE - mini.angle) * 0.09;
      if (mini.wait > mini.delay) {
        mini.phase = "swing";
        mini.wait = 0;
      }
    } else if (mini.phase === "swing") {
      const ticks = SWING_TICKS[mini.round];
      mini.angle = PULLED_ANGLE * Math.cos((Math.PI / 2) * Math.min(1, mini.wait / ticks));
      if (mini.wait >= ticks) hitRam(mini);
    } else if (mini.phase === "bounce") {
      mini.angle = mini.bounce * Math.sin(Math.min(1, mini.wait / 24) * (Math.PI / 2));
      if (mini.wasHit) {
        actor.eyes = "hurt";
        actor.mouth = 0.8;
        actor.goal.lean = 0.24 * Math.max(0, 1 - mini.wait / 26);
      }
      if (mini.wait > 34) {
        mini.wait = 0;
        mini.delay = 26 + randomInt(46);
        mini.phase = mini.round >= SWING_TICKS.length ? "done" : "ready";
        renderFarm();
      }
    } else {
      actor.eyes = "happy";
      mini.angle *= 0.96;
      if (mini.wait > 45) finishTraining();
    }
  }
  function hitRam(mini) {
    const isPerfect = mini.held && mini.heldTicks <= 14;
    const contactX = PIVOT.x - 0.3;
    mini.wasHit = !mini.held;
    mini.scores.push(isPerfect ? 1 : mini.held ? 0.5 : 0);
    mini.bounce = isPerfect ? 0.9 : mini.held ? 0.5 : 0.25;
    mini.round++;
    mini.phase = "bounce";
    mini.wait = 0;
    if (isPerfect) {
      burst(contactX, 1.4, 18, "#8df0ff", 5, 0.08);
      floatText("Tangkis pas!", contactX - 0.4, 2.7, "#8df0ff", 0.62);
      GameAudio.play("perfectBlock");
      shakeCamera(0.12);
    } else if (mini.held) {
      burst(contactX, 1.3, 8, "#cfe9ff", 3, 0.07);
      floatText("Terlalu cepat", contactX - 0.4, 2.6, "#cfe9ff", 0.46);
      GameAudio.play("block");
      shakeCamera(0.06);
    } else {
      burst(contactX, 1.2, 14, "#fff6c9", 4, 0.08);
      floatText("Kena!", contactX - 0.4, 2.6, "#fff", 0.55);
      GameAudio.play("impact", 0.7);
      GameAudio.bleat(330, 0.3, 0.25);
      shakeCamera(0.2);
      vibrate(50);
    }
  }
  const TRAINING = {
    strength: {
      start: startStrength, rounds: STRENGTH_SPEEDS.length, button: "Seruduk", good: "Mantap",
      help: "Tahan, lalu lepas saat power di puncak.",
    },
    stamina: {
      start: startStamina, rounds: SWING_TICKS.length, button: "Tangkis", good: "Tangkis pas",
      help: "Tekan tepat sebelum karung sampai. Jangan ditahan dari awal.",
    },
  };
  function finishTraining() {
    const { kind, scores } = career.mini;
    applyTraining(kind, scores.reduce((sum, score) => sum + score, 0) / scores.length, scores.filter((s) => s === 1).length);
  }
  function applyTraining(stat, score, perfectCount) {
    const result = Career.train(career.run, stat, score);
    career.result = { ...result, stat, perfectCount };
    career.mini = null;
    note(`latih ${Career.STATS[stat]} ${perfectCount == null ? "otomatis" : Math.round(score * 100) + "%"}, ${result.from} ke ${result.to}`);
    finishScene(true);
    GameAudio.play("grow");
    showView("trained");
  }

  /* ---------- bath: rub the ram on the canvas ---------- */
  const BATH_GOAL = 100;
  function scrub(x, y, amount) {
    if (career.scene !== "bath" || career.rinse || career.t < 5) return;
    career.scrubbed = Math.min(BATH_GOAL, career.scrubbed + amount);
    if (career.foam.length < 42) career.foam.push({ x: x + (Math.random() - 0.5) * 0.3, y: y + (Math.random() - 0.5) * 0.4, radius: 0.1 + Math.random() * 0.15 });
    if (career.t - career.lastScrubAt > 7) {
      career.lastScrubAt = career.t;
      GameAudio.play("scrub");
    }
    const bar = $("farm").querySelector("[data-bath] b");
    if (bar) bar.style.width = career.scrubbed + "%";
    if (career.scrubbed >= BATH_GOAL) rinseRam();
  }
  function rinseRam() {
    if (career.rinse) return;
    career.rinse = 1;
    const changed = Career.bathe(career.run, Math.max(0.2, career.scrubbed / BATH_GOAL));
    note(`mandi, Bersih +${changed.clean}`);
    GameAudio.play("splash");
    burst(actor.x, 2, 30, "#8fdcff", 4, 0.09);
    floatText(`+${changed.clean} Bersih`, actor.x, 2.45, "#bfefff", 0.5);
    renderFarm();
  }
  let rubPointer = null;
  function canvasPoint(e) {
    const bounds = canvas.getBoundingClientRect();
    return [
      (e.clientX - bounds.left - camera.centerX) / camera.scale + camera.x,
      (camera.groundY - (e.clientY - bounds.top)) / camera.scale,
    ];
  }
  const isOnRam = (x, y) => Math.abs(x - actor.x) < 1.25 && y > -0.1 && y < 2.2;
  canvas.addEventListener("pointerdown", (e) => {
    if (!career.scene) return;
    const [x, y] = canvasPoint(e);
    if (!isOnRam(x, y)) return;
    rubPointer = [x, y];
    if (career.scene === "bath") scrub(x, y, 3);
    if (career.scene === "farm" || career.scene === "choose") {
      if (career.run && career.run.sickDays) return;
      actor.plan = { kind: "hop", until: career.t + 34 };
      GameAudio.bleat(430 + Math.random() * 120, 0.35, 0.3);
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!rubPointer || career.scene !== "bath") return;
    const [x, y] = canvasPoint(e);
    if (!isOnRam(x, y)) return;
    const distance = Math.hypot(x - rubPointer[0], y - rubPointer[1]);
    if (distance < 0.12) return;
    rubPointer = [x, y];
    scrub(clamp(x, actor.x - 0.8, actor.x + 0.9), clamp(y, 0.5, 1.7), Math.min(6, distance * 6.5));
  });
  ["pointerup", "pointercancel"].forEach((type) => addEventListener(type, () => (rubPointer = null)));
  canvas.style.touchAction = "none";

  /* ---------- drawing the farm ---------- */
  const GRASS = [["#93cf57", "#74b545"], ["#b3a14b", "#8f8540"], ["#2f6d4c", "#24573f"]];
  const px = (x, y) => [toScreenX(x), toScreenY(y)];
  function shape(points, fill, lineWidth = 0.065) {
    ctx.beginPath();
    points.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](...px(x, y)));
    ctx.closePath();
    paint(fill, lineWidth);
  }
  function paint(fill, lineWidth = 0.065) {
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (!lineWidth) return;
    ctx.lineJoin = "round";
    ctx.lineWidth = lineWidth * camera.scale;
    ctx.strokeStyle = Renderer.INK;
    ctx.stroke();
  }
  function stroke(points, lineWidth, color = Renderer.INK) {
    ctx.beginPath();
    points.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](...px(x, y)));
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = lineWidth * camera.scale;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  /* A bamboo pole: ink outline, body, highlight. */
  function pole(from, to, thickness = 0.12) {
    stroke([from, to], thickness + 0.1);
    stroke([from, to], thickness, "#d9ae4c");
    stroke([from, to], thickness * 0.3, "#f7e09a");
  }
  function oval(x, y, radiusX, radiusY, fill, lineWidth) {
    ctx.beginPath();
    ctx.ellipse(...px(x, y), radiusX * camera.scale, radiusY * camera.scale, 0, 0, 7);
    paint(fill, lineWidth);
  }
  function drawGrass() {
    const [light, dark] = GRASS[career.palette];
    const top = toScreenY(0.5);
    ctx.fillStyle = light;
    ctx.fillRect(0, top, width, height - top);
    ctx.fillStyle = dark;
    ctx.fillRect(0, toScreenY(-0.3), width, height);
    const left = camera.x - camera.centerX / camera.scale;
    const span = width / camera.scale;
    for (let i = 0; i < 26; i++) {
      const x = left + ((i * 0.618) % 1) * span;
      const y = 0.38 - ((i * 0.37) % 1) * 1.1;
      stroke([[x - 0.07, y + 0.11], [x, y], [x + 0.06, y + 0.13]], 0.035, y > -0.3 ? dark : light);
    }
  }
  function drawFence() {
    const left = camera.x - camera.centerX / camera.scale - 0.5;
    const right = left + width / camera.scale + 1;
    for (let x = Math.ceil(left); x < right; x += 1.1) pole([x, 0.42], [x, 1.32], 0.1);
    [0.72, 1.08].forEach((y) => pole([left, y], [right, y], 0.09));
  }
  function drawBananaTree(x) {
    shape([[x - 0.17, 0.4], [x - 0.11, 2.3], [x + 0.11, 2.3], [x + 0.17, 0.4]], "#b8c765");
    stroke([[x - 0.04, 0.6], [x - 0.02, 2.1]], 0.04, "#8d9c45");
    const sway = Math.sin(time * 0.9) * 0.05;
    [[-1.25, 2.35], [-0.85, 3.05], [0.05, 3.5], [0.9, 3.05], [1.2, 2.3]].forEach(([dx, y], i) => {
      const tip = [x + dx + sway * (1 + i * 0.2), y];
      const middle = [(x + tip[0]) / 2, (2.3 + y) / 2 + 0.42];
      const base = px(x, 2.25);
      const wide = Math.abs(dx) < 0.3 ? [0.32, 0] : [0.06, 0.26];
      ctx.beginPath();
      ctx.moveTo(...base);
      ctx.quadraticCurveTo(...px(middle[0] - wide[0], middle[1] + wide[1]), ...px(...tip));
      ctx.quadraticCurveTo(...px(middle[0] + wide[0], middle[1] - wide[1] - 0.14), ...base);
      paint(i % 2 ? "#4fae4a" : "#6cc552", 0.06);
      ctx.beginPath();
      ctx.moveTo(...base);
      ctx.quadraticCurveTo(...px(...middle), ...px(...tip));
      paint(null, 0.03);
    });
  }
  function drawBarn(x) {
    [-1.15, -0.4, 0.4, 1.15].forEach((dx) => pole([x + dx, 0.3], [x + dx, 0.85], 0.13));
    shape([[x - 1.35, 0.72], [x + 1.35, 0.72], [x + 1.35, 0.92], [x - 1.35, 0.92]], "#a9713a");
    shape([[x - 1.22, 0.92], [x + 1.22, 0.92], [x + 1.22, 2.3], [x - 1.22, 2.3]], "#e0b765");
    for (let dx = -1.02; dx < 1.2; dx += 0.2) stroke([[x + dx, 0.98], [x + dx, 2.24]], 0.03, "#b98a3a");
    shape([[x - 0.62, 0.92], [x + 0.62, 0.92], [x + 0.62, 1.86], [x - 0.62, 1.86]], "#5b3327");
    ctx.beginPath();
    ctx.moveTo(...px(x - 0.58, 0.96));
    ctx.quadraticCurveTo(...px(x - 0.3, 1.34), ...px(x, 1.16));
    ctx.quadraticCurveTo(...px(x + 0.3, 1.38), ...px(x + 0.58, 0.96));
    ctx.closePath();
    paint("#f2cf63", 0.04);
    // thatched roof
    shape([[x - 1.68, 2.12], [x - 1.12, 3.12], [x + 1.12, 3.12], [x + 1.68, 2.12]], "#b9743a");
    [0.3, 0.62].forEach((t) => {
      const half = 1.68 - 0.56 * t;
      const y = 2.12 + t;
      const row = [];
      for (let i = 0; i <= 12; i++) row.push([x - half + 0.1 + ((half * 2 - 0.2) * i) / 12, y - (i % 2) * 0.1]);
      stroke(row, 0.045, "#8a5127");
    });
    pole([x - 1.18, 3.12], [x + 1.18, 3.12], 0.12);
    // name board
    const name = career.run ? career.run.name : "";
    if (!name) return;
    shape([[x - 0.72, 1.92], [x + 0.72, 1.92], [x + 0.72, 2.26], [x - 0.72, 2.26]], "#fffdf4", 0.05);
    ctx.font = `800 ${camera.scale * 0.25}px "Baloo 2",sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = Renderer.INK;
    ctx.fillText(name, ...px(x, 2.075), camera.scale * 1.3);
  }
  function drawTrough(x) {
    const { run } = career;
    const isFull = run && run.feedToday;
    [-0.42, 0.42].forEach((dx) => pole([x + dx, -0.02], [x + dx, 0.35], 0.1));
    if (isFull) {
      const color = { grass: "#7cc447", elephant: "#4fa63e", tofu: "#f4ead0", pellet: "#b98046" }[run.feedToday.id];
      for (let i = 0; i < 7; i++) oval(x - 0.5 + i * 0.165, 0.68 + (i % 2) * 0.06, 0.15, 0.13, color, 0.04);
    }
    const color = run && run.tools.includes("trough") ? "#d2553f" : "#b9743a";
    shape([[x - 0.72, 0.7], [x + 0.72, 0.7], [x + 0.56, 0.26], [x - 0.56, 0.26]], color);
    stroke([[x - 0.6, 0.57], [x + 0.6, 0.57]], 0.04, "rgba(255,255,255,.4)");
  }
  function drawWaterJar(x) {
    ctx.beginPath();
    ctx.moveTo(...px(x - 0.2, 0.02));
    ctx.bezierCurveTo(...px(x - 0.62, 0.25), ...px(x - 0.5, 0.85), ...px(x - 0.26, 0.92));
    ctx.lineTo(...px(x + 0.26, 0.92));
    ctx.bezierCurveTo(...px(x + 0.5, 0.85), ...px(x + 0.62, 0.25), ...px(x + 0.2, 0.02));
    ctx.closePath();
    paint("#b5583a");
    oval(x, 0.93, 0.3, 0.09, "#7fd4ee", 0.055);
    stroke([[x - 0.3, 0.62], [x - 0.33, 0.4]], 0.05, "rgba(255,255,255,.45)");
  }
  function drawPost() {
    const { mini } = career;
    const [baseX, baseY] = px(POST_X, 0.02);
    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.rotate(mini.tilt);
    ctx.translate(-baseX, -baseY);
    pole([POST_X, 0.02], [POST_X, 2.15], 0.18);
    shape([[POST_X - 0.34, 0.55], [POST_X - 0.4, 1.2], [POST_X - 0.34, 1.85], [POST_X + 0.34, 1.85], [POST_X + 0.4, 1.2], [POST_X + 0.34, 0.55]], "#d9b071");
    [0.82, 1.55].forEach((y) => stroke([[POST_X - 0.36, y], [POST_X + 0.36, y]], 0.08, "#8a5a2c"));
    oval(POST_X, 1.18, 0.2, 0.2, "#e3263a", 0.045);
    oval(POST_X, 1.18, 0.08, 0.08, "#fffdf4", 0);
    ctx.restore();
  }
  function drawSwing() {
    const { mini } = career;
    const x = PIVOT.x + Math.sin(mini.angle) * PIVOT.length;
    const y = PIVOT.y - Math.cos(mini.angle) * PIVOT.length;
    pole([2.7, 0], [2.7, 4.15], 0.17);
    pole([2.95, PIVOT.y], [1.15, PIVOT.y], 0.14);
    pole([2.7, 3.2], [2.05, PIVOT.y], 0.1);
    stroke([[PIVOT.x, PIVOT.y], [x, y + 0.45]], 0.1);
    stroke([[PIVOT.x, PIVOT.y], [x, y + 0.45]], 0.045, "#e8c98d");
    ctx.save();
    const [sackX, sackY] = px(x, y);
    ctx.translate(sackX, sackY);
    ctx.rotate(-mini.angle);
    ctx.translate(-sackX, -sackY);
    shape([[x - 0.12, y + 0.52], [x - 0.36, y + 0.2], [x - 0.4, y - 0.3], [x - 0.2, y - 0.5], [x + 0.2, y - 0.5], [x + 0.4, y - 0.3], [x + 0.36, y + 0.2], [x + 0.12, y + 0.52]], "#d9b071");
    stroke([[x - 0.18, y + 0.36], [x + 0.18, y + 0.36]], 0.08, "#8a5a2c");
    stroke([[x - 0.22, y + 0.05], [x - 0.24, y - 0.25]], 0.05, "rgba(255,255,255,.4)");
    ctx.restore();
  }
  function drawBall() {
    const cycle = 44;
    const t = Math.max(0, career.t - 20);
    const phase = (t % cycle) / cycle;
    const x = 0.25 + Math.sin(phase * Math.PI) * 1.4;
    const y = 1.45 + Math.sin(phase * Math.PI) * 1.5;
    oval(x, y, 0.23, 0.23, "#e8b04e", 0.06);
    ctx.save();
    ctx.translate(...px(x, y));
    ctx.rotate(t * 0.12);
    [0, 1.05, 2.1].forEach((angle) => {
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.ellipse(0, 0, camera.scale * 0.2, camera.scale * 0.08, 0, 0, 7);
      paint(null, 0.028);
    });
    ctx.restore();
  }
  function drawActor() {
    const scale = (camera.scale / 100) * LAMB_SIZE;
    drawShadow(actor.x, actor.lift > 8 ? 0.72 : 0.88);
    ctx.save();
    // lying down: the legs fold away below the grass line
    ctx.beginPath();
    ctx.rect(0, 0, width, camera.groundY + 4 + (1 - actor.lying) * 40);
    ctx.clip();
    ctx.translate(toScreenX(actor.x), camera.groundY - (actor.lift * scale) + actor.lying * 38 * scale);
    ctx.scale(actor.facing * scale, scale);
    Renderer.drawRam(ctx, careerLook(), {
      time, gaitPhase: actor.gaitPhase, gait: actor.gait, headDown: actor.headDown, lean: actor.lean,
      scaleX: actor.scaleX, scaleY: actor.scaleY, eyes: actor.eyes, mouthOpen: actor.mouth,
    });
    ctx.restore();
  }
  function drawFlies() {
    for (let i = 0; i < 3; i++) {
      const angle = time * (2.6 + i * 0.7) + i * 2.1;
      oval(actor.x - 0.2 + Math.cos(angle) * 0.7, 1.95 + Math.sin(angle * 1.7) * 0.2, 0.035, 0.03, Renderer.INK, 0);
    }
  }
  function drawFoam() {
    career.foam.forEach(({ x, y, radius }, i) => {
      oval(x, y + Math.sin(time * 3 + i) * 0.02, radius, radius, "#f4fdff", 0.035);
      oval(x - radius * 0.3, y + radius * 0.3, radius * 0.25, radius * 0.25, "#fff", 0);
    });
  }
  function drawStrengthGauge() {
    const { mini } = career;
    if (mini.phase !== "charge") return;
    drawPowerGauge({ ram: { state: "charge", chargeTicks: 9 }, view: { x: actor.x }, power: gaugePower(mini) });
  }
  function drawCareer(dt) {
    const isStamina = career.scene === "stamina";
    const freeWidth = freeArea.right - freeArea.left;
    const groundY = freeArea.bottom - Math.max(24, height * 0.045);
    const goal = {
      x: isStamina ? 0.95 : career.scene === "choose" ? 0 : 0.1,
      scale: Math.min(freeWidth / (isStamina ? 5.4 : 5.6), groundY / (isStamina ? 5.1 : 4.6), 150),
      centerX: (freeArea.left + freeArea.right) / 2,
      groundY,
    };
    if (career.scene === "choose") goal.scale = Math.min(freeWidth / 3.8, groundY / 3.2, 170);
    const follow = camera.ready ? 1 - Math.pow(0.0008, dt) : 1;
    for (const key in goal) camera[key] += (goal[key] - camera[key]) * follow;
    camera.ready = true;
    camera.shake *= Math.pow(0.002, dt);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const shake = camera.shake * camera.scale * 0.5;
    if (shake > 0.3) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    Renderer.drawBackdrop(ctx, width, height, camera.groundY, career.palette, dpr);
    drawFence();
    drawGrass();
    if (career.scene !== "choose" && !career.mini) {
      drawBananaTree(2.15);
      drawBarn(-1.5);
      drawWaterJar(-2.75);
    }
    if (career.mini) drawBananaTree(isStamina ? -1.9 : 2.75);
    if (career.scene === "strength") drawPost();
    if (career.scene !== "choose" && !career.mini && career.scene !== "bath") drawTrough(2.05);
    if (career.palette === 2) {
      ctx.fillStyle = "rgba(14,26,66,.42)";
      ctx.fillRect(-20, -20, width + 40, height + 40);
    }
    drawActor();
    if (career.run && career.run.condition.clean < 30 && career.scene === "farm") drawFlies();
    if (career.scene === "bath") drawFoam();
    if (career.scene === "play") drawBall();
    if (isStamina) {
      drawSwing();
      if (career.mini && career.mini.held) {
        drawGuardShield({ ram: { stateTick: career.mini.heldTicks }, view: { x: actor.x - 0.25 }, facing: 1 });
      }
    }
    if (career.scene === "strength") drawStrengthGauge();
    drawParticles(dt);
    drawFloatingTexts(dt);
    if (career.fade > 0) {
      ctx.globalAlpha = ease(career.fade);
      ctx.fillStyle = career.palette === 2 ? "#0b2038" : career.palette ? "#ff8b5c" : "#fff3bd";
      ctx.fillRect(-20, -20, width + 40, height + 40);
      ctx.globalAlpha = 1;
    }
  }

  /* ---------- panels ---------- */
  const backHeader = (title) =>
    `<div class="panel-header"><button class="icon-button" data-do="home" aria-label="Kembali">` +
    `<svg viewBox="0 0 24 24"><path d="M15 4 7 12l8 8" /></svg></button><h2 style="font-size:20px">${title}</h2></div>`;
  const barColor = (value) => (value < 25 ? "#e3263a" : value < 50 ? "#f0a020" : "#2f9e57");
  const farmBar = (key, label, value, percent, color) =>
    `<div class="farm-bar"><span>${label}</span><span>${value}</span><i><b data-bar="${key}" data-percent="${percent}" style="--bar:${color}"></b></i></div>`;
  function conditionBars() {
    const { condition } = career.run;
    return `<div class="farm-bars">${Object.entries(Career.CONDITIONS)
      .map(([key, label]) => farmBar(key, label, condition[key], condition[key], barColor(condition[key])))
      .join("")}</div>`;
  }
  function statBars() {
    const { stats } = career.run;
    return `<div class="farm-bars stats-row">${Object.entries(Career.STATS)
      .map(([key, label]) => farmBar(key, label, `${stats[key]}/${Career.STAT_CAP}`, ((stats[key] - 70) / 25) * 100, "#2f7fe6"))
      .join("")}</div>`;
  }
  const farmButton = (action, label, detail, color, isDisabled) =>
    `<button class="button ${color}" data-do="${action}" ${isDisabled ? "disabled" : ""}>${label}<small>${detail}</small></button>`;
  const nextOpponent = () => Career.OPPONENTS.findIndex((_, i) => !career.run.beaten[i]);

  function hintText() {
    const { run } = career;
    const { condition, counts } = run;
    if (run.sickDays) return `${run.name} sakit. Beri jamu ternak, atau tidurkan ${run.sickDays} malam lagi.`;
    if (run.actions === 0) return Career.isAtRisk(run) ? "Hari sudah habis. Kondisinya buruk, malam ini dia bisa sakit." : "Hari sudah habis. Waktunya tidur.";
    if (!run.feedToday) return run.day === 1 ? `${run.name} baru datang dan lapar. Kasih makan dulu.` : "Belum makan hari ini.";
    if (run.day === 1 && !counts.training) return "Sekarang latih dia. Caranya sama seperti di laga.";
    if (condition.clean < 35) return "Bulunya penuh lumpur. Mandikan, biar latihannya mempan.";
    if (condition.happy < 35) return "Dia murung. Ajak main dulu.";
    const next = nextOpponent();
    if (next < 0) return "Juara kampung sudah kalah. Hari ini terserah kamu.";
    if (!Career.canFight(run, next)) return `${Career.OPPONENTS[next].name} baru mau adu lagi besok.`;
    if (run.day === 1) return `${Career.OPPONENTS[next].name} dari kampung sebelah ngajak adu.`;
    return `Lawan berikutnya ${Career.OPPONENTS[next].name}, punya ${Career.OPPONENTS[next].owner}.`;
  }
  const VIEWS = {
    choose() {
      const ram = RAMS[newRamChoice.ram];
      return (
        `<div class="panel-header"><button class="icon-button" data-do="menu" aria-label="Kembali"><svg viewBox="0 0 24 24"><path d="M15 4 7 12l8 8" /></svg></button><h2 style="font-size:20px">Pilih anakan</h2></div>` +
        `<div id="farm-breeds">${RAMS.map((_, i) => `<button data-breed="${i}" aria-pressed="${i === newRamChoice.ram}"><canvas></canvas>${BREED_LABELS[i]}</button>`).join("")}</div>` +
        `<p><b>${ram.skill}.</b> ${ram.description}</p>` +
        `<div class="row"><input id="farm-name" maxlength="12" aria-label="Nama domba" placeholder="Nama domba" autocomplete="off" spellcheck="false" value="${escapeHtml(newRamChoice.name)}" /><button class="button red" data-do="begin">Pelihara</button></div>`
      );
    },
    home() {
      const { run } = career;
      const isBusy = career.scene !== "farm";
      const isSpent = run.actions === 0;
      const isSick = run.sickDays > 0;
      // a sick ram can still be fed, washed and played with, or it would never get well
      const training = isSick
        ? ["heal", "Obati", `jamu, ${Career.MEDICINE_PRICE} DoCo`, "yellow", run.coins < Career.MEDICINE_PRICE]
        : ["train", "Latih", "naikkan stat", "yellow", isSpent];
      const html =
        `<p class="farm-hint">${escapeHtml(isBusy ? career.busyText : hintText())}</p>` + conditionBars() + statBars() +
        `<div class="farm-actions">` +
        farmButton("feed", "Makan", run.feedToday ? "sudah makan" : "sekali sehari", "green", !!run.feedToday) +
        farmButton(...training) +
        farmButton("bath", "Mandikan", "Bersih naik", "", isSpent) +
        farmButton("play", "Main", "Senang naik", "", isSpent) +
        farmButton("fight", "Adu", "dapat DoCo", "red", isSpent || isSick) +
        farmButton("sleep", "Tidur", "ganti hari", isSpent ? "blue" : "", false) +
        `</div>`;
      return isBusy ? html.replace(/<button ([^>]*?)(?: disabled)?>/g, "<button $1 disabled>") : html;
    },
    feed() {
      const { run } = career;
      return backHeader("Mau makan apa?") + `<div class="farm-list">${Career.FEEDS.map((item) =>
        `<button class="farm-item" data-feed="${item.id}" ${Career.canFeed(run, item) ? "" : "disabled"}><b>${item.name}</b><em>${item.price ? item.price + " DoCo" : "Gratis"}</em><span>Kenyang +${item.fed}. ${item.note}</span></button>`).join("")}</div>`;
    },
    train() {
      const { run } = career;
      return backHeader("Latih apa?") + `<div class="farm-list">${Object.entries(Career.STATS).map(([key, label]) => {
        const isFull = run.stats[key] >= Career.STAT_CAP;
        const effect = key === "strength" ? "Seruduk lebih sakit" : "Lebih tahan menangkis dan menyeruduk beruntun";
        return `<div class="row"><button class="farm-item" data-train="${key}" ${isFull ? "disabled" : ""}><b>${label}</b><em>${isFull ? "Penuh" : run.stats[key] + "/" + Career.STAT_CAP}</em><span>${effect}</span></button><button class="button" data-auto="${key}" style="flex:none" ${isFull ? "disabled" : ""}>Otomatis<small>hasil sedang</small></button></div>`;
      }).join("")}</div>`;
    },
    mini() {
      const { mini } = career;
      const training = TRAINING[mini.kind];
      const round = Math.min(mini.round + 1, training.rounds);
      return `<div class="row"><p class="farm-hint" style="flex:1">${training.help}</p><b>${round}/${training.rounds}</b></div><button class="button red farm-big" data-hold="1">${training.button}</button>`;
    },
    trained() {
      const { stat, from, to, perfectCount, conditionFactor, feedFactor, toolFactor } = career.result;
      const training = TRAINING[stat];
      const percent = (factor) => `${factor >= 1 ? "+" : "−"}${Math.abs(Math.round((factor - 1) * 100))}%`;
      const rows = [
        ["Hasil latihan", perfectCount == null ? "Otomatis" : `${perfectCount} dari ${training.rounds} ${training.good}`],
        ["Kondisi", percent(conditionFactor)],
        ...(feedFactor > 1 ? [["Pakan", percent(feedFactor)]] : []),
        ...(toolFactor > 1 ? [["Karung padat", percent(toolFactor)]] : []),
      ];
      return `<h2>${Career.STATS[stat]} naik ${to - from}</h2><p>Dari ${from} jadi ${to}${to >= Career.STAT_CAP ? ", batas untuk Anakan" : ""}.</p><table class="farm-table">${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("")}</table><button class="button green" data-do="home">Lanjut</button>`;
    },
    bath() {
      return `<p class="farm-hint">Gosok badannya sampai berbusa.</p><div class="farm-bar" data-bath><i><b style="--bar:#35b5dd"></b></i></div><div class="row"><button class="button blue" data-do="scrub">Gosok</button><button class="button" data-do="rinse">Bilas</button></div>`;
    },
    fight() {
      const { run } = career;
      return backHeader("Lawan di kampung") + `<div class="farm-list">${Career.OPPONENTS.map((foe, i) => {
        const isOpen = Career.isUnlocked(run, i);
        const status = !isOpen ? "Terkunci" : run.foughtToday[i] ? "Besok" : `${run.beaten[i] ? foe.reward / 2 : foe.reward} DoCo`;
        const text = isOpen ? foe.tip : `Kalahkan ${Career.OPPONENTS[i - 1].name} dulu.`;
        return `<button class="farm-item foe" data-fight="${i}" ${Career.canFight(run, i) ? "" : "disabled"}><canvas></canvas><b>${foe.name}${foe.isChampion ? ", juara" : ""}</b><em>${status}</em><span>${text}</span></button>`;
      }).join("")}</div>`;
    },
    fought() {
      const { won, coins, isRepeat, changed, foe } = career.result;
      const title = won ? (foe.isChampion && !isRepeat ? "Juara kampung!" : `Menang lawan ${foe.name}`) : `Kalah dari ${foe.name}`;
      return `<h2>${title}</h2><p>${won ? `${escapeHtml(career.run.name)} pulang sambil jingkrak.` : foe.tip}</p><table class="farm-table"><tr><td>Domcoin</td><td>+${coins}</td></tr><tr><td>Senang</td><td>${changed.happy >= 0 ? "+" : ""}${changed.happy}</td></tr></table><button class="button red" data-do="go-home">Pulang</button>`;
    },
    shop() {
      const { run } = career;
      return backHeader("Toko alat") + `<div class="farm-list">${Career.TOOLS.map((tool) => {
        const isOwned = run.tools.includes(tool.id);
        return `<button class="farm-item" data-tool="${tool.id}" ${isOwned || run.coins < tool.price ? "disabled" : ""}><b>${tool.name}</b><em>${isOwned ? "Punya" : tool.price + " DoCo"}</em><span>${tool.note}</span></button>`;
      }).join("")}</div>`;
    },
    confirmSleep() {
      return `<h2>Yakin tidur sekarang?</h2><p>${career.run.actions > 0 ? `Masih ada ${career.run.actions} aksi. ` : ""}${Career.isAtRisk(career.run) ? "Ada Kondisi di bawah 25. Malam ini dia bisa sakit." : ""}</p><div class="row"><button class="button" data-do="home">Belum</button><button class="button blue" data-do="sleep-now">Tidur</button></div>`;
    },
    morning() {
      const { caughtIt, recovered } = career.result;
      const { run } = career;
      const news = caughtIt ? `${run.name} bangun sakit. Kondisinya terlalu buruk semalam.` : recovered ? `${run.name} sudah sembuh.` : run.sickDays ? `${run.name} masih sakit.` : `${run.name} bangun segar.`;
      return `<h2>Hari ${run.day}</h2><p>${escapeHtml(news)}</p>${conditionBars()}<button class="button green" data-do="home">Mulai hari</button>`;
    },
    end() {
      const { run } = career;
      const wins = run.beaten.filter(Boolean).length;
      const rows = [
        ["Lawan dikalahkan", `${wins} dari 3`],
        ["Kekuatan", `${Career.STAT_START} jadi ${run.stats.strength}`],
        ["Tenaga", `${Career.STAT_START} jadi ${run.stats.stamina}`],
        ["Domcoin", run.coins],
        ["Lama main", `${Math.max(1, Math.round((Date.now() - career.startedAt) / 60000))} menit`],
      ];
      return `<h2>${wins === 3 ? "Kampung sudah takluk" : "Lima hari selesai"}</h2><p>Prototipe berhenti di sini.</p><table class="farm-table">${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("")}</table><div class="row"><button class="button" data-do="copy">Salin catatan</button><button class="button red" data-do="restart">Main lagi</button></div>`;
    },
  };

  let shownPercents = {};
  function renderFarm() {
    if (game.screen !== "farm") return;
    const { run } = career;
    $("farm").innerHTML = VIEWS[career.view]();
    // start the bars where they were, so that a change is visible
    $("farm").querySelectorAll("[data-bar]").forEach((bar) => {
      const { bar: key, percent } = bar.dataset;
      bar.style.width = (shownPercents[key] ?? percent) + "%";
      shownPercents[key] = percent;
      requestAnimationFrame(() => requestAnimationFrame(() => (bar.style.width = percent + "%")));
    });
    if (career.view === "choose") {
      $("farm").querySelectorAll("canvas").forEach((el, i) => drawThumbnail(el, { ...defaultLook(i), isLamb: true }));
    }
    if (career.view === "fight") {
      $("farm").querySelectorAll("canvas").forEach((el, i) => drawThumbnail(el, { ...Career.OPPONENTS[i].look, isLamb: true }));
    }
    $("farm-top").hidden = !run;
    if (run) {
      const suns = Array.from({ length: Career.ACTIONS_PER_DAY }, (_, i) => `<i class="sun ${i < run.actions ? "" : "used"}"></i>`).join("");
      $("farm-day").innerHTML = `Hari ${run.day}/${Career.DAYS} ${suns}`;
      $("farm-day").setAttribute("aria-label", `Hari ${run.day}, sisa ${run.actions} aksi`);
      const coins = `${run.coins} DoCo`;
      if ($("farm-coins").textContent !== coins) {
        $("farm-coins").textContent = coins;
        $("farm-coins").classList.remove("bump");
        void $("farm-coins").offsetWidth;
        $("farm-coins").classList.add("bump");
      }
      $("farm-shop").hidden = career.scene !== "farm" || !["home", "shop"].includes(career.view);
    }
    measure();
  }
  function showView(view) {
    career.view = view;
    renderFarm();
    $("farm").scrollTop = 0;
  }
  function onCareerScreen(name) {
    if (name !== "farm") {
      career.scene = null;
      $("farm-top").hidden = true;
    }
    $("quit-note").hidden = game.mode !== "career";
  }
  function busy(scene, text) {
    career.busyText = text;
    setScene(scene);
    showView("home");
  }

  /* ---------- flow ---------- */
  function openCareer() {
    career.run = null;
    career.log = [];
    game.match = null;
    game.mode = "farm";
    particles.length = 0;
    floatingTexts.length = 0;
    career.view = "choose";
    career.palette = 0;
    actor.x = 0;
    actor.facing = 1;
    setScene("choose");
    const { scene } = career;
    openScreen("farm");
    career.scene = scene;
    renderFarm();
  }
  function beginCareer() {
    const name = sanitizeName($("farm-name").value) || START_NAMES[0];
    career.run = Career.createRun(newRamChoice.ram, name);
    career.startedAt = Date.now();
    shownPercents = {};
    note(`${name}, ${RAMS[newRamChoice.ram].breed}`);
    GameAudio.bleat(SELECT_BLEAT_PITCHES[newRamChoice.ram], 0.6, 0.3);
    setScene("farm");
    showView("home");
  }
  function startCareerFight(index) {
    const foe = Career.OPPONENTS[index];
    const { run } = career;
    career.opponent = index;
    const stats = [Career.fightStats(run, RAMS[run.ram]), Career.opponentStats(foe, RAMS[foe.look.ram])];
    Career.startFight(run, index);
    game.mode = "career";
    game.looks = [careerLook(), { ...foe.look, isLamb: true }];
    game.names = [run.name, foe.name];
    game.playerIndex = 0;
    controls[0].ramIndex = 0;
    prepareMatch([run.ram, foe.look.ram], controls.map((control) => control.input), stats);
    buildPads(1);
    renderHudNames();
    openScreen("match");
    announce("Ronde 1", 1.3);
  }
  function endCareerFight(won) {
    const foe = Career.OPPONENTS[career.opponent];
    const { wins } = game.match;
    career.result = { ...Career.finishFight(career.run, career.opponent, won), foe };
    note(`adu ${foe.name}: ${won ? "menang" : "kalah"} ${wins[0]}-${wins[1]}`);
    career.view = "fought";
    openScreen("farm");
    renderFarm();
    GameAudio.play(won ? "coin" : "click");
  }
  function goHome() {
    game.match = null;
    game.mode = "farm";
    particles.length = 0;
    floatingTexts.length = 0;
    career.palette = daylight();
    career.fade = 1;
    actor.x = -0.8;
    actor.facing = 1;
    const won = career.result.won;
    setScene("farm");
    if (won) actor.plan = { kind: "hop", until: 80 };
    showView("home");
  }
  function sleepNow() {
    career.busyText = `${career.run.name} tidur...`;
    setScene("sleep");
    showView("home");
  }
  function showMorning() {
    const day = career.run.day;
    career.result = Career.sleep(career.run);
    career.log.push(`Malam ${day}: Kondisi ${Object.values(career.run.condition).join("/")}${career.result.caughtIt ? ", sakit" : ""}`);
    setScene("farm");
    showView(career.run.isOver ? "end" : "morning");
  }
  const DO = {
    menu: () => {
      career.run = null;
      openScreen("menu");
    },
    begin: beginCareer,
    home: () => {
      if (career.scene === "bath") return;
      showView("home");
    },
    "go-home": goHome,
    feed: () => showView("feed"),
    heal: () => {
      if (!Career.heal(career.run)) return;
      note("minum jamu ternak");
      GameAudio.play("heal");
      burst(actor.x, 1.2, 20, "#7be08d", 3, 0.09);
      floatText("Segar!", actor.x, 2.4, "#9cf5ab", 0.6);
      setScene("farm");
      renderFarm();
    },
    train: () => showView("train"),
    bath: () => {
      career.scrubbed = 0;
      career.lastScrubAt = 0;
      setScene("bath");
      showView("bath");
    },
    scrub: () => scrub(actor.x - 0.6 + Math.random() * 1.3, 0.7 + Math.random() * 0.8, 9),
    rinse: () => {
      if (career.scrubbed > 0) rinseRam();
    },
    play: () => {
      career.gained = Career.play(career.run).happy;
      note("main bola");
      busy("play", `${career.run.name} main bola takraw.`);
    },
    fight: () => showView("fight"),
    shop: () => showView("shop"),
    sleep: () => {
      const { run } = career;
      if (run.actions > 0 && !run.sickDays) showView("confirmSleep");
      else if (Career.isAtRisk(run) && !run.sickDays) showView("confirmSleep");
      else sleepNow();
    },
    "sleep-now": sleepNow,
    restart: openCareer,
    copy: (button) => {
      navigator.clipboard.writeText(career.log.join("\n")).then(
        () => (button.textContent = "Tersalin"),
        () => (button.textContent = "Gagal menyalin"),
      );
    },
  };
  $("farm").addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button || button.disabled) return;
    const { do: action, breed, feed, train, auto, fight, tool, hold } = button.dataset;
    if (hold) return;
    GameAudio.unlock();
    GameAudio.play("click");
    if (action) DO[action](button);
    else if (breed) {
      newRamChoice.name = $("farm-name").value;
      newRamChoice.ram = +breed;
      GameAudio.bleat(SELECT_BLEAT_PITCHES[newRamChoice.ram], 0.6, 0.3);
      actor.plan = { kind: "hop", until: career.t + 34 };
      renderFarm();
    } else if (feed) {
      const changed = Career.feed(career.run, feed);
      if (!changed) return;
      career.gained = changed.fed;
      note(`makan ${career.run.feedToday.name}`);
      busy("eat", `${career.run.name} makan ${career.run.feedToday.name.toLowerCase()}.`);
    } else if (train) {
      TRAINING[train].start();
      showView("mini");
    } else if (auto) applyTraining(auto, 0.5, null);
    else if (fight) startCareerFight(+fight);
    else if (tool && Career.buyTool(career.run, tool)) {
      note(`beli ${tool}`);
      GameAudio.play("coin");
      renderFarm();
    }
  });
  $("farm-shop").addEventListener("click", () => {
    GameAudio.play("click");
    showView(career.view === "shop" ? "home" : "shop");
  });

  /* The mini-game button. It is re-rendered between rounds, so the state lives in career.mini. */
  function holdMini(isHeld) {
    if (!career.mini) return;
    career.mini.held = isHeld;
    const button = $("farm").querySelector("[data-hold]");
    if (button) button.classList.toggle("held", isHeld);
  }
  $("farm").addEventListener("pointerdown", (e) => {
    if (!e.target.closest("[data-hold]")) return;
    e.preventDefault();
    GameAudio.unlock();
    holdMini(true);
  });
  ["pointerup", "pointercancel", "blur"].forEach((type) => addEventListener(type, () => holdMini(false)));
  $("farm").addEventListener("contextmenu", (e) => e.preventDefault());
  ["keydown", "keyup"].forEach((type) =>
    addEventListener(type, (e) => {
      if (!career.mini || !["Space", "KeyS", "KeyA", "Enter"].includes(e.code)) return;
      e.preventDefault();
      if (!e.repeat) holdMini(type === "keydown");
    }),
  );
  onTap("career-button", openCareer);
