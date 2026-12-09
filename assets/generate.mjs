/**
 * DRIFT asset generator — builds 10 SVGs and rasterizes them to PNG.
 * Run: node generate.mjs   (deps: @resvg/resvg-js)
 * Edit designs here, re-run to regenerate everything.
 */
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const DIR = dirname(fileURLToPath(import.meta.url));

// ── palette (mirrors src/client/index.css tokens) ──────────────────
const P = {
  BG: '#0D0D0F', PLATE: '#121214', CARD: '#1A1A1B', BORDER: '#343536',
  TEXT: '#D7DADC', MUTED: '#818384', ACCENT: '#FF4500',
  RED: '#E74C3C', BLUE: '#3498DB', GREEN: '#2ECC71',
  YELLOW: '#F1C40F', PURPLE: '#9B59B6', FOG: '#7F8C8D',
};
const TILE = [P.RED, P.BLUE, P.GREEN, P.YELLOW, P.PURPLE];
const F = 'DejaVu Sans, sans-serif';
const FM = 'DejaVu Sans Mono, monospace';

// ── primitives ─────────────────────────────────────────────────────
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const text = (x, y, s, o = {}) =>
  `<text x="${x}" y="${y}" font-family="${o.mono ? FM : o.family || F}" font-size="${o.size || 24}" ` +
  `font-weight="${o.weight || 'normal'}" fill="${o.fill || P.TEXT}" text-anchor="${o.anchor || 'start'}"` +
  `${o.ls ? ` letter-spacing="${o.ls}"` : ''}>${esc(s)}</text>`;
const rect = (x, y, w, h, o = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx || 0}" fill="${o.fill || 'none'}"` +
  `${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 2}"` : ''}${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}/>`;
const circ = (cx, cy, r, o = {}) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${o.fill || 'none'}"` +
  `${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 2}"` : ''}/>`;
const line = (x1, y1, x2, y2, o = {}) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${o.stroke || P.MUTED}" stroke-width="${o.sw || 3}"` +
  `${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}${o.cap ? ` stroke-linecap="${o.cap}"` : ''}/>`;

function arrow(x1, y1, x2, y2, o = {}) {
  const c = o.color || P.MUTED, sw = o.sw || 4, head = o.head || 14;
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const bx = x2 - head * Math.cos(ang), by = y2 - head * Math.sin(ang);
  const px = -Math.sin(ang) * head * 0.55, py = Math.cos(ang) * head * 0.55;
  return line(x1, y1, bx, by, { stroke: c, sw, cap: 'round' }) +
    `<polygon points="${x2},${y2} ${bx + px},${by + py} ${bx - px},${by - py}" fill="${c}"/>`;
}
function qarrow(x1, y1, cx, cy, x2, y2, o = {}) {
  const c = o.color || P.MUTED, sw = o.sw || 4, head = o.head || 14;
  const ang = Math.atan2(y2 - cy, x2 - cx);
  const bx = x2 - head * Math.cos(ang), by = y2 - head * Math.sin(ang);
  const px = -Math.sin(ang) * head * 0.55, py = Math.cos(ang) * head * 0.55;
  return `<path d="M${x1},${y1} Q${cx},${cy} ${bx},${by}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round"/>` +
    `<polygon points="${x2},${y2} ${bx + px},${by + py} ${bx - px},${by - py}" fill="${c}"/>`;
}

// vertical double helix: strands cross at zero, max separation at extremes
function helixV(cx, y0, len, amp, cycles) {
  const steps = 240, a = [], b = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, y = y0 + len * t, s = Math.sin(2 * Math.PI * cycles * t);
    a.push([cx + amp * s, y]); b.push([cx - amp * s, y]);
  }
  const d = (pts) => 'M' + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L');
  const ext = []; // extreme-separation points (rungs + node anchors)
  for (let k = 0; (0.25 + 0.5 * k) / cycles <= 1; k++) {
    const t = (0.25 + 0.5 * k) / cycles, y = y0 + len * t, s = Math.sin(2 * Math.PI * cycles * t);
    ext.push([cx + amp * s, y, cx - amp * s, y]);
  }
  return { dA: d(a), dB: d(b), ext };
}
// horizontal variant (for the DNA diagram)
function helixH(x0, cy, len, amp, cycles) {
  const steps = 300, a = [], b = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, x = x0 + len * t, s = Math.sin(2 * Math.PI * cycles * t);
    a.push([x, cy + amp * s]); b.push([x, cy - amp * s]);
  }
  const d = (pts) => 'M' + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L');
  const ext = [];
  for (let k = 0; (0.25 + 0.5 * k) / cycles <= 1; k++) {
    const t = (0.25 + 0.5 * k) / cycles, x = x0 + len * t, s = Math.sin(2 * Math.PI * cycles * t);
    ext.push([x, cy + amp * s, x, cy - amp * s]);
  }
  return { dA: d(a), dB: d(b), ext };
}

const svgDoc = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

const GRID = [
  [0, 1, 2, 3, 4],
  [2, 3, 4, 0, 1],
  [4, 0, 1, 2, 3],
  [1, 2, 3, 4, 0],
  [3, 4, 0, 1, 2],
];
function miniGrid(x0, y0, cell, gap, fogAt, selAt) {
  let s = '';
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
    const x = x0 + c * (cell + gap), y = y0 + r * (cell + gap);
    const isFog = fogAt && fogAt[0] === r && fogAt[1] === c;
    const isSel = selAt && selAt[0] === r && selAt[1] === c;
    s += rect(x, y, cell, cell, { rx: cell * 0.22, fill: isFog ? P.CARD : TILE[GRID[r][c]], stroke: isSel ? P.TEXT : isFog ? P.BORDER : 'none', sw: isSel ? 4 : 2 });
    if (isFog) s += text(x + cell / 2, y + cell / 2 + cell * 0.22, '?', { size: cell * 0.55, weight: 'bold', fill: P.MUTED, anchor: 'middle' });
  }
  return s;
}
function pill(x, y, color, label) {
  const h = 64, w = 88 + label.length * 17;
  return rect(x, y, w, h, { rx: h / 2, fill: P.CARD, stroke: P.BORDER, sw: 2 }) +
    circ(x + 32, y + h / 2, 11, { fill: color }) +
    text(x + 56, y + h / 2 + 11, label, { size: 30 });
}

const assets = {};

// ── 1. logo-wordmark 1200×400 ──────────────────────────────────────
{
  const hx = helixV(175, 70, 260, 55, 2.5);
  let body = rect(0, 0, 1200, 400, { rx: 36, fill: P.PLATE, stroke: P.BORDER, sw: 2 });
  body += `<path d="${hx.dA}" fill="none" stroke="${P.TEXT}" stroke-width="9" stroke-linecap="round"/>`;
  body += `<path d="${hx.dB}" fill="none" stroke="${P.MUTED}" stroke-width="6" stroke-linecap="round"/>`;
  hx.ext.forEach(([ax, ay, bx, by], i) => {
    body += line(ax, ay, bx, by, { stroke: P.BORDER, sw: 4, cap: 'round' });
    body += circ(ax, ay, 14, { fill: TILE[i % 5], stroke: P.PLATE, sw: 4 });
  });
  body += text(320, 235, 'DRIFT', { size: 148, weight: 'bold', fill: '#FFFFFF', ls: 12 });
  body += text(326, 310, 'THE GAME THAT EVOLVES', { size: 34, fill: P.MUTED, ls: 16 });
  assets['logo-wordmark'] = { w: 1200, svg: svgDoc(1200, 400, body) };
}

// ── 2. icon-square 512 ─────────────────────────────────────────────
{
  const hx = helixV(256, 115, 282, 86, 2.5);
  let body = rect(0, 0, 512, 512, { rx: 112, fill: P.CARD, stroke: P.BORDER, sw: 3 });
  body += `<path d="${hx.dA}" fill="none" stroke="${P.TEXT}" stroke-width="11" stroke-linecap="round"/>`;
  body += `<path d="${hx.dB}" fill="none" stroke="${P.MUTED}" stroke-width="7" stroke-linecap="round"/>`;
  hx.ext.forEach(([ax, ay, bx, by], i) => {
    body += line(ax, ay, bx, by, { stroke: '#576F76', sw: 5, cap: 'round' });
    body += circ(ax, ay, 17, { fill: TILE[i % 5], stroke: P.CARD, sw: 5 });
  });
  assets['icon-square'] = { w: 512, svg: svgDoc(512, 512, body) };
}

// ── 3. favicon 64 (rendered 256) ───────────────────────────────────
{
  const hx = helixV(32, 11, 42, 13, 2);
  let body = rect(0, 0, 64, 64, { rx: 15, fill: P.PLATE });
  body += `<path d="${hx.dA}" fill="none" stroke="${P.TEXT}" stroke-width="5" stroke-linecap="round"/>`;
  body += `<path d="${hx.dB}" fill="none" stroke="${P.MUTED}" stroke-width="3.5" stroke-linecap="round"/>`;
  hx.ext.forEach(([ax, ay, bx, by], i) => {
    body += line(ax, ay, bx, by, { stroke: '#576F76', sw: 2.5, cap: 'round' });
    body += circ(ax, ay, 4.5, { fill: TILE[i % 5], stroke: P.PLATE, sw: 2 });
  });
  assets['favicon'] = { w: 256, svg: svgDoc(64, 64, body) };
}

// ── 4. banner-splash 1600×640 ──────────────────────────────────────
{
  let body = rect(0, 0, 1600, 640, { fill: P.BG });
  body += text(90, 175, 'DRIFT', { size: 112, weight: 'bold', fill: '#FFFFFF', ls: 8 });
  body += text(94, 245, 'The game that evolves — every day.', { size: 40, fill: P.MUTED });
  body += pill(90, 300, P.FOG, 'Fog');
  body += pill(90 + 88 + 3 * 17 + 20, 300, P.PURPLE, 'Gravity');
  const w1 = 88 + 3 * 17, w2 = 88 + 7 * 17;
  body += pill(90 + w1 + 20 + w2 + 20, 300, P.RED, 'Time Bomb');
  body += text(90, 455, "Vote tomorrow's rules. Wake up to a new game.", { size: 36, fill: P.ACCENT, weight: 'bold' });
  body += text(90, 515, 'Same seed. Same board. One worldwide puzzle.', { size: 28, fill: P.MUTED });
  // right: today's grid + DNA strip
  body += miniGrid(1080, 100, 76, 10, [1, 3], [3, 2]);
  body += text(1290, 560, "TODAY'S BOARD", { size: 22, fill: P.MUTED, anchor: 'middle', ls: 4 });
  body += line(1085, 600, 1495, 600, { stroke: P.BORDER, sw: 3 });
  [[0, P.BLUE], [1, P.PURPLE], [2, P.GREEN], [3, P.RED], [4, P.YELLOW], [5, P.MUTED]].forEach(([i, c]) => {
    const x = 1105 + i * 76;
    body += circ(x, 600, 12, { fill: i === 5 ? P.BG : c, stroke: i === 5 ? P.RED : P.BG, sw: 4 });
  });
  assets['banner-splash'] = { w: 1600, svg: svgDoc(1600, 640, body) };
}

// ── 5. diagram-game-loop 1600×900 ──────────────────────────────────
{
  let body = rect(0, 0, 1600, 900, { fill: P.BG });
  body += text(800, 72, 'A DAY IN DRIFT', { size: 46, weight: 'bold', anchor: 'middle', ls: 6 });
  body += text(800, 118, 'Three phases. One heartbeat. The community writes the rules.', { size: 25, fill: P.MUTED, anchor: 'middle' });
  const cards = [
    { x: 70, n: 1, name: 'PLAY', lines: ['All day (24 hours)', 'Same seed = same board', '15 moves — score & rank', 'Mutations shape the grid'] },
    { x: 580, n: 2, name: 'VOTE', lines: ['After your game ends', '3 mutation candidates shown', 'One vote per player per day', 'Live percentages on each card'] },
    { x: 1090, n: 3, name: 'MUTATE', lines: ['Midnight UTC (cron job)', 'Winning mutation applied', 'New post auto-created', 'DNA strand grows +1 node'] },
  ];
  for (const c of cards) {
    body += rect(c.x, 170, 440, 340, { rx: 22, fill: P.CARD, stroke: P.BORDER, sw: 2 });
    body += circ(c.x + 55, 225, 27, { fill: P.ACCENT });
    body += text(c.x + 55, 236, String(c.n), { size: 32, weight: 'bold', fill: '#FFFFFF', anchor: 'middle' });
    body += text(c.x + 100, 237, c.name, { size: 38, weight: 'bold', ls: 3 });
    c.lines.forEach((l, i) => {
      body += circ(c.x + 44, 300 + i * 52, 5, { fill: P.ACCENT });
      body += text(c.x + 64, 309 + i * 52, l, { size: 24, fill: P.MUTED });
    });
  }
  body += arrow(515, 340, 572, 340, { color: P.ACCENT });
  body += arrow(1025, 340, 1082, 340, { color: P.ACCENT });
  body += qarrow(1310, 525, 800, 700, 290, 525, { color: P.MUTED, sw: 3 });
  body += text(800, 665, '…and the cycle repeats tomorrow', { size: 24, fill: P.MUTED, anchor: 'middle' });
  body += rect(70, 755, 1460, 100, { rx: 18, fill: '#1C0F0F', stroke: P.RED, sw: 2 });
  body += text(110, 816, 'EXTINCTION EVENT', { size: 32, weight: 'bold', fill: P.RED, ls: 2 });
  body += text(545, 816, 'Every 7th day: vote to REMOVE one mutation. Max ~7 active.', { size: 27, fill: P.TEXT });
  assets['diagram-game-loop'] = { w: 1600, svg: svgDoc(1600, 900, body) };
}

// ── 6. diagram-dna 1600×600 ────────────────────────────────────────
{
  let body = rect(0, 0, 1600, 600, { fill: P.BG });
  body += text(800, 70, 'DNA STRAND — HOW THE GAME EVOLVES', { size: 42, weight: 'bold', anchor: 'middle', ls: 4 });
  const hx = helixH(130, 300, 1340, 90, 3.5);
  body += `<path d="${hx.dA}" fill="none" stroke="${P.TEXT}" stroke-width="5" stroke-linecap="round"/>`;
  body += `<path d="${hx.dB}" fill="none" stroke="${P.MUTED}" stroke-width="4" stroke-linecap="round"/>`;
  for (let i = 0; i < hx.ext.length - 1; i++) {
    const [ax, ay, bx, by] = hx.ext[i];
    body += line(ax, ay, bx, by, { stroke: '#576F76', sw: 3, cap: 'round' });
  }
  const nodes = [
    { label: 'D1  +Fog', c: P.BLUE, up: true },
    { label: 'D2  +Gravity', c: P.PURPLE, up: false },
    { label: 'D3  +Contagion', c: P.GREEN, up: true },
    { label: 'D4  +Time Bomb', c: P.RED, up: false },
    { label: 'D5  +Mirror', c: P.BLUE, up: true },
    { label: 'D6  +Vortex', c: P.YELLOW, up: false },
    { label: 'D7  −Mirror', c: P.MUTED, up: true, removed: true },
  ];
  hx.ext.slice(0, 7).forEach(([ax, ay], i) => {
    const n = nodes[i];
    body += circ(ax, ay, 17, { fill: n.removed ? P.BG : n.c, stroke: n.removed ? P.RED : P.BG, sw: 5 });
    if (n.removed) body += line(ax - 8, ay - 8, ax + 8, ay + 8, { stroke: P.RED, sw: 4, cap: 'round' }) + line(ax - 8, ay + 8, ax + 8, ay - 8, { stroke: P.RED, sw: 4, cap: 'round' });
    // labels always OUTSIDE the helix envelope: below bottom nodes, above top nodes
    const ly = ay > 300 ? ay + 58 : ay - 40;
    body += text(ax, ly, n.label, { size: 27, weight: 'bold', fill: n.removed ? P.RED : P.TEXT, anchor: 'middle' });
  });
  body += circ(620, 555, 11, { fill: P.GREEN });
  body += text(644, 564, 'mutation added', { size: 23, fill: P.MUTED });
  body += circ(850, 555, 11, { fill: P.BG, stroke: P.RED, sw: 4 });
  body += text(874, 564, 'mutation removed (extinction)', { size: 23, fill: P.MUTED });
  assets['diagram-dna'] = { w: 1600, svg: svgDoc(1600, 600, body) };
}

// ── 7. diagram-architecture 1600×1000 ──────────────────────────────
{
  let body = rect(0, 0, 1600, 1000, { fill: P.BG });
  body += text(800, 64, 'DRIFT — SYSTEM ARCHITECTURE (DEVVIT WEB)', { size: 40, weight: 'bold', anchor: 'middle', ls: 3 });
  const colHead = (cx, s) => text(cx, 130, s, { size: 24, fill: P.MUTED, anchor: 'middle', ls: 5, weight: 'bold' });
  body += colHead(280, 'CLIENT — WEBVIEW') + colHead(780, 'SERVER — HONO') + colHead(1300, 'PLATFORM');
  const box = (x, y, w, h, title, lines) => {
    let s = rect(x, y, w, h, { rx: 16, fill: P.CARD, stroke: P.BORDER, sw: 2 });
    s += text(x + 26, y + 40, title, { size: 24, weight: 'bold', fill: '#FFFFFF' });
    lines.forEach((l, i) => { s += text(x + 26, y + 74 + i * 27, l, { size: 19, fill: P.MUTED, mono: i > 0 && l.includes(':') || l.startsWith('drift') }); });
    return s;
  };
  // client column
  body += rect(60, 160, 440, 700, { rx: 20, fill: 'none', stroke: P.BORDER, sw: 2, dash: '8 6' });
  body += box(90, 190, 380, 110, 'Splash (inline)', ['day · mutations · streak', 'Tap to Play → expanded mode']);
  body += box(90, 330, 380, 110, 'Game view', ['Grid · Results · Vote UI', 'DNA strand · leaderboard']);
  body += box(90, 470, 380, 110, 'GameEngine (pure TS)', ['swap → match → cascade → score', 'deterministic seed (Mulberry32)']);
  body += box(90, 610, 380, 110, 'MutationRunner', ['hooks called in order', '8 MVP mutations']);
  body += box(90, 750, 380, 90, 'useDevvit / api.ts', ['fetch /api/* · error states']);
  // server column
  body += rect(560, 160, 440, 700, { rx: 20, fill: 'none', stroke: P.BORDER, sw: 2, dash: '8 6' });
  body += box(590, 190, 380, 110, 'Hono routes', ['init · submit-score · vote', 'leaderboard · dna']);
  body += box(590, 330, 380, 110, 'Services', ['game · vote · score', 'streak · day config']);
  body += box(590, 470, 380, 110, 'Triggers + Mod Menu', ['onAppInstall → Day 1', 'menu: Post today’s DRIFT']);
  body += box(590, 610, 380, 110, 'Scheduler', ['daily-advance cron', '0 0 * * * → new day + post']);
  body += box(590, 750, 380, 90, 'Reddit API', ['submitCustomPost · submitComment']);
  // platform column
  body += box(1060, 190, 480, 210, 'REDIS — persistent state', ['drift:day · drift:day:{N}:config', 'scores (ZSET) · played · votes', 'player:{user} · dna · mutations']);
  body += box(1060, 440, 480, 190, 'REDDIT — daily post', ['auto post: “Day N + mutations”', 'evolution comment on Day N−1', 'the interactive post IS the game']);
  body += box(1060, 670, 480, 120, 'PERMISSIONS', ['reddit: posts, comments, user', 'redis: storage (declared)']);
  // arrows
  body += arrow(505, 250, 553, 250, { color: P.ACCENT, sw: 4 });
  body += text(529, 232, 'POST /api/*', { size: 17, fill: P.ACCENT, anchor: 'middle' });
  body += arrow(553, 550, 505, 550, { color: P.MUTED, sw: 3 });
  body += text(529, 532, 'JSON', { size: 17, fill: P.MUTED, anchor: 'middle' });
  body += arrow(1005, 300, 1053, 300, { color: P.ACCENT, sw: 4 });
  body += text(1029, 282, 'redis.*', { size: 17, fill: P.ACCENT, anchor: 'middle' });
  body += arrow(1005, 540, 1053, 540, { color: P.ACCENT, sw: 4 });
  body += text(1029, 522, 'submit', { size: 17, fill: P.ACCENT, anchor: 'middle' });
  // scheduler → redis (advance day) drawn INSIDE the platform column: dashed link from REDIS down to REDDIT box gap
  body += line(1300, 400, 1300, 440, { stroke: P.MUTED, sw: 3, dash: '7 5' });
  body += text(1316, 428, 'new day config', { size: 16, fill: P.MUTED });
  body += text(800, 930, 'Zero-mutation game runs identically — mutations are pure optional modifiers.', { size: 23, fill: P.MUTED, anchor: 'middle' });
  assets['diagram-architecture'] = { w: 1600, svg: svgDoc(1600, 1000, body) };
}

// ── 8. diagram-mutations 1600×900 ──────────────────────────────────
{
  let body = rect(0, 0, 1600, 900, { fill: P.BG });
  body += text(800, 64, 'MUTATION SYSTEM — ONE ENGINE, SWAPPABLE RULES', { size: 40, weight: 'bold', anchor: 'middle', ls: 3 });
  // left: runner panel
  body += rect(60, 130, 430, 700, { rx: 20, fill: P.CARD, stroke: P.ACCENT, sw: 2 });
  body += text(92, 180, 'MutationRunner', { size: 30, weight: 'bold', fill: P.ACCENT });
  body += text(92, 216, 'iterates active mutations, in order', { size: 20, fill: P.MUTED });
  const hooks = [
    'onBoardGenerated(board, seed)',
    'onBeforeSwap(board, a, b)',
    'onAfterSwap(board, a, b)',
    'onMatch(board, matches)',
    'onAfterMatch(board, matches)',
    'onMoveEnd(board, moveNo)',
    'onScoreCalculation(base, matches)',
    'renderOverlay()',
  ];
  hooks.forEach((h, i) => {
    body += text(92, 275 + i * 58, h, { size: 19, mono: true, fill: P.TEXT });
  });
  body += text(92, 770, 'works with 0 mutations —', { size: 19, fill: P.MUTED });
  body += text(92, 798, 'engine stays backward compatible', { size: 19, fill: P.MUTED });
  // right: 8 chips
  const chips = [
    ['Fog of War', P.FOG, 2, '3 tiles hidden. Tap to peek.'],
    ['Gravity', P.PURPLE, 2, 'Tiles fall after every match.'],
    ['Contagion', P.GREEN, 3, 'Adjacent tiles catch the color.'],
    ['Time Bomb', P.RED, 3, 'Detonates in 5 moves.'],
    ['Mirror', P.BLUE, 2, 'Flips left-right every 4 moves.'],
    ['Vortex', P.YELLOW, 3, 'Center pulls neighbors inward.'],
    ['Frozen', P.GREEN, 1, '2 tiles locked in place.'],
    ['Ghost Tile', P.PURPLE, 3, 'One tile lies about its color.'],
  ];
  chips.forEach(([name, color, diff, desc], i) => {
    const x = 540 + (i % 2) * 535, y = 130 + Math.floor(i / 2) * 185;
    body += rect(x, y, 505, 150, { rx: 18, fill: P.CARD, stroke: P.BORDER, sw: 2 });
    body += circ(x + 42, y + 48, 14, { fill: color });
    body += text(x + 70, y + 58, name, { size: 28, weight: 'bold' });
    for (let d = 0; d < 3; d++) {
      const dc = d < diff ? [P.GREEN, P.YELLOW, P.RED][diff - 1] : 'none';
      body += circ(x + 505 - 90 + d * 26, y + 48, 9, d < diff ? { fill: dc } : { fill: 'none', stroke: P.MUTED, sw: 2 });
    }
    body += text(x + 42, y + 105, desc, { size: 20, fill: P.MUTED });
  });
  body += text(800, 870, 'Ship MVP: 8 mutations · Full library: 15 (post-hackathon)', { size: 23, fill: P.MUTED, anchor: 'middle' });
  assets['diagram-mutations'] = { w: 1600, svg: svgDoc(1600, 900, body) };
}

// ── 9. share-card 1200×675 ─────────────────────────────────────────
{
  let body = rect(0, 0, 1200, 675, { fill: '#030303' });
  body += text(60, 95, 'DRIFT — DAY 7', { size: 46, weight: 'bold', ls: 3 });
  body += text(1140, 95, 'drift-v2', { size: 24, fill: P.MUTED, anchor: 'end' });
  body += line(60, 125, 1140, 125, { stroke: P.BORDER, sw: 2 });
  body += text(60, 305, '580', { size: 165, weight: 'bold', fill: '#FFFFFF' });
  body += text(66, 355, 'POINTS', { size: 28, fill: P.MUTED, ls: 8 });
  const stat = (y, k, v) => {
    let s = text(60, y, k, { size: 27, fill: P.MUTED, ls: 2 });
    s += text(260, y, v, { size: 27, weight: 'bold', fill: P.TEXT });
    return s;
  };
  body += stat(430, 'RANK', '#42 / 1,203');
  body += stat(480, 'PERCENTILE', 'Top 4%');
  body += stat(530, 'STREAK', '6 days');
  body += miniGrid(760, 170, 56, 8, [1, 3], [3, 2]);
  body += pill(60, 575, P.FOG, 'Fog');
  body += pill(60 + 88 + 3 * 17 + 20, 575, P.PURPLE, 'Gravity');
  body += pill(60 + 88 + 3 * 17 + 20 + 88 + 7 * 17 + 20, 575, P.RED, 'Time Bomb');
  body += text(1140, 615, 'The rules changed. Play tomorrow.', { size: 25, fill: P.ACCENT, anchor: 'end' });
  assets['share-card'] = { w: 1200, svg: svgDoc(1200, 675, body) };
}

// ── 10. brand-sheet 1600×1000 ──────────────────────────────────────
{
  let body = rect(0, 0, 1600, 1000, { fill: P.BG });
  body += text(60, 72, 'BRAND SHEET — DRIFT', { size: 42, weight: 'bold', ls: 4 });
  body += text(60, 138, 'PALETTE', { size: 26, weight: 'bold', fill: P.ACCENT, ls: 4 });
  const sw = [
    ['tile-red', P.RED], ['tile-blue', P.BLUE], ['tile-green', P.GREEN],
    ['tile-yellow', P.YELLOW], ['tile-purple', P.PURPLE], ['accent', P.ACCENT],
    ['text', P.TEXT], ['muted', P.MUTED], ['border', P.BORDER], ['bg', P.BG],
  ];
  sw.forEach(([name, hex], i) => {
    const x = 60 + i * 148;
    body += rect(x, 165, 130, 88, { rx: 12, fill: hex, stroke: P.BORDER, sw: hex === P.BG ? 2 : 0 });
    body += text(x + 65, 285, name, { size: 17, weight: 'bold', anchor: 'middle' });
    body += text(x + 65, 310, hex, { size: 16, fill: P.MUTED, anchor: 'middle' });
  });
  body += text(60, 385, 'TYPOGRAPHY', { size: 26, weight: 'bold', fill: P.ACCENT, ls: 4 });
  body += text(60, 475, 'DRIFT', { size: 76, weight: 'bold', ls: 4 });
  body += text(960, 475, 'display · 76 / bold', { size: 20, fill: P.MUTED });
  body += text(60, 545, 'The game that evolves', { size: 42, weight: 'bold' });
  body += text(960, 545, 'heading · 42 / bold', { size: 20, fill: P.MUTED });
  body += text(60, 605, 'Match 3+. Vote on tomorrow’s rules. Wake up to a new game.', { size: 26, fill: P.MUTED });
  body += text(960, 605, 'body · 26 / regular', { size: 20, fill: P.MUTED });
  body += text(60, 660, 'drift:day:{N}:config', { size: 24, mono: true });
  body += text(960, 660, 'mono · 24 (redis keys, code)', { size: 20, fill: P.MUTED });
  body += text(60, 735, 'LOGO LOCKUP', { size: 26, weight: 'bold', fill: P.ACCENT, ls: 4 });
  body += rect(60, 765, 520, 160, { rx: 20, fill: P.PLATE, stroke: P.BORDER, sw: 2 });
  const hx = helixV(135, 795, 100, 30, 2);
  body += `<path d="${hx.dA}" fill="none" stroke="${P.TEXT}" stroke-width="6" stroke-linecap="round"/>`;
  body += `<path d="${hx.dB}" fill="none" stroke="${P.MUTED}" stroke-width="4" stroke-linecap="round"/>`;
  hx.ext.forEach(([ax, ay, bx, by], i) => {
    body += line(ax, ay, bx, by, { stroke: '#576F76', sw: 3, cap: 'round' });
    body += circ(ax, ay, 8, { fill: TILE[i % 5], stroke: P.PLATE, sw: 3 });
  });
  body += text(215, 855, 'DRIFT', { size: 72, weight: 'bold', fill: '#FFFFFF', ls: 6 });
  body += text(220, 905, 'THE GAME THAT EVOLVES', { size: 20, fill: P.MUTED, ls: 10 });
  const rules = [
    '✓  Keep clear space = height of the D',
    '✓  Helix nodes use the 5 tile colors, in order',
    '✓  Dark plate behind the wordmark on light pages',
    '✗  Don’t recolor, stretch, or rotate the mark',
    '✗  Don’t place the wordmark on light bg without the plate',
  ];
  rules.forEach((r, i) => {
    body += text(640, 795 + i * 36, r, { size: 22, fill: r.startsWith('✓') ? P.TEXT : P.RED });
  });
  body += text(60, 975, 'Generated by assets/generate.mjs — edit there and re-run to regenerate all SVG + PNG outputs.', { size: 18, fill: P.MUTED });
  assets['brand-sheet'] = { w: 1600, svg: svgDoc(1600, 1000, body) };
}

// ── write SVGs + render PNGs ───────────────────────────────────────
for (const [name, { w, svg }] of Object.entries(assets)) {
  writeFileSync(join(DIR, `${name}.svg`), svg);
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: w },
    font: { loadSystemFonts: true, defaultFontFamily: 'DejaVu Sans' },
  });
  const png = resvg.render().asPng();
  writeFileSync(join(DIR, `${name}.png`), png);
  console.log(`✓ ${name}.svg → ${name}.png (${w}w, ${(png.length / 1024).toFixed(0)} KB)`);
}
console.log(`\nDone: ${Object.keys(assets).length} assets (SVG + PNG each).`);
