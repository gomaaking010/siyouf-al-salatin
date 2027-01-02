'use strict';

// ===== سيوف السلاطين — واجهة اللاعب =====

const API = '';
let token = localStorage.getItem('swords_token') || '';
let state = null;
let screen = 'city';
let trainQty = { infantry: 10, archer: 5, cavalry: 3 };
let reportFilter = 'all';
let currentHeroKey = null;
let clockOffset = 0;

const $ = (sel) => document.querySelector(sel);

// ---------- helpers ----------

function nf(n) {
  return Math.floor(Number(n) || 0).toLocaleString('en-US');
}

function compact(n) {
  const value = Number(n) || 0;
  if (value >= 1000000) return (value / 1000000).toFixed(1).replace('.0', '') + 'M';
  if (value >= 10000) return Math.round(value / 1000) + 'K';
  return nf(value);
}

function fmtTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  if (s < 60) return s + ' ث';
  const m = Math.floor(s / 60);
  const rest = s % 60;
  if (m < 60) return rest ? `${m} د ${rest} ث` : `${m} د`;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return mm ? `${h} س ${mm} د` : `${h} س`;
}

// «خانة» بالعربي الصح حسب الرقم
// أرقام التحالفات في مكان واحد (السيرفر بياخدها من config.js — لو اتغيرت، غيّرها هنا كمان)
const ALLIANCE_COST = 500;
const ALLIANCE_WAR_COST = 800;
const ALLIANCE_WAR_HOURS = 48;
const NEW_PLAYER_SHIELD_HOURS = 24;

function arCount(n, forms) {
  // forms: [واحد, اتنين, من ٣ لـ ١٠, ١١ وأكتر]
  const v = Math.max(0, Math.round(n || 0));
  if (v === 0) return `0 ${forms[3]}`;
  if (v === 1) return forms[0];
  if (v === 2) return forms[1];
  if (v <= 10) return `${v} ${forms[2]}`;
  return `${nf(v)} ${forms[3]}`;
}

function trapLabel(n) {
  return arCount(n, ['فخ واحد', 'فخين', 'فخاخ', 'فخ']);
}

function distLabel(n) {
  const v = Number(n) || 0;
  if (v === 1) return 'خانة واحدة';
  if (v === 2) return 'خانتين';
  if (v <= 10) return `${nf(v)} خانات`;
  return `${nf(v)} خانة`;
}

function now() {
  return Date.now() + clockOffset;
}

const RES_UNIT_NAMES = { infantry: 'مشاة', archer: 'رماة', cavalry: 'فرسان' };
const RES_LABELS = { gold: 'ذهب', food: 'طعام', wood: 'خشب', iron: 'حديد', silver: 'فضة', dollars: 'دولار' };
const RES_ICONS = { gold: 'icon-gold', food: 'icon-food', wood: 'icon-wood', iron: 'icon-iron', silver: 'icon-silver', dollars: 'icon-gem' };
const TROOP_NAMES = { infantry: 'مشاة', archer: 'رماة', cavalry: 'فرسان' };

function costHtml(cost) {
  const labels = RES_LABELS;
  return Object.entries(cost)
    .map(([res, amount]) => `<span><b>${nf(amount)}</b> ${labels[res]}</span>`)
    .join('');
}

function canAfford(cost) {
  return Object.entries(cost).every(([res, amount]) => (state.city[res] || 0) >= amount);
}

/* ---------- أصوات اللعبة (WebAudio، بدون ملفات خارجية) ---------- */
let actx = null;
let masterGain = null;
let musicGain = null;
let sfxGain = null;
// الموسيقى بتقعد ورا المؤثرات: قبل كده كانت 0.5 والمؤثرات 0.02-0.07 فالأحداث كانت بتضيع
const MUSIC_LEVEL = 0.34;
const SFX_LEVEL = 2.2;
let sfxOn = localStorage.getItem('sfx') !== 'off';
function audioCtx() {
  if (!sfxOn) return null;
  try {
    if (!actx) {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      masterGain = actx.createGain();
      masterGain.gain.value = 0.9;
      masterGain.connect(actx.destination);
      musicGain = actx.createGain();
      musicGain.gain.value = 0;
      musicGain.connect(masterGain);
      sfxGain = actx.createGain();
      sfxGain.gain.value = SFX_LEVEL;
      sfxGain.connect(masterGain);
    }
  } catch (e) {
    return null;
  }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
function out() {
  return sfxGain || masterGain || (actx && actx.destination) || null;
}

// لما مؤثر بيشتغل بنوطّي الموسيقى لحظة عشان النغمة تبان
function duckMusic() {
  if (!MUSIC.playing || !actx || !musicGain) return;
  const t = actx.currentTime;
  try {
    musicGain.gain.cancelScheduledValues(t);
    musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), t);
    musicGain.gain.linearRampToValueAtTime(0.09, t + 0.04);
    musicGain.gain.linearRampToValueAtTime(MUSIC_LEVEL, t + 0.5);
  } catch (e) {
    /* لو الرامب رفض، سيبها زي ما هي */
  }
}
function tone(freq, dur, type, gain, delay, slideTo) {
  const ctx = audioCtx();
  if (!ctx) return;
  const t0 = ctx.currentTime + (delay || 0);
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain || 0.05, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(out());
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
}
function noiseBurst(dur, gain, delay) {
  const ctx = audioCtx();
  if (!ctx) return;
  const t0 = ctx.currentTime + (delay || 0);
  const frames = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain || 0.07, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(g).connect(out());
  src.start(t0);
}
/* ---------- موسيقى الخلفية: مقام حجاز من عندنا، من غير أي ملف صوتي ---------- */
const MUSIC = {
  // مقام حجاز على مقام الدو: D Eb F# G A Bb C
  scale: [146.83, 155.56, 185.0, 196.0, 220.0, 233.08, 261.63],
  phrase: [0, 2, 3, 4, 3, 2, 0, -1, 4, 5, 4, 2, 0, -1, 1, 2],
  step: 620,
  i: 0,
  timer: null,
  drone: null,
  playing: false
};

function oud(freq, time, gain, dur) {
  const ctx = actx;
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const lp = ctx.createBiquadFilter();
  const g = ctx.createGain();
  osc.type = 'sawtooth';
  osc2.type = 'triangle';
  osc.frequency.setValueAtTime(freq, time);
  osc2.frequency.setValueAtTime(freq * 2.005, time);
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(3600, freq * 7), time);
  lp.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 2), time + dur * 0.8);
  lp.Q.value = 1.2;
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(gain, time + 0.014);
  g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  osc.connect(lp);
  osc2.connect(lp);
  lp.connect(g).connect(musicGain);
  osc.start(time);
  osc2.start(time);
  osc.stop(time + dur + 0.05);
  osc2.stop(time + dur + 0.05);
}

function musicStep() {
  if (!MUSIC.playing || !actx || !sfxOn) return;
  const now = actx.currentTime + 0.05;
  const note = MUSIC.phrase[MUSIC.i % MUSIC.phrase.length];
  if (note >= 0) {
    const freq = MUSIC.scale[note];
    oud(freq, now, 0.16, 1.15);
    if (MUSIC.i % 4 === 0) oud(freq / 2, now, 0.07, 1.6);
  }
  MUSIC.i += 1;
  MUSIC.timer = setTimeout(musicStep, MUSIC.step);
}

function startMusic() {
  if (MUSIC.playing) return;
  const ctx = audioCtx();
  if (!ctx || !musicGain) return;
  MUSIC.playing = true;
  musicGain.gain.cancelScheduledValues(ctx.currentTime);
  musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), ctx.currentTime);
  musicGain.gain.exponentialRampToValueAtTime(MUSIC_LEVEL, ctx.currentTime + 1.6);
  const drone = ctx.createOscillator();
  const dg = ctx.createGain();
  drone.type = 'sine';
  drone.frequency.value = 73.42;
  dg.gain.setValueAtTime(0.0001, ctx.currentTime);
  dg.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 2);
  drone.connect(dg).connect(musicGain);
  drone.start();
  MUSIC.drone = drone;
  musicStep();
}

function stopMusic() {
  if (!MUSIC.playing) return;
  MUSIC.playing = false;
  if (MUSIC.timer) clearTimeout(MUSIC.timer);
  MUSIC.timer = null;
  if (actx && musicGain) {
    musicGain.gain.cancelScheduledValues(actx.currentTime);
    musicGain.gain.setValueAtTime(musicGain.gain.value, actx.currentTime);
    musicGain.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.5);
  }
  if (MUSIC.drone) {
    try {
      MUSIC.drone.stop(actx.currentTime + 0.6);
    } catch (e) {
      /* اتقفل خلاص */
    }
    MUSIC.drone = null;
  }
}

// مسبار تشخيصي بسيط للصوت (بيتستخدمه سكريبت الفحص، مش بيأثر على اللعب)
window.__audio = {
  playing: () => MUSIC.playing,
  gain: () => (musicGain ? Math.round(musicGain.gain.value * 1000) / 1000 : null),
  sfxLevel: () => (sfxGain ? Math.round(sfxGain.gain.value * 100) / 100 : null),
  on: () => sfxOn,
  state: () => (actx ? actx.state : null),
  toggle: () => toggleSfx()
};

/* ---------- طبلة وحديد وسهم ---------- */
function drum(time, gain) {
  const ctx = audioCtx();
  if (!ctx) return;
  const t0 = time || ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(120, t0);
  osc.frequency.exponentialRampToValueAtTime(48, t0 + 0.22);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain || 0.12, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.26);
  osc.connect(g).connect(out());
  osc.start(t0);
  osc.stop(t0 + 0.3);
  const ctx2 = audioCtx();
  const frames = Math.floor(ctx2.sampleRate * 0.09);
  const buf = ctx2.createBuffer(1, frames, ctx2.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames) ** 2;
  const src = ctx2.createBufferSource();
  const ng = ctx2.createGain();
  const bp = ctx2.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 900;
  ng.gain.value = 0.05;
  src.buffer = buf;
  src.connect(bp).connect(ng).connect(out());
  src.start(t0);
}

function steel() {
  const ctx = audioCtx();
  if (!ctx) return;
  const t0 = ctx.currentTime;
  [1860, 2480, 3120].forEach((f, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, t0);
    osc.frequency.exponentialRampToValueAtTime(f * 0.72, t0 + 0.24);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.035 - i * 0.008, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
    osc.connect(g).connect(out());
    osc.start(t0);
    osc.stop(t0 + 0.34);
  });
}

function whoosh() {
  const ctx = audioCtx();
  if (!ctx) return;
  const t0 = ctx.currentTime;
  const frames = Math.floor(ctx.sampleRate * 0.3);
  const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) {
    const p = i / frames;
    data[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * p) ** 2;
  }
  const src = ctx.createBufferSource();
  const bp = ctx.createBiquadFilter();
  const g = ctx.createGain();
  bp.type = 'bandpass';
  bp.Q.value = 1.4;
  bp.frequency.setValueAtTime(700, t0);
  bp.frequency.exponentialRampToValueAtTime(2600, t0 + 0.26);
  g.gain.value = 0.07;
  src.buffer = buf;
  src.connect(bp).connect(g).connect(out());
  src.start(t0);
}

const SFX = {
  tap: () => tone(540, 0.05, 'triangle', 0.025),
  build: () => {
    tone(320, 0.11, 'triangle', 0.045);
    tone(480, 0.14, 'triangle', 0.04, 0.08);
  },
  train: () => {
    tone(220, 0.09, 'square', 0.03);
    tone(330, 0.1, 'square', 0.026, 0.07);
  },
  clash: () => {
    noiseBurst(0.28, 0.075, 0);
    tone(140, 0.24, 'sawtooth', 0.05, 0, 70);
  },
  win: () => {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.05, i * 0.1));
    drum(undefined, 0.1);
    setTimeout(() => drum(undefined, 0.07), 150);
  },
  drum: () => drum(),
  steel: () => steel(),
  whoosh: () => whoosh(),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.26, 'sine', 0.05, i * 0.12)),
  // خلص شغل: بناء أو تدريب أو بحث — نغمة دافئة مختلفة عن الفوز
  done: () => {
    tone(660, 0.1, 'triangle', 0.05);
    tone(990, 0.16, 'triangle', 0.045, 0.09);
  },
  coin: () => {
    tone(880, 0.06, 'square', 0.026);
    tone(1320, 0.08, 'square', 0.022, 0.05);
  }
};
const HAPTIC = { build: 18, train: [10, 26, 10], clash: 42, win: [24, 40, 60], lose: 70, tap: 0, coin: 8, drum: 14, steel: 26, whoosh: 0 };
function sfx(name) {
  const pattern = HAPTIC[name];
  if (pattern && navigator.vibrate) {
    try {
      navigator.vibrate(pattern);
    } catch (e) {
      /* الهزاز مش متاح */
    }
  }
  const fn = SFX[name];
  if (fn) {
    try {
      fn();
      duckMusic();
    } catch (e) {
      /* الصوت مش أساسي */
    }
  }
}
function toggleSfx() {
  sfxOn = !sfxOn;
  localStorage.setItem('sfx', sfxOn ? 'on' : 'off');
  if (sfxOn) {
    sfx('coin');
    startMusic();
  } else {
    stopMusic();
  }
  toast(sfxOn ? 'الصوت شغال' : 'الصوت مقفول');
  render();
}

let musicArmed = false;
function armMusic() {
  if (musicArmed) return;
  musicArmed = true;
  const kick = () => {
    if (sfxOn) startMusic();
    document.removeEventListener('pointerdown', kick);
    document.removeEventListener('keydown', kick);
  };
  document.addEventListener('pointerdown', kick, { once: true });
  document.addEventListener('keydown', kick, { once: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopMusic();
    else if (sfxOn) startMusic();
  });
}

function keepLink() {
  const base = location.origin + '/';
  return token ? base + '?t=' + token : base;
}

function keepLinkMasked() {
  // الرابط الكامل بيتنسخ من الزرار؛ اللي على الشاشة مقنّع عشان أي سكرين شوت ما يسربش الدخول
  return location.host + '/?t=••••••••';
}

function inviteLink() {
  const id = state && state.account ? state.account.id : '';
  return location.origin + '/' + (id ? '?ref=' + encodeURIComponent(id) : '');
}

// رسالة الدعوة اللي بتتبعت على واتساب/تيليجرام
function inviteMessage() {
  const myName = (state && state.city && state.city.name) || 'سلطان';
  return `${myName} بيدعوك لسيوف السلاطين — ${inviteLink()}`;
}

function shareInvite(app) {
  const url = inviteLink();
  const text = inviteMessage();
  if (app === 'whatsapp') {
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
    return;
  }
  if (app === 'telegram') {
    window.open('https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text), '_blank');
    return;
  }
  copyInviteLink();
}

async function copyInviteLink() {
  const link = inviteLink();
  let ok = false;
  try {
    await navigator.clipboard.writeText(link);
    ok = true;
  } catch (err) {
    ok = false;
  }
  if (!ok) {
    try {
      const ta = document.createElement('textarea');
      ta.value = link;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-100px';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    } catch (err) {
      ok = false;
    }
  }
  if (ok) toast('اتنسخ — ابعته لصاحبك وهو يبدأ مملكته.');
  else toast('النسخ مش متاح في المتصفح ده — الرابط: ' + link, true);
}

async function copyKeepLink() {
  const link = keepLink();
  let ok = false;
  try {
    await navigator.clipboard.writeText(link);
    ok = true;
  } catch (err) {
    ok = false;
  }
  if (!ok) {
    try {
      const ta = document.createElement('textarea');
      ta.value = link;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-100px';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    } catch (err) {
      ok = false;
    }
  }
  if (ok) toast('اتنسخ — احفظه في الملاحظات أو في ملف عندك.');
  else toast('النسخ مش متاح في المتصفح ده — اضغط مطوّل على الرابط وانسخه.', true);
}

// لو نافذة اتفتحت والتوست كان ظاهر من قبلها، بنشيله عشان ما يغطّيش كارت النافذة
(function watchModalForToast() {
  const modalEl = $('#modal');
  if (!modalEl) return;
  new MutationObserver(() => {
    const t = $('#toast');
    if (!t || !t.classList.contains('show')) return;
    if (modalEl.classList.contains('hidden')) {
      // النافذة اتقفلت والتوست لسه ظاهر: نرجّعه تحت بدل ما يفضل معلّق فوق المحتوى
      if (t.classList.contains('toast-high')) {
        t.classList.remove('toast-high');
        t.style.top = '';
        t.style.bottom = '';
      }
      return;
    }
    t.classList.remove('show');
    t.classList.remove('toast-high');
  }).observe(modalEl, { attributes: true, attributeFilter: ['class'] });
})();

function toast(message, isError) {
  const el = $('#toast');
  // لو فيه نافذة أو كارت جولة مفتوح، بنرفع التوست فوق عشان ما يغطيش الأزرار
  el.textContent = message;
  // التوست فوق دايماً (تحت شريط الموارد) عشان ما يغطيش محتوى الشاشة
  el.className = 'toast show' + (isError ? ' error' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    el.className = 'toast';
  }, 2000);
}

// ---------- api ----------

const API_TIMEOUT = 30000;

async function api(path, method = 'GET', body) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT);
  let res;
  try {
    res = await fetch(API + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    throw new Error(err && err.name === 'AbortError' ? 'السيرفر اتأخر في الرد' : 'مش قادرين نوصل للسيرفر');
  }
  clearTimeout(timer);
  const data = await res.json().catch(() => ({ ok: false, error: 'رد غير مفهوم من السيرفر' }));
  if (!res.ok || data.ok === false) throw new Error(data.error || 'حصل خطأ');
  return data;
}

function setToken(newToken) {
  token = newToken;
  localStorage.setItem('swords_token', newToken);
}

// ---------- state ----------

async function loadState(quiet) {
  if (!token) return showOnboarding();
  try {
    const data = await api('/api/state');
    clockOffset = data.state.now - Date.now();
    const prevState = state;
    state = data.state;
    noteJobsFinished(state);
    checkCoach(state);
    notifyNewDefenses(prevState, state);
    $('#onboarding').classList.add('hidden');
    hideBootError();
    render();
    hideSplash();
    maybeWelcomeBack();
    maybeShieldWarning();
    maybeNewDayNotice();
    if (state.starter && !state.starter.claimed && !giftShown) {
      giftShown = true;
      showGift();
    }
  } catch (err) {
    if (!quiet) toast(err.message, true);
    if (/مش مسجّل/.test(err.message)) {
      localStorage.removeItem('swords_token');
      token = '';
      showOnboarding();
      return;
    }
    showBootError(err.message);
  }
}

// ---------- كارت «رجعت يا سلطان» ----------

const AWAY_KEY = 'swords_away_v1';
const AWAY_MIN_MS = 30 * 60 * 1000;

function awayText(ms) {
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${arCount(mins, ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'])}`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${arCount(hours, ['ساعة', 'ساعتين', 'ساعات', 'ساعة'])}`;
  const days = Math.round(hours / 24);
  return `${arCount(days, ['يوم', 'يومين', 'أيام', 'يوم'])}`;
}

let awayRetries = 0;
function maybeWelcomeBack() {
  if (!state || !state.city || !state.account) return;
  if (document.querySelector('#modal.show')) {
    if (awayRetries < 8) { awayRetries += 1; setTimeout(maybeWelcomeBack, 2500); }
    return;
  }
  awayRetries = 0;
  const city = state.city;
  const newestReport = (state.reports || []).reduce((m, r) => Math.max(m, r.ts || 0), 0);
  const nowSnap = {
    ts: Date.now(),
    res: { gold: city.gold, food: city.food, wood: city.wood, iron: city.iron, silver: city.silver },
    reports: newestReport,
    levels: (state.buildings || []).reduce((m, b) => { m[b.key] = b.level || 0; return m; }, {}),
    research: (state.research || []).reduce((m, r) => { m[r.key] = r.level || 0; return m; }, {}),
    army: (state.army && state.army.total) || 0,
  };
  let prev = null;
  try {
    prev = JSON.parse(localStorage.getItem(AWAY_KEY) || 'null');
  } catch (err) {
    prev = null;
  }
  localStorage.setItem(AWAY_KEY, JSON.stringify(nowSnap));
  if (!prev || !prev.ts || !prev.res) return;
  const awayMs = Date.now() - prev.ts;
  if (awayMs < AWAY_MIN_MS) return;
  if (document.querySelector('#modal.show')) return;

  const gained = ['gold', 'food', 'wood', 'iron', 'silver']
    .map((key) => ({ key, value: Math.round((city[key] || 0) - (prev.res[key] || 0)) }))
    .filter((row) => row.value > 0);
  const newReports = (state.reports || []).filter((r) => (r.ts || 0) > (prev.reports || 0)).length;
  // أهم حاجة للاعب راجع: هل حد هجم عليه وانت بعيد، وخسر إيه
  const newDefenses = (state.reports || [])
    .filter((r) => (r.ts || 0) > (prev.reports || 0) && r.kind === 'defense')
    .sort((a, b) => (b.ts || 0) - (a.ts || 0));
  const raidIn = Number(state.nextRaidIn);
  const cap = Number(city.capacity) || 0;
  const full = ['gold', 'food', 'wood'].filter((key) => cap > 0 && (city[key] || 0) >= cap);

  const rows = [];
  if (gained.length) {
    rows.push(`<div class="away-block">
      <span class="away-label">دخل مخزنك وانت بعيد</span>
      <div class="away-chips">${gained
        .map((row) => `<span class="away-chip"><svg class="ic"><use href="#${RES_ICONS[row.key]}"/></svg><bdi dir="ltr">+${nf(row.value)}</bdi> ${RES_LABELS[row.key]}</span>`)
        .join('')}</div>
    </div>`);
  }
  if (full.length) {
    rows.push(`<div class="away-block away-warn">
      <span class="away-label">المخزن كان مليان</span>
      <span class="away-value">الإنتاج وقف عند السقف (${full.map((key) => RES_LABELS[key]).join('، ')}). رقّي المخزن أو اصرف اللي عندك عشان الإنتاج يرجع.</span>
    </div>`);
  }
  const upgrades = [];
  // لقطة قديمة من غير مستويات: ما نعدّش كل مبنى «اتطور» غلط
  if (prev.levels && Object.keys(prev.levels).length) {
    (state.buildings || []).forEach((b) => {
      if ((b.level || 0) > (prev.levels[b.key] || 0)) upgrades.push(`${b.name || b.key} مستوى <bdi dir="ltr">${b.level}</bdi>`);
    });
  }
  if (prev.research && Object.keys(prev.research).length) {
    (state.research || []).forEach((r) => {
      if ((r.level || 0) > (prev.research[r.key] || 0)) upgrades.push(`بحث ${r.name || r.key} مستوى <bdi dir="ltr">${r.level}</bdi>`);
    });
  }
  const armyGain = prev.army == null ? 0 : ((state.army && state.army.total) || 0) - prev.army;
  if (armyGain > 0) upgrades.push(`<bdi dir="ltr">+${nf(armyGain)}</bdi> جندي في الثكنة`);
  if (upgrades.length) {
    const shown = upgrades.slice(0, 6);
    const rest = upgrades.length - shown.length;
    const chips = shown.map((t) => `<span class="away-chip">${t}</span>`);
    if (rest > 0) chips.push(`<span class="away-chip"><bdi dir="ltr">+${nf(rest)}</bdi> غيرها</span>`);
    rows.push(`<div class="away-block">
      <span class="away-label">وانت بعيد خلص شغل</span>
      <div class="away-chips">${chips.join('')}</div>
    </div>`);
  }
  if (newDefenses.length) {
    const d = newDefenses[0];
    const more = newDefenses.length - 1;
    rows.push(`<div class="away-block ${d.win ? '' : 'away-warn'}">
      <span class="away-label">${d.win ? 'صدّيت هجوم وانت بعيد' : 'حد هجم عليك وانت بعيد'}</span>
      <span class="away-value">${d.name ? d.name + ': ' : ''}${d.win ? 'جيشك صد الهجوم' : 'قدروا ياخدوا منك'}${d.lostTotal > 0 ? ` · خسائر ${nf(d.lostTotal)}` : ''}${more > 0 ? ` · و${arCount(more, ['هجوم تاني', 'هجومين تانيين', 'هجمات تانية', 'هجوم تاني'])}` : ''}</span>
    </div>`);
  }
  const otherReports = newReports - newDefenses.length;
  if (otherReports > 0) {
    rows.push(`<div class="away-block">
      <span class="away-label">تقارير جديدة</span>
      <span class="away-value">${arCount(otherReports, ['تقرير واحد', 'تقريرين', 'تقارير', 'تقرير'])} مستنياك</span>
    </div>`);
  }
  const marchesNow = (state.world && state.world.marches) || [];
  const outMarches = marchesNow.filter((m) => m.outgoing);
  const inMarches = marchesNow.filter((m) => !m.outgoing);
  const raidSoon = Number.isFinite(raidIn) && raidIn > 0;
  if (outMarches.length || inMarches.length || raidSoon) {
    // بوكس واحد بس: الكارت بيطول بسرعة وبيغطي زرار «يلا نكمل»
    const parts = [];
    if (outMarches.length) {
      const soon = outMarches.reduce((a, b) => (a && a.remaining <= b.remaining ? a : b), outMarches[0]);
      parts.push(`<span class="away-value">جيشك رايح: ${arCount(outMarches.length, ['مسيرة واحدة', 'مسيرتين', 'مسيرات', 'مسيرة'])} — أقربها توصل بعد <span style="white-space:nowrap">${fmtTime(soon.remaining)}</span></span>`);
    }
    if (inMarches.length) {
      const soon = inMarches.reduce((a, b) => (a && a.remaining <= b.remaining ? a : b), inMarches[0]);
      parts.push(`<span class="away-value">جاي عليك: ${arCount(inMarches.length, ['مسيرة واحدة', 'مسيرتين', 'مسيرات', 'مسيرة'])} — أقربها بعد <span style="white-space:nowrap">${fmtTime(soon.remaining)}</span></span>`);
    }
    if (raidSoon) parts.push(`<span class="away-value">غارة جاية خلال <span style="white-space:nowrap">${fmtTime(raidIn)}</span> — جهّز دفاعك</span>`);
    rows.push(`<div class="away-block ${inMarches.length || raidSoon ? 'away-warn' : ''}">
      <span class="away-label">في الطريق</span>
      ${parts.join('')}
    </div>`);
  }

  if (!rows.length) {
    rows.push(`<div class="away-block">
      <span class="away-label">مفيش جديد</span>
      <span class="away-value">مخزنك وجيشك زي ما سبتهم.</span>
    </div>`);
  }

  const modal = $('#modal');
  modal.className = 'modal sheet';
  modal.innerHTML = `
    <div class="sheet-card">
      <div class="sheet-handle"></div>
      <div class="sheet-title">
        <h2 class="modal-title">رجعت يا سلطان</h2>
        <span class="pill">غيبتك ${awayText(awayMs)}</span>
      </div>
      <p class="sheet-meta">المملكة كانت شغالة وانت بعيد. ده اللي حصل.</p>
      ${rows.join('')}
      <div class="sheet-actions" style="display:flex;flex-direction:row;gap:8px">
        ${newDefenses.length ? '<button class="btn ghost" id="away-reports" style="flex:0 0 auto">شوف التقارير</button>' : ''}
        <button class="btn primary" id="away-ok" style="flex:1">يلا نكمل</button>
      </div>
    </div>`;
  modal.classList.remove('hidden');
  modal.classList.add('show');
  modal.onclick = (event) => { if (event.target === modal) closeModal(); };
  const ok = $('#away-ok');
  if (ok) ok.onclick = () => closeModal();
  const rep = $('#away-reports');
  if (rep) rep.onclick = () => { closeModal(); screen = 'reports'; render(); };
}

// ---------- إعادة المحاولة لو السيرفر نايم ----------

let bootRetryTimer = null;
let bootRetries = 0;

function showBootError(message) {
  hideSplash();
  const box = $('#boot-error');
  if (!box || state) return;
  const msg = $('#boot-error-msg');
  if (msg) msg.textContent = message || '';
  box.classList.remove('hidden');
  if (bootRetryTimer || bootRetries >= 6) return;
  bootRetryTimer = setTimeout(() => {
    bootRetryTimer = null;
    bootRetries += 1;
    loadState(true).catch(() => {});
  }, 5000);
}

function hideBootError() {
  bootRetries = 0;
  if (bootRetryTimer) {
    clearTimeout(bootRetryTimer);
    bootRetryTimer = null;
  }
  const box = $('#boot-error');
  if (box) box.classList.add('hidden');
}

function retryBoot() {
  hideBootError();
  bootRetries = 0;
  loadState().catch(() => {});
}

let lastJobCount = null;
// لو الوظائف قلّت، يبقى حاجة خلصت (أو اتسرّعت) — نغمة قصيرة للاعب
function noteJobsFinished(nextState) {
  const count = ((nextState && nextState.jobs) || []).length;
  if (lastJobCount != null && count < lastJobCount) sfx('done');
  lastJobCount = count;
}

function applyState(next) {
  if (!next) return;
  clockOffset = next.now - Date.now();
  state = next;
  noteJobsFinished(state);
  checkCoach(state);
  render();
}

function hideSplash() {
  const el = document.getElementById('boot-splash');
  if (!el) return;
  el.classList.add('gone');
  setTimeout(() => el.remove(), 450);
}

function showOnboarding() {
  hideSplash();
  $('#onboarding').classList.remove('hidden');
}

async function startGame() {
  const name = $('#name-input').value.trim() || 'إمارة النهار';
  try {
    const data = await api('/api/register', 'POST', { name, ref: inviteCode || undefined });
    setToken(data.token);
    history.replaceState(null, '', location.pathname);
    await loadState();
    toast('اتفضل يا سلطان، مملكتك جاهزة.');
  } catch (err) {
    toast(err.message, true);
  }
}

// ---------- render ----------

function render() {
  if (!state) return;
  $('#city-name').textContent = state.city.name;
  $('#wallet-amount').textContent = nf(state.account.dollars);
  const dot = $('#wallet-dot');
  if (dot) dot.hidden = !(state.topup && state.topup.pending);
  renderResources();
  const typing = document.activeElement && document.activeElement.tagName === 'INPUT';
  if (typing) return;
  if (screen === 'city') renderCity();
  if (screen === 'army') renderArmy();
  if (screen === 'map') renderMap();
  if (screen === 'battle') renderBattle();
  if (screen === 'alliance') renderAlliance();
  if (screen === 'more') renderMore();
  if (screen === 'reports') renderReports();
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.screen === screen);
    if (tab.dataset.screen === 'reports') tab.classList.toggle('has-new', unreadReports());
  });
  maybeTour();
  if (coach.active) positionCoach();
}

const resPrev = {};
function tweenNumber(el, from, to) {
  if (!el || from === to) return;
  const start = performance.now();
  const dur = 480;
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = compact(from + (to - from) * eased);
    if (t < 1) requestAnimationFrame(step);
    else el.textContent = compact(to);
  };
  requestAnimationFrame(step);
}

function renderResources() {
  const items = ['gold', 'food', 'wood', 'iron', 'silver'];
  const cap = state.city.capacity || 0;
  const cappedRes = ['gold', 'food', 'wood'];
  $('#resources').innerHTML = items
    .map((key) => {
      const value = state.city[key];
      const isCapped = cap > 0 && cappedRes.includes(key);
      const pct = isCapped ? Math.min(100, Math.round((value / cap) * 100)) : 0;
      const full = isCapped && value >= cap * 0.98;
      const near = isCapped && !full && pct >= 80;
      return `
      <div class="res ${key}${full ? ' res-full' : ''}${near ? ' res-near' : ''}">
        <svg class="ic"><use href="#${RES_ICONS[key]}"/></svg>
        <div class="res-meta">
          <span class="res-value" data-res-key="${key}">${compact(value)}</span>
          <span class="res-rate">${
            full
              ? 'مليان'
              : near
                ? `<bdi dir="ltr">${pct}%</bdi> مخزن`
                : `<bdi dir="ltr">+${compact(state.city.rates[key])}/ساعة</bdi>`
          }</span>
        </div>
      </div>`;
    })
    .join('');
  items.forEach((key) => {
    const value = state.city[key];
    const el = document.querySelector(`[data-res-key="${key}"]`);
    if (el && typeof resPrev[key] === 'number' && resPrev[key] !== value) tweenNumber(el, resPrev[key], value);
    resPrev[key] = value;
  });
}

function jobBlock(job) {
  return `
    <div class="job" data-start="${job.finishAt - job.totalSeconds * 1000}" data-finish="${job.finishAt}">
      <div class="job-row">
        <span class="job-label">${job.label}</span>
        <span class="job-time" data-countdown="${job.finishAt}">${fmtTime(job.remaining)}</span>
      </div>
      <div class="bar"><span data-progress></span></div>
      <div class="job-row">
        <span class="hint" style="font-size:11px;color:var(--muted)">${job.kind === 'building' ? 'بناء' : job.kind === 'research' ? 'بحث' : 'تدريب'}</span>
        <button class="btn ghost small" data-speedup="${job.id}" data-cost="${job.dollarCost}">
          خلّصها · <bdi dir="ltr">${job.dollarCost}</bdi> دولار <svg class="ic" style="width:13px;height:13px"><use href="#icon-gem"/></svg>
        </button>
      </div>
    </div>`;
}

const CITY_CHRONICLES = [
  { min: 1, text: 'حفنة بيوت حول قلعة طينية. الجيران لسه ميعرفوكش.' },
  { min: 3, text: 'سوق صغير بقى يقف عليه تجار من القرى.' },
  { min: 5, text: 'إمارة بحق: أسوار وأبراج واسم بيتذكر في الطرق.' },
  { min: 8, text: 'السلطان سمع عنك، وأعداؤك بقوا أكتر من أصدقائك.' },
  { min: 10, text: 'على باب الإمارة الكبيرة. الأقاليم بتبعت لك رسل بدل جيوش.' },
];

function cityChronicle(level) {
  let line = CITY_CHRONICLES[0];
  for (const row of CITY_CHRONICLES) if (level >= row.min) line = row;
  return line.text;
}


// «خطوتك الجاية» — اللعبة بتقترح حاجة واحدة مفيدة بدل ما اللاعب يتوه
function nextBestStep() {
  const s = state;
  const readyQuest = (s.quests || []).find((q) => q.done && !q.claimed);
  if (readyQuest) return { text: `مكافأة جاهزة: ${readyQuest.title}`, cta: 'استلم', screen: 'city', sel: '.quests-card' };
  const chain = s.starterChain;
  if (chain && !chain.finishClaimed && chain.steps) {
    const step = chain.steps.find((st) => st.done && !st.claimed) || chain.steps.find((st) => !st.done);
    if (step) return { text: `خط البداية: ${step.title}`, cta: 'كمّل', screen: 'city', sel: '.starter-card' };
  }
  const capNow = (s.city && s.city.capacity) || 0;
  const fullRes = ['gold', 'food', 'wood'].filter((res) => capNow > 0 && (s.city[res] || 0) >= capNow * 0.98);
  const warehouse = (s.buildings || []).find((b) => b.key === 'warehouse');
  if (fullRes.length && warehouse && !warehouse.maxed) {
    return { text: 'المخزن مليان — الإنتاج بيقف لحد ما ترقّيه', cta: 'رقّي المخزن', screen: 'city' };
  }
  const ch = s.chapter;
  if (ch && ch.active && !ch.finishClaimed) {
    const ready = ch.goals.find((g) => g.done && !g.claimed);
    if (ready) return { text: `الفصل الجاي: ${ready.title}`, cta: 'استلم', screen: 'city', sel: '.chapter-card' };
    if (ch.finishReady) return { text: 'الفصل الجاي خلص — اقبض مكافأته', cta: 'اقبض', screen: 'city', sel: '.chapter-card' };
  }
  if (s.spin && s.spin.available) return { text: 'لفّة العجلة النهارده لسه متاحة', cta: 'لف', screen: 'city', sel: '.spin-card' };
  if (!s.army || !s.army.total) return { text: 'جيشك فاضي — الثكنة مستنياك', cta: 'جنّد', screen: 'army' };
  const paths = s.buildPaths || [];
  if (paths.length && canAfford(paths[0].cost)) return { text: `${paths[0].name} جاهز للترقية (${paths[0].gain[0] || ''})`, cta: 'رقّي', screen: 'city' };
  const defence = s.defensePower || 0;
  const nextRaid = s.nextRaidIn;
  if (nextRaid != null && nextRaid < 3600 && defence < 400) {
    return { text: 'غارة قريبة وقوة دفاعك ضعيفة — زوّد السور أو الفخاخ', cta: 'دفاعات', screen: 'city' };
  }
  return { text: 'فيه أهداف مناسبة لقوتك على الخريطة', cta: 'المعارك', screen: 'battle' };
}

function renderCity() {
  const castle = state.buildings.find((b) => b.key === 'castle');
  const jobs = state.jobs;
  const jobsHtml = jobs.length
    ? `<div class="card" style="margin-bottom:12px">
         <div class="section-head" style="margin:0 0 10px"><h2>قيد التنفيذ</h2><span class="hint">${arCount(jobs.length, ['شغّال دلوقتي', 'اتنين شغّالين', 'شغّالين', 'شغّال'])}</span></div>
         ${jobs.map(jobBlock).join('')}
       </div>`
    : '';

  const raidIn = Number(state.nextRaidIn);
  const raidHtml = Number.isFinite(raidIn) && raidIn > 0 && raidIn < 3600
    ? `<div class="card" style="margin-bottom:12px">
         <div class="section-head" style="margin:0 0 6px"><h2>غارة جاية</h2><span class="hint" data-countdown="${(state.now || Date.now()) + raidIn * 1000}">${fmtTime(raidIn)}</span></div>
         <p class="fine" style="margin:0 0 10px">الجيش اللي في المدينة هو اللي بيصد لوحده. زوّد السور أو الفخاخ قبل ما توصل.</p>
         <button class="btn ghost wide" data-screen-jump="battle">شوف دفاعك</button>
       </div>`
    : '';

  // المهام بتتجدد نص الليل بتوقيت الرياض (نفس توقيت السيرفر) — بنحسب الباقي على الساعة بتاعة السيرفر
function secondsToQuestReset() {
  const now = new Date(Date.now() + (Number(clockOffset) || 0));
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).formatToParts(now);
  const get = (type) => Number((parts.find((p) => p.type === type) || {}).value || 0);
  const used = (get('hour') % 24) * 3600 + get('minute') * 60 + get('second');
  return Math.max(0, 24 * 3600 - used);
}

const questsHtml = `
    <div class="card quests-card">
      <div class="section-head" style="margin:0 0 10px"><h2>مهام اليوم</h2><span class="hint">بتتجدّد بعد <bdi dir="ltr">${fmtTime(secondsToQuestReset())}</bdi></span></div>
      ${claimableCount() >= 2 ? `<button class="btn primary wide" style="margin-bottom:10px" data-claim-all="1">استلم كل المكافآت الجاهزة (${claimableCount()})</button>` : ''}
      ${state.quests
        .map((q) => {
          const pct = Math.round((q.progress / q.target) * 100);
          const ready = q.done && !q.claimed;
          return `
          <div class="quest-row">
            <div class="quest-info">
              <span class="quest-title">${q.title}</span>
              ${q.reward && q.reward.dollars ? `<span style="font-size:11.5px;color:var(--gold-2);margin-top:3px">+<bdi dir="ltr">${nf(q.reward.dollars)}</bdi> دولار</span>` : ''}
              <div class="bar" style="margin-top:6px"><span style="width:${pct}%"></span></div>
            </div>
            <button class="btn ${ready ? 'primary' : 'ghost'} small quest-btn" data-quest="${q.key}" ${ready ? '' : 'disabled'}>
              ${q.claimed ? 'تم' : ready ? `استلم <bdi dir="ltr">${q.reward.dollars}</bdi> دولار <svg class="ic" style="width:12px;height:12px"><use href="#icon-gem"/></svg>` : `<bdi dir="ltr">${q.progress}</bdi> من <bdi dir="ltr">${q.target}</bdi>`}
            </button>
          </div>`;
        })
        .join('')}
    </div>`;

  const nextStep = nextBestStep();
  const paths = state.buildPaths || [];
  const pathsHtml = paths.length
    ? `<div class="card paths-card">
         <div class="section-head" style="margin:0 0 8px"><h2>مسارات التطوير</h2><span class="hint">أرخص اللي فاضل</span></div>
         ${paths
           .map(
             (p) => `
           <div class="path-row">
             <div class="path-main">
               <span class="path-name">${p.name} · مستوى ${p.level}</span>
               <span class="path-gain">${(p.gain || []).join(' · ')}</span>
             </div>
             <button class="btn ghost small" data-open="${p.key}"><span style="white-space:nowrap">ترقية · ${fmtTime(p.seconds)}</span></button>
           </div>`
           )
           .join('')}
       </div>`
    : '';

  const starterHtml = (() => {
    const st = state.starterChain;
    if (!st || !st.steps || !st.steps.length) return '';
    if (st.finishClaimed) return '';
    const pct = Math.round((st.doneCount / st.total) * 100);
    const rows = st.steps
      .map((step, i) => {
        const ready = step.done && !step.claimed;
        const rewards = Object.entries(step.reward || {})
          .map(([res, v]) => `<bdi dir="ltr">${nf(v)}</bdi> ${RES_LABELS[res] || res}`)
          .join(' · ');
        return `
        <div class="starter-step ${step.claimed ? 'done' : ready ? 'ready' : ''}">
          <span class="ss-dot">${step.claimed ? '<svg class="ic"><use href="#icon-gem"/></svg>' : i + 1}</span>
          <div class="ss-body">
            <span class="ss-title">${step.title}${st.next && st.next.key === step.key && !step.done ? ' <em class="ss-now">دلوقتي</em>' : ''}</span>
            ${step.claimed ? '<span class="ss-hint">تم ✓</span>' : `<span class="ss-hint">${step.hint}</span>${rewards ? `<span class="ss-hint" style="color:var(--gold-2)">المكافأة: ${rewards}</span>` : ''}`}
            ${!step.claimed && !ready ? `<div class="bar" style="margin-top:6px"><span style="width:${Math.round((step.progress / step.target) * 100)}%"></span></div>` : ''}
          </div>
          ${ready ? `<button class="btn primary small" data-starter="${step.key}">استلم</button>` : `<span class="ss-count"><bdi dir="ltr">${step.progress}</bdi> من <bdi dir="ltr">${step.target}</bdi></span>`}
        </div>`;
      })
      .join('');
    const finish = st.finishReady
      ? `<button class="btn primary wide starter-finish-btn" data-starter-finish="1">افتح صندوق البداية · <bdi dir="ltr">${st.finish.dollars || 0}</bdi> دولار + موارد</button>`
      : '';
    return `
    <div class="card starter-card">
      <div class="section-head" style="margin:0 0 8px">
        <h2>خط البداية</h2>
        <span class="hint">${st.doneCount >= st.total ? 'خلصت كل الخطوات ✓' : `<bdi dir="ltr">${st.doneCount}</bdi> من ${arCount(st.total, ['خطوة', 'خطوتين', 'خطوات', 'خطوة'])}`}</span>
      </div>
      <div class="bar starter-bar"><span style="width:${pct}%"></span></div>
      <div class="starter-steps">${rows}</div>
      ${finish}
    </div>`;
  })();

  const chapterHtml = (() => {
    const ch = state.chapter;
    if (!ch || !ch.active || ch.finishClaimed) return '';
    const pct = Math.round((ch.doneCount / ch.total) * 100);
    const rows = ch.goals
      .map((g, i) => {
        const ready = g.done && !g.claimed;
        const rewards = Object.entries(g.reward || {})
          .map(([res, v]) => `<bdi dir="ltr">${nf(v)}</bdi> ${RES_LABELS[res] || res}`)
          .join(' · ');
        return `
        <div class="starter-step ${g.claimed ? 'done' : ready ? 'ready' : ''}">
          <span class="ss-dot">${g.claimed ? '<svg class="ic"><use href="#icon-gem"/></svg>' : i + 1}</span>
          <div class="ss-body">
            <span class="ss-title">${g.title}</span>
            ${g.claimed ? '<span class="ss-hint">تم ✓</span>' : `<span class="ss-hint">${g.hint}</span>${rewards ? `<span class="ss-hint" style="color:var(--gold-2)">المكافأة: ${rewards}</span>` : ''}`}
            ${!g.claimed && !ready ? `<div class="bar" style="margin-top:6px"><span style="width:${Math.round((g.progress / g.target) * 100)}%"></span></div>` : ''}
          </div>
          ${ready ? `<button class="btn primary small" data-chapter="${g.key}">استلم</button>` : `<span class="ss-count"><bdi dir="ltr">${g.progress}</bdi> من <bdi dir="ltr">${g.target}</bdi></span>`}
        </div>`;
      })
      .join('');
    const finishRewards = Object.entries(ch.finish || {})
      .filter(([k, v]) => k !== 'dollars' && v > 0)
      .map(([k, v]) => `<bdi dir="ltr">${nf(v)}</bdi> ${RES_LABELS[k] || k}`)
      .join(' · ');
    const finish = ch.finishReady
      ? `<button class="btn primary wide starter-finish-btn" data-chapter-finish="1">اقفل الفصل الجاي · <bdi dir="ltr">${ch.finish.dollars || 0}</bdi> دولار + موارد</button>`
      : `<p class="fine" style="margin:10px 0 0;text-align:center">لما تخلص الأهداف كلها: <bdi dir="ltr">${nf(ch.finish.dollars || 0)}</bdi> دولار${finishRewards ? ` + ${finishRewards}` : ''}</p>`;
    return `
    <div class="card starter-card chapter-card">
      <div class="section-head" style="margin:0 0 8px">
        <h2>الفصل الجاي</h2>
        <span class="hint">${ch.doneCount >= ch.total ? 'خلصت الفصل ✓' : `<bdi dir="ltr">${ch.doneCount}</bdi> من <bdi dir="ltr">${ch.total}</bdi>`}</span>
      </div>
      <p class="chapter-lead">دلوقتي كبّر مملكتك، وابني جيش يخلي الجيران يحسبوا لك حساب.</p>
      <div class="bar starter-bar"><span style="width:${pct}%"></span></div>
      <div class="starter-steps">${rows}</div>
      ${finish}
    </div>`;
  })();

  const campaignHtml = (() => {
    const c = state.campaign;
    if (!c) return '';
    const today = (c.days || []).find((d) => d.today) || null;
    const rewardText = Object.entries(c.dailyReward || {})
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `<bdi dir="ltr">${nf(v)}</bdi> ${RES_LABELS[k] || (k === 'dollars' ? 'دولار' : k)}`)
      .join(' · ');
    const finishText = Object.entries(c.finish || {})
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `<bdi dir="ltr">${nf(v)}</bdi> ${RES_LABELS[k] || (k === 'dollars' ? 'دولار' : k)}`)
      .join(' · ');
    const dayChips = (c.days || [])
      .map((d) => {
        const cls = d.claimed ? 'done' : d.today ? 'now' : d.done ? 'ready' : '';
        const mark = d.claimed ? '✓' : d.today ? 'النهارده' : d.done ? 'جاهز' : d.started ? 'فات' : 'مستني';
        return `<span class="camp-day ${cls}"><i>${d.label}</i><b>${mark}</b></span>`;
      })
      .join('');
    const left = Math.max(0, c.finishTarget - c.doneDays);
    const daysTotal = (c.days || []).length;
    const lead = c.daysLeft && c.daysLeft < daysTotal
      ? `باقي ${arCount(c.daysLeft, ['يوم واحد', 'يومين', 'أيام', 'يوم'])} في الحملة — مكافأة الختام مستنياك.`
      : c.desc;
    const finishBlock = c.finishClaimed
      ? '<span class="event-goal-note">خدت مكافأة الحملة ✓</span>'
      : c.finishReady
        ? `<button class="btn primary wide" data-campaign="finish" style="margin-top:10px">اقبض مكافأة الحملة · ${finishText}</button>`
        : `<p class="fine" style="margin:8px 0 0">باقي ${arCount(left, ['يوم واحد', 'يومين', 'أيام', 'يوم'])} على مكافأة الحملة: ${finishText}</p>`;
    return `
    <div class="card campaign-card">
      <div class="card-top">
        <div class="build-icon"><svg class="ic big"><use href="#icon-sword"/></svg></div>
        <div style="flex:1">
          <p class="build-name">${c.title}</p>
          <span class="build-lvl">${lead}</span>
          <span class="event-timer">بينتهي بعد <b data-countdown="${c.endsAt}">${fmtTime(Math.max(0, Math.round((c.endsAt - Date.now()) / 1000)))}</b></span>
        </div>
      </div>
      <div class="camp-days">${dayChips}</div>
      <div class="event-foot">
        <span class="event-task">هدف النهارده: <bdi dir="ltr">${today ? today.progress : 0}</bdi> من <bdi dir="ltr">${today ? today.target : 3}</bdi> هجمات</span>
        <span class="pill ${today && today.claimed ? 'win' : ''}">${today && today.claimed ? 'استلمت النهارده' : rewardText ? `+${rewardText}` : ''}</span>
      </div>
      ${c.canClaimToday ? `<button class="btn primary wide" data-campaign="day" style="margin-top:10px">استلم مكافأة اليوم · ${rewardText}</button>` : ''}
      ${finishBlock}
    </div>`;
  })();

  const eventHtml = state.event
    ? (() => {
        const ev = state.event;
        const goal = ev.goal || null;
        const goalPct = goal ? Math.round((goal.progress / goal.target) * 100) : 0;
        const goalReady = goal && goal.done && !goal.claimed;
        const goalBlock = goal
          ? `
      <div class="event-goal">
        <div class="event-goal-head">
          <span>هدف اليوم: <b><bdi dir="ltr">${goal.progress}</bdi> من <bdi dir="ltr">${goal.target}</bdi></b></span>
          <span class="event-goal-reward">+<bdi dir="ltr">${nf(goal.reward)}</bdi> دولار زيادة</span>
        </div>
        <div class="bar"><span style="width:${goalPct}%"></span></div>
        ${goal.claimed ? '<span class="event-goal-note">خدت مكافأة الهدف ✓</span>' : goalReady ? '<button class="btn primary small wide" data-event-goal="1" style="margin-top:8px">استلم مكافأة الهدف</button>' : ''}
      </div>`
          : '';
        const upcoming = (ev.upcoming || []).length
          ? `<div class="event-week">${ev.upcoming
              .map((u) => `<span class="ew-chip"><i>${u.label}</i>${u.title}</span>`)
              .join('')}</div>`
          : '';
        return `
    <div class="card event-card">
      <div class="card-top">
        <div class="build-icon"><svg class="ic big"><use href="#icon-sword"/></svg></div>
        <div style="flex:1">
          <p class="build-name">${ev.title}</p>
          <span class="build-lvl">${ev.desc}</span>
          ${ev.endsAt ? `<span class="event-timer">بينتهي بعد <b data-countdown="${ev.endsAt}">${fmtTime(Math.max(0, Math.round((ev.endsAt - Date.now()) / 1000)))}</b></span>` : ''}
        </div>
      </div>
      ${goalBlock}
      <div class="event-foot">
        <span class="event-task">${ev.actionLabel} وتاخد <b>${nf(ev.reward)} دولار</b></span>
        <span class="pill ${ev.claimed ? 'win' : ''}">${ev.claimed ? 'خدت المكافأة' : 'مستنياك'}</span>
      </div>
      ${upcoming}
    </div>`;
      })()
    : '';

  const firstBattleHtml =
    !state.battlesWon && state.army && state.army.total >= 15
      ? `
    <div class="card first-battle">
      <div class="card-top">
        <div class="build-icon"><svg class="ic big"><use href="#icon-sword"/></svg></div>
        <div style="flex:1">
          <p class="build-name">معركتك الأولى مستنياك</p>
          <span class="build-lvl">جيشك جاهز. اهجم على معسكر ضعيف على الخريطة وخد غنيمة وخبرة لأبطالك.</span>
        </div>
      </div>
      <button class="btn primary wide" data-screen-jump="map" style="margin-top:10px">روح للخريطة واختار هدف</button>
    </div>`
      : '';

  const spinHtml = (() => {
    const sp = state.spin;
    if (!sp) return '';
    return `
    <div class="card spin-card">
      <div class="card-top">
        <div class="build-icon"><svg class="ic big"><use href="#icon-gem"/></svg></div>
        <div style="flex:1">
          <p class="build-name">عجلة الحظ اليومية</p>
          <span class="build-lvl">${sp.available ? 'لفّة واحدة كل يوم — موارد أو دولارات.' : 'لفّيت النهارده. ارجع بكرة.'}</span>
        </div>
      </div>
      <button class="btn ${sp.available ? 'primary' : 'ghost'} wide" data-spin="1" style="margin-top:10px" ${sp.available ? '' : 'disabled'}>
        ${sp.available ? 'لفّ العجلة' : 'استلمت لفّة النهارده ✓'}
      </button>
    </div>`;
  })();

  const dailyHtml = `
    <div class="daily-banner ${state.daily.grantedNow ? 'fresh' : ''}">
      <svg class="ic"><use href="#icon-gem"/></svg>
      <span>${state.daily.grantedNow ? 'اتضاف لك' : 'رصيدك اليومي'} <b>${nf(state.daily.amount)} دولار</b> كل يوم</span>
    </div>`;

  const tier = cityTier(castle.level);
  const tierArt = (tier.variants && tier.variants[castle.level]) || tier.art;
  const hotspots = tier.spots.map((spot) => {
    const b = state.buildings.find((item) => item.key === spot.key);
    if (!b) return '';
    const prev = prevLevels.get(b.key);
    const levelled = prev !== undefined && b.level > prev;
    prevLevels.set(b.key, b.level);
    if (levelled) {
      setTimeout(() => sfx('coin'), 60);
      setTimeout(() => {
        const el = document.querySelector(`.hotspot[data-open="${b.key}"]`);
        if (el) el.classList.remove('levelup');
      }, 1600);
    }
    const ready = !b.busy && !b.maxed && !b.locked && b.nextCost && canAfford(b.nextCost);
    return `<button class="hotspot ${b.busy ? 'busy' : ''} ${levelled ? 'levelup' : ''} ${ready ? 'ready' : ''}" style="left:${spot.x}%;top:${spot.y}%" data-open="${b.key}">
        <span class="badge">${b.level}</span>
        ${ready ? '<span class="ready-dot"></span>' : ''}
        <span class="hlabel">${b.name}</span>
      </button>`;
  }).join('');

  const def = state.defense || {};
  const trapCount = def.traps || 0;
  const trapIcons = Array.from({ length: Math.min(14, Math.max(0, trapCount)) }, () => '<span></span>').join('');
  const trapHtml = trapCount
    ? `<div class="trap-line" title="${nf(trapCount)} فخ">${trapIcons}<b>${nf(trapCount)} فخ</b></div>`
    : '';
  const defStrip = `
    <div class="def-strip">
      <button class="def-chip" data-open="wall">
        <svg class="ic"><use href="#icon-shield"/></svg>
        <span>السور <b>${def.wallLevel || 1}</b></span>
        <i>${def.wallBonusPercent > 0 ? `<bdi dir="ltr">+${def.wallBonusPercent}%</bdi> دفاع` : 'زوّده · <bdi dir="ltr">+6%</bdi> دفاع'}</i>
      </button>
      <button class="def-chip" data-open="tower">
        <svg class="ic"><use href="#icon-flag"/></svg>
        <span>الأبراج <b>${def.towerLevel || 1}</b></span>
        <i>${def.towerPower > 0 ? `<bdi dir="ltr">+${nf(def.towerPower)}</bdi> قوة` : 'زوّده · <bdi dir="ltr">+4%</bdi> دفاع'}</i>
      </button>
      <button class="def-chip traps" data-traps="10">
        <svg class="ic"><use href="#icon-sword"/></svg>
        <span>الفخاخ <b>${nf(trapCount)}</b></span>
        <i>${trapCount ? 'زوّد 10 فخاخ' : 'زوّد أول فخ'}</i>
      </button>
    </div>`;

  $('#screen').innerHTML = `
    <div class="section-head"><h2>المدينة</h2><span class="hint">القلعة مستوى ${castle.level}</span></div>
    <p class="chronicle">${cityChronicle(castle.level)}</p>
    <button class="next-step" data-screen-jump="${nextStep.screen}" data-jump-sel="${nextStep.sel || ''}">
      <span class="ns-body">
        <span class="ns-label">خطوتك الجاية</span>
        <span class="ns-text">${nextStep.text}</span>
      </span>
      <span class="ns-cta">${nextStep.cta}</span>
    </button>
    ${raidHtml}
    <div class="city-scene">
      <img class="scene-img" src="/art/${tierArt}" alt="مدينتك" fetchpriority="high">
      ${hotspots}
      ${trapHtml}
      <span class="scene-hint">دوس على أي مبنى عشان ترفّعه</span>
    </div>
    ${defStrip}
    ${starterHtml}
    ${chapterHtml}
    ${firstBattleHtml}
    ${campaignHtml}
    ${spinHtml}
    ${dailyHtml}
    ${eventHtml}
    ${questsHtml}
    ${pathsHtml}
    ${jobsHtml}
  `;
  preloadCityArt(cityTier(castle.level + 2));
}

// كل مرحلة في المدينة ليها لوحة فنية خاصة بيها ومواضع مبانيها.
// القلعة مستوى 1-2 = قرية صغيرة، 3-4 = بلدة، 5+ = قلعة السلطان.
const CITY_TIERS = [
  {
    fromLevel: 1,
    art: 'city-tier1.jpg',
    // مستوى 2 في نفس المرحلة بيبان فيه تطوير بسيط في القرية
    variants: { 2: 'city-tier1-l2.jpg' },
    spots: [
      { key: 'castle', x: 46, y: 14 },
      { key: 'farm', x: 17, y: 37 },
      { key: 'mine', x: 85, y: 17 },
      { key: 'warehouse', x: 67, y: 36 },
      { key: 'barracks', x: 48, y: 43 },
      { key: 'sawmill', x: 80, y: 53 },
      { key: 'foundry', x: 87, y: 81 },
      { key: 'tower', x: 50, y: 70 },
      { key: 'wall', x: 18, y: 65 },
    ],
  },
  {
    fromLevel: 3,
    art: 'city-tier2.jpg',
    spots: [
      { key: 'castle', x: 49, y: 12 },
      { key: 'farm', x: 14, y: 27 },
      { key: 'mine', x: 87, y: 15 },
      { key: 'warehouse', x: 72, y: 31 },
      { key: 'barracks', x: 49, y: 36 },
      { key: 'sawmill', x: 72, y: 58 },
      { key: 'foundry', x: 87, y: 81 },
      { key: 'tower', x: 52, y: 65 },
      { key: 'wall', x: 23, y: 70 },
    ],
  },
  {
    fromLevel: 5,
    art: 'city-tier3.jpg',
    spots: [
      { key: 'castle', x: 49, y: 9 },
      { key: 'farm', x: 14, y: 31 },
      { key: 'mine', x: 86, y: 15 },
      { key: 'warehouse', x: 69, y: 29 },
      { key: 'barracks', x: 45, y: 41 },
      { key: 'sawmill', x: 70, y: 58 },
      { key: 'foundry', x: 87, y: 77 },
      { key: 'tower', x: 58, y: 65 },
      { key: 'wall', x: 17, y: 70 },
    ],
  },
  {
    fromLevel: 7,
    art: 'citadel.jpg',
    spots: [
      { key: 'castle', x: 50, y: 25 },
      { key: 'farm', x: 17, y: 42 },
      { key: 'mine', x: 85, y: 15 },
      { key: 'warehouse', x: 24, y: 22 },
      { key: 'barracks', x: 43, y: 57 },
      { key: 'sawmill', x: 82, y: 35 },
      { key: 'foundry', x: 72, y: 62 },
      { key: 'tower', x: 92, y: 80 },
      { key: 'wall', x: 30, y: 78 },
    ],
  },
];

const prevLevels = new Map();

function cityTier(castleLevel) {
  let chosen = CITY_TIERS[0];
  for (const tier of CITY_TIERS) if (castleLevel >= tier.fromLevel) chosen = tier;
  return chosen;
}

let preloadedTier = '';
function preloadCityArt(tier) {
  if (preloadedTier === tier.art) return;
  preloadedTier = tier.art;
  const img = new Image();
  img.src = '/art/' + tier.art;
}

function openBuildingSheet(key) {
  const b = state.buildings.find((item) => item.key === key);
  if (!b) return;
  const prodLine = b.produces
    ? Object.entries(b.produces)
        .map(([res, value]) => `<span class="build-prod"><svg class="ic"><use href="#${RES_ICONS[res]}"/></svg><bdi dir="ltr">+${nf(value)} ${RES_LABELS[res]}/ساعة</bdi></span>`)
        .join(' ')
    : ltrFix(b.desc);
  const canBuild = !b.maxed && !b.locked && !b.busy && canAfford(b.nextCost);
  const modal = $('#modal');
  modal.className = 'modal sheet';
  modal.innerHTML = `
    <div class="sheet-card">
      <div class="sheet-handle"></div>
      <div class="sheet-title">
        <h2 class="modal-title">${b.name}</h2>
        <span class="pill">مستوى ${b.level}</span>
      </div>
      <p class="sheet-meta">${prodLine}</p>
      ${key === 'warehouse' ? `<p class="sheet-meta" style="margin-top:2px">سعة مخزنك دلوقتي <bdi dir="ltr">${nf(state.city.capacity)}</bdi> لكل مورد أساسي (ذهب/طعام/خشب).</p>` : ''}
      ${!b.maxed && b.gain && b.gain.length ? `<div class="gain-line"><span class="gain-label">المستوى الجاي</span>${b.gain.map((g) => `<span class="gain-chip">${ltrFix(g)}</span>`).join('')}</div>` : ''}
      ${b.maxed ? '' : `<div class="cost-line" style="margin:8px 0">${costHtml(b.nextCost)}</div>`}
      <div class="sheet-actions">
        ${
          b.maxed
            ? '<button class="btn ghost wide" disabled>أقصى مستوى</button>'
            : b.locked
              ? `<button class="btn ghost wide" disabled>${b.lockHint}</button>`
              : b.busy
                ? '<button class="btn ghost wide" disabled>بيتبني دلوقتي…</button>'
                : `<button class="btn primary wide" data-build="${b.key}" ${canBuild ? '' : 'disabled'}>ترقية · ${fmtTime(b.nextSeconds)}</button>`
        }
        <button class="btn ghost wide" id="close-sheet">إغلاق</button>
      </div>
    </div>`;
  $('#close-sheet').onclick = closeModal;
  modal.onclick = (event) => { if (event.target === modal) closeModal(); };
}

function renderArmy() {
  const training = state.jobs.filter((j) => j.kind === 'troops');
  const queue = training.length ? `<div class="card" style="margin-bottom:12px">${training.map(jobBlock).join('')}</div>` : '';

  const comp = state.troops.map((t) => ({ key: t.key, name: t.name, count: t.count || 0 }));
  const compTotal = comp.reduce((a, b) => a + b.count, 0);
  const compTip = (() => {
    if (!compTotal) return 'لسه مفيش جنود. ابدأ بمشاة — هما خط الدفاع الأول وأرخص تدريب.';
    const missing = comp.find((c) => !c.count);
    if (missing && missing.key === 'archer') return 'معندكش رماة. الرماة بيضربوا من بعيد وبيفيدوا ضد المشاة.';
    if (missing && missing.key === 'cavalry') return 'معندكش فرسان. الفرسان بتكسر الرماة وبتوصل بسرعة.';
    if (missing && missing.key === 'infantry') return 'معندكش مشاة. المشاة هي خط الدفاع اللي بيحمي الباقي.';
    return 'تشكيلة متوازنة. لو بتواجه مشاة كتير، زوّد الرماة.';
  })();
  const compHtml = `
    <div class="card comp-card">
      <div class="section-head" style="margin:0 0 8px"><h2>تشكيلتك</h2><span class="hint">قوة ${nf(state.army.power)}</span></div>
      <div class="comp-bar">
        ${comp
          .map(
            (c) =>
              `<span class="comp-seg ${c.key}" style="width:${compTotal ? (c.count / compTotal) * 100 : 0}%"></span>`
          )
          .join('')}
      </div>
      <div class="comp-legend">
        ${comp.map((c) => `<span><i class="${c.key}"></i>${c.name} <b dir="ltr">${nf(c.count)}</b></span>`).join('')}
      </div>
      <p class="fine" style="margin-top:6px">${compTip}</p>
      <p class="fine" style="margin-top:4px">الحلقة: مشاة تكسر الفرسان · فرسان تكسر الرماة · رماة تكسر المشاة.</p>
    </div>`;

  const cards = state.troops
    .map((t) => {
      const qty = trainQty[t.key] || 1;
      const cost = {};
      for (const [res, per] of Object.entries(t.cost)) cost[res] = per * qty;
      const affordable = canAfford(cost);
      const busy = state.army.trainingBusy;
      return `
        <article class="card troop-card">
          <div class="troop-head">
            <div class="troop-title">
              <div class="build-icon"><svg class="ic big"><use href="#icon-${t.key}"/></svg></div>
              <div>
                <p class="build-name">${t.name}</p>
                <span class="build-lvl">عندك ${nf(t.count)}</span>
              </div>
            </div>
          </div>
          <p class="troop-desc">${ltrFix(t.desc)}</p>
          <div class="stats">
            <span>هجوم ${t.atk}</span>
            <span>دفاع ${t.def}</span>
            <span>تدريب ${arCount(t.secondsPerUnit, ['ثانية واحدة', 'ثانيتين', 'ثواني', 'ثانية'])} للجندي</span>
          </div>
          <div class="stats" style="margin-top:-4px">
            <span class="beats">يقوّي على ${t.beatsName}</span>
            <span class="loses">ضعيف ضد ${t.losesToName}</span>
          </div>
          <div class="cost-line" style="margin-bottom:8px">${costHtml(cost)}</div>
          <div class="train-row">
            <div class="stepper">
              <button data-qty="${t.key}" data-delta="-5">−</button>
              <input type="number" inputmode="numeric" min="1" max="200" value="${qty}" data-qty-input="${t.key}">
              <button data-qty="${t.key}" data-delta="5">+</button>
            </div>
            <button class="btn primary" style="flex:1" data-train="${t.key}" ${busy || !affordable ? 'disabled' : ''}>
              ${busy ? 'الثكنة مشغولة' : `درّب ${nf(qty)}`}
            </button>
          </div>
        </article>`;
    })
    .join('');

  const hero = state.hero;
  const heroPct = Math.round((hero.xp / hero.xpForNext) * 100);
  const heroHtml = `
    <div class="card hero-card">
      <div class="card-top">
        <div class="build-icon hero-icon"><svg class="ic big"><use href="#icon-sword"/></svg></div>
        <div style="flex:1">
          <p class="build-name">القائد · مستوى ${hero.level}</p>
          <span class="build-lvl"><bdi dir="ltr">+${hero.bonusPercent}%</bdi> قوة هجوم للجيش كله</span>
        </div>
      </div>
      <div class="bar" style="margin-top:10px"><span style="width:${heroPct}%"></span></div>
      <span class="build-lvl" style="display:block;margin-top:5px">خبرة <bdi dir="ltr">${nf(hero.xp)}</bdi> من <bdi dir="ltr">${nf(hero.xpForNext)}</bdi></span>
    </div>`;

  const heroes = state.heroes || [];
  const heroesSorted = [...heroes].sort((a, b) => b.bonusPercent - a.bonusPercent || b.level - a.level);
  const bestHero = heroesSorted[0] || null;
  const bestBonus = bestHero ? Math.max(1, bestHero.bonusPercent) : 1;
  const heroesHtml = heroes.length
    ? `<div class="section-head" style="margin-top:14px"><h2>الأبطال</h2><span class="hint">${arCount(heroes.length, ['بطل واحد', 'بطلين', 'أبطال', 'بطل'])}</span></div>
       ${bestHero ? `<p class="hero-best">أقوى بطل عندك: <b>${bestHero.name}</b> <span class="hb-pct" dir="ltr">+${bestHero.bonusPercent}%</span> هجوم للجيش كله</p>` : ''}
       <div class="hero-list">
         ${heroesSorted
           .map(
             (h) => `
           <div class="card hero-unit">
             <div class="hero-card-art" data-open-hero="${h.key}">
               <img class="hero-portrait" src="/art/hero-${HERO_ART[h.key]}.jpg" alt="${h.name}" loading="lazy">
               <div style="flex:1">
                 <div style="display:flex;align-items:center;gap:6px">
                   <p class="build-name">${h.name}</p>
                   <span class="rarity">${h.rarity}</span>
                 </div>
                 <span class="build-lvl">${RES_UNIT_NAMES[h.unit] || h.unit} · مستوى ${h.level}</span>
               </div>
             </div>
             <div class="hero-bonus-bar"><span style="width:${Math.round((h.bonusPercent / bestBonus) * 100)}%"></span></div>
             <p class="troop-desc" style="margin:6px 0 0">${ltrFix(h.desc)}</p>
             <div class="train-row" style="margin-top:8px">
               <span class="build-lvl" style="flex:1">مستوى ${h.level} · <bdi dir="ltr">+${h.bonusPercent}%</bdi> · خبرة <bdi dir="ltr">${nf(h.xp)}</bdi> من <bdi dir="ltr">${nf(h.xpForNext)}</bdi></span>
               <button class="btn ghost small" data-hero="${h.key}">
                 ترقية · <bdi dir="ltr">${nf(h.upgradeCost)}</bdi> فضة
               </button>
             </div>
           </div>`
           )
           .join('')}
       </div>`
    : '';

  const rec = state.recruit || null;
  const recruitHtml = rec
    ? `
    <div class="card recruit-card">
      <div class="card-top">
        <div class="build-icon"><svg class="ic big"><use href="#icon-gem"/></svg></div>
        <div style="flex:1">
          <p class="build-name">صندوق الأبطال</p>
          <span class="build-lvl">سحب بطل مقابل <bdi dir="ltr">${nf(rec.cost)}</bdi> فضة · عندك <bdi dir="ltr">${rec.owned}</bdi> من <bdi dir="ltr">${rec.total}</bdi></span>
        </div>
      </div>
      <div class="recruit-odds">
        ${Object.entries(rec.odds || {})
          .map(([rarity, pct]) => `<span class="ro-chip r-${rarity}"><bdi dir="ltr">${rarity} ${pct}%</bdi></span>`)
          .join('')}
      </div>
      <button class="btn primary wide" data-recruit="1" ${(state.city.silver || 0) < rec.cost ? 'disabled' : ''} style="margin-top:10px">
        ${(state.city.silver || 0) < rec.cost ? `محتاج <bdi dir="ltr">${nf(rec.cost)}</bdi> فضة` : 'اسحب بطل'}
      </button>
      <p class="fine" style="margin:8px 0 0">${(state.city.silver || 0) < rec.cost ? 'الفضة بتيجي من غنائم المعارك ومن المخزن — اهجم على معسكر وهتلاقيها في التقرير.' : 'لو طلع بطل عندك، بيرجع لك فضة بدله.'}</p>
    </div>`
    : '';

  $('#screen').innerHTML = `
    <div class="section-head"><h2>الثكنة</h2><span class="hint">قوة الجيش ${nf(state.army.power)}</span></div>
    ${queue}
    ${heroHtml}
    ${recruitHtml}
    ${heroesHtml}
    <div class="card army-summary">
      <div class="sum-item"><span class="sum-label">إجمالي الجنود</span><span class="sum-value">${nf(state.army.total)}</span></div>
      <div class="sum-item"><span class="sum-label">قوة الهجوم</span><span class="sum-value" style="color:var(--gold-2)">${nf(state.army.power)}</span></div>
    </div>
    ${compHtml}
    ${cards}
  `;
}

function difficulty(target) {
  const power = target.yourPower;
  if (power <= 0) return { label: 'مفيش جيش', cls: 'hard' };
  const ratio = target.power / power;
  if (ratio < 0.5) return { label: 'سهل', cls: 'win' };
  if (ratio < 0.9) return { label: 'متوازن', cls: '' };
  if (ratio < 1.3) return { label: 'صعب', cls: 'hard' };
  return { label: 'مستحيل', cls: 'hard' };
}

function tileClass(tile) {
  if (tile.mine) return 'mine';
  if (tile.city) return tile.city.mine ? 'city' : 'enemy city';
  return tile.type;
}

function marchRows(marches) {
  return (marches || [])
    .map(
      (m) => `
    <div class="march-row ${m.outgoing ? '' : 'incoming'}">
      <span>${m.outgoing ? (m.kind === 'scout' ? 'جاسوس رايح' : 'جيش رايح') : (m.kind === 'scout' ? 'جاسوس جاي' : 'هجوم جاي')} · ${m.opponent}</span>
      <span class="job-time" data-countdown="${m.arriveAt}">${fmtTime(m.remaining)}</span>
    </div>`
    )
    .join('');
}

function renderMap() {
  const w = state.world;
  if (!w) {
    $('#screen').innerHTML = '<div class="empty">الخريطة لسه بتحمّل…</div>';
    return;
  }
  const markers = w.map.tiles
    .filter((t) => t.field || t.city)
    .map((t) => {
      // نثبّت العلامات جوه حدود الخريطة عشان ما تتقصّش على الحواف
      const clamp = (v) => Math.max(6.5, Math.min(93.5, v));
      const left = clamp(((t.x + 0.5) / w.map.width) * 100);
      const top = clamp(((t.y + 0.5) / w.map.height) * 100);
      // علامات على الحواف: نزحزح اللافتة لجوه عشان ما تتقصّش
      const edge = left > 70 ? ' edge-r' : left < 30 ? ' edge-l' : '';
      if (t.city) {
        const myTag = w.alliance && w.alliance.tag;
        const allied = myTag && t.city.tag === myTag && !t.city.mine;
        const cls = t.city.mine ? 'city mine' : allied ? 'city allied' : 'city enemy';
        const shortName = t.city.name.length > 11 ? `${t.city.name.slice(0, 10)}…` : t.city.name;
        const label = t.city.mine
          ? 'مدينتك'
          : `${shortName}${t.city.tag ? ` [${t.city.tag}]` : ''}`;
        const banner =
          t.city.mine && w.alliance
            ? `<img class="marker-banner" src="${bannerFor(w.alliance.tag + w.alliance.name)}" alt="">`
            : '';
        const front = cls === 'city enemy' ? '<span class="front-ring"></span>' : '';
        return `<button class="marker ${cls}${edge}" style="left:${left}%;top:${top}%" data-tile="${t.id}">
            ${banner}${front}
            <span class="dot"><svg class="ic"><use href="#icon-castle"/></svg></span>
            <span class="mlabel">${label}</span>
          </button>`;
      }
      const fieldName = RES_LABELS[t.field] || '';
      const owner = t.occupiedByMe ? 'ليك' : t.occupiedByOther ? 'محتلة' : '';
      return `<button class="marker ${t.type}${edge}" style="left:${left}%;top:${top}%" data-tile="${t.id}">
          <span class="dot"><svg class="ic"><use href="#${RES_ICONS[t.field]}"/></svg></span>
          ${fieldName ? `<span class="flabel">${fieldName}${owner ? ` · ${owner}` : ''}</span>` : ''}
        </button>`;
    })
    .join('');

  const myTile = w.map.tiles.find((t) => t.mine);
  const distOf = (t) => Math.max(Math.abs(t.x - myTile.x), Math.abs(t.y - myTile.y));
  let targets = [];
  if (myTile) {
    const cities = w.map.tiles
      .filter((t) => t.city && !t.city.mine)
      .map((t) => ({ tile: t, dist: distOf(t) }))
      .sort((a, b) => a.dist - b.dist);
    const fields = w.map.tiles
      .filter((t) => t.field && !t.occupiedByMe)
      .map((t) => ({ tile: t, dist: distOf(t) }))
      .sort((a, b) => a.dist - b.dist);
    // هدف مدينة قريب + حقول متنوعة، مش تلات حقول ذهب ورا بعض
    if (cities[0]) targets.push(cities[0]);
    for (const f of fields) {
      if (targets.length >= 3) break;
      if (!targets.some((p) => p.tile.field === f.tile.field)) targets.push(f);
    }
    for (const f of fields) {
      if (targets.length >= 3) break;
      if (!targets.includes(f)) targets.push(f);
    }
    targets.sort((a, b) => a.dist - b.dist);
  }
  const targetsHtml = targets.length
    ? `<div class="card near-targets">
        <div class="section-head" style="margin:0 0 8px"><h2>أقرب أهداف</h2><span class="hint">من مدينتك</span></div>
        ${targets
          .map(({ tile, dist }) => {
            const isCity = !!tile.city;
            const name = isCity
              ? `${tile.city.name}${tile.city.tag ? ` [${tile.city.tag}]` : ''}`
              : `${RES_LABELS[tile.field] || 'حقل'}${tile.occupiedByOther ? ' · محتل' : ' · فاضي'}`;
            const icon = isCity ? 'icon-castle' : RES_ICONS[tile.field] || 'icon-gem';
            return `<div class="near-row">
              <span class="near-ic ${isCity ? 'city' : 'field'}"><svg class="ic"><use href="#${icon}"/></svg></span>
              <span class="near-name">${name}</span>
              <span class="near-dist">${distLabel(dist)}</span>
              <button class="btn ghost small" data-tile="${tile.id}">${isCity ? 'استهدف' : 'احتل'}</button>
            </div>`;
          })
          .join('')}
      </div>`
    : '';

  const marches = marchRows(w.marches);

  const myFields = w.map.fieldsUsed || 0;
  const freeFields = (w.map.tiles || []).filter((t) => t.field && !t.city && !t.occupiedByMe && !t.occupiedByOther);
  const nearestFree = freeFields.slice().sort((a, b) => (a.distance || 0) - (b.distance || 0))[0];
  const fieldsFull = myFields >= (w.map.maxFields || 0);
  let fieldCard = '';
  if (myFields === 0 && nearestFree) {
    fieldCard = `<div class="card field-hint-card">
      <div class="section-head" style="margin:0 0 6px"><h2>لسه مفيش حقل ليك</h2><span class="hint"><bdi dir="ltr">+${nf(w.fieldOutputPerHour)}/ساعة</bdi></span></div>
      <p class="sheet-meta">الحقول بتزود إنتاجك طول ما هي محتلة. أقرب حقل فاضي على بعد <bdi dir="ltr">${nf(nearestFree.distance)}</bdi> خانة، وبيطلّع ${RES_LABELS[nearestFree.field] || 'مورد'}.</p>
      <button class="btn primary wide" data-tile="${nearestFree.id}">روح للحقل الأقرب</button>
    </div>`;
  } else if (fieldsFull) {
    fieldCard = `<div class="card field-hint-card">
      <div class="section-head" style="margin:0 0 6px"><h2>وصلت لحد الحقول</h2><span class="hint"><bdi dir="ltr">${myFields}</bdi> من <bdi dir="ltr">${w.map.maxFields}</bdi></span></div>
      <p class="sheet-meta">مش هتقدر تحتل حقل جديد غير لما ترقّي قلعتك — كل مستويين قلعة بيفتحوا حقل جديد.</p>
      <button class="btn ghost wide" data-screen-jump="city" data-jump-sel=".city-scene">رقّي القلعة</button>
    </div>`;
  }

  $('#screen').innerHTML = `
    <div class="section-head"><h2>الخريطة</h2><span class="hint">حقولك <bdi dir="ltr">${myFields}</bdi> من <bdi dir="ltr">${w.map.maxFields}</bdi></span></div>
    ${fieldCard}
    ${marches}
    <div class="world-map">
      <img class="map-img" src="/art/worldmap-v2.jpg" alt="خريطة العالم" loading="lazy">
      <span class="map-vignette"></span>
      <span class="map-compass"><b>N</b></span>
      ${markers}
    </div>
    <div class="map-legend">
      <span><i class="lg mine"></i>مدينتك</span>
      <span><i class="lg allied"></i>حلفاء</span>
      <span><i class="lg enemy"></i>أعداء</span>
      <span><i class="lg field"></i>حقول</span>
    </div>
    ${targetsHtml}
    <p class="fine" style="text-align:center;margin-top:8px">دوس على حقل عشان تحتله، أو على مدينة لاعب عشان تتجسس أو تهجم.</p>
  `;
}

function openTile(tileId) {
  const w = state.world;
  const tile = w.map.tiles.find((t) => t.id === tileId);
  if (!tile) return;
  const modal = $('#modal');
  let body = '';

  if (tile.city && tile.city.mine) {
    body = `
      <div class="sheet-title"><h2 class="modal-title">مدينتك</h2><span class="pill win">انت هنا</span></div>
      <p class="sheet-meta">${tile.city.name}</p>`;
  } else if (tile.city) {
    body = `
      <div class="sheet-title"><h2 class="modal-title">${tile.city.name}</h2>
        ${tile.city.tag ? `<span class="ally-tag">${tile.city.tag}</span>` : ''}
      </div>
      <p class="sheet-meta">على بعد ${distLabel(tile.city.distance)} · الوصول بعد ~${fmtTime(Math.max(3, tile.city.distance * (w.map.travelSecondsPerTile || 8)))} · ${tile.city.shield ? 'محمي (لاعب جديد)' : 'مفتوح للهجوم'}</p>
      ${
        typeof tile.city.defensePower === 'number'
          ? `<div class="target-compare">
              <span>دفاعهم <b dir="ltr">${nf(tile.city.defensePower)}</b></span>
              <span class="tc-vs">ضد</span>
              <span>جيشك <b dir="ltr">${nf((state.army && state.army.power) || 0)}</b></span>
            </div>`
          : ''
      }
      <div class="sheet-actions">
        <button class="btn ghost wide" data-scout="${tile.id}">ابعت جاسوس</button>
        <button class="btn primary wide" data-pvp="${tile.id}" ${tile.city.shield ? 'disabled' : ''}>
          ${tile.city.shield ? 'محمي دلوقتي' : 'اهجم على المدينة'}
        </button>
        ${tile.city.shield ? '<p class="warn">اللاعب ده لسه جديد وعليه حماية. استنى الحماية تخلص.</p>' : ''}
      </div>`;
  } else if (tile.field) {
    const occupied = tile.occupiedByMe
      ? '<span class="pill win">بتاعك</span>'
      : tile.occupiedByOther
        ? `<span class="pill hard">محتل من ${tile.occupiedByName}</span>`
        : '';
    body = `
      <div class="sheet-title"><h2 class="modal-title">${tile.fieldLabel}</h2>${occupied}</div>
      <p class="sheet-meta">+${nf(w.fieldOutputPerHour)} ${RES_LABELS[tile.field]} في الساعة طول ما هو محتل${
        typeof tile.distance === 'number' ? ` · على بعد ${distLabel(tile.distance)}` : ''
      }.</p>
      <div class="sheet-actions">
        ${
          tile.occupiedByMe
            ? `<button class="btn ghost wide" data-release="${tile.id}">سِيب الحقل</button>`
            : `<button class="btn primary wide" data-occupy="${tile.id}" ${tile.occupiedByOther ? 'disabled' : ''}>احتلي الحقل</button>`
        }
      </div>`;
  } else {
    body = `
      <div class="sheet-title"><h2 class="modal-title">أرض فاضية</h2></div>
      <p class="sheet-meta">مفيش حاجة هنا. الحقول والمدن بتظهر بألوان على الخريطة.</p>`;
  }

  modal.className = 'modal sheet';
  modal.innerHTML = `<div class="sheet-card"><div class="sheet-handle"></div>${body}
    <button class="btn ghost wide" id="close-sheet" style="margin-top:12px">إغلاق</button></div>`;
  $('#close-sheet').onclick = closeModal;
  modal.onclick = (event) => { if (event.target === modal) closeModal(); };
}

// ---------- شاشة التحالف ----------
function bannerFor(seed) {
  const text = String(seed || '');
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 9973;
  return '/art/banner-' + ((h % 4) + 1) + '.jpg';
}


/* ---------- دليل سريع لأول مرة ---------- */
let tourChecked = false;
function maybeSpotlight(tries) {
  const attempt = tries || 0;
  if (!state || !state.starter || !state.starter.claimed) return;
  if (localStorage.getItem(COACH_KEY)) return;
  if (document.querySelector('.tour-card') || document.querySelector('.spot-tip')) return;
  if (!localStorage.getItem(TOUR_KEY)) return; // الجولة بتتفتح بعد كارت الدليل
  // ما نفتحهاش لو اللاعب ساب المدينة أو فتح نافذة — بنستنى لحد ما يفضى
  setTimeout(() => {
    if (!state || localStorage.getItem(COACH_KEY)) return;
    const modal = document.querySelector('#modal');
    if (modal && !modal.classList.contains('hidden')) {
      if (attempt < 40) return maybeSpotlight(attempt + 1); // نجرّب تاني كل تلات ثواني لمدة دقيقتين
      return;
    }
    if (screen !== 'city') {
      if (attempt < 40) return maybeSpotlight(attempt + 1);
      return;
    }
    startCoach(false);
  }, attempt ? 3000 : 700);
}

function maybeTour() {
  if (tourChecked) return;
  if (!state || !state.starter || !state.starter.claimed) return;
  tourChecked = true;
  if (!localStorage.getItem(TOUR_KEY) && !document.querySelector('.tour-card')) {
    setTimeout(() => {
      if (!document.querySelector('.tour-card')) showTour(false);
    }, 900);
  }
  // الجولة الموجَّهة بتكمل حتى لو كارت الدليل اتشاف قبل كده (رجع للعبة بعد ما قفل التاب)
  setTimeout(() => maybeSpotlight(), 2600);
}


/* ---------- جلسة البداية الموجَّهة: هدف واحد مضاء بالمرة، أول خمس دقايق ---------- */
const COACH_KEY = 'swords_coach_v2';
const COACH_START_KEY = 'swords_coach_start';
const COACH_STEP_KEY = 'swords_coach_step';
const COACH_SECONDS = 5 * 60;

const COACH_STEPS = [
  {
    screen: 'city',
    sel: '.city-scene',
    title: 'ابنِ أول مبنى',
    text: 'المباني المضاءة جوه المدينة دوس عليها وارفع مستواها. البناء بياخد ثواني وبيفتح لك حاجات أكتر.',
    goLabel: 'روح للمدينة',
  },
  {
    screen: 'army',
    sel: '.troop-card',
    title: 'درّب أول جنود',
    text: 'دوس «درّب» على المشاة. من غير جيش مفيش غنيمة ولا دفاع.',
    goLabel: 'روح للثكنة',
  },
  {
    screen: 'map',
    sel: '.near-targets, .world-map',
    title: 'اختار هدف قريب',
    text: 'دوس على حقل فاضي عشان تحتله، أو على معسكر عشان تهجم وتاخد غنيمة.',
    goLabel: 'روح للخريطة',
  },
  {
    screen: 'city',
    sel: '.starter-card',
    title: 'استلم مكافأتك',
    text: 'خط البداية فيه مهام صغيرة ومكافآت جاهزة. دوس «استلم» على أي خطوة خلصتها.',
    goLabel: 'روح للمدينة',
  },
];

const COACH_CHECKS = ['build', 'troops', 'moves', 'claims'];
let coach = { active: false, index: 0, base: null, startedAt: 0, drawn: -1, retry: null, autoFor: -1, scrollFor: -1 };

function coachSig(s) {
  const levels = (s.buildings || []).reduce((a, b) => a + (b.level || 0), 0);
  const jobs = s.jobs || [];
  const troopJobs = jobs.filter((j) => j.kind === 'troops').length;
  const w = s.world || {};
  return {
    build: levels + jobs.length,
    troops: ((s.army && s.army.total) || 0) + troopJobs,
    moves: (w.marches || []).length + (w.fieldsUsed || 0) + (s.battlesWon || 0),
    claims: (s.starter && s.starter.doneCount) || 0,
  };
}

function coachLeft() {
  return COACH_SECONDS - Math.round((Date.now() - coach.startedAt) / 1000);
}

function coachCleanup() {
  document.querySelectorAll('.spot-hole, .spot-tip').forEach((el) => el.remove());
  coach.drawn = -1;
}

function coachLater(ms) {
  coachCleanup();
  if (coach.retry) clearTimeout(coach.retry);
  coach.retry = setTimeout(() => {
    coach.retry = null;
    positionCoach();
  }, ms || 600);
}

function startCoach(force) {
  if (!force && localStorage.getItem(COACH_KEY)) return;
  if (!state) return;
  const saved = Number(localStorage.getItem(COACH_START_KEY) || 0);
  const fresh = saved && Date.now() - saved < COACH_SECONDS * 1000;
  coach.active = true;
  coach.index = Math.min(Number(localStorage.getItem(COACH_STEP_KEY) || 0) || 0, COACH_STEPS.length - 1);
  coach.startedAt = fresh ? saved : Date.now();
  coach.base = coachSig(state);
  localStorage.setItem(COACH_START_KEY, String(coach.startedAt));
  renderCoachStep();
}

function endCoach(reason) {
  coach.active = false;
  coachCleanup();
  if (coach.retry) {
    clearTimeout(coach.retry);
    coach.retry = null;
  }
  localStorage.setItem(COACH_KEY, 'done');
  localStorage.removeItem(COACH_STEP_KEY);
  if (reason === 'done') toast('خلصت جولة البداية. العب براحتك، وأي حاجة تحتاجها في «المزيد».');
}

function advanceCoach() {
  coach.index += 1;
  coach.scrollFor = -1;
  if (coach.index >= COACH_STEPS.length) return endCoach('done');
  localStorage.setItem(COACH_STEP_KEY, String(coach.index));
  coach.base = coachSig(state);
  sfx('coin');
  renderCoachStep();
}

function checkCoach(next) {
  if (!coach.active || !next) return;
  if (coachLeft() <= 0) return endCoach('time');
  const key = COACH_CHECKS[coach.index];
  const now = coachSig(next);
  if (coach.base && now[key] > coach.base[key]) advanceCoach();
}

function renderCoachStep() {
  coachCleanup();
  if (!coach.active) return;
  const modal = document.querySelector('#modal');
  if (modal && !modal.classList.contains('hidden')) return coachLater(700); // ما نقاطعش نافذة مفتوحة
  setTimeout(() => {
    if (coach.active) positionCoach();
  }, 220);
}

function positionCoach() {
  if (!coach.active || !state) return;
  const modal = document.querySelector('#modal');
  if (modal && !modal.classList.contains('hidden')) return coachLater(700);
  const step = COACH_STEPS[coach.index];
  if (!step) return endCoach('done');
  if (step.screen && screen !== step.screen && coach.autoFor !== coach.index) {
    // أول مرة للخطوة: نوديه بنفسنا. لو هو اللي لفّ بعد كده، منسحبهوش — بنسيب له زرار
    coach.autoFor = coach.index;
    screen = step.screen;
    render();
    return;
  }
  const sameScreen = !step.screen || screen === step.screen;
  let rect = null;
  if (sameScreen) {
    const target = document.querySelector(step.sel);
    if (target) {
      const r = target.getBoundingClientRect();
      // الهدف برة الشاشة؟ ننزّل عليه مرة واحدة، وبعدها نرسم
      if ((r.bottom < 90 || r.top > window.innerHeight - 90) && coach.scrollFor !== coach.index) {
        coach.scrollFor = coach.index;
        coachCleanup();
        target.scrollIntoView({ block: 'center' });
        if (coach.retry) clearTimeout(coach.retry);
        coach.retry = setTimeout(() => {
          coach.retry = null;
          positionCoach();
        }, 240);
        return;
      }
      if (r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < window.innerHeight) rect = r;
    }
  }
  if (coach.drawn !== coach.index) {
    coachCleanup();
    coach.drawn = coach.index;
  }
  const pad = 6;
  let hole = document.querySelector('.spot-hole');
  if (rect) {
    if (!hole) {
      hole = document.createElement('div');
      hole.className = 'spot-hole';
      document.body.appendChild(hole);
    }
    const top = Math.max(2, rect.top - pad);
    hole.style.top = `${top}px`;
    hole.style.left = `${Math.max(2, rect.left - pad)}px`;
    hole.style.width = `${Math.min(window.innerWidth - 4, rect.width + pad * 2)}px`;
    hole.style.height = `${Math.max(28, Math.min(rect.height, window.innerHeight - top - 130) + pad * 2)}px`;
  } else if (hole) {
    hole.remove();
  }

  let tip = document.querySelector('.spot-tip');
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'spot-tip';
    document.body.appendChild(tip);
  }
  tip.innerHTML = `
        <div class="spot-count">${coach.index + 1} / ${COACH_STEPS.length}</div>
        <h3 class="spot-title">${step.title}</h3>
        <p class="spot-text">${step.text}</p>
        <div class="spot-actions">
          <button class="btn primary small" data-spot="${sameScreen ? 'next' : 'go'}">${sameScreen ? 'التالي' : step.goLabel}</button>
          <button class="btn ghost small" data-spot="skip">تخطّي</button>
        </div>`;
  const tipH = tip.offsetHeight || 170;
  let tipTop;
  if (rect) {
    const below = rect.top < window.innerHeight * 0.45;
    tipTop = below
      ? Math.min(window.innerHeight - tipH - 12, rect.bottom + pad + 10)
      : Math.max(12, rect.top - pad - tipH - 10);
  } else {
    tipTop = Math.round((window.innerHeight - tipH) / 2);
  }
  tip.style.top = `${tipTop}px`;
}

document.addEventListener('click', (event) => {
  // أي ضغطة بتفتح نافذة أو شيت: نخبّي إضاءة الجولة لحد ما النافذة تقفل
  if (coach.active && !event.target.closest('.spot-tip')) coachLater(500);
  const btn = event.target.closest('[data-spot]');
  if (!btn) return; // ضغطة برة الجولة ما تقفلهاش — الجولة بتخلص بالتخطّي أو بآخر خطوة
  const act = btn.dataset.spot;
  if (act === 'skip') return endCoach('skip');
  if (act === 'go') {
    const step = COACH_STEPS[coach.index];
    if (step && step.screen) {
      screen = step.screen;
      render();
    }
    setTimeout(() => {
      if (coach.active) positionCoach();
    }, 220);
    return;
  }
  advanceCoach();
});

document.addEventListener('scroll', () => {
  if (coach.active) positionCoach();
}, true);

const ROTATE_KEY = 'swords_rotate_ok';
function wireRotateHint() {
  const skip = document.querySelector('#rotate-skip');
  if (!skip) return;
  if (localStorage.getItem(ROTATE_KEY) === '1') document.body.classList.add('rotate-off');
  skip.onclick = () => {
    document.body.classList.add('rotate-off');
    localStorage.setItem(ROTATE_KEY, '1');
  };
}

const TOUR_KEY = 'swords_tour_v1';
function showTour(force) {
  const modal = $('#modal');
  // لو فيه توست ظاهر، نرفعه فوق عشان ما يغطيش أزرار الكارت
  const liveToast = $('#toast');
  if (liveToast && liveToast.classList.contains('show')) liveToast.classList.add('toast-high');
  modal.className = 'modal';
  modal.innerHTML = `
    <div class="modal-card tour-card">
      <h2 class="modal-title">أهلاً يا سلطان</h2>
      <p class="modal-sub">أربع خطوات تعرّفك على اللعبة</p>
      <ol class="tour-steps">
        <li><b>ابنِ ورقّي</b><span>دوس على أي مبنى في المدينة ورقّيه. القلعة بتفتح مباني ومستويات أعلى.</span></li>
        <li><b>درّب جيشك</b><span>من الثكنة درّب مشاة ورماة وفرسان. كل ما الجيش يكبر، الغنيمة تكبر.</span></li>
        <li><b>اهجم على قطّاع الطرق</b><span>من المعارك اهجم على معسكر. الغنيمة بتتحط في المخزن والخبرة في الأبطال.</span></li>
        <li><b>اعمل تحالف</b><span>التحالف بيديك دعم عسكري وحروب تحالفات ومكافآت دولارات.</span></li>
      </ol>
      <p class="fine" style="margin-top:6px">الدولار بيجيلك ${(state.config && state.config.dailyCreditDollars) || 40} كل يوم، والقلعة كل مستوى بيديك ${(state.config && state.config.castleRewardDollars) || 10} دولار. تقدر تشحن من زر الرصيد فوق.</p>
      <button class="btn primary wide" id="tour-ok">يلا نبدأ</button>
      <button class="btn ghost wide" id="tour-spot" style="margin-top:8px">وريني الأزرار في اللعبة</button>
    </div>`;
  modal.onclick = (event) => { if (event.target === modal) closeModal(); };
  const spotBtn = $('#tour-spot');
  if (spotBtn) {
    spotBtn.onclick = () => {
      closeModal();
      localStorage.setItem(TOUR_KEY, 'done');
      startCoach(true);
    };
  }
  const ok = $('#tour-ok');
  if (ok) {
    ok.onclick = () => {
      localStorage.setItem(TOUR_KEY, 'done');
      closeModal();
      sfx('coin');
      setTimeout(() => startCoach(false), 400);
    };
  }
  if (!force) localStorage.setItem(TOUR_KEY, 'done');
}

function warContribHtml(war, compact) {
  const rows = (war && war.top) || [];
  const mine = (war && war.minePoints) || 0;
  if (!rows.length) {
    return `<div class="war-contrib"><span class="build-lvl">لسه محدش سجّل نقاط في الحرب. أول انتصار هيظهر هنا.</span></div>`;
  }
  const list = rows
    .map(
      (r, i) => `<div class="wc-row"><span class="wc-rank">${i + 1}</span><span class="wc-name">${playerName(r.name)}</span><b class="wc-pts"><bdi dir="ltr">${nf(r.points)}</bdi> نقطة</b></div>`
    )
    .join('');
  return `
    <div class="war-contrib">
      <div class="wc-head"><span>أعلى مساهمين</span>${rows.some((r) => r.mine) ? '' : `<span class="wc-mine">مساهمتك <bdi dir="ltr">${nf(mine)}</bdi> نقطة</span>`}</div>
      ${list}
      ${compact ? '' : '<span class="build-lvl" style="display:block;margin-top:6px">نقاطك بتزيد مع كل انتصار لتحالفك في الحرب.</span>'}
    </div>`;
}

function agoText(ts) {
  const t = Number(ts || 0);
  if (!t) return '';
  const mins = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (mins < 1) return 'الآن';
  if (mins < 60) return `قبل ${arCount(mins, ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'])}`;
  if (mins < 1440) return `قبل ${arCount(Math.round(mins / 60), ['ساعة', 'ساعتين', 'ساعات', 'ساعة'])}`;
  return `قبل ${arCount(Math.round(mins / 1440), ['يوم', 'يومين', 'أيام', 'يوم'])}`;
}

function renderAlliance() {
  const w = state.world;
  const ally = w && w.alliance;
  if (!ally) {
    $('#screen').innerHTML = `
      <div class="section-head"><h2>التحالف</h2><span class="hint">انت مش في تحالف</span></div>
      <div class="card" style="margin-bottom:12px">
        <div class="section-head" style="margin:0 0 10px"><h2>إنشاء تحالف</h2><span class="hint"><bdi dir="ltr">${nf(ALLIANCE_COST)}</bdi> دولار</span></div>
        <div class="field-form">
          <label>اسم التحالف</label>
          <input id="ally-name" type="text" maxlength="28" placeholder="مثال: فرسان النخيل">
          <label>التاج (من 2 لـ 5 حروف)</label>
          <input id="ally-tag" type="text" maxlength="5" placeholder="مثال: NKH">
          <button class="btn primary wide" id="ally-create">افتح التحالف</button>
          <p class="fine" style="margin:2px 0 0">التحالف بيديك دعم عسكري من زمايلك، حروب تحالفات بمكافآت دولارات، وشات للتنسيق.</p>
        </div>
      </div>
      <div class="card">
        <div class="section-head" style="margin:0 0 10px"><h2>انضم بتحالف</h2><span class="hint">مجاني · ميزة التحالف +5% دفاع</span></div>
        ${
          (w.alliances || []).length
            ? `<div class="ally-browse">${w.alliances
                .map(
                  (a) => `
              <div class="ally-browse-row">
                <div class="ally-browse-main">
                  <span class="ally-browse-name">${a.name}</span>
                  <span class="ally-browse-meta"><bdi dir="ltr">${a.tag}</bdi> · ${a.members === 1 ? 'عضو واحد' : a.members === 2 ? 'عضوين' : `<bdi dir="ltr">${nf(a.members)}</bdi> ${a.members <= 10 ? 'أعضاء' : 'عضو'}`}</span>
                </div>
                <button class="btn primary small" data-ally-join="${a.tag}">انضم</button>
              </div>`
                )
                .join('')}</div>`
            : `<div class="empty" style="padding:12px">لسه مفيش تحالفات. ابدأ انت الأول وافتح تحالف باسمك — التكلفة ${nf(ALLIANCE_COST)} دولار، وأول تحالف بيبقى له اسم في الساحة.</div>
               <button class="btn ghost wide" id="ally-refresh" style="margin-top:8px">حدّث القائمة</button>`
        }
        <div class="field-form" style="margin-top:10px">
          <input id="ally-join-tag" type="text" maxlength="5" placeholder="أو اكتب تاج التحالف">
          <button class="btn ghost wide" id="ally-join">انضم بالتاج</button>
        </div>
      </div>`;
    const joinNow = $('#ally-join');
    if (joinNow) joinNow.onclick = () => doAllianceJoin();
    const refreshNow = $('#ally-refresh');
    if (refreshNow) refreshNow.onclick = () => loadState(true);
    const createBtn = $('#ally-create');
    if (createBtn) createBtn.onclick = doAllianceCreate;
    return;
  }

  const members = ally.members
    .map(
      (m) => `
    <div class="member-row">
      <div class="member-name">
        <span>${playerName(m.name)}</span>
        ${m.role === 'owner' ? '<span class="role-badge">قائد</span>' : ''}
        ${m.mine ? '<span class="role-badge">انت</span>' : ''}
        <span class="member-stats">قوة <bdi dir="ltr">${nf(m.power || 0)}</bdi> · <bdi dir="ltr">${nf(m.warPoints || 0)}</bdi> نقطة حرب</span>
      </div>
      <span style="display:flex;gap:6px;align-items:center">
        ${
          m.job && !m.mine
            ? `<button class="btn ghost small" data-help="${m.job.id}" ${m.job.helped ? 'disabled' : ''}>
                 ${m.job.helped ? 'اتساعد' : `ساعد · ${fmtTime(m.job.remaining)}`}
               </button>`
            : ''
        }
        ${!m.mine ? `<button class="btn ghost small" data-support="${m.id}">ادعم</button>` : ''}
      </span>
    </div>`
    )
    .join('');

  const war = state.world && state.world.war;
  const support = (state.world && state.world.support) || { sent: 0, received: 0, limit: 300 };
  let warHtml = '';
  if (war && war.active) {
    const total = war.myScore + war.theirScore;
    const myPct = total === 0 ? 50 : Math.round((war.myScore / total) * 100);
    const leading = war.myScore >= war.theirScore;
    const warCfg = (state.config && state.config.economy && state.config.economy.allianceWar) || {};
    warHtml = `
      <div class="card war-card" style="margin-bottom:12px">
        <div class="section-head" style="margin:0 0 8px">
          <h2>حرب تحالفات</h2>
          <span class="hint">باقي <b data-countdown="${war.endsAt}">${fmtTime(war.remaining)}</b></span>
        </div>
        <div class="war-line">
          <span>${ally.tag} <b>${nf(war.myScore)}</b> <i class="war-me">انت</i></span>
          <span class="war-vs">ضد</span>
          <span><b>${nf(war.theirScore)}</b> ${war.opponent && war.opponent.tag ? war.opponent.tag : ''}</span>
        </div>
        <div class="war-bar"><span style="width:${myPct}%"></span></div>
        <span class="build-lvl" style="display:block;margin-top:6px">
          ${total === 0 ? 'الحرب بدأت ولسه محصلش قتال' : (leading ? `انتوا متقدمين على «${war.opponent ? war.opponent.name : 'الخصم'}»` : `انتوا متأخرين عن «${war.opponent ? war.opponent.name : 'الخصم'}»`)}
        </span>
        <details class="rules">
          <summary>قوانين الحرب والمكافآت</summary>
          <p class="fine">كل انتصار في الحرب بيضيف ${nf(warCfg.pointsPerWin || 10)} نقاط، وكل خسارة ${nf(warCfg.pointsPerLoss || 2)}. الفايز بياخد ${nf(warCfg.winnerRewardDollars || 300)} دولار لكل عضو + ${nf(warCfg.contributionDollarPerPoint || 2)} دولار على كل نقطة مساهمة (لحد ${nf(warCfg.contributionCapDollars || 200)}).</p>
        </details>
        ${warContribHtml(war)}
        <button class="btn primary small" data-screen-jump="map" style="margin-top:8px;width:100%">روح للخريطة واهجم على ${war.opponent && war.opponent.tag ? war.opponent.tag : 'الخصم'}</button>
      </div>`;
  } else if (war && war.opponent) {
    const won = war.myScore >= war.theirScore;
    warHtml = `
      <div class="card" style="margin-bottom:12px">
        <div class="section-head" style="margin:0"><h2>آخر حرب</h2>
          <span class="hint">${war.opponent.name} · <bdi dir="ltr">${nf(war.myScore)}</bdi> ليك · <bdi dir="ltr">${nf(war.theirScore)}</bdi> لهم</span></div>
        <span class="pill ${won ? 'win' : ''}" style="margin-top:8px;display:inline-block">${won ? 'كسبناها' : 'خسرناها'}</span>
        ${won ? `<p class="fine" style="margin-top:6px">اتصرف لكل عضو ${nf((state.config && state.config.economy && state.config.economy.allianceWar && state.config.economy.allianceWar.winnerRewardDollars) || 300)} دولار + مكافأة على مساهمتك (${nf(war.minePoints || 0)} نقطة).</p>` : `<p class="fine" style="margin-top:6px">مساهمتك في الحرب: ${nf(war.minePoints || 0)} نقطة.</p>`}
        ${warContribHtml(war, true)}
      </div>`;
  } else if (ally.role === 'owner') {
    const rivals = (w.rivals || w.alliances || []).filter((a) => a.tag !== ally.tag).slice(0, 6);
    warHtml = `
      <div class="card" style="margin-bottom:12px">
        <div class="section-head" style="margin:0 0 8px"><h2>أعلن حرب</h2><span class="hint"><bdi dir="ltr">${nf(ALLIANCE_WAR_COST)}</bdi> دولار · <bdi dir="ltr">${ALLIANCE_WAR_HOURS}</bdi> ساعة</span></div>
        <p class="fine" style="margin:0 0 8px">الحرب بتتحسب بالنقاط: كل انتصار لأعضاء التحالفين بيضيف نقاط، والفايز بياخد دولارات لكل عضو. اختار خصم من اللي تحت أو اكتب تاجه.</p>
        ${rivals.length
          ? `<div class="rival-chips">${rivals
              .map((a) => `<button class="chip rival-chip" data-rival="${a.tag}"><bdi dir="ltr">${a.tag}</bdi> · ${a.name}</button>`)
              .join('')}</div>`
          : '<p class="fine" style="margin:0 0 8px">مفيش تحالف تاني على الساحة دلوقتي. اكتب تاج أي تحالف تعرفه، وأول ما يظهر تحالف جديد هتلاقيه هنا.</p>'}
        <div class="chat-input">
          <input id="war-tag" type="text" maxlength="5" placeholder="تاج التحالف الخصم">
          <button class="btn ghost" id="war-declare">أعلن</button>
        </div>
      </div>`;
  }

  const messages = ally.messages.length
    ? ally.messages
        .map(
          (m) => `<div class="chat-msg ${m.mine ? 'mine' : ''}">
            <span class="chat-name">${playerName(m.name)}${m.ts ? ` · ${agoText(m.ts)}` : ''}</span>${m.text}
          </div>`
        )
        .join('')
    : '<div class="empty" style="padding:14px">مفيش رسائل في التحالف. أول رسالة بتفتح باب التنسيق: مين بيغطي حرب النهارده.</div>';

  $('#screen').innerHTML = `
    <div class="ally-head">
      <div class="ally-id">
        <img class="ally-banner" src="${bannerFor(ally.tag + ally.name)}" alt="راية التحالف">
        <div>
          <h2 style="margin:0;font-size:16px">${ally.name}</h2>
          <span class="build-lvl">${arCount(ally.members.length, ['عضو واحد', 'عضوين', 'أعضاء', 'عضو'])}${
            ally.rank && ally.rank.position ? ` · المركز <bdi dir="ltr">#${ally.rank.position}</bdi> من ${nf(ally.rank.total)}` : ''
          }</span>
        </div>
      </div>
      <span class="ally-tag">${ally.tag}</span>
    </div>
    ${warHtml}
    ${
      ally.history && ally.history.length
        ? `<div class="card" style="margin-bottom:12px">
      <div class="section-head" style="margin:0 0 8px"><h2>سجل الحروب</h2><span class="hint">${ally.history.length === 1 ? 'حرب واحدة' : `آخر ${arCount(ally.history.length, ['حرب واحدة', 'حربين', 'حروب', 'حرب'])}`}</span></div>
      ${ally.history
        .map(
          (h) => `<div class="history-row">
        <span class="hist-res ${h.won ? 'win' : 'lose'}">${h.won ? 'كسبنا' : 'خسرنا'}</span>
        <span class="hist-name">${h.opponent}</span>
        <span class="hist-score"><bdi dir="ltr">${nf(h.myScore)}</bdi> ليك · <bdi dir="ltr">${nf(h.theirScore)}</bdi> لهم</span>
      </div>`
        )
        .join('')}
    </div>`
        : ''
    }
    <div class="card" style="margin-bottom:12px">${members}</div>
    <div class="card">
      <div class="section-head" style="margin:0 0 10px"><h2>شات التحالف</h2></div>
      <div class="chat-box" id="chat-box">${messages}</div>
      <div class="chat-input">
        <input id="chat-text" type="text" maxlength="200" placeholder="اكتب رسالة…">
        <button class="btn primary" id="chat-send">ابعت</button>
      </div>
    </div>
    <div class="card" style="margin-top:12px">
      <div class="section-head" style="margin:0 0 8px"><h2>الدعم العسكري</h2><span class="hint"><bdi dir="ltr">${support.received}</bdi> من <bdi dir="ltr">${support.limit}</bdi></span></div>
      <div class="stats" style="margin-bottom:8px"><span>عندك ${arCount(support.received, ['جندي دعم واحد', 'جنديين دعم', 'جنود دعم', 'جندي دعم'])} · بعت ${arCount(support.sent, ['جندي واحد', 'جنديين', 'جنود', 'جندي'])}</span></div>
      <button class="btn ghost small" data-recall="1">رجّع الدعم اللي بعته</button>
    </div>
    <button class="btn ghost wide" id="ally-leave" style="margin-top:12px">اخرج من التحالف</button>`;

  const warBtn = $('#war-declare');
  if (warBtn) {
    warBtn.onclick = () => {
      const tag = $('#war-tag').value.trim().toUpperCase();
      if (!tag) return toast('اكتب تاج التحالف الخصم الأول.', true);
      const cost = (state.config && state.config.allianceWarCostDollars) || ALLIANCE_WAR_COST;
      return confirmAction({
        title: 'تعلن حرب؟',
        text: `الحرب على <bdi dir="ltr">${tag}</bdi> هتخصم <bdi dir="ltr">${cost}</bdi> دولار من رصيدك، وبتكمل ${ALLIANCE_WAR_HOURS} ساعة. مش ممكن تلغيها بعد الإعلان.`,
        cta: `أعلن الحرب · ${cost} دولار`,
        onYes: () => post('/api/alliance/war', { tag }),
      });
    };
  }
  const box = $('#chat-box');
  if (box) box.scrollTop = box.scrollHeight;
  const send = $('#chat-send');
  if (send) send.onclick = doAllianceChat;
  const leave = $('#ally-leave');
  if (leave) leave.onclick = doAllianceLeave;
  const create = $('#ally-create');
  if (create) create.onclick = doAllianceCreate;
  const join = $('#ally-join');
  if (join) join.onclick = () => doAllianceJoin();
  const refresh = $('#ally-refresh');
  if (refresh) refresh.onclick = () => loadState(true);
}

const GUIDE_SECTIONS = [
  {
    ic: 'icon-gold',
    title: 'الموارد والإنتاج',
    points: [
      'كل مبنى في المدينة بينتج مورد: المزرعة طعام، المنجم ذهب، المنشرة خشب، المسبك حديد، دار السكة فضة.',
      'الإنتاج بيمشي بالساعة حتى وانت مش فاتح اللعبة، وبيدخل المخزن أول ما ترجع.',
      'القلعة بترفع إنتاج كل المباني 6% لكل مستوى، والبحث بيدي زيادات إضافية.',
    ],
  },
  {
    ic: 'icon-warehouse',
    title: 'المخزن والسعة',
    points: [
      'الذهب والطعام والخشب ليهم سقف اسمه سعة المخزن. لو امتلى، الإنتاج بيقف لحد ما تصرفه أو ترقّي المخزن.',
      'الحديد والفضة مالهمش سقف — بيتراكموا على طول.',
      'ترقية المخزن وبحث «اللوجستيات» و«الصوامع» بيرفعوا السعة.',
    ],
  },
  {
    ic: 'icon-infantry',
    title: 'الجيش والتكرار',
    points: [
      'مشاة بتكسر الفرسان، فرسان بيكسروا الرماة، رماة بيكسروا المشاة. اعرف تشكيل العدو قبل ما تهجم.',
      'تدريب الجنود بياخد وقت، والثكنة بترفع سرعته. تقدر تخلّصه فوراً بدولارات لو مستعجل.',
      'قوة الجيش = مجموع قوة وحداتك مع بونص أبطالك وأبحاثك.',
    ],
  },
  {
    ic: 'icon-sword',
    title: 'المعارك والغنيمة',
    points: [
      'قبل أي هجوم بتشوف معاينة: قوتك، دفاع الهدف، فرصتك، والغنيمة المتوقعة.',
      'الغنيمة بتتحط في المخزن. لو المخزن مليان، الباقي بيروح.',
      'المستشفى بيرجّع نسبة من خسائرك بعد المعركة، وبيرتفع مع كل مستوى.',
    ],
  },
  {
    ic: 'icon-scroll',
    title: 'التقارير والاستطلاع',
    points: [
      'كل معركة بتتسجل في التقارير: قوتك ضد دفاعهم، الخسائر بالتفصيل، والغنيمة.',
      'الهجوم عليك بيظهر بتقرير دفاع منفصل، والنقطة الحمرا على تابة التقارير بتقولك فيه جديد.',
      'الجاسوس بيرجع بتقرير فيه القوة التقديرية وتشكيل جيش العدو قبل ما تهجم.',
    ],
  },
  {
    ic: 'icon-map',
    title: 'الخريطة والحقول',
    points: [
      'الحقول على الخريطة بتزود إنتاجك طول ما هي محتلة. أول حقل متاح من أول يوم، وكل مستويين قلعة بيفتحوا حقل جديد.',
      'المسافة بينك وبين الهدف بتحدد وقت وصول الجيش (12 ثانية لكل خانة).',
      'تقدر تسيب حقل في أي وقت، بس هتخسر إنتاجه ويرجع فاضي لأي حد.',
    ],
  },
  {
    ic: 'icon-alliance',
    title: 'التحالف والحرب',
    points: [
      'التحالف بيديك دعم عسكري من زمايلك وشات للتنسيق، وتقدر تنضم لواحد موجود أو تفتح واحد بنفسك.',
      `حرب التحالفات ${ALLIANCE_WAR_HOURS} ساعة: كل انتصار بيضيف نقاط، والفايز بياخد دولارات لكل عضو.`,
      'الخسارة في الحرب بتضيف نقاط للخصم، فمتبعتش جيش ضعيف على أهداف كبيرة.',
    ],
  },
  {
    ic: 'icon-shield',
    title: 'الحماية والدفاع',
    points: [
      `اللاعب الجديد عليه حماية ${NEW_PLAYER_SHIELD_HOURS} ساعة — مفيش حد يقدر يهجم عليك فيها، وانت تقدر تهجم عادي في نفس الوقت.`,
      'السور والأبراج والفخاخ بيرفعوا قوة دفاع مدينتك، والدفاع بيشتغل لوحدك وانت مش موجود.',
      'الغارات على مدينتك بتيجي بمواعيد، والعدّاد في شاشة المعارك بيقولك الهجوم متوقع إمتى.',
    ],
  },
  {
    ic: 'icon-gem',
    title: 'الأبطال والأبحاث',
    points: [
      'صندوق الأبطال بيسحب بطل من 8 أبطال بنسب مختلفة (A / S / SS / SSS)، والمكرر بيرجع فضة.',
      'كل بطل ليه مهارات بتتفتح بمستويات معينة، وبونص بيفضل معاك على طول.',
      'البحث في المزيد بيدي زيادات دائمة: إنتاج، هجوم، دفاع، سرعة تدريب، سعة، وسرعة بناء.',
    ],
  },
  {
    ic: 'icon-castle',
    title: 'الدولارات والمهام اليومية',
    points: [
      'الدولارات بتجي من المهام، الأوسمة، الفصل، أحداث اليوم، وحروب التحالفات.',
      'المهام اليومية بتتجدد كل يوم، وحدث اليوم بيدي مكافأة إضافية لو حققت هدفه.',
      'الدولارات بتستخدم في التسريع، فتح التحالف، وإعلان الحرب — مش بتتصرف في الموارد.',
    ],
  },
];

function showGuide() {
  const modal = $('#modal');
  modal.className = 'modal sheet';
  modal.innerHTML = `
    <div class="sheet-card guide-sheet">
      <div class="sheet-handle"></div>
      <div class="sheet-title"><h2 class="modal-title">دليل اللعبة</h2><span class="pill">10 أقسام</span></div>
      <p class="sheet-meta">كل حاجة محتاج تعرفها عن اللعبة، من غير ما تسأل حد.</p>
      <div class="guide-full">
        ${GUIDE_SECTIONS.map(
          (sec) => `
          <details class="guide-sec">
            <summary>
              <svg class="ic"><use href="#${sec.ic}"/></svg>
              <span>${sec.title}</span>
            </summary>
            <ul>${sec.points.map((point) => `<li>${bidiNums(point)}</li>`).join('')}</ul>
          </details>`
        ).join('')}
      </div>
      <div class="sheet-actions">
        <button class="btn ghost wide" id="close-sheet">إغلاق</button>
      </div>
    </div>`;
  $('#close-sheet').onclick = closeModal;
  modal.onclick = (event) => { if (event.target === modal) closeModal(); };
}

function renderMore() {
  const research = state.research || [];
  const sum = state.researchSummary || null;
  const sumChips = sum
    ? [
        ['إنتاج', sum.production, '%'],
        ['هجوم', sum.attack, '%'],
        ['دفاع', sum.defense, '%'],
        ['تدريب', sum.trainSpeed, '%'],
        ['سعة', sum.capacity, '%'],
        ['بناء أسرع', sum.build, '%'],
        ['غنيمة', sum.loot, '%']
      ]
        .filter(([, v]) => v > 0)
        .map(
          ([label, v, unit]) =>
            `<span class="sum-chip">${label} <b dir="ltr">+${nf(v)}${unit}</b></span>`
        )
        .join('')
    : '';
  const researchJob = (state.jobs || []).find((j) => j.kind === 'research');
  const researchHtml = `
    <div class="card sum-card">
      <div class="section-head" style="margin:0 0 6px"><h2>مكاسبك من البحث</h2><span class="hint"><bdi dir="ltr">${research.reduce((a, t) => a + t.level, 0)}</bdi> مستوى</span></div>
      <div class="sum-chips">${sumChips || '<span class="build-lvl">لسه مبدأتش بحث</span>'}</div>
    </div>` +
    research
    .map((tree) => {
      const locked = !!tree.locked;
      const maxed = !locked && !tree.nextCost;
      const cap = tree.maxLevel || 10;
      const can = !locked && !!tree.nextCost && canAfford(tree.nextCost);
      return `
    <article class="card research-card ${locked ? 'locked' : ''} ${maxed ? 'maxed' : ''}">
      <div class="research-head">
        <span class="research-icon"><svg class="ic"><use href="#${tree.icon || 'icon-gem'}"/></svg></span>
        <div style="flex:1">
          <p class="build-name">${tree.name}</p>
          <span class="build-lvl">${ltrFix(tree.desc)}</span>
        </div>
        <span class="tree-level">${maxed ? 'مكتمل' : `مستوى <bdi dir="ltr">${tree.level}</bdi> من <bdi dir="ltr">${cap}</bdi>`}</span>
      </div>
      <div class="tree-bar"><span style="width:${Math.round((tree.level / cap) * 100)}%"></span></div>
      ${!locked && !maxed && Number.isFinite(Number(tree.nextBonusPercent))
        ? `<span class="build-lvl" style="display:block;margin-top:6px">دلوقتي <bdi dir="ltr">+${nf(tree.bonusPercent || 0)}%</bdi> · بعد الترقية <bdi dir="ltr">+${nf(tree.nextBonusPercent)}%</bdi></span>`
        : ''}
      ${locked
        ? `<span class="build-lvl" style="display:block;margin-top:8px">مقفول · محتاج «${tree.requireName || tree.requireText}» مستوى <bdi dir="ltr">${tree.requireLevel || '-'}</bdi> · مستواك <bdi dir="ltr">${tree.requireProgress}</bdi></span>`
        : maxed
        ? `<div class="cost-line" style="margin-top:8px"><span>وصلت لأقصى مستوى في الفرع ده</span></div>
      <button class="btn ghost wide" style="margin-top:8px" disabled>مكتمل</button>`
        : `<div class="cost-line" style="margin-top:8px">
        ${costHtml(tree.nextCost)}
      </div>
      ${researchJob
        ? `<button class="btn ghost wide" style="margin-top:8px" disabled>فيه بحث شغال دلوقتي</button>`
        : `<button class="btn ${can ? 'primary' : 'ghost'} wide" style="margin-top:8px"
        data-research="${tree.key}" ${can ? '' : 'disabled'}>
        ابدأ بحث · ${fmtTime(tree.nextSeconds)}
      </button>`}`}
    </article>`;
    })
    .join('');

  const vip = state.vip || { level: 0, points: 0, nextLevelPoints: 100 };
  const vipPct = Math.min(100, Math.round((vip.points / Math.max(1, vip.nextLevelPoints)) * 100));
  const rank = state.world && state.world.rank;
  const rankRows = rank
    ? rank.top
        .map(
          (row, index) => `
      <div class="rank-row ${row.mine ? 'mine' : ''}" ${row.mine ? 'style="background:rgba(226,180,92,0.07);border-radius:8px;padding-inline:6px"' : ''}>
        <span class="rank-pos">${index + 1}</span>
        <span style="flex:1">${playerName(row.name)}${row.tag ? ` [${row.tag}]` : ''}${row.mine ? '<span style="font-size:10px;padding:1px 6px;border-radius:999px;background:rgba(226,180,92,0.18);color:var(--gold-2);margin-inline-start:6px">انت</span>' : ''}</span>
        <span class="rank-score"><bdi dir="ltr">${nf(row.score)}</bdi><i class="rank-unit">قوة</i></span>
      </div>`
        )
        .join('')
    : '';

  const defense = state.defense || {};

  const st = state.stats || null;
  const aboutHtml = st
    ? `
    <div class="section-head" style="margin-top:14px"><h2>إحصاءاتك</h2><span class="hint">${st.days} يوم في المملكة</span></div>
    <div class="card">
      <div class="stats-grid">
        <div class="sg-item"><span>معارك</span><b dir="ltr">${nf(st.battles)}</b></div>
        <div class="sg-item"><span>انتصارات</span><b dir="ltr" class="sg-win">${nf(st.wins)}</b></div>
        <div class="sg-item"><span>خسائر</span><b dir="ltr">${nf(st.losses)}</b></div>
        <div class="sg-item"><span>هجمات عليك</span><b dir="ltr">${nf(st.defenses)}</b></div>
      </div>
      <div class="stats" style="margin-top:10px">
        <span>غنائمك: ${nf(st.loot.gold)} ذهب · ${nf(st.loot.food)} طعام · ${nf(st.loot.wood)} خشب</span>
        <span>${st.biggestWin > 0 ? `أكبر غنيمة في معركة: <bdi dir="ltr">${nf(st.biggestWin)}</bdi> مورد` : 'أكبر غنيمة: لسه مفيش غنائم'}</span>
      </div>
    </div>

    <div class="section-head" id="sec-about" style="margin-top:14px"><h2>حول اللعبة</h2><span class="hint">نسخة 0.1</span></div>
    <div class="card about-card">
      <p class="about-text">سيوف السلاطين — لعبة حربية عربية من صنع خاص، مبنية من الصفر: كود وأصوات وفن أصلي، من غير أي أصول من أي لعبة تانية.</p>
      <div class="stats" style="margin-top:8px">
        <span>الدعم والمشاكل: من جوه اللعبة — ابعت طلب وصاحب اللعبة هيشوفه.</span>
      </div>
      <button class="btn ghost wide" id="support-btn" style="margin-top:10px">كلّم الدعم</button>
      <div class="keep-box">
        <div class="keep-head">حسابك</div>
        <p class="about-text">مملكتك متخزنة على السيرفر — اللي في المتصفح هو رابط الدخول بس. لو مسحت بيانات المتصفح أو غيّرت الموبايل، هتحتاج تحفظ الرابط ده عشان ترجع لنفس المملكة.</p>
        <div class="keep-link" dir="ltr">${keepLinkMasked()}</div>
        <button class="btn ghost wide" id="keep-btn" style="margin-top:8px">انسخ رابط الدخول</button>
        <p class="warn" style="margin:8px 2px 0">الرابط ده بيفتح مملكتك على طول — متبعتهوش لأي حد. عشان تجيب صاحبك، استخدم رابط الدعوة اللي تحت.</p>
        <div class="keep-invite">
          <div class="keep-head">ادعُ صاحبك</div>
          <p class="about-text">رابط الدعوة بيفتح اللعبة من غير حسابك — صاحبك يبدأ مملكته ويبقى جارك على الخريطة.</p>
          <div class="share-row" style="margin-top:8px">
            <button class="btn primary small" data-share="whatsapp">واتساب</button>
            <button class="btn ghost small" data-share="telegram">تيليجرام</button>
            <button class="btn ghost small" data-share="copy">انسخ الرابط</button>
          </div>
        </div>
      </div>
    </div>`
    : '';

  const achv = state.achievements || { items: [], unlocked: 0, claimable: 0, total: 0 };
  const awardsHtml = achv.items.length
    ? `
    <div class="section-head" id="sec-awards" style="margin-top:14px"><h2>أوسمتي</h2><span class="hint"><bdi dir="ltr">${achv.unlocked}</bdi> من <bdi dir="ltr">${achv.total}</bdi> مفتوحة${achv.claimable ? ` · ${achv.claimable} جاهز` : ''}</span></div>
    <div class="awards-grid">
      ${achv.items
        .map((a) => {
          const ready = a.done && !a.claimed;
          const pct = Math.round((a.progress || 0) * 100);
          const rewardText = Object.entries(a.reward || {})
            .map(([k, v], i) => `<span style="white-space:nowrap">${i ? '· ' : ''}${k === 'dollars' ? `<bdi dir="ltr">${nf(v)}</bdi> دولار` : `<bdi dir="ltr">${nf(v)}</bdi> ${RES_LABELS[k] || k}`}</span>`)
            .join(' ');
          return `
        <div class="award ${a.claimed ? 'got' : a.done ? 'ready' : 'locked'}">
          <span class="award-medal"><svg class="ic"><use href="#${a.icon || 'icon-gem'}"/></svg></span>
          <span class="award-title">${a.title}</span>
          <span class="award-desc">${ltrFix(a.desc)}</span>
          ${rewardText ? `<span class="award-reward">المكافأة: ${rewardText}</span>` : ''}
          ${a.claimed ? '<span class="award-note">استلمت مكافأتها ✓</span>' : a.done ? `<button class="btn primary small wide" data-achv="${a.key}">استلم</button>` : `<div class="bar" style="margin-top:6px"><span style="width:${pct}%"></span></div><span class="award-count"><bdi dir="ltr">${nf(a.value)}</bdi> من <bdi dir="ltr">${nf(a.target)}</bdi></span>`}
        </div>`;
        })
        .join('')}
    </div>
    ${achv.unlocked === achv.total && !achv.claimable ? '<p class="build-lvl" style="text-align:center;margin-top:8px">خدت كل الأوسمة المتاحة دلوقتي. أوسمة جديدة بتنزل مع تحديثات اللعبة.</p>' : ''}`
    : '';

  const GUIDE_ROWS = [
    { ic: 'icon-castle', title: 'ابنِ وطوّر', text: 'كل مبنى بيرفع إنتاجك أو دفاعك، والقلعة بتفتح اللي بعدها.', screen: 'city', cta: 'المدينة' },
    { ic: 'icon-sword', title: 'جنّد جيشك', text: 'الثكنة بتدرّب مشاة ورماة وفرسان. الجيش الكبير بياخد غنيمة أكبر.', screen: 'army', cta: 'الثكنة' },
    { ic: 'icon-flag', title: 'اهجم واكسب', text: 'المعارك ← ابحث عن هدف، وشوف فرصتك وخسائرك قبل ما الجيش يمشي.', screen: 'battle', cta: 'المعارك' },
    { ic: 'icon-map', title: 'احتل حقل', text: 'الحقول على الخريطة بتزود إنتاجك كل ساعة طول ما هي محتلة.', screen: 'map', cta: 'الخريطة' },
    { ic: 'icon-alliance', title: 'التحالف', text: 'دعم من زمايلك وحروب جماعية ونقاط بترفع ترتيبك.', screen: 'alliance', cta: 'التحالف' },
  ];
  const guideHtml = `
    <div class="section-head" id="sec-guide" style="margin-top:2px"><h2>دليل سريع</h2><span class="hint">5 حاجات بتكوّن اللعبة</span></div>
    <button class="btn ghost wide" id="guide-full" style="margin-bottom:10px">دليل اللعبة الكامل · 10 أقسام</button>
    <div class="card guide-card">
      ${GUIDE_ROWS.map(
        (row) => `
        <div class="guide-row">
          <span class="guide-ic"><svg class="ic"><use href="#${row.ic}"/></svg></span>
          <div class="guide-main">
            <span class="guide-title">${row.title}</span>
            <span class="guide-text">${row.text}</span>
          </div>
          <button class="btn ghost small" data-screen-jump="${row.screen}">${row.cta}</button>
        </div>`
      ).join('')}
    </div>`;

  $('#screen').innerHTML = `
    <div class="section-head"><h2>المزيد</h2><span class="hint">قوتك ${nf((state.rank && state.rank.score) || 0)}</span></div>
    <div class="jump-row">
      <button class="jump-chip" data-jump="sec-guide">الدليل</button>
      <button class="jump-chip" data-jump="sec-defense">الدفاعات</button>
      <button class="jump-chip" data-jump="sec-awards">الأوسمة</button>
      <button class="jump-chip" data-jump="sec-research">البحث</button>
      <button class="jump-chip" data-jump="sec-about">حول اللعبة</button>
      <button class="jump-chip" data-jump="sec-rank">الترتيب</button>
    </div>
    ${guideHtml}

    <div class="card" style="margin-bottom:12px">
      <div class="card-top">
        <div class="build-icon"><svg class="ic big"><use href="#icon-gem"/></svg></div>
        <div style="flex:1">
          <p class="build-name">${vip.level ? `VIP مستوى ${vip.level}` : 'VIP لسه مش متفعل'}</p>
          <span class="build-lvl">${vip.level ? ltrFix(`+${vip.productionPercent}% إنتاج · +${vip.attackPercent}% هجوم`) : `اجمع ${nf(vip.nextLevelPoints)} نقطة وتفتح أول مستوى`}</span>
        </div>
        <span class="tree-level">${nf(vip.points)} نقطة</span>
      </div>
      <div class="vip-bar"><span style="width:${vipPct}%"></span></div>
      <span class="build-lvl" style="display:block;margin-top:5px">للمستوى الجاي: ${nf(vip.nextLevelPoints)} نقطة</span>
    </div>

    <div class="card" style="margin-bottom:12px">
      <div class="section-head" style="margin:0 0 8px"><h2>الصوت</h2>
        <button class="btn ghost small" id="sfx-toggle">${localStorage.getItem('sfx') === 'off' ? 'شغّل الصوت' : 'اقفل الصوت'}</button></div>
      <span class="build-lvl">أصوات قصيرة للأزرار والترقية والمعارك، بتتولّد في المتصفح بدون ملفات.</span>
    </div>

    <div class="card" id="sec-defense" style="margin-bottom:12px">
      <div class="section-head" style="margin:0 0 8px"><h2>الدفاعات</h2><span class="hint">السور مستوى <bdi dir="ltr">${defense.wallLevel}</bdi> · الأبراج مستوى <bdi dir="ltr">${defense.towerLevel}</bdi></span></div>
      <div class="def-row">
        <div class="def-tile"><img src="/art/def-wall.jpg" alt="السور" loading="lazy" decoding="async"><span>السور مستوى <bdi dir="ltr">${defense.wallLevel}</bdi></span></div>
        <div class="def-tile"><img src="/art/def-tower.jpg" alt="الأبراج" loading="lazy" decoding="async"><span>الأبراج مستوى <bdi dir="ltr">${defense.towerLevel}</bdi></span></div>
        <div class="def-tile"><img src="/art/def-trap.jpg" alt="فخاخ" loading="lazy" decoding="async"><span>${trapLabel(defense.traps)}</span></div>
      </div>
      <div class="stats" style="margin-bottom:8px">
        <span>دفاع السور <bdi dir="ltr">+${defense.wallBonusPercent}%</bdi></span>
        <span>قوة الأبراج <bdi dir="ltr">+${nf(defense.towerPower)}</bdi></span>
        <span>${trapLabel(defense.traps)}</span>
      </div>
      <div class="stats" style="margin-bottom:10px">
        <span>المستشفى مستوى <bdi dir="ltr">${defense.hospitalLevel}</bdi> · بيعالج <bdi dir="ltr">${defense.hospitalHealPercent}%</bdi> من الخسائر</span>
      </div>
      <div class="train-row">
        ${(defense.traps || 0) >= (defense.trapMax || 200)
          ? `<button class="btn ghost small" disabled>الفخاخ على أقصاها (<bdi dir="ltr">${nf(defense.trapMax || 200)}</bdi>)</button>`
          : `<button class="btn ghost small" data-traps="10">اصنع 10 فخاخ</button>`}
        <button class="btn ghost small" data-screen-jump="city">رقّي السور والأبراج</button>
      </div>
    </div>

    ${awardsHtml}

    <div class="section-head" id="sec-research" style="margin-top:14px"><h2>البحث</h2><span class="hint">مكافآت دائمة</span></div>
    ${researchJob ? `<div class="card" style="margin-bottom:10px">${jobBlock(researchJob)}</div>` : ''}
    ${researchHtml}

    ${aboutHtml}

    <div class="section-head" id="sec-rank" style="margin-top:14px"><h2>الترتيب</h2><span class="hint">${rank ? (rank.myRank ? `مركزك <bdi dir="ltr">${rank.myRank}</bdi> من <bdi dir="ltr">${rank.total}</bdi>` : 'لسه مش متصنّف') : ''}</span></div>
    <div class="card">${rankRows || '<div class="empty" style="padding:14px">لسه مفيش غيرك على الخريطة. أول ما تظهر مملكة تانية هتلاقيها هنا.</div>'}${
      rank && rank.top && rank.top.length === 1
        ? '<p class="fine" style="margin:10px 2px 0;text-align:center">الساحة فيها مملكتك لوحدها دلوقتي. أول ما يدخل لاعب تاني هيظهر هنا وتحته مركزك.</p>'
        : ''
    }</div>
  `;
}

// يوم جديد: المهام والعجلة بيتجددوا نص الليل بتوقيت الرياض — نقول للاعب مرة واحدة
function riyadhDayKey(ts) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ts));
}

function maybeNewDayNotice() {
  const key = riyadhDayKey(Date.now() + (Number(clockOffset) || 0));
  const last = localStorage.getItem('swords_day_key');
  localStorage.setItem('swords_day_key', key);
  if (!last || last === key) return;
  toast('يوم جديد: مهام النهارده وعجلة الحظ اتجددوا');
}

// تحذير مرة واحدة لكل حماية: فاضل أقل من ساعتين
function maybeShieldWarning() {
  if (!state || !state.account) return;
  const left = Number(state.account.shieldLeft);
  if (!Number.isFinite(left) || left <= 0 || left > 2 * 3600) return;
  const key = 'swords_shield_warned';
  if (localStorage.getItem(key) === String(state.account.shieldUntil || left)) return;
  localStorage.setItem(key, String(state.account.shieldUntil || left));
  toast(`فاضل ${fmtTime(left)} على ما حمايتك تخلص — جهّز دفاعك`);
}

// سطر حماية اللاعب الجديد: قبل ما تخلص بساعتين بيبقى تحذير
function shieldLine() {
  const left = state && state.account ? Number(state.account.shieldLeft) : 0;
  if (!Number.isFinite(left) || left <= 0) {
    return state && state.account && state.account.shieldUntil
      ? '<p class="target-note" style="margin:6px 0 0;color:#f0b3ad">حمايتك خلصت — أي حد على الخريطة يقدر يهجم عليك دلوقتي. جهّز سورك وفخاخك.</p>'
      : '';
  }
  const soon = left <= 2 * 3600;
  return `<p class="target-note" style="margin:6px 0 0${soon ? ';color:#f0b3ad' : ''}">${
    soon ? 'فاضل ' + fmtTime(left) + ' على ما حمايتك تخلص' : 'حماية لاعب جديد: باقي ' + fmtTime(left)
  }${soon ? ' — جهّز دفاعك قبل ما تفتح للساحة' : ' — مفيش حد يقدر يهجم عليك'}</p>`;
}

function renderBattle() {
  // الزعيم شكل مميز، بس في آخر القايمة: أول حاجة يشوفها اللاعب تبقى هدف يقدر عليه
  const orderedTargets = state.targets.slice().sort((a, b) => (a.boss ? 1 : 0) - (b.boss ? 1 : 0));
  const cards = orderedTargets
    .map((t) => {
      const d = difficulty(t);
      // الفاصلة جوه العنصر نفسه: الصف flex، فالفاصلة لوحدها بتقف في نص الفراغ بين العناصر
      const loot = Object.entries(t.loot)
        .map(([res, amount], i, arr) => `<span><svg class="ic"><use href="#${RES_ICONS[res]}"/></svg><bdi dir="ltr">${nf(amount)}</bdi> ${RES_LABELS[res]}${i < arr.length - 1 ? '،' : ''}</span>`)
        .join('');
      return `
        <article class="card target-card${t.boss ? ' boss-card' : ''}">
          <div class="target-head">
            <div>
              ${t.boss ? '<span class="boss-tag">زعيم الفصل</span>' : ''}
              <p class="target-name">${playerName(t.name)}</p>
              <p class="target-note">${t.note}</p>
            </div>
            <span class="pill ${d.cls}">${d.label}</span>
          </div>
          <div class="power-row">
            <span class="power-mine">قوتك ضده ${nf(t.yourPower)}</span>
            <span class="power-theirs">دفاعهم ${nf(t.power)}</span>
          </div>
          <div class="target-note" style="margin:0 0 8px">أقوى سلاح عندك: ${t.advantage} · أكتر جيشه: ${t.profileName}</div>
          <div class="loot-row">${loot}</div>
          <button class="btn ${state.army.total > 0 ? 'primary' : 'ghost'} wide" data-attack="${t.id}" ${state.army.total > 0 ? '' : 'disabled'}>
            ${t.beaten ? 'اهجم تاني' : 'اهجم بكل الجيش'}
          </button>
        </article>`;
    })
    .join('');

  const raidIn = state.nextRaidIn;
  const raidInText = raidIn == null
    ? 'مفيش تهديد دلوقتي'
    : raidIn > 3600
      ? `هجوم متوقع خلال ${Math.round(raidIn / 3600)} ساعة`
      : raidIn > 60
        ? `هجوم متوقع خلال ${Math.round(raidIn / 60)} دقيقة`
        : 'هجوم متوقع دلوقتي';
  const raidLog = state.raidLog || [];
  const raidRows = raidLog
    .map((r) => {
      const mins = Math.max(0, Math.round((Date.now() - r.ts) / 60000));
      const when = mins < 1 ? 'الآن' : mins < 60 ? `قبل ${mins} دقيقة` : mins < 1440 ? `قبل ${Math.round(mins / 60)} ساعة` : `قبل ${Math.round(mins / 1440)} يوم`;
      const label = r.kind === 'defense' ? (r.win ? 'صديت هجوم' : 'انهبنا') : r.win ? 'انتصار' : 'هزيمة';
      const cls = r.win ? 'win' : 'hard';
      const detail = r.kind === 'defense'
        ? `هجوم ${nf(r.attackPower)} على دفاعك ${nf(r.defensePower)}`
        : `هجومك ${nf(r.attackPower)} على دفاعهم ${nf(r.defensePower)}`;
      const extra = r.lostTotal > 0 ? ` · خسائر ${nf(r.lostTotal)}` : '';
      return `
        <div class="raid-row" data-report-open="${r.id}" role="button" tabindex="0">
          <div class="raid-main">
            <span class="raid-name"><i class="raid-dot ${r.kind === 'defense' ? 'def' : 'atk'}"></i>${playerName(r.name)}</span>
            <span class="raid-detail">${detail}${extra}</span>
          </div>
          <div class="raid-side">
            <span class="pill ${cls}">${label}</span>
            <span class="raid-when">${when}</span>
          </div>
        </div>`;
    })
    .join('');

  const marching = (state.world && state.world.marches) || [];
  const marchCard = marching.length
    ? `<div class="card march-card">
         <div class="section-head" style="margin:0 0 6px"><h2>في الطريق</h2><span class="hint">${arCount(marching.length, ['جيش واحد', 'جيشين', 'جيوش', 'جيش'])}</span></div>
         ${marchRows(marching)}
       </div>`
    : '';

  $('#screen').innerHTML = `
    <div class="section-head"><h2>المعارك</h2><span class="hint">قوة جيشك ${nf(state.army.power)}</span></div>
    ${marchCard}
    <div class="card defense-card">
      <div class="def-top">
        <div>
          <p class="build-name">دفاع مدينتك</p>
          <span class="build-lvl">قوة الدفاع ${nf(state.defensePower || 0)} · أسوار وأبراج وفخاخ</span>
        </div>
        <span class="pill ${raidIn != null && raidIn < 1800 ? 'hard' : 'win'}">${raidInText}</span>
      </div>
      <p class="target-note" style="margin:6px 0 0">الدفاع بيشتغل لوحدك وانت مش موجود: الأسوار والأبراج والفخاخ بتزود قوته، والجيش اللي في المدينة بيصد الهجوم.</p>
      ${shieldLine()}
    </div>
    <div class="section-head" style="margin-top:14px"><h2>سجل الغزوات</h2><span class="hint">${raidLog.length ? `آخر ${raidLog.length}` : 'لسه فاضي'}</span></div>
    <div class="card raidlog">
      ${raidRows || '<div class="empty" style="padding:14px">لسه مفيش غزوات. أول ما تهجم أو حد يهجم عليك هتلاقيها هنا.</div>'}
    </div>
    <button class="btn ghost wide" data-hunt="1" style="margin:12px 0"><svg class="ic" style="width:16px;height:16px"><use href="#icon-map"/></svg> ابحث عن هدف مناسب لقوتك</button>
    <div class="card" style="margin:0 0 12px;font-size:12px;color:var(--muted)">
      الهجوم بيشارك فيه كل جنودك. الغنيمة بتتحط في المخزن، ولو المخزن مليان الباقي بيروح.
      <br>مش عارف دفاع خصمك؟ ابعت جاسوس من الخريطة الأول — بيرجّع لك رقم تقديري، وممكن يغلط في حدود 15%.
    </div>
    ${cards}
  `;
}

function reportsSeenTs() {
  const raw = localStorage.getItem('swords_reports_seen');
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

// أول ما يوصل تقرير دفاع جديد (وانت فاتح اللعبة) لازم تعرف فورًا
function notifyNewDefenses(prevState, nextState) {
  if (!prevState || !prevState.reports || !nextState || !nextState.reports) return;
  const newestBefore = prevState.reports
    .filter((r) => r.kind === 'defense')
    .reduce((max, r) => Math.max(max, Number(r.ts) || 0), 0);
  const fresh = nextState.reports
    .filter((r) => r.kind === 'defense' && (Number(r.ts) || 0) > newestBefore)
    .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  if (!fresh.length) return;
  const d = fresh[0];
  const who = playerName(d.targetName);
  if (d.win) toast(`صدّيت هجوم ${who} — شوف التقارير`);
  else toast(`حد هجم عليك: ${who} — خسرت ${nf(d.lostTotal || 0)} جندي`, true);
}

function unreadReports() {
  if (!state || !state.reports || screen === 'reports') return false;
  const seen = reportsSeenTs();
  return state.reports.some((r) => Number(r.ts) > seen);
}

function markReportsSeen() {
  if (!state || !state.reports || !state.reports.length) return;
  const newest = state.reports.reduce((max, r) => Math.max(max, Number(r.ts) || 0), 0);
  if (newest > reportsSeenTs()) localStorage.setItem('swords_reports_seen', String(newest));
}

function renderReports() {
  markReportsSeen();
  if (!state.reports.length) {
    $('#screen').innerHTML = `
      <div class="section-head"><h2>التقارير</h2><span class="hint">لسه فاضية</span></div>
      <div class="empty empty-cta">
        <svg class="ic empty-ic" aria-hidden="true"><use href="#icon-sword"/></svg>
        <b>مفيش تقارير لسه</b>
        <span>كل معركة بتتسجل هنا: الغنيمة، الخسارة، ومين هجم على مين.</span>
        <button class="btn primary" data-screen-jump="battle">روح للمعارك وابحث عن هدف</button>
      </div>`;
    return;
  }
  const allReports = state.reports;
  const filtered = allReports.filter((r) =>
    reportFilter === 'all'
      ? true
      : reportFilter === 'defense'
        ? r.kind === 'defense'
        : reportFilter === 'scout'
          ? r.kind === 'scout'
          : r.kind !== 'defense' && r.kind !== 'scout'
  );
  const battles = allReports.filter((r) => r.kind !== 'scout');
  const wins = battles.filter((r) => r.win).length;
  const losses = battles.length - wins;
  const lootTotals = {};
  for (const r of allReports) {
    for (const [res, v] of Object.entries(r.loot || {})) lootTotals[res] = (lootTotals[res] || 0) + v;
  }
  const lootSummary = Object.entries(lootTotals)
    .filter(([, v]) => v > 0)
    .map(([res, v]) => `${nf(v)} ${RES_LABELS[res]}`)
    .join('، ');
  const winsText = wins ? arCount(wins, ['انتصار واحد', 'انتصارين', 'انتصارات', 'انتصار']) : 'مفيش انتصارات بعد';
  const lossesText = losses ? arCount(losses, ['هزيمة واحدة', 'هزيمتين', 'هزائم', 'هزيمة']) : 'مفيش هزائم';
  const summaryHtml = `
    <div class="card report-summary">
      <div class="rs-row">
        <span class="rs-win">${winsText}</span>
        <span class="rs-lose">${lossesText}</span>
      </div>
      ${lootSummary ? `<p class="fine" style="margin:6px 0 0">إجمالي الغنيمة: ${lootSummary}</p>` : ''}
      <div class="filter-chips">
        <button class="chip ${reportFilter === 'all' ? 'on' : ''}" data-report-filter="all">الكل</button>
        <button class="chip ${reportFilter === 'attack' ? 'on' : ''}" data-report-filter="attack">هجومي</button>
        <button class="chip ${reportFilter === 'defense' ? 'on' : ''}" data-report-filter="defense">دفاعي</button>
        <button class="chip ${reportFilter === 'scout' ? 'on' : ''}" data-report-filter="scout">استطلاع</button>
      </div>
    </div>`;

  const cards = filtered
    .map((r) => {
      const date = new Date(r.ts);
      const time = date.toLocaleString('ar-EG-u-nu-latn', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
      const lootText = r.loot
        ? `غنيمة: ${Object.entries(r.loot).filter(([, v]) => v > 0).map(([res, v]) => `${nf(v)} ${RES_LABELS[res]}`).join('، ')}`
        : 'مفيش غنيمة';
      const isDef = r.kind === 'defense';
      if (r.kind === 'scout') {
        const armyText = Object.entries(r.army || {})
          .filter(([, v]) => v > 0)
          .map(([k, v]) => `${TROOP_NAMES[k] || k} ${nf(v)}`)
          .join('، ');
        return `
        <article class="card report-card" data-report-open="${r.id}" role="button" tabindex="0">
          <div class="report-top">
            <span class="report-name">جاسوس رجع من ${playerName(r.targetName)}</span>
            <span class="pill">استطلاع</span>
          </div>
          <div class="report-stats">
            <span>قوة تقديرية <bdi dir="ltr">${nf(r.estimatedPower || 0)}</bdi></span>
            ${armyText ? `<span>· جيشهم ${armyText}</span>` : ''}
            ${(state.army && state.army.power && r.estimatedPower) ? (state.army.power >= r.estimatedPower * 1.25 ? '<span class="pill win">تقدر تهجم</span>' : state.army.power > r.estimatedPower ? '<span class="pill medium">متقاربة</span>' : '<span class="pill hard">أقوى منك</span>') : ''}
          </div>
          <div class="report-foot">
            <span class="report-time">${time}</span>
            <span class="report-more">تفاصيل الاستطلاع ›</span>
          </div>
        </article>`;
      }
      return `
        <article class="card report-card" data-report-open="${r.id}" role="button" tabindex="0">
          <div class="report-top">
            <span class="report-name">${isDef ? `هجوم من ${playerName(r.targetName)}` : playerName(r.targetName)}</span>
            <span class="pill ${r.win ? 'win' : 'hard'}">${r.win ? (isDef ? 'صديت' : 'انتصار') : (isDef ? 'اتنهبت' : 'هزيمة')}</span>
          </div>
          <div class="report-stats">
            <span>${isDef ? `هجومهم ${nf(r.attackPower)} ضد دفاعك ${nf(r.defensePower)}` : `هجومك ${nf(r.attackPower)} ضد دفاعهم ${nf(r.defensePower)}`}</span>
            <span>· خسائر ${arCount(r.lostTotal || 0, ['جندي واحد', 'جنديين', 'جنود', 'جندي'])}</span>
          </div>
          <div class="report-stats"><span>${lootText}</span></div>
          <div class="report-foot">
            <span class="report-time">${time}</span>
            <span class="report-more">تفاصيل المعركة ›</span>
          </div>
        </article>`;
    })
    .join('');
  const emptyReports = !allReports.length
    ? `<div class="empty empty-cta">
         <svg class="ic empty-ic" aria-hidden="true"><use href="#icon-sword"/></svg>
         <b>مفيش تقارير لسه</b>
         <span>كل معركة بتتسجل هنا: الغنيمة، الخسارة، ومين هجم على مين.</span>
         <button class="btn primary" data-screen-jump="battle">روح للمعارك وابحث عن هدف</button>
       </div>`
    : `<div class="empty" style="padding:14px">مفيش تقارير في الفلتر ده. جرّب «الكل».</div>`;
  $('#screen').innerHTML = `<div class="section-head"><h2>التقارير</h2><span class="hint">${allReports.length ? (state.reports.length === 1 ? 'تقرير واحد' : `آخر ${arCount(state.reports.length, ['تقرير واحد', 'تقريرين', 'تقارير', 'تقرير'])}`) : 'لسه فاضية'}</span></div>
    ${summaryHtml}
    ${cards || emptyReports}`;
}

// ---------- actions ----------

async function doBuild(key) {
  try {
    const data = await api('/api/build', 'POST', { key });
    applyState(data.state);
    toast(data.message);
  } catch (err) {
    toast(err.message, true);
  }
}

async function doTrain(key) {
  const qty = Math.max(1, Math.min(200, Math.floor(trainQty[key] || 1)));
  try {
    const data = await api('/api/train', 'POST', { key, count: qty });
    applyState(data.state);
    toast(data.message);
  } catch (err) {
    toast(err.message, true);
  }
}

async function doSpeedUp(jobId) {
  const job = (state.jobs || []).find((j) => j.id === jobId);
  if (job && job.dollarCost > 0) {
    return confirmAction({
      title: 'خلّصها دلوقتي؟',
      text: `هتخصم <bdi dir="ltr">${job.dollarCost}</bdi> دولار من رصيدك عشان «${job.label}» تخلص فوراً. لو استنيت، هتخلص لوحدها.`,
      cta: `ادفع ${job.dollarCost} دولار`,
      onYes: () => runSpeedUp(jobId),
    });
  }
  return runSpeedUp(jobId);
}

async function runSpeedUp(jobId) {
  try {
    const data = await api('/api/speedup', 'POST', { jobId });
    applyState(data.state);
    toast(data.message);
  } catch (err) {
    toast(err.message, true);
  }
}

// تأكيد قبل أي خطوة بتصرف فلوس أو مالهاش رجعة
function confirmAction(opts) {
  const modal = $('#modal');
  const danger = !!opts.danger;
  modal.className = 'modal sheet';
  modal.innerHTML = `
    <div class="sheet-card">
      <div class="sheet-handle"></div>
      <div class="sheet-title"><h2 class="modal-title">${opts.title}</h2></div>
      <p class="sheet-meta">${opts.text}</p>
      <div class="sheet-actions">
        <button class="btn ${danger ? 'ghost' : 'primary'} wide" id="confirm-yes">${opts.cta || 'تمام'}</button>
        <button class="btn ghost wide" id="confirm-no">إلغاء</button>
      </div>
    </div>`;
  $('#confirm-no').onclick = closeModal;
  $('#confirm-yes').onclick = () => {
    closeModal();
    opts.onYes();
  };
  modal.onclick = (event) => { if (event.target === modal) closeModal(); };
}

function closeModal() {
  const modal = $('#modal');
  modal.classList.add('hidden');
  // من غير شيل show، أي كود بيسأل «في نافذة مفتوحة؟» بيفضل شايفها مفتوحة بعد القفل
  modal.classList.remove('show');
  modal.classList.remove('sheet');
}

function openTopup(fromSupport) {
  if (!state) return;
  // نفس طلب الدعم اللي بيروح للإدارة، بس بنص واضح لما اللاعب يدوس «كلّم الدعم»
  const supportMode = fromSupport === true;
  const chosenPack = (state.topupPacks || []).find((pack) => pack.key === selectedPack) || null;
  const pending = state.topup && state.topup.pending;
  const packs = state.topupPacks || [];
  const selected = chosenPack;
  const packsHtml = packs.length
    ? packs
        .map(
          (pack) => `
      <div class="pack-card ${selected && selected.key === pack.key ? 'selected' : ''}" data-pack="${pack.key}">
        <div>
          <div class="pack-name">${pack.label}</div>
          <div class="pack-price">تاخد <bdi dir="ltr">${nf(pack.dollars)}</bdi> دولار</div>
        </div>
        <div class="pack-dollars">${pack.priceLabel}</div>
      </div>`
        )
        .join('')
    : '';

  const modal = $('#modal');
  modal.className = 'modal sheet';
  modal.innerHTML = `
    <div class="sheet-card">
      <div class="sheet-handle"></div>
      <h2 class="modal-title">${supportMode ? 'كلّم الدعم' : 'شحن الرصيد'}</h2>
      <p class="modal-sub">${supportMode
        ? 'اكتب مشكلتك أو طلبك تحت وابعت — صاحب اللعبة هيشوفه من لوحة الإدارة. مفيش أرقام ولا بيانات شخصية بتظهر لأي لاعب.'
        : 'اختار الباقة وابعت طلب — صاحب اللعبة هيشوفه في لوحة الإدارة ويضيف الرصيد لحسابك.'}</p>
      <div class="account-line">رقم حسابك (بيتبعت مع الطلب تلقائي) <b dir="ltr">${state.account.id}</b></div>
      ${supportMode ? '' : packsHtml}
      ${selected ? `<p class="fine" style="margin:0 0 10px">الباقة فيها ${nf(selected.dollars)} دولار + هدية: ${Object.entries(selected.bonus).map(([res, amount]) => `${nf(amount)} ${RES_LABELS[res] || res}`).join('، ')}</p>` : ''}
      <div class="topup-row">
        <input id="topup-note" type="text" maxlength="60" placeholder="${supportMode ? 'اكتب مشكلتك هنا' : 'ملاحظة للطلب (اختياري)'}">
        <button class="btn primary" id="topup-send" ${pending ? 'disabled' : ''}>${pending ? 'طلبك مستني' : supportMode ? 'ابعت للدعم' : 'ابعت طلب'}</button>
      </div>
      ${pending ? '<div class="pending-note">طلبك قيد المراجعة. صاحب اللعبة هيشوفه ويضيف الرصيد.</div>' : '<p class="fine">الطلب بيوصل لصاحب اللعبة على طول، وأول ما يشحنه الرصيد بيظهر عندك.</p>'}
      <button class="btn ghost wide" id="close-sheet" style="margin-top:12px">إغلاق</button>
    </div>`;

  $('#close-sheet').onclick = closeModal;
  modal.onclick = (event) => {
    if (event.target === modal) closeModal();
  };
  modal.querySelectorAll('[data-pack]').forEach((el) => {
    el.onclick = () => {
      selectedPack = el.dataset.pack;
      openTopup();
    };
  });
  const send = $('#topup-send');
  if (send && !pending) {
    send.onclick = async () => {
      const chosen = (state.topupPacks || []).find((pack) => pack.key === selectedPack);
      const note = chosen ? `${chosen.label} (${chosen.priceLabel})` : $('#topup-note').value.trim();
      if (!note) return toast(supportMode ? 'اكتب مشكلتك الأول.' : 'اختار باقة أو اكتب المبلغ اللي عايزه.', true);
      confirmAction({
        title: supportMode ? 'تبعت رسالتك للدعم؟' : 'تبعت طلب الشحن؟',
        text: supportMode
          ? `هنبعت «${note}» لصاحب اللعبة.`
          : `هنبعت طلب شحن «${note}» للدعم، والرصيد بيتضاف بعد ما يتأكد التحويل. الطلب ده مش بيسحب فلوس منك لوحده.`,
        cta: supportMode ? 'ابعت' : 'ابعت الطلب',
        onYes: () => sendTopup(note, supportMode),
      });
    };
  }
}

async function sendTopup(note, fromSupport) {
  try {
    const data = await api('/api/topup/request', 'POST', { note, amount: note });
    applyState(data.state);
    toast(data.message);
    openTopup(fromSupport === true);
  } catch (err) {
    toast(err.message, true);
  }
}

let giftShown = false;
let selectedPack = null;

function showGift() {
  const gift = state.starter.gift;
  const rows = Object.entries(gift.resources)
    .map(
      ([res, amount]) => `
      <div class="gift-res">
        <svg class="ic"><use href="#${RES_ICONS[res]}"/></svg>
        <bdi dir="ltr">${nf(amount)}</bdi>
        <span class="gift-res-label">${RES_LABELS[res]}</span>
      </div>`
    )
    .join('');
  const heroes = (state.starter.heroesAvailable || [])
    .map(
      (h) => `
      <div class="gift-hero">
        <img class="gift-hero-art" src="/art/hero-${HERO_ART[h.key] || 'archer'}.jpg" alt="${h.name}" loading="lazy">
        <div class="gift-hero-body">
          <span class="gift-hero-name">${h.name}</span>
          <span class="gift-hero-unit">${RES_UNIT_NAMES[h.unit] || h.unit}</span>
        </div>
        <span class="rarity">${h.rarity}</span>
      </div>`
    )
    .join('');

  const modal = $('#modal');
  modal.className = 'modal';
  modal.innerHTML = `
    <div class="modal-card gift-card">
      <h2 class="modal-title">هدية البداية</h2>
      <p class="modal-sub">إمارتك لسه حفنة بيوت، والسلطان بعت لك أول عتاد: بطلين وموارد تكفّي أول خطوات.</p>
      <div class="gift-heroes">${heroes}</div>
      <div class="gift-res-grid">${rows}</div>
      <button class="btn primary wide" id="claim-gift" style="margin-top:14px">استلم الهدية</button>
      <p class="gift-foot">بعد ما تستلم، «خط البداية» هيوريك أول 5 خطوات بالترتيب.</p>
    </div>`;
  $('#claim-gift').onclick = async () => {
    try {
      const data = await api('/api/gift/claim', 'POST', {});
      applyState(data.state);
      closeModal();
      toast('هديتك وصلت ✓');
    } catch (err) {
      toast(err.message, true);
    }
  };
}

const HERO_ART = {
  hero_archer_sss: 'archer',
  hero_infantry_sss: 'infantry',
  hero_cavalry_sss: 'cavalry',
  hero_scout_a: 'scout',
  hero_guard_a: 'guard',
  hero_spear_s: 'spear',
  hero_rider_ss: 'rider',
  hero_watcher_ss: 'watcher',
};

const LTR_PCT = /([+\-\u2212]?\d[\d.,]*\s*%)/g;
// اسم لاعب في تقرير: الحساب ممكن يكون اتمسح، فما ينفعش يطلع «undefined» للاعب
const MISSING_PLAYER = 'لاعب مش موجود';
function playerName(name) {
  const text = String(name == null ? '' : name).trim();
  if (!text || text === 'undefined' || text === 'null') return MISSING_PLAYER;
  return text;
}

function ltrFix(text) {
  return String(text == null ? '' : text).replace(LTR_PCT, '<bdi dir="ltr">$1</bdi>');
}

function openHeroSheet(key) {
  currentHeroKey = key;
  const hero = (state.heroes || []).find((h) => h.key === key);
  if (!hero) return;
  const skillIcon = (name) => {
    if (/هجوم|اندفاع|سيف|طعن|ضرب|صولة/.test(name)) return 'icon-sword';
    if (/دفاع|صمود|درع|حصن|ستر/.test(name)) return 'icon-shield';
    if (/سهم|وابل|قوس|رماية|رمي/.test(name)) return 'icon-archer';
    if (/عين|رصد|جاسوس|كشف|استطلاع/.test(name)) return 'icon-map';
    if (/فرس|حصان|خيل|صهيل/.test(name)) return 'icon-cavalry';
    return 'icon-gem';
  };
  const skillEffectText = (skill, effectLabel) => {
    const pct = (v) => `<bdi dir="ltr">+${v}%</bdi>`;
    if (!skill.level) return `لسه مش مفعّلة · هتدي ${pct(skill.nextPercent || 0)} ${effectLabel}`;
    const now = `${pct(skill.percent)} ${effectLabel}`;
    if (skill.maxed || !(skill.nextPercent > skill.percent)) return now;
    return `${now} · ${pct(skill.nextPercent)} بعد التطوير`;
  };
  const skills = (hero.skills || [])
    .map((skill) => {
      const locked = !skill.open;
      const pips = Array.from({ length: skill.max }, (_, i) => `<i class="sk-pip ${i < skill.level ? 'on' : ''}"></i>`).join('');
      const effectLabel = skill.effect === 'defense' ? 'دفاع المدينة' : skill.effect === 'loss' ? 'تقليل الخسائر' : 'هجوم';
      const canBuy = skill.open && !skill.maxed && (state.city.silver || 0) >= skill.cost;
      return `
    <div class="skill-row ${locked ? 'skill-locked' : ''}">
      <span class="skill-emblem"><svg class="ic"><use href="#${skillIcon(skill.name)}"/></svg></span>
      <span class="skill-text">
        <b>${skill.name}</b>
        <i class="build-lvl">${locked ? `يتفتح عند مستوى البطل ${skill.unlockLevel}` : ltrFix(skill.desc)}</i>
        ${locked ? '' : `<span class="sk-pips">${pips}</span>
        <i class="sk-effect">${skillEffectText(skill, effectLabel)}</i>`}
      </span>
      ${locked ? '' : skill.maxed
        ? '<span class="sk-max">أقصى مستوى</span>'
        : `<button class="btn ${canBuy ? 'primary' : 'ghost'} small sk-btn" data-skill="${skill.idx}" ${canBuy ? '' : 'disabled'}>
             ${skill.level ? 'طوّر' : 'فعّل'} · ${compact(skill.cost)} فضة
           </button>`}
    </div>`;
    })
    .join('');
  const xpPct = Math.max(0, Math.min(100, Math.round((hero.xp / Math.max(1, hero.xpForNext)) * 100)));
  const modal = $('#modal');
  modal.className = 'modal sheet';
  modal.innerHTML = `
    <div class="sheet-card hero-sheet">
      <div class="sheet-handle"></div>
      <div class="hero-portrait-frame rarity-${hero.rarity}">
        <img class="hero-detail-portrait" src="/art/hero-${HERO_ART[key]}.jpg" alt="${hero.name}">
        <span class="hero-level-chip">مستوى ${hero.level}</span>
      </div>
      <div class="sheet-title">
        <h2 class="modal-title">${hero.name}</h2>
        <span class="rarity">${hero.rarity}</span>
      </div>
      <p class="sheet-meta">${ltrFix(hero.desc)}</p>
      <p class="sheet-meta" style="color:#cdbfa6">${ltrFix(hero.story || '')}</p>
      <div class="hero-xp"><span style="width:${xpPct}%"></span></div>
      <span class="build-lvl" style="display:block;margin:4px 0 8px">خبرة <bdi dir="ltr">${nf(hero.xp)}</bdi> من <bdi dir="ltr">${nf(hero.xpForNext)}</bdi> · <bdi dir="ltr">+${hero.bonusPercent}%</bdi> هجوم</span>
      ${skills}
      <div class="sheet-actions">
        <button class="btn primary wide" data-hero="${hero.key}">ترقية · <bdi dir="ltr">${nf(hero.upgradeCost)}</bdi> فضة</button>
        <button class="btn ghost wide" id="close-sheet">إغلاق</button>
      </div>
    </div>`;
  $('#close-sheet').onclick = closeModal;
  modal.onclick = (event) => { if (event.target === modal) closeModal(); };
}

async function post(path, body) {
  try {
    const data = await api(path, 'POST', body || {});
    applyState(data.state);
    if (data.message) toast(data.message);
    return data;
  } catch (err) {
    toast(err.message, true);
    return null;
  }
}

const doOccupy = (tileId) => post('/api/map/occupy', { tileId }).then((d) => d && closeModal());
const doRelease = (tileId) => {
  const tile = ((state.world && state.world.map && state.world.map.tiles) || []).find((t) => t.id === tileId);
  const gain = tile && tile.field ? `+${nf(state.world.fieldOutputPerHour)} ${RES_LABELS[tile.field] || ''} في الساعة` : 'إنتاجك من الحقل';
  return confirmAction({
    title: 'تسيب الحقل؟',
    text: `هتخسر ${gain}، والحقل هيرجع فاضي لأي حد تاني.`,
    cta: 'سيب الحقل',
    danger: true,
    onYes: () => post('/api/map/release', { tileId }).then((d) => d && closeModal()),
  });
};
const doScout = (tileId) => post('/api/pvp/scout', { tileId }).then((d) => d && closeModal());
function openPvpConfirm(tileId) {
  const w = state.world;
  const tile = w.map.tiles.find((t) => t.id === tileId);
  if (!tile || !tile.city) return;
  const city = tile.city;
  const myPower = (state.army && state.army.power) || 0;
  const myTotal = (state.army && state.army.total) || 0;
  const def = typeof city.defensePower === 'number' ? city.defensePower : null;
  const seconds = Math.max(3, (city.distance || 0) * (w.map.travelSecondsPerTile || 8));
  const risky = def !== null && myPower > 0 && def > myPower * 0.85;
  const modal = $('#modal');
  modal.className = 'modal sheet';
  modal.innerHTML = `
    <div class="sheet-card">
      <div class="sheet-handle"></div>
      <div class="sheet-title">
        <h2 class="modal-title">تهجم على ${city.name}؟</h2>
      </div>
      <p class="sheet-meta">على بعد ${distLabel(city.distance)} · الوصول بعد ~${fmtTime(seconds)}</p>
      ${
        def !== null
          ? `<div class="target-compare">
              <span>دفاعهم <b dir="ltr">${nf(def)}</b></span>
              <span class="tc-vs">ضد</span>
              <span>جيشك <b dir="ltr">${nf(myPower)}</b></span>
            </div>`
          : ''
      }
      <p class="sheet-meta">${arCount(myTotal, ['جندي واحد', 'جنديين', 'جنود', 'جندي'])} هيمشوا كلهم ويسيبوا المدينة. المسيرة مش بتتوقف بعد ما تتحرك، واللي يعيش بيرجع.</p>
      ${risky ? '<p class="warn">دفاعهم قريب من جيشك أو أعلى. لو خسرت هترجع بخسائر كبيرة.</p>' : ''}
      <div class="sheet-actions">
        <button class="btn primary wide" data-confirm-pvp="${tile.id}">ابدأ الهجوم</button>
        <button class="btn ghost wide" id="close-sheet">بعدين</button>
      </div>
    </div>`;
  $('#close-sheet').onclick = closeModal;
  modal.onclick = (event) => { if (event.target === modal) closeModal(); };
}

const doPvpAttack = (tileId) => post('/api/pvp/attack', { tileId, troops: null }).then((d) => d && closeModal());
async function doHeroUpgrade(key) {
  const data = await post('/api/hero/upgrade', { key });
  if (!data) return;
  openHeroSheet(key);
  const frame = document.querySelector('.hero-portrait-frame');
  if (frame) frame.classList.add('levelup');
  sfx('win');
  setTimeout(() => {
    const f = document.querySelector('.hero-portrait-frame');
    if (f) f.classList.remove('levelup');
  }, 900);
}
const doResearch = (key) => post('/api/research', { key });
const doTraps = (count) => post('/api/traps', { count: Number(count) });
const doSupport = (accountId) => post('/api/alliance/support', { accountId, troops: { infantry: 30, archer: 15, cavalry: 5 } });
const doRecall = () => post('/api/alliance/recall', {});
const doHelp = (jobId) => post('/api/alliance/help', { jobId });

function doAllianceCreate() {
  const name = $('#ally-name').value.trim();
  const tag = $('#ally-tag').value.trim();
  if (!name) return toast('اكتب اسم التحالف الأول.', true);
  const cost = (state.config && state.config.allianceCreateCostDollars) || ALLIANCE_COST;
  return confirmAction({
    title: 'تفتح تحالف؟',
    text: `التحالف «${name}» هيكلفك <bdi dir="ltr">${cost}</bdi> دولار من رصيدك، وانت هتبقى قائده.`,
    cta: `افتح التحالف · ${cost} دولار`,
    onYes: () => post('/api/alliance/create', { name, tag }),
  });
}

function doAllianceJoin(tagArg) {
  const tag = tagArg || $('#ally-join-tag').value.trim();
  return post('/api/alliance/join', { tag });
}

function doAllianceLeave() {
  return confirmAction({
    title: 'تسيب التحالف؟',
    text: 'لو سبت التحالف هتخسر الدعم والغطاء اللي فيه، والرجوع مش مضمون لو التحالف بقى مليان.',
    cta: 'سيب التحالف',
    danger: true,
    onYes: () => post('/api/alliance/leave', {}),
  });
}

function doAllianceChat() {
  const input = $('#chat-text');
  const text = input.value.trim();
  if (!text) return;
  return post('/api/alliance/chat', { text }).then((d) => {
    if (d && input) input.value = '';
  });
}

function claimableCount() {
  const q = (state.quests || []).filter((x) => x.done && !x.claimed).length;
  const s = ((state.starterChain && state.starterChain.steps) || []).filter((x) => x.done && !x.claimed).length;
  const c = ((state.chapter && state.chapter.goals) || []).filter((x) => x.done && !x.claimed).length;
  const a = ((state.achievements && state.achievements.items) || []).filter((x) => x.done && !x.claimed).length;
  return q + s + c + a;
}

async function claimAll() {
  const grab = (sel, attr) => [...document.querySelectorAll(`${sel}:not([disabled])`)].map((b) => b.dataset[attr]);
  const jobs = [
    ['/api/quest/claim', grab('[data-quest]', 'quest')],
    ['/api/starter/claim', grab('[data-starter]', 'starter')],
    ['/api/chapter/claim', grab('[data-chapter]', 'chapter')],
    ['/api/achievements/claim', grab('[data-achv]', 'achv')]
  ];
  const total = jobs.reduce((n, [, keys]) => n + keys.length, 0);
  if (!total) return;
  let ok = 0;
  for (const [route, keys] of jobs) {
    for (const key of keys) {
      try {
        const data = await api(route, 'POST', { key });
        if (data && data.state) applyState(data.state);
        ok += 1;
      } catch (err) { /* مكافأة اتأخرت — كمّل الباقي */ }
    }
  }
  if (ok) { toast(`استلمت ${arCount(ok, ['مكافأة واحدة', 'مكافأتين', 'مكافآت', 'مكافأة'])}.`); sfx('coin'); }
}

async function doQuest(key) {
  try {
    const data = await api('/api/quest/claim', 'POST', { key });
    applyState(data.state);
    toast(data.message);
  } catch (err) {
    toast(err.message, true);
  }
}

async function doStarter(key) {
  try {
    const data = await api('/api/starter/claim', 'POST', { key });
    applyState(data.state);
    toast(data.message);
    sfx('coin');
  } catch (err) {
    toast(err.message, true);
  }
}

async function doSpin() {
  const btn = document.querySelector('[data-spin]');
  if (btn) btn.disabled = true;
  try {
    const data = await api('/api/spin', 'POST', {});
    applyState(data.state);
    const reward = Object.entries(data.reward || {})
      .map(([res, v]) => `${nf(v)} ${RES_LABELS[res] || res}`)
      .join(' · ');
    showPrizeModal(data.label, reward || '—');
    sfx('win');
  } catch (err) {
    toast(err.message, true);
    if (btn) btn.disabled = false;
  }
}

function showPrizeModal(label, reward) {
  const modal = $('#modal');
  modal.innerHTML = `
    <div class="sheet-card prize-sheet">
      <div class="prize-wheel"><span class="prize-pointer"></span><span class="prize-glow"></span></div>
      <h2 class="modal-title">مبروك!</h2>
      <p class="prize-label">${label}</p>
      <p class="prize-reward">${reward}</p>
      <button class="btn primary wide" id="close-modal" style="margin-top:14px">تمام</button>
    </div>`;
  modal.classList.remove('hidden');
  modal.classList.add('show');
  modal.querySelector('#close-modal').onclick = () => {
    modal.classList.remove('show');
    modal.classList.add('hidden');
  };
  celebrate();
}

async function doRecruit() {
  try {
    const data = await api('/api/hero/recruit', 'POST', {});
    applyState(data.state);
    showRecruitReveal(data);
    sfx(data.duplicate ? 'coin' : 'win');
  } catch (err) {
    toast(err.message, true);
  }
}

function showRecruitReveal(data) {
  const modal = $('#modal');
  modal.className = 'modal';
  const art = HERO_ART[data.key] || 'infantry';
  modal.innerHTML = `
    <div class="modal-card recruit-reveal rarity-${data.rarity}">
      <span class="rr-rarity">${data.rarity}</span>
      <img class="rr-portrait" src="/art/hero-${art}.jpg" alt="${data.name}">
      <h2 class="modal-title">${data.duplicate ? 'بطل مكرر' : 'بطل جديد!'}</h2>
      <p class="rr-name">${data.name}</p>
      <p class="rr-desc">${data.duplicate ? `رجّعنا لك ${nf(data.refund)} فضة مكان المكرر.` : data.desc || ''}</p>
      <button class="btn primary wide" id="close-modal" style="margin-top:12px">تمام</button>
    </div>`;
  modal.classList.remove('hidden');
  modal.classList.add('show');
  modal.querySelector('#close-modal').onclick = () => {
    modal.classList.remove('show');
    modal.classList.add('hidden');
  };
  celebrate();
}

async function upgradeSkill(heroKey, idx) {
  try {
    const data = await api('/api/hero/skill', 'POST', { key: heroKey, idx: Number(idx) });
    applyState(data.state);
    toast(data.message);
    sfx('coin');
    const hero = (state.heroes || []).find((h) => h.key === heroKey);
    if (hero) openHeroSheet(heroKey);
  } catch (err) {
    toast(err.message, true);
  }
}

async function doAchievement(key) {
  try {
    const data = await api('/api/achievements/claim', 'POST', { key });
    applyState(data.state);
    toast(data.message);
    sfx('win');
    celebrate();
  } catch (err) {
    toast(err.message, true);
  }
}

async function doCampaign(part) {
  try {
    const data = await api(part === 'finish' ? '/api/campaign/finish' : '/api/campaign/day', 'POST', {});
    applyState(data.state);
    toast(data.message);
    sfx(part === 'finish' ? 'win' : 'coin');
    if (part === 'finish') celebrate();
  } catch (err) {
    toast(err.message, true);
  }
}

async function doEventGoal() {
  try {
    const data = await api('/api/event/goal', 'POST', {});
    applyState(data.state);
    toast(data.message);
    sfx('win');
    celebrate();
  } catch (err) {
    toast(err.message, true);
  }
}

async function doChapter(key) {
  try {
    const data = await api('/api/chapter/claim', 'POST', { key });
    applyState(data.state);
    toast(data.message);
    sfx('coin');
  } catch (err) {
    toast(err.message, true);
  }
}

async function doChapterFinish() {
  try {
    const data = await api('/api/chapter/finish', 'POST', {});
    applyState(data.state);
    toast(data.message);
    sfx('win');
    celebrate();
  } catch (err) {
    toast(err.message, true);
  }
}

async function doStarterFinish() {
  try {
    const data = await api('/api/starter/finish', 'POST', {});
    applyState(data.state);
    toast(data.message);
    sfx('win');
    celebrate();
  } catch (err) {
    toast(err.message, true);
  }
}

async function doHunt() {
  try {
    const data = await api('/api/hunt', 'POST');
    const picks = data.picks || [];
    const fallback = data.fallback || [];
    const row = (t) => `
      <div class="hunt-row">
        <div class="hunt-main">
          <span class="raid-name">${t.name}</span>
          <span class="raid-detail">قوتك ضده ${nf(t.yourPower)} · دفاعهم ${nf(t.power)} · غنيمة ${compact(t.loot)}</span>
          <span class="raid-detail">أقوى سلاح عندك: ${t.advantage} · أكتر جيشه: ${t.profileName}</span>
        </div>
        <div class="hunt-side">
          <span class="pill ${t.chance >= 70 ? 'win' : t.chance >= 55 ? 'easy' : 'hard'}">${t.chance >= 100 ? 'مضمونة' : t.chance <= 0 ? 'مش هتكسب' : `فرصة <bdi dir="ltr">${t.chance}%</bdi>`}</span>
          <button class="btn primary small" data-attack="${t.id}">اهجم</button>
        </div>
      </div>`;
    const modal = $('#modal');
    modal.className = 'modal';
    modal.innerHTML = `
      <div class="modal-card hunt-modal">
        <h2 class="modal-title">صيد الأهداف</h2>
        <p class="modal-sub">أهداف فرصتك فيها <bdi dir="ltr">55%</bdi> أو أكتر، مرتّبة بأكبر غنيمة.</p>
        ${picks.length ? picks.map(row).join('') : '<div class="empty" style="padding:10px">مفيش هدف مضمون بقوتك الحالية. جنّد أكتر أو رقّي الثكنة.</div>'}
        ${fallback.length ? `<p class="modal-sub" style="margin-top:10px">مخاطرة أعلى:</p>${fallback.map(row).join('')}` : ''}
        <button class="btn ghost wide" id="close-modal" style="margin-top:12px">إغلاق</button>
      </div>`;
    modal.classList.remove('hidden');
    modal.classList.add('show');
    modal.querySelector('#close-modal').onclick = () => {
      modal.classList.remove('show');
      modal.classList.add('hidden');
    };
  } catch (err) {
    toast(err.message, true);
  }
}

// معاينة قبل الهجوم: اللاعب يشوف فرصته وخسائره المتوقعة قبل ما يبعت الجيش
async function doAttack(targetId) {
  try {
    const preview = await api('/api/battle/preview', 'POST', { targetId });
    showAttackPreview(preview);
  } catch (err) {
    toast(err.message, true);
  }
}

function showAttackPreview(p) {
  const modal = $('#modal');
  const chance = p.chance;
  const chanceCls = chance >= 80 ? 'win' : chance >= 45 ? 'medium' : 'hard';
  const chanceText = chance >= 100 ? 'مضمونة' : chance <= 0 ? 'مستحيلة دلوقتي' : `<bdi dir="ltr">${chance}%</bdi>`;
  const loot = Object.entries(p.loot || {})
    .map(([res, amount], i, arr) => `<span><svg class="ic"><use href="#${RES_ICONS[res]}"/></svg><bdi dir="ltr">${nf(amount)}</bdi> ${RES_LABELS[res]}${i < arr.length - 1 ? '،' : ''}</span>`)
    .join('');
  const advice = chance >= 80
    ? 'الجيش اللي معاك أقوى من دفاعهم بشكل واضح. الخسارة المتوقعة بسيطة.'
    : chance >= 45
      ? 'المعركة متقاربة. ممكن تكسب، بس جهّز نفسك لخسائر.'
      : 'دفاعهم أعلى من جيشك. الأفضل تجنّد أو ترقّي الثكنة الأول.';
  modal.className = 'modal sheet';
  modal.innerHTML = `
    <div class="sheet-card">
      <div class="sheet-handle"></div>
      <div class="sheet-title">
        <h2 class="modal-title">${p.target.name}</h2>
        <span class="pill ${chanceCls}">${chanceText}</span>
      </div>
      <div class="vs-row">
        <div class="vs-cell">
          <span class="vs-label">جيشك</span>
          <span class="vs-value"><bdi dir="ltr">${nf(p.power.low)}–${nf(p.power.high)}</bdi></span>
          <span class="vs-sub"><bdi dir="ltr">${nf(p.army)}</bdi> جندي</span>
        </div>
        <div class="vs-sep">ضد</div>
        <div class="vs-cell">
          <span class="vs-label">دفاعهم</span>
          <span class="vs-value"><bdi dir="ltr">${nf(p.target.power)}</bdi></span>
          <span class="vs-sub">${RES_UNIT_NAMES[p.target.profile] || p.target.profile || ''}</span>
        </div>
      </div>
      <p class="sheet-meta">${advice}</p>
      <div class="forecast-row">
        <span class="forecast-label">لو كسبت</span>
        <span class="forecast-value">خسائر ~${arCount(p.losses.win, ['جندي واحد', 'جنديين', 'جنود', 'جندي'])}</span>
      </div>
      ${
        chance >= 100
          ? '<div class="forecast-row"><span class="forecast-label">المخاطرة</span><span class="forecast-value">مفيش — دفاعهم أقل من جيشك بفارق كبير</span></div>'
          : `<div class="forecast-row">
        <span class="forecast-label">لو خسرت</span>
        <span class="forecast-value">خسائر ~${arCount(p.losses.lose, ['جندي واحد', 'جنديين', 'جنود', 'جندي'])}</span>
      </div>`
      }
      ${loot ? `<div class="loot-row" style="margin-top:10px">${loot}</div>` : ''}
      <div class="sheet-actions">
        <button class="btn primary wide" data-confirm-attack="${p.target.id}">ابدأ الهجوم</button>
        <button class="btn ghost wide" id="close-sheet">بعدين</button>
      </div>
    </div>`;
  $('#close-sheet').onclick = closeModal;
  modal.onclick = (event) => { if (event.target === modal) closeModal(); };
}

async function runAttack(targetId) {
  closeModal();
  try {
    const data = await api('/api/battle', 'POST', { targetId });
    applyState(data.state);
    playBattleScene(data.report, () => showBattleModal(data.report));
  } catch (err) {
    toast(err.message, true);
  }
}

function playBattleScene(report, done) {
  const sent = report.sent || {};
  const total = Object.values(sent).reduce((a, b) => a + b, 0) || 1;
  const rows = (type, count) => {
    const n = Math.max(0, Math.min(6, Math.round((count / total) * 6)));
    if (!n) return '';
    return `<div class="unit-row">${`<img class="unit-sprite" src="/art/unit-${type}.jpg" alt="">`.repeat(n)}</div>`;
  };
  const enemyDensity = Math.max(
    2,
    Math.min(4, Math.round(((report.defensePower || 1) / Math.max(1, report.attackPower || 1)) * 3) || 2)
  );
  const atkPower = report.attackPower || 0;
  const defPower = report.defensePower || 0;
  const archerCount = sent.archer || 0;
  const arrowCount = archerCount ? Math.min(5, Math.max(1, Math.ceil(archerCount / 4))) : 0;
  const overlay = document.createElement('div');
  overlay.className = 'battle-overlay';
  overlay.innerHTML = `
    <div class="battle-stage ${report.win ? 'is-win' : 'is-lose'}">
      <div class="battle-top">
        <span class="bt-name">${playerName(report.targetName)}</span>
        <span class="bt-vs">ضد</span>
      </div>
      <div class="battle-side mine">
        <span class="side-head">جيشك <b dir="ltr">${nf(atkPower)}</b></span>
        ${rows('infantry', sent.infantry || 0)}${rows('archer', sent.archer || 0)}${rows('cavalry', sent.cavalry || 0)}
      </div>
      <div class="battle-clash">⚔</div>
      <div class="battle-side theirs">
        <span class="side-head">العدو <b dir="ltr">${nf(defPower)}</b></span>
        ${['infantry', 'archer', 'cavalry']
          .map(
            (type) =>
              `<div class="unit-row">${`<img class="unit-sprite" src="/art/unit-${type}.jpg" alt="">`.repeat(enemyDensity)}</div>`
          )
          .join('')}
      </div>
      <div class="arrows">${'<i class="arrow"></i>'.repeat(arrowCount)}</div>
      <div class="battle-damage" dir="ltr">-${nf(report.lostTotal || 0)}</div>
      <div class="floaters">
        ${report.lostTotal ? `<span class="floater loss" dir="ltr">-${nf(report.lostTotal)}</span>` : ''}
      </div>
      <div class="battle-stamp">${report.win ? 'انتصار' : 'هزيمة'}</div>
      <div class="battle-flash"></div>
      <div class="battle-ground"></div>
    </div>`;
  document.body.appendChild(overlay);
  const stage = overlay.querySelector('.battle-stage');
  const stamp = overlay.querySelector('.battle-stamp');
  requestAnimationFrame(() => overlay.classList.add('show'));
  setTimeout(() => {
    sfx('drum');
    sfx('clash');
  }, 620);
  setTimeout(() => {
    overlay.classList.add('arrows-fly');
    if (arrowCount) sfx('whoosh');
  }, 560);
  setTimeout(() => {
    stage.classList.add('impact', 'slowmo');
    sfx('steel');
    sfx(report.win ? 'win' : 'lose');
    if (navigator.vibrate) navigator.vibrate(HAPTIC.clash || 30);
  }, 900);
  setTimeout(() => stage.classList.remove('slowmo'), 1180);
  setTimeout(() => overlay.classList.add('floaters-fly'), 900);
  setTimeout(() => stamp.classList.add('show'), 1280);
  setTimeout(() => overlay.classList.remove('show'), 2300);
  setTimeout(() => {
    overlay.remove();
    done();
  }, 2600);
}

function showScoutModal(report) {
  const armyText = Object.entries(report.army || {})
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `${TROOP_NAMES[k] || k} ${nf(v)}`)
    .join('، ');
  const myPower = (state.army && state.army.power) || 0;
  const est = report.estimatedPower || 0;
  const scoutVerdict = !myPower || !est
    ? ''
    : myPower >= est * 1.25
      ? `<p class="sheet-meta" style="color:var(--gold-2)">جيشك <bdi dir="ltr">${nf(myPower)}</bdi> — أعلى من تقديرهم بفارق واضح. تقدر تهجم.</p>`
      : myPower > est
        ? `<p class="sheet-meta">جيشك <bdi dir="ltr">${nf(myPower)}</bdi> — أعلى شوية منهم. المعركة ممكن تكون متقاربة.</p>`
        : `<p class="sheet-meta">جيشك <bdi dir="ltr">${nf(myPower)}</bdi> — أقل من تقديرهم. جنّد أو رقّي الثكنة قبل ما تهجم.</p>`;
  const modal = $('#modal');
  modal.innerHTML = `
    <div class="modal-card">
      <span class="result-badge win">استطلاع</span>
      <h2 class="modal-title">جاسوس رجع من ${playerName(report.targetName)}</h2>
      <p class="modal-sub">تقرير استطلاع${report.ts ? ` · ${new Date(report.ts).toLocaleString('ar-EG-u-nu-latn', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}</p>
      <div class="stat-grid">
        <div class="stat-box"><div class="k">قوة تقديرية</div><div class="v" style="color:var(--gold-2)"><bdi dir="ltr">${nf(report.estimatedPower || 0)}</bdi></div></div>
        <div class="stat-box"><div class="k">جيشهم</div><div class="v" style="font-size:12.5px">${armyText || 'مش واضح'}</div></div>
      </div>
      ${scoutVerdict}
      <p class="sheet-meta">الرقم تقديري — الجاسوس ممكن يغلط في حدود <bdi dir="ltr">15%</bdi>. لو الفرق بسيط، جهّز احتياطي.</p>
      <ul class="log-lines">
        ${(report.lines || []).filter((line) => !String(line).startsWith('قوة المدينة التقديرية')).map((line) => `<li>${bidiNums(line)}</li>`).join('')}
      </ul>
      <div class="modal-actions">
        <button class="btn primary" id="close-modal">تمام</button>
      </div>
    </div>`;
  modal.className = 'modal';
  modal.classList.remove('hidden');
  $('#close-modal').onclick = closeModal;
}

function bidiNums(text) {
  return String(text).replace(/([+\-\u2212]?\d[\d,]*(?:\.\d+)?(?:\s*%)?)/g, '<bdi dir="ltr">$1</bdi>');
}

function showBattleModal(report) {
  const isDef = report.kind === 'defense';
  const loot = report.loot
    ? Object.entries(report.loot)
        .filter(([, v]) => v > 0)
        .map(([res, v]) => `${nf(v)} ${RES_LABELS[res]}`)
        .join('، ')
    : 'مفيش';

  const lootChips = report.loot
    ? Object.entries(report.loot)
        .filter(([, v]) => v > 0)
        .map(
          ([res, v]) =>
            `<span class="reward-chip"><svg class="ic"><use href="#${RES_ICONS[res]}"/></svg><b>${compact(v)}</b></span>`
        )
        .join('')
    : '';

  const lossLines = Object.entries(report.losses || {})
    .filter(([, v]) => v > 0)
    .map(([key, v]) => {
      return `${TROOP_NAMES[key] || key} ${nf(v)}`;
    })
    .join('، ') || 'ولا جندي';

  const modal = $('#modal');
  modal.innerHTML = `
    <div class="modal-card">
      <span class="result-badge ${report.win ? 'win' : 'lose'}">${report.win ? 'انتصار' : 'هزيمة'}</span>
      <h2 class="modal-title">${isDef ? `هجوم من ${playerName(report.targetName)}` : playerName(report.targetName)}</h2>
      <p class="modal-sub">${isDef ? 'تقرير دفاع' : 'تقرير المعركة'}${report.ts ? ` · ${new Date(report.ts).toLocaleString('ar-EG-u-nu-latn', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}</p>

      <div class="vs-row">
        <div class="vs-cell"><div class="vs-label">${isDef ? 'هجوم العدو' : 'هجومك'}</div><div class="vs-value" style="color:var(--gold-2)">${nf(report.attackPower)}</div></div>
        <div class="vs-sep">ضد</div>
        <div class="vs-cell"><div class="vs-label">${isDef ? 'دفاعك' : 'دفاع العدو'}</div><div class="vs-value">${nf(report.defensePower)}</div></div>
      </div>

      ${lootChips ? `<div class="reward-label">${isDef ? 'اللي اتاخد منك' : 'الغنيمة'}</div><div class="reward-row">${lootChips}</div>` : ''}
      <div class="stat-grid">
        <div class="stat-box"><div class="k">خسائرك</div><div class="v" style="color:var(--red)">${nf(report.lostTotal)}</div></div>
        ${isDef
          ? `<div class="stat-box loot-box"><div class="k">المستشفى رجّع</div><div class="v" style="color:var(--green)">${nf(report.healed || 0)}</div></div>`
          : `<div class="stat-box loot-box"><div class="k">خبرة القائد</div><div class="v" style="color:var(--gold-2)"><bdi dir="ltr">+${nf(report.xpGain || 0)}</bdi>${report.heroLevel ? ` · مستوى ${report.heroLevel}` : ''}</div></div>`}
      </div>

      <ul class="log-lines">
        ${(report.lines || []).map((line) => `<li>${bidiNums(line)}</li>`).join('')}
        <li>الخسائر بالتفصيل: ${lossLines}</li>
      </ul>

      <div class="modal-actions">
        ${report.targetId ? `<button class="btn ghost" id="rematch">اهجم تاني</button>` : ''}
        <button class="btn primary" id="close-modal">تمام</button>
      </div>
    </div>`;
  modal.className = 'modal';
  modal.classList.remove('hidden');
  $('#close-modal').onclick = closeModal;
  const rematch = $('#rematch');
  if (rematch) {
    rematch.onclick = () => {
      closeModal();
      doAttack(report.targetId);
    };
  }
}

// ---------- live ticking ----------

const finishedJobs = new Set();
function celebrate() {
  const wrap = document.createElement('div');
  wrap.className = 'confetti';
  for (let i = 0; i < 26; i++) {
    const piece = document.createElement('span');
    piece.style.setProperty('--x', (Math.random() * 2 - 1).toFixed(2));
    piece.style.setProperty('--delay', (Math.random() * 0.35).toFixed(2) + 's');
    piece.style.setProperty('--spin', Math.round(Math.random() * 720 - 360) + 'deg');
    wrap.appendChild(piece);
  }
  document.body.appendChild(wrap);
  setTimeout(() => wrap.remove(), 1700);
}

function tick() {
  document.querySelectorAll('.job[data-finish]').forEach((job) => {
    const finish = Number(job.dataset.finish);
    if (!finish || now() < finish) return;
    const key = `${finish}`;
    if (finishedJobs.has(key)) return;
    finishedJobs.add(key);
    celebrate();
    sfx('win');
    setTimeout(() => loadState(true), 700);
  });
  document.querySelectorAll('[data-countdown]').forEach((el) => {
    const finish = Number(el.dataset.countdown);
    const remaining = (finish - now()) / 1000;
    el.textContent = remaining > 0 ? fmtTime(remaining) : 'خلص';
  });
  document.querySelectorAll('.job[data-finish]').forEach((job) => {
    const start = Number(job.dataset.start);
    const finish = Number(job.dataset.finish);
    const pct = Math.max(0, Math.min(100, ((now() - start) / (finish - start)) * 100));
    const bar = job.querySelector('[data-progress]');
    if (bar) bar.style.width = pct + '%';
  });
}

// ---------- events ----------

document.addEventListener('click', (event) => {
  const openReport = event.target.closest('[data-report-open]');
  if (openReport) {
    const id = openReport.getAttribute('data-report-open');
    const rep = state.reports.find((x) => String(x.id) === String(id));
    if (rep) {
      if (rep.kind === 'scout') showScoutModal(rep);
      else showBattleModal(rep);
    }
    return;
  }
  const filterBtn = event.target.closest('[data-report-filter]');
  if (filterBtn) {
    reportFilter = filterBtn.getAttribute('data-report-filter');
    renderReports();
    return;
  }
  const target = event.target.closest('[data-build],[data-train],[data-attack],[data-hunt],[data-speedup],[data-qty],[data-quest],[data-starter],[data-starter-finish],[data-chapter],[data-chapter-finish],[data-confirm-attack],[data-campaign],[data-event-goal],[data-achv],[data-claim-all],[data-spin],[data-skill],[data-recruit],[data-tile],[data-occupy],[data-release],[data-scout],[data-pvp],[data-confirm-pvp],[data-hero],[data-help],[data-research],[data-traps],[data-support],[data-recall],[data-screen-jump],[data-open],[data-open-hero],[data-ally-join],[data-rival],.tab');
  if (!target) return;

  if (target.dataset.build) sfx('build');
  else if (target.dataset.train) sfx('train');
  else if (target.dataset.attack || target.dataset.pvp) sfx('tap');
  else sfx('tap');

  if (target.dataset.tile) return openTile(target.dataset.tile);
  if (target.dataset.occupy) return doOccupy(target.dataset.occupy);
  if (target.dataset.release) return doRelease(target.dataset.release);
  if (target.dataset.scout) return doScout(target.dataset.scout);
  if (target.dataset.pvp) return openPvpConfirm(target.dataset.pvp);
  if (target.dataset.confirmPvp) return doPvpAttack(target.dataset.confirmPvp);
  if (target.dataset.open) return openBuildingSheet(target.dataset.open);
  if (target.dataset.openHero) return openHeroSheet(target.dataset.openHero);
  if (target.dataset.hero) return doHeroUpgrade(target.dataset.hero);
  if (target.dataset.research) return doResearch(target.dataset.research);
  if (target.dataset.traps) return doTraps(target.dataset.traps);
  if (target.dataset.support) return doSupport(target.dataset.support);
  if (target.dataset.recall) return doRecall();
  if (target.dataset.screenJump) {
    screen = target.dataset.screenJump;
    render();
    const sel = target.dataset.jumpSel;
    if (sel) setTimeout(() => document.querySelector(sel)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 260);
    return;
  }
  if (target.dataset.help) return doHelp(Number(target.dataset.help));
  if (target.dataset.quest) return doQuest(target.dataset.quest);
  if (target.dataset.starter) return doStarter(target.dataset.starter);
  if (target.dataset.starterFinish) return doStarterFinish();
  if (target.dataset.chapter) return doChapter(target.dataset.chapter);
  if (target.dataset.chapterFinish) return doChapterFinish();
  if (target.dataset.confirmAttack) return runAttack(target.dataset.confirmAttack);
  if (target.dataset.allyJoin) return doAllianceJoin(target.dataset.allyJoin);
  if (target.dataset.rival) {
    const tagInput = $('#war-tag');
    if (tagInput) {
      tagInput.value = target.dataset.rival;
      tagInput.focus();
      sfx('tap');
    }
    return;
  }
  if (target.dataset.campaign) return doCampaign(target.dataset.campaign);
  if (target.dataset.eventGoal) return doEventGoal();
  if (target.dataset.claimAll) return claimAll();
  if (target.dataset.achv) return doAchievement(target.dataset.achv);
  if (target.dataset.skill) return upgradeSkill(currentHeroKey, target.dataset.skill);
  if (target.dataset.recruit) return doRecruit();
  if (target.dataset.spin) return doSpin();
  if (target.dataset.build) return doBuild(target.dataset.build);
  if (target.dataset.train) return doTrain(target.dataset.train);
  if (target.dataset.hunt) return doHunt();
  if (target.dataset.attack) return doAttack(target.dataset.attack);
  if (target.dataset.speedup) return doSpeedUp(Number(target.dataset.speedup));

  if (target.dataset.qty) {
    const key = target.dataset.qty;
    const delta = Number(target.dataset.delta);
    trainQty[key] = Math.max(1, Math.min(200, (trainQty[key] || 1) + delta));
    renderArmy();
    return;
  }

  if (target.classList.contains('tab')) {
    screen = target.dataset.screen;
    render();
    // تبويب التحالف بيقرأ قائمة التحالفات من السيرفر، فبنحدّثها كل ما نفتحه
    if (screen === 'alliance') loadState(true);
  }
});

document.addEventListener('input', (event) => {
  const input = event.target.closest('[data-qty-input]');
  if (!input) return;
  const key = input.dataset.qtyInput;
  const value = Math.max(1, Math.min(200, Math.floor(Number(input.value) || 1)));
  trainQty[key] = value;
  // حدّث السعر والزر من غير ما نعيد رسم الحقل نفسه
  const card = input.closest('.troop-card');
  const troop = state.troops.find((t) => t.key === key);
  const cost = {};
  for (const [res, per] of Object.entries(troop.cost)) cost[res] = per * value;
  const costLine = card.querySelector('.cost-line');
  if (costLine) costLine.innerHTML = costHtml(cost);
  const button = card.querySelector('[data-train]');
  if (button && !state.army.trainingBusy) {
    button.disabled = !canAfford(cost);
    button.textContent = `درّب ${nf(value)}`;
  }
});

$('#wallet-btn').addEventListener('click', openTopup);
document.addEventListener('click', (event) => {
  if (event.target.closest('#help-btn')) {
    showTour(true);
    return;
  }
  if (event.target.closest('#sfx-toggle')) {
    toggleSfx();
    return;
  }
  if (event.target.closest('#support-btn')) {
    openTopup(true);
    return;
  }
  if (event.target.closest('[data-jump]')) {
    const target = document.getElementById(event.target.closest('[data-jump]').dataset.jump);
    if (target) {
      const top = target.getBoundingClientRect().top + window.scrollY - 74;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
    return;
  }
  if (event.target.closest('#keep-btn')) {
    copyKeepLink();
    return;
  }
  if (event.target.closest('#invite-btn')) {
    copyInviteLink();
    return;
  }
  const shareBtn = event.target.closest('[data-share]');
  if (shareBtn) {
    shareInvite(shareBtn.dataset.share);
    return;
  }
  if (event.target.closest('#guide-full')) {
    showGuide();
    return;
  }
});
$('#start-btn').addEventListener('click', startGame);
$('#boot-retry').addEventListener('click', retryBoot);
$('#name-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') startGame();
});

// ---------- boot ----------

// كود الدعوة: بنحتفظ بيه عشان الشاشة تقول «فلان دعاك» ويتسجل مع الحساب الجديد
let inviteCode = '';
let inviteName = '';
function captureInvite() {
  const params = new URLSearchParams(location.search);
  const ref = params.get('ref');
  if (!ref) return;
  inviteCode = ref;
  const box = document.getElementById('invite-line');
  if (box) box.classList.remove('hidden');
  fetch('/api/invite?ref=' + encodeURIComponent(ref))
    .then((r) => r.json())
    .then((data) => {
      if (!data || !data.name) return;
      inviteName = data.name;
      const line = document.getElementById('invite-line');
      if (line) {
        line.innerHTML = `<b>${playerName(data.name)}</b> دعاك للعبة — ابدأ مملكتك جنبه.`;
        line.classList.remove('hidden');
      }
    })
    .catch(() => {});
}

(function boot() {
  const params = new URLSearchParams(location.search);
  const urlToken = params.get('t');
  if (urlToken) {
    setToken(urlToken);
    history.replaceState(null, '', location.pathname);
  }
  captureInvite();
  armMusic();
  wireRotateHint();
  loadState();
  // مزامنة خفيفة مع السيرفر: كل حركة من اللاعب بترجّع الحالة الجديدة فورًا،
  // والباكجراوند سينك كل 5 دقايق بس وهو شايف التاب. التاب المخفي مش بيسأل خالص.
  // ده اللي بيخلّي استهلاك قاعدة البيانات (Neon) يفضل صغير جدًا.
  const SYNC_MS = 5 * 60 * 1000;
  setInterval(() => {
    if (document.visibilityState === 'visible') loadState(true);
  }, SYNC_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') loadState(true);
  });
  setInterval(tick, 400);
})();
