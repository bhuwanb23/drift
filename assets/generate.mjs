/**
 * DRIFT asset generator — builds 10 SVGs and rasterizes them to PNG at 2x.
 * Run: node generate.mjs   (deps: @resvg/resvg-js)
 * Edit designs here, re-run to regenerate everything.
 *
 * The same 10 asset names are kept stable on purpose: anything that
 * references banner-splash.png, logo-wordmark.png, … keeps working.
 */
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const DIR = dirname(fileURLToPath(import.meta.url));

// ── palette (mirrors src/client/index.css tokens) ──────────────────
const C = {
  bg: '#08080A',
  text: '#F5F5F7',
  dim: '#A0A0AC',
  faint: '#66666F',
  accent: '#FF4500',
};
const TILE = ['#FF5D5D', '#58A6FF', '#3FDE8C', '#FFCE54', '#B67CFF'];
const F = {
  d: 'Bahnschrift, Segoe UI, sans-serif', // display
  b: 'Segoe UI, Arial, sans-serif', // body
  m: 'Cascadia Mono, Consolas, monospace', // mono
};

// ── color utils ────────────────────────────────────────────────────
const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

// ── primitives ─────────────────────────────────────────────────────
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const text = (x, y, s, o = {}) =>
  `<text x="${x}" y="${y}" font-family="${o.family || F.b}" font-size="${o.size || 24}" ` +
  `font-weight="${o.weight || 'normal'}" fill="${o.fill || C.text}" text-anchor="${o.anchor || 'start'}"` +
  `${o.ls ? ` letter-spacing="${o.ls}"` : ''}${o.opacity != null ? ` opacity="${o.opacity}"` : ''}>${esc(s)}</text>`;
const rect = (x, y, w, h, o = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx || 0}" fill="${o.fill || 'none'}"` +
  `${o.opacity != null ? ` opacity="${o.opacity}"` : ''}` +
  `${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 1}"` : ''}` +
  `${o.strokeOpacity != null ? ` stroke-opacity="${o.strokeOpacity}"` : ''}` +
  `${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}/>`;
const circ = (cx, cy, r, o = {}) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${o.fill || 'none'}"` +
  `${o.opacity != null ? ` opacity="${o.opacity}"` : ''}` +
  `${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 2}"` : ''}/>`;
const line = (x1, y1, x2, y2, o = {}) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${o.stroke || '#66666F'}" stroke-width="${o.sw || 3}"` +
  `${o.opacity != null ? ` opacity="${o.opacity}"` : ''}` +
  `${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}${o.cap ? ` stroke-linecap="${o.cap}"` : ''}/>`;

function arrow(x1, y1, x2, y2, o = {}) {
  const c = o.color || '#66666F', sw = o.sw || 4, head = o.head || 14;
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const bx = x2 - head * Math.cos(ang), by = y2 - head * Math.sin(ang);
  const px = -Math.sin(ang) * head * 0.55, py = Math.cos(ang) * head * 0.55;
  return line(x1, y1, bx, by, { stroke: c, sw, cap: 'round' }) +
    `<polygon points="${x2},${y2} ${bx + px},${by + py} ${bx - px},${by - py}" fill="${c}"/>`;
}
function qarrow(x1, y1, cx, cy, x2, y2, o = {}) {
  const c = o.color || '#66666F', sw = o.sw || 4, head = o.head || 14;
  const ang = Math.atan2(y2 - cy, x2 - cx);
  const bx = x2 - head * Math.cos(ang), by = y2 - head * Math.sin(ang);
  const px = -Math.sin(ang) * head * 0.55, py = Math.cos(ang) * head * 0.55;
  return `<path d="M${x1},${y1} Q${cx},${cy} ${bx},${by}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round"/>` +
    `<polygon points="${x2},${y2} ${bx + px},${by + py} ${bx - px},${by - py}" fill="${c}"/>`;
}

// ── helix generators ──────────────────────────────────────────────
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

// glossy bead: layered soft glow + solid core + specular highlight
function bead(cx, cy, r, color, o = {}) {
  return circ(cx, cy, r * 2.4, { fill: color, opacity: 0.08 }) +
    circ(cx, cy, r * 1.55, { fill: color, opacity: 0.14 }) +
    circ(cx, cy, r, { fill: color, stroke: o.stroke || '#0B0B0E', sw: o.strokeW ?? Math.max(2, r * 0.22) }) +
    circ(cx - r * 0.3, cy - r * 0.32, r * 0.32, { fill: '#FFFFFF', opacity: 0.5 });
}

function helixMark(cx, y0, len, amp, cycles, o = {}) {
  const hx = helixV(cx, y0, len, amp, cycles);
  const sw = o.sw || 7, r = o.beadR || 11;
  let s = `<path d="${hx.dA}" fill="none" stroke="${o.strandA || '#EDEDF2'}" stroke-opacity="0.95" stroke-width="${sw}" stroke-linecap="round"/>`;
  s += `<path d="${hx.dB}" fill="none" stroke="${o.strandB || '#7A7A86'}" stroke-opacity="0.8" stroke-width="${sw * 0.68}" stroke-linecap="round"/>`;
  hx.ext.forEach(([ax, ay, bx, by], i) => {
    s += line(ax, ay, bx, by, { stroke: '#FFFFFF', opacity: 0.16, sw: Math.max(2, sw * 0.5), cap: 'round' });
    s += bead(ax, ay, r, TILE[i % 5]);
  });
  return s;
}

// ── document scaffolding ─────────────────────────────────────────
function baseDefs(w, h) {
  return `
  <pattern id="grid" width="56" height="56" patternUnits="userSpaceOnUse">
    <path d="M56 0H0v56" fill="none" stroke="#FFFFFF" stroke-opacity="0.028"/>
  </pattern>
  <radialGradient id="gA" gradientUnits="userSpaceOnUse" cx="${w * 0.1}" cy="${-h * 0.15}" r="${w * 0.62}">
    <stop offset="0" stop-color="#FF4500" stop-opacity="0.12"/>
    <stop offset="1" stop-color="#FF4500" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="gB" gradientUnits="userSpaceOnUse" cx="${w}" cy="${h}" r="${w * 0.66}">
    <stop offset="0" stop-color="#2ED3B7" stop-opacity="0.06"/>
    <stop offset="1" stop-color="#2ED3B7" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="panelGrad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#18181D"/>
    <stop offset="1" stop-color="#0E0E11"/>
  </linearGradient>
  <linearGradient id="titleGrad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFFFFF"/>
    <stop offset="1" stop-color="#A9A9B6"/>
  </linearGradient>
  <linearGradient id="accentGrad" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#FF4500"/>
    <stop offset="1" stop-color="#FF8A3D"/>
  </linearGradient>
  ${TILE.map((c, i) => `<linearGradient id="t${i}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${mix(c, '#FFFFFF', 0.28)}"/>
    <stop offset="1" stop-color="${mix(c, '#000000', 0.14)}"/>
  </linearGradient>`).join('\n  ')}`;
}

const svgDoc = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${baseDefs(w, h)}</defs>${body}</svg>`;

function frame(w, h) {
  return rect(0, 0, w, h, { fill: C.bg }) +
    rect(0, 0, w, h, { fill: 'url(#grid)' }) +
    rect(0, 0, w, h, { fill: 'url(#gA)' }) +
    rect(0, 0, w, h, { fill: 'url(#gB)' });
}

function panel(x, y, w, h, o = {}) {
  return rect(x, y, w, h, {
    rx: o.rx ?? 20,
    fill: o.fill || 'url(#panelGrad)',
    stroke: o.stroke || '#FFFFFF',
    strokeOpacity: o.strokeOpacity ?? 0.07,
    sw: o.sw ?? 1,
    dash: o.dash,
  });
}

function kicker(x, y, s, o = {}) {
  return text(x, y, s.toUpperCase(), {
    family: F.m, size: o.size || 19, fill: o.fill || C.accent,
    ls: o.ls ?? 6, weight: 'bold', anchor: o.anchor,
  });
}

function title(x, y, s, o = {}) {
  return text(x, y, s, {
    family: F.d, size: o.size || 44, weight: 'bold',
    fill: o.fill || 'url(#titleGrad)', ls: o.ls ?? 1, anchor: o.anchor,
  });
}

// ── tiles & boards ────────────────────────────────────────────────
function tile(x, y, s, idx, o = {}) {
  const r = s * 0.22;
  let out = `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${r}" fill="url(#t${idx % 5})"/>`;
  out += `<rect x="${x + 0.5}" y="${y + 0.5}" width="${s - 1}" height="${s - 1}" rx="${r}" fill="none" stroke="#FFFFFF" stroke-opacity="0.16"/>`;
  if (o.matched) {
    out += `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${r}" fill="#FFFFFF" opacity="0.22"/>`;
    out += `<rect x="${x - 3}" y="${y - 3}" width="${s + 6}" height="${s + 6}" rx="${r + 3}" fill="none" stroke="#FFFFFF" stroke-width="3"/>`;
  }
  if (o.sel) {
    out += `<rect x="${x - 3}" y="${y - 3}" width="${s + 6}" height="${s + 6}" rx="${r + 3}" fill="none" stroke="${C.text}" stroke-width="3"/>`;
  }
  if (o.fog) {
    out = `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${r}" fill="#1A1A20"/>`;
    out += `<rect x="${x + 0.5}" y="${y + 0.5}" width="${s - 1}" height="${s - 1}" rx="${r}" fill="none" stroke="#FFFFFF" stroke-opacity="0.12"/>`;
    out += text(x + s / 2, y + s / 2 + s * 0.17, '?', { size: s * 0.46, weight: 'bold', fill: '#7A7A86', anchor: 'middle', family: F.d });
  }
  return out;
}

const BOARD = [
  [0, 1, 2, 3, 4],
  [2, 3, 4, 0, 1],
  [4, 0, 1, 2, 3],
  [1, 2, 3, 4, 0],
  [3, 4, 0, 1, 2],
];

function boardCard(x, y, cell, gap, o = {}) {
  const size = 5 * cell + 4 * gap;
  const pad = o.pad ?? 20;
  let s = panel(x - pad, y - pad, size + pad * 2, size + pad * 2, { rx: 26 });
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
    const px = x + c * (cell + gap), py = y + r * (cell + gap);
    const isFog = o.fog && o.fog[0] === r && o.fog[1] === c;
    const isSel = o.sel && o.sel[0] === r && o.sel[1] === c;
    const isMatch = o.match && o.match.some(([mr, mc]) => mr === r && mc === c);
    s += tile(px, py, cell, BOARD[r][c], { fog: isFog, sel: isSel, matched: isMatch });
  }
  return s;
}

function pill(x, y, color, label, o = {}) {
  const size = o.size || 21, h = o.h || 54;
  const w = Math.round(64 + label.length * size * 0.56);
  let s = rect(x, y, w, h, { rx: h / 2, fill: '#FFFFFF', opacity: 0.04 });
  s += rect(x, y, w, h, { rx: h / 2, stroke: '#FFFFFF', strokeOpacity: 0.1 });
  s += circ(x + 28, y + h / 2, 8, { fill: color });
  s += circ(x + 28, y + h / 2, 16, { fill: color, opacity: 0.14 });
  s += text(x + 46, y + h / 2 + size * 0.36, label, { size, fill: C.text });
  return { svg: s, w };
}

// ── assets ────────────────────────────────────────────────────────
const assets = {};

// ── 1. logo-wordmark 1200×400 ──────────────────────────���──────────
{
  let body = frame(1200, 400);
  body += rect(0.5, 0.5, 1199, 399, { rx: 36, stroke: '#FFFFFF', strokeOpacity: 0.08 });
  body += helixMark(170, 88, 224, 46, 2.5, { sw: 7, beadR: 11 });
  body += title(310, 238, 'DRIFT', { size: 136, ls: 10 });
  body += text(318, 300, 'THE GAME THAT EVOLVES', { size: 26, fill: C.dim, ls: 13 });
  body += text(320, 342, 'REDDIT · DEVVIT', { family: F.m, size: 17, fill: C.faint, ls: 8 });
  assets['logo-wordmark'] = { w: 1200, h: 400, body };
}

// ── 2. icon-square 512 ────────────────────────────────────────────
{
  let body = frame(512, 512);
  body += rect(0.5, 0.5, 511, 511, { rx: 108, stroke: '#FFFFFF', strokeOpacity: 0.08 });
  body += helixMark(256, 118, 276, 80, 2.5, { sw: 9, beadR: 15 });
  assets['icon-square'] = { w: 512, h: 512, body };
}

// ── 3. favicon 64 (rendered 256) ──────────────────────────────────
{
  let body = rect(0, 0, 64, 64, { rx: 14, fill: '#0E0E11' });
  body += rect(0.5, 0.5, 63, 63, { rx: 13.5, stroke: '#FFFFFF', strokeOpacity: 0.1 });
  body += helixMark(32, 12, 40, 12, 2, { sw: 4, beadR: 4 });
  assets['favicon'] = { w: 64, h: 64, render: 256, body };
}

// ── 4. banner-splash 1600×640 ─────────────────────────────────────
{
  let body = frame(1600, 640);
  // left: badge
  body += rect(96, 96, 432, 46, { rx: 23, fill: '#FFFFFF', opacity: 0.04 });
  body += rect(96, 96, 432, 46, { rx: 23, stroke: '#FFFFFF', strokeOpacity: 0.1 });
  body += circ(122, 119, 6, { fill: C.accent });
  body += circ(122, 119, 12, { fill: C.accent, opacity: 0.18 });
  body += text(142, 126, 'A DAILY GAME THAT EVOLVES', { family: F.m, size: 16, fill: C.dim, ls: 3.5 });
  // left: title + tagline
  body += title(92, 300, 'DRIFT', { size: 150, ls: 14 });
  body += text(98, 366, 'The daily game whose rules', { size: 36, fill: C.text });
  body += text(98, 412, 'the community rewrites.', { size: 36, fill: C.dim });
  // left: mutation chips
  const chips = [['Fog of War', TILE[0]], ['Gravity', TILE[4]], ['Time Bomb', TILE[2]]];
  let cx = 98;
  for (const [label, color] of chips) {
    const p = pill(cx, 462, color, label);
    body += p.svg; cx += p.w + 14;
  }
  // left: footer
  body += line(98, 556, 640, 556, { stroke: '#FFFFFF', opacity: 0.1, sw: 1 });
  body += text(98, 594, 'GRID 5x5 · MOVES 15 · NEW RULES AT MIDNIGHT UTC', { family: F.m, size: 17, fill: C.faint, ls: 2.5 });
  // right: board + DNA strip
  body += boardCard(1142, 104, 62, 9, { fog: [1, 3], sel: [3, 2], match: [[2, 0], [2, 1], [2, 2]] });
  body += text(1320, 516, "TODAY'S BOARD", { family: F.m, size: 16, fill: C.faint, anchor: 'middle', ls: 4 });
  body += line(1150, 548, 1480, 548, { stroke: '#FFFFFF', opacity: 0.12, sw: 1.5 });
  [[0, TILE[1]], [1, TILE[4]], [2, TILE[2]], [3, TILE[0]], [4, TILE[3]], [5, '#66666F']].forEach(([i, c]) => {
    const x = 1176 + i * 60;
    body += circ(x, 548, 10, { fill: i === 5 ? C.bg : c, stroke: i === 5 ? '#FF5D5D' : C.bg, sw: 4 });
  });
  body += text(1320, 592, 'DAY 7 DNA · 3 ACTIVE MUTATIONS', { family: F.m, size: 16, fill: C.faint, anchor: 'middle', ls: 2.5 });
  assets['banner-splash'] = { w: 1600, h: 640, body };
}

// ── 5. diagram-game-loop 1600×900 ─────────────────────────────────
{
  let body = frame(1600, 900);
  body += kicker(80, 86, 'The daily loop');
  body += title(80, 152, 'Three phases. One heartbeat.', { size: 52 });
  body += text(80, 200, 'Everyone plays the same board. The community writes tomorrow’s rules.', { size: 24, fill: C.dim });
  const cards = [
    { x: 70, n: '01', name: 'PLAY', color: TILE[1], lines: ['24 hours to submit', 'Same seed for everyone', '15 moves · score + rank', 'Active mutations shape the grid'] },
    { x: 580, n: '02', name: 'VOTE', color: C.accent, lines: ['After your game ends', '3 candidates, 1 vote', 'Percentages update live', 'Extinction days vote to remove'] },
    { x: 1090, n: '03', name: 'MUTATE', color: TILE[2], lines: ['Midnight UTC cron', 'Winner joins the active list', 'New post auto-created', 'DNA grows by one node'] },
  ];
  for (const c of cards) {
    body += panel(c.x, 250, 440, 360, { rx: 22 });
    body += rect(c.x, 250, 440, 4, { rx: 2, fill: c.color, opacity: 0.7 });
    body += text(c.x + 36, 320, c.n, { family: F.m, size: 22, fill: c.color, ls: 2, weight: 'bold' });
    body += text(c.x + 36, 380, c.name, { family: F.d, size: 44, weight: 'bold', ls: 3 });
    body += rect(c.x + 36, 402, 42, 3, { fill: c.color });
    c.lines.forEach((l, i) => {
      body += circ(c.x + 42, 452 + i * 40, 4, { fill: c.color });
      body += text(c.x + 58, 460 + i * 40, l, { size: 21, fill: C.dim });
    });
  }
  body += arrow(515, 430, 570, 430, { color: C.accent });
  body += arrow(1025, 430, 1080, 430, { color: C.accent });
  body += qarrow(1310, 640, 800, 730, 290, 640, { color: '#66666F', sw: 3 });
  body += text(800, 700, '…and the cycle repeats tomorrow', { size: 22, fill: C.faint, anchor: 'middle' });
  body += panel(70, 745, 1460, 105, { rx: 18, stroke: '#FF5D5D', strokeOpacity: 0.35 });
  body += rect(70, 745, 6, 105, { rx: 3, fill: '#FF5D5D', opacity: 0.8 });
  body += text(104, 790, 'EXTINCTION EVENT', { family: F.d, size: 28, weight: 'bold', fill: '#FF5D5D', ls: 2 });
  body += text(104, 824, 'Every 7th day the vote flips: remove one mutation instead of adding one.', { size: 21, fill: C.dim });
  body += text(1496, 800, 'CAP 7 ACTIVE', { family: F.m, size: 18, fill: C.faint, anchor: 'end', ls: 2 });
  assets['diagram-game-loop'] = { w: 1600, h: 900, body };
}

// ── 6. diagram-dna 1600×600 ───────────────────────────────────────
{
  let body = frame(1600, 600);
  body += kicker(80, 78, 'The genome of a game');
  body += title(80, 136, 'Every vote leaves a trace.', { size: 44 });
  const hx = helixH(140, 330, 1320, 84, 3.5);
  body += `<path d="${hx.dA}" fill="none" stroke="#EDEDF2" stroke-opacity="0.9" stroke-width="5" stroke-linecap="round"/>`;
  body += `<path d="${hx.dB}" fill="none" stroke="#7A7A86" stroke-opacity="0.75" stroke-width="3.5" stroke-linecap="round"/>`;
  for (let i = 0; i < hx.ext.length - 1; i++) {
    const [ax, ay, bx, by] = hx.ext[i];
    body += line(ax, ay, bx, by, { stroke: '#FFFFFF', opacity: 0.14, sw: 2.5, cap: 'round' });
  }
  const nodes = [
    { label: 'D1  +Fog', c: TILE[0] },
    { label: 'D2  +Gravity', c: TILE[4] },
    { label: 'D3  +Contagion', c: TILE[2] },
    { label: 'D4  +Time Bomb', c: TILE[0] },
    { label: 'D5  +Mirror', c: TILE[1] },
    { label: 'D6  +Vortex', c: TILE[3] },
    { label: 'D7  −Mirror', c: '#66666F', removed: true },
  ];
  hx.ext.slice(0, 7).forEach(([ax, ay], i) => {
    const n = nodes[i];
    body += bead(ax, ay, 15, n.c, { stroke: C.bg });
    if (n.removed) {
      body += circ(ax, ay, 15, { fill: C.bg, stroke: '#FF5D5D', sw: 4 });
      body += line(ax - 7, ay - 7, ax + 7, ay + 7, { stroke: '#FF5D5D', sw: 3.5, cap: 'round' });
      body += line(ax - 7, ay + 7, ax + 7, ay - 7, { stroke: '#FF5D5D', sw: 3.5, cap: 'round' });
    }
    const ly = ay > 330 ? ay + 56 : ay - 42;
    body += text(ax, ly, n.label, { size: 24, weight: 'bold', fill: n.removed ? '#FF5D5D' : C.text, anchor: 'middle' });
  });
  body += circ(560, 556, 10, { fill: TILE[2] });
  body += text(584, 564, 'mutation added', { size: 21, fill: C.dim });
  body += circ(790, 556, 10, { fill: C.bg, stroke: '#FF5D5D', sw: 4 });
  body += text(814, 564, 'mutation removed (extinction)', { size: 21, fill: C.dim });
  assets['diagram-dna'] = { w: 1600, h: 600, body };
}

// ── 7. diagram-architecture 1600×1000 ─────────────────────────────
{
  let body = frame(1600, 1000);
  body += kicker(80, 72, 'Under the hood');
  body += title(80, 134, 'One engine, three worlds.', { size: 44 });
  const colHead = (cx, s, color) =>
    text(cx, 208, s, { family: F.m, size: 19, fill: color, anchor: 'middle', ls: 4, weight: 'bold' });
  body += colHead(280, 'CLIENT · WEBVIEW', TILE[1]);
  body += colHead(780, 'SERVER · HONO', C.accent);
  body += colHead(1300, 'PLATFORM', TILE[2]);
  const group = (x, y, w, h) => rect(x, y, w, h, { rx: 20, stroke: '#FFFFFF', strokeOpacity: 0.08, sw: 1.5, dash: '8 6' });
  body += group(60, 236, 440, 664);
  body += group(560, 236, 440, 664);
  const box = (x, y, w, h, title, lines, color) => {
    let s = panel(x, y, w, h, { rx: 16 });
    s += circ(x + 30, y + 34, 5, { fill: color });
    s += text(x + 46, y + 41, title, { size: 23, weight: 'bold', fill: '#FFFFFF' });
    lines.forEach((l, i) => {
      s += text(x + 30, y + 78 + i * 28, l, { family: F.m, size: 17, fill: C.dim });
    });
    return s;
  };
  // client column
  body += box(90, 264, 380, 104, 'Splash (inline)', ['day · mutations · streak', 'tap to expand'], TILE[1]);
  body += box(90, 396, 380, 104, 'Game view', ['grid · results · vote', 'DNA · leaderboard'], TILE[1]);
  body += box(90, 528, 380, 104, 'GameEngine (pure TS)', ['deterministic seed', 'swap → match → score'], TILE[1]);
  body += box(90, 660, 380, 104, 'MutationRunner', ['8 hooks, fixed order', 'one module per rule'], TILE[1]);
  body += box(90, 792, 380, 80, 'useDevvit · api.ts', ['typed fetch · retries'], TILE[1]);
  // server column
  body += box(590, 264, 380, 104, 'Hono routes', ['init · submit-score · vote', 'leaderboard · dna'], C.accent);
  body += box(590, 396, 380, 104, 'Services', ['game · vote · score · streak', 'daily-advance'], C.accent);
  body += box(590, 528, 380, 104, 'Triggers + Mod menu', ['onAppInstall → Day 1', 'menu → today’s post'], C.accent);
  body += box(590, 660, 380, 104, 'Scheduler', ['daily-advance · 0 0 * * *', 'new day → new post'], C.accent);
  body += box(590, 792, 380, 80, 'Reddit API', ['posts · comments · user'], C.accent);
  // platform column
  body += box(1060, 264, 480, 190, 'REDIS — persistent state', ['drift:day · day:{N}:config', 'scores ZSET · played · votes', 'player:{user} · dna · active'], TILE[2]);
  body += box(1060, 486, 480, 170, 'REDDIT — daily post', ['auto post: “Day N + mutations”', 'evolution comment on Day N−1', 'the interactive post IS the game'], TILE[2]);
  body += box(1060, 688, 480, 120, 'PERMISSIONS', ['reddit: posts, comments, user', 'redis: key-value storage'], TILE[2]);
  // arrows
  body += arrow(505, 320, 553, 320, { color: C.accent, sw: 3.5 });
  body += text(529, 304, 'POST /api/*', { family: F.m, size: 14, fill: C.accent, anchor: 'middle' });
  body += arrow(553, 600, 505, 600, { color: '#66666F', sw: 3 });
  body += text(529, 586, 'JSON', { family: F.m, size: 14, fill: C.faint, anchor: 'middle' });
  body += arrow(1005, 330, 1053, 330, { color: C.accent, sw: 3.5 });
  body += text(1029, 314, 'redis.*', { family: F.m, size: 14, fill: C.accent, anchor: 'middle' });
  body += arrow(1005, 560, 1053, 560, { color: C.accent, sw: 3.5 });
  body += text(1029, 544, 'submit', { family: F.m, size: 14, fill: C.accent, anchor: 'middle' });
  body += line(1300, 468, 1300, 486, { stroke: '#66666F', sw: 2.5, dash: '6 5' });
  body += text(1316, 482, 'new day config', { family: F.m, size: 14, fill: C.faint });
  body += text(800, 948, 'Zero-mutation game runs identically — mutations are pure optional modifiers.', { size: 21, fill: C.faint, anchor: 'middle' });
  assets['diagram-architecture'] = { w: 1600, h: 1000, body };
}

// ── 8. diagram-mutations 1600×900 ─────────────────────────────────
{
  let body = frame(1600, 900);
  body += kicker(80, 72, 'The mutation system');
  body += title(80, 134, 'One engine. Swappable rules.', { size: 44 });
  // left: runner panel
  body += panel(60, 190, 430, 640, { rx: 20, stroke: C.accent, strokeOpacity: 0.4 });
  body += rect(60, 190, 430, 4, { rx: 2, fill: C.accent });
  body += text(92, 244, 'MutationRunner', { family: F.d, size: 30, weight: 'bold', fill: C.accent });
  body += text(92, 278, 'calls active mutations in order', { size: 19, fill: C.dim });
  const hooks = [
    'onBoardGenerated(board, seed)',
    'onBeforeSwap(board, a, b)',
    'onAfterSwap(board, a, b, move)',
    'onMatch(board, matches)',
    'onAfterMatch(board, matches, rng)',
    'onMoveEnd(board, moveNumber)',
    'onScoreCalculation(base, …)',
    'renderOverlay(board)',
  ];
  hooks.forEach((h, i) => {
    body += text(92, 330 + i * 52, h, { family: F.m, size: 18, fill: '#D7D7DE' });
  });
  body += line(92, 750, 458, 750, { stroke: '#FFFFFF', opacity: 0.1, sw: 1 });
  body += text(92, 786, 'Works with 0 mutations —', { size: 19, fill: C.faint });
  body += text(92, 812, 'the engine stays backward compatible.', { size: 19, fill: C.faint });
  // right: 8 mutation cards
  const chips = [
    ['Fog of War', '#8E9AA6', 2, '3 tiles hidden. Tap to peek.'],
    ['Gravity', TILE[4], 2, 'Tiles fall after every match.'],
    ['Contagion', TILE[2], 3, 'Neighbors catch the color.'],
    ['Time Bomb', TILE[0], 3, 'Detonates in 5 moves.'],
    ['Mirror', TILE[1], 2, 'Flips left-right every 4 moves.'],
    ['Vortex', TILE[3], 3, 'Center pulls neighbors inward.'],
    ['Frozen', TILE[2], 1, '2 tiles locked in place.'],
    ['Ghost Tile', TILE[4], 3, 'One tile lies about its color.'],
  ];
  chips.forEach(([name, color, diff, desc], i) => {
    const x = 540 + (i % 2) * 535, y = 190 + Math.floor(i / 2) * 155;
    body += panel(x, y, 505, 135, { rx: 18 });
    body += circ(x + 44, y + 44, 12, { fill: color });
    body += circ(x + 44, y + 44, 22, { fill: color, opacity: 0.12 });
    body += text(x + 72, y + 54, name, { family: F.d, size: 27, weight: 'bold' });
    for (let d = 0; d < 3; d++) {
      const dc = [TILE[2], TILE[3], TILE[0]][diff - 1];
      body += circ(x + 505 - 88 + d * 24, y + 44, 8, d < diff ? { fill: dc } : { fill: 'none', stroke: '#66666F', sw: 2 });
    }
    body += text(x + 44, y + 100, desc, { size: 20, fill: C.dim });
  });
  body += text(800, 866, 'Ship MVP: 8 mutations · Full library: 15 (post-hackathon)', { family: F.m, size: 18, fill: C.faint, anchor: 'middle', ls: 2 });
  assets['diagram-mutations'] = { w: 1600, h: 900, body };
}

// ── 9. share-card 1200×675 ────────────────────────────────────────
{
  let body = frame(1200, 675);
  body += text(60, 95, 'DRIFT — DAY 7', { family: F.d, size: 42, weight: 'bold', ls: 2 });
  body += text(1140, 95, 'drift-v2', { family: F.m, size: 20, fill: C.faint, anchor: 'end' });
  body += line(60, 125, 1140, 125, { stroke: '#FFFFFF', opacity: 0.1, sw: 1.5 });
  body += text(56, 305, '580', { family: F.d, size: 165, weight: 'bold', fill: '#FFFFFF' });
  body += text(66, 355, 'POINTS', { family: F.m, size: 22, fill: C.faint, ls: 8 });
  const stat = (y, k, v) => {
    let s = text(60, y, k, { family: F.m, size: 20, fill: C.faint, ls: 2 });
    s += text(280, y, v, { size: 24, weight: 'bold', fill: C.text });
    return s;
  };
  body += stat(430, 'RANK', '#42 / 1,203');
  body += stat(480, 'PERCENTILE', 'Top 4%');
  body += stat(530, 'STREAK', '6 days');
  body += boardCard(760, 190, 56, 8, { fog: [1, 3], sel: [3, 2] });
  const pills = [['Fog', '#8E9AA6'], ['Gravity', TILE[4]], ['Time Bomb', TILE[0]]];
  let px = 60;
  for (const [label, color] of pills) {
    const p = pill(px, 575, color, label, { size: 19, h: 48 });
    body += p.svg; px += p.w + 12;
  }
  body += text(1140, 612, 'The rules changed. Play tomorrow.', { size: 23, fill: C.accent, anchor: 'end' });
  assets['share-card'] = { w: 1200, h: 675, body };
}

// ── 10. brand-sheet 1600×1000 ─────────────────────────────────────
{
  let body = frame(1600, 1000);
  body += kicker(60, 72, 'Brand sheet');
  body += title(60, 134, 'DRIFT identity', { size: 44 });
  // palette
  body += text(60, 210, 'PALETTE', { family: F.m, size: 20, weight: 'bold', fill: C.accent, ls: 4 });
  const sw = [
    ['tile-red', TILE[0]], ['tile-blue', TILE[1]], ['tile-green', TILE[2]],
    ['tile-yellow', TILE[3]], ['tile-purple', TILE[4]], ['accent', C.accent],
    ['text', C.text], ['muted', C.dim], ['border', '#343536'], ['bg', C.bg],
  ];
  sw.forEach(([name, hex], i) => {
    const x = 60 + i * 148;
    body += rect(x, 232, 130, 84, { rx: 12, fill: hex, stroke: '#FFFFFF', strokeOpacity: hex === C.bg ? 0.2 : 0.08 });
    body += text(x + 65, 344, name, { size: 16, weight: 'bold', anchor: 'middle' });
    body += text(x + 65, 366, hex, { family: F.m, size: 14, fill: C.faint, anchor: 'middle' });
  });
  // typography
  body += text(60, 434, 'TYPOGRAPHY', { family: F.m, size: 20, weight: 'bold', fill: C.accent, ls: 4 });
  body += text(60, 522, 'DRIFT', { family: F.d, size: 72, weight: 'bold', ls: 4 });
  body += text(960, 522, 'display · Bahnschrift · bold', { family: F.m, size: 18, fill: C.faint });
  body += text(60, 590, 'The game that evolves', { family: F.d, size: 40, weight: 'bold' });
  body += text(960, 590, 'heading · 40 · bold', { family: F.m, size: 18, fill: C.faint });
  body += text(60, 648, 'Match 3+. Vote on tomorrow’s rules. Wake up to a new game.', { size: 25, fill: C.dim });
  body += text(960, 648, 'body · Segoe UI · 25', { family: F.m, size: 18, fill: C.faint });
  body += text(60, 700, 'drift:day:{N}:config', { family: F.m, size: 23 });
  body += text(960, 700, 'mono · Cascadia Mono · 23', { family: F.m, size: 18, fill: C.faint });
  // logo lockup
  body += text(60, 772, 'LOGO LOCKUP', { family: F.m, size: 20, weight: 'bold', fill: C.accent, ls: 4 });
  body += panel(60, 796, 520, 150, { rx: 20 });
  body += helixMark(130, 826, 92, 28, 2, { sw: 5, beadR: 8 });
  body += text(210, 878, 'DRIFT', { family: F.d, size: 64, weight: 'bold', ls: 5 });
  body += text(214, 916, 'THE GAME THAT EVOLVES', { size: 17, fill: C.dim, ls: 8 });
  const rules = [
    ['✓', 'Clear space = height of the D'],
    ['✓', 'Helix nodes use the 5 tile colors, in order'],
    ['✓', 'Dark plate behind the wordmark on light pages'],
    ['✗', 'Don’t recolor, stretch, or rotate the mark'],
    ['✗', 'Don’t place the wordmark on light bg without the plate'],
  ];
  rules.forEach(([mark, r], i) => {
    body += text(640, 836 + i * 34, `${mark}  ${r}`, { size: 20, fill: mark === '✓' ? C.text : '#FF5D5D' });
  });
  body += text(60, 976, 'Generated by assets/generate.mjs — edit there and re-run to regenerate all SVG + PNG outputs.', { family: F.m, size: 15, fill: C.faint });
  assets['brand-sheet'] = { w: 1600, h: 1000, body };
}

// ── write SVGs + render PNGs ───────────────────────────────────────
for (const [name, { w, h, render, body }] of Object.entries(assets)) {
  const svg = svgDoc(w, h, body);
  writeFileSync(join(DIR, `${name}.svg`), svg);
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: (render || w * 2) },
    font: { loadSystemFonts: true, defaultFontFamily: 'Segoe UI' },
  });
  const png = resvg.render().asPng();
  writeFileSync(join(DIR, `${name}.png`), png);
  console.log(`✓ ${name}.svg → ${name}.png (${(render || w * 2)}w, ${(png.length / 1024).toFixed(0)} KB)`);
}
console.log(`\nDone: ${Object.keys(assets).length} assets (SVG + PNG each).`);
