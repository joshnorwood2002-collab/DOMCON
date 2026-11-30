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
