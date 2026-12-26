'use strict';

// ===== سيوف السلاطين — منطق اللعبة =====
// كل الأسماء والأرقام والتصميم من عندنا. مفيش أي أصول أو كود من أي لعبة تانية.

const CONFIG = require('./config');

const RESOURCES = ['gold', 'food', 'wood', 'iron', 'silver'];
const RESOURCE_LABELS = { gold: 'ذهب', food: 'طعام', wood: 'خشب', iron: 'حديد', silver: 'فضة' };

const BUILDINGS = {
  castle: {
    name: 'القلعة',
    desc: 'قلب المدينة. كل مستوى يرفع إنتاج كل المباني ٦٪، ومستوى القلعة هو سقف باقي المباني.',
    maxLevel: 12,
    baseCost: { gold: 500, food: 350, wood: 300 },
    baseTime: 40,
    produces: null,
  },
  farm: {
    name: 'المزرعة',
    desc: 'تنتج الطعام على مدار الوقت.',
    maxLevel: 12,
    baseCost: { gold: 200, wood: 120 },
    baseTime: 25,
    produces: { food: 420 },
  },
  mine: {
    name: 'المنجم',
    desc: 'ينتج الذهب على مدار الوقت.',
    maxLevel: 12,
    baseCost: { food: 220, wood: 160 },
    baseTime: 25,
    produces: { gold: 300 },
  },
  sawmill: {
    name: 'المنشرة',
    desc: 'تنتج الخشب على مدار الوقت.',
    maxLevel: 12,
    baseCost: { gold: 220, food: 160 },
    baseTime: 25,
    produces: { wood: 280 },
  },
  foundry: {
    name: 'المسبك',
    desc: 'ينتج الحديد اللي بيجهّز الفرسان.',
    maxLevel: 12,
    baseCost: { gold: 260, wood: 180 },
    baseTime: 30,
    produces: { iron: 180 },
  },
  mint: {
    name: 'دار السكة',
    desc: 'تنتج الفضة اللي بيحتاجها الرماة.',
    maxLevel: 12,
    baseCost: { gold: 240, wood: 200 },
    baseTime: 30,
    produces: { silver: 120 },
  },
  barracks: {
    name: 'الثكنة',
    desc: 'كل مستوى يسرّع تدريب الجنود ٨٪.',
    maxLevel: 12,
    baseCost: { gold: 350, food: 250, wood: 200 },
    baseTime: 35,
    produces: null,
  },
  warehouse: {
    name: 'المخزن',
    desc: 'يرفع سعة تخزين كل الموارد.',
    maxLevel: 12,
    baseCost: { gold: 300, wood: 250 },
    baseTime: 30,
    produces: null,
  },
};

const TROOPS = {
  infantry: {
    name: 'مشاة',
    desc: 'رجّالة بالسيف والدرع. رخاص وكتيرين، وبيمسكوا الفرسان.',
    atk: 10,
    def: 12,
    cost: { gold: 60, food: 40 },
    seconds: 6,
  },
  archer: {
    name: 'رماة',
    desc: 'ضرب من بعيد. بيفرّقوا المشاة، لكن الفرسان بيدوسوا عليهم.',
    atk: 17,
    def: 7,
    cost: { gold: 90, wood: 60, silver: 25 },
    seconds: 9,
  },
  cavalry: {
    name: 'فرسان',
    desc: 'خيّالة سريعة. أقوى وحدة عندك، وبتكسر الرماة.',
    atk: 28,
    def: 15,
    cost: { gold: 150, food: 90, iron: 30 },
    seconds: 15,
  },
};

// أبطال بندرتهم SSS — كل بطل بيقوّي نوع جنود
const HERO_DEFS = {
  hero_archer_sss: {
    name: 'قوس الفجر',
    rarity: 'SSS',
    unit: 'archer',
    bonus: 0.25,
    desc: 'بطل رماية أسطوري: +٢٥٪ هجوم للرماة.',
  },
  hero_infantry_sss: {
    name: 'درع الصحراء',
    rarity: 'SSS',
    unit: 'infantry',
    bonus: 0.25,
    desc: 'بطل مشاة أسطوري: +٢٥٪ هجوم للمشاة.',
  },
};

// حجر ورقة مقص: كل نوع بيقوّي على نوع وبينضرب من نوع
const COUNTERS = { archer: 'infantry', infantry: 'cavalry', cavalry: 'archer' };
const COUNTER_BONUS = 1.35;
const COUNTER_PENALTY = 0.85;

const TARGETS = [
  { id: 'camp-1', name: 'معسكر قطّاع الطرق ١', power: 120, profile: 'infantry', loot: { gold: 400, food: 300, wood: 250 }, note: 'دورية صغيرة بتقطع طريق القوافل.' },
  { id: 'camp-2', name: 'معسكر قطّاع الطرق ٢', power: 340, profile: 'archer', loot: { gold: 950, food: 700, wood: 520 }, note: 'رماة على التلال. المدرّع بيتعب معاهم.' },
  { id: 'convoy', name: 'قافلة تجارية محصّنة', power: 620, profile: 'cavalry', loot: { gold: 1600, food: 200, wood: 900 }, note: 'حرّاس على خيول. الذهب كتير والطعام قليل.' },
  { id: 'camp-3', name: 'حصن اللصوص', power: 1100, profile: 'infantry', loot: { gold: 2400, food: 1800, wood: 1500 }, note: 'حصن حجري وحرس على الأسوار.' },
  { id: 'camp-4', name: 'قلعة المرتزقة', power: 2400, profile: 'archer', loot: { gold: 5000, food: 3600, wood: 3000 }, note: 'مرتزقة مدفوع لهم. رماة على الأبراج.' },
  { id: 'camp-5', name: 'جيش الغزاة', power: 5200, profile: 'cavalry', loot: { gold: 11000, food: 8000, wood: 6500 }, note: 'جيش كامل على الحدود، معظمه فرسان.' },
];

const QUEST_DEFS = {
  build: { title: 'رقّي أي مبنى مرة واحدة', target: 1 },
  train: { title: 'درّب ٢٠ جندي', target: 20 },
  battle: { title: 'اكسب معركة واحدة', target: 1 },
};

const START_RESOURCES = { gold: 1500, food: 1200, wood: 900 };
const START_TROOPS = { infantry: 24, archer: 6, cavalry: 0 };
const MAX_LEVEL = 12;
const HERO_MAX_LEVEL = 30;

// الأرقام الافتراضية من config.js، وأي تعديل من أداة الإدارة بيتخزن في قاعدة البيانات
const SETTINGS_DEFAULTS = {
  castle_reward_dollars: String(CONFIG.economy.castleLevelRewardDollars),
  daily_credit_dollars: String(CONFIG.economy.dailyCreditDollars),
  event_reward_dollars: String(CONFIG.economy.eventRewardDollars),
  quest_reward_dollars: null, // لو اتحدد بيلغي مكافأة الدولار لكل مهمة
  support_whatsapp: CONFIG.support.whatsapp,
};

class GameError extends Error {}

// ---------- حسابات ----------

function roundTo10(n) {
  return Math.max(10, Math.round(n / 10) * 10);
}

function upgradeCost(key, level) {
  const b = BUILDINGS[key];
  const out = {};
  for (const [res, base] of Object.entries(b.baseCost)) {
    out[res] = roundTo10(base * Math.pow(1.5, level - 1));
  }
  return out;
}

function upgradeSeconds(key, level) {
  return Math.round(BUILDINGS[key].baseTime * Math.pow(1.3, level - 1));
}

function productionRates(levels, multipliers = {}) {
  const castle = levels.castle || 1;
  const bonus = 1 + 0.06 * (castle - 1);
  const rates = {};
  for (const res of RESOURCES) rates[res] = 0;
  for (const [key, b] of Object.entries(BUILDINGS)) {
    if (!b.produces) continue;
    const level = levels[key] || 0;
    for (const [res, perLevel] of Object.entries(b.produces)) {
      rates[res] += perLevel * level * bonus * (multipliers[res] || 1);
    }
  }
  return rates;
}

function eventProductionMultipliers(now = Date.now()) {
  const event = eventForDay(now);
  return event && event.productionMultipliers ? event.productionMultipliers : {};
}

function capacityFor(levels) {
  return 3000 + 2500 * (levels.warehouse || 1);
}

function barracksSpeed(levels) {
  return 1 + 0.08 * ((levels.barracks || 1) - 1);
}

function counterMultiplier(unitKey, targetProfile) {
  if (!targetProfile) return 1;
  if (COUNTERS[unitKey] === targetProfile) return COUNTER_BONUS;
  if (COUNTERS[targetProfile] === unitKey) return COUNTER_PENALTY;
  return 1;
}

function heroMultiplier(heroLevel) {
  return 1 + 0.02 * (Math.max(1, heroLevel) - 1);
}

function heroXpForNext(heroLevel) {
  return 100 + (heroLevel - 1) * 60;
}

function heroBonusAtLevel(key, level) {
  const def = HERO_DEFS[key];
  if (!def) return 0;
  const perLevel = CONFIG.economy.heroes.bonusPerLevel;
  return def.bonus + perLevel * (Math.max(1, level || 1) - 1);
}

function heroUnitBonus(heroRows) {
  const bonus = {};
  for (const row of heroRows) {
    const def = HERO_DEFS[row.key];
    if (!def) continue;
    bonus[def.unit] = (bonus[def.unit] || 0) + heroBonusAtLevel(row.key, row.level);
  }
  return bonus;
}

function effectivePower(army, levels, heroLevel, targetProfile, heroKeys = []) {
  const unitBonus = heroUnitBonus(heroKeys);
  let atk = 0;
  for (const [key, t] of Object.entries(TROOPS)) {
    const bonus = 1 + (unitBonus[key] || 0);
    atk += (army[key] || 0) * t.atk * bonus * counterMultiplier(key, targetProfile);
  }
  const castleBonus = 1 + 0.05 * ((levels.castle || 1) - 1);
  return Math.round(atk * castleBonus * heroMultiplier(heroLevel || 1));
}

function trainSeconds(key, count, levels) {
  return Math.max(1, Math.round((TROOPS[key].seconds * count) / barracksSpeed(levels)));
}

function todayKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

// ---------- قراءة ----------

function buildingLevels(db, accountId) {
  const rows = db.prepare('SELECT key, level FROM buildings WHERE account_id = ?').all(accountId);
  const levels = {};
  for (const key of Object.keys(BUILDINGS)) levels[key] = 1;
  for (const row of rows) levels[row.key] = row.level;
  return levels;
}

function troopCounts(db, accountId) {
  const rows = db.prepare('SELECT key, count FROM troops WHERE account_id = ?').all(accountId);
  const army = {};
  for (const key of Object.keys(TROOPS)) army[key] = 0;
  for (const row of rows) army[row.key] = row.count;
  return army;
}

function getCity(db, accountId) {
  return db.prepare('SELECT * FROM cities WHERE account_id = ?').get(accountId);
}

function heroRowsFor(db, accountId) {
  return db.prepare('SELECT key, level, xp FROM heroes WHERE account_id = ? ORDER BY obtained_at').all(accountId);
}

function heroKeysFor(db, accountId) {
  return heroRowsFor(db, accountId).map((row) => row.key);
}

function getAccount(db, accountId) {
  return db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId);
}

// مزوّد إنتاج الحقول المحتلة — بيتظبط من server.js عشان مفيش اعتماد دائري
let fieldRateProvider = null;

function setFieldRateProvider(fn) {
  fieldRateProvider = fn;
}

function occupiedFieldRates(db, accountId) {
  if (!fieldRateProvider) return {};
  try {
    return fieldRateProvider(db, accountId) || {};
  } catch (err) {
    return {};
  }
}

// ---------- الإعدادات ----------

function getSetting(db, key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  const value = row ? row.value : SETTINGS_DEFAULTS[key];
  return value === undefined ? null : value;
}

function getNumberSetting(db, key) {
  return Math.max(0, Math.floor(Number(getSetting(db, key)) || 0));
}

function setSetting(db, key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, String(value));
  return { ok: true, key, value: String(value) };
}

function getConfig(db) {
  return {
    castleRewardDollars: getNumberSetting(db, 'castle_reward_dollars'),
    dailyCreditDollars: getNumberSetting(db, 'daily_credit_dollars'),
    eventRewardDollars: getNumberSetting(db, 'event_reward_dollars'),
    questRewards: {
      build: questRewardFor(db, 'build'),
      train: questRewardFor(db, 'train'),
      battle: questRewardFor(db, 'battle'),
    },
    castleMilestones: CONFIG.economy.castleMilestones,
    startDollars: CONFIG.economy.startDollars,
    supportWhatsapp: getSetting(db, 'support_whatsapp'),
    settingsKeys: Object.keys(SETTINGS_DEFAULTS),
  };
}

function questRewardFor(db, key) {
  const base = CONFIG.economy.questRewards[key] || { dollars: 0 };
  const override = getSetting(db, 'quest_reward_dollars');
  const dollars = override === null ? base.dollars : Math.max(0, Number(override) || 0);
  return { ...base, dollars };
}

function eventForDay(now = Date.now()) {
  const list = CONFIG.events;
  if (!list.length) return null;
  const dayIndex = Math.floor(now / 86400000) % list.length;
  return list[dayIndex];
}

function eventState(db, accountId, now = Date.now()) {
  const event = eventForDay(now);
  if (!event) return null;
  const day = todayKey();
  const claimed = !!db
    .prepare('SELECT 1 FROM event_claims WHERE account_id = ? AND day = ? AND event_key = ?')
    .get(accountId, day, event.key);
  return {
    key: event.key,
    title: event.title,
    desc: event.desc,
    actionLabel: event.actionLabel,
    reward: getNumberSetting(db, 'event_reward_dollars'),
    claimed,
  };
}

// مكافأة حدث اليوم: بتتصرف مرة واحدة في اليوم لما اللاعب يعمل فعل الحدث
function grantEventReward(db, accountId, action, now = Date.now()) {
  const event = eventForDay(now);
  if (!event || event.action !== action) return 0;
  const day = todayKey();
  const claimed = db
    .prepare('SELECT 1 FROM event_claims WHERE account_id = ? AND day = ? AND event_key = ?')
    .get(accountId, day, event.key);
  if (claimed) return 0;
  db.prepare('INSERT INTO event_claims (account_id, day, event_key, ts) VALUES (?, ?, ?, ?)')
    .run(accountId, day, event.key, now);
  const amount = getNumberSetting(db, 'event_reward_dollars');
  if (amount > 0) {
    db.prepare('UPDATE accounts SET dollars = dollars + ? WHERE id = ?').run(amount, accountId);
    walletLog(db, accountId, amount, 'event', 'مكافأة ' + event.title, now);
  }
  return amount;
}

function walletLog(db, accountId, amount, source, note, now = Date.now()) {
  if (!amount) return;
  db.prepare('INSERT INTO wallet_log (account_id, ts, amount, source, note) VALUES (?, ?, ?, ?, ?)')
    .run(accountId, now, amount, source, note || null);
}

// ---------- الرصيد اليومي ----------

function applyDailyCredit(db, accountId, now = Date.now()) {
  const day = todayKey();
  const account = getAccount(db, accountId);
  if (!account || account.last_daily_day === day) return 0;
  const amount = getNumberSetting(db, 'daily_credit_dollars');
  db.prepare('UPDATE accounts SET dollars = dollars + ?, last_daily_day = ? WHERE id = ?')
    .run(amount, day, accountId);
  db.prepare('INSERT INTO daily_claims (account_id, day, amount, ts) VALUES (?, ?, ?, ?) ON CONFLICT(account_id, day) DO NOTHING')
    .run(accountId, day, amount, now);
  walletLog(db, accountId, amount, 'daily', 'الرصيد اليومي', now);
  return amount;
}

// ---------- هدية البداية ----------

function claimStarterGift(db, accountId) {
  const now = Date.now();
  settle(db, accountId, now);
  const account = getAccount(db, accountId);
  if (!account) throw new GameError('الحساب مش موجود');
  if (account.starter_claimed) throw new GameError('خدت هدية البداية خلاص.');

  const gift = CONFIG.economy.starterGift;
  const values = [];
  const sets = [];
  for (const res of RESOURCES) {
    const amount = Math.max(0, Number(gift.resources[res]) || 0);
    sets.push(`${res} = ${res} + ?`);
    values.push(amount);
  }
  db.prepare(`UPDATE cities SET ${sets.join(', ')} WHERE account_id = ?`).run(...values, accountId);

  for (const key of gift.heroes) {
    if (!HERO_DEFS[key]) continue;
    db.prepare('INSERT INTO heroes (account_id, key, obtained_at) VALUES (?, ?, ?) ON CONFLICT(account_id, key) DO NOTHING')
      .run(accountId, key, now);
  }
  db.prepare('UPDATE accounts SET starter_claimed = 1 WHERE id = ?').run(accountId);
  walletLog(db, accountId, 0, 'starter', 'هدية البداية', now);
  return { ok: true, message: 'اتفضلت هدية البداية. أبطال SSS في الثكنة والموارد في المخزن.' };
}

// ---------- طلبات الشحن ----------

function requestTopup(db, accountId, note, amountHint) {
  const now = Date.now();
  const pending = db.prepare("SELECT id FROM topup_requests WHERE account_id = ? AND status = 'pending'")
    .get(accountId);
  if (pending) {
    return { ok: true, alreadyPending: true, message: 'طلبك اللي فات لسه مستني رد صاحب اللعبة.' };
  }
  db.prepare('INSERT INTO topup_requests (account_id, ts, amount_hint, note, status) VALUES (?, ?, ?, ?, ?)')
    .run(accountId, now, amountHint ? String(amountHint).slice(0, 40) : null, note ? String(note).slice(0, 300) : null, 'pending');
  return { ok: true, message: 'وصل طلب الشحن. كلّم صاحب اللعبة على واتساب وهو هيضيف الرصيد.' };
}

// ---------- المهام اليومية ----------

function questProgress(db, accountId, key, amount = 1) {
  const def = QUEST_DEFS[key];
  if (!def) return;
  const day = todayKey();
  const row = db.prepare('SELECT progress FROM quests WHERE account_id = ? AND day = ? AND key = ?')
    .get(accountId, day, key);
  if (!row) {
    db.prepare('INSERT INTO quests (account_id, day, key, progress, claimed) VALUES (?, ?, ?, ?, 0)')
      .run(accountId, day, key, Math.min(def.target, amount));
  } else {
    db.prepare('UPDATE quests SET progress = MIN(?, progress + ?) WHERE account_id = ? AND day = ? AND key = ?')
      .run(def.target, amount, accountId, day, key);
  }
}

function claimQuest(db, accountId, key) {
  settle(db, accountId);
  const def = QUEST_DEFS[key];
  if (!def) throw new GameError('مهمة غير معروفة.');
  const day = todayKey();
  const row = db.prepare('SELECT * FROM quests WHERE account_id = ? AND day = ? AND key = ?')
    .get(accountId, day, key);
  if (!row || row.progress < def.target) throw new GameError('المهمة لسه ما اكتملتش.');
  if (row.claimed) throw new GameError('خدت مكافأة المهمة دي خلاص.');

  db.prepare('UPDATE quests SET claimed = 1 WHERE account_id = ? AND day = ? AND key = ?')
    .run(accountId, day, key);
  const reward = questRewardFor(db, key);
  if (reward.dollars) {
    db.prepare('UPDATE accounts SET dollars = dollars + ? WHERE id = ?').run(reward.dollars, accountId);
    walletLog(db, accountId, reward.dollars, 'quest', 'مكافأة مهمة: ' + def.title);
  }
  const gold = reward.gold || 0;
  const food = reward.food || 0;
  const wood = reward.wood || 0;
  if (gold || food || wood) {
    db.prepare('UPDATE cities SET gold = gold + ?, food = food + ?, wood = wood + ? WHERE account_id = ?')
      .run(gold, food, wood, accountId);
  }
  return { ok: true, message: 'خدت مكافأة المهمة.' };
}

// ---------- إنشاء حساب ----------

function createAccount(db, name) {
  const now = Date.now();
  const id = 'acc_' + randomHex(5);
  const token = randomHex(16);
  const cityName = (name && String(name).trim().slice(0, 24)) || 'مدينتي';
  db.prepare('INSERT INTO accounts (id, token, name, dollars, created_at, hero_level, hero_xp, last_daily_day) VALUES (?, ?, ?, ?, ?, 1, 0, ?)')
    .run(id, token, cityName, CONFIG.economy.startDollars, now, todayKey());
  db.prepare('UPDATE accounts SET shield_until = ? WHERE id = ?')
    .run(now + CONFIG.economy.pvp.newPlayerShieldHours * 3600 * 1000, id);
  db.prepare('INSERT INTO cities (account_id, name, gold, food, wood, iron, silver, last_tick) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, cityName, START_RESOURCES.gold, START_RESOURCES.food, START_RESOURCES.wood, 0, 0, now);
  for (const key of Object.keys(BUILDINGS)) {
    db.prepare('INSERT INTO buildings (account_id, key, level) VALUES (?, ?, 1)').run(id, key);
  }
  for (const [key, count] of Object.entries(START_TROOPS)) {
    db.prepare('INSERT INTO troops (account_id, key, count) VALUES (?, ?, ?)').run(id, key, count);
  }
  return { accountId: id, token, name: cityName };
}

function randomHex(bytes) {
  const crypto = require('crypto');
  return crypto.randomBytes(bytes).toString('hex');
}

function accountByToken(db, token) {
  if (!token) return null;
  return db.prepare('SELECT * FROM accounts WHERE token = ?').get(String(token)) || null;
}

// ---------- التقدّم في الوقت ----------

function settle(db, accountId, now = Date.now()) {
  const city = getCity(db, accountId);
  if (!city) return;

  const levels = buildingLevels(db, accountId);
  const rates = productionRates(levels, eventProductionMultipliers(now));
  const fieldRates = occupiedFieldRates(db, accountId);
  for (const res of RESOURCES) rates[res] = (rates[res] || 0) + (fieldRates[res] || 0);
  const cap = capacityFor(levels);
  const hours = Math.max(0, (now - city.last_tick) / 3600000);

  const next = {};
  for (const r of RESOURCES) {
    // لو الرصيد فوق سعة المخزن (هدية أو شحن) مينزلش، بس الإنتاج بيقف
    next[r] = city[r] >= cap ? city[r] : Math.min(cap, city[r] + rates[r] * hours);
  }

  db.prepare('UPDATE cities SET gold = ?, food = ?, wood = ?, last_tick = ? WHERE account_id = ?')
    .run(next.gold, next.food, next.wood, now, accountId);

  const due = db.prepare('SELECT * FROM jobs WHERE account_id = ? AND finish_at <= ? ORDER BY finish_at')
    .all(accountId, now);
  for (const job of due) {
    if (job.kind === 'building') {
      db.prepare('UPDATE buildings SET level = level + 1 WHERE account_id = ? AND key = ?')
        .run(accountId, job.key);
      if (job.key === 'castle') {
        const reward = getNumberSetting(db, 'castle_reward_dollars');
        if (reward > 0) {
          db.prepare('UPDATE accounts SET dollars = dollars + ? WHERE id = ?').run(reward, accountId);
          walletLog(db, accountId, reward, 'castle', 'مكافأة ترقية القلعة', now);
        }
        const levelRow = db.prepare('SELECT level FROM buildings WHERE account_id = ? AND key = ?')
          .get(accountId, 'castle');
        const milestone = levelRow ? CONFIG.economy.castleMilestones[levelRow.level] : null;
        if (milestone) {
          const milestoneDollars = Math.max(0, Number(milestone.dollars) || 0);
          if (milestoneDollars > 0) {
            db.prepare('UPDATE accounts SET dollars = dollars + ? WHERE id = ?').run(milestoneDollars, accountId);
            walletLog(db, accountId, milestoneDollars, 'milestone', 'محطة قلعة مستوى ' + levelRow.level, now);
          }
          const milestoneGold = Math.max(0, Number(milestone.gold) || 0);
          if (milestoneGold > 0) {
            db.prepare('UPDATE cities SET gold = gold + ? WHERE account_id = ?').run(milestoneGold, accountId);
          }
        }
      }
    } else if (job.kind === 'troops') {
      db.prepare(
        'INSERT INTO troops (account_id, key, count) VALUES (?, ?, ?) ' +
        'ON CONFLICT(account_id, key) DO UPDATE SET count = count + excluded.count'
      ).run(accountId, job.key, job.count);
    }
    db.prepare('DELETE FROM jobs WHERE id = ?').run(job.id);
  }
}

// ---------- الحالة الكاملة ----------

function dollarCostFor(remainingSeconds) {
  return Math.max(1, Math.min(300, Math.ceil(remainingSeconds / 20)));
}

function getState(db, accountId) {
  const now = Date.now();
  settle(db, accountId, now);
  const dailyGranted = applyDailyCredit(db, accountId, now);

  const account = getAccount(db, accountId);
  if (!account) throw new GameError('الحساب مش موجود');

  const city = getCity(db, accountId);
  const levels = buildingLevels(db, accountId);
  const rates = productionRates(levels, eventProductionMultipliers(now));
  const fieldRates = occupiedFieldRates(db, accountId);
  for (const res of RESOURCES) rates[res] = (rates[res] || 0) + (fieldRates[res] || 0);
  const cap = capacityFor(levels);
  const army = troopCounts(db, accountId);
  const heroLevel = account.hero_level || 1;
  const heroXp = account.hero_xp || 0;
  const heroRows = heroRowsFor(db, accountId);
  const heroKeys = heroRows.map((row) => row.key);

  const jobs = db.prepare('SELECT * FROM jobs WHERE account_id = ? ORDER BY finish_at').all(accountId);
  const busyBuildings = new Set(jobs.filter((j) => j.kind === 'building').map((j) => j.key));

  const buildings = Object.entries(BUILDINGS).map(([key, b]) => {
    const level = levels[key];
    const maxed = level >= MAX_LEVEL;
    const castleLevel = levels.castle || 1;
    const lockedByCastle = key !== 'castle' && level >= castleLevel && !maxed;
    const nextCost = maxed ? null : upgradeCost(key, level);
    const nextSeconds = maxed ? null : upgradeSeconds(key, level);
    const rate = b.produces
      ? Object.fromEntries(
          Object.entries(b.produces).map(([res, perLevel]) => [
            res,
            Math.round(perLevel * level * (1 + 0.06 * (castleLevel - 1))),
          ])
        )
      : null;
    return {
      key,
      name: b.name,
      desc: b.desc,
      level,
      maxLevel: MAX_LEVEL,
      produces: rate,
      nextCost,
      nextSeconds,
      maxed,
      locked: lockedByCastle,
      lockHint: lockedByCastle ? `محتاج قلعة مستوى ${level + 1}` : null,
      busy: busyBuildings.has(key),
    };
  });

  const troops = Object.entries(TROOPS).map(([key, t]) => ({
    key,
    name: t.name,
    desc: t.desc,
    atk: t.atk,
    def: t.def,
    cost: t.cost,
    secondsPerUnit: Math.max(1, Math.round(t.seconds / barracksSpeed(levels))),
    count: army[key] || 0,
    beats: COUNTERS[key],
    beatsName: TROOPS[COUNTERS[key]].name,
    losesToName: TROOPS[Object.keys(COUNTERS).find((k) => COUNTERS[k] === key)].name,
  }));

  const jobList = jobs.map((j) => {
    const remaining = Math.max(0, Math.ceil((j.finish_at - now) / 1000));
    const isBuilding = j.kind === 'building';
    const label = isBuilding
      ? `ترقية ${BUILDINGS[j.key].name}`
      : `تدريب ${j.count} ${TROOPS[j.key].name}`;
    return {
      id: j.id,
      kind: j.kind,
      key: j.key,
      count: j.count,
      label,
      finishAt: j.finish_at,
      remaining,
      totalSeconds: Math.max(1, Math.round((j.finish_at - j.start_at) / 1000)),
      dollarCost: dollarCostFor(remaining),
    };
  });

  const reports = db
    .prepare('SELECT id, ts, payload FROM reports WHERE account_id = ? ORDER BY ts DESC LIMIT 20')
    .all(accountId)
    .map((row) => ({ id: row.id, ts: row.ts, ...JSON.parse(row.payload) }));

  const targets = TARGETS.map((t) => ({
    id: t.id,
    name: t.name,
    note: t.note,
    power: t.power,
    loot: t.loot,
    profile: t.profile,
    profileName: TROOPS[t.profile].name,
    yourPower: effectivePower(army, levels, heroLevel, t.profile, heroRows),
    advantage: TROOPS[Object.keys(COUNTERS).find((k) => COUNTERS[k] === t.profile)].name,
    beaten: reports.some((r) => r.targetId === t.id && r.win),
  }));

  const day = todayKey();
  const questRows = db.prepare('SELECT key, progress, claimed FROM quests WHERE account_id = ? AND day = ?')
    .all(accountId, day);
  const questMap = Object.fromEntries(questRows.map((row) => [row.key, row]));
  const quests = Object.entries(QUEST_DEFS).map(([key, q]) => {
    const row = questMap[key];
    const progress = Math.min(q.target, row ? row.progress : 0);
    return {
      key,
      title: q.title,
      target: q.target,
      progress,
      done: progress >= q.target,
      claimed: !!(row && row.claimed),
      reward: questRewardFor(db, key),
    };
  });

  return {
    now,
    account: { id: account.id, name: account.name, dollars: account.dollars },
    hero: {
      level: heroLevel,
      xp: heroXp,
      xpForNext: heroXpForNext(heroLevel),
      bonusPercent: Math.round((heroMultiplier(heroLevel) - 1) * 100),
      maxLevel: HERO_MAX_LEVEL,
    },
    city: {
      name: city.name,
      ...Object.fromEntries(RESOURCES.map((res) => [res, Math.floor(city[res] || 0)])),
      capacity: cap,
      rates: Object.fromEntries(RESOURCES.map((res) => [res, Math.round(rates[res] || 0)])),
    },
    army: {
      total: Object.values(army).reduce((a, b) => a + b, 0),
      power: effectivePower(army, levels, heroLevel, null, heroRows),
      counts: army,
      trainingBusy: jobs.some((j) => j.kind === 'troops'),
    },
    heroes: heroRows.map((row) => {
      const def = HERO_DEFS[row.key] || {};
      const level = row.level || 1;
      return {
        key: row.key,
        name: def.name,
        rarity: def.rarity,
        unit: def.unit,
        desc: def.desc,
        level,
        xp: row.xp || 0,
        xpForNext: 100 * level,
        bonusPercent: Math.round(heroBonusAtLevel(row.key, level) * 100),
        maxLevel: CONFIG.economy.heroes.maxLevel,
        upgradeCost: Math.round(
          CONFIG.economy.heroes.upgradeSilverBase * Math.pow(CONFIG.economy.heroes.upgradeSilverFactor, level - 1)
        ),
      };
    }),
    starter: {
      claimed: !!account.starter_claimed,
      gift: CONFIG.economy.starterGift,
      heroesAvailable: CONFIG.economy.starterGift.heroes
        .filter((key) => HERO_DEFS[key])
        .map((key) => ({ key, ...HERO_DEFS[key] })),
    },
    counters: COUNTERS,
    config: getConfig(db),
    event: eventState(db, accountId, now),
    daily: {
      amount: getNumberSetting(db, 'daily_credit_dollars'),
      grantedNow: dailyGranted,
      day: account.last_daily_day,
      claimedToday: account.last_daily_day === todayKey(),
    },
    topup: (() => {
      const pending = db.prepare("SELECT id, ts FROM topup_requests WHERE account_id = ? AND status = 'pending' ORDER BY ts DESC")
        .get(accountId);
      const last = db.prepare('SELECT ts, status FROM topup_requests WHERE account_id = ? ORDER BY ts DESC')
        .get(accountId);
      return {
        supportWhatsapp: getSetting(db, 'support_whatsapp'),
        pending: !!pending,
        pendingSince: pending ? pending.ts : null,
        lastRequestAt: last ? last.ts : null,
      };
    })(),
    buildings,
    troops,
    jobs: jobList,
    targets,
    reports,
    quests,
    questDay: day,
  };
}

// ---------- أفعال ----------

function spend(city, cost) {
  for (const [res, amount] of Object.entries(cost)) {
    if ((city[res] || 0) < amount) {
      throw new GameError(`مفيش ${RESOURCE_LABELS[res]} كفاية. محتاج ${amount} وعندك ${Math.floor(city[res] || 0)}.`);
    }
  }
}

function payFor(db, accountId, cost) {
  const city = getCity(db, accountId);
  spend(city, cost);
  const sets = [];
  const values = [];
  for (const [res, amount] of Object.entries(cost)) {
    sets.push(`${res} = ${res} - ?`);
    values.push(amount);
  }
  db.prepare(`UPDATE cities SET ${sets.join(', ')} WHERE account_id = ?`).run(...values, accountId);
}

function upgradeBuilding(db, accountId, key) {
  const now = Date.now();
  settle(db, accountId, now);
  const b = BUILDINGS[key];
  if (!b) throw new GameError('المبنى مش موجود');
  const levels = buildingLevels(db, accountId);
  const level = levels[key];
  if (level >= MAX_LEVEL) throw new GameError(`${b.name} وصلت أقصى مستوى.`);
  if (key !== 'castle' && level >= (levels.castle || 1)) {
    throw new GameError(`لازم ترفع القلعة للمستوى ${level + 1} الأول.`);
  }
  const busy = db.prepare('SELECT id FROM jobs WHERE account_id = ? AND kind = ? AND key = ?')
    .get(accountId, 'building', key);
  if (busy) throw new GameError(`${b.name} بتتبني دلوقتي.`);

  const cost = upgradeCost(key, level);
  payFor(db, accountId, cost);
  const event = eventForDay(now);
  const speedFactor = event && event.buildTimeMultiplier ? event.buildTimeMultiplier : 1;
  const seconds = Math.max(1, Math.round(upgradeSeconds(key, level) * speedFactor));
  db.prepare('INSERT INTO jobs (account_id, kind, key, count, start_at, finish_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(accountId, 'building', key, 1, now, now + seconds * 1000);
  questProgress(db, accountId, 'build', 1);
  const eventReward = grantEventReward(db, accountId, 'build', now);
  return {
    ok: true,
    eventReward,
    message: `بدأت ترقية ${b.name} للمستوى ${level + 1} — ${seconds} ثانية.` +
      (eventReward ? ` ومكافأة حدث اليوم ${eventReward} دولار.` : ''),
  };
}

function trainTroops(db, accountId, key, count) {
  const now = Date.now();
  settle(db, accountId, now);
  const t = TROOPS[key];
  if (!t) throw new GameError('الوحدة مش موجودة');
  const n = Math.floor(Number(count));
  if (!Number.isFinite(n) || n <= 0) throw new GameError('حدد عدد الجنود.');
  if (n > 200) throw new GameError('أقصى دفعة ٢٠٠ جندي.');

  const running = db.prepare('SELECT id FROM jobs WHERE account_id = ? AND kind = ?').get(accountId, 'troops');
  if (running) throw new GameError('الثكنة مشغولة بتدريب. استنى الدفعة تخلص.');

  const cost = {};
  for (const [res, per] of Object.entries(t.cost)) cost[res] = per * n;
  payFor(db, accountId, cost);

  const levels = buildingLevels(db, accountId);
  const event = eventForDay(now);
  const speedFactor = event && event.trainTimeMultiplier ? event.trainTimeMultiplier : 1;
  const seconds = Math.max(1, Math.round(trainSeconds(key, n, levels) * speedFactor));
  db.prepare('INSERT INTO jobs (account_id, kind, key, count, start_at, finish_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(accountId, 'troops', key, n, now, now + seconds * 1000);
  questProgress(db, accountId, 'train', n);
  const eventReward = grantEventReward(db, accountId, 'train', now);
  return {
    ok: true,
    eventReward,
    message: `بدأ تدريب ${n} ${t.name} — ${seconds} ثانية.` +
      (eventReward ? ` ومكافأة حدث اليوم ${eventReward} دولار.` : ''),
  };
}

function speedUp(db, accountId, jobId) {
  const now = Date.now();
  settle(db, accountId, now);
  const job = db.prepare('SELECT * FROM jobs WHERE id = ? AND account_id = ?').get(jobId, accountId);
  if (!job) throw new GameError('الشغلانة دي خلصت أو مش موجودة.');
  const remaining = Math.max(1, Math.ceil((job.finish_at - now) / 1000));
  const cost = dollarCostFor(remaining);
  const account = getAccount(db, accountId);
  if (account.dollars < cost) throw new GameError(`محتاج ${cost} دولار وعندك ${account.dollars}.`);
  db.prepare('UPDATE accounts SET dollars = dollars - ? WHERE id = ?').run(cost, accountId);
  db.prepare('UPDATE jobs SET finish_at = ? WHERE id = ?').run(now, job.id);
  settle(db, accountId, now);
  return { ok: true, message: `خلصت الشغلانة بـ ${cost} دولار.` };
}

function attack(db, accountId, targetId) {
  const now = Date.now();
  settle(db, accountId, now);
  const target = TARGETS.find((t) => t.id === targetId);
  if (!target) throw new GameError('الهدف مش موجود.');

  const account = getAccount(db, accountId);
  const levels = buildingLevels(db, accountId);
  const army = troopCounts(db, accountId);
  const total = Object.values(army).reduce((a, b) => a + b, 0);
  if (total <= 0) throw new GameError('مفيش جنود عندك. جنّد من الثكنة الأول.');

  const heroLevel = account.hero_level || 1;
  const heroRows = heroRowsFor(db, accountId);
  const basePower = effectivePower(army, levels, heroLevel, target.profile, heroRows);
  const roll = 0.92 + Math.random() * 0.16;
  const attackPower = Math.round(basePower * roll);
  const defensePower = target.power;
  const win = attackPower >= defensePower;

  const ratio = win
    ? defensePower / Math.max(1, attackPower)
    : attackPower / Math.max(1, defensePower);
  const lossFrac = win
    ? Math.min(0.6, 0.03 + 0.15 * ratio)
    : Math.min(0.95, 0.5 + 0.35 * (1 - ratio));

  const losses = {};
  let lostTotal = 0;
  for (const key of Object.keys(TROOPS)) {
    const n = army[key] || 0;
    const lost = Math.min(n, Math.round(n * lossFrac));
    losses[key] = lost;
    lostTotal += lost;
    if (lost > 0) {
      db.prepare('UPDATE troops SET count = MAX(0, count - ?) WHERE account_id = ? AND key = ?')
        .run(lost, accountId, key);
    }
  }

  let loot = null;
  if (win) {
    const battleEvent = eventForDay(now);
    const lootMultiplier = battleEvent && battleEvent.lootMultiplier ? battleEvent.lootMultiplier : 1;
    loot = {};
    for (const res of RESOURCES) {
      const amount = (target.loot[res] || 0) * (0.85 + Math.random() * 0.3) * lootMultiplier;
      loot[res] = Math.floor(amount);
    }
    db.prepare('UPDATE cities SET gold = gold + ?, food = food + ?, wood = wood + ?, iron = iron + ?, silver = silver + ? WHERE account_id = ?')
      .run(loot.gold, loot.food, loot.wood, loot.iron, loot.silver, accountId);
  }

  // خبرة القائد
  const xpGain = Math.max(3, Math.round(target.power / 8 / (win ? 1 : 2)));
  let heroXp = (account.hero_xp || 0) + xpGain;
  let newLevel = heroLevel;
  let leveled = 0;
  while (newLevel < HERO_MAX_LEVEL && heroXp >= heroXpForNext(newLevel)) {
    heroXp -= heroXpForNext(newLevel);
    newLevel++;
    leveled++;
  }
  db.prepare('UPDATE accounts SET hero_level = ?, hero_xp = ? WHERE id = ?')
    .run(newLevel, heroXp, accountId);

  // خبرة الأبطال
  const heroXpGain = win ? CONFIG.economy.heroes.xpPerBattle : Math.round(CONFIG.economy.heroes.xpPerBattle / 2);
  for (const row of heroRows) {
    let level = row.level || 1;
    let xp = (row.xp || 0) + heroXpGain;
    while (level < CONFIG.economy.heroes.maxLevel && xp >= 100 * level) {
      xp -= 100 * level;
      level++;
    }
    db.prepare('UPDATE heroes SET level = ?, xp = ? WHERE account_id = ? AND key = ?').run(level, xp, accountId, row.key);
  }

  if (win) questProgress(db, accountId, 'battle', 1);
  const eventReward = win ? grantEventReward(db, accountId, 'battle', now) : 0;

  const survivors = {};
  for (const key of Object.keys(TROOPS)) survivors[key] = Math.max(0, (army[key] || 0) - losses[key]);

  const lines = [
    `قوة هجومك: ${attackPower} مقابل دفاع الهدف: ${defensePower}`,
    win ? 'الجيش اخترق الدفاعات وانتصر.' : 'الدفاعات صمدت والجيش انسحب.',
    lostTotal > 0 ? `خسرت ${lostTotal} جندي.` : 'مخسرتش ولا جندي.',
    `القائد خد ${xpGain} خبرة.` + (leveled ? ` وطلع مستوى ${newLevel}!` : ''),
  ];

  const payload = {
    targetId: target.id,
    targetName: target.name,
    win,
    attackPower,
    defensePower,
    sent: army,
    losses,
    lostTotal,
    survivors,
    loot,
    xpGain,
    heroLevel: newLevel,
    eventReward,
    lines,
  };

  db.prepare('INSERT INTO reports (account_id, ts, payload) VALUES (?, ?, ?)')
    .run(accountId, now, JSON.stringify(payload));

  return { ok: true, report: { id: now, ts: now, ...payload } };
}

function upgradeHero(db, accountId, key) {
  settle(db, accountId);
  const hero = db.prepare('SELECT * FROM heroes WHERE account_id = ? AND key = ?').get(accountId, key);
  if (!hero) throw new GameError('مش عندك البطل ده.');
  const level = hero.level || 1;
  if (level >= CONFIG.economy.heroes.maxLevel) throw new GameError('البطل وصل أقصى مستوى.');
  const cost = Math.round(
    CONFIG.economy.heroes.upgradeSilverBase * Math.pow(CONFIG.economy.heroes.upgradeSilverFactor, level - 1)
  );
  const city = getCity(db, accountId);
  if ((city.silver || 0) < cost) throw new GameError(`محتاج ${cost} فضة وعندك ${Math.floor(city.silver || 0)}.`);
  db.prepare('UPDATE cities SET silver = silver - ? WHERE account_id = ?').run(cost, accountId);
  db.prepare('UPDATE heroes SET level = level + 1 WHERE account_id = ? AND key = ?').run(accountId, key);
  return { ok: true, message: `${HERO_DEFS[key].name} بقى مستوى ${level + 1}.` };
}

function grantCurrency(db, accountId, dollars, resources, note) {
  const account = getAccount(db, accountId);
  if (!account) throw new GameError('الحساب مش موجود: ' + accountId);
  const amount = Math.max(0, Math.floor(Number(dollars) || 0));
  const now = Date.now();
  db.prepare('UPDATE accounts SET dollars = dollars + ? WHERE id = ?').run(amount, accountId);
  walletLog(db, accountId, amount, 'admin', note || 'شحن من الإدارة', now);
  if (amount > 0) {
    db.prepare("UPDATE topup_requests SET status = 'done', handled_at = ? WHERE account_id = ? AND status = 'pending'")
      .run(now, accountId);
  }
  if (resources) {
    const gold = Math.max(0, Math.floor(Number(resources.gold) || 0));
    const food = Math.max(0, Math.floor(Number(resources.food) || 0));
    const wood = Math.max(0, Math.floor(Number(resources.wood) || 0));
    db.prepare('UPDATE cities SET gold = gold + ?, food = food + ?, wood = wood + ? WHERE account_id = ?')
      .run(gold, food, wood, accountId);
  }
  return { ok: true, accountId, dollars: account.dollars + amount, note: note || null };
}

function listTopupRequests(db, status = 'pending') {
  return db
    .prepare(
      `SELECT r.id, r.account_id, a.name AS account_name, r.ts, r.amount_hint, r.note, r.status
       FROM topup_requests r LEFT JOIN accounts a ON a.id = r.account_id
       WHERE (? = 'all' OR r.status = ?) ORDER BY r.ts DESC LIMIT 100`
    )
    .all(status, status);
}

module.exports = {
  BUILDINGS,
  TROOPS,
  TARGETS,
  COUNTERS,
  QUEST_DEFS,
  RESOURCES,
  RESOURCE_LABELS,
  MAX_LEVEL,
  SETTINGS_DEFAULTS,
  GameError,
  createAccount,
  accountByToken,
  settle,
  getState,
  upgradeBuilding,
  trainTroops,
  speedUp,
  attack,
  claimQuest,
  claimStarterGift,
  upgradeHero,
  heroRowsFor,
  heroBonusAtLevel,
  setFieldRateProvider,
  eventProductionMultipliers,
  HERO_DEFS,
  grantCurrency,
  requestTopup,
  listTopupRequests,
  eventForDay,
  eventState,
  grantEventReward,
  getSetting,
  getNumberSetting,
  setSetting,
  getConfig,
  applyDailyCredit,
  upgradeCost,
  upgradeSeconds,
  productionRates,
  capacityFor,
  effectivePower,
  buildingLevels,
  troopCounts,
  getCity,
  getAccount,
  todayKey,
};
