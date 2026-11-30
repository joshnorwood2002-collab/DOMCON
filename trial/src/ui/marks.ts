// The interface's own small drawings, made in the same hand as the art: the
// two dice of a check, the red tick beside a file line, a blot. Each is SVG
// text, seeded so that it is drawn the same every time, with no filters.

import { seededRandom } from './words.ts';

const PIPS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  1: [[50, 50]],
  2: [[30, 30], [70, 70]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[30, 30], [70, 30], [30, 70], [70, 70]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[30, 26], [70, 26], [30, 50], [70, 50], [30, 74], [70, 74]],
};

function f(n: number): string {
  return n.toFixed(1);
}

/** One pass of the pen round a square: never straight, never quite closed where it began. */
function squarePass(rand: () => number, inset: number, wobble: number): string {
  const j = (): number => (rand() - 0.5) * wobble;
  const a = inset;
  const b = 100 - inset;
  const corners: [number, number][] = [
    [a + j(), a + j()],
    [b + j(), a + j()],
    [b + j(), b + j()],
    [a + j(), b + j()],
  ];
  let d = '';
  for (let i = 0; i <= 4; i++) {
    const from = corners[(i + 3) % 4] as [number, number];
    const to = corners[i % 4] as [number, number];
    if (i === 0) {
      d += `M${f(to[0])} ${f(to[1])}`;
      continue;
    }
    // A bowed side: the control point sits a little off the straight line.
    const mx = (from[0] + to[0]) / 2 + j();
    const my = (from[1] + to[1]) / 2 + j();
    // The last side runs on a little past the corner it was meant to stop at.
    const over = i === 4 ? 1.06 : 1;
    const ex = from[0] + (to[0] - from[0]) * over;
    const ey = from[1] + (to[1] - from[1]) * over;
    d += ` Q${f(mx)} ${f(my)} ${f(ex)} ${f(ey)}`;
  }
  return d;
}

/**
 * A die. K.'s is a pen-drawn square of paper with ink pips; the Court's is a
 * square scribbled black with the pips left as paper.
 */
export function dieSvg(value: number, side: 'k' | 'court', seed: string): string {
  const rand = seededRandom(`${seed}:${side}:${value}`);
  const pips = PIPS[Math.min(6, Math.max(1, Math.trunc(value)))] ?? [];
  let body = '';
  if (side === 'k') {
    body += `<path d="${squarePass(rand, 9, 2)} Z" fill="var(--paper)" stroke="none"/>`;
    for (let pass = 0; pass < 3; pass++) {
      body += `<path d="${squarePass(rand, 9, 4.5)}" fill="none" stroke="var(--ink)" stroke-width="${f(2.6 + rand() * 1.2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    for (const [x, y] of pips) {
      const cx = x + (rand() - 0.5) * 3;
      const cy = y + (rand() - 0.5) * 3;
      // A pip is a dot gone round twice with the pen.
      body += `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(6.4 + rand() * 1.4)}" ry="${f(6 + rand() * 1.4)}" fill="var(--ink)" transform="rotate(${f(rand() * 60)} ${f(cx)} ${f(cy)})"/>`;
    }
  } else {
    // Scribbled black: three sets of strokes laid over each other, each running a little past the edge.
    let scribble = '';
    for (let layer = 0; layer < 3; layer++) {
      const slant = layer === 0 ? 18 : layer === 1 ? -14 : 4;
      let d = '';
      let down = true;
      for (let x = 8; x <= 92; x += 5.2) {
        const x0 = x + (rand() - 0.5) * 3;
        const top = 7 + (rand() - 0.5) * 6;
        const bottom = 93 + (rand() - 0.5) * 6;
        const xa = x0 - slant / 2;
        const xb = x0 + slant / 2;
        d += d === '' ? `M${f(down ? xa : xb)} ${f(down ? top : bottom)}` : ` L${f(down ? xa : xb)} ${f(down ? top : bottom)}`;
        d += ` L${f(down ? xb : xa)} ${f(down ? bottom : top)}`;
        down = !down;
      }
      scribble += `<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="${f(6.2 + rand())}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    body += scribble;
    body += `<path d="${squarePass(rand, 8, 4)}" fill="none" stroke="var(--ink)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`;
    for (const [x, y] of pips) {
      const cx = x + (rand() - 0.5) * 3;
      const cy = y + (rand() - 0.5) * 3;
      body += `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(7 + rand() * 1.2)}" ry="${f(6.6 + rand() * 1.2)}" fill="var(--paper)"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`;
}

/** The red tick the file makes in the margin. */
export function tickSvg(seed: string): string {
  const rand = seededRandom(`tick:${seed}`);
  const j = (): number => (rand() - 0.5) * 6;
  const d = `M${f(14 + j())} ${f(56 + j())} Q${f(30 + j())} ${f(64 + j())} ${f(38 + j())} ${f(84 + j())} Q${f(52 + j())} ${f(44 + j())} ${f(90 + j())} ${f(14 + j())}`;
  const again = `M${f(16 + j())} ${f(58 + j())} L${f(39 + j())} ${f(82 + j())} L${f(86 + j())} ${f(18 + j())}`;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    `<path d="${d}" fill="none" stroke="var(--stamp-red)" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${again}" fill="none" stroke="var(--stamp-red)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>` +
    '</svg>'
  );
}

/** A small blot: a ragged drop with a satellite or two. */
export function blotSvg(seed: string): string {
  const rand = seededRandom(`blot:${seed}`);
  let d = '';
  const points = 11;
  for (let i = 0; i <= points; i++) {
    const angle = (i / points) * Math.PI * 2;
    const r = 26 + rand() * 14;
    const x = 50 + Math.cos(angle) * r;
    const y = 52 + Math.sin(angle) * r * 0.9;
    d += i === 0 ? `M${f(x)} ${f(y)}` : ` Q${f(50 + Math.cos(angle - 0.3) * (r + 9))} ${f(52 + Math.sin(angle - 0.3) * (r + 6))} ${f(x)} ${f(y)}`;
  }
  let drops = '';
  for (let i = 0; i < 2; i++) {
    drops += `<circle cx="${f(10 + rand() * 80)}" cy="${f(8 + rand() * 14)}" r="${f(3 + rand() * 4)}" fill="var(--blot)" opacity="0.8"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${d} Z" fill="var(--blot)" opacity="0.85"/>${drops}</svg>`;
}

/**
 * A small round stamp, for the columns of the accounts of conduct: one per
 * entry, each struck a little differently and none of them inked evenly.
 */
export function smallStampSvg(seed: string): string {
  const rand = seededRandom(`stamp:${seed}`);
  const turn = (rand() - 0.5) * 50;
  const cx = 50 + (rand() - 0.5) * 6;
  const cy = 50 + (rand() - 0.5) * 6;
  // The ring is two arcs with a gap where the stamp did not take.
  const gap = rand() * Math.PI * 2;
  const reach = Math.PI * (1.55 + rand() * 0.35);
  const arc = (r: number, from: number, sweep: number): string => {
    const x0 = cx + Math.cos(from) * r;
    const y0 = cy + Math.sin(from) * r;
    const x1 = cx + Math.cos(from + sweep) * r;
    const y1 = cy + Math.sin(from + sweep) * r;
    return `M${f(x0)} ${f(y0)} A${f(r)} ${f(r)} 0 ${sweep > Math.PI ? 1 : 0} 1 ${f(x1)} ${f(y1)}`;
  };
  let body = `<path d="${arc(38, gap, reach)}" fill="none" stroke="var(--stamp-red)" stroke-width="${f(8 + rand() * 3)}" stroke-linecap="round"/>`;
  body += `<path d="${arc(38, gap + reach + 0.5, Math.PI * 2 - reach - 1)}" fill="none" stroke="var(--stamp-red)" stroke-width="${f(5 + rand() * 3)}" stroke-linecap="round" opacity="0.7"/>`;
  // The device in the middle: a bar and a short one under it, as on an office's received-stamp.
  body += `<path d="M${f(cx - 20)} ${f(cy - 6)} L${f(cx + 20)} ${f(cy - 6)}" stroke="var(--stamp-red)" stroke-width="9" stroke-linecap="round"/>`;
  body += `<path d="M${f(cx - 12)} ${f(cy + 12)} L${f(cx + 12)} ${f(cy + 12)}" stroke="var(--stamp-red)" stroke-width="7" stroke-linecap="round" opacity="0.85"/>`;
  for (let i = 0; i < 4; i++) {
    body += `<circle cx="${f(18 + rand() * 64)}" cy="${f(18 + rand() * 64)}" r="${f(2 + rand() * 2.5)}" fill="var(--paper)"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="rotate(${f(turn)} 50 50)">${body}</g></svg>`;
}

/** One bundle of a tally: up to four upright strokes, and the fifth struck across them. */
export function tallySvg(count: number, seed: string): string {
  const n = Math.min(5, Math.max(1, Math.trunc(count)));
  const rand = seededRandom(`tally:${seed}:${n}`);
  const j = (amount: number): number => (rand() - 0.5) * amount;
  const uprights = Math.min(4, n);
  const width = 22 + uprights * 17;
  let body = '';
  for (let i = 0; i < uprights; i++) {
    const x = 14 + i * 17;
    // Leaning the way a right hand leans, and gone over once.
    body += `<path d="M${f(x + 5 + j(4))} ${f(14 + j(8))} Q${f(x + 2 + j(4))} ${f(50)} ${f(x - 3 + j(4))} ${f(88 + j(8))}" fill="none" stroke="var(--ink)" stroke-width="${f(5 + rand() * 1.6)}" stroke-linecap="round"/>`;
  }
  if (n === 5) {
    body += `<path d="M${f(3 + j(4))} ${f(70 + j(10))} Q${f(width / 2)} ${f(48 + j(8))} ${f(width - 3 + j(4))} ${f(26 + j(10))}" fill="none" stroke="var(--ink)" stroke-width="5.4" stroke-linecap="round"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 100">${body}</svg>`;
}

/** A small door, pen-drawn. One that was tried stands open on a dark room. */
export function doorSvg(open: boolean, seed: string): string {
  const rand = seededRandom(`door:${seed}:${open ? 'o' : 's'}`);
  const j = (amount: number): number => (rand() - 0.5) * amount;
  const pass = (): string => `M${f(14 + j(3))} ${f(96 + j(2))} L${f(15 + j(3))} ${f(8 + j(3))} L${f(63 + j(3))} ${f(7 + j(3))} L${f(64 + j(3))} ${f(97 + j(2))}`;
  let body = '';
  if (open) {
    // The room behind: scribbled dark.
    let d = '';
    for (let y = 12; y <= 94; y += 6) d += `${d === '' ? 'M' : ' L'}${f(18 + j(3))} ${f(y + j(2))} L${f(60 + j(3))} ${f(y + 3 + j(2))}`;
    body += `<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    // The leaf of the door, swung towards us.
    body += `<path d="M${f(63)} ${f(8)} L${f(88 + j(3))} ${f(20 + j(3))} L${f(87 + j(3))} ${f(99)} L${f(64)} ${f(96)} Z" fill="var(--paper)" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round"/>`;
    body += `<circle cx="82" cy="60" r="3.2" fill="var(--ink)"/>`;
  } else {
    body += `<circle cx="${f(54 + j(2))}" cy="${f(55 + j(3))}" r="3.4" fill="var(--ink)"/>`;
    body += `<path d="M${f(24)} ${f(18 + j(2))} L${f(54)} ${f(18 + j(2))} L${f(54)} ${f(42 + j(2))} L${f(24)} ${f(42 + j(2))} Z" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linejoin="round" opacity="0.7"/>`;
  }
  body += `<path d="${pass()}" fill="none" stroke="var(--ink)" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>`;
  body += `<path d="${pass()}" fill="none" stroke="var(--ink)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.75"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 104">${body}</svg>`;
}

/** The mark on the Settings button: three ruled lines, each with a stop pushed along it. */
export function settingsSvg(): string {
  const rand = seededRandom('settings');
  const j = (amount: number): number => (rand() - 0.5) * amount;
  let body = '';
  const stops = [34, 68, 46];
  stops.forEach((x, i) => {
    const y = 26 + i * 24;
    body += `<path d="M${f(12 + j(3))} ${f(y + j(3))} Q${f(50)} ${f(y + j(4))} ${f(88 + j(3))} ${f(y + j(3))}" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round"/>`;
    body += `<circle cx="${f(x)}" cy="${f(y)}" r="9.5" fill="var(--paper)" stroke="currentColor" stroke-width="5"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`;
}
