import { JUDGE_DEFAULTS } from '/contracts.js';

const $ = (sel) => document.querySelector(sel);
const boot = window.__BOOT__ ?? {};
const form = $('#form');
const baseUrl = $('#baseUrl');
const model = $('#model');
const apiKey = $('#apiKey');
const keyHint = $('#key-hint');
const state = $('#state');

/**
 * 首屏用服务端给的设置填好。
 *
 * Key 那一栏**永远留空** —— 服务端只回掩码，回填进去等于把掩码当 Key 再存一遍，
 * 下次判读就会拿一串「••••」去请求。占位符里显示掩码，让他知道「已经有了」。
 */
function paint(settings) {
  const s = settings ?? {};
  baseUrl.value = s.baseUrl ?? JUDGE_DEFAULTS.baseUrl;
  model.value = s.model ?? JUDGE_DEFAULTS.model;
  apiKey.value = '';
  apiKey.placeholder = s.hasKey ? s.keyMask : '还没填';
  keyHint.textContent = s.hasKey
    ? '已经存了一个 Key（只显示掩码）。要换就整个重填；留空不动它。'
    : '还没填 Key。填了才能让模型判；不填也能用，只是那一步要你自己勾要点。';
}

function say(text, tone) {
  state.textContent = text;
  state.dataset.tone = tone ?? '';
}

paint(boot.judge);

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  // `apiKey` 只在**真的填了字**时才发；空串表示「不动原来的」。
  // 这个三态在服务端 saveSettings 里定义，这里不许自己发明第二种理解。
  const patch = { baseUrl: baseUrl.value, model: model.value };
  if (apiKey.value.trim()) patch.apiKey = apiKey.value.trim();
  try {
    const r = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) return say(`存不上：${body.error ?? r.status}`, 'warn');
    paint(body);
    say('存好了。', 'ok');
  } catch (err) {
    say(`连不上本站：${err.message}`, 'warn');
  }
});

$('#btn-ping').addEventListener('click', async (ev) => {
  const btn = ev.currentTarget;
  btn.disabled = true;
  say('正在问模型…');
  try {
    const r = await fetch('/api/settings/ping', { method: 'POST' });
    const body = await r.json().catch(() => ({}));
    // 先存再测：ping 用的是**库里已存**的配置，不是输入框里还没保存的那份。
    // 不说清这一点，人会以为「我刚填了怎么还说不通」。
    say(body.ok ? `通了，模型回了「${body.said}」。` : `没通：${body.error}（测的是已保存的那份，改完记得先保存）`, body.ok ? 'ok' : 'warn');
  } catch (err) {
    say(`连不上本站：${err.message}`, 'warn');
  } finally {
    btn.disabled = false;
  }
});

$('#btn-clear').addEventListener('click', async () => {
  try {
    const r = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ apiKey: '' }),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) return say(`清不掉：${body.error ?? r.status}`, 'warn');
    paint(body);
    say('Key 清掉了，自测题那一步退回自己勾。', 'ok');
  } catch (err) {
    say(`连不上本站：${err.message}`, 'warn');
  }
});
