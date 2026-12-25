import { spokeOf, spokeVal } from './frequency-square.js';

const NS = 'http://www.w3.org/2000/svg';
const S = 180;
const c = S / 2;
const RING_MIN = 136;
const RING_MAX = 162;
const ARM_MIN = 14;
const AXIS_END = RING_MAX + 14;
const DIAG = Math.SQRT1_2;
// Each arm runs from the pen through a bottom corner of the square, out past the ring.
const ARM_CORNER = { armX: [0, S], armY: [S, S] };
// Used only when the pen sits exactly on its corner.
const ARM_FALLBACK = { armX: [-DIAG, DIAG], armY: [DIAG, DIAG] };
const GAP = Math.PI / 18;
const TAU = Math.PI * 2;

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
 * Square: knob position sets the lateral frequencies (f1 horizontal, f2 vertical).
 * Arms: from the knob through the bottom corners, out past the ring, like the two lateral
 * pendulums' arms. The rod's length along that line sets the amplitudes (a1, a2).
 * Ring: the rotary pendulum; the bob's angle sets f3, the ring radius sets a3.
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
  const pad = AXIS_END + 2;
  svg.setAttribute('viewBox', `${c - pad} ${c - pad} ${pad * 2} ${pad * 2}`);
  svg.setAttribute('class', 'pad rig');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', 'Pendulum rig');

  mk('circle', 'ringTrack', { cx: c, cy: c, r: (RING_MIN + RING_MAX) / 2, 'stroke-width': RING_MAX - RING_MIN });
  mk('line', 'med', { x1: c, y1: c - RING_MIN + 2, x2: c, y2: c - RING_MAX - 2 });
  const defTick = mk('line', 'ctr');
  const ring = mk('circle', 'ring', { cx: c, cy: c });
  const spoke = mk('line', 'guide');
  mk('rect', 'tri', { x: 0, y: 0, width: S, height: S });
  const axes = {};
  for (const name of Object.keys(ARM_CORNER)) {
    const label = mk('text', 'axisLabel', { 'text-anchor': 'middle' });
    label.textContent = name === 'armX' ? 'X' : 'Y';
    axes[name] = { line: mk('line', 'med'), label };
  }
  mk('path', 'ctr', { d: `M${c - 4} ${c}h8M${c} ${c - 4}v8` });
  const rodX = mk('line', 'rod');
  const rodY = mk('line', 'rod');
  const handles = {
    ring: mk('circle', 'bob ringBob', { r: 7, tabindex: 0 }),
    armX: mk('circle', 'bob', { r: 5.5, tabindex: 0 }),
    armY: mk('circle', 'bob', { r: 5.5, tabindex: 0 }),
  };
  handles.knob = mk('circle', 'knob', { r: 7, tabindex: 0 });
  // Keep tab order: knob, arms, ring.
  svg.append(handles.knob, handles.armX, handles.armY, handles.ring);
  svg.insertBefore(rodX, handles.knob);
  svg.insertBefore(rodY, handles.knob);
  for (const [name, handle] of Object.entries(handles)) handle.dataset.handle = name;

  const readout = document.createElement('p');
  readout.className = 'rigReadout';
  const wrap = document.createElement('div');
  wrap.className = 'padWrap';
  wrap.append(svg, readout);
  box.append(wrap);

  const keys = ['f1', 'f2', 'f3', 'a1', 'a2', 'a3'];
  let values = Object.fromEntries(keys.map(key => [key, ranges[key].def]));
  let knobPos = null;
  let drag = null;

  const angleOf = portion => GAP + portion * (TAU - GAP * 2);
  const portionOfAngle = angle => clamp((angle - GAP) / (TAU - GAP * 2), 0, 1);
  const polar = (radius, angle) => [c + radius * Math.sin(angle), c - radius * Math.cos(angle)];
  const knobFromValues = () => [spokeOf(ranges.f1, values.f1) * S, (1 - spokeOf(ranges.f2, values.f2)) * S];
  // Line from the pen through the arm's corner, ending where it leaves a circle of AXIS_END.
  const armLine = (name, x, y) => {
    const [cx, cy] = ARM_CORNER[name];
    const distance = Math.hypot(cx - x, cy - y);
    const [dx, dy] = distance > 1e-6 ? [(cx - x) / distance, (cy - y) / distance] : ARM_FALLBACK[name];
    const mx = x - c;
    const my = y - c;
    const b = dx * mx + dy * my;
    const reach = -b + Math.sqrt(Math.max(0, b * b - (mx * mx + my * my - AXIS_END * AXIS_END)));
    return { dx, dy, reach, end: [x + dx * reach, y + dy * reach] };
  };
  const armTip = (name, x, y) => {
    const { dx, dy, reach } = armLine(name, x, y);
    const param = name === 'armX' ? ranges.a1 : ranges.a2;
    const value = name === 'armX' ? values.a1 : values.a2;
    const length = ARM_MIN + linearOf(param, value) * (reach - ARM_MIN);
    return [x + dx * length, y + dy * length];
  };
  const ringRadius = () => RING_MIN + linearOf(ranges.a3, values.a3) * (RING_MAX - RING_MIN);
  const fmt = key => values[key].toFixed(decimalsOf(ranges[key]));

  const set = (attributes, element) => {
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  };

  function render() {
    const [x, y] = knobPos || knobFromValues();
    const [xTipX, xTipY] = armTip('armX', x, y);
    const [yTipX, yTipY] = armTip('armY', x, y);
    set({ cx: x, cy: y }, handles.knob);
    set({ x1: x, y1: y, x2: xTipX, y2: xTipY }, rodX);
    set({ x1: x, y1: y, x2: yTipX, y2: yTipY }, rodY);
    set({ cx: xTipX, cy: xTipY }, handles.armX);
    set({ cx: yTipX, cy: yTipY }, handles.armY);
    for (const [name, axis] of Object.entries(axes)) {
      const { dx, dy, end: [ex, ey] } = armLine(name, x, y);
      set({ x1: x, y1: y, x2: ex, y2: ey }, axis.line);
      set({ x: ex - dx * 12 + Math.sign(dx) * 8, y: ey - dy * 12 + 3.5 }, axis.label);
    }

    const radius = ringRadius();
    const angle = angleOf(spokeOf(ranges.f3, values.f3));
    const [bx, by] = polar(radius, angle);
    set({ r: radius }, ring);
    set({ cx: bx, cy: by }, handles.ring);
    set({ x1: c, y1: c, x2: bx, y2: by }, spoke);
    const defAngle = angleOf(.5);
    const [t1x, t1y] = polar(RING_MIN - 3, defAngle);
    const [t2x, t2y] = polar(RING_MAX + 3, defAngle);
    set({ x1: t1x, y1: t1y, x2: t2x, y2: t2y }, defTick);

    readout.textContent = `X f ${fmt('f1')} a ${fmt('a1')} · Y f ${fmt('f2')} a ${fmt('a2')} · Rotary f ${fmt('f3')} a ${fmt('a3')}`;
    handles.knob.setAttribute('aria-label', `Lateral frequencies: X ${fmt('f1')}, Y ${fmt('f2')}. Arrow keys move, Home resets.`);
    handles.armX.setAttribute('aria-label', `X amplitude ${fmt('a1')}. Up or right lengthens, down or left shortens, Home resets.`);
    handles.armY.setAttribute('aria-label', `Y amplitude ${fmt('a2')}. Up or right lengthens, down or left shortens, Home resets.`);
    handles.ring.setAttribute('aria-label', `Rotary frequency ${fmt('f3')}, amplitude ${fmt('a3')}. Left and right change frequency, up and down change amplitude, Home resets.`);
  }

  function emit(changed) {
    Object.assign(values, changed);
    onChange({ ...values });
    render();
  }

  function moveKnob(x, y) {
    knobPos = [clamp(x, 0, S), clamp(y, 0, S)];
    emit({ f1: spokeVal(ranges.f1, knobPos[0] / S), f2: spokeVal(ranges.f2, 1 - knobPos[1] / S) });
  }

  function moveArm(axis, x, y) {
    const [kx, ky] = knobPos || knobFromValues();
    const { dx, dy, reach } = armLine(axis, kx, ky);
    const portion = ((x - kx) * dx + (y - ky) * dy - ARM_MIN) / (reach - ARM_MIN);
    if (axis === 'armX') emit({ a1: linearVal(ranges.a1, portion) });
    else emit({ a2: linearVal(ranges.a2, portion) });
  }

  function moveRing(x, y) {
    const dx = x - c;
    const dy = y - c;
    const angle = (Math.atan2(dx, -dy) + TAU) % TAU;
    let portion = portionOfAngle(angle);
    const current = spokeOf(ranges.f3, values.f3);
    // Crossing the gap at the top would jump between min and max: stay on the near end.
    if (Math.abs(portion - current) > .5) portion = current > .5 ? 1 : 0;
    const radius = Math.hypot(dx, dy);
    emit({
      f3: spokeVal(ranges.f3, portion),
      a3: linearVal(ranges.a3, (radius - RING_MIN) / (RING_MAX - RING_MIN)),
    });
  }

  function moveHandle(name, x, y) {
    if (name === 'knob') moveKnob(x, y);
    else if (name === 'ring') moveRing(x, y);
    else moveArm(name, x, y);
  }

  const toSvg = event => {
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    return [point.x, point.y];
  };

  svg.addEventListener('pointerdown', event => {
    const [x, y] = toSvg(event);
    let name = event.target.dataset?.handle;
    if (!name) name = Math.hypot(x - c, y - c) > RING_MIN - 6 && !(x >= 0 && x <= S && y >= 0 && y <= S) ? 'ring' : 'knob';
    drag = name;
    svg.setPointerCapture(event.pointerId);
    handles[name].focus({ preventScroll: true });
    // Grabbing an existing bob should not jump it; clicking empty space moves the handle there.
    if (!event.target.dataset?.handle || name === 'knob') moveHandle(name, x, y);
    event.preventDefault();
  });
  svg.addEventListener('pointermove', event => {
    if (drag) moveHandle(drag, ...toSvg(event));
  });
  const end = () => {
    drag = null;
    knobPos = null;
    render();
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);

  svg.addEventListener('keydown', event => {
    const name = event.target.dataset?.handle;
    if (!name) return;
    const fine = event.shiftKey ? 5 : 1;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
    if (event.key === 'Home') {
      event.preventDefault();
      const reset = {
        knob: ['f1', 'f2'], armX: ['a1'], armY: ['a2'], ring: ['f3', 'a3'],
      }[name];
      emit(Object.fromEntries(reset.map(key => [key, ranges[key].def])));
      return;
    }
    if (!dir) return;
    event.preventDefault();
    const nudge = (key, amount) => snap(ranges[key], values[key] + amount * ranges[key].step * fine * 2);
    if (name === 'knob') {
      const [x, y] = knobFromValues();
      moveKnob(x + dir[0] * 3 * fine, y - dir[1] * 3 * fine);
      knobPos = null;
      render();
    } else if (name === 'armX') emit({ a1: nudge('a1', (dir[0] || dir[1]) * 2.5) });
    else if (name === 'armY') emit({ a2: nudge('a2', (dir[0] || dir[1]) * 2.5) });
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
