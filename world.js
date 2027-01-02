'use strict';

// ===== سيوف السلاطين — العالم: الخريطة، الاحتلال، المسيرات، PvP، التحالفات =====

const CONFIG = require('./config');
const game = require('./game');

const { GameError, TROOPS, RESOURCES, RESOURCE_LABELS } = game;

// ---------- الخريطة ----------

const MAP = CONFIG.economy.map;
const FIELD_TYPES = {
  field_food: 'food',
  field_wood: 'wood',
  field_gold: 'gold',
  field_iron: 'iron',
  field_silver: 'silver',
};
const FIELD_LABELS = {
  field_food: 'حقل طعام',
  field_wood: 'غابة خشب',
  field_gold: 'منجم ذهب',
  field_iron: 'منجم حديد',
  field_silver: 'منجم فضة',
};

function tileId(x, y) {
  return `t-${x}-${y}`;
}

function tileType(x, y) {
  const h = (x * 37 + y * 53 + 11) % 23;
  if (h === 3) return 'field_food';
  if (h === 7) return 'field_wood';
  if (h === 11) return 'field_gold';
  if (h === 15) return 'field_iron';
  if (h === 19) return 'field_silver';
  return 'plain';
}

function distance(a, b) {
  return Math.max(1, Math.abs(a.x - b.x) + Math.abs(a.y - b.y));
}

function parseTile(id) {
  const [, x, y] = String(id).split('-');
  const px = Number(x);
  const py = Number(y);
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
  return { x: px, y: py };
}

// ---------- مدينة اللاعب على الخريطة ----------

function ensureCityTile(db, accountId) {
  const account = db.prepare('SELECT id, tile_id FROM accounts WHERE id = ?').get(accountId);
  if (!account) throw new GameError('الحساب مش موجود');
  if (account.tile_id) return parseTile(account.tile_id);

  const taken = new Set(
    db.prepare("SELECT tile_id FROM accounts WHERE tile_id <> ''").all().map((row) => row.tile_id)
  );
  const occupied = new Set(db.prepare('SELECT tile_id FROM occupations').all().map((row) => row.tile_id));

  // نبدأ من مكان مختلف لكل حساب عشان المدن تتوزع على الخريطة
  let seed = 0;
  for (const ch of String(accountId)) seed = (seed * 31 + ch.charCodeAt(0)) % 100000;
  const total = MAP.width * MAP.height;
  for (let step = 0; step < total; step++) {
    const index = (seed + step * 7) % total;
    const x = index % MAP.width;
    const y = Math.floor(index / MAP.width);
    const id = tileId(x, y);
    if (taken.has(id) || occupied.has(id)) continue;
    if (tileType(x, y) !== 'plain') continue;
    db.prepare('UPDATE accounts SET tile_id = ? WHERE id = ?').run(id, accountId);
    return { x, y };
  }
  throw new GameError('الخريطة مليانة.');
}

function cityTileOf(db, accountId) {
  const row = db.prepare('SELECT tile_id FROM accounts WHERE id = ?').get(accountId);
  return row && row.tile_id ? parseTile(row.tile_id) : null;
}

function cityAt(db, id) {
  const row = db
    .prepare(
      `SELECT a.id, a.name, a.tile_id, a.shield_until, m.alliance_id, al.tag
       FROM accounts a
       LEFT JOIN alliance_members m ON m.account_id = a.id
       LEFT JOIN alliances al ON al.id = m.alliance_id
       WHERE a.tile_id = ?`
    )
    .get(id);
  return row || null;
}

function maxFieldsFor(levels) {
  return 1 + Math.floor((levels.castle || 1) / 2);
}

function occupiedCount(db, accountId) {
  return db.prepare('SELECT COUNT(*) AS n FROM occupations WHERE account_id = ?').get(accountId).n;
}

function fieldRates(db, accountId) {
  const rows = db
    .prepare('SELECT tile_id FROM occupations WHERE account_id = ?')
    .all(accountId);
  const rates = {};
  for (const res of RESOURCES) rates[res] = 0;
  for (const row of rows) {
    const pos = parseTile(row.tile_id);
    if (!pos) continue;
    const type = tileType(pos.x, pos.y);
    const res = FIELD_TYPES[type];
    if (res) rates[res] += MAP.fieldOutputPerHour;
  }
  return rates;
}

// ---------- المسيرات ----------

function travelSeconds(from, to) {
  return Math.max(3, distance(from, to) * MAP.travelSecondsPerTile);
}

function createMarch(db, { kind, attackerId, defenderId, tileId, troops, seconds }) {
  const now = Date.now();
  db.prepare(
    'INSERT INTO marches (kind, attacker_id, defender_id, tile_id, troops, depart_at, arrive_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(kind, attackerId, defenderId || null, tileId || null, JSON.stringify(troops || {}), now, now + seconds * 1000, 'marching');
  return now + seconds * 1000;
}

function myMarches(db, accountId) {
  return db
    .prepare("SELECT * FROM marches WHERE (attacker_id = ? OR defender_id = ?) AND status = 'marching' ORDER BY arrive_at")
    .all(accountId, accountId);
}

// ---------- PvP ----------

function shieldOf(db, accountId) {
  const row = db.prepare('SELECT shield_until FROM accounts WHERE id = ?').get(accountId);
  return row ? row.shield_until || 0 : 0;
}

function defenderPower(db, accountId, now = Date.now()) {
  const levels = game.buildingLevels(db, accountId);
  const army = game.troopCounts(db, accountId);
  const account = db.prepare('SELECT hero_level FROM accounts WHERE id = ?').get(accountId);
  const heroRows = game.heroRowsFor(db, accountId);
  const researchBonus = game.researchBonuses(db, accountId);
  const vipLevel = game.vipLevelFor(account ? account.vip_points || 0 : 0);
  const attackBonus = researchBonus.attack + CONFIG.economy.vip.attackPerLevel * vipLevel;
  const base = game.effectivePower(army, levels, account ? account.hero_level : 1, null, heroRows, attackBonus);
  const castleBonus = 1 + CONFIG.economy.pvp.defenseBonusPerCastleLevel * ((levels.castle || 1) - 1);
  const event = game.eventForDay(now);
  const eventBonus = event && event.defenseMultiplier ? event.defenseMultiplier : 1;
  const allianceRow = myAlliance(db, accountId);
  const allianceBonus = 1 + (allianceRow ? CONFIG.economy.alliance.defenseBonus || 0 : 0);
  const wallBonus = (1 + CONFIG.economy.defense.wallBonusPerLevel * ((levels.wall || 1) - 1) + researchBonus.defense) * allianceBonus;
  const city = game.getCity(db, accountId);
  const flatDefense =
    CONFIG.economy.defense.towerPowerPerLevel * ((levels.tower || 1) - 1) +
    ((city && city.traps) || 0) * CONFIG.economy.defense.trapPower;
  const garrison = supportArmy(db, accountId);
  const garrisonPower = game.effectivePower(garrison, levels, 1, null, []);
  return {
    power: Math.round(base * castleBonus * eventBonus * wallBonus + flatDefense + garrisonPower),
    army,
    levels,
    wallBonus,
    flatDefense,
  };
}

function scoutCity(db, attackerId, targetTile) {
  const now = Date.now();
  const from = ensureCityTile(db, attackerId);
  const target = parseTile(targetTile);
  if (!target) throw new GameError('مكان غير صحيح.');
  const city = cityAt(db, targetTile);
  if (!city) throw new GameError('مفيش مدينة هنا.');
  if (city.id === attackerId) throw new GameError('دي مدينتك.');
  const running = db
    .prepare("SELECT id FROM marches WHERE attacker_id = ? AND status = 'marching'")
    .get(attackerId);
  if (running) throw new GameError('عندك مسيرة في الطريق. استنى ترجع.');
  const seconds = Math.max(CONFIG.economy.pvp.scoutSeconds, travelSeconds(from, target));
  createMarch(db, { kind: 'scout', attackerId, defenderId: city.id, tileId: targetTile, seconds });
  return { ok: true, message: `الجاسوس في الطريق (${seconds} ثانية).` };
}

function attackCity(db, attackerId, targetTile, troops) {
  const now = Date.now();
  const from = ensureCityTile(db, attackerId);
  const target = parseTile(targetTile);
  if (!target) throw new GameError('مكان غير صحيح.');
  const city = cityAt(db, targetTile);
  if (!city) throw new GameError('مفيش مدينة هنا.');
  if (city.id === attackerId) throw new GameError('مينفعش تهجم على مدينتك.');
  if (shieldOf(db, city.id) > now) throw new GameError('المدينة دي محمية للاعبين الجدد — استنى الحماية تخلص.');
  const running = db.prepare("SELECT id FROM marches WHERE attacker_id = ? AND status = 'marching'").get(attackerId);
  if (running) throw new GameError('عندك مسيرة في الطريق. استنى ترجع.');

  const army = game.troopCounts(db, attackerId);
  const sent = {};
  let total = 0;
  for (const key of Object.keys(TROOPS)) {
    const wanted = troops && troops[key] !== undefined ? Math.max(0, Math.floor(Number(troops[key]))) : army[key];
    sent[key] = Math.min(army[key], wanted);
    total += sent[key];
  }
  if (total <= 0) throw new GameError('مفيش جنود معاك. جنّد الأول.');

  // الجنود بتسيب المدينة
  for (const [key, count] of Object.entries(sent)) {
    if (count > 0) {
      db.prepare('UPDATE troops SET count = MAX(0, count - ?) WHERE account_id = ? AND key = ?').run(count, attackerId, key);
    }
  }
  const seconds = travelSeconds(from, target);
  const arriveAt = createMarch(db, {
    kind: 'attack', attackerId, defenderId: city.id, tileId: targetTile, troops: sent, seconds,
  });
  return { ok: true, message: `الجيش اتحرك (${seconds} ثانية للوصول).`, arriveAt };
}

function resolveMarches(db, now = Date.now()) {
  const due = db.prepare("SELECT * FROM marches WHERE status = 'marching' AND arrive_at <= ? ORDER BY arrive_at LIMIT 30").all(now);
  for (const march of due) resolveMarch(db, march, now);
  return due.length;
}

function resolveMarch(db, march, now) {
  const troops = JSON.parse(march.troops || '{}');
  const city = march.defender_id
    ? db.prepare('SELECT id, name, tile_id, shield_until FROM accounts WHERE id = ?').get(march.defender_id)
    : null;

  if (march.kind === 'scout') {
    if (city) {
      const info = defenderPower(db, city.id, now);
      const fuzz = 0.85 + Math.random() * 0.3;
      const payload = {
        kind: 'scout',
        targetName: city.name,
        win: true,
        estimatedPower: Math.round(info.power * fuzz),
        army: info.army,
        lines: ['الجاسوس رجع بالصور.', 'قوة المدينة التقديرية: ' + Math.round(info.power * fuzz)],
      };
      db.prepare('INSERT INTO reports (account_id, ts, payload) VALUES (?, ?, ?)')
        .run(march.attacker_id, now, JSON.stringify(payload));
    }
    db.prepare("UPDATE marches SET status = 'done', resolved_at = ? WHERE id = ?").run(now, march.id);
    return;
  }

  // هجوم على مدينة
  if (!city) {
    db.prepare("UPDATE marches SET status = 'done', resolved_at = ? WHERE id = ?").run(now, march.id);
    return;
  }

  const attacker = db.prepare('SELECT id, name, hero_level FROM accounts WHERE id = ?').get(march.attacker_id);
  const attackerLevels = game.buildingLevels(db, march.attacker_id);
  const attackerHeroes = game.heroRowsFor(db, march.attacker_id);
  const attackerBase = game.effectivePower(troops, attackerLevels, attacker.hero_level || 1, null, attackerHeroes);
  const roll = 0.92 + Math.random() * 0.16;
  const attackPower = Math.round(attackerBase * roll);
  const shieldActive = (city.shield_until || 0) > now;
  const defence = shieldActive ? { power: 999999, army: game.troopCounts(db, city.id) } : defenderPower(db, city.id, now);
  const win = attackPower >= defence.power;

  const losses = {};
  let lostTotal = 0;
  for (const key of Object.keys(TROOPS)) {
    const count = troops[key] || 0;
    if (!count) { losses[key] = 0; continue; }
    const frac = win ? Math.min(0.6, 0.05 + 0.2 * (defence.power / Math.max(1, attackPower)))
      : Math.min(0.95, 0.55 + 0.35 * (attackPower / Math.max(1, defence.power)));
    losses[key] = Math.round(count * frac);
    lostTotal += losses[key];
  }
  // الجنود اللي عاشوا بيرجعوا المدينة
  const survivors = {};
  for (const key of Object.keys(TROOPS)) {
    survivors[key] = Math.max(0, (troops[key] || 0) - losses[key]);
    if (survivors[key] > 0) {
      db.prepare(
        'INSERT INTO troops (account_id, key, count) VALUES (?, ?, ?) ON CONFLICT(account_id, key) DO UPDATE SET count = count + excluded.count'
      ).run(march.attacker_id, key, survivors[key]);
    }
  }

  let loot = null;
  let defenderLosses = 0;
  const defenderLossByKey = {};
  if (win && !shieldActive) {
    const defenderArmy = game.troopCounts(db, city.id);
    const defLossFrac = 0.25 + 0.35 * (attackPower / Math.max(1, defence.power));
    for (const key of Object.keys(TROOPS)) {
      const count = defenderArmy[key] || 0;
      if (!count) continue;
      const lost = Math.min(count, Math.round(count * defLossFrac));
      defenderLosses += lost;
      defenderLossByKey[key] = lost;
      db.prepare('UPDATE troops SET count = MAX(0, count - ?) WHERE account_id = ? AND key = ?').run(lost, city.id, key);
    }
    const cityRow = game.getCity(db, city.id);
    const carry = lostTotal >= 0 ? Object.values(survivors).reduce((a, b) => a + b, 0) * CONFIG.economy.pvp.carryPerTroop : 0;
    loot = {};
    let remaining = carry;
    for (const res of RESOURCES) {
      const available = Math.floor((cityRow[res] || 0) * CONFIG.economy.pvp.lootPercent);
      const taken = Math.max(0, Math.min(available, remaining));
      loot[res] = taken;
      remaining -= taken;
      if (taken > 0) {
        db.prepare(`UPDATE cities SET ${res} = ${res} - ? WHERE account_id = ?`).run(taken, city.id);
      }
    }
    const sets = [];
    const values = [];
    for (const res of RESOURCES) {
      if (loot[res] > 0) { sets.push(`${res} = ${res} + ?`); values.push(loot[res]); }
    }
    if (sets.length) {
      db.prepare(`UPDATE cities SET ${sets.join(', ')} WHERE account_id = ?`).run(...values, march.attacker_id);
    }
  }

  const attackerPayload = {
    kind: 'pvp',
    targetId: city.id,
    targetName: city.name,
    win,
    attackPower,
    defensePower: defence.power,
    losses,
    lostTotal,
    loot,
    lines: [
      `هجومك: ${attackPower} مقابل دفاع المدينة: ${defence.power}`,
      shieldActive ? 'المدينة كانت محمية فالهجوم اتلغي.' : win ? 'المدينة اتكسرت والغنيمة رجعت معاك.' : 'الدفاع صمد والجيش رجع خسران.',
      `خسرت ${game.arCount(lostTotal, game.TROOP_FORMS)}.`,
    ],
  };
  db.prepare('INSERT INTO reports (account_id, ts, payload) VALUES (?, ?, ?)')
    .run(march.attacker_id, now, JSON.stringify(attackerPayload));

  const defenderPayload = {
    kind: 'defense',
    targetId: attacker ? attacker.id : null,
    targetName: attacker ? attacker.name : 'مهاجم',
    win: !win,
    attackPower,
    defensePower: defence.power,
    losses: defenderLossByKey,
    lostTotal: defenderLosses,
    loot: loot,
    lines: [
      `${attacker ? attacker.name : 'مهاجم'} هجم على مدينتك بقوة ${attackPower}.`,
      shieldActive ? 'الدرع صد الهجوم.' : win ? 'المدينة اتكسرت.' : 'دفاعك صمد.',
      `خسرت ${game.arCount(defenderLosses, game.TROOP_FORMS)} من الحامية.`,
    ],
  };
  db.prepare('INSERT INTO reports (account_id, ts, payload) VALUES (?, ?, ?)')
    .run(city.id, now, JSON.stringify(defenderPayload));

  addWarPoints(db, win ? march.attacker_id : city.id, win ? city.id : march.attacker_id);

  db.prepare("UPDATE marches SET status = 'done', resolved_at = ? WHERE id = ?").run(now, march.id);
}

// ---------- الاحتلال ----------

function occupyField(db, accountId, tileIdValue) {
  const pos = parseTile(tileIdValue);
  if (!pos || pos.x < 0 || pos.x >= MAP.width || pos.y < 0 || pos.y >= MAP.height) {
    throw new GameError('مكان غير صحيح.');
  }
  const type = tileType(pos.x, pos.y);
  const res = FIELD_TYPES[type];
  if (!res) throw new GameError('المكان ده مش حقل موارد.');
  const city = cityAt(db, tileIdValue);
  if (city) throw new GameError('في مدينة واقفة هنا.');
  const taken = db.prepare('SELECT account_id FROM occupations WHERE tile_id = ?').get(tileIdValue);
  if (taken) {
    throw new GameError(taken.account_id === accountId ? 'الحقل ده بتاعك خلاص.' : 'الحقل محتل من لاعب تاني.');
  }
  const levels = game.buildingLevels(db, accountId);
  const max = maxFieldsFor(levels);
  if (occupiedCount(db, accountId) >= max) {
    throw new GameError(`أقصى عدد حقول ليك ${max}. رقّي القلعة عشان تفتح أكتر.`);
  }
  db.prepare('INSERT INTO occupations (tile_id, account_id, since) VALUES (?, ?, ?)').run(tileIdValue, accountId, Date.now());
  return { ok: true, message: `احتليت ${FIELD_LABELS[type]} — +${MAP.fieldOutputPerHour} ${RESOURCE_LABELS[res]} في الساعة.` };
}

function releaseField(db, accountId, tileIdValue) {
  const row = db.prepare('SELECT account_id FROM occupations WHERE tile_id = ?').get(tileIdValue);
  if (!row || row.account_id !== accountId) throw new GameError('الحقل ده مش بتاعك — مينفعش تسيبه.');
  db.prepare('DELETE FROM occupations WHERE tile_id = ?').run(tileIdValue);
  return { ok: true, message: 'سِبت الحقل.' };
}

// ---------- دعم القوات بين أعضاء التحالف ----------

function supportArmy(db, accountId) {
  const rows = db.prepare('SELECT troops FROM supports WHERE to_id = ?').all(accountId);
  const army = {};
  for (const key of Object.keys(TROOPS)) army[key] = 0;
  for (const row of rows) {
    const troops = JSON.parse(row.troops || '{}');
    for (const [key, count] of Object.entries(troops)) army[key] = (army[key] || 0) + count;
  }
  return army;
}

function sendSupport(db, accountId, targetId, troops) {
  const mine = myAlliance(db, accountId);
  if (!mine) throw new GameError('انت مش في تحالف.');
  const theirs = db
    .prepare('SELECT account_id FROM alliance_members WHERE account_id = ? AND alliance_id = ?')
    .get(targetId, mine.id);
  if (!theirs) throw new GameError('اللاعب ده مش في تحالفك.');
  if (targetId === accountId) throw new GameError('مينفعش تدعم نفسك.');
  const army = game.troopCounts(db, accountId);
  const sent = {};
  let total = 0;
  for (const key of Object.keys(TROOPS)) {
    const wanted = troops && troops[key] !== undefined ? Math.max(0, Math.floor(Number(troops[key]))) : 0;
    sent[key] = Math.min(army[key], wanted);
    total += sent[key];
  }
  if (total <= 0) throw new GameError('اختار جنود تدعم بيهم.');
  const already = Object.values(supportArmy(db, accountId)).reduce((a, b) => a + b, 0);
  if (already + total > CONFIG.economy.allianceWar.supportLimitTroops) {
    throw new GameError(`أقصى دعم ${CONFIG.economy.allianceWar.supportLimitTroops} جندي.`);
  }
  for (const [key, count] of Object.entries(sent)) {
    if (count > 0) {
      db.prepare('UPDATE troops SET count = MAX(0, count - ?) WHERE account_id = ? AND key = ?').run(count, accountId, key);
    }
  }
  db.prepare('INSERT INTO supports (from_id, to_id, troops, ts) VALUES (?, ?, ?, ?)')
    .run(accountId, targetId, JSON.stringify(sent), Date.now());
  return { ok: true, message: `بعت ${game.arCount(total, game.TROOP_FORMS)} دعم.` };
}

function recallSupport(db, accountId) {
  const rows = db.prepare('SELECT * FROM supports WHERE from_id = ?').all(accountId);
  if (!rows.length) throw new GameError('مفيش دعم بعته.');
  let total = 0;
  for (const row of rows) {
    const troops = JSON.parse(row.troops || '{}');
    for (const [key, count] of Object.entries(troops)) {
      if (!count) continue;
      total += count;
      db.prepare(
        'INSERT INTO troops (account_id, key, count) VALUES (?, ?, ?) ON CONFLICT(account_id, key) DO UPDATE SET count = count + excluded.count'
      ).run(accountId, key, count);
    }
    db.prepare('DELETE FROM supports WHERE id = ?').run(row.id);
  }
  return { ok: true, message: `رجّعت ${game.arCount(total, game.TROOP_FORMS)} من الدعم.` };
}

// ---------- حروب التحالفات ----------

function activeWarFor(db, allianceId) {
  return db
    .prepare("SELECT * FROM alliance_wars WHERE status = 'active' AND (attacker_id = ? OR defender_id = ?) ORDER BY start_at DESC")
    .get(allianceId, allianceId);
}

function declareWar(db, accountId, tag) {
  const mine = myAlliance(db, accountId);
  if (!mine) throw new GameError('انت مش في تحالف.');
  if (mine.role !== 'owner') throw new GameError('قائد التحالف بس اللي يعلن الحرب.');
  const target = db.prepare('SELECT * FROM alliances WHERE tag = ?').get(String(tag || '').trim().toUpperCase());
  if (!target) throw new GameError('مفيش تحالف بالتاج ده.');
  if (target.id === mine.id) throw new GameError('مينفعش تحارب نفسك.');
  if (activeWarFor(db, mine.id)) throw new GameError('عندك حرب شغالة خلاص.');
  const cost = CONFIG.economy.allianceWar.declareCostDollars;
  const account = db.prepare('SELECT dollars FROM accounts WHERE id = ?').get(accountId);
  if (account.dollars < cost) throw new GameError(`إعلان الحرب بيكلف ${cost} دولار.`);
  const now = Date.now();
  db.prepare('UPDATE accounts SET dollars = dollars - ? WHERE id = ?').run(cost, accountId);
  db.prepare('INSERT INTO alliance_wars (attacker_id, defender_id, start_at, end_at, status) VALUES (?, ?, ?, ?, ?)')
    .run(mine.id, target.id, now, now + CONFIG.economy.allianceWar.durationHours * 3600 * 1000, 'active');
  return { ok: true, message: `أعلنت الحرب على تحالف ${target.name}.` };
}

function addWarPoints(db, winnerAccountId, loserAccountId) {
  const winnerAlliance = myAlliance(db, winnerAccountId);
  const loserAlliance = myAlliance(db, loserAccountId);
  if (!winnerAlliance || !loserAlliance) return;
  const war = activeWarFor(db, winnerAlliance.id);
  if (!war) return;
  const pair = [war.attacker_id, war.defender_id];
  if (!pair.includes(winnerAlliance.id) || !pair.includes(loserAlliance.id)) return;
  const addPoints = (accountId, amount) => {
    db.prepare('INSERT INTO war_points (war_id, account_id, points) VALUES (?, ?, ?) ON CONFLICT(war_id, account_id) DO UPDATE SET points = points + ?')
      .run(war.id, accountId, amount, amount);
  };
  addPoints(winnerAccountId, CONFIG.economy.allianceWar.pointsPerWin);
  addPoints(loserAccountId, CONFIG.economy.allianceWar.pointsPerLoss);
  if (winnerAlliance.id === war.attacker_id) {
    db.prepare('UPDATE alliance_wars SET score_a = score_a + ? WHERE id = ?').run(CONFIG.economy.allianceWar.pointsPerWin, war.id);
    db.prepare('UPDATE alliance_wars SET score_b = score_b + ? WHERE id = ?').run(CONFIG.economy.allianceWar.pointsPerLoss, war.id);
  } else {
    db.prepare('UPDATE alliance_wars SET score_b = score_b + ? WHERE id = ?').run(CONFIG.economy.allianceWar.pointsPerWin, war.id);
    db.prepare('UPDATE alliance_wars SET score_a = score_a + ? WHERE id = ?').run(CONFIG.economy.allianceWar.pointsPerLoss, war.id);
  }
}

function settleWars(db, now = Date.now()) {
  const due = db.prepare("SELECT * FROM alliance_wars WHERE status = 'active' AND end_at <= ?").all(now);
  for (const war of due) {
    db.prepare("UPDATE alliance_wars SET status = 'done' WHERE id = ?").run(war.id);
    if (war.rewarded) continue;
    const winnerId = war.score_a >= war.score_b ? war.attacker_id : war.defender_id;
    const base = CONFIG.economy.allianceWar.winnerRewardDollars;
    const perPoint = CONFIG.economy.allianceWar.contributionDollarPerPoint || 0;
    const cap = CONFIG.economy.allianceWar.contributionCapDollars || 0;
    const members = db.prepare('SELECT account_id FROM alliance_members WHERE alliance_id = ?').all(winnerId);
    for (const member of members) {
      const row = db.prepare('SELECT points FROM war_points WHERE war_id = ? AND account_id = ?').get(war.id, member.account_id);
      const bonus = Math.min(cap, (row ? row.points : 0) * perPoint);
      const reward = base + bonus;
      db.prepare('UPDATE accounts SET dollars = dollars + ? WHERE id = ?').run(reward, member.account_id);
      db.prepare('INSERT INTO wallet_log (account_id, ts, amount, source, note) VALUES (?, ?, ?, ?, ?)')
        .run(member.account_id, now, reward, 'war', bonus > 0 ? `مكافأة حرب التحالفات + ${bonus} على مساهمتك` : 'مكافأة حرب التحالفات');
    }
    db.prepare('UPDATE alliance_wars SET rewarded = 1 WHERE id = ?').run(war.id);
  }
}

function warState(db, allianceId, accountId = null) {
  const war = activeWarFor(db, allianceId);
  if (!war) {
    const last = db
      .prepare("SELECT * FROM alliance_wars WHERE (attacker_id = ? OR defender_id = ?) ORDER BY start_at DESC LIMIT 1")
      .get(allianceId, allianceId);
    if (!last) return null;
    const opponentId = last.attacker_id === allianceId ? last.defender_id : last.attacker_id;
    const opponent = db.prepare('SELECT name, tag FROM alliances WHERE id = ?').get(opponentId);
    const topRows = db
      .prepare('SELECT w.account_id, w.points, a.name FROM war_points w LEFT JOIN accounts a ON a.id = w.account_id WHERE w.war_id = ? ORDER BY w.points DESC LIMIT 5')
      .all(last.id);
    const mineRow = accountId
      ? db.prepare('SELECT points FROM war_points WHERE war_id = ? AND account_id = ?').get(last.id, accountId)
      : null;
    return {
      active: false,
      id: last.id,
      top: topRows.map((r) => ({ name: r.name || 'عضو', points: r.points, mine: !!accountId && r.account_id === accountId })),
      minePoints: mineRow ? mineRow.points : 0,
      opponent: opponent ? { name: opponent.name, tag: opponent.tag } : null,
      myScore: last.attacker_id === allianceId ? last.score_a : last.score_b,
      theirScore: last.attacker_id === allianceId ? last.score_b : last.score_a,
      won: last.status === 'done' ? (last.attacker_id === allianceId ? last.score_a >= last.score_b : last.score_b >= last.score_a) : null,
    };
  }
  const opponentId = war.attacker_id === allianceId ? war.defender_id : war.attacker_id;
  const opponent = db.prepare('SELECT name, tag FROM alliances WHERE id = ?').get(opponentId);
  const topRows = db
    .prepare('SELECT w.account_id, w.points, a.name FROM war_points w LEFT JOIN accounts a ON a.id = w.account_id WHERE w.war_id = ? ORDER BY w.points DESC LIMIT 5')
    .all(war.id);
  const mineRow = accountId
    ? db.prepare('SELECT points FROM war_points WHERE war_id = ? AND account_id = ?').get(war.id, accountId)
    : null;
  return {
    active: true,
    id: war.id,
    top: topRows.map((r) => ({ name: r.name || 'عضو', points: r.points, mine: !!accountId && r.account_id === accountId })),
    minePoints: mineRow ? mineRow.points : 0,
    opponent: opponent ? { name: opponent.name, tag: opponent.tag } : null,
    myScore: war.attacker_id === allianceId ? war.score_a : war.score_b,
    theirScore: war.attacker_id === allianceId ? war.score_b : war.score_a,
    endsAt: war.end_at,
    remaining: Math.max(0, Math.ceil((war.end_at - Date.now()) / 1000)),
  };
}

// ---------- الترتيب ----------

function leaderboard(db, accountId) {
  const accounts = db
    .prepare("SELECT id, name, tile_id FROM accounts WHERE id NOT LIKE 'npc-%' ORDER BY created_at DESC LIMIT 200")
    .all();
  const rows = accounts.map((account) => {
    const alliance = myAlliance(db, account.id);
    return {
      id: account.id,
      name: account.name,
      tag: alliance ? alliance.tag : null,
      score: game.powerScore(db, account.id),
      mine: account.id === accountId,
    };
  });
  rows.sort((a, b) => b.score - a.score);
  const myIndex = rows.findIndex((row) => row.mine);
  return {
    top: rows.slice(0, CONFIG.economy.rank.leaderboardSize),
    myRank: myIndex >= 0 ? myIndex + 1 : null,
    total: rows.length,
  };
}

// ---------- التحالفات ----------

function myAlliance(db, accountId) {
  const row = db
    .prepare(
      `SELECT al.*, m.role FROM alliance_members m JOIN alliances al ON al.id = m.alliance_id WHERE m.account_id = ?`
    )
    .get(accountId);
  return row || null;
}

function createAlliance(db, accountId, name, tag) {
  const cleanTag = String(tag || '').trim().toUpperCase().slice(0, 5);
  const cleanName = String(name || '').trim().slice(0, 28);
  if (cleanTag.length < 2) throw new GameError('اكتب تاج من حرفين على الأقل.');
  if (!cleanName) throw new GameError('اكتب اسم التحالف.');
  if (myAlliance(db, accountId)) throw new GameError('انت في تحالف خلاص.');
  const exists = db.prepare('SELECT id FROM alliances WHERE tag = ?').get(cleanTag);
  if (exists) throw new GameError('التاج ده مستخدم — اختار تاج تاني.');

  const cost = CONFIG.economy.alliance.createCostDollars;
  const account = db.prepare('SELECT dollars FROM accounts WHERE id = ?').get(accountId);
  if (account.dollars < cost) throw new GameError(`إنشاء تحالف بيكلف ${cost} دولار.`);

  const now = Date.now();
  db.prepare('UPDATE accounts SET dollars = dollars - ? WHERE id = ?').run(cost, accountId);
  const info = db.prepare('INSERT INTO alliances (tag, name, owner_id, created_at) VALUES (?, ?, ?, ?)')
    .run(cleanTag, cleanName, accountId, now);
  db.prepare('INSERT INTO alliance_members (account_id, alliance_id, role, joined_at) VALUES (?, ?, ?, ?)')
    .run(accountId, info.lastInsertRowid, 'owner', now);
  return { ok: true, message: `التحالف ${cleanName} [${cleanTag}] اتفتح.` };
}

function joinAlliance(db, accountId, tag) {
  const cleanTag = String(tag || '').trim().toUpperCase();
  const alliance = db.prepare('SELECT * FROM alliances WHERE tag = ?').get(cleanTag);
  if (!alliance) throw new GameError('مفيش تحالف بالتاج ده.');
  if (myAlliance(db, accountId)) throw new GameError('انت في تحالف خلاص.');
  const count = db.prepare('SELECT COUNT(*) AS n FROM alliance_members WHERE alliance_id = ?').get(alliance.id).n;
  if (count >= CONFIG.economy.alliance.maxMembers) throw new GameError('التحالف مليان — جرّب تحالف تاني من القائمة.');
  const seededOwner = String(alliance.owner_id || '').startsWith('npc-');
  db.prepare('INSERT INTO alliance_members (account_id, alliance_id, role, joined_at) VALUES (?, ?, ?, ?)')
    .run(accountId, alliance.id, seededOwner ? 'owner' : 'member', Date.now());
  if (seededOwner) {
    db.prepare('UPDATE alliances SET owner_id = ? WHERE id = ?').run(accountId, alliance.id);
    return { ok: true, message: `دخلت تحالف ${alliance.name} وانت قايده دلوقتي.` };
  }
  return { ok: true, message: `دخلت تحالف ${alliance.name}.` };
}

function leaveAlliance(db, accountId) {
  const membership = myAlliance(db, accountId);
  if (!membership) throw new GameError('انت مش في تحالف.');
  db.prepare('DELETE FROM alliance_members WHERE account_id = ?').run(accountId);
  if (membership.role === 'owner') {
    const next = db.prepare('SELECT account_id FROM alliance_members WHERE alliance_id = ? ORDER BY joined_at LIMIT 1')
      .get(membership.id);
    if (next) {
      db.prepare("UPDATE alliance_members SET role = 'owner' WHERE account_id = ?").run(next.account_id);
      db.prepare('UPDATE alliances SET owner_id = ? WHERE id = ?').run(next.account_id, membership.id);
    } else {
      db.prepare('DELETE FROM alliances WHERE id = ?').run(membership.id);
      db.prepare('DELETE FROM alliance_messages WHERE alliance_id = ?').run(membership.id);
    }
  }
  return { ok: true, message: 'خرجت من التحالف.' };
}

function allianceChat(db, accountId, text) {
  const membership = myAlliance(db, accountId);
  if (!membership) throw new GameError('انت مش في تحالف.');
  const body = String(text || '').trim().slice(0, 200);
  if (!body) throw new GameError('اكتب رسالة.');
  db.prepare('INSERT INTO alliance_messages (alliance_id, account_id, text, ts) VALUES (?, ?, ?, ?)')
    .run(membership.id, accountId, body, Date.now());
  return { ok: true, message: 'الرسالة اتبعتت.' };
}

function helpJob(db, accountId, jobId) {
  const membership = myAlliance(db, accountId);
  if (!membership) throw new GameError('انت مش في تحالف.');
  const job = db.prepare('SELECT * FROM jobs WHERE id = ?').get(Number(jobId));
  if (!job) throw new GameError('الشغلانة دي خلصت.');
  const ownerMember = db
    .prepare('SELECT account_id FROM alliance_members WHERE account_id = ? AND alliance_id = ?')
    .get(job.account_id, membership.id);
  if (!ownerMember) throw new GameError('الشغلانة دي مش لعضو في تحالفك.');
  if (job.account_id === accountId) throw new GameError('مينفعش تساعد نفسك.');
  const helped = db.prepare('SELECT 1 FROM job_helps WHERE job_id = ? AND helper_id = ?').get(job.id, accountId);
  if (helped) throw new GameError('ساعدت في الشغلانة دي خلاص.');

  const now = Date.now();
  const remaining = Math.max(0, job.finish_at - now);
  const cut = Math.max(CONFIG.economy.alliance.minHelpSeconds * 1000, remaining * CONFIG.economy.alliance.helpPercent);
  db.prepare('UPDATE jobs SET finish_at = MAX(?, finish_at - ?) WHERE id = ?').run(now, cut, job.id);
  db.prepare('INSERT INTO job_helps (job_id, helper_id, ts) VALUES (?, ?, ?)').run(job.id, accountId, now);
  return { ok: true, message: 'ساعدت في الشغلانة.' };
}

// ---------- حالة العالم ----------

function worldState(db, accountId) {
  const now = Date.now();
  ensureCityTile(db, accountId);
  const myPos = cityTileOf(db, accountId);

  const cities = db
    .prepare(
      `SELECT a.id, a.name, a.tile_id, a.shield_until, al.tag, al.name AS alliance_name
       FROM accounts a
       LEFT JOIN alliance_members m ON m.account_id = a.id
       LEFT JOIN alliances al ON al.id = m.alliance_id
       WHERE a.tile_id <> ''`
    )
    .all();
  const cityByTile = {};
  for (const city of cities) cityByTile[city.tile_id] = city;
  const occupations = db.prepare('SELECT tile_id, account_id FROM occupations').all();
  const occByTile = {};
  for (const occ of occupations) occByTile[occ.tile_id] = occ.account_id;

  const names = {};
  for (const city of cities) names[city.id] = city.name;

  const tiles = [];
  for (let y = 0; y < MAP.height; y++) {
    for (let x = 0; x < MAP.width; x++) {
      const id = tileId(x, y);
      const type = tileType(x, y);
      const city = cityByTile[id];
      const occOwner = occByTile[id];
      tiles.push({
        id,
        x,
        y,
        type,
        field: FIELD_TYPES[type] || null,
        fieldLabel: FIELD_LABELS[type] || null,
        city: city
          ? {
              id: city.id,
              name: city.name,
              tag: city.tag || null,
              mine: city.id === accountId,
              shield: (city.shield_until || 0) > now,
              distance: myPos ? distance(myPos, { x, y }) : null,
              defensePower: game.playerDefensePower(db, city.id),
            }
          : null,
        occupiedByMe: occOwner === accountId,
        occupiedByOther: !!occOwner && occOwner !== accountId,
        occupiedByName: occOwner && occOwner !== accountId ? names[occOwner] || 'لاعب' : null,
        distance: myPos ? distance(myPos, { x, y }) : null,
        mine: myPos && myPos.x === x && myPos.y === y,
      });
    }
  }

  const marches = myMarches(db, accountId).map((march) => ({
    id: march.id,
    kind: march.kind,
    outgoing: march.attacker_id === accountId,
    tileId: march.tile_id,
    arriveAt: march.arrive_at,
    remaining: Math.max(0, Math.ceil((march.arrive_at - now) / 1000)),
    opponent: march.attacker_id === accountId
      ? names[march.defender_id] || 'مدينة'
      : names[march.attacker_id] || 'لاعب',
  }));

  const levels = game.buildingLevels(db, accountId);
  const alliance = myAlliance(db, accountId);
  let allianceState = null;
  if (alliance) {
    const members = db
      .prepare(
        `SELECT m.account_id, m.role, a.name, m.joined_at FROM alliance_members m
         JOIN accounts a ON a.id = m.account_id WHERE m.alliance_id = ? ORDER BY m.joined_at`
      )
      .all(alliance.id);
    const jobRows = db
      .prepare(
        `SELECT j.id, j.account_id, j.kind, j.key, j.count, j.finish_at FROM jobs j
         WHERE j.account_id IN (SELECT account_id FROM alliance_members WHERE alliance_id = ?)`
      )
      .all(alliance.id);
    const helps = db.prepare('SELECT job_id FROM job_helps WHERE helper_id = ?').all(accountId).map((r) => r.job_id);
    allianceState = {
      id: alliance.id,
      tag: alliance.tag,
      name: alliance.name,
      role: alliance.role,
      members: members.map((member) => {
        const job = jobRows.find((j) => j.account_id === member.account_id);
        return {
          id: member.account_id,
          name: member.name,
          role: member.role,
          power: game.powerScore(db, member.account_id),
          mine: member.account_id === accountId,
          job: job
            ? {
                id: job.id,
                label: job.kind === 'building' ? 'ترقية مبنى' : `تدريب ${job.count}`,
                remaining: Math.max(0, Math.ceil((job.finish_at - now) / 1000)),
                helped: helps.includes(job.id),
              }
            : null,
        };
      }),
      messages: db
        .prepare(
          `SELECT id, account_id, text, ts FROM alliance_messages WHERE alliance_id = ? ORDER BY ts DESC LIMIT ?`
        )
        .all(alliance.id, CONFIG.economy.alliance.chatLimit)
        .map((m) => ({ ...m, name: names[m.account_id] || 'عضو', mine: m.account_id === accountId }))
        .reverse(),
    };
  }

  settleWars(db, now);
  const leaderboardState = leaderboard(db, accountId);
  const allianceWar = alliance ? warState(db, alliance.id, accountId) : null;
  if (allianceState && allianceWar && allianceWar.id) {
    const points = db
      .prepare('SELECT account_id, points FROM war_points WHERE war_id = ?')
      .all(allianceWar.id);
    const byId = new Map(points.map((row) => [row.account_id, row.points]));
    allianceState.members = allianceState.members.map((member) => ({
      ...member,
      warPoints: byId.get(member.id) || 0,
    }));
    allianceState.members.sort((a, b) => b.warPoints - a.warPoints || b.power - a.power);
  }
  if (allianceState) {
    const history = db
      .prepare(
        `SELECT * FROM alliance_wars WHERE (attacker_id = ? OR defender_id = ?) AND status = 'done'
         ORDER BY end_at DESC LIMIT 3`
      )
      .all(alliance.id, alliance.id);
    allianceState.history = history.map((war) => {
      const opponentId = war.attacker_id === alliance.id ? war.defender_id : war.attacker_id;
      const opponent = db.prepare('SELECT name, tag FROM alliances WHERE id = ?').get(opponentId);
      const myScore = war.attacker_id === alliance.id ? war.score_a : war.score_b;
      const theirScore = war.attacker_id === alliance.id ? war.score_b : war.score_a;
      return {
        opponent: opponent ? opponent.name : 'تحالف',
        opponentTag: opponent ? opponent.tag : '',
        myScore,
        theirScore,
        won: myScore >= theirScore,
        endedAt: war.end_at,
      };
    });
    const totals = db
      .prepare(
        `SELECT al.id, al.tag, SUM(0) AS z FROM alliances al GROUP BY al.id`
      )
      .all()
      .map((row) => {
        const ids = db.prepare('SELECT account_id FROM alliance_members WHERE alliance_id = ?').all(row.id);
        return { id: row.id, score: ids.reduce((sum, m) => sum + game.powerScore(db, m.account_id), 0) };
      });
    totals.sort((a, b) => b.score - a.score);
    const index = totals.findIndex((row) => row.id === alliance.id);
    allianceState.rank = {
      position: index >= 0 ? index + 1 : null,
      total: totals.length,
      power: index >= 0 ? totals[index].score : 0,
    };
  }
  const mySupport = db
    .prepare('SELECT troops FROM supports WHERE from_id = ?')
    .all(accountId)
    .reduce((sum, row) => sum + Object.values(JSON.parse(row.troops || '{}')).reduce((a, b) => a + b, 0), 0);
  const garrison = supportArmy(db, accountId);
  const garrisonTotal = Object.values(garrison).reduce((a, b) => a + b, 0);
  const city = game.getCity(db, accountId);

  return {
    rank: { ...leaderboardState, score: game.powerScore(db, accountId) },
    war: allianceWar,
    support: {
      sent: mySupport,
      received: garrisonTotal,
      receivedTroops: garrison,
      limit: CONFIG.economy.allianceWar.supportLimitTroops,
    },
    traps: (city && city.traps) || 0,
    map: {
      width: MAP.width,
      height: MAP.height,
      tiles,
      myTileId: myPos ? tileId(myPos.x, myPos.y) : null,
      maxFields: maxFieldsFor(levels),
      fieldsUsed: occupiedCount(db, accountId),
      fieldRates: fieldRates(db, accountId),
      travelSecondsPerTile: MAP.travelSecondsPerTile,
    },
    marches,
    alliance: allianceState,
    alliances: allianceState ? null : safeBrowse(db, null),
    rivals: allianceState ? safeBrowse(db, allianceState.tag) : null,
    shield: {
      active: shieldOf(db, accountId) > now,
      until: shieldOf(db, accountId),
    },
    pvp: {
      lootPercent: CONFIG.economy.pvp.lootPercent,
      newPlayerShieldHours: CONFIG.economy.pvp.newPlayerShieldHours,
    },
    fieldOutputPerHour: MAP.fieldOutputPerHour,
  };
}


// تحالفات جاهزة: بنزرعها مرة واحدة، ولو اللاعب الحقيقي انضم بيبقى هو القايد
function seedAlliances(db) {
  const list = CONFIG.seedAlliances || [];
  if (!list.length) return;
  const now = Date.now();
  for (const entry of list) {
    try {
      let alliance = db.prepare('SELECT * FROM alliances WHERE tag = ?').get(entry.tag);
      const ownerId = 'npc-' + entry.tag.toLowerCase() + '-1';
      if (alliance && alliance.name !== entry.name && String(alliance.owner_id || '').startsWith('npc-')) {
        db.prepare('UPDATE alliances SET name = ? WHERE id = ?').run(entry.name, alliance.id);
        alliance.name = entry.name;
      }
      if (!alliance) {
        for (let i = 0; i < entry.members.length; i += 1) {
          const id = 'npc-' + entry.tag.toLowerCase() + '-' + (i + 1);
          const exists = db.prepare('SELECT 1 AS ok FROM accounts WHERE id = ?').get(id);
          if (!exists) {
            db.prepare('INSERT INTO accounts (id, token, name, dollars, created_at) VALUES (?, ?, ?, 0, ?)')
              .run(id, 'npc-token-' + entry.tag.toLowerCase() + '-' + (i + 1), entry.members[i], now);
            // مستويات مختلفة لكل عضو عشان القوة في القايمة تبان حقيقية مش رقم واحد متكرر
            const built = db.prepare("SELECT 1 AS ok FROM buildings WHERE account_id = ? AND key = 'castle'").get(id);
            if (!built) {
              const rows = [
                ['castle', 2 + i],
                ['barracks', 2 + i],
                ['wall', 1 + i],
              ];
              for (const [key, level] of rows) {
                db.prepare('INSERT INTO buildings (account_id, key, level) VALUES (?, ?, ?)').run(id, key, level);
              }
            }
          }
        }
        const info = db
          .prepare('INSERT INTO alliances (tag, name, owner_id, created_at) VALUES (?, ?, ?, ?)')
          .run(entry.tag, entry.name, ownerId, now);
        alliance = { id: Number(info.lastInsertRowid) };
      }
      // بنصلّح أي نقص: عضو اتمسح حسابه أو خرج من التحالف بيرجع تاني
      const ownerRow = db.prepare('SELECT owner_id FROM alliances WHERE id = ?').get(alliance.id);
      const ownerIsNpc = String((ownerRow && ownerRow.owner_id) || '').startsWith('npc-');
      for (let i = 0; i < entry.members.length; i += 1) {
        const id = 'npc-' + entry.tag.toLowerCase() + '-' + (i + 1);
        const accountExists = db.prepare('SELECT 1 AS ok FROM accounts WHERE id = ?').get(id);
        if (!accountExists) {
          db.prepare('INSERT INTO accounts (id, token, name, dollars, created_at) VALUES (?, ?, ?, 0, ?)')
            .run(id, 'npc-token-' + entry.tag.toLowerCase() + '-' + (i + 1), entry.members[i], now);
          const built = db.prepare("SELECT 1 AS ok FROM buildings WHERE account_id = ? AND key = 'castle'").get(id);
          if (!built) {
            for (const [key, level] of [['castle', 2 + i], ['barracks', 2 + i], ['wall', 1 + i]]) {
              db.prepare('INSERT INTO buildings (account_id, key, level) VALUES (?, ?, ?)').run(id, key, level);
            }
          }
        }
        // الاسم بيتزامن مع الإعدادات (لو اتغيّر بعد ما الحساب اتعمل)
        const named = db.prepare('SELECT name FROM accounts WHERE id = ?').get(id);
        if (named && named.name !== entry.members[i]) {
          db.prepare('UPDATE accounts SET name = ? WHERE id = ?').run(entry.members[i], id);
        }
        const member = db.prepare('SELECT 1 AS ok FROM alliance_members WHERE account_id = ?').get(id);
        if (!member) {
          db.prepare('INSERT INTO alliance_members (account_id, alliance_id, role, joined_at) VALUES (?, ?, ?, ?)')
            .run(id, alliance.id, i === 0 && ownerIsNpc ? 'owner' : 'member', now + i);
        }
      }
    } catch (err) {
      console.error('[world] seedAlliances ' + entry.tag + ' failed:', err.message);
    }
  }
}

// تحالفات مقترحة للاعب اللي لسه مش في تحالف
// (بنبني الشرط لوحده بدل (? IS NULL OR ...) لأن Postgres مش بيعرف نوع باراميتر في IS NULL)
function browseAlliances(db, excludeTag) {
  const where = excludeTag ? 'WHERE al.tag <> ?' : '';
  const params = excludeTag ? [String(excludeTag)] : [];
  const rows = db
    .prepare(
      `SELECT al.tag, al.name, COUNT(m.account_id) AS members
         FROM alliances al
         LEFT JOIN alliance_members m ON m.alliance_id = al.id
        ${where}
        GROUP BY al.id
        ORDER BY members DESC, al.created_at ASC
        LIMIT 8`
    )
    .all(...params);
  return rows.map((row) => ({ tag: row.tag, name: row.name, members: row.members }));
}

// لو قائمة التحالفات وقعت لأي سبب، منسيبش اللعبة كلها تقع معاها
function safeBrowse(db, excludeTag) {
  try {
    return browseAlliances(db, excludeTag);
  } catch (err) {
    console.error('[world] browseAlliances failed:', err.message);
    return [];
  }
}

module.exports = {
  tileId,
  tileType,
  parseTile,
  ensureCityTile,
  cityTileOf,
  resolveMarches,
  occupyField,
  releaseField,
  scoutCity,
  attackCity,
  createAlliance,
  joinAlliance,
  leaveAlliance,
  allianceChat,
  helpJob,
  myAlliance,
  declareWar,
  warState,
  leaderboard,
  seedAlliances,
  supportArmy,
  sendSupport,
  recallSupport,
  settleWars,
  addWarPoints,
  worldState,
  defenderPower,
  maxFieldsFor,
  fieldRates,
};
