'use strict';

// ===== سيوف السلاطين — منطق اللعبة =====
// كل الأسماء والأرقام والتصميم من عندنا. مفيش أي أصول أو كود من أي لعبة تانية.

const CONFIG = require('./config');

const RESOURCES = ['gold', 'food', 'wood', 'iron', 'silver'];
const RESOURCE_LABELS = { gold: 'ذهب', food: 'طعام', wood: 'خشب', iron: 'حديد', silver: 'فضة' };

const BUILDINGS = {
  castle: {
    name: 'القلعة',
    desc: 'قلب المدينة. كل مستوى يرفع إنتاج كل المباني 6%، ومستوى القلعة هو سقف باقي المباني.',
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
    produces: { food: 600 },
  },
  mine: {
    name: 'المنجم',
    desc: 'ينتج الذهب على مدار الوقت.',
    maxLevel: 12,
    baseCost: { food: 220, wood: 160 },
    baseTime: 25,
    produces: { gold: 420 },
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
    produces: { iron: 260 },
  },
  mint: {
    name: 'دار السكة',
    desc: 'تنتج الفضة اللي بيحتاجها الرماة.',
    maxLevel: 12,
    baseCost: { gold: 240, wood: 200 },
    baseTime: 30,
    produces: { silver: 200 },
  },
  barracks: {
    name: 'الثكنة',
    desc: 'كل مستوى يسرّع تدريب الجنود 8%.',
    maxLevel: 12,
    baseCost: { gold: 350, food: 250, wood: 200 },
    baseTime: 35,
    produces: null,
  },
  wall: {
    name: 'السور',
    desc: 'دفاع مدينتك ضد الغارات +6% لكل مستوى.',
    maxLevel: 12,
    baseCost: { gold: 400, wood: 300 },
    baseTime: 40,
    produces: null,
  },
  tower: {
    name: 'الأبراج',
    desc: 'أبراج مراقبة بتضرب المهاجمين: +4% قوة دفاع لكل مستوى.',
    maxLevel: 12,
    baseCost: { gold: 450, wood: 350 },
    baseTime: 45,
    produces: null,
  },
  hospital: {
    name: 'المستشفى',
    desc: 'بيعالج نسبة من خسائرك بعد كل معركة (6% لكل مستوى).',
    maxLevel: 12,
    baseCost: { gold: 350, food: 300 },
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
  hero_cavalry_sss: {
    name: 'خيّال العاصفة',
    rarity: 'SSS',
    unit: 'cavalry',
    bonus: 0.25,
    desc: 'بطل فرسان أسطوري: +25% هجوم للفرسان.',
    story: 'ابن قبيلة من البادية، ربط خيله الأول وهو عنده سبع سنين. بيقولوا إنه بيسبق الريح في الوادي.',
    skills: [
      { level: 3, name: 'اندفاع', desc: '+2% هجوم للفرسان لكل مستوى', effect: 'attack', perLevel: 0.02 },
      { level: 6, name: 'حصان طليق', desc: '-3% خسائر لكل مستوى', effect: 'loss', perLevel: 0.03 },
    ],
  },
  hero_scout_a: {
    name: 'عين الصحراء',
    rarity: 'A',
    unit: 'archer',
    bonus: 0.1,
    desc: 'كشّاف سريع: +10% هجوم للرماة.',
    story: 'دليل قوافل عرف دروب الرمل واحد واحد، ومحدش شاف وشه مرتين.',
    skills: [{ level: 4, name: 'رصد', desc: '+1% هجوم لكل مستوى (عين على الهدف)', effect: 'attack', perLevel: 0.01 }],
  },
  hero_spear_s: {
    name: 'رمح الواحة',
    rarity: 'S',
    unit: 'infantry',
    bonus: 0.15,
    desc: 'حارس واحة: +15% هجوم للمشاة.',
    story: 'شبّ في واحة صغيرة واتعلّم يحمي البئر قبل ما يتعلّم يكتب. رمحه أطول من أي حد في القافلة.',
    skills: [
      { level: 3, name: 'سور الرماح', desc: '+2% دفاع المدينة لكل مستوى', effect: 'defense', perLevel: 0.02 },
      { level: 6, name: 'طعنة للأمام', desc: '+2% هجوم لكل مستوى', effect: 'attack', perLevel: 0.02 },
    ],
  },
  hero_rider_ss: {
    name: 'فارس السهل',
    rarity: 'SS',
    unit: 'cavalry',
    bonus: 0.2,
    desc: 'فارس سهول: +20% هجوم للفرسان.',
    story: 'بيربي خيول الحرب من وهو صغير، وبيقولوا إنه بينام واقف زي حصانه.',
    skills: [
      { level: 3, name: 'هجوم خاطف', desc: '+3% هجوم لكل مستوى', effect: 'attack', perLevel: 0.03 },
      { level: 6, name: 'خفة', desc: '-2% خسائر لكل مستوى', effect: 'loss', perLevel: 0.02 },
    ],
  },
  hero_watcher_ss: {
    name: 'ساهر الأسوار',
    rarity: 'SS',
    unit: 'archer',
    bonus: 0.2,
    desc: 'رامي الأسوار: +20% هجوم للرماة.',
    story: 'قعد على سور المدينة سبع سنين، عينه ما نامتش ليلة واحدة.',
    skills: [
      { level: 3, name: 'عين السور', desc: '+2% هجوم للرماة لكل مستوى', effect: 'attack', perLevel: 0.02 },
      { level: 6, name: 'حصن حجري', desc: '+2% دفاع المدينة لكل مستوى', effect: 'defense', perLevel: 0.02 },
    ],
  },
  hero_guard_a: {
    name: 'حارس البوابة',
    rarity: 'A',
    unit: 'infantry',
    bonus: 0.1,
    desc: 'حامي المدينة: +10% هجوم للمشاة.',
    story: 'وقف على بوابة المدينة عشرين سنة، ومحدش عدّاها وهو صاحي.',
    skills: [{ level: 4, name: 'صمود', desc: '+2% دفاع المدينة لكل مستوى', effect: 'defense', perLevel: 0.02 }],
  },
  hero_archer_sss: {
    name: 'قوس الفجر',
    rarity: 'SSS',
    unit: 'archer',
    bonus: 0.25,
    desc: 'بطل رماية أسطوري: +25% هجوم للرماة.',
    story: 'رامي من واحة صغيرة، أول سهم ليه طاح في عين نسر وهو عنده عشر سنين. بيرمي قبل ما الشمس تطلع عشان عينه تفضل صاحية.',
    skills: [
      { level: 3, name: 'عين الصقر', desc: '+2% هجوم للرماة لكل مستوى', effect: 'attack', perLevel: 0.02 },
      { level: 6, name: 'وابل السهام', desc: '+3% هجوم لكل مستوى', effect: 'attack', perLevel: 0.03 },
      { level: 9, name: 'قوس الفجر', desc: '+3% هجوم إضافي لكل مستوى', effect: 'attack', perLevel: 0.03 },
    ],
  },
  hero_infantry_sss: {
    name: 'درع الصحراء',
    rarity: 'SSS',
    unit: 'infantry',
    bonus: 0.25,
    desc: 'بطل مشاة أسطوري: +25% هجوم للمشاة.',
    story: 'حدّاد من حي الحصون، لبس أول درع عمله بنفسه وقاد السور في حصار دام سبع ليالي.',
    skills: [
      { level: 3, name: 'سند', desc: '+2% دفاع المدينة لكل مستوى', effect: 'defense', perLevel: 0.02 },
      { level: 6, name: 'صف نحاس', desc: '-3% خسائر لكل مستوى', effect: 'loss', perLevel: 0.03 },
      { level: 9, name: 'درع الصحراء', desc: '+3% دفاع إضافي لكل مستوى', effect: 'defense', perLevel: 0.03 },
    ],
  },
};

// حجر ورقة مقص: كل نوع بيقوّي على نوع وبينضرب من نوع
const COUNTERS = { archer: 'infantry', infantry: 'cavalry', cavalry: 'archer' };
const COUNTER_BONUS = 1.35;
const COUNTER_PENALTY = 0.85;

const TARGETS = [
  { id: 'camp-1', name: 'معسكر قطّاع الطرق 1', power: 120, profile: 'infantry', loot: { gold: 400, food: 300, wood: 250 }, note: 'دورية صغيرة بتقطع طريق القوافل.' },
  { id: 'camp-2', name: 'معسكر قطّاع الطرق 2', power: 340, profile: 'archer', loot: { gold: 950, food: 700, wood: 520 }, note: 'رماة على التلال. المدرّع بيتعب معاهم.' },
  { id: 'convoy', name: 'قافلة تجارية محصّنة', power: 620, profile: 'cavalry', loot: { gold: 1600, food: 200, wood: 900 }, note: 'حرّاس على خيول. الذهب كتير والطعام قليل.' },
  { id: 'camp-3', name: 'حصن اللصوص', power: 1100, profile: 'infantry', loot: { gold: 2400, food: 1800, wood: 1500 }, note: 'حصن حجري وحرس على الأسوار.' },
  { id: 'camp-4', name: 'قلعة المرتزقة', power: 2400, profile: 'archer', loot: { gold: 5000, food: 3600, wood: 3000 }, note: 'مرتزقة مدفوع لهم. رماة على الأبراج.' },
  { id: 'camp-5', name: 'جيش الغزاة', power: 5200, profile: 'cavalry', loot: { gold: 11000, food: 8000, wood: 6500 }, note: 'جيش كامل على الحدود، معظمه فرسان.' },
  // زعيم الفصل: هدف واحد كبير في آخر القايمة، بيقفل الفصل لما يتقتل
  { id: 'boss-desert', name: 'زعيم الصحراء', power: 9000, profile: 'cavalry', loot: { gold: 22000, food: 15000, wood: 12000 }, note: 'قايد الغزاة نفسه. جيشه مدرّب، ومفيش حد كسره قبل كده.', boss: true },
];

const QUEST_DEFS = {
  build: { title: 'رقّي أي مبنى مرة واحدة', target: 1 },
  train: { title: 'درّب 20 جندي', target: 20 },
  battle: { title: 'اكسب معركة واحدة', target: 1 },
};

const SPIN_PRIZES = CONFIG.spinPrizes || [];

const ACHIEVEMENTS = Object.fromEntries((CONFIG.achievements || []).map((a) => [a.key, a]));

const STARTER_QUESTS = Object.fromEntries((CONFIG.starterQuests || []).map((q) => [q.key, q]));
const STARTER_FINISH = CONFIG.starterFinish || { dollars: 0 };
const CHAPTER_TWO = CONFIG.chapterTwo || [];
const CHAPTER_TWO_FINISH = CONFIG.chapterTwoFinish || {};
const CHAPTER_DAY = 'chapter';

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

function productionRates(levels, multipliers = {}, extraBonus = 0) {
  const castle = levels.castle || 1;
  const bonus = (1 + 0.06 * (castle - 1)) * (1 + extraBonus);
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

function capacityFor(levels, capacityBonus = 0) {
  return Math.round((25000 + 30000 * (levels.warehouse || 1)) * (1 + capacityBonus));
}

function barracksSpeed(levels, trainBonus = 0) {
  return (1 + 0.08 * ((levels.barracks || 1) - 1)) * (1 + trainBonus);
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

function heroSkillRows(db, accountId) {
  const rows = db.prepare('SELECT hero_key, idx, level FROM hero_skills WHERE account_id = ?').all(accountId);
  const map = {};
  for (const row of rows) {
    map[row.hero_key] = map[row.hero_key] || {};
    map[row.hero_key][row.idx] = row.level;
  }
  return map;
}

// مجموع تأثيرات مهارات الأبطال المفتوحة: هجوم/دفاع/تقليل خسائر
function heroSkillBonuses(db, accountId) {
  const levels = heroSkillRows(db, accountId);
  const out = { attack: 0, defense: 0, loss: 0 };
  for (const [heroKey, byIdx] of Object.entries(levels)) {
    const def = HERO_DEFS[heroKey];
    if (!def) continue;
    for (const [idxText, level] of Object.entries(byIdx)) {
      const skill = (def.skills || [])[Number(idxText)];
      if (!skill || !level) continue;
      const effect = skill.effect || 'attack';
      const amount = (skill.perLevel || 0) * level;
      if (out[effect] !== undefined) out[effect] += amount;
    }
  }
  out.attack = Math.min(0.6, out.attack);
  out.defense = Math.min(0.6, out.defense);
  out.loss = Math.min(0.45, out.loss);
  return out;
}

function heroSkillCost(level) {
  return Math.round(CONFIG.economy.heroes.skillSilverBase * Math.pow(CONFIG.economy.heroes.skillSilverFactor, level));
}

function upgradeHeroSkill(db, accountId, heroKey, idx) {
  settle(db, accountId);
  const def = HERO_DEFS[heroKey];
  if (!def) throw new GameError('بطل غير معروف.');
  const skill = (def.skills || [])[Number(idx)];
  if (!skill) throw new GameError('مهارة غير معروفة.');
  const hero = db.prepare('SELECT level FROM heroes WHERE account_id = ? AND key = ?').get(accountId, heroKey);
  if (!hero) throw new GameError('مش عندك البطل ده.');
  if ((hero.level || 1) < skill.level) throw new GameError(`المهارة بتفتح عند مستوى ${skill.level} للبطل.`);
  const row = db.prepare('SELECT level FROM hero_skills WHERE account_id = ? AND hero_key = ? AND idx = ?')
    .get(accountId, heroKey, Number(idx));
  const level = row ? row.level : 0;
  const max = CONFIG.economy.heroes.skillMaxLevel || 5;
  if (level >= max) throw new GameError('المهارة وصلت أقصى مستوى.');
  const cost = heroSkillCost(level);
  const city = getCity(db, accountId);
  if ((city.silver || 0) < cost) throw new GameError(`محتاج ${cost} فضة وعندك ${Math.floor(city.silver || 0)}.`);
  db.prepare('UPDATE cities SET silver = silver - ? WHERE account_id = ?').run(cost, accountId);
  db.prepare('INSERT INTO hero_skills (account_id, hero_key, idx, level) VALUES (?, ?, ?, ?) ON CONFLICT(account_id, hero_key, idx) DO UPDATE SET level = excluded.level')
    .run(accountId, heroKey, Number(idx), level + 1);
  return { ok: true, message: `مهارة «${skill.name}» بقت مستوى ${level + 1}.` };
}

function effectivePower(army, levels, heroLevel, targetProfile, heroKeys = [], attackBonus = 0) {
  const unitBonus = heroUnitBonus(heroKeys);
  let atk = 0;
  for (const [key, t] of Object.entries(TROOPS)) {
    const bonus = 1 + (unitBonus[key] || 0);
    atk += (army[key] || 0) * t.atk * bonus * counterMultiplier(key, targetProfile);
  }
  const castleBonus = 1 + 0.05 * ((levels.castle || 1) - 1);
  return Math.round(atk * castleBonus * heroMultiplier(heroLevel || 1) * (1 + attackBonus));
}

function trainSeconds(key, count, levels) {
  return Math.max(1, Math.round((TROOPS[key].seconds * count) / barracksSpeed(levels)));
}

// نهاية يوم الرياض (مش توقيت السيرفر) — الحدث اليومي بيقفل مع منتصف ليل الرياض
function riyadhDayEnd(now = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).formatToParts(new Date(now));
  const get = (type) => Number((parts.find((p) => p.type === type) || {}).value || 0);
  const elapsed = ((get('hour') % 24) * 3600 + get('minute') * 60 + get('second')) * 1000;
  return now + (86400000 - elapsed);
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

// ---------- البحث العلمي ----------

const RESEARCH_TREES = CONFIG.economy.research.trees;

function researchRows(db, accountId) {
  const rows = db.prepare('SELECT key, level FROM research WHERE account_id = ?').all(accountId);
  const map = {};
  for (const key of Object.keys(RESEARCH_TREES)) map[key] = 0;
  for (const row of rows) map[row.key] = row.level;
  return map;
}

function researchCost(key, level) {
  const base = { gold: 600, food: 400, wood: 400 };
  const factor = Math.pow(CONFIG.economy.research.costFactor, level);
  const out = {};
  for (const [res, amount] of Object.entries(base)) out[res] = Math.round(amount * factor);
  return out;
}

function researchSeconds(key, level) {
  return Math.round(CONFIG.economy.research.secondsBase * Math.pow(CONFIG.economy.research.secondsFactor, level));
}

function researchBonuses(db, accountId) {
  const levels = researchRows(db, accountId);
  const bonus = { production: 0, attack: 0, defense: 0, trainSpeed: 0, capacity: 0, build: 0, loot: 0 };
  for (const [key, level] of Object.entries(levels)) {
    const tree = RESEARCH_TREES[key];
    if (!tree || !level) continue;
    if (tree.effect === 'production') bonus.production += tree.perLevel * level;
    if (tree.effect === 'attack') bonus.attack += tree.perLevel * level;
    if (tree.effect === 'defense') bonus.defense += tree.perLevel * level;
    if (tree.effect === 'logistics') {
      bonus.trainSpeed += tree.perLevel * level;
      bonus.capacity += 0.08 * level;
    }
    if (tree.effect === 'drill') bonus.trainSpeed += tree.perLevel * level;
    if (tree.effect === 'storage') bonus.capacity += tree.perLevel * level;
    if (tree.effect === 'build') bonus.build += tree.perLevel * level;
    if (tree.effect === 'loot') bonus.loot += tree.perLevel * level;
  }
  // مفيش بناء أسرع من النص، ومفيش غنيمة أكتر من الضعف من البحث
  bonus.build = Math.min(0.5, bonus.build);
  bonus.loot = Math.min(1, bonus.loot);
  return bonus;
}

// ---------- VIP ----------

function vipLevelFor(points) {
  const levels = CONFIG.economy.vip.levels;
  let level = 0;
  for (let i = 0; i < levels.length; i++) if (points >= levels[i]) level = i;
  return level;
}

function addVipPoints(db, accountId, amount) {
  if (!amount) return;
  db.prepare('UPDATE accounts SET vip_points = vip_points + ? WHERE id = ?').run(amount, accountId);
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

// هدف شخصي لكل حدث يومي: بيتراكم مع كل فعل من نوع الحدث، ولما يكمل بتاخد مكافأة زيادة
function eventProgress(db, accountId, action, now = Date.now()) {
  const event = eventForDay(now);
  if (!event || event.action !== action) return;
  const target = Math.max(1, Number(event.goalTarget) || 3);
  const day = todayKey();
  const row = db.prepare("SELECT progress FROM quests WHERE account_id = ? AND day = ? AND key = 'event-goal'")
    .get(accountId, day);
  if (!row) {
    db.prepare("INSERT INTO quests (account_id, day, key, progress, claimed) VALUES (?, ?, 'event-goal', ?, 0)")
      .run(accountId, day, Math.min(target, 1));
  } else {
    db.prepare("UPDATE quests SET progress = MIN(?, progress + 1) WHERE account_id = ? AND day = ? AND key = 'event-goal'")
      .run(target, accountId, day);
  }
}

function eventGoalState(db, accountId, now = Date.now()) {
  const event = eventForDay(now);
  if (!event) return null;
  const target = Math.max(1, Number(event.goalTarget) || 3);
  const day = todayKey();
  const row = db.prepare("SELECT progress, claimed FROM quests WHERE account_id = ? AND day = ? AND key = 'event-goal'")
    .get(accountId, day);
  const progress = Math.min(target, row ? row.progress : 0);
  return {
    target,
    progress,
    done: progress >= target,
    claimed: !!(row && row.claimed),
    reward: Math.max(0, Number(event.goalReward) || 20),
  };
}

// ---------- حدث الحملة: 3 أيام، هدف يومي ومكافأة ختامية ----------
const CAMPAIGN = CONFIG.campaignEvent || null;
const CAMPAIGN_DAY_NAMES = ['اليوم الأول', 'اليوم التاني', 'اليوم التالت', 'اليوم الرابع'];

function campaignDayKey(ts) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ts));
}

// نافذة الحملة: بتتكرر كل 3 أيام، وبتتقفل وتفتح على نص الليل بتوقيت الرياض
// كل لاعب بيبدأ حملته من أول يوم بيفتح فيه اللعبة — مش من تقويم عام
function campaignStartFor(db, accountId, now = Date.now()) {
  const row = db
    .prepare("SELECT progress FROM quests WHERE account_id = ? AND day = 'campaign' AND key = '__start__'")
    .get(accountId);
  if (row && Number(row.progress) > 0) return Number(row.progress);
  const start = riyadhDayEnd(now) - 86400000;
  db.prepare("INSERT INTO quests (account_id, day, key, progress, claimed) VALUES (?, 'campaign', '__start__', ?, 0)")
    .run(accountId, start);
  return start;
}

function campaignWindow(db, accountId, now = Date.now()) {
  if (!CAMPAIGN) return null;
  const span = Math.max(1, Number(CAMPAIGN.days) || 3) * 86400000;
  const start = campaignStartFor(db, accountId, now);
  const index = Math.max(0, Math.floor((now - start) / span));
  const startsAt = start + index * span;
  return { key: start + ':' + index, startsAt, endsAt: startsAt + span };
}

function campaignReward(db, accountId, reward, reason, now) {
  const dollars = Math.floor(Number(reward && reward.dollars) || 0);
  const gold = Math.floor(Number(reward && reward.gold) || 0);
  const food = Math.floor(Number(reward && reward.food) || 0);
  const wood = Math.floor(Number(reward && reward.wood) || 0);
  if (gold || food || wood) {
    db.prepare('UPDATE cities SET gold = gold + ?, food = food + ?, wood = wood + ? WHERE account_id = ?')
      .run(gold, food, wood, accountId);
  }
  if (dollars > 0) {
    db.prepare('UPDATE accounts SET dollars = dollars + ? WHERE id = ?').run(dollars, accountId);
    walletLog(db, accountId, dollars, 'campaign', reason, now);
  }
}

function campaignProgress(db, accountId, action, now = Date.now()) {
  if (!CAMPAIGN || action !== (CAMPAIGN.action || 'battle')) return;
  const target = Math.max(1, Number(CAMPAIGN.dailyTarget) || 3);
  const day = todayKey();
  const row = db
    .prepare("SELECT progress FROM quests WHERE account_id = ? AND day = ? AND key = 'campaign-day'")
    .get(accountId, day);
  if (!row) {
    db.prepare("INSERT INTO quests (account_id, day, key, progress, claimed) VALUES (?, ?, 'campaign-day', 1, 0)")
      .run(accountId, day);
  } else {
    db.prepare("UPDATE quests SET progress = MIN(?, progress + 1) WHERE account_id = ? AND day = ? AND key = 'campaign-day'")
      .run(target, accountId, day);
  }
}

function campaignState(db, accountId, now = Date.now()) {
  if (!CAMPAIGN) return null;
  const win = campaignWindow(db, accountId, now);
  const target = Math.max(1, Number(CAMPAIGN.dailyTarget) || 3);
  const finishTarget = Math.max(1, Number(CAMPAIGN.finishDays) || 2);
  const total = Math.max(1, Number(CAMPAIGN.days) || 3);
  const today = todayKey();
  const days = [];
  for (let i = 0; i < total; i += 1) {
    const key = campaignDayKey(win.startsAt + i * 86400000);
    const row = db
      .prepare("SELECT progress, claimed FROM quests WHERE account_id = ? AND day = ? AND key = 'campaign-day'")
      .get(accountId, key);
    const progress = Math.min(target, row ? row.progress : 0);
    days.push({
      index: i,
      label: CAMPAIGN_DAY_NAMES[i] || `اليوم ${i + 1}`,
      progress,
      target,
      done: progress >= target,
      claimed: !!(row && row.claimed),
      today: key === today,
      started: key <= today,
    });
  }
  const doneDays = days.filter((d) => d.claimed).length;
  // لو دخل الحملة في آخر يوم، مكافأة الختام بتطلب الأيام اللي فاضلة بس (يوم واحد مثلاً)
  const todayIndex = Math.max(0, days.findIndex((d) => d.today));
  const remainingDays = Math.max(1, days.filter((d) => d.index >= todayIndex).length);
  const effectiveFinish = Math.min(finishTarget, remainingDays);
  const finishRow = db
    .prepare("SELECT claimed FROM quests WHERE account_id = ? AND day = ? AND key = 'campaign-finish'")
    .get(accountId, 'camp-' + win.key);
  const todayRow = days.find((d) => d.today) || null;
  return {
    key: CAMPAIGN.key,
    title: CAMPAIGN.title,
    desc: CAMPAIGN.desc,
    actionLabel: CAMPAIGN.actionLabel,
    endsAt: win.endsAt,
    days,
    doneDays,
    finishTarget: effectiveFinish,
    daysLeft: remainingDays,
    dailyReward: CAMPAIGN.dailyReward || {},
    finish: CAMPAIGN.finishReward || {},
    canClaimToday: !!(todayRow && todayRow.done && !todayRow.claimed),
    finishReady: doneDays >= effectiveFinish && !(finishRow && finishRow.claimed),
    finishClaimed: !!(finishRow && finishRow.claimed),
  };
}

function claimCampaignDay(db, accountId, now = Date.now()) {
  settle(db, accountId, now);
  if (!CAMPAIGN) throw new GameError('مفيش حملة شغالة دلوقتي.');
  const state = campaignState(db, accountId, now);
  const today = state.days.find((d) => d.today);
  if (!today) throw new GameError('مفيش يوم مفتوح في الحملة.');
  if (!today.done) throw new GameError('لسه ما خلصتش هدف النهارده.');
  if (today.claimed) throw new GameError('استلمت مكافأة النهارده خلاص.');
  db.prepare("UPDATE quests SET claimed = 1 WHERE account_id = ? AND day = ? AND key = 'campaign-day'")
    .run(accountId, todayKey());
  campaignReward(db, accountId, CAMPAIGN.dailyReward || {}, 'يوم في ' + CAMPAIGN.title, now);
  return { ok: true, message: 'استلمت مكافأة اليوم من ' + CAMPAIGN.title + '.' };
}

function claimCampaignFinish(db, accountId, now = Date.now()) {
  settle(db, accountId, now);
  if (!CAMPAIGN) throw new GameError('مفيش حملة شغالة دلوقتي.');
  const win = campaignWindow(db, accountId, now);
  const state = campaignState(db, accountId, now);
  if (state.finishClaimed) throw new GameError('خدت مكافأة الحملة قبل كده.');
  if (state.doneDays < state.finishTarget) {
    throw new GameError('محتاج تشارك ' + state.finishTarget + ' أيام على الأقل.');
  }
  db.prepare("INSERT INTO quests (account_id, day, key, progress, claimed) VALUES (?, ?, 'campaign-finish', 1, 1)")
    .run(accountId, 'camp-' + win.key);
  campaignReward(db, accountId, CAMPAIGN.finishReward || {}, 'مكافأة ' + CAMPAIGN.title, now);
  return { ok: true, message: 'خلصت ' + CAMPAIGN.title + '. خدت مكافأة الحملة كاملة.' };
}

function claimEventGoal(db, accountId, now = Date.now()) {
  settle(db, accountId, now);
  const event = eventForDay(now);
  if (!event) throw new GameError('مفيش حدث النهارده.');
  const goal = eventGoalState(db, accountId, now);
  if (!goal.done) throw new GameError('هدف الحدث لسه ما خلصش.');
  if (goal.claimed) throw new GameError('استلمت مكافأة هدف النهارده.');
  db.prepare("UPDATE quests SET claimed = 1 WHERE account_id = ? AND day = ? AND key = 'event-goal'")
    .run(accountId, todayKey());
  if (goal.reward > 0) {
    db.prepare('UPDATE accounts SET dollars = dollars + ? WHERE id = ?').run(goal.reward, accountId);
    walletLog(db, accountId, goal.reward, 'event', 'هدف ' + event.title, now);
  }
  return { ok: true, message: `خلصت هدف ${event.title}. خدت ${goal.reward} دولار زيادة.` };
}

function eventState(db, accountId, now = Date.now()) {
  const event = eventForDay(now);
  if (!event) return null;
  const day = todayKey();
  const claimed = !!db
    .prepare('SELECT 1 FROM event_claims WHERE account_id = ? AND day = ? AND event_key = ?')
    .get(accountId, day, event.key);
  const upcoming = [];
  const list = CONFIG.events;
  if (list.length) {
    const todayIdx = Math.floor(now / 86400000) % list.length;
    const names = ['النهارده', 'بكرة', 'بعد بكرة', 'بعد 3 أيام'];
    for (let i = 1; i <= 3; i++) {
      const e = list[(todayIdx + i) % list.length];
      upcoming.push({ label: names[i] || `بعد ${i} أيام`, title: e.title, key: e.key });
    }
  }
  return {
    key: event.key,
    title: event.title,
    desc: event.desc,
    actionLabel: event.actionLabel,
    reward: getNumberSetting(db, 'event_reward_dollars'),
    claimed,
    goal: eventGoalState(db, accountId, now),
    endsAt: riyadhDayEnd(now),
    upcoming,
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
  return { ok: true, message: 'اتفضل هديتك يا سلطان: أبطال SSS في الثكنة، والموارد في المخزن.' };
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
  return { ok: true, message: 'وصل طلب الشحن. صاحب اللعبة هيشوفه وهيكمّل الرصيد.' };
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

function starterProgress(db, accountId, key, amount = 1) {
  const def = STARTER_QUESTS[key];
  if (!def) return;
  const day = 'starter';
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

function starterRows(db, accountId) {
  const rows = db.prepare('SELECT key, progress, claimed FROM quests WHERE account_id = ? AND day = ?')
    .all(accountId, 'starter');
  return Object.fromEntries(rows.map((r) => [r.key, r]));
}

function starterState(db, accountId) {
  const rows = starterRows(db, accountId);
  const steps = Object.entries(STARTER_QUESTS).map(([key, q]) => {
    const row = rows[key];
    const progress = Math.min(q.target, row ? row.progress : 0);
    return {
      key,
      title: q.title,
      hint: q.hint,
      target: q.target,
      progress,
      done: progress >= q.target,
      claimed: !!(row && row.claimed),
      reward: q.reward || {},
    };
  });
  const doneCount = steps.filter((s) => s.claimed).length;
  const allClaimed = steps.every((s) => s.claimed);
  const finishRow = rows.__finish__;
  return {
    steps,
    doneCount,
    total: steps.length,
    next: steps.find((s) => !s.claimed) || null,
    finish: STARTER_FINISH,
    finishReady: allClaimed && !(finishRow && finishRow.claimed),
    finishClaimed: !!(finishRow && finishRow.claimed),
  };
}

function claimStarter(db, accountId, key) {
  settle(db, accountId);
  const def = STARTER_QUESTS[key];
  if (!def) throw new GameError('مهمة بداية غير معروفة.');
  const row = db.prepare('SELECT * FROM quests WHERE account_id = ? AND day = ? AND key = ?')
    .get(accountId, 'starter', key);
  if (!row || row.progress < def.target) throw new GameError('المهمة لسه ما خلصتش.');
  if (row.claimed) throw new GameError('استلمت مكافأتها قبل كده.');
  db.prepare('UPDATE quests SET claimed = 1 WHERE account_id = ? AND day = ? AND key = ?')
    .run(accountId, 'starter', key);
  const reward = def.reward || {};
  db.prepare('UPDATE cities SET gold = gold + ?, food = food + ?, wood = wood + ? WHERE account_id = ?')
    .run(Math.floor(reward.gold || 0), Math.floor(reward.food || 0), Math.floor(reward.wood || 0), accountId);
  return { ok: true, message: `استلمت مكافأة «${def.title}».` };
}

function claimStarterFinish(db, accountId) {
  settle(db, accountId);
  const rows = starterRows(db, accountId);
  const allClaimed = Object.values(STARTER_QUESTS).every((q) => {
    const row = rows[q.key];
    return row && row.claimed;
  });
  if (!allClaimed) throw new GameError('لسه فيه مهام في السلسلة ما استلمتش.');
  const finishRow = rows.__finish__;
  if (finishRow && finishRow.claimed) throw new GameError('خدت مكافأة السلسلة قبل كده.');
  db.prepare('INSERT INTO quests (account_id, day, key, progress, claimed) VALUES (?, ?, ?, 1, 1)')
    .run(accountId, 'starter', '__finish__');
  db.prepare('UPDATE cities SET gold = gold + ?, food = food + ?, wood = wood + ? WHERE account_id = ?')
    .run(Math.floor(STARTER_FINISH.gold || 0), Math.floor(STARTER_FINISH.food || 0), Math.floor(STARTER_FINISH.wood || 0), accountId);
  if (STARTER_FINISH.dollars) {
    db.prepare('UPDATE accounts SET dollars = dollars + ? WHERE id = ?').run(STARTER_FINISH.dollars, accountId);
    walletLog(db, accountId, STARTER_FINISH.dollars, 'starter', 'مكافأة إتمام سلسلة البداية');
  }
  return { ok: true, message: `خلصت سلسلة البداية. خدت ${STARTER_FINISH.dollars || 0} دولار وموارد كبيرة.` };
}

// ---------- الفصل الجاي: أهداف بعد خط البداية ----------

function chapterMetrics(db, accountId, levels, army) {
  const winsRow = db.prepare("SELECT COUNT(*) AS n FROM reports WHERE account_id = ? AND payload LIKE '%\"win\":true%'")
    .get(accountId);
  const allianceRow = db.prepare('SELECT 1 AS ok FROM alliance_members WHERE account_id = ?').get(accountId);
  const bossRow = db
    .prepare("SELECT COUNT(*) AS n FROM reports WHERE account_id = ? AND payload LIKE '%\"targetId\":\"boss-desert\"%' AND payload LIKE '%\"win\":true%'")
    .get(accountId);
  return {
    castle: levels.castle || 1,
    army: Object.values(army || {}).reduce((sum, n) => sum + n, 0),
    wins: winsRow ? winsRow.n : 0,
    boss: bossRow ? bossRow.n : 0,
    alliance: allianceRow ? 1 : 0,
  };
}

function chapterRows(db, accountId) {
  const rows = db.prepare('SELECT key, progress, claimed FROM quests WHERE account_id = ? AND day = ?')
    .all(accountId, CHAPTER_DAY);
  return Object.fromEntries(rows.map((r) => [r.key, r]));
}

function chapterState(db, accountId, levels, army) {
  if (!CHAPTER_TWO.length) return null;
  const starter = starterState(db, accountId);
  if (!starter.finishClaimed) return { active: false };
  const metrics = chapterMetrics(db, accountId, levels || buildingLevels(db, accountId), army || troopCounts(db, accountId));
  const rows = chapterRows(db, accountId);
  const goals = CHAPTER_TWO.map((g) => {
    const current = Math.min(g.target, metrics[g.metric] || 0);
    const row = rows[g.key];
    return {
      key: g.key,
      title: g.title,
      hint: g.hint,
      target: g.target,
      progress: current,
      done: current >= g.target,
      claimed: !!(row && row.claimed),
      reward: g.reward || {},
    };
  });
  const doneCount = goals.filter((g) => g.claimed).length;
  const allClaimed = goals.every((g) => g.claimed);
  const finishRow = rows.__finish__;
  return {
    active: true,
    goals,
    doneCount,
    total: goals.length,
    next: goals.find((g) => !g.claimed) || null,
    finish: CHAPTER_TWO_FINISH,
    finishReady: allClaimed && !(finishRow && finishRow.claimed),
    finishClaimed: !!(finishRow && finishRow.claimed),
  };
}

function claimChapter(db, accountId, key) {
  settle(db, accountId);
  const def = CHAPTER_TWO.find((g) => g.key === key);
  if (!def) throw new GameError('هدف مش معروف.');
  const starter = starterState(db, accountId);
  if (!starter.finishClaimed) throw new GameError('خلّص خط البداية الأول.');
  const metrics = chapterMetrics(db, accountId, buildingLevels(db, accountId), troopCounts(db, accountId));
  if ((metrics[def.metric] || 0) < def.target) throw new GameError('الهدف لسه ما اتحققش.');
  const row = db.prepare('SELECT claimed FROM quests WHERE account_id = ? AND day = ? AND key = ?')
    .get(accountId, CHAPTER_DAY, key);
  if (row && row.claimed) throw new GameError('استلمت مكافأة الهدف ده قبل كده.');
  db.prepare('INSERT INTO quests (account_id, day, key, progress, claimed) VALUES (?, ?, ?, ?, 1)')
    .run(accountId, CHAPTER_DAY, key, def.target);
  const reward = def.reward || {};
  db.prepare('UPDATE cities SET gold = gold + ?, food = food + ?, wood = wood + ? WHERE account_id = ?')
    .run(Math.floor(reward.gold || 0), Math.floor(reward.food || 0), Math.floor(reward.wood || 0), accountId);
  return { ok: true, message: `استلمت مكافأة «${def.title}».` };
}

function claimChapterFinish(db, accountId) {
  settle(db, accountId);
  const starter = starterState(db, accountId);
  if (!starter.finishClaimed) throw new GameError('خلّص خط البداية الأول.');
  const rows = chapterRows(db, accountId);
  const allClaimed = CHAPTER_TWO.every((g) => {
    const row = rows[g.key];
    return row && row.claimed;
  });
  if (!allClaimed) throw new GameError('لسه فيه أهداف في الفصل ما استلمتش.');
  const finishRow = rows.__finish__;
  if (finishRow && finishRow.claimed) throw new GameError('خدت مكافأة الفصل قبل كده.');
  db.prepare('INSERT INTO quests (account_id, day, key, progress, claimed) VALUES (?, ?, ?, 1, 1)')
    .run(accountId, CHAPTER_DAY, '__finish__');
  db.prepare('UPDATE cities SET gold = gold + ?, food = food + ?, wood = wood + ? WHERE account_id = ?')
    .run(Math.floor(CHAPTER_TWO_FINISH.gold || 0), Math.floor(CHAPTER_TWO_FINISH.food || 0), Math.floor(CHAPTER_TWO_FINISH.wood || 0), accountId);
  if (CHAPTER_TWO_FINISH.dollars) {
    db.prepare('UPDATE accounts SET dollars = dollars + ? WHERE id = ?').run(CHAPTER_TWO_FINISH.dollars, accountId);
    walletLog(db, accountId, CHAPTER_TWO_FINISH.dollars, 'chapter', 'مكافأة إتمام الفصل الجاي');
  }
  return { ok: true, message: `خلصت الفصل الجاي. خدت ${CHAPTER_TWO_FINISH.dollars || 0} دولار وموارد.` };
}

function claimQuest(db, accountId, key) {
  settle(db, accountId);
  const def = QUEST_DEFS[key];
  if (!def) throw new GameError('مهمة غير معروفة.');
  const day = todayKey();
  const row = db.prepare('SELECT * FROM quests WHERE account_id = ? AND day = ? AND key = ?')
    .get(accountId, day, key);
  if (!row || row.progress < def.target) throw new GameError('المهمة لسه ما اكتملتش — كمّل المطلوب الأول.');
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

function createAccount(db, name, ref) {
  const now = Date.now();
  const id = 'acc_' + randomHex(5);
  const token = randomHex(16);
  const cityName = (name && String(name).trim().slice(0, 24)) || 'مدينتي';
  // دعوة من صاحب كود صحيح بس، ومن غير ما اللاعب يدعو نفسه
  const inviter = ref ? db.prepare('SELECT id, name FROM accounts WHERE id = ?').get(String(ref)) : null;
  const referredBy = inviter && inviter.id !== id ? inviter.id : '';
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
  if (referredBy) db.prepare('UPDATE accounts SET referred_by = ? WHERE id = ?').run(referredBy, id);
  return { accountId: id, token, name: cityName, invitedBy: inviter && referredBy ? inviter.name : null };
}

// اسم صاحب الدعوة — بيرجّع الاسم بس، مفيش أي بيانات تانية
function inviterName(db, code) {
  const row = db.prepare('SELECT name FROM accounts WHERE id = ?').get(String(code || ''));
  return row ? row.name : null;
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
  const research = researchBonuses(db, accountId);
  const accountRow = db.prepare('SELECT vip_points FROM accounts WHERE id = ?').get(accountId);
  const vipLevel = vipLevelFor(accountRow ? accountRow.vip_points || 0 : 0);
  const extraBonus = research.production + CONFIG.economy.vip.productionPerLevel * vipLevel;
  const rates = productionRates(levels, eventProductionMultipliers(now), extraBonus);
  const fieldRates = occupiedFieldRates(db, accountId);
  for (const res of RESOURCES) rates[res] = (rates[res] || 0) + (fieldRates[res] || 0);
  const cap = capacityFor(levels, research.capacity);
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
    } else if (job.kind === 'research') {
      db.prepare(
        'INSERT INTO research (account_id, key, level) VALUES (?, ?, 1) ON CONFLICT(account_id, key) DO UPDATE SET level = level + 1'
      ).run(accountId, job.key);
    } else if (job.kind === 'troops') {
      db.prepare(
        'INSERT INTO troops (account_id, key, count) VALUES (?, ?, ?) ' +
        'ON CONFLICT(account_id, key) DO UPDATE SET count = count + excluded.count'
      ).run(accountId, job.key, job.count);
    }
    db.prepare('DELETE FROM jobs WHERE id = ?').run(job.id);
  }

  maybeIncomingRaid(db, accountId, now);
}

// ---------- الحالة الكاملة ----------

function powerScore(db, accountId) {
  const levels = buildingLevels(db, accountId);
  const army = troopCounts(db, accountId);
  const account = getAccount(db, accountId);
  const heroRows = heroRowsFor(db, accountId);
  const bonus = researchBonuses(db, accountId);
  const vip = vipLevelFor(account ? account.vip_points || 0 : 0);
  const skillBonus = heroSkillBonuses(db, accountId);
  const attackBonus = bonus.attack + CONFIG.economy.vip.attackPerLevel * vip + skillBonus.attack;
  const city = getCity(db, accountId);
  const base = effectivePower(army, levels, account ? account.hero_level : 1, null, heroRows, attackBonus);

  const buildingPoints = Object.values(levels).reduce((sum, level) => sum + level * CONFIG.economy.rank.pointsPerBuildingLevel, 0);
  const researchPoints = Object.values(researchRows(db, accountId)).reduce(
    (sum, level) => sum + level * CONFIG.economy.rank.pointsPerResearchLevel, 0
  );
  return Math.round(
    base + buildingPoints + researchPoints + ((city && city.traps) || 0) * CONFIG.economy.rank.pointsPerTrap +
      (levels.castle || 1) * 100
  );
}

function healSharePercent(levels) {
  return Math.min(
    CONFIG.economy.defense.hospitalHealMax,
    CONFIG.economy.defense.hospitalHealPercentPerLevel * (levels.hospital || 1)
  );
}

function startResearch(db, accountId, key) {
  const now = Date.now();
  settle(db, accountId, now);
  const tree = RESEARCH_TREES[key];
  if (!tree) throw new GameError('فرع بحث غير معروف.');
  const levels = researchRows(db, accountId);
  const level = levels[key] || 0;
  if (level >= CONFIG.economy.research.maxLevel) throw new GameError('الفرع ده وصل أقصى مستوى.');
  if (tree.requires) {
    const need = tree.requires;
    const have = levels[need.key] || 0;
    if (have < need.level) {
      const needTree = RESEARCH_TREES[need.key];
      throw new GameError(`لازم ${needTree ? needTree.name : need.key} مستوى ${need.level} الأول.`);
    }
  }
  const busy = db.prepare("SELECT id FROM jobs WHERE account_id = ? AND kind = 'research'").get(accountId);
  if (busy) throw new GameError('فيه بحث شغّال. استنى يخلص.');
  payFor(db, accountId, researchCost(key, level));
  const event = eventForDay(now);
  const speed = event && event.researchTimeMultiplier ? event.researchTimeMultiplier : 1;
  const seconds = Math.max(1, Math.round(researchSeconds(key, level) * speed));
  db.prepare('INSERT INTO jobs (account_id, kind, key, count, start_at, finish_at) VALUES (?, ?, ?, 1, ?, ?)')
    .run(accountId, 'research', key, now, now + seconds * 1000);
  starterProgress(db, accountId, 's-research', 1);
  eventProgress(db, accountId, 'research', now);
  const eventReward = grantEventReward(db, accountId, 'research', now);
  return {
    ok: true,
    eventReward,
    message: `بدأ بحث ${tree.name} للمستوى ${level + 1} — ${seconds} ثانية.` +
      (eventReward ? ` ومكافأة حدث اليوم ${eventReward} دولار.` : ''),
  };
}

function craftTraps(db, accountId, count) {
  const now = Date.now();
  settle(db, accountId, now);
  const n = Math.max(1, Math.min(50, Math.floor(Number(count) || 1)));
  const city = getCity(db, accountId);
  const current = city.traps || 0;
  if (current >= CONFIG.economy.defense.trapMax) throw new GameError('وصلت أقصى عدد فخاخ.');
  const make = Math.min(n, CONFIG.economy.defense.trapMax - current);
  const cost = {};
  for (const [res, amount] of Object.entries(CONFIG.economy.defense.trapCost)) cost[res] = amount * make;
  payFor(db, accountId, cost);
  db.prepare('UPDATE cities SET traps = traps + ? WHERE account_id = ?').run(make, accountId);
  starterProgress(db, accountId, 's-traps', make);
  return { ok: true, message: `صنعت ${make} فخ.` };
}

function dollarCostFor(remainingSeconds) {
  return Math.max(1, Math.min(300, Math.ceil(remainingSeconds / 20)));
}

// ---------- عجلة الحظ اليومية ----------

function spinState(db, accountId) {
  const day = todayKey();
  const row = db.prepare("SELECT 1 FROM quests WHERE account_id = ? AND day = ? AND key = 'spin' AND claimed = 1")
    .get(accountId, day);
  return { available: !row, prizes: SPIN_PRIZES.map((p) => ({ key: p.key, label: p.label })) };
}

function doSpin(db, accountId) {
  const now = Date.now();
  settle(db, accountId, now);
  const day = todayKey();
  const done = db.prepare("SELECT 1 FROM quests WHERE account_id = ? AND day = ? AND key = 'spin' AND claimed = 1")
    .get(accountId, day);
  if (done) throw new GameError('خدت لفّة النهارده. ارجع بكرة.');
  if (!SPIN_PRIZES.length) throw new GameError('العجلة مش متاحة دلوقتي.');
  const total = SPIN_PRIZES.reduce((sum, p) => sum + (Number(p.weight) || 1), 0);
  let roll = Math.random() * total;
  let picked = SPIN_PRIZES[SPIN_PRIZES.length - 1];
  for (const prize of SPIN_PRIZES) {
    roll -= Number(prize.weight) || 1;
    if (roll <= 0) {
      picked = prize;
      break;
    }
  }
  db.prepare("INSERT INTO quests (account_id, day, key, progress, claimed) VALUES (?, ?, 'spin', 1, 1) ON CONFLICT(account_id, day, key) DO UPDATE SET claimed = 1")
    .run(accountId, day);
  const reward = picked.reward || {};
  const dollars = Math.max(0, Math.floor(reward.dollars || 0));
  if (dollars > 0) {
    db.prepare('UPDATE accounts SET dollars = dollars + ? WHERE id = ?').run(dollars, accountId);
    walletLog(db, accountId, dollars, 'spin', 'عجلة الحظ اليومية', now);
  }
  db.prepare('UPDATE cities SET gold = gold + ?, food = food + ?, wood = wood + ? WHERE account_id = ?')
    .run(Math.floor(reward.gold || 0), Math.floor(reward.food || 0), Math.floor(reward.wood || 0), accountId);
  return { ok: true, prize: picked.key, label: picked.label, reward, message: `طلعت لك: ${picked.label}.` };
}

// ---------- الأوسمة الدائمة ----------

function achievementStats(db, accountId, levels, army, research, account) {
  const wins = db.prepare("SELECT COUNT(*) AS n FROM reports WHERE account_id = ? AND payload LIKE '%\"win\":true%'")
    .get(accountId);
  const heroCount = db.prepare('SELECT COUNT(*) AS n FROM heroes WHERE account_id = ?').get(accountId);
  const inAlliance = db.prepare('SELECT 1 FROM alliance_members WHERE account_id = ?').get(accountId);
  const city = getCity(db, accountId);
  const days = Math.max(1, Math.floor((Date.now() - (account.created_at || Date.now())) / 86400000) + 1);
  return {
    battles: wins ? wins.n : 0,
    castle: levels.castle || 1,
    research: Object.values(research).reduce((sum, lv) => sum + lv, 0),
    army: Object.values(army).reduce((sum, n) => sum + n, 0),
    heroes: heroCount ? heroCount.n : 0,
    traps: (city && city.traps) || 0,
    alliance: inAlliance ? 1 : 0,
    power: powerScore(db, accountId),
    days,
  };
}

function achievementsState(db, accountId, stats) {
  const claimedRows = db.prepare("SELECT key FROM quests WHERE account_id = ? AND day = 'achv' AND claimed = 1")
    .all(accountId);
  const claimedSet = new Set(claimedRows.map((r) => r.key));
  const items = Object.entries(ACHIEVEMENTS).map(([key, a]) => {
    const value = Math.min(a.target, stats[a.stat] || 0);
    return {
      key,
      title: a.title,
      desc: a.desc,
      icon: a.icon,
      stat: a.stat,
      target: a.target,
      value,
      progress: a.target ? value / a.target : 0,
      done: value >= a.target,
      claimed: claimedSet.has(key),
      reward: a.reward || {},
    };
  });
  return {
    items,
    unlocked: items.filter((i) => i.claimed).length,
    claimable: items.filter((i) => i.done && !i.claimed).length,
    total: items.length,
  };
}

function claimAchievement(db, accountId, key) {
  settle(db, accountId);
  const def = ACHIEVEMENTS[key];
  if (!def) throw new GameError('وسام غير معروف.');
  const claimed = db.prepare("SELECT 1 FROM quests WHERE account_id = ? AND day = 'achv' AND key = ? AND claimed = 1")
    .get(accountId, key);
  if (claimed) throw new GameError('الوسام ده مفتوح عندك بالفعل.');
  const levels = buildingLevels(db, accountId);
  const army = troopCounts(db, accountId);
  const research = researchRows(db, accountId);
  const account = getAccount(db, accountId);
  const stats = achievementStats(db, accountId, levels, army, research, account);
  const value = Math.min(def.target, stats[def.stat] || 0);
  if (value < def.target) throw new GameError(`لسه ما وصلتش لشرط الوسام (${value}/${def.target}).`);
  db.prepare("INSERT INTO quests (account_id, day, key, progress, claimed) VALUES (?, 'achv', ?, ?, 1) ON CONFLICT(account_id, day, key) DO UPDATE SET claimed = 1, progress = ?")
    .run(accountId, key, value, value);
  const reward = def.reward || {};
  const dollars = Math.max(0, Math.floor(reward.dollars || 0));
  if (dollars > 0) {
    db.prepare('UPDATE accounts SET dollars = dollars + ? WHERE id = ?').run(dollars, accountId);
    walletLog(db, accountId, dollars, 'achievement', 'وسام: ' + def.title);
  }
  if (reward.gold || reward.food || reward.wood) {
    db.prepare('UPDATE cities SET gold = gold + ?, food = food + ?, wood = wood + ? WHERE account_id = ?')
      .run(Math.floor(reward.gold || 0), Math.floor(reward.food || 0), Math.floor(reward.wood || 0), accountId);
  }
  return { ok: true, message: `فتحت وسام «${def.title}».` };
}

function getState(db, accountId) {
  const now = Date.now();
  settle(db, accountId, now);
  const dailyGranted = applyDailyCredit(db, accountId, now);

  const account = getAccount(db, accountId);
  if (!account) throw new GameError('الحساب مش موجود');

  const city = getCity(db, accountId);
  const levels = buildingLevels(db, accountId);
  const researchBonus = researchBonuses(db, accountId);
  const vipPoints = account.vip_points || 0;
  const vipLevel = vipLevelFor(vipPoints);
  const extraBonus = researchBonus.production + CONFIG.economy.vip.productionPerLevel * vipLevel;
  const attackBonus = researchBonus.attack + CONFIG.economy.vip.attackPerLevel * vipLevel + heroSkillBonuses(db, accountId).attack;
  const rates = productionRates(levels, eventProductionMultipliers(now), extraBonus);
  const fieldRates = occupiedFieldRates(db, accountId);
  for (const res of RESOURCES) rates[res] = (rates[res] || 0) + (fieldRates[res] || 0);
  const cap = capacityFor(levels, researchBonus.capacity);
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
      gain: buildingGain(key, level, levels),
    };
  });

  const troops = Object.entries(TROOPS).map(([key, t]) => ({
    key,
    name: t.name,
    desc: t.desc,
    atk: t.atk,
    def: t.def,
    cost: t.cost,
    secondsPerUnit: Math.max(1, Math.round(t.seconds / barracksSpeed(levels, researchBonus.trainSpeed))),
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
      : j.kind === 'research'
        ? `بحث ${RESEARCH_TREES[j.key] ? RESEARCH_TREES[j.key].name : j.key}`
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

  const nowMs = Date.now();
  const defensePower = playerDefensePower(db, accountId);
  const nextRaid = nextRaidAt(db, accountId, nowMs);
  const raidLog = reports
    .filter((r) => r.kind !== 'scout' && (r.kind === 'defense' || r.kind === 'pvp' || r.targetName))
    .slice(0, 8)
    .map((r) => ({
      id: r.id,
      ts: r.ts,
      kind: r.kind === 'defense' ? 'defense' : 'raid',
      name: r.targetName || 'هدف',
      win: !!r.win,
      lostTotal: r.lostTotal || 0,
      loot: r.loot || null,
      attackPower: r.attackPower || 0,
      defensePower: r.defensePower || 0,
    }));

  const buildPaths = buildPlan(db, accountId, levels);
  const targets = TARGETS.map((t) => ({
    id: t.id,
    name: t.name,
    note: t.note,
    power: t.power,
    loot: t.loot,
    profile: t.profile,
    profileName: TROOPS[t.profile].name,
    yourPower: effectivePower(army, levels, heroLevel, t.profile, heroRows, attackBonus),
    advantage: TROOPS[Object.keys(COUNTERS).find((k) => COUNTERS[k] === t.profile)].name,
    boss: !!t.boss,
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

  const skillRows = heroSkillRows(db, accountId);
  const starter = starterState(db, accountId);
  const accountForAchv = getAccount(db, accountId);
  const achvStats = achievementStats(db, accountId, levels, army, researchRows(db, accountId), accountForAchv);
  const achievements = achievementsState(db, accountId, achvStats);
  const battleRow = db.prepare("SELECT progress FROM quests WHERE account_id = ? AND day = 'starter' AND key = 's-battle'")
    .get(accountId);
  const battlesWon = battleRow ? battleRow.progress : 0;

  const buildingPoints = Object.values(levels).reduce((sum, level) => sum + level * CONFIG.economy.rank.pointsPerBuildingLevel, 0);
  const researchPoints = Object.values(researchRows(db, accountId)).reduce(
    (sum, level) => sum + level * CONFIG.economy.rank.pointsPerResearchLevel, 0
  );
  const rankScore = Math.round(
    effectivePower(army, levels, heroLevel, null, heroRows, attackBonus) +
      buildingPoints +
      researchPoints +
      (city.traps || 0) * CONFIG.economy.rank.pointsPerTrap +
      (levels.castle || 1) * 100
  );

  return {
    now,
    account: {
      id: account.id,
      name: account.name,
      dollars: account.dollars,
      // حماية اللاعب الجديد: العميل محتاج يعرف فاضل قد إيه عشان يحذّر قبل ما تخلص
      shieldUntil: Number(account.shield_until || 0) || null,
      shieldLeft: Math.max(0, Math.round((Number(account.shield_until || 0) - now) / 1000)),
    },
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
      power: effectivePower(army, levels, heroLevel, null, heroRows, attackBonus),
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
        story: def.story || '',
        skills: (def.skills || []).map((skill, idx) => {
          const skillLevel = (skillRows[row.key] && skillRows[row.key][idx]) || 0;
          const max = CONFIG.economy.heroes.skillMaxLevel || 5;
          return {
            idx,
            name: skill.name,
            desc: skill.desc,
            unlockLevel: skill.level,
            unlocked: skillLevel >= 1,
            open: level >= skill.level,
            level: skillLevel,
            max,
            percent: Math.round((skill.perLevel || 0) * skillLevel * 100),
            nextPercent: Math.round((skill.perLevel || 0) * Math.min(max, skillLevel + 1) * 100),
            effect: skill.effect || 'attack',
            cost: heroSkillCost(skillLevel),
            maxed: skillLevel >= max,
          };
        }),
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
    research: (() => {
      const levels = researchRows(db, accountId);
      return Object.entries(RESEARCH_TREES).map(([key, tree]) => {
        const level = levels[key] || 0;
        const need = tree.requires || null;
        const locked = !!need && (levels[need.key] || 0) < need.level;
        return {
          key,
          name: tree.name,
          desc: tree.desc,
          icon: tree.icon || 'icon-gem',
          level,
          maxLevel: CONFIG.economy.research.maxLevel,
          nextCost: level >= CONFIG.economy.research.maxLevel ? null : researchCost(key, level),
          nextSeconds: level >= CONFIG.economy.research.maxLevel ? null : researchSeconds(key, level),
          bonusPercent: Math.round(tree.perLevel * level * 100),
          // اللي هيبقى عليه الفرع بعد الترقية الجاية — عشان اللاعب يشوف الفايدة قبل ما يدفع
          nextBonusPercent: Math.round(tree.perLevel * Math.min(level + 1, CONFIG.economy.research.maxLevel) * 100),
          locked,
          requireText: need
            ? `${(RESEARCH_TREES[need.key] || {}).name || need.key} مستوى ${need.level}`
            : null,
          requireName: need ? (RESEARCH_TREES[need.key] || {}).name || need.key : null,
          requireLevel: need ? need.level : null,
          requireProgress: need ? levels[need.key] || 0 : null,
        };
      });
    })(),
    researchSummary: (() => {
      const b = researchBonuses(db, accountId);
      return {
        production: Math.round(b.production * 100),
        attack: Math.round(b.attack * 100),
        defense: Math.round(b.defense * 100),
        trainSpeed: Math.round(b.trainSpeed * 100),
        capacity: Math.round(b.capacity * 100),
        build: Math.round(b.build * 100),
        loot: Math.round(b.loot * 100),
      };
    })(),
    researchBonuses: {
      production: Math.round(researchBonus.production * 100),
      attack: Math.round(researchBonus.attack * 100),
      defense: Math.round(researchBonus.defense * 100),
      trainSpeed: Math.round(researchBonus.trainSpeed * 100),
    },
    vip: {
      level: vipLevel,
      points: vipPoints,
      nextLevelPoints: CONFIG.economy.vip.levels[Math.min(vipLevel + 1, CONFIG.economy.vip.levels.length - 1)],
      productionPercent: Math.round(CONFIG.economy.vip.productionPerLevel * vipLevel * 100),
      attackPercent: Math.round(CONFIG.economy.vip.attackPerLevel * vipLevel * 100),
    },
    defense: {
      wallLevel: levels.wall || 1,
      towerLevel: levels.tower || 1,
      hospitalLevel: levels.hospital || 1,
      traps: city.traps || 0,
      trapMax: CONFIG.economy.defense.trapMax,
      trapPower: CONFIG.economy.defense.trapPower,
      hospitalHealPercent: Math.round(healSharePercent(levels) * 100),
      wallBonusPercent: Math.round(CONFIG.economy.defense.wallBonusPerLevel * ((levels.wall || 1) - 1) * 100),
      towerPower: CONFIG.economy.defense.towerPowerPerLevel * ((levels.tower || 1) - 1),
    },
    topupPacks: CONFIG.economy.topupPacks,
    rank: { score: rankScore },
    counters: COUNTERS,
    config: getConfig(db),
    event: eventState(db, accountId, now),
    campaign: campaignState(db, accountId, now),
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
    defensePower,
    buildPaths,
    raidLog,
    nextRaidIn: nextRaid ? Math.max(0, Math.round((nextRaid - nowMs) / 1000)) : null,
    quests,
    starterChain: starter,
    chapter: chapterState(db, accountId, levels, army),
    achievements,
    recruit: recruitState(db, accountId),
    stats: statsFor(db, accountId),
    spin: spinState(db, accountId),
    battlesWon,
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
  const buildResearch = researchBonuses(db, accountId).build || 0;
  const speedFactor = (event && event.buildTimeMultiplier ? event.buildTimeMultiplier : 1) * (1 - buildResearch);
  const seconds = Math.max(1, Math.round(upgradeSeconds(key, level) * speedFactor));
  db.prepare('INSERT INTO jobs (account_id, kind, key, count, start_at, finish_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(accountId, 'building', key, 1, now, now + seconds * 1000);
  questProgress(db, accountId, 'build', 1);
  starterProgress(db, accountId, 's-build', 1);
  eventProgress(db, accountId, 'build', now);
  addVipPoints(db, accountId, CONFIG.economy.vip.pointsPerBuild);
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
  if (n > 200) throw new GameError('أقصى دفعة 200 جندي.');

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
  starterProgress(db, accountId, 's-train', n);
  eventProgress(db, accountId, 'train', now);
  addVipPoints(db, accountId, CONFIG.economy.vip.pointsPerTraining);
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


function huntTargets(db, accountId) {
  const levels = buildingLevels(db, accountId);
  const army = troopCounts(db, accountId);
  const account = getAccount(db, accountId);
  const heroRows = heroRowsFor(db, accountId);
  const bonuses = researchBonuses(db, accountId);
  const vip = vipLevelFor(account ? account.vip_points || 0 : 0);
  const skills = heroSkillBonuses(db, accountId);
  const attackBonus = bonuses.attack + CONFIG.economy.vip.attackPerLevel * vip + skills.attack;
  const heroLevel = account ? account.hero_level : 1;
  const rows = TARGETS.map((t) => {
    const power = effectivePower(army, levels, heroLevel, t.profile, heroRows, attackBonus);
    // نفس حساب المعاينة بالظبط: المعركة بتترمي بـ 0.92–1.08 من قوتك
    const low = Math.round(power * 0.92);
    const high = Math.round(power * 1.08);
    const chance = t.power <= low ? 1 : t.power >= high ? 0 : (high - t.power) / Math.max(1, high - low);
    const loot = Object.values(t.loot).reduce((sum, n) => sum + n, 0);
    return {
      id: t.id,
      name: t.name,
      note: t.note,
      power: t.power,
      yourPower: power,
      chance: Math.round(chance * 100),
      loot,
      profileName: TROOPS[t.profile].name,
      advantage: TROOPS[Object.keys(COUNTERS).find((k) => COUNTERS[k] === t.profile)].name,
    };
  });
  const safe = rows.filter((r) => r.chance >= 55).sort((a, b) => b.loot - a.loot);
  const risky = rows.filter((r) => r.chance < 55).sort((a, b) => b.chance - a.chance);
  return { picks: safe.slice(0, 3), fallback: risky.slice(0, 2) };
}

// معاينة الهجوم: نفس حساب القوة بتاع المعركة من غير ما نرسل جيش
function previewAttack(db, accountId, targetId) {
  settle(db, accountId);
  const target = TARGETS.find((t) => t.id === targetId);
  if (!target) throw new GameError('الهدف مش موجود.');
  const account = getAccount(db, accountId);
  const levels = buildingLevels(db, accountId);
  const army = troopCounts(db, accountId);
  const total = Object.values(army).reduce((a, b) => a + b, 0);
  if (total <= 0) throw new GameError('مفيش جنود عندك. جنّد من الثكنة الأول.');
  const heroLevel = account.hero_level || 1;
  const heroRows = heroRowsFor(db, accountId);
  const bonuses = researchBonuses(db, accountId);
  const accountVip = vipLevelFor(account.vip_points || 0);
  const heroSkills = heroSkillBonuses(db, accountId);
  const attackBonus = bonuses.attack + CONFIG.economy.vip.attackPerLevel * accountVip + heroSkills.attack;
  const base = effectivePower(army, levels, heroLevel, target.profile, heroRows, attackBonus);
  const low = Math.round(base * 0.92);
  const high = Math.round(base * 1.08);
  const def = target.power;
  const chance = def <= low ? 100 : def >= high ? 0 : Math.round(((high - def) / Math.max(1, high - low)) * 100);
  const lossAt = (power) => {
    const win = power >= def;
    const ratio = win ? def / Math.max(1, power) : power / Math.max(1, def);
    const raw = win ? Math.min(0.6, 0.03 + 0.15 * ratio) : Math.min(0.95, 0.5 + 0.35 * (1 - ratio));
    return Math.max(0, Math.round(raw * (1 - (heroSkills.loss || 0)) * total));
  };
  return {
    target: { id: target.id, name: target.name, power: def, profile: target.profile, note: target.note },
    army: total,
    power: { low, high },
    chance,
    losses: { win: lossAt(high), lose: lossAt(low) },
    loot: target.loot || {},
    beaten: !!target.beaten,
  };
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
  const bonuses = researchBonuses(db, accountId);
  const accountVip = vipLevelFor(account.vip_points || 0);
  const heroSkills = heroSkillBonuses(db, accountId);
  const attackBonus = bonuses.attack + CONFIG.economy.vip.attackPerLevel * accountVip + heroSkills.attack;
  const basePower = effectivePower(army, levels, heroLevel, target.profile, heroRows, attackBonus);
  const roll = 0.92 + Math.random() * 0.16;
  const attackPower = Math.round(basePower * roll);
  const defensePower = target.power;
  const win = attackPower >= defensePower;

  const ratio = win
    ? defensePower / Math.max(1, attackPower)
    : attackPower / Math.max(1, defensePower);
  const lossFracRaw = win
    ? Math.min(0.6, 0.03 + 0.15 * ratio)
    : Math.min(0.95, 0.5 + 0.35 * (1 - ratio));
  const lossFrac = lossFracRaw * (1 - (heroSkills.loss || 0));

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

  let healed = 0;
  const hospitalLevel = levels.hospital || 1;
  const healShare = Math.min(
    CONFIG.economy.defense.hospitalHealMax,
    CONFIG.economy.defense.hospitalHealPercentPerLevel * hospitalLevel
  );
  if (lostTotal > 0 && healShare > 0) {
    for (const key of Object.keys(TROOPS)) {
      const back = Math.floor(losses[key] * healShare);
      if (back > 0) {
        healed += back;
        losses[key] -= back;
        db.prepare(
          'INSERT INTO troops (account_id, key, count) VALUES (?, ?, ?) ON CONFLICT(account_id, key) DO UPDATE SET count = count + excluded.count'
        ).run(accountId, key, back);
      }
    }
    lostTotal -= healed;
  }

  let loot = null;
  if (win) {
    const battleEvent = eventForDay(now);
    const lootResearch = researchBonuses(db, accountId).loot || 0;
    const lootMultiplier = (battleEvent && battleEvent.lootMultiplier ? battleEvent.lootMultiplier : 1) * (1 + lootResearch);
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

  if (win) {
    questProgress(db, accountId, 'battle', 1);
    starterProgress(db, accountId, 's-battle', 1);
    eventProgress(db, accountId, 'battle', now);
    campaignProgress(db, accountId, 'battle', now);
    addVipPoints(db, accountId, CONFIG.economy.vip.pointsPerBattleWin);
  }
  const eventReward = win ? grantEventReward(db, accountId, 'battle', now) : 0;

  const survivors = {};
  for (const key of Object.keys(TROOPS)) survivors[key] = Math.max(0, (army[key] || 0) - losses[key]);

  const lines = [
    `قوة هجومك: ${fmtNum(attackPower)} مقابل دفاع الهدف: ${fmtNum(defensePower)}`,
    win ? 'الجيش اخترق الدفاعات وانتصر.' : 'الدفاعات صمدت والجيش انسحب.',
    lostTotal > 0 ? `خسرت ${arCount(lostTotal, TROOP_FORMS)}.` : 'مخسرتش ولا جندي.',
    healed > 0 ? `المستشفى عالج ${arCount(healed, TROOP_FORMS)} ورجعوا الخدمة.` : '',
    `القائد خد ${fmtNum(xpGain)} خبرة.` + (leveled ? ` وطلع مستوى ${fmtNum(newLevel)}!` : ''),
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
    healed,
    heroLevel: newLevel,
    eventReward,
    lines,
  };

  db.prepare('INSERT INTO reports (account_id, ts, payload) VALUES (?, ?, ?)')
    .run(accountId, now, JSON.stringify(payload));

  return { ok: true, report: { id: now, ts: now, ...payload } };
}



// ---------- مسارات التطوير ----------

const RES_AR = { gold: 'ذهب', food: 'طعام', wood: 'خشب', iron: 'حديد', silver: 'فضة' };

function buildingGain(key, level, levels) {
  const b = BUILDINGS[key];
  if (!b || level >= MAX_LEVEL) return [];
  const castle = levels.castle || 1;
  const num = (n) => Math.round(n).toLocaleString('en-US');
  const out = [];
  if (b.produces) {
    const bonus = 1 + 0.06 * (castle - 1);
    for (const [res, per] of Object.entries(b.produces)) {
      // الرقم اللي اللاعب هيشوفه بعد الترقية، مش الفرق — عشان ميبقاش نفس رقم المستوى الحالي
      const next = Math.round(per * (level + 1) * bonus);
      out.push(`يبقى ${num(next)} ${RES_AR[res] || res}/ساعة`);
    }
  }
  if (key === 'castle') {
    out.push('+6% إنتاج كل المباني');
    out.push(`سقف المباني يوصل ${level + 1}`);
  }
  if (key === 'barracks') out.push(`+${Math.round((0.08 / (1 + 0.08 * (level - 1))) * 100)}% سرعة التدريب`);
  if (key === 'wall') out.push('+6% قوة الدفاع');
  if (key === 'tower') out.push('+4% قوة الدفاع');
  if (key === 'hospital') out.push('+6% علاج من الخسائر');
  if (key === 'warehouse') {
    const now = capacityFor({ ...levels, warehouse: level });
    const next = capacityFor({ ...levels, warehouse: level + 1 });
    out.push(`سعة المخزن تبقى ${num(next)}`);
  }
  return out;
}

function buildPlan(db, accountId, levels) {
  const castleLevel = levels.castle || 1;
  const rows = [];
  for (const [key, b] of Object.entries(BUILDINGS)) {
    const level = levels[key] || 1;
    if (level >= MAX_LEVEL) continue;
    if (key !== 'castle' && level >= castleLevel) continue;
    const cost = upgradeCost(key, level);
    const total = Object.values(cost).reduce((sum, n) => sum + n, 0);
    const gain = buildingGain(key, level, levels);
    if (!gain.length) continue;
    rows.push({ key, name: b.name, level, cost, total, gain, seconds: upgradeSeconds(key, level) });
  }
  rows.sort((a, b) => a.total - b.total);
  return rows.slice(0, 3);
}

// ---------- الدفاع والغزوات الجاية عليك ----------

const RIVAL_ATTACK_NAMES = [
  'قبيلة بني نجد', 'إمارة الرمال', 'حصن الأخشب', 'مرتزقة السوق',
  'فرسان الغرب', 'لصوص الواحة', 'مشيخة الحدود', 'صقور الخربة',
];

function playerDefensePower(db, accountId) {
  const levels = buildingLevels(db, accountId);
  const army = troopCounts(db, accountId);
  const research = researchBonuses(db, accountId);
  const skills = heroSkillBonuses(db, accountId);
  const account = getAccount(db, accountId);
  const vip = vipLevelFor(account ? account.vip_points || 0 : 0);
  let def = 0;
  for (const [key, t] of Object.entries(TROOPS)) def += (army[key] || 0) * t.def;
  const wall = 1 + 0.06 * ((levels.wall || 1) - 1);
  const tower = 1 + 0.04 * ((levels.tower || 1) - 1);
  const city = getCity(db, accountId);
  const traps = (city && city.traps) || 0;
  const bonus = research.defense + (CONFIG.economy.vip.defensePerLevel || 0) * vip + skills.defense;
  return Math.round((def * wall * tower + traps * 15) * (1 + bonus));
}

function raidClock(db, accountId, now) {
  const row = db.prepare('SELECT next_at FROM raid_clock WHERE account_id = ?').get(accountId);
  return row ? row.next_at : null;
}

function nextRaidAt(db, accountId, now) {
  const account = getAccount(db, accountId);
  const row = raidClock(db, accountId, now);
  if (row) return row;
  if (!account) return null;
  const first = account.created_at + 45 * 60000;
  return Math.max(now, first);
}

function maybeIncomingRaid(db, accountId, now) {
  const account = getAccount(db, accountId);
  if (!account) return;
  if (now - account.created_at < 45 * 60000) return; // حماية أول 45 دقيقة
  const army = troopCounts(db, accountId);
  const total = Object.values(army).reduce((sum, n) => sum + n, 0);
  if (total < 10) return; // مفيش جيش يستاهل غارة

  const stored = raidClock(db, accountId, now);
  if (stored === null) {
    const first = account.created_at + 45 * 60000 + 15 * 60000;
    db.prepare('INSERT INTO raid_clock (account_id, next_at) VALUES (?, ?)').run(accountId, Math.max(now + 60000, first));
    return;
  }
  if (now < stored) return;

  const defense = playerDefensePower(db, accountId);
  const seed = Math.abs(hashString(accountId + ':' + Math.floor(now / 3600000)));
  const swing = 0.55 + (seed % 100) / 100; // 0.55 - 1.55
  const attackerPower = Math.round(Math.max(180, defense * swing));
  const name = RIVAL_ATTACK_NAMES[seed % RIVAL_ATTACK_NAMES.length];
  const win = attackerPower <= defense * 1.02; // الدفاع بيكسب لو مش أقل بوضوح

  const city = getCity(db, accountId);
  const levels = buildingLevels(db, accountId);
  const research = researchBonuses(db, accountId);
  const cap = capacityFor(levels, research.capacity);
  const stolen = { gold: 0, food: 0, wood: 0 };
  const losses = { infantry: 0, archer: 0, cavalry: 0 };
  let lostTotal = 0;

  if (!win) {
    const share = 0.08 + (seed % 5) / 100; // 8% - 12%
    for (const res of RESOURCES) {
      const amount = Math.min(city[res] || 0, Math.floor((city[res] || 0) * share));
      stolen[res] = amount;
    }
    db.prepare('UPDATE cities SET gold = gold - ?, food = food - ?, wood = wood - ? WHERE account_id = ?')
      .run(stolen.gold, stolen.food, stolen.wood, accountId);
    const lossFrac = 0.06 + (seed % 8) / 100;
    for (const key of Object.keys(TROOPS)) {
      const n = army[key] || 0;
      const lost = Math.min(n, Math.round(n * lossFrac));
      losses[key] = lost;
      lostTotal += lost;
      if (lost > 0) {
        db.prepare('UPDATE troops SET count = MAX(0, count - ?) WHERE account_id = ? AND key = ?').run(lost, accountId, key);
      }
    }
  } else {
    const lossFrac = 0.01 + (seed % 3) / 100;
    for (const key of Object.keys(TROOPS)) {
      const n = army[key] || 0;
      const lost = Math.min(n, Math.round(n * lossFrac));
      losses[key] = lost;
      lostTotal += lost;
      if (lost > 0) {
        db.prepare('UPDATE troops SET count = MAX(0, count - ?) WHERE account_id = ? AND key = ?').run(lost, accountId, key);
      }
    }
    // غنيمة من المهاجمين المهزومين
    const spoil = Math.round(defense * 0.35);
    stolen.gold = Math.min(spoil, Math.max(0, cap - (city.gold || 0)));
    if (stolen.gold > 0) {
      db.prepare('UPDATE cities SET gold = gold + ? WHERE account_id = ?').run(stolen.gold, accountId);
    }
  }

  const healed = lostTotal > 0 ? Math.round(lostTotal * healSharePercent(levels) * 0.5) : 0;
  if (healed > 0) {
    const per = Math.floor(healed / Object.keys(TROOPS).length);
    for (const key of Object.keys(TROOPS)) {
      const back = Math.min(losses[key] || 0, per);
      if (back > 0) {
        db.prepare('UPDATE troops SET count = count + ? WHERE account_id = ? AND key = ?').run(back, accountId, key);
      }
    }
  }

  const lines = win
    ? [
        `دفاعك ${fmtNum(defense)} صد هجوم ${name} بقوة ${fmtNum(attackerPower)}.`,
        `خسرت ${arCount(lostTotal, TROOP_FORMS)} في الصد.`,
        stolen.gold > 0 ? `جمعت ${fmtNum(stolen.gold)} ذهب من المهاجمين.` : '',
      ].filter(Boolean)
    : [
        `دفاعك ${fmtNum(defense)} مقابل هجوم ${name} بقوة ${fmtNum(attackerPower)}.`,
        'المهاجمين كسبوا ونهبوا من المخزن.',
        stolen.gold + stolen.food + stolen.wood > 0
          ? `اتنهب ${fmtNum(stolen.gold)} ذهب و${fmtNum(stolen.food)} طعام و${fmtNum(stolen.wood)} خشب.`
          : '',
        lostTotal > 0 ? `خسرت ${arCount(lostTotal, TROOP_FORMS)}.` : '',
        healed > 0 ? `المستشفى رجّع ${arCount(healed, TROOP_FORMS)}.` : '',
      ].filter(Boolean);

  const payload = {
    kind: 'defense',
    targetName: name,
    win,
    attackPower: attackerPower,
    defensePower: defense,
    losses,
    lostTotal,
    loot: stolen,
    healed,
    lines,
  };
  db.prepare('INSERT INTO reports (account_id, ts, payload) VALUES (?, ?, ?)')
    .run(accountId, now, JSON.stringify(payload));

  const nextGap = (90 + (seed % 90)) * 60000; // 90 - 180 دقيقة
  db.prepare('UPDATE raid_clock SET next_at = ? WHERE account_id = ?').run(now + nextGap, accountId);
}

function hashString(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return hash;
}

// ---------- صندوق الأبطال ----------

function recruitPoolByRarity() {
  const pool = { A: [], S: [], SS: [], SSS: [] };
  for (const [key, def] of Object.entries(HERO_DEFS)) {
    if (pool[def.rarity]) pool[def.rarity].push(key);
  }
  return pool;
}

function recruitState(db, accountId) {
  const owned = heroKeysFor(db, accountId);
  const pool = recruitPoolByRarity();
  const cfg = CONFIG.economy.heroes;
  return {
    cost: cfg.recruitSilver,
    duplicateSilver: cfg.recruitDuplicateSilver,
    odds: cfg.recruitOdds,
    owned: owned.length,
    total: Object.keys(HERO_DEFS).length,
    missing: Object.values(pool).flat().filter((key) => !owned.includes(key)).length,
  };
}

function rollRarity() {
  const odds = CONFIG.economy.heroes.recruitOdds || { A: 55, S: 30, SS: 12, SSS: 3 };
  const total = Object.values(odds).reduce((sum, n) => sum + n, 0);
  let roll = Math.random() * total;
  for (const [rarity, weight] of Object.entries(odds)) {
    roll -= weight;
    if (roll <= 0) return rarity;
  }
  return 'A';
}

function recruitHero(db, accountId) {
  const now = Date.now();
  settle(db, accountId, now);
  const cfg = CONFIG.economy.heroes;
  const cost = cfg.recruitSilver;
  const city = getCity(db, accountId);
  if ((city.silver || 0) < cost) throw new GameError(`محتاج ${cost} فضة للسحبة وعندك ${Math.floor(city.silver || 0)}.`);
  db.prepare('UPDATE cities SET silver = silver - ? WHERE account_id = ?').run(cost, accountId);

  const owned = heroKeysFor(db, accountId);
  const pool = recruitPoolByRarity();
  // لو خلّص كل الأبطال، السحبة بترجّع مكرر
  let rarity = rollRarity();
  let candidates = (pool[rarity] || []).filter((key) => !owned.includes(key));
  if (!candidates.length) {
    const anyMissing = Object.entries(pool)
      .sort((a, b) => (a[0] === 'SSS' ? -1 : 0))
      .flatMap(([, keys]) => keys.filter((key) => !owned.includes(key)));
    if (anyMissing.length) {
      candidates = anyMissing;
      rarity = HERO_DEFS[anyMissing[0]].rarity;
    }
  }
  if (!candidates.length) {
    const dupKey = pool.A[0] || Object.keys(HERO_DEFS)[0];
    db.prepare('UPDATE cities SET silver = silver + ? WHERE account_id = ?').run(cfg.recruitDuplicateSilver, accountId);
    return {
      ok: true,
      duplicate: true,
      key: dupKey,
      name: HERO_DEFS[dupKey].name,
      rarity: HERO_DEFS[dupKey].rarity,
      refund: cfg.recruitDuplicateSilver,
      message: `مكرر: ${HERO_DEFS[dupKey].name}. رجّعنا لك ${cfg.recruitDuplicateSilver} فضة.`,
    };
  }
  const key = candidates[Math.floor(Math.random() * candidates.length)];
  const def = HERO_DEFS[key];
  db.prepare('INSERT INTO heroes (account_id, key, obtained_at) VALUES (?, ?, ?) ON CONFLICT(account_id, key) DO NOTHING')
    .run(accountId, key, now);
  return {
    ok: true,
    duplicate: false,
    key,
    name: def.name,
    rarity: def.rarity,
    unit: def.unit,
    desc: def.desc,
    message: `بطل جديد: ${def.name} (${def.rarity}).`,
  };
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

// ---------- إحصاءات اللاعب ----------

function statsFor(db, accountId) {
  const rows = db.prepare('SELECT payload FROM reports WHERE account_id = ?').all(accountId);
  const stats = {
    battles: 0,
    wins: 0,
    losses: 0,
    raids: 0,
    defenses: 0,
    loot: { gold: 0, food: 0, wood: 0 },
    biggestWin: 0,
  };
  for (const row of rows) {
    let payload;
    try {
      payload = JSON.parse(row.payload);
    } catch (err) {
      continue;
    }
    if (payload.kind === 'pvp' || payload.kind === 'defense' || payload.targetName) {
      stats.battles += 1;
      if (payload.win) stats.wins += 1;
      else stats.losses += 1;
    }
    if (payload.kind === 'pvp') stats.raids += 1;
    if (payload.kind === 'defense') stats.defenses += 1;
    if (payload.loot && payload.win !== false) {
      for (const res of ['gold', 'food', 'wood']) stats.loot[res] += Math.max(0, Number(payload.loot[res]) || 0);
      const total = ['gold', 'food', 'wood'].reduce((sum, res) => sum + (Number(payload.loot[res]) || 0), 0);
      if (payload.win && total > stats.biggestWin) stats.biggestWin = total;
    }
  }
  const account = getAccount(db, accountId);
  stats.days = account ? Math.max(1, Math.floor((Date.now() - account.created_at) / 86400000) + 1) : 1;
  return stats;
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
    const silver = Math.max(0, Math.floor(Number(resources.silver) || 0));
    db.prepare('UPDATE cities SET gold = gold + ?, food = food + ?, wood = wood + ?, silver = silver + ? WHERE account_id = ?')
      .run(gold, food, wood, silver, accountId);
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

function arCount(n, forms) {
  // forms: [واحد, اتنين, من ٣ لـ ١٠, ١١ وأكتر]
  const v = Math.max(0, Math.round(n || 0));
  if (v === 0) return `0 ${forms[3]}`;
  if (v === 1) return forms[0];
  if (v === 2) return forms[1];
  if (v <= 10) return `${v} ${forms[2]}`;
  return `${v.toLocaleString('en-US')} ${forms[3]}`;
}
const TROOP_FORMS = ['جندي واحد', 'جنديين', 'جنود', 'جندي'];
function fmtNum(n) {
  return Math.round(Number(n) || 0).toLocaleString('en-US');
}

module.exports = {
  arCount,
  fmtNum,
  TROOP_FORMS,
  BUILDINGS,
  TROOPS,
  TARGETS,
  huntTargets,
  campaignState,
  claimCampaignDay,
  claimCampaignFinish,
  COUNTERS,
  QUEST_DEFS,
  RESOURCES,
  RESOURCE_LABELS,
  MAX_LEVEL,
  SETTINGS_DEFAULTS,
  GameError,
  createAccount,
  inviterName,
  accountByToken,
  settle,
  getState,
  upgradeBuilding,
  trainTroops,
  speedUp,
  attack,
  previewAttack,
  claimQuest,
  claimStarter,
  claimEventGoal,
  claimAchievement,
  doSpin,
  spinState,
  achievementsState,
  eventGoalState,
  claimStarterFinish,
  chapterState,
  claimChapter,
  claimChapterFinish,
  starterState,
  claimStarterGift,
  upgradeHero,
  startResearch,
  craftTraps,
  researchRows,
  researchCost,
  researchSeconds,
  researchBonuses,
  vipLevelFor,
  addVipPoints,
  healSharePercent,
  powerScore,
  RESEARCH_TREES,
  heroRowsFor,
  heroBonusAtLevel,
  upgradeHeroSkill,
  recruitHero,
  statsFor,
  recruitState,
  heroSkillBonuses,
  heroSkillCost,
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
  playerDefensePower,
};
