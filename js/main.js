import { enhanceColor } from './color-picker.js';
import { makeSquare } from './frequency-square.js';
import { hexRgb, mixHex } from './color.js';
import {
  DEFAULT_PARAMS,
  PAPERS,
  generateHarmonograph,
  fitPath,
  pathLength,
  toSvg,
} from './harmonograph.js';

const $ = id => document.getElementById(id);
const controlIds = ['fx', 'fy', 'damping', 'phase', 'duration', 'points'];
const THEME_COLORS = {
  dark: { lineColor: '#a8dcff', bgColor: '#0e1114' },
  light: { lineColor: '#172554', bgColor: '#f4f7fa' },
};
const state = {
  params: { ...DEFAULT_PARAMS },
  paper: 'a4p',
  pagePoints: [],
  ...THEME_COLORS.dark,
};
let frame = 0;
let frequencySquare = null;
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

function applyColors() {
  const bg = state.bgColor;
  const fg = state.lineColor;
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
  applyTheme(theme);
  syncColorControls();
  applyColors();
  $('themeToggle').addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    Object.assign(state, THEME_COLORS[theme]);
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
  return Object.fromEntries(controlIds.map(id => {
    const value = Number($(id).value);
    return [id, Number.isFinite(value) ? value : DEFAULT_PARAMS[id]];
  }));
}

function syncControls() {
  for (const id of controlIds) {
    $(id).value = state.params[id];
    const output = $(`${id}Value`);
    if (output) output.textContent = id === 'points' ? String(state.params[id]) : Number(state.params[id]).toFixed(3);
  }
}

function regenerate() {
  state.params = readParams();
  syncControls();
  const paper = PAPERS[state.paper];
  const points = generateHarmonograph(state.params);
  state.pagePoints = fitPath(points, paper.width, paper.height);
  updateStats();
  if (frequencySquare) frequencySquare.sync(state.params);
  draw();
}

function scheduleRegenerate() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(regenerate);
}

function updateStats() {
  const paper = PAPERS[state.paper];
  const length = pathLength(state.pagePoints);
  $('paperLabel').textContent = paper.name;
  $('stats').textContent = `${state.pagePoints.length.toLocaleString()} points · ${(length / 1000).toFixed(2)} m of line`;
}

function themeColors() {
  return {
    bg: state.bgColor,
    ink: state.lineColor,
    line: mixHex(state.lineColor, state.bgColor, .2),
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

  if (!state.pagePoints.length) return;
  context.beginPath();
  state.pagePoints.forEach(([x, y], index) => {
    const screenX = offsetX + x * scale;
    const screenY = offsetY + y * scale;
    if (index === 0) context.moveTo(screenX, screenY);
    else context.lineTo(screenX, screenY);
  });
  context.strokeStyle = colors.ink;
  context.lineWidth = 1.2;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.stroke();
}

function randomize() {
  const random = (min, max) => min + Math.random() * (max - min);
  state.params = {
    ...readParams(),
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
  const blob = new Blob([toSvg(state.pagePoints, paper.width, paper.height, colors.bg, colors.ink)], { type: 'image/svg+xml' });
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

function showFrequencyView(view) {
  const square = view === 'square';
  $('frequencySliders').hidden = square;
  $('frequencySquarePanel').hidden = !square;
  for (const [id, name] of [['frequencyTabSliders', 'sliders'], ['frequencyTabSquare', 'square']]) {
    const selected = name === view;
    $(id).setAttribute('aria-selected', String(selected));
    $(id).tabIndex = selected ? 0 : -1;
  }
  if (square && frequencySquare) frequencySquare.sync(state.params);
}

function wire() {
  for (const [id, view] of [['frequencyTabSliders', 'sliders'], ['frequencyTabSquare', 'square']]) {
    $(id).addEventListener('click', () => showFrequencyView(view));
    $(id).addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const next = view === 'sliders' ? 'square' : 'sliders';
      showFrequencyView(next);
      $(next === 'square' ? 'frequencyTabSquare' : 'frequencyTabSliders').focus();
    });
  }
  showFrequencyView('sliders');
  for (const id of controlIds) {
    $(id).addEventListener('input', scheduleRegenerate);
  }
  $('paper').addEventListener('change', event => {
    state.paper = event.target.value;
    regenerate();
  });
  $('lineColor').addEventListener('input', event => {
    state.lineColor = event.target.value;
    applyColors();
  });
  $('bgColor').addEventListener('input', event => {
    state.bgColor = event.target.value;
    applyColors();
  });
  $('randomize').addEventListener('click', randomize);
  $('export').addEventListener('click', exportSvg);
  new ResizeObserver(draw).observe($('canvasWrap'));
}

enhanceColor($('lineColor'));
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
wire();
regenerate();
