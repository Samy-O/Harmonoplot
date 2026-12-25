import { spokeOf, spokeVal } from './frequency-square.js';

const NS = 'http://www.w3.org/2000/svg';
// Table is kept small next to the rest of the rig.
const S = 114;
const c = S / 2;
// Smallest ring passes through the square's corners.
const RING_MIN = c * Math.SQRT2;
const RING_MAX = 140;
// Wide, mostly-below-the-table box: arms run out to its sides and bottom so handles have room.
const HALF_W = 241;
const BOTTOM = 350;
// Just enough above the table for the largest ring and its bob.
const TOP = RING_MAX + 12;
// Arm lines stop this far inside the box, so a handle and its circle stay visible at the end.
const INSET = 74;
// Smaller at the bottom to keep the rig short; a big circle at the very end may spill a little
// past the box (the svg allows overflow).
const BOTTOM_INSET = 30;
const FREQ_MIN_R = 22;
const FREQ_MAX_R = 70;
const DIAG = Math.SQRT1_2;
const TAU = Math.PI * 2;
// Each arm runs from the pen through a bottom corner of the table, out past the ring.
const ARM_CORNER = { armX: [0, S], armY: [S, S] };
// Used only when the pen sits exactly on its corner.
const ARM_FALLBACK = { armX: [-DIAG, DIAG], armY: [DIAG, DIAG] };
const ARM_KEYS = {
  armX: { amp: 'a1', freq: 'f1', ring: 'freqX', label: 'X' },
  armY: { amp: 'a2', freq: 'f2', ring: 'freqY', label: 'Y' },
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const decimalsOf = param => (String(param.step).split('.')[1] || '').length;
const snap = (param, value) => {
  const decimals = decimalsOf(param);
  return clamp(+(Math.round(value / param.step) * param.step).toFixed(decimals), param.min, param.max);
};
const linearOf = (param, value) => clamp((value - param.min) / (param.max - param.min), 0, 1);
const linearVal = (param, portion) => snap(param, param.min + (param.max - param.min) * clamp(portion, 0, 1));

/*
 * Top view of a three-pendulum harmonograph.
 * Square: the drawing table. The pen marks where the line starts; it sets the X/Y phases
 *   (sin(phase) = position across the table), keeping each pendulum's swing direction.
 * Arms: from the pen through the bottom corners, out past the ring. The handle sitting on the
 *   corner means zero amplitude; sliding it outward raises the amplitude (a1, a2).
 * Arm circles: centred on each arm handle; their size sets the frequency (f1, f2), smallest = 0.
 * Ring: the rotary pendulum; the bob's angle sets f3 (full turn), the ring radius sets a3.
 */
export function makeRig(box, ranges, onChange) {
  const svg = document.createElementNS(NS, 'svg');
  const mk = (tag, cls, attributes = {}) => {
    const element = document.createElementNS(NS, tag);
    if (cls) element.setAttribute('class', cls);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    svg.append(element);
    return element;
  };
  svg.setAttribute('viewBox', `${c - HALF_W} ${c - TOP} ${HALF_W * 2} ${TOP + BOTTOM}`);
  svg.setAttribute('class', 'pad rig');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', 'Pendulum rig');

  const ring = mk('circle', 'ring', { cx: c, cy: c });
  mk('rect', 'tri', { x: 0, y: 0, width: S, height: S });
  mk('path', 'ctr', { d: `M${c - 4} ${c}h8M${c} ${c - 4}v8` });
  const arms = {};
  for (const [name, info] of Object.entries(ARM_KEYS)) {
    const label = mk('text', 'axisLabel', { 'text-anchor': 'middle' });
    label.textContent = info.label;
    arms[name] = {
      axis: mk('line', 'med'),
      rod: mk('line', 'rod'),
      freq: mk('circle', 'freqRing'),
      label,
    };
  }
  const handles = { knob: mk('circle', 'knob', { r: 10, tabindex: 0 }) };
  for (const [name, info] of Object.entries(ARM_KEYS)) {
    handles[name] = mk('circle', 'bob', { r: 10, tabindex: 0 });
    // Wide transparent stroke over the frequency circle: grab its edge to resize it.
    handles[info.ring] = mk('circle', 'freqHit', { tabindex: 0 });
    svg.insertBefore(handles[info.ring], handles[name]);
  }
  handles.ring = mk('circle', 'bob ringBob', { r: 10, tabindex: 0 });
  for (const [name, handle] of Object.entries(handles)) handle.dataset.handle = name;

  const readout = document.createElement('p');
  readout.className = 'rigReadout';
  const wrap = document.createElement('div');
  wrap.className = 'padWrap';
  wrap.append(svg, readout);
  box.append(wrap);

  const keys = ['f1', 'f2', 'f3', 'a1', 'a2', 'a3', 'p1', 'p2'];
  let values = Object.fromEntries(keys.map(key => [key, ranges[key].def]));
  let knobPos = null;
  let drag = null;

  // Full turn, clockwise from the top: min at the top, default at the bottom, max back at the top.
  const angleOf = portion => portion * TAU;
  const portionOfAngle = angle => clamp(angle / TAU, 0, 1);
  const polar = (radius, angle) => [c + radius * Math.sin(angle), c - radius * Math.cos(angle)];
  // Pen position across the table is sin(phase): centre = 0, edges = ±1. Y runs bottom to top.
  const knobFromValues = () => [c + c * Math.sin(values.p1), c - c * Math.sin(values.p2)];
  // Swing direction of each lateral pendulum (sign of cos(phase)), held for a whole pen drag
  // so passing a table edge does not flip it.
  let knobDirs = null;
  const currentDirs = () => [Math.cos(values.p1) >= 0, Math.cos(values.p2) >= 0];
  const phaseFor = (param, forward, portion) => {
    const base = Math.asin(clamp(portion, -1, 1));
    const phase = forward ? base : Math.PI - base;
    return snap(param, ((phase % TAU) + TAU) % TAU);
  };
  // Line from the pen through the arm's corner, ending near the edge of the box.
  const armLine = (name, x, y) => {
    const [cx, cy] = ARM_CORNER[name];
    const toCorner = Math.hypot(cx - x, cy - y);
    const [dx, dy] = toCorner > 1e-6 ? [(cx - x) / toCorner, (cy - y) / toCorner] : ARM_FALLBACK[name];
    // Arms point sideways and down (corners are at the bottom), so only those edges are hit.
    const toSide = dx < 0 ? (c - HALF_W + INSET - x) / dx : dx > 0 ? (c + HALF_W - INSET - x) / dx : Infinity;
    const toBottom = dy > 0 ? (c + BOTTOM - BOTTOM_INSET - y) / dy : Infinity;
    const reach = Math.min(toSide, toBottom);
    return { dx, dy, toCorner, reach, end: [x + dx * reach, y + dy * reach] };
  };
  // The handle never sits closer to the pen than the corner: on the corner = zero amplitude.
  const armTip = (name, x, y) => {
    const { dx, dy, toCorner, reach } = armLine(name, x, y);
    const amp = ARM_KEYS[name].amp;
    const length = toCorner + linearOf(ranges[amp], values[amp]) * (reach - toCorner);
    return [x + dx * length, y + dy * length];
  };
  const freqRadius = name => {
    const freq = ARM_KEYS[name].freq;
    return FREQ_MIN_R + linearOf(ranges[freq], values[freq]) * (FREQ_MAX_R - FREQ_MIN_R);
  };
  const ringRadius = () => RING_MIN + linearOf(ranges.a3, values.a3) * (RING_MAX - RING_MIN);
  const fmt = key => values[key].toFixed(decimalsOf(ranges[key]));

  const set = (attributes, element) => {
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  };

  function render() {
    const [x, y] = knobPos || knobFromValues();
    set({ cx: x, cy: y }, handles.knob);
    for (const [name, info] of Object.entries(ARM_KEYS)) {
      const parts = arms[name];
      const { dx, dy, end: [ex, ey] } = armLine(name, x, y);
      const [tx, ty] = armTip(name, x, y);
      const radius = freqRadius(name);
      set({ x1: x, y1: y, x2: ex, y2: ey }, parts.axis);
      set({ x1: x, y1: y, x2: tx, y2: ty }, parts.rod);
      set({ cx: tx, cy: ty, r: radius }, parts.freq);
      set({ cx: tx, cy: ty, r: radius }, handles[info.ring]);
      set({ cx: tx, cy: ty }, handles[name]);
      set({ x: ex - dx * 14 + Math.sign(dx) * 12, y: ey - dy * 14 + 5 }, parts.label);
    }

    const radius = ringRadius();
    const [bx, by] = polar(radius, angleOf(spokeOf(ranges.f3, values.f3)));
    set({ r: radius }, ring);
    set({ cx: bx, cy: by }, handles.ring);

    readout.textContent = `X f ${fmt('f1')} a ${fmt('a1')} · Y f ${fmt('f2')} a ${fmt('a2')} · Rotary f ${fmt('f3')} a ${fmt('a3')}`;
    handles.knob.setAttribute('aria-label', `Line start on the table: phase X ${fmt('p1')}, phase Y ${fmt('p2')}. Arrow keys move, Home resets.`);
    handles.armX.setAttribute('aria-label', `X amplitude ${fmt('a1')}. Up or right raises, down or left lowers, Home resets.`);
    handles.armY.setAttribute('aria-label', `Y amplitude ${fmt('a2')}. Up or right raises, down or left lowers, Home resets.`);
    handles.freqX.setAttribute('aria-label', `X frequency ${fmt('f1')}. Up or right raises, down or left lowers, Home resets.`);
    handles.freqY.setAttribute('aria-label', `Y frequency ${fmt('f2')}. Up or right raises, down or left lowers, Home resets.`);
    handles.ring.setAttribute('aria-label', `Rotary frequency ${fmt('f3')}, amplitude ${fmt('a3')}. Left and right change frequency, up and down change amplitude, Home resets.`);
  }

  function emit(changed) {
    Object.assign(values, changed);
    onChange({ ...values });
    render();
  }

  function moveKnob(x, y) {
    knobPos = [clamp(x, 0, S), clamp(y, 0, S)];
    const [forwardX, forwardY] = knobDirs || currentDirs();
    emit({
      p1: phaseFor(ranges.p1, forwardX, (knobPos[0] - c) / c),
      p2: phaseFor(ranges.p2, forwardY, (c - knobPos[1]) / c),
    });
  }

  function moveArm(name, x, y) {
    const [kx, ky] = knobPos || knobFromValues();
    const { dx, dy, toCorner, reach } = armLine(name, kx, ky);
    const along = (x - kx) * dx + (y - ky) * dy;
    const amp = ARM_KEYS[name].amp;
    emit({ [amp]: linearVal(ranges[amp], (along - toCorner) / Math.max(1e-6, reach - toCorner)) });
  }

  function moveFreq(name, x, y) {
    const arm = name === 'freqX' ? 'armX' : 'armY';
    const [kx, ky] = knobPos || knobFromValues();
    const [tx, ty] = armTip(arm, kx, ky);
    const freq = ARM_KEYS[arm].freq;
    emit({ [freq]: linearVal(ranges[freq], (Math.hypot(x - tx, y - ty) - FREQ_MIN_R) / (FREQ_MAX_R - FREQ_MIN_R)) });
  }

  function moveRing(x, y) {
    const dx = x - c;
    const dy = y - c;
    const angle = (Math.atan2(dx, -dy) + TAU) % TAU;
    emit({
      f3: spokeVal(ranges.f3, portionOfAngle(angle)),
      a3: linearVal(ranges.a3, (Math.hypot(dx, dy) - RING_MIN) / (RING_MAX - RING_MIN)),
    });
  }

  function moveHandle(name, x, y) {
    if (name === 'knob') moveKnob(x, y);
    else if (name === 'ring') moveRing(x, y);
    else if (name === 'freqX' || name === 'freqY') moveFreq(name, x, y);
    else moveArm(name, x, y);
  }

  const toSvg = event => {
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    return [point.x, point.y];
  };

  svg.addEventListener('pointerdown', event => {
    const [x, y] = toSvg(event);
    let name = event.target.dataset?.handle;
    if (!name) {
      const distance = Math.hypot(x - c, y - c);
      const inTable = x >= 0 && x <= S && y >= 0 && y <= S;
      if (!inTable && distance > RING_MAX + 20) return;
      name = !inTable && distance > RING_MIN - 6 ? 'ring' : 'knob';
    }
    drag = name;
    if (name === 'knob') knobDirs = currentDirs();
    svg.setPointerCapture(event.pointerId);
    handles[name].focus({ preventScroll: true });
    // Grabbing an existing handle should not jump it; clicking empty space moves the handle there.
    if (!event.target.dataset?.handle || name === 'knob') moveHandle(name, x, y);
    event.preventDefault();
  });
  svg.addEventListener('pointermove', event => {
    if (drag) moveHandle(drag, ...toSvg(event));
  });
  const end = () => {
    drag = null;
    knobPos = null;
    knobDirs = null;
    render();
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);

  const RESETS = {
    knob: ['p1', 'p2'], armX: ['a1'], armY: ['a2'], freqX: ['f1'], freqY: ['f2'], ring: ['f3', 'a3'],
  };
  svg.addEventListener('keydown', event => {
    const name = event.target.dataset?.handle;
    if (!name) return;
    const fine = event.shiftKey ? 5 : 1;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
    if (event.key === 'Home') {
      event.preventDefault();
      emit(Object.fromEntries(RESETS[name].map(key => [key, ranges[key].def])));
      return;
    }
    if (!dir) return;
    event.preventDefault();
    const nudge = (key, amount) => snap(ranges[key], values[key] + amount * ranges[key].step * fine * 2);
    const sign = dir[0] || dir[1];
    if (name === 'knob') {
      const [x, y] = knobFromValues();
      moveKnob(x + dir[0] * 3 * fine, y - dir[1] * 3 * fine);
      knobPos = null;
      render();
    } else if (name === 'armX') emit({ a1: nudge('a1', sign * 2.5) });
    else if (name === 'armY') emit({ a2: nudge('a2', sign * 2.5) });
    else if (name === 'freqX') emit({ f1: nudge('f1', sign * 2.5) });
    else if (name === 'freqY') emit({ f2: nudge('f2', sign * 2.5) });
    else if (name === 'ring') {
      if (dir[0]) emit({ f3: nudge('f3', dir[0]) });
      else emit({ a3: nudge('a3', dir[1] * 2.5) });
    }
  });

  function sync(next) {
    if (next) {
      for (const key of keys) if (Number.isFinite(next[key])) values[key] = next[key];
    }
    render();
  }

  sync();
  return { sync };
}
