#!/usr/bin/env node
'use strict';

// أداة إدارة سيوف السلاطين (من غير واجهة ويب).
//
//   node admin.js list                                  كل الحسابات
//   node admin.js config                                الإعدادات الحالية
//   node admin.js set daily_credit_dollars 60            تعديل إعداد
//   node admin.js requests                              طلبات الشحن المستنية
//   node admin.js credit acc_xxx --dollars 100 --note "دفع كاش"   شحن حساب + ملاحظة
//   node admin.js wallet acc_xxx                        سجل محفظة الحساب
//   node admin.js reset                                 تصفير اللعبة

const fs = require('fs');
const dbModule = require('./db');
const game = require('./game');

const args = process.argv.slice(2);
const cmd = args[0];

function flag(name, fallback = null) {
  const i = args.indexOf('--' + name);
  if (i === -1) return fallback;
  return args[i + 1] ?? fallback;
}

function num(name, fallback = 0) {
  return Number(flag(name, fallback)) || 0;
}

const db = dbModule.open();

try {
  run();
} catch (err) {
  console.error('خطأ:', err.message || err);
  process.exit(1);
}

function run() {
if (cmd === 'list') {
  const rows = db.prepare('SELECT id, name, dollars, hero_level, created_at FROM accounts ORDER BY created_at DESC').all();
  if (!rows.length) {
    console.log('مفيش حسابات لسه.');
  } else {
    console.log('ID'.padEnd(16), 'الاسم'.padEnd(18), 'دولار'.padEnd(8), 'قائد'.padEnd(6), 'تاريخ');
    for (const row of rows) {
      console.log(
        row.id.padEnd(16),
        String(row.name).padEnd(18),
        String(row.dollars).padEnd(8),
        String(row.hero_level).padEnd(6),
        new Date(row.created_at).toISOString()
      );
    }
  }
} else if (cmd === 'config') {
  const config = game.getConfig(db);
  console.log('===== اقتصاد اللعبة =====');
  console.log('رصيد البداية:            ', config.startDollars, 'دولار');
  console.log('مكافأة ترقية القلعة:      ', config.castleRewardDollars, 'دولار');
  console.log('الرصيد اليومي:           ', config.dailyCreditDollars, 'دولار');
  console.log('مكافأة حدث اليوم:         ', config.eventRewardDollars, 'دولار');
  console.log('مكافآت المهام:');
  for (const [key, reward] of Object.entries(config.questRewards)) {
    const resources = Object.entries(reward)
      .filter(([k]) => k !== 'dollars')
      .map(([k, v]) => `${v} ${game.RESOURCE_LABELS[k] || k}`)
      .join(' + ');
    console.log(`  ${key.padEnd(7)} ${String(reward.dollars).padStart(4)} دولار  ${resources}`);
  }
  console.log('محطات القلعة:', JSON.stringify(config.castleMilestones));
  console.log('واتساب صاحب اللعبة:      ', config.supportWhatsapp);
  console.log('');
  console.log('مفاتيح التعديل:', config.settingsKeys.join(' | '));
  console.log('مثال: node admin.js set daily_credit_dollars 60');
  console.log('ملاحظة: باقي أرقام الاقتصاد (تكاليف/أوقات/أحداث) في config.js');
} else if (cmd === 'set') {
  const key = args[1];
  const value = args[2];
  if (!key || value === undefined) {
    console.error('الصيغة: node admin.js set <key> <value>');
    process.exit(1);
  }
  game.setSetting(db, key, value);
  console.log('تم.', game.getConfig(db));
} else if (cmd === 'requests') {
  const rows = game.listTopupRequests(db, flag('status', 'pending'));
  if (!rows.length) {
    console.log('مفيش طلبات شحن مستنية.');
  } else {
    for (const row of rows) {
      const when = new Date(row.ts).toLocaleString('ar-EG');
      console.log(`#${row.id}  ${row.account_id}  (${row.account_name || '—'})  ${when}`);
      console.log(`   المبلغ المطلوب: ${row.amount_hint || '—'}  |  ملاحظة اللاعب: ${row.note || '—'}`);
    }
  }
} else if (cmd === 'credit') {
  const accountId = args[1];
  if (!accountId) {
    console.error('الصيغة: node admin.js credit acc_xxxx --dollars 100 --note "دفع كاش"');
    process.exit(1);
  }
  const result = game.grantCurrency(db, accountId, num('dollars'), {
    gold: num('gold'),
    food: num('food'),
    wood: num('wood'),
  }, flag('note', 'شحن من الإدارة'));
  console.log('تم. الحساب', result.accountId, 'بقى عنده', result.dollars, 'دولار.');
} else if (cmd === 'wallet') {
  const accountId = args[1];
  if (!accountId) {
    console.error('الصيغة: node admin.js wallet acc_xxxx');
    process.exit(1);
  }
  const rows = db.prepare('SELECT ts, amount, source, note FROM wallet_log WHERE account_id = ? ORDER BY ts DESC LIMIT 30')
    .all(accountId);
  if (!rows.length) {
    console.log('مفيش حركات على المحفظة.');
  } else {
    for (const row of rows) {
      console.log(new Date(row.ts).toLocaleString('ar-EG'), '|', String(row.amount).padStart(6), '|', row.source.padEnd(7), '|', row.note || '');
    }
  }
} else if (cmd === 'reset') {
  db.close();
  const dbPath = dbModule.DB_PATH;
  for (const suffix of ['', '-wal', '-shm']) {
    const file = dbPath + suffix;
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
  console.log('تم تصفير اللعبة. امسحنا', dbPath);
} else {
  console.log('الأوامر: list | config | set <key> <value> | requests | credit <accountId> --dollars N --note "..." | wallet <accountId> | reset');
}
}
