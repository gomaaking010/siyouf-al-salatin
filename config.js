'use strict';

// ===== سيوف السلاطين — ملف الاقتصاد =====
// كل أرقام الاقتصاد والمكافآت في الملف ده. أي رقم عايز تغيّره، غيّره هنا.
// أرقام المكافآت الأساسية كمان بتتعدل من أداة الإدارة من غير ما تلمس الكود:
//   node admin.js config
//   node admin.js set daily_credit_dollars 60

const num = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const ECONOMY = {
  // رصيد البداية لأي حساب جديد
  startDollars: num(process.env.GAME_START_DOLLARS, 20),

  // كل مرة القلعة تطلع مستوى: الرصيد ده بيتضاف أوتوماتيك
  castleLevelRewardDollars: num(process.env.GAME_CASTLE_REWARD, 10),

  // رصيد يومي لكل لاعب، بيتجدّد مع أول دخول في اليوم
  dailyCreditDollars: num(process.env.GAME_DAILY_CREDIT, 40),

  // مكافأة حدث اليوم لما اللاعب يعمل فعل الحدث أول مرة في اليوم
  eventRewardDollars: num(process.env.GAME_EVENT_REWARD, 60),

  // مكافآت المهام اليومية
  questRewards: {
    build: { dollars: 20, gold: 800 },
    train: { dollars: 25, food: 900 },
    battle: { dollars: 30, wood: 900 },
  },

  // هدية البداية: بتتاخد مرة واحدة لكل حساب أول ما اللاعب يدخل
  starterGift: {
    heroes: ['hero_archer_sss', 'hero_infantry_sss'],
    resources: {
      gold: 100000,
      food: 50000000,
      wood: 50000000,
      iron: 20000000,
      silver: 10000000,
    },
  },

  // مكافآت محطات القلعة: لما القلعة توصل المستوى ده، اللاعب بياخد الحزمة دي
  castleMilestones: {
    3: { dollars: 100, gold: 2500 },
    5: { dollars: 200, gold: 6000 },
    7: { dollars: 350, gold: 12000 },
    10: { dollars: 600, gold: 25000 },
  },
};

// أحداث يومية بتلف بالتبادل كل يوم
const EVENTS = [
  {
    key: 'loot',
    title: 'يوم الغنائم',
    desc: 'غنيمة المعارك +٥٠٪ النهارده.',
    effect: 'loot',
    lootMultiplier: 1.5,
    action: 'battle',
    actionLabel: 'اكسب معركة واحدة',
  },
  {
    key: 'build',
    title: 'يوم البناء',
    desc: 'وقت ترقية المباني -٣٥٪ النهارده.',
    effect: 'build',
    buildTimeMultiplier: 0.65,
    action: 'build',
    actionLabel: 'رقّي أي مبنى',
  },
  {
    key: 'train',
    title: 'يوم التدريب',
    desc: 'وقت تدريب الجنود -٣٥٪ النهارده.',
    effect: 'train',
    trainTimeMultiplier: 0.65,
    action: 'train',
    actionLabel: 'درّب أي دفعة جنود',
  },
];

module.exports = {
  support: {
    whatsapp: process.env.GAME_SUPPORT_WHATSAPP || '+966544559380',
  },
  economy: ECONOMY,
  events: EVENTS,
};
