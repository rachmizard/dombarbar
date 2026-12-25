/* Dombarbar: screens, controls, match view, and online play. */
{
  const { RAMS, clamp } = Sim;
  const $ = (id) => document.getElementById(id);
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const randomInt = (n) => Math.floor(Math.random() * n);
  const reducedMotion = matchMedia("(prefers-reduced-motion:reduce)");
  const canvas = $("stage");
  const ctx = canvas.getContext("2d");

  /* ---------- player choices ---------- */
  const STORAGE_KEY = "dombarbar-player";
  const LEGACY_STORAGE_KEY = "ad-aku";
  // control characters, zero-width characters and bidi overrides
  const UNSAFE_NAME_CHARS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g;

  const defaultLook = (ram) => ({ ram, wool: Renderer.BODIES[ram].defaultWool, accessory: 0 });
  const playerOne = { name: "", look: defaultLook(0), difficulty: 1 };
  const playerTwo = { name: "Pemain 2", look: defaultLook(5) };

  const toIndex = (value, length) =>
    Number.isInteger(value) && value >= 0 && value < length ? value : 0;
  const sanitizeLook = (look) => ({
    ram: toIndex(look && look.ram, 6),
    wool: toIndex(look && look.wool, 8),
    accessory: toIndex(look && look.accessory, 7),
  });
  const sanitizeName = (name) =>
    typeof name === "string" ? name.replace(UNSAFE_NAME_CHARS, "").trim().slice(0, 12) : "";

  /* Data saved before the English rename: {nama, look: {r, w, h}, lv}. */
  function fromLegacyPlayer({ nama, look, lv }) {
    return {
      name: nama,
      look: look && { ram: look.r, wool: look.w, accessory: look.h },
      difficulty: lv,
    };
  }
  function readSavedPlayer() {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved) return saved;
    const legacy = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) || "null");
    return legacy && fromLegacyPlayer(legacy);
  }
  try {
    const saved = readSavedPlayer();
    if (saved) {
      playerOne.name = sanitizeName(saved.name);
      playerOne.look = sanitizeLook(saved.look);
      playerOne.difficulty = toIndex(saved.difficulty, 3);
    }
  } catch (e) {}
  function savePlayer() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(playerOne));
    } catch (e) {}
  }

  /* ---------- state ---------- */
  const game = {
    mode: "demo", // demo, cpu, local, online
    screen: "",
    match: null,
    looks: [],
    names: ["", ""],
    tick: 0,
    lastEventSeq: 0,
    paused: false,
    showcase: null, // looks displayed while there is no match
    paletteIndex: 0,
    recap: null,
    computerMemory: [{}, {}],
    inputHistory: [], // ring buffer of the last 128 ticks, for prediction
    playerIndex: -1, // which ram is "Kamu"; -1 if none
    pads: null,
    penKey: "", // what the pen screen last rendered
  };
  const controls = [0, 1].map(() => ({ input: Sim.createInput(), ramIndex: 0 }));
  const views = [0, 1].map(() => ({
    x: 0,
    gaitPhase: 0,
    gait: 0,
    headDown: 0,
    lean: 0,
    state: "",
    lastRunSoundAt: 0,
    hp: 1, // trails behind the real health
    flash: 0,
  }));
  const camera = { x: 0, scale: 50, centerX: 200, groundY: 400, shake: 0, ready: false };
  let width = 0;
  let height = 0;
  let dpr = 1;
  let time = 0;
  let crowdExcitement = 0.1;
  let freeArea = { left: 0, right: 0, bottom: 0 }; // part of the canvas not covered by UI
  const particles = [];
  const floatingTexts = [];

  /* ---------- screens ---------- */
  const SCREENS = ["menu", "select", "online", "pen", "results"];
  function openScreen(name) {
    const isMatch = name === "match";
    game.screen = name;
    SCREENS.forEach((id) => {
      $(id).hidden = id !== name;
    });
    $("sign").style.display = name === "menu" ? "" : "none";
    $("hud").hidden = !isMatch;
    $("pads").hidden = !isMatch;
    $("pause").hidden = true;
    game.paused = false;
    GameAudio.setMusic(isMatch || name === "menu" ? name : null);
    if (name === "menu") startDemo();
    if (name === "select") renderSelect();
    if (name === "online") {
      game.match = null;
      game.showcase = [playerOne.look];
      renderOnline();
    }
    measure();
    const section = SCREENS.includes(name) && $(name);
    if (section) section.scrollTop = 0;
  }
  function measure() {
    const bounds = $("main").getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    freeArea = { left: 0, right: width, bottom: height };

    const isMatch = game.screen === "match";
    const overlay = isMatch ? $("pads") : $(game.screen);
    if (!overlay || overlay.hidden) return;
    const overlayBounds = overlay.getBoundingClientRect();
    const isSideways = width > height && height <= 560;
    if (isSideways && !isMatch) {
      freeArea.right = overlayBounds.left;
    } else if (isSideways && $("pads").className !== "two-player") {
      freeArea.bottom = height - 24;
      const pad = overlay.querySelector(".pad");
      if (pad) freeArea.right = pad.getBoundingClientRect().left;
    } else {
      freeArea.bottom = overlayBounds.top;
    }
  }
  const resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe($("main"));
  SCREENS.forEach((id) => resizeObserver.observe($(id)));
  resizeObserver.observe($("pads"));

  function announce(text, seconds) {
    const el = $("announcement");
    el.textContent = text;
    el.classList.remove("playing");
    void el.offsetWidth; // force a reflow so the animation restarts
    el.style.setProperty("--duration", (seconds || 1.1) + "s");
    el.classList.add("playing");
  }

  /* ---------- choosing a ram ---------- */
  const DIFFICULTIES = ["Santai", "Biasa", "Jago"];
  const SELECT_BLEAT_PITCHES = [400, 270, 520, 440, 340, 610];
  let selection = { playerIndex: 0, purpose: "cpu" }; // purpose: cpu, local, online, pen
  let greeting = 0; // 1 right after picking a ram, then fades: the ram nods
  const selectingPlayer = () => (selection.playerIndex ? playerTwo : playerOne);

  function drawThumbnail(thumbnail, look) {
    const w = 124;
    const h = 106;
    thumbnail.width = w;
    thumbnail.height = h;
    const thumbnailCtx = thumbnail.getContext("2d");
    thumbnailCtx.translate(w * 0.42, h - 8);
    thumbnailCtx.scale(0.43, 0.43);
    Renderer.drawRam(thumbnailCtx, look, { time: 0.4, headDown: 0.05 });
  }
  function openSelect(purpose, playerIndex) {
    selection = { purpose, playerIndex: playerIndex || 0 };
    openScreen("select");
  }
  function buildSelectOptions() {
    $("ram-list").innerHTML = RAMS.map(
      (ram, i) =>
        `<button data-ram="${i}" aria-label="${ram.name}, ${ram.breed}"><canvas></canvas><span>${ram.name}</span></button>`,
    ).join("");
    $("ram-list")
      .querySelectorAll("canvas")
      .forEach((thumbnail, i) => drawThumbnail(thumbnail, defaultLook(i)));
    $("wools").innerHTML = Renderer.WOOLS.map(
      (wool, i) =>
        `<button data-wool="${i}" aria-label="${wool.name}"><span style="background:${wool.color}"></span></button>`,
    ).join("");
    $("accessories").innerHTML = Renderer.ACCESSORIES.map(
      (name, i) => `<button class="chip" data-accessory="${i}">${name}</button>`,
    ).join("");
    $("difficulty").innerHTML = DIFFICULTIES.map(
      (name, i) => `<button class="chip" data-difficulty="${i}">${name}</button>`,
    ).join("");
  }
  function markPressed(id, dataKey, value) {
    $(id)
      .querySelectorAll("button")
      .forEach((button) => button.setAttribute("aria-pressed", +button.dataset[dataKey] === value));
  }
  function statBar(label, value, min, max) {
    const percent = Math.round(30 + (70 * (value - min)) / (max - min));
    return `<span>${label}</span><i><b style="width:${percent}%"></b></i>`;
  }
  function selectTitle() {
    if (selection.purpose !== "local") return "Pilih domba";
    return selection.playerIndex ? "Pemain 2, pilih domba" : "Pemain 1, pilih domba";
  }
  function confirmLabel() {
    switch (selection.purpose) {
      case "cpu":
        return "Adu!";
      case "local":
        return selection.playerIndex ? "Adu!" : "Lanjut";
      case "online":
        return "Lanjut";
      case "pen":
        return "Pakai";
    }
  }
  function renderSelect() {
    const player = selectingPlayer();
    const { look } = player;
    const ram = RAMS[look.ram];
    $("select-title").textContent = selectTitle();
    if (!$("ram-list").children.length) buildSelectOptions();
    markPressed("ram-list", "ram", look.ram);
    markPressed("wools", "wool", look.wool);
    markPressed("accessories", "accessory", look.accessory);
    markPressed("difficulty", "difficulty", playerOne.difficulty);
    $("difficulty").hidden = selection.purpose !== "cpu";
    const stats =
      statBar("Darah", ram.hp, 95, 118) +
      statBar("Power", ram.attack, 0.97, 1.07) +
      statBar("Lari", ram.speed, 0.86, 1.2);
    $("ram-info").innerHTML =
      `<div><h3>${ram.name}</h3><p>${ram.breed}</p></div>` +
      `<div class="stats">${stats}</div>` +
      `<p style="grid-column:1/-1"><b>${ram.skill}.</b> ${ram.description}</p>`;
    if (document.activeElement !== $("player-name")) $("player-name").value = player.name;
    $("player-name").placeholder = selection.playerIndex ? "Pemain 2" : "Namamu";
    $("select-confirm-button").textContent = confirmLabel();
    game.match = null;
    game.showcase = [look];
  }
  function onTap(id, handler) {
    $(id).addEventListener("click", (e) => {
      const button = e.target.closest("button");
      if (!button) return;
      GameAudio.unlock();
      GameAudio.play("click");
      handler(button);
    });
  }
  function returnToPen() {
    game.penKey = "";
    openScreen("pen");
  }
  onTap("ram-list", (button) => {
    const player = selectingPlayer();
    const ram = +button.dataset.ram;
    player.look = { ...defaultLook(ram), accessory: player.look.accessory };
    greeting = 1;
    GameAudio.bleat(SELECT_BLEAT_PITCHES[ram], 0.6, 0.3);
    renderSelect();
  });
  onTap("wools", (button) => {
    selectingPlayer().look.wool = +button.dataset.wool;
    renderSelect();
  });
  onTap("accessories", (button) => {
    selectingPlayer().look.accessory = +button.dataset.accessory;
    renderSelect();
  });
  onTap("difficulty", (button) => {
    playerOne.difficulty = +button.dataset.difficulty;
    renderSelect();
  });
  $("player-name").addEventListener("input", () => {
    selectingPlayer().name = sanitizeName($("player-name").value);
    savePlayer();
  });
  $("player-name").addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("player-name").blur();
  });
  onTap("select-confirm-button", () => {
    savePlayer();
    $("player-name").blur();
    if (selection.purpose === "cpu") {
      startMatch("cpu");
    } else if (selection.purpose === "local") {
      if (selection.playerIndex) startMatch("local");
      else openSelect("local", 1);
    } else {
      sendProfile();
      if (selection.purpose === "pen") returnToPen();
      else openScreen("online");
    }
  });
  onTap("select-back-button", () => {
    savePlayer();
    if (selection.purpose === "local" && selection.playerIndex) {
      openSelect("local", 0);
    } else if (selection.purpose === "pen") {
      sendProfile();
      returnToPen();
    } else {
      openScreen("menu");
    }
  });

  /* ---------- starting a match ---------- */
  function startDemo() {
    const first = randomInt(6);
    const second = (first + 1 + randomInt(5)) % 6;
    game.mode = "demo";
    game.looks = [
      { ...defaultLook(first), accessory: randomInt(7) },
      { ...defaultLook(second), accessory: randomInt(7) },
    ];
    game.names = ["", ""];
    game.playerIndex = -1;
    prepareMatch([first, second], [Sim.createInput(), Sim.createInput()]);
    game.match.phaseTick = Sim.READY_TICKS - 40;
  }
  function prepareMatch(ramIds, inputs) {
    game.match = Sim.createMatch(ramIds, inputs);
    game.showcase = null;
    game.lastEventSeq = 0;
    game.computerMemory = [{}, {}];
    game.paletteIndex = 0;
    game.recap = [0, 1].map(() => ({ strongStrikes: 0, perfectBlocks: 0, skills: 0, damage: 0 }));
    views.forEach((view, i) => {
      view.x = game.match.rams[i].x;
      view.hp = 1;
      view.state = "";
      view.gait = 0;
      view.headDown = 0;
      view.lean = 0;
    });
    particles.length = 0;
    floatingTexts.length = 0;
  }
  function startMatch(mode) {
    game.mode = mode;
    if (mode === "cpu") {
      const ram = (playerOne.look.ram + 1 + randomInt(5)) % 6;
      const computerLook = { ...defaultLook(ram), accessory: randomInt(7) };
      game.looks = [playerOne.look, computerLook];
      game.names = [playerOne.name || "Kamu", "Komputer"];
      game.playerIndex = 0;
    } else {
      game.looks = [playerOne.look, playerTwo.look];
      game.names = [playerOne.name || "Pemain 1", playerTwo.name || "Pemain 2"];
      game.playerIndex = -1;
    }
    controls[0].ramIndex = 0;
    controls[1].ramIndex = 1;
    prepareMatch(
      game.looks.map((look) => look.ram),
      controls.map((control) => control.input),
    );
    buildPads(mode === "local" ? 2 : 1);
    renderHudNames();
    openScreen("match");
    announce("Ronde 1", 1.3);
  }

  /* ---------- controls ---------- */
  function releaseHeldInputs() {
    controls.forEach(({ input }) => {
      input.charge = false;
      input.guard = false;
    });
  }
  function padHtml(padIndex, isSecondRam) {
    return (
      `<div class="pad ${isSecondRam ? "p2" : ""}" data-player="${padIndex}">` +
      `<button class="skill" data-action="skill">Skill<small></small></button>` +
      `<button class="guard" data-action="guard">Tangkis</button>` +
      `<button class="strike" data-action="strike">Seruduk<small>tahan, lalu lepas</small></button>` +
      `</div>`
    );
  }
  /* count: 0 for a spectator, 2 for two players on one phone. */
  function buildPads(count) {
    const container = $("pads");
    container.className = count === 2 ? "two-player" : "";
    container.innerHTML =
      count === 0
        ? `<p id="spectating">Kamu menonton laga ini</p>`
        : Array.from({ length: count }, (_, i) =>
            padHtml(i, count === 2 ? i : controls[0].ramIndex),
          ).join("");
    game.pads = [...container.querySelectorAll(".pad")].map((el) => ({
      skill: el.querySelector(".skill"),
      guard: el.querySelector(".guard"),
      strike: el.querySelector(".strike"),
      skillLabel: el.querySelector(".skill small"),
      shown: {}, // values currently in the DOM
    }));
    releaseHeldInputs();
  }
  function handleAction(padIndex, action, isDown) {
    const { match } = game;
    const { input, ramIndex } = controls[padIndex];
    const pad = game.pads && game.pads[padIndex];
    if (!match || game.screen !== "match" || !pad) return;
    const ram = match.rams[ramIndex];
    const isFighting = match.phase === "fight";
    pad[action].classList.toggle("pressed", isDown);
    if (action === "strike") {
      if (isDown) {
        input.charge = true;
      } else if (input.charge) {
        input.charge = false;
        if (isFighting && ram.state === "charge" && ram.chargeTicks > 0) {
          input.power = Math.round(Sim.chargePower(ram.chargeTicks, ram.id) * 10) / 10;
          input.attackCount++;
        } else if (isFighting && ram.state === "idle") {
          input.power = 8;
          input.attackCount++;
        }
      }
    } else if (action === "guard") {
      input.guard = isDown;
    } else if (isDown && isFighting && ram.mp >= 100) {
      input.skillCount++;
    }
    sendInput(true);
  }
  const activePointers = new Map(); // pointerId -> [pad index, action]
  $("pads").addEventListener("pointerdown", (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    e.preventDefault();
    GameAudio.unlock();
    const padIndex = +button.parentElement.dataset.player;
    const { action } = button.dataset;
    activePointers.set(e.pointerId, [padIndex, action]);
    try {
      button.setPointerCapture(e.pointerId);
    } catch (error) {}
    handleAction(padIndex, action, true);
  });
  function releasePointer(e) {
    const held = activePointers.get(e.pointerId);
    if (!held) return;
    activePointers.delete(e.pointerId);
    handleAction(held[0], held[1], false);
  }
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) =>
    $("pads").addEventListener(type, releasePointer),
  );
  $("pads").addEventListener("contextmenu", (e) => e.preventDefault());
  $("pads").addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });

  const KEY_BINDINGS = {
    KeyA: [0, "guard"],
    KeyS: [0, "strike"],
    KeyD: [0, "skill"],
    KeyJ: [1, "guard"],
    KeyK: [1, "strike"],
    KeyL: [1, "skill"],
    Space: [0, "strike"],
  };
  function handleKey(e, isDown) {
    if (e.target.tagName === "INPUT" || game.screen !== "match") return;
    if (e.repeat || e.ctrlKey || e.metaKey) return;
    if (e.code === "Escape" && isDown) {
      setPauseOpen(true);
      return;
    }
    const binding = KEY_BINDINGS[e.code];
    if (!binding) return;
    e.preventDefault();
    GameAudio.unlock();
    handleAction(game.mode === "local" ? binding[0] : 0, binding[1], isDown);
  }
  addEventListener("keydown", (e) => handleKey(e, true));
  addEventListener("keyup", (e) => handleKey(e, false));
  addEventListener("blur", () => {
    activePointers.clear();
    releaseHeldInputs();
    sendInput(true);
  });

  /* An online match keeps running behind the pause dialog. */
  function setPauseOpen(isOpen) {
    $("pause").hidden = !isOpen;
    game.paused = isOpen && game.mode !== "online";
  }
  onTap("pause-button", () => setPauseOpen(true));
  onTap("resume-button", () => setPauseOpen(false));
  onTap("quit-button", () => {
    if (game.mode === "online") leavePen();
    else openScreen("menu");
  });
  onTap("cpu-button", () => openSelect("cpu"));
  onTap("local-button", () => openSelect("local"));
  onTap("online-button", () => openSelect("online"));
  onTap("help-button", () => {
    $("help").hidden = false;
  });
  onTap("help-close-button", () => {
    $("help").hidden = true;
  });
  onTap("rematch-button", () => startMatch(game.mode));
  onTap("results-change-ram-button", () => openSelect(game.mode));
  onTap("results-menu-button", () => openScreen("menu"));
  onTap("online-back-button", () => openScreen("menu"));

  function renderSoundButton() {
    const waves = GameAudio.enabled
      ? '<path d="M17 9q2 3 0 6M20 6q4 6 0 12"/>'
      : '<path d="m17 9 5 6M22 9l-5 6"/>';
    $("sound-button").innerHTML =
      `<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/>${waves}</svg>`;
    $("sound-button").setAttribute(
      "aria-label",
      GameAudio.enabled ? "Matikan suara" : "Nyalakan suara",
    );
  }
  $("sound-button").addEventListener("click", () => {
    GameAudio.unlock();
    GameAudio.toggle();
    renderSoundButton();
  });
  renderSoundButton();
  addEventListener("pointerdown", () => GameAudio.unlock(), true);

  /* ---------- scoreboard ---------- */
  const hudSides = [...document.querySelectorAll("#hud .side")].map((el) => ({
    name: el.querySelector("span"),
    pips: el.querySelectorAll(".pip i"),
    trailingHealth: el.querySelector("u"),
    health: el.querySelector(".health b"),
    stamina: el.querySelector(".meter b"),
    skill: el.querySelector(".skill-meter b"),
    shown: {}, // values currently in the DOM
  }));
  function renderHudNames() {
    hudSides.forEach((side, i) => {
      side.name.textContent = game.names[i];
    });
  }
  function setBar(side, key, ratio) {
    const value = Math.round(clamp(ratio, 0, 1) * 500) / 500;
    if (side.shown[key] === value) return;
    side.shown[key] = value;
    side[key].style.transform = `scaleX(${value})`;
  }
  function renderPad(pad, ram) {
    const { shown } = pad;
    const power = ram.state === "charge" ? Math.round(Sim.chargePower(ram.chargeTicks, ram.id)) : 0;
    const mp = Math.floor(ram.mp);
    if (shown.power !== power) {
      shown.power = power;
      pad.strike.style.setProperty("--power", power);
      pad.strike.classList.toggle("strong", power >= Sim.STRONG_POWER);
    }
    if (shown.mp !== mp) {
      shown.mp = mp;
      pad.skill.style.setProperty("--mp", mp);
      pad.skill.classList.toggle("full", mp >= 100);
      pad.skillLabel.textContent = mp >= 100 ? RAMS[ram.id].skill : mp + "%";
    }
  }
  function renderHud(dt) {
    const { match } = game;
    hudSides.forEach((side, i) => {
      const ram = match.rams[i];
      const view = views[i];
      const health = ram.hp / RAMS[ram.id].hp;
      view.hp =
        view.hp < health ? health : view.hp - Math.max(0, view.hp - health) * Math.min(1, dt * 2.4);
      setBar(side, "health", health);
      setBar(side, "trailingHealth", view.hp);
      setBar(side, "stamina", ram.stamina / 100);
      setBar(side, "skill", ram.mp / 100);
      const wins = match.wins[i];
      if (side.shown.wins !== wins) {
        side.shown.wins = wins;
        side.pips.forEach((pip, j) => pip.classList.toggle("won", j < wins));
      }
    });
    const seconds = String(Math.ceil(match.clock / 60));
    if ($("clock").textContent !== seconds) $("clock").textContent = seconds;
    (game.pads || []).forEach((pad, i) => renderPad(pad, match.rams[controls[i].ramIndex]));
  }

  /* ---------- match events become effects ---------- */
  const DUST = "dust"; // particle "color" that is drawn as a soft puff
  const CAST_BLEAT_PITCHES = [400, 250, 520, 440, 330, 620];

  function burst(x, y, count, color, force, radius) {
    if (reducedMotion.matches) count = Math.min(count, 4);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * 6.28;
      const speed = force * (0.3 + Math.random());
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed + force * 0.4,
        gravity: color === DUST ? 1 : 7,
        age: 0,
        lifespan: 0.35 + Math.random() * 0.4,
        radius: radius * (0.5 + Math.random()),
        color,
      });
    }
    if (particles.length > 240) particles.splice(0, particles.length - 240);
  }
  function floatText(text, x, y, color, size) {
    floatingTexts.push({ text, x, y, color, size, age: 0 });
    if (floatingTexts.length > 7) floatingTexts.shift();
  }
  function shakeCamera(amount) {
    if (!reducedMotion.matches) camera.shake = Math.max(camera.shake, amount);
  }
  function vibrate(ms) {
    if (game.mode === "demo") return;
    try {
      navigator.vibrate && navigator.vibrate(ms);
    } catch (e) {}
  }
  function handleEvent(event) {
    const { match, recap } = game;
    const { x, power, damage, ram: ramIndex } = event;
    const isReal = game.mode !== "demo"; // the menu demo is silent
    const hasRam = ramIndex >= 0;
    const attackerIndex = 1 - ramIndex;
    const ramX = hasRam && match.rams[ramIndex] ? match.rams[ramIndex].x : 0;
    const outward = ramIndex ? 1 : -1; // direction towards the ram's own fence
    const woolColor = hasRam ? Renderer.WOOLS[game.looks[ramIndex].wool].color : "#fff";
    const playSound = (name, strength) => isReal && GameAudio.play(name, strength);
    const record = (i, key, amount) => {
      if (recap && recap[i]) recap[i][key] += amount;
    };

    switch (event.kind) {
      case "go":
        game.paletteIndex = Math.min(2, match.round - 1);
        if (isReal) announce("Adu!", 0.8);
        playSound("gong");
        crowdExcitement = 1;
        break;
      case "hit":
      case "clash":
      case "guardBreak":
        burst(x, 1.15, 10 + power / 6, "#fff6c9", 3 + power / 28, 0.07);
        burst(ramX, 1.2, 8 + power / 9, woolColor, 3, 0.13);
        burst(x, 0.1, 8, DUST, 2, 0.22);
        floatText("-" + damage, ramX + outward * 0.2, 2.5, "#fff", 0.5 + damage / 60);
        if (event.kind === "guardBreak") {
          floatText("Jebol!", x, 3.1, "#ffcf1f", 0.55);
        } else if (event.strong) {
          floatText("Mantap!", x, 3.1, "#ffcf1f", 0.66);
          record(attackerIndex, "strongStrikes", 1);
        } else if (event.kind === "clash") {
          floatText("Kalah power", ramX, 3.05, "#ffcf1f", 0.4);
        }
        shakeCamera(0.08 + power / 420);
        playSound("impact", power / 100);
        if (event.strong) playSound("cheer");
        crowdExcitement = 1;
        views[ramIndex].flash = 0.18;
        record(attackerIndex, "damage", damage);
        vibrate(event.strong ? 60 : 25);
        break;
      case "tie":
        burst(x, 1.2, 22, "#fff6c9", 5, 0.08);
        burst(x, 0.1, 10, DUST, 2.4, 0.22);
        floatText("Seimbang!", x, 3, "#fff", 0.55);
        shakeCamera(0.24);
        playSound("impact", 0.8);
        crowdExcitement = 1;
        vibrate(40);
        break;
      case "block":
        burst(x, 1.2, 8, "#cfe9ff", 3, 0.07);
        floatText("Tangkis", ramX, 2.7, "#cfe9ff", 0.42);
        if (damage) floatText("-" + damage, ramX + outward * 0.4, 2.2, "#fff", 0.4);
        playSound("block");
        shakeCamera(0.08);
        record(attackerIndex, "damage", damage);
        break;
      case "perfectBlock":
        burst(x, 1.4, 20, "#8df0ff", 5, 0.09);
        floatText("Tangkis pas!", x, 3.1, "#8df0ff", 0.58);
        playSound("perfectBlock");
        shakeCamera(0.12);
        crowdExcitement = 1;
        record(attackerIndex, "perfectBlocks", 1); // the affected ram is the one that got blocked
        vibrate(30);
        break;
      case "wall":
        burst(ramX + outward * 1.1, 1.1, 12, "#e2be55", 4, 0.1);
        floatText("Mentok pagar -" + damage, ramX * 0.86, 2.15, "#fff", 0.38);
        playSound("wall");
        shakeCamera(0.14);
        record(attackerIndex, "damage", damage);
        break;
      case "cast": {
        const ramId = match.rams[ramIndex].id;
        if (isReal) announce(RAMS[ramId].skill, 1);
        playSound("skill");
        if (isReal) GameAudio.bleat(CAST_BLEAT_PITCHES[ramId], 0.5, 0.4);
        record(ramIndex, "skills", 1);
        break;
      }
      case "quake":
        for (let i = -4; i <= 4; i++) burst(i, 0.05, 5, DUST, 2.6, 0.26);
        floatText("-" + damage, ramX, 2.5, "#fff", 0.55);
        shakeCamera(0.5);
        playSound("quake");
        crowdExcitement = 1;
        record(attackerIndex, "damage", damage);
        vibrate(120);
        break;
      case "bleat":
        if (isReal) GameAudio.bleat(560, 1, 0.75);
        floatText("Embeee!", -ramX * 0.6, 3, "#ffcf1f", 0.8);
        floatText("-" + damage, ramX, 2.5, "#fff", 0.55);
        shakeCamera(0.3);
        crowdExcitement = 1;
        record(attackerIndex, "damage", damage);
        break;
      case "heal":
        burst(ramX, 1.3, 22, "#7be08d", 3, 0.1);
        floatText("Segar!", ramX, 2.8, "#9cf5ab", 0.55);
        playSound("heal");
        break;
      case "armor":
        burst(ramX, 1.3, 20, "#dff3ff", 4, 0.08);
        floatText("Kebal!", ramX, 2.8, "#dff3ff", 0.55);
        playSound("armor");
        break;
      case "reflect":
        floatText("Pantul -" + damage, ramX, 2.9, "#dff3ff", 0.45);
        playSound("armor");
        views[ramIndex].flash = 0.15;
        break;
      case "timeUp":
        if (isReal) announce("Waktu habis!", 1.2);
        break;
      case "ko":
        if (isReal) {
          if (hasRam && match.rams[ramIndex].hp <= 0) announce("Keok!", 1.6);
          GameAudio.bleat(300, 1.1, 0.4);
        }
        playSound("cheer");
        shakeCamera(0.35);
        crowdExcitement = 1.2;
        vibrate(150);
        break;
    }
  }
  function processEvents() {
    for (const event of game.match.events) {
      if (event.seq <= game.lastEventSeq) continue;
      game.lastEventSeq = event.seq;
      handleEvent(event);
    }
  }

  /* ---------- 60 steps per second ---------- */
  let lastRound = 1;
  function localInputs() {
    const { match, computerMemory } = game;
    if (game.mode === "demo") {
      return [
        Sim.computerInput(match, 0, 1, computerMemory[0]),
        Sim.computerInput(match, 1, 1, computerMemory[1]),
      ];
    }
    if (game.mode === "cpu") {
      return [
        controls[0].input,
        Sim.computerInput(match, 1, playerOne.difficulty, computerMemory[1]),
      ];
    }
    return [controls[0].input, controls[1].input];
  }
  function stepLocal() {
    const { match } = game;
    const isDemo = game.mode === "demo";
    Sim.step(match, localInputs());
    processEvents();
    if (match.phase !== "over") return;
    if (match.phaseTick === 1 && !isDemo) announce(game.names[match.winner] + " menang!", 1.8);
    if (match.phaseTick === 100) {
      if (isDemo) startDemo();
      else showResults();
    }
  }
  function tick() {
    if (!game.match) {
      // a waiting host who is changing rams still runs the match of the others
      if (net.hosted && net.hosted.active) stepHostedMatch();
      return;
    }
    game.tick++;
    if (game.mode === "online") stepOnline();
    else stepLocal();

    const { match } = game; // stepping may have replaced it
    if (!match) return;
    if (match.round !== lastRound) {
      lastRound = match.round;
      if (lastRound > 1 && game.mode !== "demo") {
        const isDecider = match.wins[0] === 1 && match.wins[1] === 1;
        announce(isDecider ? "Penentuan" : "Ronde " + lastRound, 1.3);
      }
    }
    if (match.phase === "over") GameAudio.endMatchSong();
    if (match.phase === "ready" && match.phaseTick === 2) {
      game.paletteIndex = Math.min(2, match.round - 1);
    }
  }
  function showResults() {
    const { match, recap, names } = game;
    const { winner, wins } = match;
    $("results-title").textContent =
      names[winner] + " menang " + wins[winner] + " lawan " + wins[1 - winner];
    const row = (left, label, right) =>
      `<tr><td>${left}</td><td>${label}</td><td>${right}</td></tr>`;
    $("results-table").innerHTML =
      row(escapeHtml(names[0]), "", escapeHtml(names[1])) +
      row(recap[0].damage, "Total kerusakan", recap[1].damage) +
      row(recap[0].strongStrikes, "Seruduk Mantap", recap[1].strongStrikes) +
      row(recap[0].perfectBlocks, "Tangkis pas", recap[1].perfectBlocks) +
      row(recap[0].skills, "Skill dipakai", recap[1].skills);
    openScreen("results");
  }

  /* ---------- drawing ---------- */
  /* Turns a ram's simulation state into a pose, and advances its smoothed view. */
  function animateRam(i, dt) {
    const ram = game.match.rams[i];
    const view = views[i];
    const facing = i ? -1 : 1;
    const { stateTick } = ram;
    // frame-rate independent smoothing: q is the share covered in one 60 fps frame
    const smoothing = (q) => 1 - Math.pow(1 - q, dt * 60);

    const previousX = view.x;
    view.x += (ram.x - view.x) * smoothing(ram.state === "dash" ? 0.6 : 0.4);
    const advance = (view.x - previousX) * facing;
    if (view.state !== ram.state) {
      const canPlayRun = game.mode !== "demo" && time - view.lastRunSoundAt > 0.3;
      if (ram.state === "dash" && canPlayRun) {
        view.lastRunSoundAt = time;
        GameAudio.play("run");
      }
      view.state = ram.state;
    }

    let gait = Math.min(1, Math.abs(advance) / Math.max(dt, 0.004) / 5.5);
    let headDown = 0.08;
    let lean = 0;
    let eyes = "normal";
    let mouthOpen = 0;
    let scaleX = 1;
    let scaleY = 1 + Math.sin(time * 3 + i) * 0.012;
    let koProgress = 0;
    let lift = 0;
    const power = ram.state === "charge" ? Sim.chargePower(ram.chargeTicks, ram.id) : 0;
    switch (ram.state) {
      case "charge":
        headDown = 0.25 + power / 260;
        lean = 0.04 + (power / 100) * 0.2;
        eyes = "angry";
        gait = Math.max(gait * 0.7, 0.12);
        if (power > 88 && !reducedMotion.matches) lift = Math.random() * 3;
        if (Math.random() < dt * 9) burst(view.x - facing * 0.6, 0.05, 1, DUST, 0.9, 0.16);
        break;
      case "guard":
        headDown = 0.95;
        lean = -0.05;
        scaleX = 1.05;
        scaleY = 0.95;
        eyes = "angry";
        gait = 0;
        break;
      case "dash": {
        const isRearing = stateTick < (ram.dashKind ? 4 : 9);
        headDown = isRearing ? 0.4 : 1;
        lean = isRearing ? 0.38 : -0.05;
        eyes = "angry";
        gait = isRearing ? 0.2 : 1;
        if (!isRearing && Math.random() < dt * 26) {
          burst(view.x - facing * 0.7, 0.05, 1, DUST, 1.2, 0.2);
        }
        if (ram.dashKind === "thunder" && Math.random() < dt * 40) {
          burst(view.x - facing * 0.4, 1 + Math.random(), 1, "#fff27a", 1.4, 0.1);
        }
        break;
      }
      case "hurt":
        eyes = "hurt";
        mouthOpen = 0.8;
        lean = 0.26 * Math.max(0, 1 - stateTick / 24);
        headDown = 0;
        gait = 0.1;
        break;
      case "stun":
        eyes = "dizzy";
        headDown = 0.35 + Math.sin(time * 6) * 0.14;
        lean = Math.sin(time * 5) * 0.05;
        gait = 0;
        break;
      case "cast":
        lean = 0.5 * Math.min(1, stateTick / 8);
        mouthOpen = 1;
        eyes = "angry";
        gait = 0.1;
        scaleX = 1.04;
        if (Math.random() < dt * 40) {
          burst(view.x + (Math.random() - 0.5) * 2, 0.2, 1, "#ffcf1f", 1.8, 0.09);
        }
        break;
      case "ko":
        koProgress = Math.min(1, stateTick / 20);
        eyes = "ko";
        gait = 0;
        lift = Math.sin(koProgress * Math.PI) * 60;
        break;
      case "win":
        eyes = "happy";
        mouthOpen = 0.5 + Math.sin(time * 9) * 0.4;
        lift = Math.abs(Math.sin(time * 6)) * 34;
        scaleY = 1 + Math.sin(time * 12) * 0.04;
        headDown = 0;
        break;
    }
    view.gait += (gait - view.gait) * smoothing(0.3);
    view.headDown += (headDown - view.headDown) * smoothing(0.35);
    view.lean += (lean - view.lean) * smoothing(0.35);
    view.gaitPhase += (advance * 4.2) / Math.max(0.6, view.gait);
    view.flash = Math.max(0, view.flash - dt);

    const pose = {
      time: time + i * 1.7,
      gaitPhase: view.gaitPhase,
      gait: view.gait,
      headDown: view.headDown,
      lean: view.lean,
      scaleX,
      scaleY,
      eyes,
      mouthOpen,
      koProgress,
      armored: ram.armorTicks > 0,
    };
    return { ram, view, facing, power, pose, lift };
  }

  const toScreenX = (x) => camera.centerX + (x - camera.x) * camera.scale;
  const toScreenY = (y) => camera.groundY - y * camera.scale;

  function drawBigText(text, x, y, size, color, angle) {
    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);
    ctx.font = `400 ${size}px "Rammetto One","Baloo 2",sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    // keep the text inside the canvas
    const halfWidth = ctx.measureText(text).width / 2 + 8;
    if (x - halfWidth < 0) ctx.translate(halfWidth - x, 0);
    else if (x + halfWidth > width) ctx.translate(width - halfWidth - x, 0);
    ctx.lineWidth = Math.max(4, size * 0.26);
    ctx.strokeStyle = Renderer.INK;
    ctx.strokeText(text, 0, size * 0.05);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
  function drawShadow(x, size) {
    const { groundY, scale } = camera;
    ctx.fillStyle = "rgba(43,20,32,.24)";
    ctx.beginPath();
    ctx.ellipse(toScreenX(x), groundY + 2, scale * size, scale * 0.13, 0, 0, 7);
    ctx.fill();
  }
  function drawRamAt(look, x, facing, pose, lift) {
    const scale = camera.scale / 100;
    ctx.save();
    ctx.translate(toScreenX(x), camera.groundY - (lift * camera.scale) / 100);
    ctx.scale(facing * scale, scale);
    Renderer.drawRam(ctx, look, pose);
    ctx.restore();
  }

  function updateCamera(dt) {
    const { match } = game;
    const targetCenterX = (freeArea.left + freeArea.right) / 2;
    const freeWidth = freeArea.right - freeArea.left;
    let targetX = 0;
    let targetScale;
    let targetGroundY = freeArea.bottom - Math.max(20, height * 0.035);
    if (match) {
      const leftX = match.rams[0].x;
      const rightX = match.rams[1].x;
      targetX = (leftX + rightX) / 2;
      targetScale = Math.min(freeWidth / (rightX - leftX + 2.85), targetGroundY / 4.6, 170);
      if (game.screen === "match") targetGroundY -= Math.min(26, height * 0.02);
      if (game.screen === "menu") targetGroundY = freeArea.bottom - 24;
    } else {
      const count = (game.showcase || []).length;
      targetScale = Math.min(freeWidth / (count > 1 ? 7 : 3.7), targetGroundY / 3.1, 190);
    }

    if (camera.ready) {
      const follow = 1 - Math.pow(0.0009, dt);
      const settle = 1 - Math.pow(0.00001, dt);
      camera.x += (targetX - camera.x) * follow;
      camera.scale += (targetScale - camera.scale) * follow;
      camera.centerX += (targetCenterX - camera.centerX) * settle;
      camera.groundY += (targetGroundY - camera.groundY) * settle;
      if (Math.abs(targetGroundY - camera.groundY) < 0.5) camera.groundY = targetGroundY;
    } else {
      camera.x = targetX;
      camera.scale = targetScale;
      camera.centerX = targetCenterX;
      camera.groundY = targetGroundY;
      camera.ready = true;
    }
    camera.shake *= Math.pow(0.002, dt);
  }

  /* The rams standing still on the select, online and pen screens. */
  function drawShowcase(dt) {
    const looks = game.showcase || [];
    const isPair = looks.length > 1;
    greeting = Math.max(0, greeting - dt * 1.6);
    looks.forEach((look, i) => {
      const pairX = i ? 1.75 : -1.75;
      const x = isPair ? pairX : -0.12;
      const nod = Math.sin(greeting * Math.PI);
      const pose = {
        time: time + i,
        headDown: 0.06 + nod * 0.9,
        lean: 0,
        gait: 0,
        eyes: nod > 0.3 ? "angry" : "normal",
        mouthOpen: nod > 0.3 ? 0.8 : 0,
        scaleY: 1 + Math.sin(time * 3 + i) * 0.012,
      };
      drawShadow(x, 1);
      drawRamAt(look, x + (isPair ? 0 : nod * 0.4), i ? -1 : 1, pose, 0);
    });
  }

  function drawFlash({ view, facing }) {
    ctx.globalAlpha = view.flash * 2.4;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(toScreenX(view.x + facing * 0.7), toScreenY(1.2), camera.scale * 0.95, 0, 7);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  function drawGuardShield({ ram, view, facing }) {
    const isPerfectWindow = ram.stateTick <= 13;
    const centerAngle = facing > 0 ? 0 : Math.PI;
    ctx.lineCap = "round";
    ctx.lineWidth = camera.scale * 0.12;
    ctx.strokeStyle = isPerfectWindow ? "#8df0ff" : "rgba(255,255,255,.85)";
    ctx.beginPath();
    ctx.arc(
      toScreenX(view.x + facing * 0.35),
      toScreenY(1),
      camera.scale * 1.25,
      centerAngle - 0.75,
      centerAngle + 0.75,
    );
    ctx.stroke();
  }
  function drawStunStars({ view, facing }) {
    for (let i = 0; i < 4; i++) {
      const angle = time * 5 + i * 1.57;
      const x = toScreenX(view.x + facing * 0.7 + Math.cos(angle) * 0.55);
      const y = toScreenY(2.25 + Math.sin(angle) * 0.16);
      drawBigText("★", x, y, camera.scale * 0.3, "#ffcf1f");
    }
  }
  function drawFighter(fighter, look) {
    const { ram, view, facing, pose, lift } = fighter;
    if (ram.state === "dash" && ram.vx > 0.12 && !reducedMotion.matches) {
      ctx.globalAlpha = 0.22; // motion trail
      drawRamAt(look, view.x - facing * 0.55, facing, pose, lift);
      ctx.globalAlpha = 1;
    }
    drawRamAt(look, view.x, facing, pose, lift);
    if (view.flash > 0) drawFlash(fighter);
    if (ram.state === "guard") drawGuardShield(fighter);
    if (ram.state === "stun") drawStunStars(fighter);
  }

  /* Power gauge above a ram that is charging. */
  function drawPowerGauge({ ram, view, power }) {
    if (ram.state !== "charge" || ram.chargeTicks < 2) return;
    const w = camera.scale * 1.9;
    const h = camera.scale * 0.26;
    const x = clamp(toScreenX(view.x) - w / 2, 6, width - w - 6);
    const y = toScreenY(2.62);
    const strongStart = Sim.STRONG_POWER / 100;
    ctx.fillStyle = Renderer.INK;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - 4, y - 4, w + 8, h + 8, h / 2 + 4);
    else ctx.rect(x - 4, y - 4, w + 8, h + 8);
    ctx.fill();
    ctx.fillStyle = "#6a4a52";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#fff";
    ctx.fillRect(x + w * strongStart, y, w * (1 - strongStart), h);
    ctx.fillStyle =
      power >= Sim.STRONG_POWER
        ? "#1f9e55"
        : Renderer.mixColors("#ffcf1f", "#e3263a", Math.round(power / 10) / 10);
    ctx.fillRect(x, y, (w * power) / 100, h);
  }
  /* Marks the player's own ram at the start of a round. */
  function drawPlayerMarker() {
    const { match, playerIndex } = game;
    if (playerIndex < 0 || game.mode === "demo") return;
    const isRoundStart = match.phase === "fight" && match.clock > Sim.ROUND_TICKS - 180;
    if (match.phase !== "ready" && !isRoundStart) return;
    const gaugeOffset = match.rams[playerIndex].state === "charge" ? camera.scale * 0.6 : 0;
    const y = toScreenY(2.75) + Math.sin(time * 6) * 4 - gaugeOffset;
    drawBigText("Kamu", toScreenX(views[playerIndex].x), y, 20, "#ffcf1f");
  }
  function drawParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const particle = particles[i];
      particle.age += dt;
      if (particle.age > particle.lifespan) {
        particles.splice(i, 1);
        continue;
      }
      particle.x += particle.vx * dt;
      particle.y = Math.max(0, particle.y + particle.vy * dt);
      particle.vy -= particle.gravity * dt;
      const remaining = 1 - particle.age / particle.lifespan;
      const isDust = particle.color === DUST;
      const growth = isDust ? 1.5 - remaining * 0.6 : remaining;
      const radius = Math.max(0.5, particle.radius * camera.scale * growth);
      ctx.globalAlpha = isDust ? remaining * 0.6 : 1;
      ctx.fillStyle = isDust ? "#fbe3c2" : particle.color;
      ctx.beginPath();
      ctx.arc(toScreenX(particle.x), toScreenY(particle.y), radius, 0, 7);
      ctx.fill();
      if (!isDust && particle.radius > 0.09) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = Renderer.INK;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
  /* Pops up slightly too large, then settles at 1. */
  function popScale(age) {
    if (age < 0.12) return 0.6 + age * 5;
    if (age < 0.2) return 1.2 - (age - 0.12) * 2.5;
    return 1;
  }
  function drawFloatingTexts(dt) {
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const item = floatingTexts[i];
      item.age += dt;
      if (item.age > 1) {
        floatingTexts.splice(i, 1);
        continue;
      }
      const size = clamp(item.size * 46, 17, 46) * popScale(item.age);
      ctx.globalAlpha = item.age > 0.75 ? (1 - item.age) * 4 : 1;
      drawBigText(
        item.text,
        toScreenX(item.x),
        toScreenY(item.y + item.age * 0.5),
        size,
        item.color,
        -0.05,
      );
    }
    ctx.globalAlpha = 1;
  }

  function draw(dt) {
    const { match } = game;
    updateCamera(dt);
    const restingExcitement = match && match.phase === "ko" ? 0.8 : 0.12;
    crowdExcitement += (restingExcitement - crowdExcitement) * Math.min(1, dt * 1.2);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const shake = camera.shake * camera.scale * 0.5;
    if (shake > 0.3) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    Renderer.drawArena(
      ctx,
      width,
      height,
      match ? game.paletteIndex : 0,
      camera,
      time,
      clamp(crowdExcitement, 0, 1),
      dpr,
      Sim.WALL_X,
    );
    if (!match) {
      drawShowcase(dt);
      return;
    }

    const fighters = [animateRam(0, dt), animateRam(1, dt)];
    fighters.forEach(({ view, lift }) => drawShadow(view.x, lift ? 0.85 : 1.02));
    // a dashing ram is drawn on top
    const drawOrder = fighters[1].ram.state === "dash" ? [0, 1] : [1, 0];
    drawOrder.forEach((i) => drawFighter(fighters[i], game.looks[i]));
    fighters.forEach(drawPowerGauge);
    drawPlayerMarker();
    drawParticles(dt);
    drawFloatingTexts(dt);
    if (game.screen === "match") renderHud(dt);
  }

  /* ---------- online play ----------
     Each phone only sends its own state (presence). One person in the pen is the
     host: they compute the match and share the result 20 times per second.
     The other phones predict ahead with the same rules so the buttons feel instant.
     net.room comes from Claude, or from our own server through connection.js (net.isWeb). */
  const net = {
    room: null,
    status: "connecting", // connecting, online, unavailable
    isWeb: false,
    startedAt: Date.now(),
    disconnected: false,
    failReason: "",
    selfId: "",
    peers: [],
    people: new Map(), // peer id -> person
    invitedPen: null, // pen from the invite link, joined once connected
    onlineNotice: "",
    penListKey: "", // what the pen list last rendered

    pen: null,
    joinedAt: 0,
    hostSince: null,
    readyFor: 0, // number of the match this player is ready for
    penNotice: "",
    isSearching: false, // looking for a random opponent; ends when a match starts
    searchSeconds: 0, // how long the current opponent has kept us waiting
    searchedAt: 0, // when the search last ran; a gap means this player was away
    wasAway: false, // since then, until we are alone in the pen
    skippedPens: new Map(), // pen -> when we gave up on it
    hasInvited: false, // a friend may be on the way to this pen, so do not leave it
    penState: null, // latest state from the host
    hosted: null, // the host's own working state; null for guests
    hostlessSeconds: 0,
    sinceStateSent: 0,
    sentStateKey: null,

    matchNo: -1,
    role: -1, // ram index in the current match; -1 for a spectator
    lastSnapshotTick: NaN, // NaN until the first snapshot: nothing to predict from yet
    winnerAnnounced: false,
  };
  function sendPresence(patch) {
    if (net.room) net.room.presence(patch).catch(() => {});
  }
  const PEN_NAMES = [
    "Mawar",
    "Melati",
    "Kenanga",
    "Cempaka",
    "Dahlia",
    "Anggrek",
    "Kamboja",
    "Flamboyan",
    "Teratai",
    "Bougenvil",
  ];
  const PEN_PATTERN = /^[A-Za-z]{3,12} \d{2}$/;

  /* Presence is written by other people: check every field. */
  function toPerson(peer) {
    const presence = peer.presence || {};
    const toNumber = (v) => (typeof v === "number" && isFinite(v) ? v : null);
    const isPen = typeof presence.pen === "string" && PEN_PATTERN.test(presence.pen);
    return {
      id: peer.peer,
      hasProfile: !!presence.name, // false until the game on their side has introduced itself
      name: sanitizeName(presence.name) || "Tamu",
      look: sanitizeLook(presence.look),
      pen: isPen ? presence.pen : null,
      joinedAt: toNumber(presence.joinedAt) || 0,
      hostSince: toNumber(presence.hostSince),
      readyFor: toNumber(presence.readyFor) || 0,
      input: presence.input,
      penState: presence.penState,
    };
  }
  const sendProfile = () =>
    sendPresence({ name: playerOne.name || "Tamu", look: { ...playerOne.look } });
  // ties are broken by id so that every phone agrees
  const compareBy = (key) => (a, b) => a[key] - b[key] || (a.id < b.id ? -1 : 1);
  const penMembers = () =>
    [...net.people.values()]
      .filter((person) => person.pen && person.pen === net.pen)
      .sort(compareBy("joinedAt"));
  const findHost = (members) =>
    members.filter((person) => person.hostSince != null).sort(compareBy("hostSince"))[0];

  function updatePeople(peers) {
    net.peers = peers;
    for (const peer of peers) {
      if (peer.kind === "agent") continue;
      if (peer.sameTab) net.selfId = peer.peer;
      const known = net.people.get(peer.peer);
      if (known && known.source === peer) continue;
      net.people.set(peer.peer, { ...toPerson(peer), source: peer, lastSeen: Date.now() });
    }
    if (game.screen === "online") renderOnline();
  }
  function handleRoomFailure(reason) {
    net.status = "unavailable";
    net.failReason = reason || "";
    renderOnline();
    if (!net.pen) return;
    net.onlineNotice = "Sambungan terputus.";
    if (game.mode === "online") leavePen();
  }
  async function connect() {
    const { claude } = window;
    let room = null;
    if (claude && claude.use) {
      try {
        room = await claude.use("room");
      } catch (e) {}
    }
    if (!claude && window.Connection && /^https?:$/.test(location.protocol)) {
      net.isWeb = true;
      try {
        room = await Connection.open(location.origin.replace(/^http/, "ws") + "/ws");
      } catch (error) {
        net.failReason = error.message;
      }
    }
    if (!room) {
      net.status = "unavailable";
      renderOnline();
      return;
    }
    net.room = room;
    room.onPeers((change) => {
      if (net.status === "connecting") net.status = "online";
      updatePeople(change.peers);
    }, handleRoomFailure);
    sendProfile();
  }

  function readyStatusText(penCount) {
    if (penCount) return "Pilih kandang yang sudah buka, atau tekan Cari lawan acak.";
    const visitors = [...net.people.values()].filter(
      (person) => person.id !== net.selfId && !person.pen && person.hasProfile,
    ).length;
    if (visitors) {
      return `${visitors} teman sedang membuka halaman ini. Buka kandang, lalu minta mereka masuk.`;
    }
    return "Belum ada kandang yang buka. Tekan Cari lawan acak untuk menunggu siapa saja, atau buka kandang untuk teman.";
  }
  function unavailableStatusText() {
    if (net.failReason === "replaced") {
      return "Game ini dibuka di tab lain. Lanjutkan di tab itu, atau muat ulang halaman ini.";
    }
    if (net.failReason === "lobby-full") {
      return "Lobi online sedang penuh. Tunggu sebentar, lalu muat ulang halaman ini. Main berdua di satu HP tetap bisa.";
    }
    if (net.failReason === "network-full") {
      return "Terlalu banyak pemain dari jaringan ini. Coba pakai jaringan lain, lalu muat ulang halaman ini. Main berdua di satu HP tetap bisa.";
    }
    if (net.isWeb || !window.claude) {
      return "Server online tidak ditemukan di alamat ini. Main berdua di satu HP tetap bisa.";
    }
    return "Online tidak tersambung di sini. Masuk dulu ke akun Claude. Lalu minta pemilik halaman mengundang akunmu dengan akses lebih dari sekadar melihat. Main berdua di satu HP tetap bisa.";
  }
  function onlineStatusText(isReady, penCount) {
    if (isReady) return readyStatusText(penCount);
    if (net.status === "unavailable") return unavailableStatusText();
    if (net.disconnected) return "Sambungan putus. Mencoba lagi…";
    if (Date.now() - net.startedAt > 9000) {
      return (
        "Masih menyambungkan. Pastikan sinyal bagus" +
        (net.isWeb ? "." : " dan kamu sudah masuk ke akun Claude.")
      );
    }
    return "Menyambungkan…";
  }
  /* Everyone who has the game open, including this player and people in a pen or a match. */
  const countPlayers = () => [...net.people.values()].filter((person) => person.hasProfile).length;
  function groupByPen() {
    const pens = new Map();
    for (const person of net.people.values()) {
      if (!person.pen) continue;
      if (!pens.has(person.pen)) pens.set(person.pen, []);
      pens.get(person.pen).push(person);
    }
    return pens;
  }
  function createPenCard([penName, members]) {
    members.sort((a, b) => a.joinedAt - b.joinedAt);
    const owner = members[0];
    const card = document.createElement("button");
    card.className = "card";
    card.innerHTML =
      `<canvas></canvas>` +
      `<div><b>${escapeHtml(owner.name)}</b>` +
      `Kandang ${escapeHtml(penName)}, ${members.length} orang</div>` +
      `<em class="positive">Masuk</em>`;
    drawThumbnail(card.firstChild, owner.look);
    card.addEventListener("click", () => {
      GameAudio.unlock();
      GameAudio.play("click");
      joinPen(penName, false);
    });
    return card;
  }
  function renderOnline() {
    if (game.screen !== "online") return;
    const isReady = net.status === "online" && !net.disconnected;
    if (net.invitedPen && isReady) {
      const pen = net.invitedPen;
      net.invitedPen = null;
      try {
        history.replaceState(null, "", location.pathname);
      } catch (e) {}
      joinPen(pen, false);
      return;
    }
    const pens = isReady ? groupByPen() : new Map();
    const notice = net.onlineNotice ? net.onlineNotice + " " : "";
    $("online-status").textContent = notice + onlineStatusText(isReady, pens.size);
    const playerCount = isReady ? countPlayers() : 0;
    $("player-count").hidden = !playerCount;
    $("player-count").textContent = playerCount + " pemain";
    $("random-opponent-button").disabled = !isReady;
    $("create-pen-button").disabled = !isReady;
    const key = JSON.stringify(
      [...pens].map(([penName, members]) => [penName, members.map((m) => [m.name, m.look])]),
    );
    if (key === net.penListKey) return;
    net.penListKey = key;
    $("pen-list").replaceChildren(...[...pens].slice(0, 12).map(createPenCard));
  }
  function joinPen(pen, asHost, isSearching = false) {
    Object.assign(net, {
      pen,
      joinedAt: Date.now(),
      hostSince: asHost ? Date.now() : null,
      readyFor: 0,
      hosted: null,
      hostlessSeconds: 0,
      penState: null,
      matchNo: -1,
      role: -1,
      onlineNotice: "",
      penNotice: "",
      sentStateKey: null,
      isSearching,
      searchSeconds: 0,
      searchedAt: Date.now(),
      wasAway: false,
      hasInvited: false,
    });
    sendProfile();
    sendPresence({
      pen,
      joinedAt: net.joinedAt,
      hostSince: net.hostSince,
      readyFor: 0,
      penState: null,
      input: null,
    });
    game.mode = "online";
    game.match = null;
    game.showcase = [playerOne.look];
    returnToPen();
  }
  function leavePen() {
    sendPresence({ pen: null, hostSince: null, penState: null, input: null, readyFor: 0 });
    net.pen = null;
    net.hosted = null;
    net.hostSince = null;
    net.isSearching = false;
    net.penListKey = "";
    game.mode = "demo";
    game.match = null;
    openScreen("online");
  }
  function createPen(isSearching) {
    const taken = new Set([...net.people.values()].map((person) => person.pen));
    let pen;
    do {
      pen = PEN_NAMES[randomInt(10)] + " " + (10 + randomInt(90));
    } while (taken.has(pen));
    joinPen(pen, true, isSearching);
  }
  onTap("create-pen-button", () => createPen(false));

  /* Random opponent: join someone who is alone in a pen, or wait in a pen of our own.
     Someone who is alone and already ready is searching too. */
  const SKIPPED_PEN_SECONDS = 60;
  const READY_OPPONENT_PATIENCE = 5; // seconds; a ready opponent should start right away
  const GUEST_PATIENCE = 15;
  const HOST_PATIENCE = 30; // longer, because leaving would close the pen of our guest
  const AWAY_SECONDS = 2;

  const isMatchOfOthers = ({ active, players }) =>
    active && Array.isArray(players) && !players.includes(net.selfId);
  const isAloneInPen = (members) => members.length === 1 && members[0].id === net.selfId;
  function findLonePeople() {
    const now = Date.now();
    return [...groupByPen()]
      .filter(([pen, members]) => {
        const skippedAt = net.skippedPens.get(pen) || 0;
        const isSkipped = now - skippedAt < SKIPPED_PEN_SECONDS * 1000;
        return pen !== net.pen && members.length === 1 && !isSkipped;
      })
      .map(([, members]) => members[0])
      .filter((person) => person.id !== net.selfId);
  }
  function searchOpponent() {
    const lonePeople = findLonePeople();
    const searching = lonePeople.filter((person) => person.readyFor > 0);
    const candidates = searching.length ? searching : lonePeople;
    if (candidates.length && !net.hasInvited) {
      joinPen(candidates[randomInt(candidates.length)].pen, false, true);
    } else if (net.pen && isAloneInPen(penMembers())) {
      waitInThisPen();
    } else {
      createPen(true);
    }
  }
  function waitInThisPen() {
    net.isSearching = true;
    net.searchSeconds = 0;
    net.searchedAt = Date.now();
    net.penNotice = "";
    game.penKey = "";
    if (net.hasInvited) stayInThisPen();
  }
  function setJoinedAt(joinedAt) {
    net.joinedAt = joinedAt;
    sendPresence({ joinedAt });
  }
  /* The later searcher moves, so being the earliest makes the others come here. */
  const stayInThisPen = () => setJoinedAt(1);
  /* Others may have skipped this pen while we were away. Being the latest makes us move to them. */
  function searchAgainAfterAbsence() {
    net.wasAway = false;
    const others = findLonePeople().map((person) => person.joinedAt);
    setJoinedAt(Math.max(Date.now(), ...others) + 1);
  }
  function startSearch() {
    net.skippedPens.clear();
    searchOpponent();
  }
  onTap("random-opponent-button", startSearch);
  onTap("pen-random-opponent-button", startSearch);

  /* People who start searching at the same moment each open a pen. The later one moves, to the
     closest earlier one, so that two people never swap pens. */
  function joinEarlierSearcher(self) {
    const compare = compareBy("joinedAt");
    const target = findLonePeople()
      .filter((person) => person.readyFor > 0 && compare(person, self) < 0)
      .sort(compare)
      .pop();
    if (target) joinPen(target.pen, false, true);
  }
  function setReadyFor(matchNo) {
    net.readyFor = matchNo;
    sendPresence({ readyFor: matchNo });
    game.penKey = "";
  }
  function updateSearch(members, state, dt) {
    // paused while this player is changing rams
    if (!net.isSearching || net.disconnected || game.screen !== "pen") return;
    const now = Date.now();
    if (now - net.searchedAt > AWAY_SECONDS * 1000) net.wasAway = true;
    net.searchedAt = now;
    if (state && !state.active && net.readyFor !== state.matchNo + 1) {
      setReadyFor(state.matchNo + 1);
    }
    if (net.hasInvited) return;
    if (isAloneInPen(members)) {
      net.searchSeconds = 0;
      if (net.wasAway) searchAgainAfterAbsence();
      else joinEarlierSearcher(members[0]);
      return;
    }
    net.searchSeconds += dt;
    const opponents = members.filter((person) => person.id !== net.selfId);
    const isOpponentReady = opponents.some((person) => person.readyFor > 0);
    const guestPatience = isOpponentReady ? READY_OPPONENT_PATIENCE : GUEST_PATIENCE;
    const patience = net.hostSince == null ? guestPatience : HOST_PATIENCE;
    const isTooLate = state && (isMatchOfOthers(state) || state.queue.indexOf(net.selfId) > 1);
    if (!isTooLate && net.searchSeconds < patience) return;
    if (!isTooLate) net.skippedPens.set(net.pen, now);
    searchOpponent();
    net.penNotice = isTooLate ? "" : "Lawan tadi belum siap.";
  }
  onTap("leave-pen-button", leavePen);
  onTap("change-ram-button", () => {
    net.readyFor = 0;
    sendPresence({ readyFor: 0 });
    openSelect("pen");
  });
  onTap("ready-button", () => {
    if (!net.penState) return;
    // the second tap of a double tap on "Cari lawan acak" lands here
    if (Date.now() - net.joinedAt < 500) return;
    const nextMatchNo = net.penState.matchNo + 1;
    net.isSearching = false;
    setReadyFor(net.readyFor === nextMatchNo ? 0 : nextMatchNo);
  });

  /* Invite links, only outside Claude: address#mawar-27 goes straight to the pen Mawar 27. */
  function readInviteLink() {
    const parts = /^#([a-z]{3,12})-(\d{2})$/.exec(location.hash.toLowerCase());
    if (window.claude || !parts || game.screen === "match" || net.pen) return;
    const [, flower, number] = parts;
    net.invitedPen = flower[0].toUpperCase() + flower.slice(1) + " " + number;
    openSelect("online");
  }
  addEventListener("hashchange", readInviteLink);
  onTap("invite-button", async (button) => {
    net.hasInvited = true;
    if (net.isSearching) stayInThisPen();
    const slug = net.pen.toLowerCase().replace(" ", "-");
    const url = location.origin + location.pathname + "#" + slug;
    if (navigator.share && matchMedia("(pointer:coarse)").matches) {
      const text = "Ayo adu domba! Aku di kandang " + net.pen + ".";
      try {
        await navigator.share({ title: "Dombarbar", text, url });
        return;
      } catch (e) {
        if (e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      button.textContent = "Link disalin";
      setTimeout(() => {
        button.textContent = "Undang teman";
      }, 2000);
    } catch (e) {
      net.penNotice = "Kirim link ini ke temanmu: " + url;
      game.penKey = "";
    }
  });

  /* Host: queue, start, and end of a match. */
  function createHostedPen() {
    return {
      matchNo: 0,
      queue: [],
      players: null,
      active: false,
      wins: {},
      lastResult: null, // [winner id, winner name, rounds won, rounds lost]
      notice: "",
      looks: undefined,
      names: undefined,
      offsets: [null, null], // host tick minus player tick, smoothed
      lastInputTicks: [null, null],
      inputs: [null, null], // last valid input per player
      match: null,
    };
  }
  function finishHostedMatch(hosted, findMember) {
    const { winner, wins } = hosted.match;
    const winnerId = hosted.players[winner];
    const loserId = hosted.players[1 - winner];
    hosted.active = false;
    hosted.notice = "";
    hosted.lastResult = [winnerId, findMember(winnerId).name, wins[winner], wins[1 - winner]];
    hosted.wins[winnerId] = (hosted.wins[winnerId] || 0) + 1;
    if (hosted.queue.length > 2) {
      // the winner stays, the loser goes to the back
      const others = hosted.queue.filter((id) => id !== winnerId && id !== loserId);
      hosted.queue = [winnerId, ...others, loserId];
    }
  }
  function startHostedMatch(hosted, findMember) {
    hosted.matchNo++;
    hosted.players = hosted.queue.slice(0, 2);
    hosted.active = true;
    hosted.offsets = [null, null];
    hosted.lastInputTicks = [null, null];
    hosted.looks = hosted.players.map((id) => findMember(id).look);
    hosted.names = hosted.players.map((id) => findMember(id).name);
    hosted.match = Sim.createMatch(hosted.looks.map((look) => look.ram));
  }
  function updateHostedPen(members) {
    if (!net.hosted) net.hosted = createHostedPen();
    const { hosted } = net;
    const isPresent = (id) => members.some((person) => person.id === id);
    const findMember = (id) => members.find((person) => person.id === id);
    const isReady = (id) => findMember(id).readyFor === hosted.matchNo + 1;
    const staying = hosted.queue.filter(isPresent);
    const newcomers = members.map((person) => person.id).filter((id) => !hosted.queue.includes(id));
    hosted.queue = staying.concat(newcomers);

    if (hosted.active) {
      if (!hosted.players.every(isPresent)) {
        hosted.active = false;
        hosted.lastResult = null;
        hosted.notice = "Lawan keluar dari kandang.";
      } else if (hosted.match.phase === "over" && hosted.match.phaseTick > 110) {
        finishHostedMatch(hosted, findMember);
      }
    } else if (hosted.queue.length >= 2 && hosted.queue.slice(0, 2).every(isReady)) {
      startHostedMatch(hosted, findMember);
    }

    const wins = {};
    hosted.queue.forEach((id) => {
      if (hosted.wins[id]) wins[id] = hosted.wins[id];
    });
    return {
      matchNo: hosted.matchNo,
      queue: hosted.queue.slice(0, 24),
      players: hosted.players,
      active: hosted.active,
      wins,
      lastResult: hosted.lastResult,
      notice: hosted.notice,
      looks: hosted.looks,
      names: hosted.names,
      offsets: hosted.offsets,
    };
  }
  const fromInputPacket = (packet) => ({
    charge: !!packet.charge,
    guard: !!packet.guard,
    attackCount: +packet.attackCount || 0,
    power: clamp(+packet.power || 0, 0, 100),
    skillCount: +packet.skillCount || 0,
  });
  /* Host: the input of player i, and how far that player's clock is from ours. */
  function hostInputFrom(id, i) {
    const { hosted } = net;
    if (id === net.selfId) return controls[0].input;
    const person = net.people.get(id);
    const packet = person && person.input;
    if (!packet || typeof packet !== "object" || packet.matchNo !== hosted.matchNo) {
      if (!hosted.inputs[i]) hosted.inputs[i] = Sim.createInput();
      return hosted.inputs[i];
    }
    if (typeof packet.tick === "number" && packet.tick !== hosted.lastInputTicks[i]) {
      hosted.lastInputTicks[i] = packet.tick;
      const offset = hosted.match.tick - packet.tick;
      const smoothed = hosted.offsets[i];
      const isJump = smoothed == null || Math.abs(smoothed - offset) > 30;
      hosted.offsets[i] = isJump ? offset : smoothed * 0.8 + offset * 0.2;
    }
    hosted.inputs[i] = fromInputPacket(packet);
    return hosted.inputs[i];
  }

  /* Buttons are sent only when they change. A guest also reports 3 times per second
     so the host knows their network delay. */
  let inputSentTick = 0;
  let sentInputKey = "";
  function sendInput(immediate) {
    if (game.mode !== "online" || !net.penState || !net.penState.active || net.role < 0) return;
    const { charge, guard, attackCount, power, skillCount } = controls[0].input;
    const key = [net.matchNo, charge, guard, attackCount, skillCount].join();
    const isKeepAliveDue = !net.hosted && game.tick - inputSentTick >= 20;
    if (!immediate && key === sentInputKey && !isKeepAliveDue) return;
    inputSentTick = game.tick;
    sentInputKey = key;
    sendPresence({
      input: {
        matchNo: net.matchNo,
        tick: game.tick,
        charge,
        guard,
        attackCount,
        power,
        skillCount,
      },
    });
  }

  /* Everyone in the pen shows the match from the host's data. */
  function startOnlineMatch(state) {
    net.matchNo = state.matchNo;
    net.role = state.players.indexOf(net.selfId);
    if (net.role >= 0) {
      net.isSearching = false;
      setReadyFor(0); // or we would look like a searcher when the opponent quits
    }
    game.mode = "online";
    game.looks = state.looks.map(sanitizeLook);
    game.names = state.names.map((name) => sanitizeName(name) || "Tamu");
    game.playerIndex = net.role;
    game.inputHistory = [];
    controls[0].ramIndex = Math.max(0, net.role);
    lastRound = 1;
    prepareMatch(game.looks.map((look) => look.ram));
    if (net.hosted && net.hostSince != null) game.match = net.hosted.match;
    buildPads(net.role < 0 ? 0 : 1);
    renderHudNames();
    openScreen("match");
    announce("Ronde 1", 1.3);
    sendInput(true);
  }
  function remoteInput(state, i) {
    const person = net.people.get(state.players[i]);
    const packet = person && person.input;
    if (packet && packet.matchNo === state.matchNo) return fromInputPacket(packet);
    // unknown: repeat the counters we already saw so nothing is triggered
    const ram = game.match.rams[i];
    return {
      charge: false,
      guard: false,
      attackCount: ram.lastAttack,
      power: 0,
      skillCount: ram.lastSkill,
    };
  }
  function receiveSnapshot(state) {
    const packed = state.match;
    if (!packed || !Array.isArray(packed.rams) || packed.rams.length !== 2) return;
    const match = Sim.unpack(packed);
    match.rams.forEach((ram, i) => {
      ram.id = game.looks[i].ram;
    });
    game.match = match;
    processEvents();
    if (net.role < 0 || !state.offsets) return;
    const offset = state.offsets[net.role];
    if (typeof offset !== "number") return;
    // replay our own inputs that the host has not seen yet
    const missingTicks = clamp(Math.round(game.tick - (match.tick - offset)), 0, 36);
    for (let t = game.tick - missingTicks + 1; t <= game.tick; t++) predictStep(state, t);
  }
  function predictStep(state, atTick) {
    const recorded = game.inputHistory[atTick & 127];
    const ownInput = recorded && recorded.tick === atTick ? recorded.input : controls[0].input;
    const inputs = [0, 1].map((i) => (i === net.role ? ownInput : remoteInput(state, i)));
    Sim.step(game.match, inputs, true);
  }
  function stepHostedMatch() {
    const { match, players } = net.hosted;
    Sim.step(match, [hostInputFrom(players[0], 0), hostInputFrom(players[1], 1)]);
  }
  function stepOnline() {
    const state = net.penState;
    if (!state || !state.active) return;
    if (net.role >= 0) {
      game.inputHistory[game.tick & 127] = { tick: game.tick, input: { ...controls[0].input } };
      sendInput(false);
    }
    const snapshotAge = game.tick - net.lastSnapshotTick;
    if (net.hosted) {
      stepHostedMatch();
      processEvents();
    } else if (snapshotAge < 90) {
      predictStep(state, game.tick);
    } else if (snapshotAge % 150 === 90) {
      announce("Menunggu sinyal…", 2.3); // the host is silent for too long: stop predicting
    }
    const { match } = game;
    const isOver = match.phase === "over";
    if (isOver && !net.winnerAnnounced) announce(game.names[match.winner] + " menang!", 1.8);
    net.winnerAnnounced = isOver;
  }

  function checkConnection() {
    const { room } = net;
    const disconnected = !!room.isConnected && !room.isConnected();
    if (disconnected === net.disconnected) return;
    net.disconnected = disconnected;
    net.penListKey = "";
    game.penKey = "";
    renderOnline();
  }
  /* People may drop out of the peer list for a moment: forget them after 4 seconds. */
  function forgetMissingPeople(now) {
    const present = new Set(net.peers.map((peer) => peer.peer));
    for (const [id, person] of net.people) {
      if (present.has(id)) {
        person.lastSeen = now;
      } else if (now - person.lastSeen > 4000) {
        net.people.delete(id);
        if (game.screen === "online") renderOnline();
      }
    }
  }
  function abortMatchToPen() {
    net.readyFor = 0;
    sendPresence({ readyFor: 0, input: null });
    game.match = null;
    returnToPen();
  }
  function hostPen(members, dt) {
    net.hostlessSeconds = 0;
    const state = updateHostedPen(members);
    net.sinceStateSent += dt;
    const key = state.active ? "" : JSON.stringify(state);
    const isDue = state.active ? net.sinceStateSent > 0.05 : key !== net.sentStateKey;
    if (isDue) {
      net.sinceStateSent = 0;
      net.sentStateKey = key;
      const penState = state.active ? { ...state, match: Sim.pack(net.hosted.match) } : state;
      sendPresence({ penState });
    }
    return state;
  }
  /* No host: stop the match, and after a while the longest member takes over. */
  function waitForHost(members, now, dt) {
    net.hostlessSeconds += dt;
    if (net.hostlessSeconds > 0.5 && game.screen === "match") {
      net.penState = null;
      net.penNotice = "Tuan kandang keluar. Laga dihentikan.";
      abortMatchToPen();
    }
    if (net.hostlessSeconds > 2.5 && !net.disconnected && members[0].id === net.selfId) {
      net.hostSince = now;
      net.sentStateKey = null;
      sendPresence({ hostSince: now });
    }
  }
  function followHost(members, host, now, dt) {
    if (net.hostSince != null && host && host.id !== net.selfId) {
      net.hostSince = null; // someone else has been host for longer
      net.hosted = null;
      sendPresence({ hostSince: null, penState: null });
    }
    if (!host) {
      waitForHost(members, now, dt);
      return null;
    }
    net.hostlessSeconds = 0;
    const state = host.penState;
    const isValid = state && typeof state === "object" && Array.isArray(state.queue);
    return isValid ? state : null;
  }
  function applyPenState(state) {
    const isNew = state !== net.penState;
    net.penState = state;
    const { players, looks, names } = state;
    const hasMatch =
      state.active && Array.isArray(players) && Array.isArray(looks) && Array.isArray(names);
    if (hasMatch) {
      if (state.matchNo !== net.matchNo || game.screen !== "match") {
        // do not interrupt someone who is changing rams or searching, unless it is their turn
        const isChangingRam = selection.purpose === "pen" && game.screen === "select";
        const isBusy = isChangingRam || net.isSearching;
        if (!isBusy || players.includes(net.selfId)) startOnlineMatch(state);
      }
      if (isNew && !net.hosted && game.screen === "match") {
        net.lastSnapshotTick = game.tick;
        receiveSnapshot(state);
      }
      net.penNotice = "";
    } else if (game.screen === "match" && game.mode === "online") {
      abortMatchToPen();
    }
  }
  function updateOnline(dt) {
    if (!net.room) return;
    checkConnection();
    const now = Date.now();
    forgetMissingPeople(now);
    if (!net.pen) return;
    const members = penMembers();
    if (!members.length) return;
    const host = findHost(members);
    const isHost = host && host.id === net.selfId && net.hostSince != null;
    const state = isHost ? hostPen(members, dt) : followHost(members, host, now, dt);
    if (state) applyPenState(state);
    updateSearch(members, state, dt);
    if (game.screen === "pen") renderPen(members);
  }

  function lastEventText(state) {
    if (net.penNotice) return net.penNotice;
    if (!state) return "";
    if (state.notice) return state.notice;
    if (!Array.isArray(state.lastResult)) return "";
    const [, winnerName, roundsWon, roundsLost] = state.lastResult;
    return `${sanitizeName(winnerName) || "Tamu"} menang ${+roundsWon || 0} lawan ${+roundsLost || 0}.`;
  }
  function penHintText({ hasOpponent, isPlaying, isReady }) {
    if (net.isSearching) {
      return hasOpponent
        ? "Lawan ketemu. Menunggu dia siap…"
        : "Mencari lawan… Laga mulai sendiri saat ada yang masuk.";
    }
    if (!hasOpponent) {
      return net.isWeb
        ? "Menunggu teman. Tekan Undang teman untuk mengirim link kandang ini."
        : "Menunggu teman. Minta mereka membuka halaman ini, pilih Main online, lalu masuk ke kandangmu.";
    }
    if (!isPlaying) return "Kamu antre. Pemenang bertahan, yang kalah pindah ke belakang.";
    return isReady ? "Menunggu lawan siap…" : "Tekan Siap adu. Laga mulai saat kedua pemain siap.";
  }
  function penStatusText(state, flags) {
    if (net.disconnected) return "Sambungan putus. Mencoba lagi…";
    return [lastEventText(state), penHintText(flags)].filter(Boolean).join(" ");
  }
  function queueLabel(position, isReady) {
    if (position > 1) return "Antre " + (position - 1);
    return isReady ? "Siap" : "Belum siap";
  }
  function createQueueCard(person, position, state) {
    const wins = (state && state.wins && +state.wins[person.id]) || 0;
    const isReady = state && person.readyFor === state.matchNo + 1;
    const selfMark = person.id === net.selfId ? " (kamu)" : "";
    const winsText = wins ? `, menang ${wins} kali` : "";
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML =
      `<canvas></canvas>` +
      `<div><b>${escapeHtml(person.name)}${selfMark}</b>${RAMS[person.look.ram].name}${winsText}</div>` +
      `<em class="${isReady ? "positive" : ""}">${queueLabel(position, isReady)}</em>`;
    drawThumbnail(card.firstChild, person.look);
    return card;
  }
  function renderPen(members) {
    const state = net.penState;
    const queued = state
      ? state.queue.map((id) => members.find((person) => person.id === id)).filter(Boolean)
      : [];
    members.forEach((person) => {
      if (!queued.includes(person)) queued.push(person);
    });
    const hasOpponent = queued.length > 1;
    const isPlaying = queued.slice(0, 2).some((person) => person.id === net.selfId);
    const isReady = state && net.readyFor === state.matchNo + 1;
    const isVisiting = net.isSearching && net.hostSince == null;

    const key = JSON.stringify([
      queued.map((person) => [
        person.id,
        person.name,
        person.look,
        person.readyFor,
        state && state.wins && state.wins[person.id],
      ]),
      state && state.matchNo,
      state && state.lastResult,
      state && state.notice,
      isReady,
      net.isSearching,
      isVisiting,
      net.penNotice,
    ]);
    if (key === game.penKey) return;
    game.penKey = key;

    game.showcase = queued.slice(0, 2).map((person) => person.look);
    game.match = null;
    $("pen-title").textContent = "Kandang " + net.pen;
    $("pen-status").textContent = penStatusText(state, { hasOpponent, isPlaying, isReady });
    $("queue").replaceChildren(
      ...queued.slice(0, 12).map((person, i) => createQueueCard(person, i, state)),
    );
    $("pen-random-opponent-button").hidden = hasOpponent || net.isSearching;
    $("ready-button").hidden = !isPlaying || !hasOpponent;
    $("ready-button").textContent = isReady ? "Batal siap" : "Siap adu";
    $("ready-button").className = "button " + (isReady ? "" : "red");
    // a search may soon leave a pen that belongs to someone else, so do not invite friends there
    $("invite-button").hidden = !net.isWeb || isVisiting;
    measure();
  }

  /* ---------- main loop ---------- */
  const STEP_SECONDS = 1 / 60;
  const MAX_STEPS_PER_FRAME = 7;
  let lastFrameTime = 0;
  let unsimulatedTime = 0;
  function frame(timestamp) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (timestamp - lastFrameTime) / 1000 || 0.016);
    lastFrameTime = timestamp;
    updateOnline(dt);
    if (!game.paused) {
      time += dt;
      unsimulatedTime += dt;
      let steps = 0;
      while (unsimulatedTime >= STEP_SECONDS && steps++ < MAX_STEPS_PER_FRAME) {
        unsimulatedTime -= STEP_SECONDS;
        tick();
      }
      if (steps > MAX_STEPS_PER_FRAME) unsimulatedTime = 0; // too slow: drop the backlog
    }
    draw(game.paused ? 0.0001 : dt);
  }
  /* hotData: snapshot from before a hot reload inside Claude, possibly from the old version. */
  function start(hotData) {
    if (hotData && hotData.look) {
      const saved = "nama" in hotData ? fromLegacyPlayer(hotData) : hotData;
      playerOne.look = sanitizeLook(saved.look);
      playerOne.name = sanitizeName(saved.name) || playerOne.name;
    }
    openScreen("menu");
    readInviteLink();
    requestAnimationFrame(frame);
    connect();
    setInterval(() => {
      if (net.status === "connecting") renderOnline();
    }, 3000);
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) {
    hot.snapshot(() => ({ look: playerOne.look, name: playerOne.name }));
  }
  if (hot && hot.ready) hot.ready(start);
  else start(hot && hot.data);
  window.__game = { game, net, controls, views, camera };
}
