#!/usr/bin/env node
/**
 * 生产数据核对：某个账号的领地为什么是 0。
 *
 * 直接读主存储 db.json（JSON 仍是权威数据源），把「运动记录 / 领地 / 账本 / 通知 / 变化」
 * 五份数据按运动层并排打出来，用来判断：
 *   - 结算真的发放过领地（sessions.result=granted），但 territories 里没有 → 领地被删除或从未落库；
 *   - territories 里有，但 /me 读取的另一份数据（PG）没有 → 读镜像滞后；
 *   - 账本里有 whole_lost / abandon → 领地被别人圈走或自己放弃了。
 *
 * 用法（在服务器上，用服务账号读数据文件）：
 *   sudo -u lim node scripts/inspect-user.mjs --user 昵称
 *   sudo -u lim node scripts/inspect-user.mjs --user-id <uuid>
 *   sudo -u lim node scripts/inspect-user.mjs --user 昵称 --data /var/lib/land-enclosure/db.json
 *
 * 只读，不写任何文件。
 */

import fs from 'node:fs';
import path from 'node:path';

const SPORTS = ['run', 'ride', 'walk'];
const SPORT_LABEL = { run: '跑步', ride: '骑行', walk: '步行' };

function parseArgs(argv) {
  const args = { data: '/var/lib/land-enclosure/db.json', user: '', userId: '' };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === '--data' && value !== undefined) {
      args.data = value;
      i++;
    } else if (key === '--user' && value !== undefined) {
      args.user = value;
      i++;
    } else if (key === '--user-id' && value !== undefined) {
      args.userId = value;
      i++;
    } else if (key === '--help' || key === '-h') {
      console.log('用法: node scripts/inspect-user.mjs --user <昵称> [--data db.json] [--user-id uuid]');
      process.exit(0);
    }
  }
  return args;
}

function loadDb(file) {
  const resolved = path.resolve(file);
  if (!fs.existsSync(resolved)) {
    console.error(`数据文件不存在：${resolved}`);
    process.exit(1);
  }
  const text = fs.readFileSync(resolved, 'utf8').replace(/^\uFEFF/, '');
  try {
    return JSON.parse(text);
  } catch (error) {
    console.error(`数据文件不是合法 JSON：${resolved}（${error.message}）`);
    process.exit(1);
  }
}

function valuesOf(object) {
  return Object.values(object ?? {});
}

function round(value) {
  return Math.round(Number(value ?? 0));
}

function area(value) {
  const m2 = round(value);
  return m2 >= 10000 ? `${(m2 / 1000000).toFixed(2)} km²` : `${m2} m²`;
}

function shortId(id) {
  return String(id ?? '').slice(0, 8);
}

function iso(value) {
  if (typeof value !== 'string' || value.length === 0) {
    return '-';
  }
  return value.replace('T', ' ').replace('Z', '').slice(0, 16);
}

function pickUser(db, args) {
  const users = valuesOf(db.users);
  if (args.userId.length > 0) {
    return users.find((user) => user.id === args.userId) ?? null;
  }
  if (args.user.length > 0) {
    const exact = users.filter((user) => user.nickname === args.user);
    if (exact.length === 1) {
      return exact[0];
    }
    const partial = users.filter((user) => String(user.nickname ?? '').includes(args.user));
    if (partial.length === 1) {
      return partial[0];
    }
    if (partial.length > 1) {
      console.log(`昵称「${args.user}」匹配到多个账号，请用 --user-id 指定：`);
      for (const user of partial) {
        console.log(`  ${user.id}  ${user.nickname}  注册于 ${iso(user.createdAt)}`);
      }
      process.exit(0);
    }
    return null;
  }
  return null;
}

function printUsers(db) {
  const users = valuesOf(db.users);
  console.log(`账号数：${users.length}`);
  for (const user of users) {
    const territories = valuesOf(db.territories).filter((item) => item.userId === user.id).length;
    const sessions = valuesOf(db.sessions).filter((item) => item.userId === user.id).length;
    console.log(`  ${user.id}  ${user.nickname}  领地 ${territories} / 运动 ${sessions}  注册于 ${iso(user.createdAt)}`);
  }
}

const args = parseArgs(process.argv.slice(2));
const db = loadDb(args.data);

if (args.user.length === 0 && args.userId.length === 0) {
  console.log('没有指定账号，先列出全部账号（加 --user 昵称 或 --user-id uuid 查看单个账号）。\n');
  printUsers(db);
  process.exit(0);
}

const user = pickUser(db, args);
if (user === null) {
  console.error(`没找到账号：${args.userId.length > 0 ? args.userId : args.user}`);
  console.error('可用账号：');
  printUsers(db);
  process.exit(1);
}

const territories = valuesOf(db.territories).filter((item) => item.userId === user.id);
const sessions = valuesOf(db.sessions).filter((item) => item.userId === user.id);
const ledger = (db.ledger ?? []).filter((item) => item.userId === user.id);
const notifications = (db.notifications ?? []).filter((item) => item.userId === user.id);
const changes = (db.changes ?? []).filter((item) => item.userId === user.id);

console.log(`账号：${user.nickname}  ${user.id}`);
console.log(`注册：${iso(user.createdAt)}`);
console.log('');

console.log('三层并排（运动 / 已闭合 / 当前领地 / 领地面积）');
for (const sport of SPORTS) {
  const s = sessions.filter((item) => item.sport === sport);
  const finished = s.filter((item) => item.status === 'finished');
  const granted = finished.filter((item) => item.result === 'granted');
  const t = territories.filter((item) => item.sport === sport);
  const totalArea = t.reduce((sum, item) => sum + Number(item.areaM2 ?? 0), 0);
  console.log(`  ${SPORT_LABEL[sport]}  运动 ${s.length}（已结束 ${finished.length}）/ 闭合 ${granted.length}` +
    ` / 当前领地 ${t.length} 块（${area(totalArea)}）`);
  for (const item of granted) {
    console.log(`      闭合记录 ${item.id}  开始 ${iso(item.startedAt)}  发放 ${area(item.grantedAreaM2)}` +
      `  净增 ${area(item.netGainM2)}`);
  }
}
console.log('');

console.log('当前领地明细');
if (territories.length === 0) {
  console.log('  （没有领地）');
}
for (const item of territories) {
  const events = Array.isArray(item.lineageEvents) ? item.lineageEvents : [];
  const last = events.length > 0 ? events[events.length - 1] : null;
  console.log(`  ${shortId(item.id)}  ${SPORT_LABEL[item.sport] ?? item.sport}  ${area(item.areaM2)}` +
    `  取得 ${iso(item.acquiredAt)}  更新 ${iso(item.updatedAt)}  revision ${item.revision ?? 1}` +
    `  编年史 ${events.length} 条${last === null ? '' : `（最近：${last.type} ${iso(last.at)}）`}`);
}
console.log('');

function tally(list, key, filter) {
  const map = new Map();
  for (const item of list) {
    if (filter !== undefined && !filter(item)) {
      continue;
    }
    const name = item[key];
    map.set(name, (map.get(name) ?? 0) + 1);
  }
  return map;
}

console.log('账本（事件 / 次数 / 面积）');
const ledgerEvents = tally(ledger, 'event');
if (ledgerEvents.size === 0) {
  console.log('  （没有账本）');
}
for (const [event, count] of ledgerEvents) {
  const sum = ledger.filter((item) => item.event === event)
    .reduce((total, item) => total + Number(item.areaM2 ?? 0), 0);
  console.log(`  ${event}  ${count} 次  ${area(sum)}`);
}
console.log('');

console.log('通知（事件 / 次数）');
const notificationEvents = tally(notifications, 'event');
if (notificationEvents.size === 0) {
  console.log('  （没有通知）');
}
for (const [event, count] of notificationEvents) {
  console.log(`  ${event}  ${count} 次`);
}
console.log('');

console.log('近 10 条领地变化');
const recentChanges = changes.slice(-10);
if (recentChanges.length === 0) {
  console.log('  （没有变化记录）');
}
for (const item of recentChanges) {
  console.log(`  ${iso(item.at)}  ${SPORT_LABEL[item.sport] ?? item.sport}  ${item.type}  ${area(item.areaM2)}`);
}
console.log('');

// 判断：有闭合记录却没有领地时，把可能的原因摊开。
const grantedCount = sessions.filter((item) => item.status === 'finished' && item.result === 'granted').length;
if (grantedCount > 0 && territories.length === 0) {
  console.log('结论：有闭合记录但没有领地。按账本/通知继续判断：');
  const lost = ledgerEvents.get('whole_lost') ?? 0;
  const abandoned = ledgerEvents.get('abandon') ?? 0;
  if (lost > 0 || abandoned > 0) {
    console.log(`  - 账本里有 whole_lost ${lost} 次 / abandon ${abandoned} 次：领地被别人整块圈走或自己放弃了，` +
      '当前 0 块是正确的，可以在「我的 > 失地」里看到对手昵称。');
  } else {
    console.log('  - 账本里没有失去/放弃记录：领地是在结算之后被直接删掉的（清理脚本、数据回滚或人工删除）。');
    console.log('    可以对比 /var/lib/land-enclosure/backups 里的历史快照确认是哪次操作。');
  }
} else if (grantedCount > 0 && territories.length > 0) {
  console.log('结论：闭合记录和领地都在，数据一致。若 /me 仍显示 0 块，检查服务端是否开了 PG_READ_ME=1 而镜像落后。');
}
