import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const W = 880, H = 520, PAD = 40;
const S = JSON.parse(readFileSync(process.env.STATS_DATA || 'assets/stats-data.json', 'utf8'));

const THEMES = {
  light: { card: '#FFFFFF', panel: '#F6F8FA', border: '#D8DEE4', ink: '#0B1220', sub: '#5B6676', grid: '#E3E8EE', track: '#EBEFF4',
    c1: '#2563EB', c2: '#7C3AED', c3: '#D97706', c4: '#059669' },
  dark: { card: '#0D1117', panel: '#161B22', border: '#30363D', ink: '#E6EDF3', sub: '#8B949E', grid: '#21262D', track: '#1B222B',
    c1: '#58A6FF', c2: '#BC8CFF', c3: '#E3B341', c4: '#3FB950' },
};
const FALLBACK = ['#3B82F6', '#8B5CF6', '#F59E0B', '#10B981', '#EF4444', '#EC4899', '#14B8A6', '#94A3B8'];
const fmt = (n) => Number(n).toLocaleString('en-US');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = (p) => { const d = Number(p).toFixed(1); return d.endsWith('.0') ? d.slice(0, -2) : d; };
const upd = (iso) => { const d = new Date(iso); return `updated ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`; };

const ICONS = {
  commit: (c) => `<circle cx="12" cy="12" r="5"/><path d="M2 12h5M17 12h5"/>`,
  pr: () => `<circle cx="5" cy="5" r="2.4"/><circle cx="5" cy="19" r="2.4"/><circle cx="19" cy="19" r="2.4"/><path d="M5 7.4v9.2M19 16.6V12a3 3 0 0 0-3-3h-4"/><path d="M14 6l-3 3 3 3"/>`,
  issue: (c) => `<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.8" fill="${c}" stroke="none"/>`,
  review: () => `<circle cx="12" cy="12" r="9"/><path d="M7.6 12.4l3 3 5.9-6.3"/>`,
};
const KPI = [
  ['commit', 'COMMITS', 'commits', 'c1'], ['pr', 'MERGED', 'mergedPrs', 'c2'],
  ['issue', 'ISSUES', 'issues', 'c3'], ['review', 'REVIEWS', 'reviews', 'c4'],
];

function tiles(P) {
  const y = 128, h = 104, w = 188, gap = 16;
  return KPI.map(([kind, label, key, col], i) => {
    const x = PAD + i * (w + gap), c = P[col];
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${P.panel}" stroke="${P.border}"/>
    <circle cx="${x + 34}" cy="${y + 38}" r="17" fill="${c}" fill-opacity="0.12"/>
    <g transform="translate(${x + 24} ${y + 28}) scale(0.8333)" fill="none" stroke="${c}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[kind](c)}</g>
    <text x="${x + 60}" y="${y + 43}" font-size="11.5" font-weight="600" letter-spacing="1.1" fill="${P.sub}">${label}</text>
    <text x="${x + w - 18}" y="${y + 88}" text-anchor="end" font-size="32" font-weight="700" fill="${P.ink}">${fmt(S[key])}</text>`;
  }).join('');
}

function languages(P) {
  const langs = S.langs.slice(0, 8), rw = 470, ry = 302, rh = 12;
  const total = langs.reduce((s, l) => s + Number(l.pct), 0) || 1;
  let acc = 0;
  const segs = langs.map((l, i) => {
    const left = PAD + (acc / total) * rw; acc += Number(l.pct);
    const w = Math.max(0, PAD + (acc / total) * rw - left - (i < langs.length - 1 ? 2 : 0));
    return `<rect x="${left.toFixed(1)}" y="${ry}" width="${w.toFixed(1)}" height="${rh}" fill="${l.color || FALLBACK[i % 8]}"/>`;
  }).join('');
  const half = Math.ceil(langs.length / 2);
  const legend = langs.map((l, i) => {
    const cx = i < half ? PAD : 275, y = 346 + (i < half ? i : i - half) * 26;
    return `<circle cx="${cx + 4}" cy="${y - 4.5}" r="4" fill="${l.color || FALLBACK[i % 8]}"/>
    <text x="${cx + 16}" y="${y}" font-size="13.5" fill="${P.ink}">${esc(l.name.length > 20 ? l.name.slice(0, 19) + '…' : l.name)}</text>
    <text x="${cx + 232}" y="${y}" text-anchor="end" font-size="13.5" font-weight="600" fill="${P.sub}">${pct(l.pct)}%</text>`;
  }).join('');
  return `<text x="${PAD}" y="288" font-size="14" font-weight="600" fill="${P.ink}">Top languages</text>
  <clipPath id="rib"><rect x="${PAD}" y="${ry}" width="${rw}" height="${rh}" rx="${rh / 2}"/></clipPath>
  <g clip-path="url(#rib)"><rect x="${PAD}" y="${ry}" width="${rw}" height="${rh}" fill="${P.track}"/>${segs}</g>${legend}`;
}

function week(P) {
  const x0 = 560, base = 448, maxH = 104, slot = 40, bw = 24;
  const wk = S.week.slice(-7), max = Math.max(...wk.map((d) => d.count), 1);
  const bars = wk.map((d, i) => {
    const cx = x0 + slot / 2 + i * slot, h = d.count === 0 ? 3 : Math.max(6, (d.count / max) * maxH), top = base - h, last = i === wk.length - 1;
    return `<rect x="${cx - bw / 2}" y="${top.toFixed(1)}" width="${bw}" height="${h.toFixed(1)}" rx="5" fill="${P.c1}" opacity="${last ? 1 : 0.4}"/>
    <text x="${cx}" y="${(top - 8).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${last ? P.ink : P.sub}">${d.count}</text>
    <text x="${cx}" y="${base + 18}" text-anchor="middle" font-size="11" fill="${last ? P.ink : P.sub}"${last ? ' font-weight="600"' : ''}>${esc(d.day)}</text>`;
  }).join('');
  return `<text x="${x0}" y="288" font-size="14" font-weight="600" fill="${P.ink}">This week</text>
  <text x="${x0}" y="307" font-size="11" fill="${P.sub}">${esc(S.weekStart)} – ${esc(S.weekEnd)} · UTC</text>
  <line x1="${x0}" y1="${base}" x2="${x0 + 280}" y2="${base}" stroke="${P.grid}"/>${bars}`;
}

function card(P) {
  const dot = `<tspan fill="${P.sub}" fill-opacity="0.6">  ·  </tspan>`;
  const b = (t) => `<tspan font-weight="600" fill="${P.ink}">${t}</tspan>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Barlow">
  <defs><linearGradient id="ac" x1="0" x2="1"><stop offset="0" stop-color="${P.c1}"/><stop offset=".5" stop-color="${P.c2}"/><stop offset="1" stop-color="${P.c4}"/></linearGradient>
  <clipPath id="cc"><rect width="${W}" height="${H}" rx="20"/></clipPath></defs>
  <rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="20" fill="${P.card}" stroke="${P.border}"/>
  <g clip-path="url(#cc)"><rect width="${W}" height="4" fill="url(#ac)"/></g>
  <text x="${PAD}" y="64" font-size="30" font-weight="600" fill="${P.ink}">${esc(S.name.slice(0, 30))}</text>
  <text x="${PAD}" y="90" font-size="14" fill="${P.sub}">@${esc(S.login)} · GitHub activity</text>
  <text x="${W - PAD}" y="64" text-anchor="end" font-size="12" fill="${P.sub}">${upd(S.updatedAt)}</text>
  <line x1="${PAD}" y1="110" x2="${W - PAD}" y2="110" stroke="${P.grid}"/>
  ${tiles(P)}
  <line x1="${PAD}" y1="258" x2="${W - PAD}" y2="258" stroke="${P.grid}"/>
  ${languages(P)}
  <line x1="530" y1="278" x2="530" y2="470" stroke="${P.grid}" stroke-dasharray="3 5"/>
  ${week(P)}
  <text x="${PAD}" y="496" font-size="12.5" fill="${P.sub}">${b(fmt(S.contribYear))} contributions in the past year${dot}current streak ${b(S.currentStreak + 'd')} (best ${S.longestStreak}d)${dot}contributed to ${b(fmt(S.contributedTo))} repos</text>
</svg>`;
}

if (S.week.length < 1 || S.week.length > 7) throw new Error('week must have 1..7 entries');
const outDir = process.env.STATS_OUT || 'assets';
for (const [mode, P] of Object.entries(THEMES)) {
  const png = new Resvg(card(P), {
    fitTo: { mode: 'width', value: W * 2 },
    font: { fontFiles: ['Regular', 'Medium', 'SemiBold', 'Bold'].map((w) => `fonts/Barlow-${w}.ttf`), loadSystemFonts: false, defaultFontFamily: 'Barlow' },
  }).render().asPng();
  writeFileSync(`${outDir}/stats-${mode}.png`, png);
  console.log(`stats-${mode}.png ${(png.length / 1024).toFixed(0)} KB`);
}
