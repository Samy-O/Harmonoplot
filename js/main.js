import {
  DEFAULT_PARAMS,
  PRESETS,
  PAPERS,
  generateHarmonograph,
  fitPath,
  pathLength,
  toSvg,
} from './harmonograph.js';

const $ = id => document.getElementById(id);
const controlIds = ['fx', 'fy', 'damping', 'phase', 'duration', 'points'];
const state = {
  params: { ...DEFAULT_PARAMS },
  paper: 'a4p',
  pagePoints: [],
};
let frame = 0;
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
  draw();
}

function initTheme() {
  const saved = savedTheme();
  applyTheme(saved || 'dark');
  $('themeToggle').addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(theme);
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
  const paper = PAPERS[state.paper];
  const points = generateHarmonograph(state.params);
  state.pagePoints = fitPath(points, paper.width, paper.height);
  updateStats();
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
  const styles = getComputedStyle(document.documentElement);
  return {
    bg: styles.getPropertyValue('--bg').trim(),
    ink: styles.getPropertyValue('--ink').trim(),
    line: styles.getPropertyValue('--line').trim(),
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

function setPreset(name) {
  if (!PRESETS[name]) return;
  state.params = { ...PRESETS[name] };
  syncControls();
  regenerate();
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
  $('preset').value = 'custom';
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

function wire() {
  for (const id of controlIds) {
    $(id).addEventListener('input', () => {
      $('preset').value = 'custom';
      scheduleRegenerate();
    });
  }
  $('preset').addEventListener('change', event => setPreset(event.target.value));
  $('paper').addEventListener('change', event => {
    state.paper = event.target.value;
    regenerate();
  });
  $('randomize').addEventListener('click', randomize);
  $('export').addEventListener('click', exportSvg);
  new ResizeObserver(draw).observe($('canvasWrap'));
}

initTheme();
syncControls();
wire();
regenerate();
