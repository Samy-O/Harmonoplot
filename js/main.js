import { enhanceColor } from './color-picker.js';
import { makeSquare } from './frequency-square.js';
import { makeRig } from './pendulum-rig.js';
import { COLOR_PRESETS, hexRgb, mixHex } from './color.js';
import {
  DEFAULT_PARAMS,
  PAPERS,
  generateHarmonograph,
  fitPath,
  pathLength,
  toSvgLayers,
} from './harmonograph.js';

const $ = id => document.getElementById(id);
const tripleIds = ['f1', 'f2', 'f3', 'p1', 'p2', 'p3', 'a1', 'a2', 'a3'];
const controlIds = ['fx', 'fy', 'damping', 'phase', 'duration', 'points', ...tripleIds];
const THEME_COLORS = {
  dark: { lineColor: '#a8dcff', bgColor: '#0e1114' },
  light: { lineColor: '#172554', bgColor: '#f4f7fa' },
};
const DEFAULT_UI_COLOR = '#d3d3d3';
const LIGHT_BACKGROUND_UI_COLOR = '#172554';
const state = {
  harmonographs: [{ params: { ...DEFAULT_PARAMS }, pagePoints: [], color: THEME_COLORS.dark.lineColor }],
  selected: 0,
  params: { ...DEFAULT_PARAMS },
  paper: 'a4p',
  ...THEME_COLORS.dark,
};
let frame = 0;
let frequencySquare = null;
let pendulumRig = null;
const themeKey = 'harmonograph-theme';
function savedTheme() {
  try {
    return localStorage.getItem(themeKey);
  } catch {
    return null;
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const toggle = $('themeToggle');
  toggle.textContent = theme === 'dark' ? 'Light' : 'Dark';
  toggle.setAttribute('aria-pressed', String(theme === 'dark'));
  toggle.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`);
}

function uiColorForBackground(bg) {
  const luminance = hexRgb(bg).reduce((sum, value) => sum + value, 0) / 3;
  return luminance < 128 ? DEFAULT_UI_COLOR : LIGHT_BACKGROUND_UI_COLOR;
}

function applyColors() {
  const bg = state.bgColor;
  const fg = uiColorForBackground(bg);
  const styles = document.documentElement.style;
  const luminance = hexRgb(bg).reduce((sum, value) => sum + value, 0) / 3;
  styles.setProperty('--bg', bg);
  styles.setProperty('--panel', bg);
  styles.setProperty('--stage', bg);
  styles.setProperty('--field', bg);
  styles.setProperty('--ink', fg);
  styles.setProperty('--accent', fg);
  styles.setProperty('--accent-ink', bg);
  styles.setProperty('--muted', mixHex(fg, bg, .62));
  styles.setProperty('--line', mixHex(fg, bg, .2));
  styles.setProperty('color-scheme', luminance < 128 ? 'dark' : 'light');
  renderHarmonographBoxes();
  draw();
}

function syncColorControls() {
  for (const id of ['lineColor', 'bgColor']) {
    const input = $(id);
    if (input.value !== state[id]) {
      input.value = state[id];
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
}

function initTheme() {
  const saved = savedTheme();
  const theme = THEME_COLORS[saved] ? saved : 'dark';
  Object.assign(state, THEME_COLORS[theme]);
  state.harmonographs[state.selected].color = state.lineColor;
  applyTheme(theme);
  syncColorControls();
  applyColors();
  $('themeToggle').addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    Object.assign(state, THEME_COLORS[theme]);
    state.harmonographs[state.selected].color = state.lineColor;
    applyTheme(theme);
    syncColorControls();
    applyColors();
    try {
      localStorage.setItem(themeKey, theme);
    } catch {
      // The toggle still works when storage is unavailable.
    }
  });
}

function readParams() {
  const params = Object.fromEntries(controlIds.map(id => {
    const value = Number($(id).value);
    return [id, Number.isFinite(value) ? value : DEFAULT_PARAMS[id]];
  }));
  params.systemp = $('systemp').value || DEFAULT_PARAMS.systemp;
  return params;
}

function applySystemView() {
  const triple = $('systemp').value === 'triple';
  $('simpleFrequency').hidden = triple;
  $('phaseControl').hidden = triple;
  $('tripleControls').hidden = !triple;
}

function syncControls() {
  $('systemp').value = state.params.systemp || DEFAULT_PARAMS.systemp;
  applySystemView();
  for (const id of controlIds) {
    $(id).value = state.params[id];
    const output = $(`${id}Value`);
    if (output) output.textContent = id === 'points' ? String(state.params[id]) : Number(state.params[id]).toFixed(3);
  }
}

function renderHarmonographBoxes() {
  const list = $('harmonographList');
  const plus = $('addHarmonograph');
  const boxes = state.harmonographs.map((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'harmonographBox';
    button.textContent = String(index + 1);
    button.setAttribute('aria-label', `Edit harmonograph ${index + 1}`);
    button.setAttribute('aria-pressed', String(index === state.selected));
    if (item.color) {
      button.style.background = item.color;
      button.style.color = uiColorForBackground(item.color);
      button.style.borderColor = item.color;
    }
    button.addEventListener('click', () => selectHarmonograph(index));
    return button;
  });
  $('deleteHarmonograph').disabled = state.harmonographs.length === 1;
  list.replaceChildren(...boxes, plus);
}

function selectHarmonograph(index) {
  if (index === state.selected) return;
  state.harmonographs[state.selected].params = readParams();
  state.selected = index;
  state.params = state.harmonographs[index].params;
  state.lineColor = state.harmonographs[index].color;
  syncControls();
  syncColorControls();
  renderHarmonographBoxes();
  applyColors();
  regenerate();
}

function addHarmonograph() {
  state.harmonographs[state.selected].params = readParams();
  const params = { ...state.harmonographs[state.selected].params };
  const color = COLOR_PRESETS[(state.harmonographs.length - 1) % COLOR_PRESETS.length].value;
  state.harmonographs.push({ params, pagePoints: [], color });
  state.selected = state.harmonographs.length - 1;
  state.params = params;
  state.lineColor = color;
  syncControls();
  syncColorControls();
  renderHarmonographBoxes();
  applyColors();
  regenerate();
}

function duplicateHarmonograph() {
  const current = state.harmonographs[state.selected];
  current.params = readParams();
  const duplicate = {
    params: { ...current.params },
    pagePoints: [],
    color: current.color || state.lineColor,
  };
  state.harmonographs.splice(state.selected + 1, 0, duplicate);
  state.selected += 1;
  state.params = duplicate.params;
  state.lineColor = duplicate.color;
  syncControls();
  syncColorControls();
  renderHarmonographBoxes();
  applyColors();
  regenerate();
}

function deleteHarmonograph() {
  if (state.harmonographs.length === 1) return;
  cancelAnimationFrame(frame);
  state.harmonographs.splice(state.selected, 1);
  state.selected = Math.min(state.selected, state.harmonographs.length - 1);
  const selected = state.harmonographs[state.selected];
  state.params = selected.params;
  state.lineColor = selected.color;
  syncControls();
  syncColorControls();
  renderHarmonographBoxes();
  applyColors();
  regenerate();
}

function regenerate() {
  const selected = state.harmonographs[state.selected];
  selected.params = readParams();
  state.params = selected.params;
  syncControls();
  const paper = PAPERS[state.paper];
  for (const item of state.harmonographs) {
    const points = generateHarmonograph(item.params);
    item.pagePoints = fitPath(points, paper.width, paper.height);
  }
  updateStats();
  if (frequencySquare) frequencySquare.sync(state.params);
  if (pendulumRig) pendulumRig.sync(state.params);
  draw();
}

function scheduleRegenerate() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(regenerate);
}

function updateStats() {
  const paper = PAPERS[state.paper];
  const points = state.harmonographs.reduce((total, item) => total + item.pagePoints.length, 0);
  const length = state.harmonographs.reduce((total, item) => total + pathLength(item.pagePoints), 0);
  $('paperLabel').textContent = paper.name;
  $('stats').textContent = `${points.toLocaleString()} points · ${(length / 1000).toFixed(2)} m of line`;
}

function themeColors() {
  const ink = uiColorForBackground(state.bgColor);
  return {
    bg: state.bgColor,
    ink,
    line: mixHex(ink, state.bgColor, .2),
  };
}

function draw() {
  const canvas = $('preview');
  const wrap = $('canvasWrap');
  const rect = wrap.getBoundingClientRect();
  const width = Math.max(1, rect.width);
  const height = Math.max(1, rect.height);
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);

  const context = canvas.getContext('2d');
  const colors = themeColors();
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);

  const paper = PAPERS[state.paper];
  const padding = 24;
  const scale = Math.max(0, Math.min((width - padding * 2) / paper.width, (height - padding * 2) / paper.height));
  const offsetX = (width - paper.width * scale) / 2;
  const offsetY = (height - paper.height * scale) / 2;
  const paperWidth = paper.width * scale;
  const paperHeight = paper.height * scale;

  context.fillStyle = colors.bg;
  context.fillRect(offsetX, offsetY, paperWidth, paperHeight);
  context.strokeStyle = colors.line;
  context.lineWidth = 1;
  context.strokeRect(offsetX, offsetY, paperWidth, paperHeight);

  context.lineWidth = 1.2;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  for (const item of state.harmonographs) {
    if (!item.pagePoints.length) continue;
    context.strokeStyle = item.color || colors.ink;
    context.beginPath();
    item.pagePoints.forEach(([x, y], index) => {
      const screenX = offsetX + x * scale;
      const screenY = offsetY + y * scale;
      if (index === 0) context.moveTo(screenX, screenY);
      else context.lineTo(screenX, screenY);
    });
    context.stroke();
  }
}

function randomize() {
  const random = (min, max) => min + Math.random() * (max - min);
  const params = readParams();
  state.params = params.systemp === 'triple'
    ? {
      ...params,
      f1: random(0.5, 4),
      f2: random(0.5, 4),
      f3: random(0.5, 4),
      p1: random(0, Math.PI * 2),
      p2: random(0, Math.PI * 2),
      p3: random(0, Math.PI * 2),
      a1: random(0.5, 1.5),
      a2: random(0.5, 1.5),
      a3: random(0.2, 1),
      damping: random(0, 0.05),
      duration: random(30, 70),
    }
    : {
      ...params,
      fx: random(0.5, 3),
      fy: random(0.5, 3),
      damping: random(0, 0.08),
      phase: random(0, Math.PI * 2),
      duration: random(30, 70),
    };
  syncControls();
  regenerate();
}

function exportSvg() {
  const paper = PAPERS[state.paper];
  const colors = themeColors();
  const layers = state.harmonographs.map(item => item.pagePoints);
  const strokes = state.harmonographs.map(item => item.color || colors.ink);
  const blob = new Blob([toSvgLayers(layers, paper.width, paper.height, colors.bg, strokes)], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'harmonograph.svg';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $('status').textContent = 'SVG exported.';
}

const TAB_GROUPS = {
  frequency: {
    tabs: [['frequencyTabSliders', 'sliders'], ['frequencyTabSquare', 'square']],
    panels: { sliders: 'frequencySliders', square: 'frequencySquarePanel' },
    widgets: { square: () => frequencySquare },
  },
  triple: {
    tabs: [['tripleTabRig', 'rig'], ['tripleTabSliders', 'sliders']],
    panels: { rig: 'tripleRigPanel', sliders: 'tripleSliders' },
    widgets: { rig: () => pendulumRig },
  },
};

function showTabView(groupName, view) {
  const group = TAB_GROUPS[groupName];
  for (const [name, panel] of Object.entries(group.panels)) $(panel).hidden = name !== view;
  for (const [id, name] of group.tabs) {
    const selected = name === view;
    $(id).setAttribute('aria-selected', String(selected));
    $(id).tabIndex = selected ? 0 : -1;
  }
  const widget = group.widgets[view]?.();
  if (widget) widget.sync(state.params);
}

function wire() {
  for (const [groupName, group] of Object.entries(TAB_GROUPS)) {
    group.tabs.forEach(([id, view], index) => {
      $(id).addEventListener('click', () => showTabView(groupName, view));
      $(id).addEventListener('keydown', event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const [nextId, next] = group.tabs[(index + 1) % group.tabs.length];
        showTabView(groupName, next);
        $(nextId).focus();
      });
    });
  }
  showTabView('frequency', 'sliders');
  showTabView('triple', 'rig');
  for (const id of controlIds) {
    $(id).addEventListener('input', scheduleRegenerate);
  }
  $('systemp').addEventListener('change', () => {
    applySystemView();
    scheduleRegenerate();
  });
  $('paper').addEventListener('change', event => {
    state.paper = event.target.value;
    regenerate();
  });
  $('lineColor').addEventListener('input', event => {
    state.lineColor = event.target.value;
    state.harmonographs[state.selected].color = state.lineColor;
    applyColors();
  });
  $('bgColor').addEventListener('input', event => {
    state.bgColor = event.target.value;
    applyColors();
  });
  $('addHarmonograph').addEventListener('click', addHarmonograph);
  $('duplicateHarmonograph').addEventListener('click', duplicateHarmonograph);
  $('deleteHarmonograph').addEventListener('click', deleteHarmonograph);
  $('randomize').addEventListener('click', randomize);
  $('export').addEventListener('click', exportSvg);
  new ResizeObserver(draw).observe($('canvasWrap'));
}

enhanceColor($('lineColor'), { presets: COLOR_PRESETS });
enhanceColor($('bgColor'));
initTheme();
syncControls();
frequencySquare = makeSquare($('frequencySquare'), [
  { k: 'fx', label: 'Frequency X', short: 'X', min: 0.2, max: 4, step: 0.01, def: DEFAULT_PARAMS.fx },
  { k: 'fy', label: 'Frequency Y', short: 'Y', min: 0.2, max: 4, step: 0.01, def: DEFAULT_PARAMS.fy },
], values => {
  state.params = { ...readParams(), fx: values[0], fy: values[1] };
  syncControls();
  scheduleRegenerate();
});
const rangeOf = name => {
  const input = $(name);
  return { min: Number(input.min), max: Number(input.max), step: Number(input.step), def: DEFAULT_PARAMS[name] };
};
pendulumRig = makeRig($('pendulumRig'), Object.fromEntries(['f1', 'f2', 'f3', 'a1', 'a2', 'a3', 'p1', 'p2'].map(name => [name, rangeOf(name)])), values => {
  state.params = { ...readParams(), ...values };
  syncControls();
  scheduleRegenerate();
});
wire();
renderHarmonographBoxes();
regenerate();
