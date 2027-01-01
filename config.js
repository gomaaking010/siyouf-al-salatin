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
    build: { dollars: 20, gold: 800, silver: 200 },
    train: { dollars: 25, food: 900, silver: 300 },
    battle: { dollars: 30, wood: 900, silver: 500 },
  },

  // باقات الشحن (الأسعار نص للعرض — الشحن يدوي من صاحب اللعبة)
  topupPacks: [
    { key: 'small', label: 'باقة صغيرة', priceLabel: '10 ريال', dollars: 500, bonus: { gold: 20000, food: 2000000 } },
    { key: 'medium', label: 'باقة وسط', priceLabel: '30 ريال', dollars: 1800, bonus: { gold: 60000, food: 6000000, wood: 6000000 } },
    { key: 'large', label: 'باقة كبيرة', priceLabel: '70 ريال', dollars: 5000, bonus: { gold: 200000, food: 20000000, wood: 20000000, iron: 8000000, silver: 4000000 } },
  ],

  // هدية البداية: بتتاخد مرة واحدة لكل حساب أول ما اللاعب يدخل
  starterGift: {
    heroes: ['hero_archer_sss', 'hero_infantry_sss'],
    resources: {
      gold: 12000,
      food: 15000,
      wood: 15000,
      iron: 5000,
      // 1,500 كانت أقل من سعر أول سحب بطل (2,500) — اللاعب الجديد كان بيشوف الصندوق مقفول من أول دقيقة
      silver: 2600,
    },
  },

  // خريطة العالم
  map: {
    width: 10,
    height: 10,
    travelSecondsPerTile: 12,
    fieldOutputPerHour: 250,
  },

  // القتال بين اللاعبين
  pvp: {
    newPlayerShieldHours: 24,
    lootPercent: 0.25,
    carryPerTroop: 40,
    scoutSeconds: 18,
    defenseBonusPerCastleLevel: 0.08,
  },

  // التحالفات
  alliance: {
    createCostDollars: 500,
    maxMembers: 30,
    helpPercent: 0.06,
    minHelpSeconds: 5,
    chatLimit: 50,
    // ميزة صغيرة لكل عضو: دفاع أقوى 5%
    defenseBonus: 0.05,
  },

  // ترقية الأبطال
  heroes: {
    upgradeSilverBase: 700,
    upgradeSilverFactor: 1.6,
    maxLevel: 30,
    bonusPerLevel: 0.02,
    xpPerBattle: 40,
    skillMaxLevel: 5,
    recruitSilver: 2500,
    recruitDuplicateSilver: 400,
    recruitOdds: { A: 55, S: 30, SS: 12, SSS: 3 },
    skillSilverBase: 400,
    skillSilverFactor: 1.75,
  },

  // الدفاعات
  defense: {
    wallBonusPerLevel: 0.08,
    towerPowerPerLevel: 60,
    trapPower: 8,
    trapCost: { wood: 40, iron: 15 },
    trapMax: 200,
    hospitalHealPercentPerLevel: 0.06,
    hospitalHealMax: 0.5,
  },

  // البحث العلمي
  research: {
    secondsBase: 60,
    secondsFactor: 1.35,
    costFactor: 1.55,
    maxLevel: 10,
    trees: {
      economy: { name: 'الاقتصاد', desc: 'إنتاج الموارد +5% لكل مستوى.', perLevel: 0.05, effect: 'production', icon: 'icon-gold' },
      military: { name: 'التسليح', desc: 'قوة الهجوم +5% لكل مستوى.', perLevel: 0.05, effect: 'attack', icon: 'icon-sword' },
      defense: { name: 'التحصين', desc: 'دفاع المدينة +6% لكل مستوى.', perLevel: 0.06, effect: 'defense', icon: 'icon-shield' },
      logistics: { name: 'اللوجستيات', desc: 'سرعة التدريب +4% وسعة المخزن +8% لكل مستوى.', perLevel: 0.04, effect: 'logistics', icon: 'icon-warehouse' },
      masonry: {
        name: 'البناء',
        desc: 'وقت الترقية -4% لكل مستوى.',
        perLevel: 0.04,
        effect: 'build',
        icon: 'icon-castle',
        requires: { key: 'economy', level: 2 },
      },
      plunder: {
        name: 'السلب',
        desc: 'غنيمة المعارك +5% لكل مستوى.',
        perLevel: 0.05,
        effect: 'loot',
        icon: 'icon-gem',
        requires: { key: 'military', level: 2 },
      },
      drill: {
        name: 'التدريب المكثف',
        desc: 'سرعة التدريب +5% لكل مستوى.',
        perLevel: 0.05,
        effect: 'drill',
        icon: 'icon-infantry',
        requires: { key: 'logistics', level: 2 },
      },
      granary: {
        name: 'الصوامع',
        desc: 'سعة المخزن +10% لكل مستوى.',
        perLevel: 0.1,
        effect: 'storage',
        icon: 'icon-warehouse',
        requires: { key: 'economy', level: 3 },
      },
      siege: {
        name: 'الحصار',
        desc: 'قوة الهجوم +4% لكل مستوى.',
        perLevel: 0.04,
        effect: 'attack',
        icon: 'icon-sword',
        requires: { key: 'military', level: 4 },
      },
      ramparts: {
        name: 'الأسوار',
        desc: 'دفاع المدينة +5% لكل مستوى.',
        perLevel: 0.05,
        effect: 'defense',
        icon: 'icon-shield',
        requires: { key: 'defense', level: 4 },
      },
    },
  },

  // الرتبة وVIP
  rank: {
    pointsPerBuildingLevel: 40,
    pointsPerResearchLevel: 120,
    pointsPerTrap: 5,
    leaderboardSize: 20,
  },
  vip: {
    pointsPerBattleWin: 12,
    pointsPerBuild: 6,
    pointsPerTraining: 4,
    levels: [0, 100, 260, 520, 900, 1400, 2000, 2800, 3800, 5000],
    productionPerLevel: 0.03,
    attackPerLevel: 0.02,
  },

  // حروب التحالفات
  allianceWar: {
    declareCostDollars: 800,
    durationHours: 48,
    pointsPerWin: 10,
    pointsPerLoss: 2,
    winnerRewardDollars: 300,
    contributionDollarPerPoint: 2,
    contributionCapDollars: 200,
    supportLimitTroops: 300,
  },

  // مكافآت محطات القلعة: لما القلعة توصل المستوى ده، اللاعب بياخد الحزمة دي
  castleMilestones: {
    3: { dollars: 100, gold: 2500 },
    5: { dollars: 200, gold: 6000 },
    7: { dollars: 350, gold: 12000 },
    10: { dollars: 600, gold: 25000 },
  },
};

// سلسلة مهام أول اللعب — بتفضل ظاهرة لحد ما تخلص كلها
const STARTER_QUESTS = [
  { key: 's-build', title: 'رقّي مبنى مرة', hint: 'دوس على أي مبنى في المدينة ورقّيه.', target: 1, reward: { gold: 800, wood: 400 } },
  { key: 's-train', title: 'درّب 10 جنود', hint: 'الثكنة ← اختار الجنود ودرّبهم.', target: 10, reward: { food: 600, gold: 400 } },
  { key: 's-research', title: 'ابدأ بحث', hint: 'المزيد ← البحث ← الاقتصاد ← ابدأ بحث.', target: 1, reward: { gold: 1000 } },
  { key: 's-traps', title: 'اصنع فخاخ', hint: 'المزيد ← الدفاعات ← اصنع 5 فخاخ.', target: 5, reward: { gold: 600, wood: 600 } },
  { key: 's-battle', title: 'اكسب أول معركة', hint: 'الخريطة ← اهجم على معسكر ضعيف.', target: 1, reward: { gold: 1500, food: 800 } },
];
// مكافأة إتمام السلسلة كلها
const STARTER_FINISH = { dollars: 10, gold: 5000, food: 3000, wood: 3000 };

// الفصل الجاي — أهداف بعد خط البداية، بتتحسب من حالة المملكة نفسها (مش محتاجة عدّاد جديد)
const CHAPTER_TWO = [
  { key: 'c-castle', title: 'قلعتك توصل مستوى 3', hint: 'دوس على القلعة في المدينة ورقّيها — بتفتح مباني وحدود أعلى.', metric: 'castle', target: 3, reward: { gold: 2000, wood: 1200 } },
  { key: 'c-army', title: 'جيشك يوصل 120 جندي', hint: 'الثكنة ← درّب مشاة ورماة وفرسان.', metric: 'army', target: 120, reward: { food: 2000, gold: 1500 } },
  { key: 'c-wins', title: 'اكسب 5 معارك', hint: 'المعارك ← «ابحث عن هدف» ← اهجم. المعسكرات أرخص هدف في الأول.', metric: 'wins', target: 5, reward: { gold: 2500 } },
  { key: 'c-alliance', title: 'انضم لتحالف', hint: 'تبويب التحالف ← اختار تحالف مناسب وانضم.', metric: 'alliance', target: 1, reward: { gold: 1500, food: 1000 } },
  { key: 'c-boss', title: 'اقتل زعيم الصحراء', hint: 'المعارك ← آخر الأهداف «زعيم الصحراء». محتاج جيش وأبحاث قبل ما تقرب منه.', metric: 'boss', target: 1, reward: { dollars: 10, gold: 5000 } },
];
const CHAPTER_TWO_FINISH = { dollars: 15, gold: 6000, food: 4000, wood: 4000 };

// أوسمة دائمة على مستوى الحساب (مش يومية)
const ACHIEVEMENTS = [
  { key: 'a-first-blood', title: 'أول دم', desc: 'اكسب أول معركة ليك.', stat: 'battles', target: 1, icon: 'icon-sword', reward: { dollars: 5 } },
  { key: 'a-warrior', title: 'سيف لا يهدأ', desc: 'اكسب 10 معارك.', stat: 'battles', target: 10, icon: 'icon-sword', reward: { dollars: 25 } },
  { key: 'a-builder', title: 'باني المملكة', desc: 'وصّل القلعة للمستوى 3.', stat: 'castle', target: 3, icon: 'icon-castle', reward: { dollars: 15, gold: 4000 } },
  { key: 'a-scholar', title: 'عالم البلاط', desc: 'افتح 5 مستويات بحث.', stat: 'research', target: 5, icon: 'icon-scroll', reward: { dollars: 15, gold: 3000 } },
  { key: 'a-army', title: 'جيش جرار', desc: 'جمّع 100 جندي في الثكنة.', stat: 'army', target: 100, icon: 'icon-barracks', reward: { dollars: 15, food: 5000 } },
  { key: 'a-heroes', title: 'حلقة الأبطال', desc: 'اجمع 3 أبطال.', stat: 'heroes', target: 3, icon: 'icon-flag', reward: { dollars: 20 } },
  // 100 فخ كانت أطول وسام في اللعبة وأقلهم مكافأة — نزّلنا الهدف ورفعنا المكافأة
  { key: 'a-fortress', title: 'قلعة من حديد', desc: 'انشر 60 فخ حول مدينتك.', stat: 'traps', target: 60, icon: 'icon-shield', reward: { dollars: 20, wood: 5000 } },
  { key: 'a-alliance', title: 'يد واحدة', desc: 'انضم لتحالف.', stat: 'alliance', target: 1, icon: 'icon-alliance', reward: { dollars: 20 } },
  { key: 'a-power', title: 'هيبة السلطان', desc: 'خلّي قوة مملكتك توصل 5,000.', stat: 'power', target: 5000, icon: 'icon-gem', reward: { dollars: 30 } },
  { key: 'a-loyal', title: 'وفيّ للعرش', desc: 'العب 3 أيام.', stat: 'days', target: 3, icon: 'icon-scroll', reward: { dollars: 20 } },
];

// عجلة الحظ اليومية — دورة واحدة كل يوم
const SPIN_PRIZES = [
  { key: 'g-small', label: 'ذهب', weight: 30, reward: { gold: 1500 } },
  { key: 'f-small', label: 'طعام', weight: 25, reward: { food: 2000 } },
  { key: 'w-small', label: 'خشب', weight: 20, reward: { wood: 2000 } },
  { key: 'mix', label: 'موارد مختلطة', weight: 15, reward: { gold: 2500, food: 2500, wood: 2500 } },
  { key: 'gems-1', label: 'دولار', weight: 8, reward: { dollars: 3 } },
  { key: 'gems-5', label: 'دولار كبير', weight: 2, reward: { dollars: 10 } },
];

// أحداث يومية بتلف بالتبادل كل يوم
const EVENTS = [
  {
    key: 'loot',
    title: 'يوم الغنائم',
    desc: 'غنيمة المعارك بتزيد 50% النهارده.',
    effect: 'loot',
    lootMultiplier: 1.5,
    action: 'battle',
    actionLabel: 'اكسب معركة واحدة',
    goalTarget: 3,
    goalReward: 20,
  },
  {
    key: 'build',
    title: 'يوم البناء',
    desc: 'ترقية المباني أرخص 35% النهارده.',
    effect: 'build',
    buildTimeMultiplier: 0.65,
    action: 'build',
    actionLabel: 'رقّي أي مبنى',
    goalTarget: 3,
    goalReward: 20,
  },
  {
    key: 'harvest',
    title: 'يوم الحصاد',
    desc: 'إنتاج الطعام بيزيد 50% النهارده.',
    effect: 'harvest',
    productionMultipliers: { food: 1.5 },
    action: 'train',
    actionLabel: 'درّب أي دفعة جنود',
    goalTarget: 2,
    goalReward: 20,
  },
  {
    key: 'research',
    title: 'يوم البحث',
    desc: 'البحث أسرع 35% النهارده.',
    effect: 'research',
    researchTimeMultiplier: 0.65,
    action: 'research',
    actionLabel: 'ابدأ بحث',
    goalTarget: 3,
    goalReward: 20,
  },
  {
    key: 'defense',
    title: 'يوم التحصين',
    desc: 'دفاع مدينتك بيزيد 25% النهارده ضد هجمات اللاعبين.',
    effect: 'defense',
    defenseMultiplier: 1.25,
    action: 'build',
    actionLabel: 'رقّي أي مبنى',
    goalTarget: 3,
    goalReward: 15,
  },
  {
    key: 'market',
    title: 'يوم السوق',
    desc: 'إنتاج الذهب والفضة +40% النهارده.',
    effect: 'harvest',
    productionMultipliers: { gold: 1.4, silver: 1.4 },
    action: 'battle',
    actionLabel: 'اكسب معركة واحدة',
    goalTarget: 2,
    goalReward: 20,
  },
  {
    key: 'siege',
    title: 'يوم الحصار',
    desc: 'وقت البناء -25% ووقت البحث -25% النهارده.',
    effect: 'build',
    buildTimeMultiplier: 0.75,
    researchTimeMultiplier: 0.75,
    action: 'build',
    actionLabel: 'رقّي أي مبنى',
    goalTarget: 3,
    goalReward: 20,
  },
  {
    key: 'plunder',
    title: 'يوم السلب',
    desc: 'غنيمة المعارك +75% النهارده.',
    effect: 'loot',
    lootMultiplier: 1.75,
    action: 'battle',
    actionLabel: 'اكسب معركة واحدة',
    goalTarget: 3,
    goalReward: 20,
  },
  {
    key: 'train',
    title: 'يوم التدريب',
    desc: 'وقت تدريب الجنود -35% النهارده.',
    effect: 'train',
    trainTimeMultiplier: 0.65,
    action: 'train',
    actionLabel: 'درّب أي دفعة جنود',
    goalTarget: 3,
    goalReward: 20,
  },
];

// حدث الحملة: 3 أيام متتالية بتتكرر، هدف يومي + مكافأة ختامية لو شارك يومين
const CAMPAIGN_EVENT = {
  key: 'sand-campaign',
  title: 'حملة الصحراء',
  desc: 'كل يوم اهجم 3 هجمات واقبض مكافأة اليوم. شارك يومين من التلاتة وخد مكافأة الحملة كاملة.',
  days: 3,
  action: 'battle',
  actionLabel: 'اهجم 3 هجمات في اليوم',
  dailyTarget: 3,
  dailyReward: { dollars: 5, gold: 3000 },
  finishDays: 2,
  finishReward: { dollars: 20, gold: 12000, food: 8000, wood: 6000 },
};

// تحالفات جاهزة عشان اللاعب الجديد يلاقي حاجة ينضم لها من أول يوم
// أسماء من غير أي كلمة بتتقاطع مع أنماط تنضيف حسابات الفحص
const SEED_ALLIANCES = [
  { tag: 'FAJR', name: 'أنصار الفجر', members: ['أنصار الفجر', 'نجم الفجر', 'ظل الفجر', 'سيف الفجر'] },
  { tag: 'SHRQ', name: 'تجار الشرق', members: ['تجار الشرق', 'نديم الشرق', 'دليل الشرق'] },
  { tag: 'SHRH', name: 'سلطان الصحراء', members: ['سلطان الصحراء', 'عقيد الصحراء', 'راصد الصحراء'] },
];

module.exports = {
  economy: ECONOMY,
  seedAlliances: SEED_ALLIANCES,
  events: EVENTS,
  campaignEvent: CAMPAIGN_EVENT,
  starterQuests: STARTER_QUESTS,
  achievements: ACHIEVEMENTS,
  spinPrizes: SPIN_PRIZES,
  starterFinish: STARTER_FINISH,
  chapterTwo: CHAPTER_TWO,
  chapterTwoFinish: CHAPTER_TWO_FINISH,
};
