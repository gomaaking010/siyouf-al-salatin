'use strict';

// اختبار سريع للتأكد إن كل حاجة شغالة من غير ما تفتح متصفح.
// شغّله بـ: node smoke-test.js

const fs = require('fs');
const path = require('path');

const TEST_DB = path.join('/tmp', 'swords-smoke-' + Date.now() + '.db');
process.env.GAME_DB = TEST_DB;
process.env.PORT = process.env.SMOKE_PORT || '4999';
process.env.ADMIN_TOKEN = 'smoke-admin';

const BASE = 'http://127.0.0.1:' + process.env.PORT;
let failures = 0;

function check(label, condition, extra) {
  if (condition) {
    console.log('  ✓ ' + label);
  } else {
    failures++;
    console.log('  ✗ ' + label + (extra ? ' → ' + JSON.stringify(extra) : ''));
  }
}

async function call(pathname, { method = 'GET', body, token, headers = {} } = {}) {
  const res = await fetch(BASE + pathname, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(BASE + '/api/health');
      if (res.ok) return;
    } catch (err) {
      /* لسه بيقوم */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('السيرفر مقامش');
}

const state = async (token) => {
  const res = await call('/api/state', { token });
  if (!res.data || !res.data.state) throw new Error('state failed: ' + JSON.stringify(res));
  return res.data.state;
};
const findJob = (s, kind) => s.jobs.find((j) => j.kind === kind);

(async () => {
  const server = require('./server.js');
  await waitForServer();
  console.log('\nسيوف السلاطين — اختبار سريع\n');

  const reg = await call('/api/register', { method: 'POST', body: { name: 'إمارة الاختبار' } });
  check('تسجيل حساب جديد', reg.status === 200 && !!reg.data.token, reg.data);
  const token = reg.data.token;

  let s = await state(token);
  check('الموارد الابتدائية', s.city.gold === 1500 && s.city.food === 1200 && s.city.wood === 900 && s.city.iron === 0, s.city);
  check('١١ مبنى بمستوى ١', s.buildings.length === 11 && s.buildings.every((b) => b.level === 1), s.buildings.length);
  check('٥ موارد', ['gold', 'food', 'wood', 'iron', 'silver'].every((r) => typeof s.city[r] === 'number'), s.city);
  check('هدية البداية لسه ما اتاخدتش', s.starter.claimed === false, s.starter.claimed);
  check('بطلين SSS في الهدية', s.starter.heroesAvailable.length === 2 && s.starter.heroesAvailable.every((h) => h.rarity === 'SSS'), s.starter.heroesAvailable);
  check('جيش ابتدائي ٣٠ جندي', s.army.total === 30, s.army);
  check('المحفظة فيها ٢٠ دولار', s.account.dollars === 20, s.account.dollars);
  check('٣ مهام يومية', s.quests.length === 3);
  check('مكافأة القلعة في الإعدادات', s.config.castleRewardDollars === 10, s.rewards);

  // ---- هدية البداية ----
  const gift = await call('/api/gift/claim', { method: 'POST', token, body: {} });
  check('استلام هدية البداية', gift.status === 200, gift.data);
  s = gift.data.state;
  check('١٢ ألف ذهب في الهدية', s.city.gold >= 12000, s.city.gold);
  check('١٥ ألف طعام', s.city.food >= 15000, s.city.food);
  check('٥ آلاف حديد في الهدية', s.city.iron >= 5000, s.city.iron);
  check('فضة البداية أقل من سحب بطل', s.city.silver >= 1500 && s.city.silver < 2500, s.city.silver);
  check('البطلين اتضافوا', s.heroes.length === 2, s.heroes);
  check('قوة الجيش زادت بالأبطال', s.army.power > 342, s.army.power);
  const giftAgain = await call('/api/gift/claim', { method: 'POST', token, body: {} });
  check('الهدية مرة واحدة بس', giftAgain.status === 400, giftAgain.data);

  // القلعة هي السقف
  const gated = await call('/api/build', { method: 'POST', token, body: { key: 'farm' } });
  check('المباني مقفولة لحد ما القلعة تطلع', gated.status === 400 && /القلعة/.test(gated.data.error), gated.data);

  const castleJob = await call('/api/build', { method: 'POST', token, body: { key: 'castle' } });
  check('ترقية القلعة بدأت', castleJob.status === 200 && castleJob.data.state.jobs.length === 1, castleJob.data);
  const gemsBefore = castleJob.data.state.account.dollars;
  const castleDone = await call('/api/speedup', { method: 'POST', token, body: { jobId: findJob(castleJob.data.state, 'building').id } });
  s = castleDone.data.state;
  const castle = s.buildings.find((b) => b.key === 'castle');
  check('القلعة بقت مستوى ٢', castle.level === 2, castle);
  check('مكافأة القلعة ١٠ دولار اتضافت', s.account.dollars === gemsBefore - 2 + 10, { dollars: s.account.dollars, gemsBefore });

  const farmJob = await call('/api/build', { method: 'POST', token, body: { key: 'farm' } });
  check('المزرعة اتفتحت بعد القلعة', farmJob.status === 200, farmJob.data);
  const farmDone = await call('/api/speedup', { method: 'POST', token, body: { jobId: findJob(farmJob.data.state, 'building').id } });
  check('المزرعة بقت مستوى ٢', farmDone.data.state.buildings.find((b) => b.key === 'farm').level === 2);

  const train = await call('/api/train', { method: 'POST', token, body: { key: 'infantry', count: 5 } });
  check('بدء تدريب ٥ مشاة', train.status === 200, train.data);
  const trainDone = await call('/api/speedup', { method: 'POST', token, body: { jobId: findJob(train.data.state, 'troops').id } });
  check('الجنود اتضافوا بعد التدريب', trainDone.data.state.troops.find((t) => t.key === 'infantry').count === 29);

  s = await state(token);
  const camp = s.targets.find((t) => t.id === 'camp-1');
  check('الرماة عندهم أفضلية على معسكر المشاة', camp.advantage === 'رماة', camp);
  check('قوة الهجوم ضد الهدف محسوبة بالتفوق', camp.yourPower > s.army.power, { vs: camp.yourPower, base: s.army.power });

  const battle = await call('/api/battle', { method: 'POST', token, body: { targetId: 'camp-1' } });
  check('معركة اتنفذت', battle.status === 200 && !!battle.data.report, battle.data);
  check('معسكر ١ انتصار متوقع', battle.data.report.win === true, battle.data.report);
  check('الغنيمة اتضافت', battle.data.report.loot.gold > 0, battle.data.report.loot);
  check('القائد خد خبرة', battle.data.report.xpGain > 0 && battle.data.state.hero.xp > 0, battle.data.state.hero);
  check('التقرير محفوظ', battle.data.state.reports.length === 1);

  const weak = await call('/api/battle', { method: 'POST', token, body: { targetId: 'camp-5' } });
  check('جيش الغزاة صعب (خسارة)', weak.data.report.win === false, weak.data.report && weak.data.report.win);

  s = await state(token);
  const battleQuest = s.quests.find((q) => q.key === 'battle');
  check('مهمة المعركة اكتملت', battleQuest.done === true, battleQuest);
  const gemsBeforeClaim = s.account.dollars;
  const claim = await call('/api/quest/claim', { method: 'POST', token, body: { key: 'battle' } });
  check('استلام مكافأة المهمة', claim.status === 200 && claim.data.state.account.dollars === gemsBeforeClaim + 30, claim.data.state.account.dollars);
  const claimAgain = await call('/api/quest/claim', { method: 'POST', token, body: { key: 'battle' } });
  check('مش ممكن تستلم نفس المهمة مرتين', claimAgain.status === 400, claimAgain.data);

  const badTarget = await call('/api/battle', { method: 'POST', token, body: { targetId: 'nope' } });
  check('هدف غير موجود يرجّع خطأ عربي', badTarget.status === 400 && /مش موجود/.test(badTarget.data.error), badTarget.data);

  const noAuth = await call('/api/state');
  check('من غير توكن مرفوض', noAuth.status === 400, noAuth.data);

  const grantNoToken = await call('/api/admin/grant', { method: 'POST', body: { accountId: reg.data.accountId, dollars: 100 } });
  check('منح دولار من غير توكن إدارة مرفوض', grantNoToken.status === 403);

  const grant = await call('/api/admin/grant', {
    method: 'POST',
    headers: { 'x-admin-token': 'smoke-admin' },
    body: { accountId: reg.data.accountId, dollars: 250 },
  });
  check('منح ٢٥٠ دولار بالإدارة', grant.status === 200, grant.data);
  s = await state(token);
  check('الدولار ظهرت في المحفظة', s.account.dollars >= 250, s.account.dollars);

  // ---- الرصيد اليومي ----
  s = await state(token);
  check('الرصيد اليومي ٤٠ في الإعدادات', s.config.dailyCreditDollars === 40, s.config);
  check('حساب جديد استلم رصيد النهارده', s.daily.claimedToday === true, s.daily);

  const beforeDaily = (await state(token)).account.dollars;
  const raw = require('./db').open(TEST_DB);
  raw.prepare("UPDATE accounts SET last_daily_day = '2000-01-01' WHERE id = ?").run(reg.data.accountId);
  s = await state(token);
  check('الرصيد اليومي بيتضاف لوحده مع يوم جديد', s.account.dollars === beforeDaily + 40, { before: beforeDaily, after: s.account.dollars });
  const logRow = raw.prepare("SELECT amount, source FROM wallet_log WHERE account_id = ? AND source = 'daily'").get(reg.data.accountId);
  check('الرصيد اليومي مسجّل في سجل المحفظة', !!logRow && logRow.amount === 40, logRow);

  // ---- لوحة الإدارة: باسورد أول مرة بدل التوكن ----
  const st0 = await call('/api/admin/status');
  check('حالة الإدارة بتقول مش متظبطة في الأول', st0.data.ok && st0.data.configured === false, st0.data);
  const shortPw = await call('/api/admin/setup', { method: 'POST', body: { password: '123' } });
  check('باسورد قصير بيترفض', shortPw.status === 400 && shortPw.data.ok === false, shortPw.data);
  const noSession = await call('/api/admin/accounts');
  check('الحسابات مقفولة من غير جلسة', noSession.status === 403, noSession.data);
  const setup = await call('/api/admin/setup', { method: 'POST', body: { password: 'smoke-pass-1' } });
  check('أول تظبيط بيرجّع جلسة', setup.data.ok === true && typeof setup.data.token === 'string' && setup.data.token.length > 20, setup.data);
  const sess = setup.data.token;
  const withSession = await call('/api/admin/accounts', { headers: { authorization: 'Bearer ' + sess } });
  check('الجلسة بتفتح الحسابات', withSession.status === 200 && Array.isArray(withSession.data.accounts), withSession.data);
  const dupSetup = await call('/api/admin/setup', { method: 'POST', body: { password: 'another-pass' } });
  check('التظبيط التاني بيترفض', dupSetup.data.ok === false, dupSetup.data);
  const loginBad = await call('/api/admin/login', { method: 'POST', body: { password: 'wrong-pass' } });
  check('دخول بباسورد غلط بيترفض', loginBad.data.ok === false, loginBad.data);
  const loginOk = await call('/api/admin/login', { method: 'POST', body: { password: 'smoke-pass-1' } });
  check('دخول بالباسورد الصح بيشتغل', loginOk.data.ok === true && !!loginOk.data.token, loginOk.data);
  let throttleHit = false;
  for (let i = 0; i < 12; i += 1) {
    const attempt = await call('/api/admin/login', { method: 'POST', body: { password: 'wrong-' + i } });
    if (attempt.status === 429) { throttleHit = true; break; }
  }
  check('محاولات الدخول الكتير بتتقفل بـ 429', throttleHit, { throttleHit });
  await call('/api/admin/logout', { method: 'POST', headers: { authorization: 'Bearer ' + sess } });
  const afterLogout = await call('/api/admin/accounts', { headers: { authorization: 'Bearer ' + sess } });
  check('الخروج بيقفل الجلسة', afterLogout.status === 403, afterLogout.data);
  const resetNoAuth = await call('/api/admin/reset', { method: 'POST' });
  check('إلغاء التظبيط محتاج توكن السيرفر', resetNoAuth.status === 403, resetNoAuth.data);
  const resetOk = await call('/api/admin/reset', { method: 'POST', headers: { 'x-admin-token': 'smoke-admin' } });
  check('إلغاء التظبيط بيرجّع حالة أول مرة', resetOk.data.ok === true && (await call('/api/admin/status')).data.configured === false, resetOk.data);

  // ---- إعدادات الإدارة ----
  const adminCfg = await call('/api/admin/config', { headers: { 'x-admin-token': 'smoke-admin' } });
  check('الإدارة تقرأ الإعدادات', adminCfg.status === 200 && adminCfg.data.config.castleRewardDollars === 10, adminCfg.data);
  check('مفيش رقم دعم في إعدادات اللعبة', !('supportWhatsapp' in adminCfg.data.config), adminCfg.data.config);
  const setCfg = await call('/api/admin/config', {
    method: 'POST',
    headers: { 'x-admin-token': 'smoke-admin' },
    body: { key: 'daily_credit_dollars', value: '60' },
  });
  check('تعديل الرصيد اليومي من الإدارة', setCfg.data.config.dailyCreditDollars === 60, setCfg.data.config);

  // ---- الشحن ----
  s = await state(token);
  check('مفيش طلب شحن معلّق في الأول', s.topup.pending === false, s.topup);
  const topup = await call('/api/topup/request', { method: 'POST', token, body: { note: 'عايز ١٠٠ دولار', amount: '100' } });
  check('إنشاء طلب شحن', topup.status === 200 && topup.data.state.topup.pending === true, topup.data);
  const topup2 = await call('/api/topup/request', { method: 'POST', token, body: { note: 'تاني' } });
  check('طلب مكرر مايتعملش', topup2.data.alreadyPending === true, topup2.data);
  const reqs = await call('/api/admin/requests', { headers: { 'x-admin-token': 'smoke-admin' } });
  check('الإدارة تشوف طلبات الشحن', reqs.status === 200 && reqs.data.requests.length === 1, reqs.data);
  const beforeCredit = (await state(token)).account.dollars;
  const credit = await call('/api/admin/grant', {
    method: 'POST',
    headers: { 'x-admin-token': 'smoke-admin' },
    body: { accountId: reg.data.accountId, dollars: 100, note: 'دفع كاش' },
  });
  check('شحن حساب بملاحظة', credit.status === 200 && credit.data.dollars === beforeCredit + 100, credit.data);
  s = await state(token);
  check('الطلب بقى مكتمل', s.topup.pending === false, s.topup);
  const adminLog = raw.prepare("SELECT note FROM wallet_log WHERE account_id = ? AND source = 'admin' ORDER BY id DESC LIMIT 1").get(reg.data.accountId);
  check('الملاحظة محفوظة في سجل المحفظة', !!adminLog && adminLog.note === 'دفع كاش', adminLog);
  raw.close();

  // ---- حدث اليوم ومحطات القلعة ----
  s = await state(token);
  check('حدث اليوم ظاهر في الحالة', !!s.event && typeof s.event.title === 'string', s.event);
  check('مكافأة الحدث في الإعدادات', s.config.eventRewardDollars === 60, s.config.eventRewardDollars);
  check('مكافآت المهام في الإعدادات', !!s.config.questRewards.build.dollars, s.config.questRewards);

  const milestoneCfg = s.config.castleMilestones;
  check('محطات القلعة موجودة', !!(milestoneCfg['3'] && milestoneCfg['3'].dollars === 100), milestoneCfg);

  // ===== المرحلة التانية: العالم والتحالفات و PvP =====

  // حساب تاني (لاعب منافس)
  const reg2 = await call('/api/register', { method: 'POST', body: { name: 'إمارة الخصم' } });
  const token2 = reg2.data.token;
  const id2 = reg2.data.accountId;
  check('حساب لاعب تاني', reg2.status === 200 && !!token2);

  s = await state(token);
  const w = s.world;
  check('الخريطة اتبنت', w && w.map.tiles.length === 100, w && w.map.tiles.length);
  check('مدينتي على الخريطة', !!w.map.myTileId, w.map.myTileId);
  check('فيه حقول موارد', w.map.tiles.filter((t) => t.field).length > 10);
  const s2 = await state(token2);
  check('اللاعب التاني ليه خانة تانية', s2.world.map.myTileId !== w.map.myTileId);

  const fieldTile = w.map.tiles.find((t) => t.field && !t.city && !t.occupiedByMe);
  const occupy = await call('/api/map/occupy', { method: 'POST', token, body: { tileId: fieldTile.id } });
  check('احتلال حقل موارد', occupy.status === 200 && occupy.data.state.world.map.fieldsUsed === 1, occupy.data.message);
  const ratesBefore = (await state(token)).city.rates;
  check('الحقل زوّد الإنتاج', ratesBefore[fieldTile.field] > 0, { res: fieldTile.field, rate: ratesBefore[fieldTile.field] });
  const release = await call('/api/map/release', { method: 'POST', token, body: { tileId: fieldTile.id } });
  check('سحب الحقل', release.status === 200 && release.data.state.world.map.fieldsUsed === 0);
  await call('/api/map/occupy', { method: 'POST', token, body: { tileId: fieldTile.id } });

  const rawWorld = require('./db').open(TEST_DB);

  // التحالف
  const allyCreate = await call('/api/alliance/create', { method: 'POST', token, body: { name: 'فرسان النخيل', tag: 'NKH' } });
  check('إنشاء تحالف', allyCreate.status === 200 && allyCreate.data.state.world.alliance.tag === 'NKH', allyCreate.data.message);
  const allyJoin = await call('/api/alliance/join', { method: 'POST', token: token2, body: { tag: 'NKH' } });
  check('لاعب تاني انضم للتحالف', allyJoin.status === 200 && allyJoin.data.state.world.alliance.members.length === 2);
  const allyWorld = allyJoin.data.state.world.alliance;
  check(
    'أعضاء التحالف معاهم قوة وترتيب التحالف',
    allyWorld.members.every((m) => typeof m.power === 'number' && m.power > 0) &&
      allyWorld.rank && allyWorld.rank.position === 1 && allyWorld.rank.total >= 1,
    JSON.stringify({ members: allyWorld.members.map((m) => m.power), rank: allyWorld.rank })
  );
  check('سجل الحروب بيرجع مصفوفة', Array.isArray(allyWorld.history));
  const chat = await call('/api/alliance/chat', { method: 'POST', token, body: { text: 'السلام عليكم يا فرسان' } });
  check('رسالة في شات التحالف', chat.status === 200 && chat.data.state.world.alliance.messages.length === 1);
  const chat2 = await call('/api/alliance/chat', { method: 'POST', token: token2, body: { text: 'وعليكم السلام' } });
  check('الرسالة وصلت للعضو التاني', chat2.data.state.world.alliance.messages.length === 2);
  const help = await call('/api/alliance/help', { method: 'POST', token: token2, body: { jobId: 999999 } });
  check('مساعدة على شغلانة مش موجودة بترجع خطأ', help.status === 400, help.data);

  // حماية اللاعب الجديد
  const shieldAttack = await call('/api/pvp/attack', { method: 'POST', token: token2, body: { tileId: w.map.myTileId } });
  check('مينفعش تهجم على لاعب جديد محمي', shieldAttack.status === 400 && /محمي/.test(shieldAttack.data.error), shieldAttack.data.error);

  // التجسس
  const scout = await call('/api/pvp/scout', { method: 'POST', token: token2, body: { tileId: w.map.myTileId } });
  check('إرسال جاسوس', scout.status === 200, scout.data.message);
  rawWorld.prepare("UPDATE marches SET arrive_at = ? WHERE status = 'marching'").run(Date.now() - 1000);
  const afterScout = await state(token2);
  check('تقرير الجاسوس وصل', afterScout.reports.some((r) => r.kind === 'scout'), afterScout.reports.map((r) => r.kind));

  // هجوم حقيقي بعد ما نشيل الحماية
  rawWorld.prepare('UPDATE accounts SET shield_until = 0 WHERE id = ?').run(reg.data.accountId);
  const pvp = await call('/api/pvp/attack', { method: 'POST', token: token2, body: { tileId: w.map.myTileId } });
  check('هجوم على مدينة لاعب', pvp.status === 200, pvp.data.message);
  rawWorld.prepare("UPDATE marches SET arrive_at = ? WHERE status = 'marching'").run(Date.now() - 1000);
  const defenderState = await state(token);
  check('المدافع وصله تقرير دفاع', defenderState.reports.some((r) => r.kind === 'defense'), defenderState.reports.map((r) => r.kind));
  const attackerState = await state(token2);
  const pvpReport = attackerState.reports.find((r) => r.kind === 'pvp');
  check('المهاجم وصله تقرير هجوم', !!pvpReport, attackerState.reports.map((r) => r.kind));
  check('تقرير الهجوم فيه أرقام قوة', !!pvpReport && pvpReport.attackPower > 0 && pvpReport.defensePower > 0, pvpReport && { a: pvpReport.attackPower, d: pvpReport.defensePower });

  // ترقية بطل بالفضة
  const heroBefore = (await state(token)).heroes[0];
  const heroUp = await call('/api/hero/upgrade', { method: 'POST', token, body: { key: heroBefore.key } });
  check('ترقية بطل بالفضة', heroUp.status === 200, heroUp.data.message);
  const heroAfter = (await state(token)).heroes.find((h) => h.key === heroBefore.key);
  check('البطل طلع مستوى', heroAfter.level === heroBefore.level + 1, { before: heroBefore.level, after: heroAfter.level });
  check('مكافأة البطل زادت', heroAfter.bonusPercent > heroBefore.bonusPercent, { before: heroBefore.bonusPercent, after: heroAfter.bonusPercent });

  // ===== المرحلة التالتة =====
  s = await state(token);
  check('١١ مبنى (سور/أبراج/مستشفى)', s.buildings.length === 11, s.buildings.length);
  check('١٠ فروع بحث', s.research.length === 10, s.research.length);
  check('فروع البحث المقفولة موجودة', s.research.some((t) => t.locked && t.requireText), s.research.filter((t) => t.locked).length);
  check('ملخص مكاسب البحث', s.researchSummary && typeof s.researchSummary.production === 'number', s.researchSummary);
  check('باقات الشحن ٣', s.topupPacks.length === 3, s.topupPacks.length);
  check('الدفاعات في الحالة', typeof s.defense.hospitalHealPercent === 'number' && typeof s.defense.traps === 'number', s.defense);

  const res1 = await call('/api/research', { method: 'POST', token, body: { key: 'economy' } });
  check('بدء بحث الاقتصاد', res1.status === 200 && res1.data.state.jobs.some((j) => j.kind === 'research'), res1.data.message);
  const rJob = res1.data.state.jobs.find((j) => j.kind === 'research');
  const resDone = await call('/api/speedup', { method: 'POST', token, body: { jobId: rJob.id } });
  const economy = resDone.data.state.research.find((r) => r.key === 'economy');
  check('البحث خلص ومستواه ١', economy.level === 1, economy);
  check('بونص البحث اتطبق', resDone.data.state.researchBonuses.production > 0, resDone.data.state.researchBonuses);

  // فرع مقفول لازم يترفض قبل ما تفتح متطلباته
  const lockedTry = await call('/api/research', { method: 'POST', token, body: { key: 'masonry' } });
  check('فرع مقفول بيترفض', lockedTry.status === 400 && /محتاج|لازم/.test(lockedTry.data.error || ''), lockedTry.data);

  const traps = await call('/api/traps', { method: 'POST', token, body: { count: 10 } });
  check('صناعة ١٠ فخاخ', traps.status === 200 && traps.data.state.defense.traps === 10, traps.data.state && traps.data.state.defense);
  check('الترتيب شغال', traps.data.state.world.rank.top.length >= 2 && traps.data.state.world.rank.myRank >= 1, traps.data.state.world.rank);

  await call('/api/admin/grant', { method: 'POST', headers: { 'x-admin-token': 'smoke-admin' }, body: { accountId: reg.data.accountId, dollars: 500, note: 'اختبار' } });
  const trainMore = await call('/api/train', { method: 'POST', token, body: { key: 'infantry', count: 20 } });
  if (trainMore.status === 200) {
    const j = trainMore.data.state.jobs.find((job) => job.kind === 'troops');
    if (j) await call('/api/speedup', { method: 'POST', token, body: { jobId: j.id } });
  }
  const battleAgain = await call('/api/battle', { method: 'POST', token, body: { targetId: 'camp-1' } });
  check('المستشفى بيرجّع جزء من الخسائر', !!battleAgain.data.report && typeof battleAgain.data.report.healed === 'number',
    { train: trainMore.status, trainErr: trainMore.data.error, army: (await state(token)).army });

  // تحالف تاني وحرب
  const reg3 = await call('/api/register', { method: 'POST', body: { name: 'إمارة العدو' } });
  const token3 = reg3.data.token;
  await call('/api/admin/grant', { method: 'POST', headers: { 'x-admin-token': 'smoke-admin' }, body: { accountId: reg3.data.accountId, dollars: 600, note: 'حرب' } });
  const ally3 = await call('/api/alliance/create', { method: 'POST', token: token3, body: { name: 'تحالف العدو', tag: 'ENM' } });
  check('تحالف تاني اتعمل', ally3.status === 200, ally3.data.message);
  await call('/api/admin/grant', { method: 'POST', headers: { 'x-admin-token': 'smoke-admin' }, body: { accountId: reg.data.accountId, dollars: 1000, note: 'حرب' } });
  const war = await call('/api/alliance/war', { method: 'POST', token, body: { tag: 'ENM' } });
  check('إعلان حرب تحالفات', war.status === 200 && war.data.state.world.war.active === true, war.data.message || war.data.error);
  check('الحرب فيها خصم', war.data.state.world.war.opponent.tag === 'ENM', war.data.state.world.war);

  // دعم عسكري من B لـ A
  const support = await call('/api/alliance/support', { method: 'POST', token: token2, body: { accountId: reg.data.accountId, troops: { infantry: 10 } } });
  check('دعم عسكري بين الأعضاء', support.status === 200 && support.data.state.world.support.sent >= 10, support.data.message || support.data.error);
  const aState = await state(token);
  check('الدعم وصل للحامية', aState.world.support.received >= 10, aState.world.support);
  const recall = await call('/api/alliance/recall', { method: 'POST', token: token2, body: {} });
  check('رجوع الدعم', recall.status === 200, recall.data.message);

  // سلسلة مهام البداية
  const freshReg = await call('/api/register', { method: 'POST', body: { name: 'بداية' } });
  const freshToken = freshReg.data.token;
  const freshState = await state(freshToken);
  check('سلسلة البداية ظاهرة للحساب الجديد', !!(freshState.starterChain && freshState.starterChain.steps.length === 5), freshState.starter && freshState.starterChain.total);
  check('مفيش خطوة مستلمة في الأول', freshState.starterChain.doneCount === 0, freshState.starterChain.doneCount);
  const claimEarly = await call('/api/starter/claim', { method: 'POST', token: freshToken, body: { key: 's-build' } });
  check('استلام مكافأة قبل الإنجاز بيترفض', claimEarly.status === 400, claimEarly.data.error);
  const freshBuild = await call('/api/build', { method: 'POST', token: freshToken, body: { key: 'castle' } });
  check('أول ترقية قلعة للحساب الجديد بتبدأ', freshBuild.status === 200, freshBuild.data.error);
  const afterBuild = await state(freshToken);
  const buildStep = afterBuild.starterChain.steps.find((x) => x.key === 's-build');
  check('ترقية مبنى بتقدّم خطوة البناء', buildStep.progress === 1 && buildStep.done === true, buildStep);
  const claimBuild = await call('/api/starter/claim', { method: 'POST', token: freshToken, body: { key: 's-build' } });
  check('استلام مكافأة خطوة البناء', claimBuild.status === 200 && claimBuild.data.state.starterChain.doneCount === 1, claimBuild.data.message);
  const finishEarly = await call('/api/starter/finish', { method: 'POST', token: freshToken, body: {} });
  check('صندوق البداية مقفول قبل إتمام السلسلة', finishEarly.status === 400, finishEarly.data.error);

  // قائمة التحالفات للاعب اللي مش في تحالف
  check('قائمة التحالفات ظاهرة لغير المنضم', Array.isArray(freshState.world.alliances) && freshState.world.alliances.length >= 1, freshState.world.alliances);
  const inAlly = await state(token);
  check('قائمة التحالفات مش ظاهرة للمنضم', inAlly.world.alliances === null, inAlly.world.alliances);

  // ضغط gzip للملفات النصية
  {
    const gz = await fetch(BASE + '/main.js', { headers: { 'accept-encoding': 'gzip' } });
    check('main.js بيتضغط gzip', gz.headers.get('content-encoding') === 'gzip', gz.headers.get('content-encoding'));
    check('الرد بيعلن إنه بيتغير حسب الترميز', /accept-encoding/.test(gz.headers.get('vary') || ''), gz.headers.get('vary'));
    const plain = await fetch(BASE + '/main.js', { headers: { 'accept-encoding': 'identity' } });
    check('بدون gzip مفيش content-encoding', plain.headers.get('content-encoding') === null, plain.headers.get('content-encoding'));
    const img = await fetch(BASE + '/art/citadel.jpg', { headers: { 'accept-encoding': 'gzip' } });
    check('الصور ما بتتضغطش', img.headers.get('content-encoding') === null, img.headers.get('content-encoding'));
  }

  // كاش الملفات الثابتة: ETag و ٣٠٤
  {
    const first = await fetch(BASE + '/main.js');
    const etag = first.headers.get('etag');
    check('الملفات الثابتة ليها ETag', !!etag, etag);
    check('كاش الأصول بيسمح بالتحميل من الكاش', /max-age=\d+/.test(first.headers.get('cache-control') || ''), first.headers.get('cache-control'));
    const second = await fetch(BASE + '/main.js', { headers: { 'if-none-match': etag } });
    check('إعادة الطلب بنفس ETag بترجع ٣٠٤', second.status === 304, second.status);
    const html = await fetch(BASE + '/');
    check('صفحة HTML ما تتكاشش طويل', (html.headers.get('cache-control') || '').includes('no-cache'), html.headers.get('cache-control'));
  }

  // معاينة الهجوم قبل ما الجيش يمشي
  const tgtState = await state(token);
  const tgt = tgtState.targets && tgtState.targets[0];
  const preview = await call('/api/battle/preview', { method: 'POST', token, body: { targetId: tgt.id } });
  check('معاينة الهجوم بترجع فرصة وخسائر', preview.status === 200 && typeof preview.data.chance === 'number' && preview.data.losses && typeof preview.data.losses.win === 'number', preview.data.chance);
  check('فرصة الفوز بين ٠ و١٠٠', preview.data.chance >= 0 && preview.data.chance <= 100, preview.data.chance);
  check('المعاينة ما بتستهلكش جنود', (await state(token)).army.total === tgtState.army.total, [(await state(token)).army.total, tgtState.army.total]);
  const previewBad = await call('/api/battle/preview', { method: 'POST', token, body: { targetId: 'nope' } });
  check('معاينة هدف مش موجود بترفض', previewBad.status === 400, previewBad.data.error);

  // الفصل الجاي بعد خط البداية
  check('الفصل الجاي مقفول قبل إتمام خط البداية', freshState.chapter && freshState.chapter.active === false, freshState.chapter);
  const chapterEarly = await call('/api/chapter/claim', { method: 'POST', token: freshToken, body: { key: 'c-castle' } });
  check('استلام هدف الفصل قبل خط البداية بيترفض', chapterEarly.status === 400, chapterEarly.data.error);
  {
    const { DatabaseSync } = require('node:sqlite');
    const raw = new DatabaseSync(TEST_DB);
    const accId = raw.prepare('SELECT id FROM accounts WHERE token = ?').get(freshToken).id;
    const starterKeys = ['s-build', 's-train', 's-research', 's-traps', 's-battle'];
    for (const key of starterKeys) {
      raw.prepare("INSERT INTO quests (account_id, day, key, progress, claimed) VALUES (?, 'starter', ?, 99, 1) ON CONFLICT DO NOTHING")
        .run(accId, key);
    }
    raw.prepare("INSERT INTO quests (account_id, day, key, progress, claimed) VALUES (?, 'starter', '__finish__', 1, 1) ON CONFLICT DO NOTHING").run(accId);
    raw.close();
  }
  const afterStarter = await state(freshToken);
  check('الفصل الجاي بيظهر بعد إتمام خط البداية', !!(afterStarter.chapter && afterStarter.chapter.active === true && afterStarter.chapter.goals.length === 4), afterStarter.chapter);
  const chapterNotDone = await call('/api/chapter/claim', { method: 'POST', token: freshToken, body: { key: 'c-castle' } });
  check('هدف الفصل قبل تحقيقه بيترفض', chapterNotDone.status === 400, chapterNotDone.data.error);
  const chapterFinishEarly = await call('/api/chapter/finish', { method: 'POST', token: freshToken, body: {} });
  check('مكافأة الفصل قبل الأهداف بترفض', chapterFinishEarly.status === 400, chapterFinishEarly.data.error);

  // هدف الحدث اليومي
  const evState = await state(token);
  const goal0 = evState.event && evState.event.goal;
  check('هدف الحدث اليومي ظاهر', !!(goal0 && goal0.target >= 1), goal0);
  check('أحداث الأيام الجاية ظاهرة', evState.event.upcoming.length === 3, evState.event.upcoming);
  const earlyGoal = await call('/api/event/goal', { method: 'POST', token, body: {} });
  check('مكافأة الهدف قبل الإنجاز بترفض', earlyGoal.status === 400 || goal0.done, earlyGoal.data.error || 'الهدف كان مكتمل');

  check('حالة أول معركة ظاهرة في الستيت', typeof (await state(token)).battlesWon === 'number', (await state(token)).battlesWon);

  // الأوسمة الدائمة
  const achvState = await state(token);
  check('١٠ أوسمة ظاهرة', achvState.achievements && achvState.achievements.total === 10, achvState.achievements && achvState.achievements.total);
  const firstBlood = achvState.achievements.items.find((a) => a.key === 'a-first-blood');
  check('وسام أول معركة اتفتح بعد الانتصار', firstBlood && firstBlood.done === true, firstBlood);
  const claimAchv = await call('/api/achievements/claim', { method: 'POST', token, body: { key: 'a-first-blood' } });
  check('استلام وسام أول معركة', claimAchv.status === 200 && claimAchv.data.state.achievements.unlocked >= 1, claimAchv.data.message || claimAchv.data.error);
  const claimAchvAgain = await call('/api/achievements/claim', { method: 'POST', token, body: { key: 'a-first-blood' } });
  check('الوسام ما بيستلمش مرتين', claimAchvAgain.status === 400, claimAchvAgain.data.error);
  const lockedAchv = await call('/api/achievements/claim', { method: 'POST', token, body: { key: 'a-loyal' } });
  check('وسام مش مكتمل بيترفض', lockedAchv.status === 400, lockedAchv.data.error);

  // عجلة الحظ اليومية
  const spinBefore = (await state(token)).spin;
  check('العجلة متاحة مرة في اليوم', spinBefore && spinBefore.available === true, spinBefore);
  const spin1 = await call('/api/spin', { method: 'POST', token, body: {} });
  check('لفّة العجلة رجّعت جائزة', spin1.status === 200 && !!spin1.data.prize, spin1.data.message || spin1.data.error);
  const spin2 = await call('/api/spin', { method: 'POST', token, body: {} });
  check('لفّة تانية في نفس اليوم بترفض', spin2.status === 400, spin2.data.error);
  check('العجلة بقت مقفولة في الستيت', (await state(token)).spin.available === false, (await state(token)).spin);

  // مساهمة أعضاء الحرب: هجوم من تحالف الخصم بيسجّل نقاط
  const myTileNow = (await state(token)).world.map.myTileId;
  const warAttack = await call('/api/pvp/attack', { method: 'POST', token: token3, body: { tileId: myTileNow } });
  check('هجوم من تحالف الخصم', warAttack.status === 200, warAttack.data.message || warAttack.data.error);
  rawWorld.prepare("UPDATE marches SET arrive_at = ? WHERE status = 'marching'").run(Date.now() - 1000);
  await state(token);
  await state(token3);
  const warStateAfter = (await state(token)).world.war;
  check('الحرب بتعرض أعلى مساهمين', Array.isArray(warStateAfter.top) && warStateAfter.top.length >= 1, warStateAfter.top);
  check('مساهمتك محسوبة', typeof warStateAfter.minePoints === 'number' && warStateAfter.minePoints >= 0, warStateAfter.minePoints);

  // مهارات الأبطال
  rawWorld.prepare("UPDATE heroes SET level = 4 WHERE account_id = ? AND key = 'hero_archer_sss'").run(reg.data.accountId);
  const heroState = await state(token);
  const archerHero = heroState.heroes.find((h) => h.key === 'hero_archer_sss');
  check('البطل عنده مهاراته بالتفصيل', archerHero && archerHero.skills.length >= 2 && typeof archerHero.skills[0].cost === 'number', archerHero && archerHero.skills[0]);
  const lockedSkill = await call('/api/hero/skill', { method: 'POST', token, body: { key: 'hero_archer_sss', idx: 2 } });
  check('مهارة مقفولة بترفض', lockedSkill.status === 400 && /مستوى/.test(lockedSkill.data.error), lockedSkill.data.error);
  const silverBefore = (await state(token)).city.silver;
  const upSkill = await call('/api/hero/skill', { method: 'POST', token, body: { key: 'hero_archer_sss', idx: 0 } });
  check('ترقية مهارة مفتوحة', upSkill.status === 200, upSkill.data.message || upSkill.data.error);
  const afterSkill = upSkill.data.state;
  check('الفضة اتخصمت', afterSkill.city.silver < silverBefore, { before: silverBefore, after: afterSkill.city.silver });
  const skillNow = afterSkill.heroes.find((h) => h.key === 'hero_archer_sss').skills[0];
  check('مستوى المهارة زاد', skillNow.level === 1 && skillNow.percent > 0, skillNow);

  // صندوق الأبطال
  const recBefore = (await state(token)).recruit;
  check('صندوق الأبطال ظاهر بعدد الأبطال', !!recBefore && recBefore.total >= 8 && typeof recBefore.cost === 'number', recBefore);
  rawWorld.prepare('UPDATE cities SET silver = silver + 20000 WHERE account_id = ?').run(reg.data.accountId);
  const silverBeforeRecruit = (await state(token)).city.silver;
  const pull = await call('/api/hero/recruit', { method: 'POST', token, body: {} });
  check('سحب بطل ناجح', pull.status === 200 && !!pull.data.key, pull.data.message || pull.data.error);
  check('السحب خصم الفضة', pull.status === 200 && pull.data.state.city.silver <= silverBeforeRecruit - recBefore.cost + (pull.data.duplicate ? recBefore.duplicateSilver : 0), { before: silverBeforeRecruit, after: pull.data.state && pull.data.state.city.silver });
  // مكرر: نمتلك كل الأبطال فالسحب بيرجّع فضة
  const allKeys = Object.keys(require('./game.js').HERO_DEFS || {});
  for (const key of allKeys) {
    rawWorld.prepare('INSERT INTO heroes (account_id, key, obtained_at) VALUES (?, ?, ?) ON CONFLICT(account_id, key) DO NOTHING').run(reg.data.accountId, key, Date.now());
  }
  const silverBeforeDup = (await state(token)).city.silver;
  const dup = await call('/api/hero/recruit', { method: 'POST', token, body: {} });
  check('سحب مكرر بيرجّع فضة', dup.status === 200 && dup.data.duplicate === true && dup.data.state.city.silver === silverBeforeDup - recBefore.cost + recBefore.duplicateSilver, dup.data.message || dup.data.error);

  // إحصاءات اللاعب
  const stats = (await state(token)).stats;
  check('الإحصاءات ظاهرة', !!stats && typeof stats.battles === 'number' && typeof stats.loot.gold === 'number', stats);
  check('الانتصارات مسجلة', stats.wins >= 1, stats.wins);

  // مسارات التطوير
  const st1 = await state(token);
  check('مسارات التطوير ظاهرة', Array.isArray(st1.buildPaths) && st1.buildPaths.length > 0, st1.buildPaths && st1.buildPaths.length);
  check('كل مبنى بيوري مكسب المستوى الجاي', Array.isArray(st1.buildings) && st1.buildings.every((b) => b.maxed || Array.isArray(b.gain)), 'gain');
  check('قوة الدفاع محسوبة', typeof st1.defensePower === 'number' && st1.defensePower > 0, st1.defensePower);

  // صيد الأهداف
  const hunt = await call('/api/hunt', { method: 'POST', token, body: {} });
  check('صيد الأهداف بيرجع قائمة', hunt.status === 200 && Array.isArray(hunt.data.picks), hunt.data.error || (hunt.data.picks && hunt.data.picks.length));
  check('كل هدف فيه فرصة ونسبة', hunt.status === 200 && (hunt.data.picks || []).every((t) => typeof t.chance === 'number' && typeof t.yourPower === 'number'), 'fields');

  // الغارات الجاية: أول ما الساعة تستحق لازم يتسجل تقرير دفاع
  rawWorld.prepare('UPDATE raid_clock SET next_at = 0 WHERE account_id = ?').run(reg.data.accountId);
  await call('/api/state', { token });
  const st2 = await state(token);
  const defenseReports = (st2.raidLog || []).filter((r) => r.kind === 'defense');
  check('غارة جاية بتتسجل في السجل', defenseReports.length >= 1, st2.raidLog && st2.raidLog.length);

  const health = await call('/api/health');
  check('فحص الصحة شغال', health.status === 200 && health.data.ok === true);

  console.log('\n' + (failures === 0 ? 'كل الاختبارات نجحت ✓' : failures + ' اختبار فشل ✗') + '\n');

  server.close();
  try { fs.unlinkSync(TEST_DB); } catch (err) { /* الملف مش موجود */ }
  process.exit(failures === 0 ? 0 : 1);
})().catch((err) => {
  console.error('الاختبار وقع:', err);
  process.exit(1);
});
