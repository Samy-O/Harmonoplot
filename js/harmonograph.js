export const DEFAULT_PARAMS = Object.freeze({
  systemp: 'simple',
  fx: 1,
  fy: 1.5,
  damping: 0,
  phase: 0.4,
  duration: 50,
  points: 12000,
  f1: 2,
  f2: 3,
  f3: 2.01,
  p1: 0,
  p2: 1.571,
  p3: 0,
  a1: 1,
  a2: 1,
  a3: 0.5,
});

export const PAPERS = {
  a4p: { name: 'A4 portrait', width: 210, height: 297 },
  a4l: { name: 'A4 landscape', width: 297, height: 210 },
  a3p: { name: 'A3 portrait', width: 297, height: 420 },
  a3l: { name: 'A3 landscape', width: 420, height: 297 },
};

export function generateHarmonograph(params) {
  const p = { ...DEFAULT_PARAMS, ...params };
  const number = (value, fallback) => Number.isFinite(value) ? value : fallback;
  const count = Math.max(2, Math.min(50000, Math.round(number(p.points, DEFAULT_PARAMS.points))));
  const duration = Math.max(0.001, number(p.duration, DEFAULT_PARAMS.duration));
  const damping = Math.max(0, number(p.damping, DEFAULT_PARAMS.damping));
  if (p.systemp === 'triple') return generateTriple(p, count, duration, damping, number);
  const fx = number(p.fx, DEFAULT_PARAMS.fx);
  const fy = number(p.fy, DEFAULT_PARAMS.fy);
  const phase = number(p.phase, DEFAULT_PARAMS.phase);
  const points = new Array(count);

  for (let i = 0; i < count; i += 1) {
    const t = duration * i / (count - 1);
    const decay = Math.exp(-damping * t);
    const secondaryDecay = Math.exp(-damping * 1.3 * t);
    const x = Math.sin(fx * t + phase) * decay
      + 0.45 * Math.sin(fx * 1.5 * t + phase * 0.7) * secondaryDecay;
    const y = Math.sin(fy * t + phase * 0.5) * decay
      + 0.45 * Math.sin(fy * 1.5 * t + phase * 1.1) * secondaryDecay;
    points[i] = [x, y];
  }

  return points;
}

// Three-pendulum harmonograph: two lateral pendulums drive the pen in X and Y,
// a rotary pendulum moves the paper in a circle (sin on X, cos on Y).
function generateTriple(p, count, duration, damping, number) {
  const get = key => number(p[key], DEFAULT_PARAMS[key]);
  const [f1, f2, f3, p1, p2, p3, a1, a2, a3] = ['f1', 'f2', 'f3', 'p1', 'p2', 'p3', 'a1', 'a2', 'a3'].map(get);
  const points = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const t = duration * i / (count - 1);
    const decay = Math.exp(-damping * t);
    const rotary = a3 * decay;
    const x = a1 * Math.sin(f1 * t + p1) * decay + rotary * Math.sin(f3 * t + p3);
    const y = a2 * Math.sin(f2 * t + p2) * decay + rotary * Math.cos(f3 * t + p3);
    points[i] = [x, y];
  }
  return points;
}

export function fitPath(points, paperWidth, paperHeight, margin = 15) {
  if (!points.length) return [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }

  const rawWidth = Math.max(maxX - minX, 1e-9);
  const rawHeight = Math.max(maxY - minY, 1e-9);
  const availableWidth = Math.max(1, paperWidth - margin * 2);
  const availableHeight = Math.max(1, paperHeight - margin * 2);
  const scale = Math.min(availableWidth / rawWidth, availableHeight / rawHeight);
  const offsetX = (paperWidth - rawWidth * scale) / 2 - minX * scale;
  const offsetY = (paperHeight - rawHeight * scale) / 2 - minY * scale;

  return points.map(([x, y]) => [offsetX + x * scale, offsetY + y * scale]);
}

export function pathLength(points) {
  let length = 0;
  for (let i = 1; i < points.length; i += 1) {
    length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return length;
}

const formatNumber = value => String(Math.round(value * 1000) / 1000);

export function toSvg(points, paperWidth, paperHeight, background = '#ffffff', stroke = '#172554') {
  return toSvgLayers([points], paperWidth, paperHeight, background, stroke);
}

export function toSvgLayers(layers, paperWidth, paperHeight, background = '#ffffff', stroke = '#172554') {
  const paths = layers.map((points, index) => {
    const commands = points.map(([x, y], pointIndex) => `${pointIndex ? 'L' : 'M'}${formatNumber(x)} ${formatNumber(y)}`);
    const layerStroke = Array.isArray(stroke) ? stroke[index] : stroke;
    return `  <path d="${commands.join(' ')}" fill="none" stroke="${layerStroke}" stroke-width="0.3" stroke-linecap="round" stroke-linejoin="round"/>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n`
    + `<svg xmlns="http://www.w3.org/2000/svg" width="${paperWidth}mm" height="${paperHeight}mm" viewBox="0 0 ${paperWidth} ${paperHeight}">\n`
    + `  <rect width="100%" height="100%" fill="${background}"/>\n`
    + `${paths}\n`
    + `</svg>\n`;
}
