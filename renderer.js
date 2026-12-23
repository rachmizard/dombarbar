/* Dombarbar: draws the rams and the arena (canvas 2D).
   Rams are drawn facing right with the origin on the ground; 100 units = 1 arena unit. */
(function (root) {
  "use strict";

  const TAU = Math.PI * 2;
  const INK = "#2b1420";
  const CREAM = "#fbeedb";

  const WOOLS = [
    { name: "Putih gading", color: "#fff1d6" },
    { name: "Cokelat", color: "#9a5a34" },
    { name: "Arang", color: "#5a5363" },
    { name: "Abu", color: "#c3cad6" },
    { name: "Karamel", color: "#e8a850" },
    { name: "Merah muda", color: "#ffa3bb" },
    { name: "Biru langit", color: "#82cdf0" },
    { name: "Pandan", color: "#9ad66e" },
  ];

  const ACCESSORIES = ["Polos", "Lonceng", "Iket batik", "Kacamata", "Kembang", "Sarung", "Caping"];
  // Indexes into ACCESSORIES
  const BELL = 1;
  const HEADBAND = 2;
  const SUNGLASSES = 3;
  const FLOWER = 4;
  const SARONG = 5;
  const CONICAL_HAT = 6;

  // Index into BODIES of the ram that is always chewing a leaf
  const LEAF_CHEWER = 3;

  const BODY_CENTER_X = -10;

  /* One body per ram. radiusX/radiusY: torso size; centerY: torso centre height;
     puffRadius/puffCount: wool puffs; hornTurn: how far the horn curls, in radians. */
  const BODIES = [
    {
      scale: 1,
      radiusX: 74,
      radiusY: 48,
      centerY: -98,
      puffRadius: 25,
      puffCount: 13,
      faceColor: "#6b3a2a",
      legColor: "#6b3a2a",
      hornColor: "#d9a45b",
      hornShade: "#a86f33",
      defaultWool: 0,
      hornRadius: 29,
      hornWidth: 21,
      hornTurn: 7.2,
    },
    {
      scale: 1.05,
      radiusX: 88,
      radiusY: 58,
      centerY: -98,
      puffRadius: 27,
      puffCount: 14,
      faceColor: "#3f2a2a",
      legColor: "#3f2a2a",
      hornColor: "#c9b79c",
      hornShade: "#8f7c63",
      defaultWool: 1,
      hornRadius: 23,
      hornWidth: 21,
      hornTurn: 5.4,
    },
    {
      scale: 1,
      radiusX: 66,
      radiusY: 37,
      centerY: -108,
      puffRadius: 18,
      puffCount: 15,
      faceColor: "#4b4a5c",
      legColor: "#4b4a5c",
      hornColor: "#f0c85a",
      hornShade: "#b98a26",
      defaultWool: 3,
      hornRadius: 24,
      hornWidth: 15,
      hornTurn: 6.4,
    },
    {
      scale: 1,
      radiusX: 74,
      radiusY: 56,
      centerY: -98,
      puffRadius: 33,
      puffCount: 11,
      faceColor: "#f2b9a0",
      legColor: "#d9977c",
      hornColor: "#cfa777",
      hornShade: "#94703f",
      defaultWool: 7,
      hornRadius: 20,
      hornWidth: 15,
      hornTurn: 5.6,
    },
    {
      scale: 1.02,
      radiusX: 78,
      radiusY: 49,
      centerY: -98,
      puffRadius: 22,
      puffCount: 15,
      faceColor: "#8d8f9c",
      legColor: "#5f6170",
      hornColor: "#b9c6d8",
      hornShade: "#6d7c92",
      defaultWool: 2,
      hornRadius: 36,
      hornWidth: 25,
      hornTurn: 8.0,
    },
    {
      scale: 1,
      radiusX: 78,
      radiusY: 42,
      centerY: -106,
      puffRadius: 0,
      puffCount: 0,
      faceColor: "#8a4a26",
      legColor: "#e9d3b4",
      hornColor: "#7b6650",
      hornShade: "#4d3d2e",
      defaultWool: 0,
      isGoat: true,
    },
  ];

  // Wool puffs [x, y, radius] around the torso, with a fixed pseudo-random size per puff.
  BODIES.forEach((body, bodyIndex) => {
    body.puffs = [];
    for (let i = 0; i < body.puffCount; i++) {
      const angle = (i / body.puffCount) * TAU;
      const jitter = ((i * 37 + bodyIndex * 11) % 10) / 10;
      body.puffs.push([
        BODY_CENTER_X + Math.cos(angle) * body.radiusX * 0.86,
        body.centerY + Math.sin(angle) * body.radiusY * 0.8,
        body.puffRadius * (0.9 + jitter * 0.22),
      ]);
    }
  });

  /* ---------- helpers ---------- */

  const lerp = (a, b, t) => a + (b - a) * t;

  const parseHexColor = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

  const mixedColors = {};
  function mixColors(from, to, amount) {
    const key = from + to + amount;
    if (mixedColors[key]) return mixedColors[key];
    const target = parseHexColor(to);
    const channels = parseHexColor(from).map((value, i) =>
      Math.round(value + (target[i] - value) * amount)
        .toString(16)
        .padStart(2, "0"),
    );
    mixedColors[key] = "#" + channels.join("");
    return mixedColors[key];
  }

  function strokePath(ctx, width, color = INK) {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function fillPath(ctx, color) {
    ctx.fillStyle = color;
    ctx.fill();
  }

  function traceLine(ctx, points) {
    ctx.beginPath();
    points.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
  }

  function tracePolygon(ctx, points) {
    traceLine(ctx, points);
    ctx.closePath();
  }

  function traceCircle(ctx, x, y, radius) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
  }

  function traceEllipse(ctx, x, y, radiusX, radiusY, rotation = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, radiusX, radiusY, rotation, 0, TAU);
  }

  /* ---------- ram ---------- */

  function drawLeg(ctx, body, hipX, hipY, phase, gait, isFar = false) {
    const swing = Math.sin(phase) * gait;
    const lift = Math.max(0, Math.cos(phase)) * gait * 26;
    const length = -hipY;
    const kneeX = hipX + Math.sin(swing * 0.7) * length * 0.5 + (gait ? 3 : 0);
    const kneeY = hipY + length * 0.5 - lift * 0.4;
    const hoofX = hipX + Math.sin(swing) * length * 0.95;
    const hoofY = -8 - lift;

    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    traceLine(ctx, [
      [hipX, hipY],
      [kneeX, kneeY],
      [hoofX, hoofY],
    ]);
    strokePath(ctx, 25);
    strokePath(ctx, 16, isFar ? mixColors(body.legColor, INK, 0.4) : body.legColor);

    tracePolygon(ctx, [
      [hoofX - 9, hoofY - 2],
      [hoofX + 9, hoofY - 2],
      [hoofX + 12, hoofY + 8],
      [hoofX - 10, hoofY + 8],
    ]);
    fillPath(ctx, INK);
    strokePath(ctx, 4);
  }

  /* Curled ram horn: starts at the forehead, goes back, down, then forward. */
  function drawCurledHorn(ctx, body, isFar) {
    const segments = 34;
    const centerX = -13;
    const centerY = -1;
    const outer = [];
    const inner = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const angle = -0.95 - t * body.hornTurn;
      const radius = body.hornRadius * (1 - 0.68 * t);
      const halfWidth = (body.hornWidth * (1 - 0.8 * t)) / 2 + 1;
      const tipFlare = t > 0.85 ? (t - 0.85) * 40 : 0;
      const outerRadius = radius + halfWidth + tipFlare;
      const innerRadius = Math.max(1, radius - halfWidth + tipFlare);
      outer.push([
        centerX + Math.cos(angle) * outerRadius,
        centerY + Math.sin(angle) * outerRadius * 1.04,
      ]);
      inner.push([
        centerX + Math.cos(angle) * innerRadius,
        centerY + Math.sin(angle) * innerRadius * 1.04,
      ]);
    }

    const fillColor = isFar ? mixColors(body.hornShade, INK, 0.3) : body.hornColor;
    const ridgeColor = isFar ? INK : body.hornShade;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // From tip to base, so the outer coil covers the inner one.
    for (let i = segments; i > 0; i--) {
      tracePolygon(ctx, [outer[i], outer[i - 1], inner[i - 1], inner[i]]);
      fillPath(ctx, fillColor);
      strokePath(ctx, 1.5, fillColor);
      traceLine(ctx, [outer[i], outer[i - 1]]);
      strokePath(ctx, 4.5);
      traceLine(ctx, [inner[i], inner[i - 1]]);
      strokePath(ctx, 3);
      if (i % 2 === 0) {
        const pointAcross = (t) => [
          lerp(outer[i][0], inner[i][0], t),
          lerp(outer[i][1], inner[i][1], t),
        ];
        traceLine(ctx, [pointAcross(0.1), pointAcross(0.75)]);
        strokePath(ctx, 3, ridgeColor);
      }
    }
    traceLine(ctx, [outer[0], inner[0]]);
    strokePath(ctx, 4);
  }

  /* Goat horn: sweeps backwards like a sabre. */
  function drawGoatHorn(ctx, body, isFar) {
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(8, -20);
    ctx.bezierCurveTo(2, -58, -26, -84, -62, -82);
    ctx.bezierCurveTo(-38, -68, -22, -48, -16, -18);
    ctx.closePath();
    fillPath(ctx, isFar ? body.hornShade : body.hornColor);
    strokePath(ctx, 5);
    if (isFar) return;
    for (let i = 0; i < 5; i++) {
      const t = i / 5;
      traceLine(ctx, [
        [lerp(6, -28, t * t + t * 0.2), lerp(-28, -76, t)],
        [lerp(-14, -32, t), lerp(-26, -66, t)],
      ]);
      strokePath(ctx, 3, body.hornShade);
    }
  }

  function drawHorn(ctx, body, isFar = false) {
    if (body.isGoat) drawGoatHorn(ctx, body, isFar);
    else drawCurledHorn(ctx, body, isFar);
  }

  function drawFace(ctx, body) {
    ctx.beginPath();
    ctx.moveTo(-24, -20);
    ctx.bezierCurveTo(-8, -34, 14, -30, 26, -18);
    ctx.bezierCurveTo(38, -8, 54, -6, 57, 6);
    ctx.bezierCurveTo(59, 20, 48, 27, 34, 25);
    ctx.bezierCurveTo(18, 30, -6, 34, -24, 22);
    ctx.closePath();
    fillPath(ctx, body.faceColor);
    strokePath(ctx, 5);

    // Muzzle highlight, jaw shadow and the goat's blaze stay inside the face.
    ctx.save();
    ctx.clip();
    traceEllipse(ctx, 52, 12, 20, 17, 0.2);
    fillPath(ctx, mixColors(body.faceColor, "#ffffff", 0.32));
    traceEllipse(ctx, 4, 32, 40, 12);
    fillPath(ctx, mixColors(body.faceColor, INK, 0.3));
    if (body.isGoat) {
      tracePolygon(ctx, [
        [-6, -34],
        [10, -34],
        [48, -2],
        [40, 6],
      ]);
      fillPath(ctx, CREAM);
    }
    ctx.restore();

    if (body.isGoat) {
      // Beard
      ctx.beginPath();
      ctx.moveTo(24, 26);
      ctx.quadraticCurveTo(30, 56, 16, 66);
      ctx.quadraticCurveTo(12, 44, 8, 29);
      ctx.closePath();
      fillPath(ctx, CREAM);
      strokePath(ctx, 4);
    }

    // Nostril
    traceEllipse(ctx, 50, 3, 3.4, 2.4, 0.5);
    fillPath(ctx, INK);
  }

  function drawMouth(ctx, mouthOpen) {
    if (mouthOpen) {
      traceEllipse(ctx, 44, 19, 11, 3 + mouthOpen * 9, 0.1);
      fillPath(ctx, "#7a1024");
      strokePath(ctx, 3.5);
      traceEllipse(ctx, 45, 21 + mouthOpen * 5, 6, 2 + mouthOpen * 2.5, 0.1);
      fillPath(ctx, "#ff7d8f");
      return;
    }
    ctx.beginPath();
    ctx.moveTo(54, 15);
    ctx.quadraticCurveTo(44, 21, 33, 15);
    strokePath(ctx, 3.2);
  }

  function drawEyes(ctx, eyes, time) {
    if (eyes === "ko") {
      ctx.beginPath();
      ctx.moveTo(6, -12);
      ctx.lineTo(20, 2);
      ctx.moveTo(20, -12);
      ctx.lineTo(6, 2);
      strokePath(ctx, 5, "#fff");
      return;
    }
    if (eyes === "happy") {
      ctx.beginPath();
      ctx.arc(13, -3, 8, Math.PI * 1.1, Math.PI * 1.95);
      strokePath(ctx, 5, "#fff");
      return;
    }

    const isSquinting = eyes === "hurt";
    traceEllipse(ctx, 13, -5, 9.5, isSquinting ? 4 : 10);
    fillPath(ctx, "#fff");
    strokePath(ctx, 3.4);
    if (eyes === "dizzy") {
      ctx.beginPath();
      for (let i = 0; i < 14; i++) {
        const angle = i * 0.8 + time * 9;
        const radius = i * 0.55;
        ctx.lineTo(13 + Math.cos(angle) * radius, -5 + Math.sin(angle) * radius);
      }
      strokePath(ctx, 2.2);
    } else {
      traceEllipse(ctx, 16, -4, 4.6, isSquinting ? 2.6 : 5.4);
      fillPath(ctx, INK);
      traceCircle(ctx, 17.5, -6, 1.7);
      fillPath(ctx, "#fff");
    }
    if (eyes === "angry") {
      traceLine(ctx, [
        [0, -19],
        [24, -10],
      ]);
      strokePath(ctx, 6);
    }
  }

  function drawForelock(ctx, woolColor) {
    const puffs = [
      [-14, -26, 13],
      [-1, -30, 13],
      [11, -24, 10],
    ];
    // All outlines first, so the puffs merge into one shape.
    puffs.forEach(([x, y, radius]) => {
      traceCircle(ctx, x, y, radius + 4);
      fillPath(ctx, INK);
    });
    puffs.forEach(([x, y, radius]) => {
      traceCircle(ctx, x, y, radius);
      fillPath(ctx, woolColor);
    });
  }

  function drawEar(ctx, body, time, gait) {
    const { isGoat, faceColor } = body;
    const flap = Math.sin(time * 3) * 0.08 + gait * 0.5;
    ctx.save();
    ctx.translate(isGoat ? -16 : -14, isGoat ? -6 : 0);
    ctx.rotate(isGoat ? 1.45 + flap : 2.6 + flap);
    if (isGoat) {
      traceEllipse(ctx, 26, 0, 30, 11);
      fillPath(ctx, mixColors(faceColor, "#fff1d6", 0.18));
    } else {
      traceEllipse(ctx, 9, 0, 12, 6);
      fillPath(ctx, mixColors(faceColor, "#ffffff", 0.15));
    }
    strokePath(ctx, 4);
    ctx.restore();
  }

  function drawLeaf(ctx) {
    ctx.beginPath();
    ctx.moveTo(40, 21);
    ctx.quadraticCurveTo(62, 40, 74, 22);
    ctx.quadraticCurveTo(60, 14, 40, 21);
    fillPath(ctx, "#2ba84a");
    strokePath(ctx, 3.5);
  }

  function drawHeadband(ctx) {
    const batikColor = "#6a2a17";
    ctx.beginPath();
    ctx.moveTo(-26, -20);
    ctx.quadraticCurveTo(4, -46, 28, -17);
    ctx.lineTo(24, -10);
    ctx.quadraticCurveTo(2, -28, -24, -6);
    ctx.closePath();
    fillPath(ctx, batikColor);
    strokePath(ctx, 4);

    // Knot
    tracePolygon(ctx, [
      [-4, -34],
      [6, -56],
      [16, -30],
    ]);
    fillPath(ctx, batikColor);
    strokePath(ctx, 4);

    const dots = [
      [-14, -20],
      [-2, -28],
      [11, -25],
      [6, -40],
    ];
    dots.forEach(([x, y]) => {
      traceCircle(ctx, x, y, 3);
      fillPath(ctx, "#ffd25a");
    });
  }

  function drawSunglasses(ctx) {
    ctx.beginPath();
    ctx.moveTo(-6, -14);
    ctx.lineTo(32, -11);
    ctx.lineTo(29, 5);
    ctx.quadraticCurveTo(16, 10, 3, 4);
    ctx.closePath();
    fillPath(ctx, "#17131c");
    strokePath(ctx, 4);
    // Glare
    traceLine(ctx, [
      [6, -9],
      [14, -8],
      [9, 1],
    ]);
    strokePath(ctx, 3, "#86d6f5");
  }

  function drawFlower(ctx, time) {
    ctx.save();
    ctx.translate(-2, -42);
    ctx.rotate(Math.sin(time * 2) * 0.1);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * TAU;
      traceCircle(ctx, Math.cos(angle) * 11, Math.sin(angle) * 11, 8);
      fillPath(ctx, "#ff4f7b");
      strokePath(ctx, 3.4);
    }
    traceCircle(ctx, 0, 0, 8);
    fillPath(ctx, "#ffd21f");
    strokePath(ctx, 3.4);
    ctx.restore();
  }

  function drawConicalHat(ctx) {
    ctx.save();
    ctx.translate(-4, -36);
    ctx.rotate(-0.12);
    ctx.beginPath();
    ctx.moveTo(-56, 10);
    ctx.quadraticCurveTo(-20, -8, 0, -40);
    ctx.quadraticCurveTo(20, -8, 56, 10);
    ctx.quadraticCurveTo(0, 26, -56, 10);
    ctx.closePath();
    fillPath(ctx, "#f0cf7d");
    strokePath(ctx, 5);
    const weaveEnds = [
      [-36, 9],
      [-14, 15],
      [12, 15],
      [35, 10],
    ];
    weaveEnds.forEach((end) => {
      traceLine(ctx, [[0, -32], end]);
      strokePath(ctx, 2.4, "#b98a3a");
    });
    ctx.restore();
  }

  function drawHead(ctx, body, look, pose) {
    ctx.save();
    ctx.translate(9, -5);
    ctx.scale(0.94, 0.94);
    drawHorn(ctx, body, true);
    ctx.restore();

    drawFace(ctx, body);
    drawMouth(ctx, pose.mouthOpen);
    drawEyes(ctx, pose.eyes, pose.time);
    if (!body.isGoat) drawForelock(ctx, WOOLS[look.wool].color);
    if (look.accessory === HEADBAND) drawHeadband(ctx);
    drawHorn(ctx, body);
    drawEar(ctx, body, pose.time, pose.gait || 0);
    if (look.ram === LEAF_CHEWER) drawLeaf(ctx);
    if (look.accessory === SUNGLASSES) drawSunglasses(ctx);
    if (look.accessory === FLOWER) drawFlower(ctx, pose.time);
    if (look.accessory === CONICAL_HAT) drawConicalHat(ctx);
  }

  /* Point on the neck: 0 = shoulder, 1 = behind the head. */
  function neckPoint(body, head, t) {
    return [lerp(50, head.x - 16, t), lerp(body.centerY - 20, head.y + 6, t)];
  }

  /* Torso and neck outline, grown outwards by `expand`. */
  function traceBody(ctx, body, head, expand) {
    ctx.beginPath();
    if (body.isGoat) traceGoatBody(ctx, body.centerY, head, expand);
    else traceWoolBody(ctx, body, head, expand);
  }

  function traceGoatBody(ctx, centerY, head, expand) {
    ctx.moveTo(-86 - expand, centerY - 16);
    ctx.bezierCurveTo(
      -80,
      centerY - 46 - expand,
      10,
      centerY - 42 - expand,
      40,
      centerY - 44 - expand,
    );
    ctx.lineTo(head.x - 24, head.y - 22 - expand);
    ctx.lineTo(head.x + 4 + expand, head.y + 22);
    ctx.bezierCurveTo(
      66 + expand,
      centerY + 8,
      62 + expand,
      centerY + 34,
      34,
      centerY + 38 + expand,
    );
    ctx.bezierCurveTo(
      0,
      centerY + 48 + expand,
      -50,
      centerY + 44 + expand,
      -76,
      centerY + 34 + expand,
    );
    ctx.bezierCurveTo(
      -94 - expand,
      centerY + 20,
      -94 - expand,
      centerY,
      -86 - expand,
      centerY - 16,
    );
    ctx.closePath();
  }

  function traceWoolBody(ctx, body, head, expand) {
    // moveTo the start of each arc keeps the puffs as separate subpaths.
    const addPuff = ([x, y, radius]) => {
      ctx.moveTo(x + radius + expand, y);
      ctx.arc(x, y, radius + expand, 0, TAU);
    };
    const { centerY, radiusX, radiusY } = body;
    body.puffs.forEach(addPuff);
    ctx.moveTo(BODY_CENTER_X + radiusX + expand, centerY);
    ctx.ellipse(BODY_CENTER_X, centerY, radiusX * 0.95 + expand, radiusY * 0.9 + expand, 0, 0, TAU);
    const neckRadius = body.puffRadius * 0.95 + 6;
    addPuff([...neckPoint(body, head, 0.35), neckRadius + 4]);
    addPuff([...neckPoint(body, head, 0.85), neckRadius]);
    // Tail
    addPuff([-92, centerY - 12, 15]);
  }

  function drawGoatTail(ctx, centerY, color) {
    ctx.beginPath();
    ctx.moveTo(-78, centerY - 24);
    ctx.quadraticCurveTo(-100, centerY - 40, -92, centerY - 62);
    ctx.quadraticCurveTo(-78, centerY - 50, -66, centerY - 34);
    ctx.closePath();
    fillPath(ctx, color);
    strokePath(ctx, 5);
  }

  function drawGoatPatches(ctx, body) {
    traceEllipse(ctx, -52, body.centerY - 22, 34, 30, 0.3);
    fillPath(ctx, body.faceColor);
    traceEllipse(ctx, 62, body.centerY - 34, 34, 46, 0.5);
    fillPath(ctx, body.faceColor);
  }

  function drawWoolCurls(ctx, body, color, shade) {
    const highlight = mixColors(color, "#ffffff", 0.55);
    const curls = [
      [-58, -14],
      [-30, -30],
      [0, -12],
      [28, -26],
      [-18, 6],
      [-46, 14],
      [34, 4],
    ];
    ctx.lineCap = "round";
    curls.forEach(([x, y], i) => {
      const curlY = body.centerY + (y * body.radiusY) / 50;
      ctx.beginPath();
      ctx.arc(x, curlY, body.puffRadius * 0.42, 2.7 + i * 0.3, 5.9 + i * 0.3);
      strokePath(ctx, 5, i < 4 ? highlight : mixColors(color, shade, 0.6));
    });
  }

  function drawSarong(ctx, centerY) {
    const top = centerY - 120;
    ctx.fillStyle = "#17804a";
    ctx.fillRect(-52, top, 66, 240);
    // Checks
    ctx.fillStyle = "rgba(255,255,255,.55)";
    [-44, -22, 0].forEach((x) => ctx.fillRect(x, top, 6, 240));
    for (let y = centerY - 90; y < centerY + 90; y += 24) ctx.fillRect(-52, y, 66, 6);
    // Hems
    ctx.fillStyle = "#ffd21f";
    ctx.fillRect(-52, top, 5, 240);
    ctx.fillRect(9, top, 5, 240);
  }

  function drawBell(ctx, body, head, time, gait) {
    const [neckX, neckY] = neckPoint(body, head, 0.7);
    ctx.save();
    ctx.translate(neckX, neckY + 26);
    // Collar
    ctx.beginPath();
    ctx.moveTo(-34, -22);
    ctx.quadraticCurveTo(0, 14, 30, -14);
    strokePath(ctx, 15);
    strokePath(ctx, 8, "#e3263a");

    ctx.translate(4, 4);
    ctx.rotate(Math.sin(time * 6) * (0.08 + gait * 0.4));
    ctx.beginPath();
    ctx.moveTo(-13, 24);
    ctx.quadraticCurveTo(-13, 0, 0, -1);
    ctx.quadraticCurveTo(13, 0, 13, 24);
    ctx.closePath();
    fillPath(ctx, "#ffc928");
    strokePath(ctx, 4);
    traceCircle(ctx, 0, 27, 5);
    fillPath(ctx, INK);
    ctx.restore();
  }

  function drawLegs(ctx, body, pose, gait, gaitPhase) {
    const hipY = body.centerY + body.radiusY * 0.5;
    // Once flipped over by a knockout, the legs kick in the air.
    const isFlipped = (pose.koProgress || 0) > 0.5;
    const legGait = isFlipped ? 0.35 : gait;
    const phase = isFlipped ? pose.time * 7 : gaitPhase;
    drawLeg(ctx, body, -46, hipY, phase + 2.4, legGait, true);
    drawLeg(ctx, body, 40, hipY, phase + 5.2, legGait, true);
    drawLeg(ctx, body, -62, hipY, phase, legGait);
    drawLeg(ctx, body, 26, hipY, phase + 3.2, legGait);
  }

  function drawTorso(ctx, body, look, pose, head) {
    const { centerY } = body;
    const woolColor = WOOLS[look.wool].color;
    const woolShade = mixColors(woolColor, "#4a1f45", 0.3);

    if (body.isGoat) drawGoatTail(ctx, centerY, woolColor);
    traceBody(ctx, body, head, 5);
    fillPath(ctx, INK);
    traceBody(ctx, body, head, 0);
    fillPath(ctx, woolColor);

    ctx.save();
    traceBody(ctx, body, head, 0);
    ctx.clip();
    traceEllipse(
      ctx,
      BODY_CENTER_X + 10,
      centerY + body.radiusY * 1.12,
      body.radiusX * 1.35,
      body.radiusY * 0.72,
      0.03,
    );
    fillPath(ctx, woolShade);
    if (body.isGoat) drawGoatPatches(ctx, body);
    else drawWoolCurls(ctx, body, woolColor, woolShade);
    if (look.accessory === SARONG) drawSarong(ctx, centerY);
    ctx.restore();

    if (pose.armored) {
      ctx.save();
      traceBody(ctx, body, head, 2);
      ctx.globalAlpha = 0.35 + Math.sin(pose.time * 14) * 0.12;
      fillPath(ctx, "#dff3ff");
      ctx.restore();
    }
  }

  function tiltForPose(ctx, body, koProgress, lean) {
    if (koProgress > 0) {
      // Roll onto the back
      ctx.translate(BODY_CENTER_X, lerp(body.centerY, -(body.radiusY + 14), koProgress));
      ctx.rotate(-koProgress * Math.PI * 0.94);
      ctx.translate(-BODY_CENTER_X, -body.centerY);
    } else if (lean) {
      // Rear up on the hind legs, or dip on the front ones
      const pivotX = lean > 0 ? -52 : 40;
      ctx.translate(pivotX, 0);
      ctx.rotate(-lean);
      ctx.translate(-pivotX, 0);
    }
  }

  /* look: { ram, wool, accessory }
     pose: { time, gaitPhase, gait, headDown 0..1, headLift, lean, scaleX, scaleY,
             eyes, mouthOpen, koProgress 0..1, armored }; only time is required. */
  function drawRam(ctx, look, pose) {
    const body = BODIES[look.ram];
    const gait = pose.gait || 0;
    const gaitPhase = pose.gaitPhase || 0;
    const headDown = pose.headDown || 0;
    const raisedHeadY = body.centerY - (body.isGoat ? 46 : 38);
    const head = {
      x: lerp(78, 88, headDown),
      y: lerp(raisedHeadY, body.centerY + 8, headDown) + Math.sin(pose.time * 2.2) * 1.5,
      angle: lerp(0.12, 0.92, headDown) - (pose.headLift || 0),
    };

    ctx.save();
    ctx.scale(body.scale * (pose.scaleX || 1), body.scale * (pose.scaleY || 1));
    tiltForPose(ctx, body, pose.koProgress || 0, pose.lean);
    ctx.translate(0, -Math.abs(Math.sin(gaitPhase)) * gait * 9);

    drawLegs(ctx, body, pose, gait, gaitPhase);
    drawTorso(ctx, body, look, pose, head);
    if (look.accessory === BELL) drawBell(ctx, body, head, pose.time, gait);

    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(head.angle);
    drawHead(ctx, body, look, pose);
    ctx.restore();
    ctx.restore();
  }

  /* ---------- arena ---------- */

  // Sun x is a fraction of the width, y a fraction of the ground height.
  const PALETTES = [
    {
      sky: ["#27a9cf", "#a8e4e2", "#fff3bd"],
      sun: { color: "#fff6c9", x: 0.74, y: 0.2, radius: 34 },
      volcano: "#7cc0cb",
      volcanoLight: "#a9dbdc",
      ridge: "#4c9fa0",
      hills: ["#52b25f", "#3b9450"],
      ground: ["#e8ab6d", "#cf8748"],
      ringEdge: "#f6cd97",
      cloud: "#ffffff",
      isNight: false,
    },
    {
      sky: ["#d6416a", "#ff8b5c", "#ffdf9c"],
      sun: { color: "#fff1c2", x: 0.3, y: 0.42, radius: 46 },
      volcano: "#b8587c",
      volcanoLight: "#d9789a",
      ridge: "#8b4168",
      hills: ["#6f7a3e", "#55602f"],
      ground: ["#e39a60", "#bf6f42"],
      ringEdge: "#f7bd88",
      cloud: "#ffd3b0",
      isNight: false,
    },
    {
      sky: ["#0b2038", "#175070", "#4d9a97"],
      sun: { color: "#f4f7df", x: 0.76, y: 0.17, radius: 26 },
      volcano: "#1f5872",
      volcanoLight: "#3a7a92",
      ridge: "#16425a",
      hills: ["#1f5a4a", "#174639"],
      ground: ["#b57a4f", "#8a5238"],
      ringEdge: "#d9a273",
      isNight: true,
    },
  ];

  function drawSky(ctx, width, height, groundY, palette) {
    const gradient = ctx.createLinearGradient(0, 0, 0, groundY);
    palette.sky.forEach((color, i) => gradient.addColorStop(i / 2, color));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  function drawSun(ctx, width, groundY, sun) {
    const x = width * sun.x;
    const y = groundY * sun.y;
    [2.1, 1.5].forEach((haloScale) => {
      ctx.globalAlpha = 0.16;
      traceCircle(ctx, x, y, sun.radius * haloScale);
      fillPath(ctx, sun.color);
    });
    ctx.globalAlpha = 1;
    traceCircle(ctx, x, y, sun.radius);
    fillPath(ctx, sun.color);
  }

  function drawStars(ctx, width, groundY) {
    ctx.fillStyle = "#fff";
    for (let i = 0; i < 46; i++) {
      ctx.globalAlpha = 0.3 + (i % 5) / 8;
      ctx.fillRect((i * 97.3) % width, (i * 53.7) % (groundY * 0.5), 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  function drawClouds(ctx, width, groundY, color) {
    const clouds = [
      { x: 0.16, y: 0.3, scale: 1 },
      { x: 0.92, y: 0.44, scale: 0.8 },
      { x: 0.55, y: 0.12, scale: 0.6 },
    ];
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.75;
    clouds.forEach((cloud) => {
      const x = width * cloud.x;
      const y = groundY * cloud.y;
      const size = cloud.scale * 24;
      traceCircle(ctx, x, y, size);
      ctx.arc(x + size, y - size * 0.5, size * 1.1, 0, TAU);
      ctx.arc(x + size * 2.1, y, size * 0.9, 0, TAU);
      ctx.rect(x, y, size * 2.1, size * 0.9);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  /* Volcano with a crater. */
  function drawVolcano(ctx, width, baseY, peak, palette) {
    const x = width * 0.5;
    const halfWidth = Math.max(width * 0.62, 300);
    ctx.beginPath();
    ctx.moveTo(x - halfWidth, baseY);
    ctx.bezierCurveTo(
      x - halfWidth * 0.45,
      baseY - peak * 0.3,
      x - halfWidth * 0.24,
      baseY - peak * 0.8,
      x - halfWidth * 0.13,
      baseY - peak,
    );
    ctx.lineTo(x - halfWidth * 0.05, baseY - peak * 0.93);
    ctx.lineTo(x + halfWidth * 0.03, baseY - peak * 0.96);
    ctx.lineTo(x + halfWidth * 0.1, baseY - peak * 1.02);
    ctx.bezierCurveTo(
      x + halfWidth * 0.24,
      baseY - peak * 0.72,
      x + halfWidth * 0.5,
      baseY - peak * 0.28,
      x + halfWidth,
      baseY,
    );
    ctx.closePath();
    fillPath(ctx, palette.volcano);

    // Sunlit left slope
    ctx.save();
    ctx.clip();
    tracePolygon(ctx, [
      [x - halfWidth * 0.13, baseY - peak * 1.1],
      [x - halfWidth * 0.02, baseY - peak * 0.62],
      [x - halfWidth * 0.14, baseY - peak * 0.3],
      [x - halfWidth, baseY],
      [x - halfWidth, baseY - peak * 1.1],
    ]);
    fillPath(ctx, palette.volcanoLight);
    ctx.restore();
  }

  function drawRidge(ctx, width, groundY, baseY, peak, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(0, baseY - peak * 0.3);
    ctx.bezierCurveTo(
      width * 0.14,
      baseY - peak * 0.52,
      width * 0.24,
      baseY - peak * 0.4,
      width * 0.4,
      baseY - peak * 0.16,
    );
    ctx.bezierCurveTo(
      width * 0.6,
      baseY - peak * 0.1,
      width * 0.76,
      baseY - peak * 0.5,
      width,
      baseY - peak * 0.36,
    );
    ctx.lineTo(width, groundY);
    ctx.closePath();
    ctx.fill();
  }

  /* Tea plantation: a far and a near hill with planted rows. */
  function drawTeaHills(ctx, width, groundY, baseY, peak, colors) {
    const hills = [
      { leftRise: 0.3, leftDrop: 24, curveX: 0.3, curveRise: 0.34, rightRise: 0.06 },
      { leftRise: 0.12, leftDrop: 14, curveX: 0.7, curveRise: 0.02, rightRise: 0.2 },
    ];
    hills.forEach((hill, i) => {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, groundY + 40);
      ctx.lineTo(0, baseY - peak * hill.leftRise + hill.leftDrop);
      ctx.quadraticCurveTo(
        width * hill.curveX,
        baseY - peak * hill.curveRise,
        width,
        baseY - peak * hill.rightRise,
      );
      ctx.lineTo(width, groundY + 40);
      ctx.closePath();
      fillPath(ctx, colors[i]);

      ctx.clip();
      ctx.lineWidth = 3;
      ctx.strokeStyle = mixColors(colors[i], "#0f3a24", 0.22);
      for (let row = 0; row < 12; row++) {
        ctx.beginPath();
        ctx.moveTo(-10, baseY - peak * 0.3 + row * 15 + i * 30);
        ctx.quadraticCurveTo(
          width * 0.45,
          baseY - peak * 0.38 + row * 15 + i * 30,
          width + 10,
          baseY - peak * 0.02 + row * 15 + i * 20,
        );
        ctx.stroke();
      }
      ctx.restore();
    });
  }

  function drawGround(ctx, width, height, groundY, colors) {
    const gradient = ctx.createLinearGradient(0, groundY - 30, 0, height);
    gradient.addColorStop(0, colors[0]);
    gradient.addColorStop(1, colors[1]);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, groundY - 34, width, height - groundY + 34);
  }

  let backdrop = null;
  let backdropKey = "";

  /* The static scenery is costly, so it is kept in its own canvas until the view changes. */
  function updateBackdrop(width, height, groundY, paletteIndex, dpr) {
    // The ground moves while the camera settles; snapping it avoids a repaint on every frame.
    const groundStep = Math.round(groundY / 6);
    const key = [width, height, groundStep, paletteIndex, dpr].join();
    if (key === backdropKey) return;
    backdropKey = key;
    paintBackdrop(width, height, groundStep * 6, PALETTES[paletteIndex], dpr);
  }

  function paintBackdrop(width, height, groundY, palette, dpr) {
    if (!backdrop) backdrop = document.createElement("canvas");
    backdrop.width = Math.max(1, width * dpr);
    backdrop.height = Math.max(1, height * dpr);
    const ctx = backdrop.getContext("2d");
    const peak = Math.min(groundY * 0.62, 330);
    const baseY = groundY - 40;

    ctx.scale(dpr, dpr);
    drawSky(ctx, width, height, groundY, palette);
    drawSun(ctx, width, groundY, palette.sun);
    if (palette.isNight) drawStars(ctx, width, groundY);
    else drawClouds(ctx, width, groundY, palette.cloud);
    drawVolcano(ctx, width, baseY, peak, palette);
    drawRidge(ctx, width, groundY, baseY, peak, palette.ridge);
    drawTeaHills(ctx, width, groundY, baseY, peak, palette.hills);
    drawGround(ctx, width, height, groundY, palette.ground);
  }

  const SHIRT_COLORS = [
    "#e3263a",
    "#1b62c4",
    "#ffcf1f",
    "#1f9e55",
    "#ff7aa8",
    "#ffffff",
    "#7a3fb0",
    "#ff8a2b",
  ];
  const SKIN_COLORS = ["#c98a5a", "#a86a40", "#dca273", "#8d5735"];
  const CHEER_THRESHOLD = 0.35;

  /* The index picks clothes, skin and headwear, so each spectator looks the same every frame. */
  function drawSpectator(ctx, index, x, restY, unit, time, excitement, row) {
    const bounce = Math.abs(Math.sin(time * (5 + (index % 3)) + index * 1.7));
    const y = restY - bounce * excitement * 0.2 * unit;
    const size = unit * (row ? 0.95 : 0.84);
    const skinColor = SKIN_COLORS[(index * 7) % 4];
    const shirtColor = SHIRT_COLORS[(index * 5 + row * 3) % 8];
    const isCheering = excitement > CHEER_THRESHOLD;

    ctx.lineCap = "round";
    if (isCheering && index % 2) {
      // Raised arms
      ctx.lineWidth = size * 0.13;
      ctx.strokeStyle = skinColor;
      ctx.beginPath();
      ctx.moveTo(x - size * 0.26, y - size * 0.1);
      ctx.lineTo(x - size * 0.42, y - size * 0.75);
      ctx.moveTo(x + size * 0.26, y - size * 0.1);
      ctx.lineTo(x + size * 0.42, y - size * 0.75);
      ctx.stroke();
    }

    ctx.fillStyle = shirtColor;
    traceEllipse(ctx, x, y + size * 0.42, size * 0.36, size * 0.62);
    ctx.fill();

    const headY = y - size * 0.36;
    const headwear = index % 5;
    if (headwear === 1) {
      // Headscarf, behind the face
      ctx.fillStyle = SHIRT_COLORS[(index * 3 + 2) % 8];
      traceEllipse(ctx, x, headY + size * 0.06, size * 0.31, size * 0.38);
      ctx.fill();
    }
    ctx.fillStyle = skinColor;
    traceCircle(ctx, x, headY, size * 0.225);
    ctx.fill();
    if (headwear !== 1) drawSpectatorHeadwear(ctx, headwear, x, headY, size);

    ctx.fillStyle = INK;
    ctx.fillRect(x - size * 0.1, headY, size * 0.045, size * 0.06);
    ctx.fillRect(x + size * 0.06, headY, size * 0.045, size * 0.06);
    if (isCheering) {
      // Open mouth
      traceCircle(ctx, x, headY + size * 0.11, size * 0.06);
      ctx.fill();
    }
  }

  function drawSpectatorHeadwear(ctx, headwear, x, headY, size) {
    if (headwear === 0) {
      // Peci cap
      ctx.fillStyle = "#1d1822";
      ctx.fillRect(x - size * 0.22, headY - size * 0.3, size * 0.44, size * 0.2);
    } else if (headwear === 3) {
      // Conical hat
      ctx.fillStyle = "#efd08a";
      tracePolygon(ctx, [
        [x - size * 0.42, headY - size * 0.08],
        [x, headY - size * 0.44],
        [x + size * 0.42, headY - size * 0.08],
      ]);
      ctx.fill();
    } else {
      // Bare hair
      ctx.fillStyle = "#2a1c1c";
      ctx.beginPath();
      ctx.arc(x, headY - size * 0.03, size * 0.235, Math.PI * 1.02, Math.PI * 1.98);
      ctx.fill();
    }
  }

  const RED = "#e3263a";
  const BAMBOO = "#e2be55";
  const BAMBOO_DARK = "#a9822c";
  const BAMBOO_LIGHT = "#f7e09a";
  const BUNTING_X = 6.2;
  const SPECTATOR_SPACING = 0.75;

  /* Strokes one line after setting the style; the line cap is left to the caller. */
  function drawLine(ctx, width, color, fromX, fromY, toX, toY) {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX, toY);
    ctx.stroke();
  }

  function drawBunting(ctx, toCrowdX, groundY, unit, time, isNight) {
    const topY = groundY - 4.15 * unit;
    ctx.lineCap = "round";
    [-BUNTING_X, BUNTING_X].forEach((poleX) => {
      const x = toCrowdX(poleX);
      drawLine(ctx, unit * 0.13, "#8a6a2c", x, groundY - unit, x, topY - unit * 0.2);
    });

    const flagCount = 21;
    for (let row = 0; row < 2; row++) {
      const ropeY = topY + row * unit * 0.62;
      const sag = unit * (0.75 + row * 0.2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.beginPath();
      ctx.moveTo(toCrowdX(-BUNTING_X), ropeY);
      ctx.quadraticCurveTo(toCrowdX(0), ropeY + sag * 2, toCrowdX(BUNTING_X), ropeY);
      ctx.stroke();

      for (let i = 0; i < flagCount; i++) {
        const t = (i + 0.5) / flagCount;
        const x = lerp(-BUNTING_X, BUNTING_X, t);
        const y = ropeY + sag * 4 * t * (1 - t);
        const sway = Math.sin(time * 2.4 + i) * unit * 0.05;
        tracePolygon(ctx, [
          [toCrowdX(x - 0.24), y],
          [toCrowdX(x + 0.24), y],
          [toCrowdX(x) + sway, y + unit * 0.46],
        ]);
        fillPath(ctx, (i + row) % 2 ? "#ffffff" : RED);

        const hasLamp = isNight && row === 1 && i % 2 === 1;
        if (hasLamp) {
          traceCircle(ctx, toCrowdX(x), y + unit * 0.02, unit * 0.36);
          fillPath(ctx, "rgba(255,224,130,.22)");
          traceCircle(ctx, toCrowdX(x), y, unit * 0.1);
          fillPath(ctx, "#fff2b8");
        }
      }
    }
  }

  /* Spectators and the bamboo fence in front of them, across the whole visible width. */
  function drawCrowd(ctx, width, toCrowdX, camera, time, excitement) {
    const { scale: unit, centerX, groundY } = camera;
    const toSeat = (screenDistance) =>
      (screenDistance / unit / 0.9 + camera.x * 0.8) / SPECTATOR_SPACING;
    const firstSeat = Math.floor(toSeat(-centerX)) - 1;
    const lastSeat = Math.ceil(toSeat(width - centerX)) + 1;

    for (let row = 0; row < 2; row++) {
      const rowY = groundY - (row ? 1.32 : 1.75) * unit;
      const rowUnit = unit * (row ? 0.98 : 0.95);
      for (let seat = firstSeat; seat <= lastSeat; seat++) {
        const x = toCrowdX(seat * SPECTATOR_SPACING + row * 0.38);
        // The offset keeps the index positive for seats left of the centre.
        const index = seat + 120 + row * 3;
        drawSpectator(ctx, index, x, rowY, rowUnit, time, excitement, row);
      }
    }

    for (let i = Math.floor(firstSeat / 1.87); i <= lastSeat / 1.87 + 1; i++) {
      const x = toCrowdX(i * 1.4);
      const topY = groundY - 1.28 * unit;
      drawLine(ctx, unit * 0.15, BAMBOO_DARK, x, topY, x, groundY - 0.36 * unit);
    }
    [1.06, 0.68].forEach((railHeight) => {
      const y = groundY - railHeight * unit;
      const highlightY = groundY - (railHeight + 0.04) * unit;
      drawLine(ctx, unit * 0.17, BAMBOO, -9, y, width + 9, y);
      drawLine(ctx, unit * 0.05, BAMBOO_LIGHT, -9, highlightY, width + 9, highlightY);
    });
  }

  function drawRing(ctx, width, toScreenX, groundY, unit, wallX, palette) {
    const centerX = toScreenX(0);
    const soil = palette.ground[0];
    ctx.fillStyle = soil;
    ctx.fillRect(0, groundY - 0.42 * unit, width, unit * 0.6);
    traceEllipse(ctx, centerX, groundY + 0.18 * unit, (wallX + 1.3) * unit, 0.62 * unit);
    fillPath(ctx, palette.ringEdge);
    traceEllipse(ctx, centerX, groundY + 0.2 * unit, (wallX + 1.12) * unit, 0.5 * unit);
    fillPath(ctx, mixColors(soil, palette.ringEdge, 0.35));
  }

  function drawSideWalls(ctx, toScreenX, groundY, unit, wallX) {
    [-1, 1].forEach((side) => {
      const x = toScreenX(side * (wallX + 1.42));
      [0, 1].forEach((post) => {
        const postX = x + side * post * unit * 0.22;
        const bottomY = groundY + 0.42 * unit * (post ? 1 : 0.2);
        const color = post ? BAMBOO : BAMBOO_DARK;
        drawLine(ctx, unit * 0.24, color, postX, bottomY, postX, groundY - 1.5 * unit);
      });
      [0.4, 0.95].forEach((ropeHeight) => {
        const innerX = x - side * unit * 0.1;
        const outerX = x + side * unit * 0.34;
        const innerY = groundY - ropeHeight * unit;
        const outerY = groundY - (ropeHeight - 0.1) * unit;
        drawLine(ctx, unit * 0.13, RED, innerX, innerY, outerX, outerY);
      });
    });
  }

  /* camera: { x, scale (px per arena unit), centerX (screen centre), groundY }
     excitement: 0..1, how lively the crowd is. */
  function drawArena(ctx, width, height, paletteIndex, camera, time, excitement, dpr, wallX) {
    const { scale: unit, centerX, groundY } = camera;
    const palette = PALETTES[paletteIndex];
    const toScreenX = (x) => centerX + (x - camera.x) * unit;
    // The crowd is further away, so it scrolls slower and looks smaller.
    const toCrowdX = (x) => centerX + (x - camera.x * 0.8) * unit * 0.9;

    updateBackdrop(width, height, groundY, paletteIndex, dpr);
    ctx.drawImage(backdrop, 0, 0, width, height);
    drawBunting(ctx, toCrowdX, groundY, unit, time, palette.isNight);
    drawCrowd(ctx, width, toCrowdX, camera, time, excitement);
    drawRing(ctx, width, toScreenX, groundY, unit, wallX, palette);
    drawSideWalls(ctx, toScreenX, groundY, unit, wallX);
  }

  const api = {
    drawRam,
    drawArena,
    WOOLS,
    ACCESSORIES,
    BODIES,
    PALETTES,
    INK,
    mixColors,
    lerp,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.Renderer = api;
})(typeof self !== "undefined" ? self : this);
