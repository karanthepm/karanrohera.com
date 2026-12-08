import { SEASONS } from './settings.js';

// Decorations scattered down both sides. top = % of page height, size = px (desktop), rot = degrees.
// anim: 'drift' (gentle sway) or 'glide' (slow float) — disabled when the phone asks for reduced motion.
// lane 'inner' = next to the content (shown everywhere; peeks from the edges on phones).
// lane 'outer' = a second column further out, laptop/tablet only (wideOnly).
const layout = (items, lane = 'inner') =>
  items.map(([symbol, side, top, size, rot = 0, anim = '']) => ({
    symbol, side, top, size, rot, anim, lane, wideOnly: lane === 'outer',
  }));
const outer = (items) => layout(items, 'outer');

export const DECOR = {
  Winter: layout([
    ['snowflake', 'left', 2, 44, 0, 'drift'],
    ['hat', 'right', 4, 70, 12],
    ['snowman', 'left', 18, 96, -4],
    ['snowflake', 'right', 24, 36, 20, 'drift'],
    ['mitten', 'right', 38, 64, -14],
    ['snowflake', 'left', 44, 40, 10, 'drift'],
    ['snowman', 'right', 58, 84, 5],
    ['mitten', 'left', 66, 58, 16],
    ['snowflake', 'right', 76, 46, 0, 'drift'],
    ['hat', 'left', 84, 64, -10],
    ['snowflake', 'left', 94, 34, 30, 'drift'],
    ['snowflake', 'right', 92, 40, 15, 'drift'],
  ]).concat(outer([
    ['snowflake', 'left', 9, 52, 15, 'drift'],
    ['mitten', 'right', 12, 70, 10],
    ['hat', 'left', 30, 78, 8],
    ['snowflake', 'right', 31, 48, 0, 'drift'],
    ['snowman', 'left', 50, 104, 3],
    ['snowflake', 'right', 47, 56, 25, 'drift'],
    ['snowflake', 'left', 71, 46, 5, 'drift'],
    ['hat', 'right', 66, 74, -8],
    ['mitten', 'left', 88, 62, -12],
    ['snowman', 'right', 84, 92, -3],
  ])),
  Christmas: layout([
    ['star', 'left', 1, 40, 0, 'drift'],
    ['sleigh', 'right', 3, 150, -6, 'glide'],
    ['holly', 'left', 12, 64, -12],
    ['tree', 'right', 22, 96, 0],
    ['gift', 'left', 30, 68, -8],
    ['snowflake', 'right', 38, 36, 0, 'drift'],
    ['bell', 'left', 46, 56, 14, 'drift'],
    ['gift', 'right', 52, 60, 10],
    ['tree', 'left', 62, 88, 0],
    ['holly', 'right', 70, 58, 18],
    ['star', 'left', 80, 36, 0, 'drift'],
    ['gift', 'right', 86, 70, -6],
    ['snowflake', 'left', 94, 40, 20, 'drift'],
  ]).concat(outer([
    ['snowflake', 'left', 6, 50, 10, 'drift'],
    ['star', 'right', 14, 46, 0, 'drift'],
    ['tree', 'left', 22, 104, 0],
    ['bell', 'right', 30, 60, -12, 'drift'],
    ['gift', 'left', 42, 74, 6],
    ['holly', 'right', 44, 66, -10],
    ['star', 'left', 56, 42, 0, 'drift'],
    ['tree', 'right', 60, 100, 0],
    ['snowflake', 'left', 72, 54, 15, 'drift'],
    ['gift', 'right', 76, 64, 8],
    ['holly', 'left', 88, 62, 12],
    ['bell', 'right', 94, 54, 10, 'drift'],
  ])),
  Spring: layout([
    ['butterfly', 'left', 2, 56, -10, 'drift'],
    ['flower', 'right', 5, 72, 8],
    ['leaf', 'left', 16, 54, -24],
    ['bird', 'right', 22, 70, 0, 'glide'],
    ['flower', 'left', 34, 64, -6],
    ['butterfly', 'right', 42, 50, 14, 'drift'],
    ['leaf', 'right', 54, 48, 30],
    ['flower', 'left', 60, 80, 4],
    ['bird', 'left', 74, 60, 0, 'glide'],
    ['flower', 'right', 80, 66, -8],
    ['butterfly', 'left', 92, 46, 10, 'drift'],
    ['leaf', 'right', 94, 52, -18],
  ]).concat(outer([
    ['flower', 'left', 8, 86, -4],
    ['butterfly', 'right', 13, 54, -12, 'drift'],
    ['bird', 'left', 26, 66, 0, 'glide'],
    ['leaf', 'right', 32, 58, 20],
    ['butterfly', 'left', 46, 58, 8, 'drift'],
    ['flower', 'right', 50, 80, 6],
    ['leaf', 'left', 64, 56, -30],
    ['bird', 'right', 68, 64, 0, 'glide'],
    ['flower', 'left', 84, 74, 8],
    ['butterfly', 'right', 88, 50, 12, 'drift'],
  ])),
  Summer: layout([
    ['sun', 'left', 1, 92, 0, 'drift'],
    ['kite', 'right', 4, 84, 10, 'glide'],
    ['icecream', 'left', 18, 70, -10],
    ['ball', 'right', 26, 64, 0],
    ['sunhat', 'left', 36, 80, -6],
    ['icecream', 'right', 46, 62, 12],
    ['kite', 'left', 56, 70, -12, 'glide'],
    ['sun', 'right', 64, 66, 0, 'drift'],
    ['ball', 'left', 76, 58, 0],
    ['sunhat', 'right', 82, 74, 8],
    ['icecream', 'left', 92, 56, 6],
    ['ball', 'right', 95, 48, 0],
  ]).concat(outer([
    ['kite', 'left', 10, 76, -8, 'glide'],
    ['sun', 'right', 14, 80, 0, 'drift'],
    ['ball', 'left', 28, 62, 0],
    ['icecream', 'right', 34, 68, -8],
    ['sunhat', 'left', 46, 76, 6],
    ['kite', 'right', 52, 72, 14, 'glide'],
    ['icecream', 'left', 66, 64, 10],
    ['ball', 'right', 72, 56, 0],
    ['sun', 'left', 84, 70, 0, 'drift'],
    ['sunhat', 'right', 90, 70, -6],
  ])),
};

function seasonKey(season) {
  const wanted = String(season ?? '').trim().toLowerCase();
  return SEASONS.find((s) => s.toLowerCase() === wanted) ?? 'Winter';
}

export function decorFor(season) {
  const key = seasonKey(season);
  return DECOR[key].map((item) => ({ ...item, href: `/aol/ip/assets/decor/${key.toLowerCase()}.svg#${item.symbol}` }));
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function renderDecor(season, layer) {
  layer.replaceChildren();
  for (const item of decorFor(season)) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', `decor-item ${item.side} ${item.lane}${item.anim ? ` ${item.anim}` : ''}`);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.style.setProperty('--top', `${item.top}%`);
    svg.style.setProperty('--size', `${item.size}px`);
    svg.style.setProperty('--rot', `${item.rot}deg`);
    const use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', item.href);
    svg.append(use);
    layer.append(svg);
  }
}
