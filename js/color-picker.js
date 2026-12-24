/* Colour picker that replaces the browser's own for an <input type="color">. The input stays in the page, hidden, and
   remains the source of truth: the picker writes its value and fires 'input', so code listening to the input is
   unchanged, and setting the input's value from code (then firing 'input') updates the picker.
   The panel: a saturation/brightness square, a hue strip, a hex field and preset swatches. It floats over the page
   (position: fixed), so the scrolling controls column never clips it. */
import {hexToHsv, hsvToHex, parseHex} from './color.js';

const el = (tag, cls) => {
  const element = document.createElement(tag);
  if (cls) element.className = cls;
  return element;
};
const W = 236;            // panel width, px (matches .cpPop in css/app.css)
let current = null;       // the open picker, if any: only one at a time

document.addEventListener('pointerdown', e => { if (current && !current.wrap.contains(e.target)) current.close(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && current) { const p = current; p.close(); p.btn.focus(); } });
addEventListener('resize', () => current && current.place());
document.addEventListener('scroll', () => current && current.place(), true);

const clamp = v => Math.max(0, Math.min(1, v));

export function enhanceColor(input, { presets = [] } = {}) {
  const wrap = el('div', 'cp'), btn = el('button', 'cpBtn'), sw = el('i', 'cpSw'), txt = el('span', 'cpHex'), pop = el('div', 'cpPop');
  const sv = el('div', 'cpSV'), svKnob = el('i', 'cpKnob'), hue = el('div', 'cpHue'), hueKnob = el('i', 'cpKnob');
  const hex = el('input', 'cpIn'), grid = el('div', 'cpPresets');
  const lab = input.id && document.querySelector(`label[for="${input.id}"]`), name = lab ? lab.textContent : 'Colour';

  btn.type = 'button'; btn.id = 'cpb_' + input.id;
  btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
  if (lab) { lab.id = lab.id || 'lbl_' + input.id; lab.htmlFor = btn.id; btn.setAttribute('aria-labelledby', lab.id + ' ' + btn.id); }
  sw.setAttribute('aria-hidden', 'true'); btn.append(sw, txt);

  pop.hidden = true; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', name + ' colour');
  sv.tabIndex = 0; sv.setAttribute('role', 'slider'); sv.setAttribute('aria-label', 'Saturation and brightness'); sv.append(svKnob);
  hue.tabIndex = 0; hue.setAttribute('role', 'slider'); hue.setAttribute('aria-label', 'Hue');
  hue.setAttribute('aria-valuemin', '0'); hue.setAttribute('aria-valuemax', '360'); hue.append(hueKnob);
  hex.type = 'text'; hex.spellcheck = false; hex.autocomplete = 'off'; hex.maxLength = 7; hex.setAttribute('aria-label', name + ' hex code');
  presets.forEach(preset => {
    const b = el('button', 'cpPre');
    b.type = 'button';
    b.style.background = preset.value;
    b.title = `${preset.name} (${preset.value})`;
    b.setAttribute('aria-label', `Use ${preset.name} (${preset.value})`);
    b.addEventListener('click', () => setHex(preset.value));
    grid.append(b);
  });
  pop.append(sv, hue, hex, grid);
  input.parentNode.insertBefore(wrap, input);
  wrap.append(btn, pop, input);
  input.classList.add('cpNative'); input.tabIndex = -1; input.setAttribute('aria-hidden', 'true');

  let h = 0, s = 0, v = 0, own = false;   // own: the 'input' event being fired comes from the picker itself

  function paint() {
    const c = input.value;
    sw.style.background = c; txt.textContent = c;
    sv.style.setProperty('--h', h);
    svKnob.style.left = s * 100 + '%'; svKnob.style.top = (1 - v) * 100 + '%';
    hueKnob.style.left = h / 360 * 100 + '%';
    if (document.activeElement !== hex) hex.value = c;
    sv.setAttribute('aria-valuetext', `saturation ${Math.round(s * 100)}%, brightness ${Math.round(v * 100)}%`);
    hue.setAttribute('aria-valuenow', String(Math.round(h)));
  }
  function fromInput() {   // read the input's value; a grey has no hue, so keep the current one
    const [H, S, V] = hexToHsv(input.value);
    if (S > 0 && V > 0) h = H;
    s = S; v = V; paint();
  }
  function write(c) {
    if (c !== input.value) { input.value = c; own = true; input.dispatchEvent(new Event('input', {bubbles: true})); own = false; }
    paint();
  }
  const emit = () => write(hsvToHex(h, s, v));
  function setHex(c) { write(c); fromInput(); }

  // pointer: press anywhere on the square or the strip and drag
  const rel = (box, e) => { const r = box.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)]; };
  const draggable = (box, fn) => box.addEventListener('pointerdown', e => {
    e.preventDefault(); box.focus(); box.setPointerCapture(e.pointerId); fn(e);
    const move = ev => fn(ev), up = () => { box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', up); box.removeEventListener('pointercancel', up); };
    box.addEventListener('pointermove', move); box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  });
  draggable(sv, e => { const [x, y] = rel(sv, e); s = x; v = 1 - y; emit(); });
  draggable(hue, e => { h = Math.min(359.99, rel(hue, e)[0] * 360); emit(); });

  // keyboard: arrows on the square and the strip (Shift for bigger steps); the hex field applies valid codes as typed
  sv.addEventListener('keydown', e => {
    const d = e.shiftKey ? .1 : .02, k = {ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d]}[e.key];
    if (!k) return; e.preventDefault(); s = clamp(s + k[0]); v = clamp(v + k[1]); emit();
  });
  hue.addEventListener('keydown', e => {
    const d = e.shiftKey ? 30 : 5, k = {ArrowLeft: -d, ArrowDown: -d, ArrowRight: d, ArrowUp: d}[e.key];
    if (k === undefined) return; e.preventDefault(); h = (h + k + 360) % 360; emit();
  });
  hex.addEventListener('input', () => { const c = parseHex(hex.value); if (c && hex.value.replace('#', '').length === 6) setHex(c); });
  hex.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const c = parseHex(hex.value); if (c) setHex(c); else hex.value = input.value; } });
  hex.addEventListener('blur', () => { const c = parseHex(hex.value); if (c) setHex(c); else hex.value = input.value; });

  input.addEventListener('input', () => { if (!own) fromInput(); });   // value set from code

  const api = {
    wrap, btn,
    place() {   // below the button, or above when there is no room; kept inside the window
      const r = btn.getBoundingClientRect(), ph = pop.offsetHeight;
      const left = Math.max(8, Math.min(innerWidth - W - 8, r.left));
      const top = r.bottom + 4 + ph > innerHeight - 8 && r.top - 4 - ph > 8 ? r.top - 4 - ph : r.bottom + 4;
      pop.style.left = left + 'px'; pop.style.top = top + 'px';
    },
    open() {
      if (current) current.close();
      fromInput(); pop.hidden = false; btn.setAttribute('aria-expanded', 'true'); current = api; api.place();
    },
    close() { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (current === api) current = null; },
  };
  btn.addEventListener('click', () => pop.hidden ? api.open() : api.close());
  wrap.addEventListener('focusout', e => { if (!pop.hidden && e.relatedTarget && !wrap.contains(e.relatedTarget)) api.close(); });
  fromInput();
  return api;
}
