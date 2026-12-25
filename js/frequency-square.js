const NS = 'http://www.w3.org/2000/svg';
const S = 180;
const c = S / 2;

const el = (tag, cls) => {
  const element = document.createElement(tag);
  if (cls) element.className = cls;
  return element;
};
const clamp = value => Math.max(0, Math.min(S, value));

// The centre is the default; each edge represents a minimum or maximum.
export function spokeOf(param, value) {
  const portion = value <= param.def
    ? (param.def > param.min ? .5 * (value - param.min) / (param.def - param.min) : 0)
    : (param.max > param.def ? .5 + .5 * (value - param.def) / (param.max - param.def) : 1);
  return Math.max(0, Math.min(1, portion));
}

export function spokeVal(param, portion) {
  const value = portion <= .5
    ? param.min + (param.def - param.min) * portion / .5
    : param.def + (param.max - param.def) * (portion - .5) / .5;
  const decimals = (String(param.step).split('.')[1] || '').length;
  return Math.max(param.min, Math.min(param.max, +(Math.round(value / param.step) * param.step).toFixed(decimals)));
}

/* Two-parameter square: X runs left to right, Y runs bottom to top. */
export function makeSquare(box, params, onChange) {
  const [px, py] = params;
  const decimals = params.map(param => (String(param.step).split('.')[1] || '').length);
  const txtOf = (index, value) => `${params[index].short || params[index].label.split(' ')[0]} ${value.toFixed(decimals[index])}`;
  const labelWidth = Math.max(...[py.min, py.max, py.def].map(value => txtOf(1, value).length)) * 6.7;
  const svg = document.createElementNS(NS, 'svg');
  const mk = (tag, cls, attributes = {}) => {
    const element = document.createElementNS(NS, tag);
    if (cls) element.setAttribute('class', cls);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    svg.append(element);
    return element;
  };

  svg.setAttribute('viewBox', [-labelWidth - 14, -6, S + labelWidth + 20, S + 32].map(value => value.toFixed(1)).join(' '));
  svg.setAttribute('class', 'pad');
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('role', 'group');
  mk('rect', 'tri', { x: 0, y: 0, width: S, height: S });
  mk('line', 'med', { x1: c, y1: 0, x2: c, y2: S });
  mk('line', 'med', { x1: 0, y1: c, x2: S, y2: c });
  mk('path', 'ctr', { d: `M${c - 4} ${c}h8M${c} ${c - 4}v8` });
  const guides = [mk('line', 'guide'), mk('line', 'guide')];
  const feet = [mk('circle', 'foot', { r: 2.5 }), mk('circle', 'foot', { r: 2.5 })];
  const knob = mk('circle', 'knob', { r: 7 });
  const labels = [
    mk('text', null, { x: c, y: S + 20, 'text-anchor': 'middle' }),
    mk('text', null, { x: -10, y: c + 4, 'text-anchor': 'end' }),
  ];
  const wrap = el('div', 'padWrap');
  wrap.append(svg);
  box.append(wrap);

  let values = params.map(param => param.def);
  let pos = [c, c];
  let drag = false;

  function render() {
    const [x, y] = pos;
    knob.setAttribute('cx', x);
    knob.setAttribute('cy', y);
    feet[0].setAttribute('cx', x);
    feet[0].setAttribute('cy', S);
    feet[1].setAttribute('cx', 0);
    feet[1].setAttribute('cy', y);
    [[x, S], [0, y]].forEach(([fx, fy], index) => {
      const guide = guides[index];
      guide.setAttribute('x1', x);
      guide.setAttribute('y1', y);
      guide.setAttribute('x2', fx);
      guide.setAttribute('y2', fy);
    });
    const text = params.map((param, index) => txtOf(index, values[index]));
    labels.forEach((label, index) => { label.textContent = text[index]; });
    svg.setAttribute('aria-label', `Frequency square: ${text.join(', ')}. Drag the point or use the arrow keys; Home returns to the defaults.`);
  }

  function sync(nextValues) {
    if (nextValues) {
      values = params.map((param, index) => Number.isFinite(nextValues[param.k]) ? nextValues[param.k] : values[index]);
    }
    if (!drag) pos = [spokeOf(px, values[0]) * S, (1 - spokeOf(py, values[1])) * S];
    render();
  }

  function moveTo(x, y) {
    pos = [clamp(x), clamp(y)];
    values = [spokeVal(px, pos[0] / S), spokeVal(py, 1 - pos[1] / S)];
    onChange(values);
    render();
  }

  const toSvg = event => {
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    return [point.x, point.y];
  };
  svg.addEventListener('pointerdown', event => {
    drag = true;
    svg.setPointerCapture(event.pointerId);
    svg.focus({ preventScroll: true });
    moveTo(...toSvg(event));
    event.preventDefault();
  });
  svg.addEventListener('pointermove', event => { if (drag) moveTo(...toSvg(event)); });
  const end = () => { drag = false; };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  svg.addEventListener('keydown', event => {
    if (event.key === 'Home') {
      event.preventDefault();
      moveTo(c, c);
      return;
    }
    const step = event.shiftKey ? 12 : 3;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!delta) return;
    event.preventDefault();
    moveTo(pos[0] + delta[0], pos[1] + delta[1]);
  });

  sync();
  return { sync };
}
