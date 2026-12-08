// 3.0 商业模型 ROI 计算器（v0.4：¥3 支持者会员 + 打赏 + 增值服务）
// 用法：node prd/tools/roi-3.0.mjs
// 输出：prd/drafts/3.0/roi-tables.md（供 BUSINESS.md 引用/复核）

import fs from 'node:fs';
import path from 'node:path';

const CFG = {
  price: 3,              // 月付标价
  annualPrice: 30,       // 年付价（10 个月）
  annualShare: 0.20,     // 年付占比
  netRate: 0.76,         // 扣渠道 15% + 税 6% + 退款 2% + 坏账 1%
  team: 3,
  head: 12000,           // 每人每月全包
  tools: 1000,           // 工具/法务/财务
  content: 2000,         // 内容/设计外包
  computePerMember: 0.45,// 增值服务变动算力/存储
  computeFixed: 2000,    // 渲染池/模型 API 保底/观测
  freeComputePerMau: 0.015, // 免费用户预览算力
  oneTime: 300000,       // 上线前外部现金投入（不含内部人力）
  churn: 0.06,           // 月流失
  tipRate: 0.02,         // 每月打赏人数 / MAU
  tipAvg: 6,             // 打赏客单
  mauExit: 100000,
  membersExit: 10000,
};

// 基础服务器：单地域、托管 PG/PostGIS、Redis、OSS/CDN，含 20% 峰值余量
const INFRA = [
  [10000, 1500],
  [50000, 5000],
  [100000, 9000],
  [150000, 13000],
  [200000, 16000],
  [250000, 19000],
  [300000, 22000],
  [500000, 35000],
  [1000000, 60000],
];

function infra(mau) {
  if (mau <= INFRA[0][0]) return INFRA[0][1];
  for (let i = 1; i < INFRA.length; i++) {
    const [x1, y1] = INFRA[i - 1];
    const [x2, y2] = INFRA[i];
    if (mau <= x2) return y1 + ((mau - x1) * (y2 - y1)) / (x2 - x1);
  }
  return INFRA[INFRA.length - 1][1];
}

const blended = (p = CFG.price, share = CFG.annualShare) =>
  p * (1 - share) + ((p * 10) / 12) * share;

function steady({
  mau = 100000,
  members = 10000,
  price = CFG.price,
  netRate = CFG.netRate,
  head = CFG.head,
  team = CFG.team,
  computePerMember = CFG.computePerMember,
  computeFixed = CFG.computeFixed,
  oneTime = CFG.oneTime,
  content = CFG.content,
  tools = CFG.tools,
  tipRate = CFG.tipRate,
  tipAvg = CFG.tipAvg,
} = {}) {
  const p = blended(price);
  const membershipGross = members * p;
  const membershipNet = membershipGross * netRate;
  const tipsGross = mau * tipRate * tipAvg;
  const tipsNet = tipsGross * netRate;
  const gross = membershipGross + tipsGross;
  const net = membershipNet + tipsNet;
  const infraCost = infra(mau);
  const compute =
    members * computePerMember + computeFixed + mau * CFG.freeComputePerMau;
  const teamCost = team * head;
  const cost = teamCost + infraCost + compute + tools + content;
  const profit = net - cost;
  return {
    p,
    membershipGross,
    membershipNet,
    tipsGross,
    tipsNet,
    gross,
    net,
    infraCost,
    compute,
    teamCost,
    cost,
    profit,
    opRoi: (net - cost) / cost,
    projectRoi: (net * 12 - cost * 12 - oneTime) / (cost * 12 + oneTime),
    annualProfit: profit * 12,
    margin: net ? profit / net : 0,
  };
}

function breakEvenMembers(mau, opts = {}) {
  const s = steady({ ...opts, mau, members: 0 });
  const contrib =
    s.p * (opts.netRate ?? CFG.netRate) -
    (opts.computePerMember ?? CFG.computePerMember);
  return (s.cost - s.tipsNet) / contrib;
}

function breakEvenMau(conv, opts = {}) {
  let lo = 1000;
  let hi = 2000000;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    const s = steady({ ...opts, mau: mid, members: mid * conv });
    if (s.profit >= 0) hi = mid;
    else lo = mid;
  }
  return hi;
}

function ramp(opts = {}) {
  const rows = [];
  let cum = 0;
  for (let m = 1; m <= 12; m++) {
    const mau = CFG.mauExit * Math.pow(m / 12, 1.5);
    const conv = Math.min(0.10, 0.02 + 0.08 * Math.pow(m / 12, 1.2));
    const members = mau * conv;
    const s = steady({ ...opts, mau, members });
    const oneTime = m === 1 ? (opts.oneTime ?? CFG.oneTime) : 0;
    const cash = s.net - s.cost - oneTime;
    cum += cash;
    rows.push({
      m,
      mau,
      conv,
      members,
      membershipNet: s.membershipNet,
      tipsNet: s.tipsNet,
      gross: s.gross,
      net: s.net,
      cost: s.cost,
      oneTime,
      profit: s.net - s.cost,
      cash,
      cum,
    });
  }
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  const revenue = sum('net');
  const opCost = sum('cost');
  const projectCost = opCost + (opts.oneTime ?? CFG.oneTime);
  return {
    rows,
    revenue,
    opCost,
    projectCost,
    opProfit: revenue - opCost,
    projectProfit: revenue - projectCost,
    opRoi: (revenue - opCost) / opCost,
    projectRoi: (revenue - projectCost) / projectCost,
    avgMau: sum('mau') / 12,
    avgMembers: sum('members') / 12,
    maxFunding: -Math.min(...rows.map((r) => r.cum)),
    paybackMonth: (() => {
      const r = rows.find((x) => x.cum >= 0);
      return r ? r.m : null;
    })(),
  };
}

const fmt = (n, d = 0) =>
  n.toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d });
const money = (n, d = 0) => `¥${fmt(n, d)}`;
const pct = (n, d = 1) => `${(n * 100).toFixed(d)}%`;

function table(headers, rows) {
  return [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');
}

const base = steady();
const beMembers100k = breakEvenMembers(100000);
const beMau10 = breakEvenMau(0.10);
const beMau10Lean = breakEvenMau(0.10, { head: 10000 });
const bePen200k = breakEvenMembers(200000) / 200000;
const bePen250k = breakEvenMembers(250000) / 250000;
const bePen300k = breakEvenMembers(300000) / 300000;
const y1 = ramp();
const y1Lean = ramp({ head: 10000 });

const scale = [
  [100000, 10000],
  [150000, 15000],
  [200000, 20000],
  [250000, 25000],
  [300000, 30000],
  [500000, 50000],
];

const memberSens = [5000, 8000, 10000, 12000, 15000, 20000, 24000, 26000];
const priceSens = [3, 4, 5, 6, 8];
const headSens = [8000, 10000, 12000, 15000, 18000];
const computeSens = [0.2, 0.45, 0.8, 1.2];
const netRateSens = [0.66, 0.71, 0.76, 0.81];
const tipRateSens = [0, 0.01, 0.02, 0.03];
const tipAvgSens = [3, 6, 10];

const out = [];

out.push('# 3.0 ROI 计算表（v0.4）');
out.push('');
out.push('> 由 `prd/tools/roi-3.0.mjs` 生成。基准：10 万 MAU / 1 万会员 / ¥3 月付（20% 年付 ¥30）/ 打赏 2% MAU×¥6 / 3 人 / 净收入率 76% / 一次性 30 万。');
out.push('');

out.push('## 0. 基准稳态（10 万 MAU / 1 万会员）');
out.push('');
out.push(table(
  ['项', '月', '年'],
  [
    ['会员毛收入', money(base.membershipGross), money(base.membershipGross * 12)],
    ['打赏毛收入', money(base.tipsGross), money(base.tipsGross * 12)],
    ['会员净收入', money(base.membershipNet), money(base.membershipNet * 12)],
    ['打赏净收入', money(base.tipsNet), money(base.tipsNet * 12)],
    ['净收入合计', money(base.net), money(base.net * 12)],
    ['人力', money(base.teamCost), money(base.teamCost * 12)],
    ['基础服务器', money(base.infraCost), money(base.infraCost * 12)],
    ['算力/存储（含免费预览）', money(base.compute), money(base.compute * 12)],
    ['工具/法务/财务', money(CFG.tools), money(CFG.tools * 12)],
    ['内容/设计外包', money(CFG.content), money(CFG.content * 12)],
    ['成本合计', money(base.cost), money(base.cost * 12)],
    ['净贡献', money(base.profit), money(base.annualProfit)],
    ['经营 ROI', pct(base.opRoi), '—'],
    ['项目 ROI（含一次性 30 万）', pct(base.projectRoi), '—'],
  ],
));
out.push('');
out.push(`- 混合 ARPPU：¥${base.p.toFixed(2)}/月（20% 年付按 ¥30/年折算）`);
out.push(`- 单会员净收入：¥${(base.p * CFG.netRate).toFixed(2)}/月；单会员变动算力：¥${CFG.computePerMember.toFixed(2)}/月；单会员贡献：¥${(base.p * CFG.netRate - CFG.computePerMember).toFixed(2)}/月`);
out.push(`- 打赏净收入：¥${(CFG.tipRate * CFG.tipAvg * CFG.netRate).toFixed(2)}/MAU/月；10 万 MAU 为 ¥${fmt(base.tipsNet)}/月`);
out.push(`- 10 万 MAU 下打平所需会员：${fmt(beMembers100k)} 人（渗透率 ${pct(beMembers100k / 100000)}）`);
out.push(`- 10% 渗透下打平所需 MAU：${fmt(beMau10)}（3 人 ¥12k/月）；若 ¥10k/月：${fmt(beMau10Lean)}`);
out.push('');

out.push('## 1. 规模路径（10% 渗透，¥3 + 打赏）');
out.push('');
out.push(table(
  ['MAU', '会员', '会员净收入/月', '打赏净收入/月', '净收入/月', '成本/月', '净贡献/月', '经营 ROI', '年净贡献'],
  scale.map(([mau, members]) => {
    const s = steady({ mau, members });
    return [fmt(mau), fmt(members), money(s.membershipNet), money(s.tipsNet), money(s.net), money(s.cost), money(s.profit), pct(s.opRoi), money(s.annualProfit)];
  }),
));
out.push('');

out.push('## 2. 12 个月爬坡（第 12 月达到 10 万 MAU / 1 万会员）');
out.push('');
out.push(table(
  ['月', 'MAU', '渗透率', '会员', '会员净收入', '打赏净收入', '净收入', '成本', '月净贡献', '累计现金'],
  y1.rows.map((r) => [
    `M${r.m}`,
    fmt(r.mau),
    pct(r.conv),
    fmt(r.members),
    money(r.membershipNet),
    money(r.tipsNet),
    money(r.net),
    money(r.cost),
    money(r.profit),
    money(r.cum),
  ]),
));
out.push('');
out.push(`- 首年平均 MAU：${fmt(y1.avgMau)}；平均会员：${fmt(y1.avgMembers)}`);
out.push(`- 首年净收入：${money(y1.revenue)}；经营成本：${money(y1.opCost)}；一次性：${money(CFG.oneTime)}`);
out.push(`- 首年经营净贡献：${money(y1.opProfit)}；项目净贡献：${money(y1.projectProfit)}`);
out.push(`- 首年经营 ROI：${pct(y1.opRoi)}；项目 ROI：${pct(y1.projectRoi)}`);
out.push(`- 最大现金缺口：${money(y1.maxFunding)}；回本月：${y1.paybackMonth ?? '首年未回本'}`);
out.push('');
out.push('### 2.1 若人力 ¥10k/月（3 人）');
out.push('');
out.push(table(
  ['项', '基准 ¥12k', '精益 ¥10k'],
  [
    ['首年净收入', money(y1.revenue), money(y1Lean.revenue)],
    ['首年经营成本', money(y1.opCost), money(y1Lean.opCost)],
    ['首年项目净贡献', money(y1.projectProfit), money(y1Lean.projectProfit)],
    ['首年项目 ROI', pct(y1.projectRoi), pct(y1Lean.projectRoi)],
    ['最大现金缺口', money(y1.maxFunding), money(y1Lean.maxFunding)],
  ],
));
out.push('');

out.push('## 3. 敏感性：10 万 MAU 下的月净贡献');
out.push('');
out.push('### 3.1 会员数（¥3，3 人 ¥12k）');
out.push('');
out.push(table(
  ['会员', '渗透率', '会员净收入/月', '打赏净收入/月', '净收入/月', '成本/月', '净贡献/月', '经营 ROI'],
  memberSens.map((members) => {
    const s = steady({ mau: 100000, members });
    return [fmt(members), pct(members / 100000), money(s.membershipNet), money(s.tipsNet), money(s.net), money(s.cost), money(s.profit), pct(s.opRoi)];
  }),
));
out.push('');
out.push('### 3.2 规模 × 渗透矩阵（月净贡献，3 人 ¥12k）');
out.push('');
out.push(table(
  ['MAU \\ 渗透率', '6%', '8%', '10%', '12%'],
  [100000, 150000, 200000, 250000, 300000].map((mau) => [
    fmt(mau),
    ...[0.06, 0.08, 0.10, 0.12].map((conv) => {
      const s = steady({ mau, members: mau * conv });
      return money(s.profit);
    }),
  ]),
));
out.push('');
out.push(`> 读法：200k MAU 约 ${pct(bePen200k)} 渗透接近打平；250k 约 ${pct(bePen250k)}；300k 约 ${pct(bePen300k)}。规模增长必须与渗透率同时守住。`);
out.push('');

out.push('### 3.3 价格（1 万会员，3 人 ¥12k）');
out.push('');
out.push(table(
  ['月价', '混合 ARPPU', '会员净收入/月', '打赏净收入/月', '净收入/月', '净贡献/月', '经营 ROI'],
  priceSens.map((price) => {
    const s = steady({ mau: 100000, members: 10000, price });
    return [`¥${price}`, `¥${s.p.toFixed(2)}`, money(s.membershipNet), money(s.tipsNet), money(s.net), money(s.profit), pct(s.opRoi)];
  }),
));
out.push('');
out.push('### 3.4 打赏渗透率（10 万 MAU，客单 ¥6）');
out.push('');
out.push(table(
  ['打赏人数/MAU', '打赏净收入/月', '净收入/月', '净贡献/月', '经营 ROI'],
  tipRateSens.map((r) => {
    const s = steady({ mau: 100000, members: 10000, tipRate: r });
    return [pct(r), money(s.tipsNet), money(s.net), money(s.profit), pct(s.opRoi)];
  }),
));
out.push('');
out.push('### 3.5 打赏客单（10 万 MAU，2% 渗透）');
out.push('');
out.push(table(
  ['客单', '打赏净收入/月', '净收入/月', '净贡献/月', '经营 ROI'],
  tipAvgSens.map((a) => {
    const s = steady({ mau: 100000, members: 10000, tipAvg: a });
    return [`¥${a}`, money(s.tipsNet), money(s.net), money(s.profit), pct(s.opRoi)];
  }),
));
out.push('');
out.push('### 3.6 人力单价（3 人）');
out.push('');
out.push(table(
  ['每人全包/月', '人力/月', '成本/月', '净贡献/月', '经营 ROI'],
  headSens.map((head) => {
    const s = steady({ mau: 100000, members: 10000, head });
    return [money(head), money(s.teamCost), money(s.cost), money(s.profit), pct(s.opRoi)];
  }),
));
out.push('');
out.push('### 3.7 单会员变动算力');
out.push('');
out.push(table(
  ['算力/会员/月', '算力合计/月', '成本/月', '净贡献/月', '经营 ROI'],
  computeSens.map((c) => {
    const s = steady({ mau: 100000, members: 10000, computePerMember: c });
    return [`¥${c.toFixed(2)}`, money(s.compute), money(s.cost), money(s.profit), pct(s.opRoi)];
  }),
));
out.push('');
out.push('### 3.8 净收入率（渠道/税/退款）');
out.push('');
out.push(table(
  ['净收入率', '场景', '净收入/月', '净贡献/月', '经营 ROI'],
  netRateSens.map((r) => {
    const s = steady({ mau: 100000, members: 10000, netRate: r });
    const label = r === 0.66 ? '渠道 30%' : r === 0.71 ? '渠道 20%' : r === 0.76 ? '渠道 15%（基准）' : '渠道 10%';
    return [pct(r), label, money(s.net), money(s.profit), pct(s.opRoi)];
  }),
));
out.push('');

out.push('## 4. 用户口径对比（1 万会员不变）');
out.push('');
out.push(table(
  ['口径', 'MAU', '会员/MAU', '净收入/月', '成本/月', '净贡献/月'],
  [
    ['A：10 万 MAU / 1 万会员', '100,000', '10.0%', money(steady({ mau: 100000, members: 10000 }).net), money(steady({ mau: 100000, members: 10000 }).cost), money(steady({ mau: 100000, members: 10000 }).profit)],
    ['B：10 万注册 / 3.5 万 MAU / 1 万会员', '35,000', '28.6%', money(steady({ mau: 35000, members: 10000 }).net), money(steady({ mau: 35000, members: 10000 }).cost), money(steady({ mau: 35000, members: 10000 }).profit)],
    ['C：10 万注册 / 3.5 万 MAU / 3,500 会员（10%）', '35,000', '10.0%', money(steady({ mau: 35000, members: 3500 }).net), money(steady({ mau: 35000, members: 3500 }).cost), money(steady({ mau: 35000, members: 3500 }).profit)],
  ],
));
out.push('');

out.push('## 5. 单位经济与 LTV');
out.push('');
const contrib = base.p * CFG.netRate - CFG.computePerMember;
const contribPlusTips = contrib + (CFG.tipRate * CFG.tipAvg * CFG.netRate) / 0.10;
const ltv = (base.p * CFG.netRate) / CFG.churn;
out.push(table(
  ['项', '值', '说明'],
  [
    ['单会员月净收入', `¥${(base.p * CFG.netRate).toFixed(2)}`, '¥2.90 × 76%'],
    ['单会员月变动算力', `¥${CFG.computePerMember.toFixed(2)}`, '报告/灯光图/存储/重试'],
    ['单会员月贡献', `¥${contrib.toFixed(2)}`, '净收入 − 变动算力'],
    ['打赏净收入/MAU', `¥${(CFG.tipRate * CFG.tipAvg * CFG.netRate).toFixed(2)}`, '2% × ¥6 × 76%'],
    ['10% 渗透下每会员合计贡献', `¥${contribPlusTips.toFixed(2)}`, '会员贡献 + 打赏分摊'],
    ['月流失', pct(CFG.churn), '目标 6%（续费率 94%）'],
    ['会员生命周期', `${(1 / CFG.churn).toFixed(1)} 个月`, '1 / 流失率'],
    ['LTV（仅会员）', `¥${ltv.toFixed(0)}`, '净收入 × 生命周期'],
    ['CAC ¥10 / ¥20 / ¥30 回本期', `${(10 / contrib).toFixed(1)} / ${(20 / contrib).toFixed(1)} / ${(30 / contrib).toFixed(1)} 个月`, 'CAC / 会员贡献'],
    ['LTV/CAC（CAC ¥20）', `${(ltv / 20).toFixed(1)}`, '≥3 为健康'],
  ],
));
out.push('');

out.push('## 6. 盈亏平衡');
out.push('');
out.push(table(
  ['条件', '结果', '说明'],
  [
    ['10 万 MAU，3 人 ¥12k', `${fmt(beMembers100k)} 会员（${pct(beMembers100k / 100000)}）`, '固定成本 5.15 万/月，含打赏 0.91 万'],
    ['10 万 MAU，3 人 ¥10k', `${fmt(breakEvenMembers(100000, { head: 10000 }))} 会员（${pct(breakEvenMembers(100000, { head: 10000 }) / 100000)}）`, '固定成本 4.55 万/月'],
    ['10% 渗透，3 人 ¥12k', `${fmt(beMau10)} MAU`, '约 2.4 万会员'],
    ['10% 渗透，3 人 ¥10k', `${fmt(beMau10Lean)} MAU`, '约 2.3 万会员'],
    ['10% 渗透，价格 ¥5', `${fmt(breakEvenMau(0.10, { price: 5 }))} MAU`, '价格从 ¥3 到 ¥5，平衡点显著下移'],
  ],
));
out.push('');

out.push('## 7. 收入拆分（10 万 MAU / 1 万会员，年化）');
out.push('');
out.push(table(
  ['项', '金额/年', '占比'],
  [
    ['会员毛收入', money(base.membershipGross * 12), `${pct(base.membershipGross / base.gross)}`],
    ['打赏毛收入', money(base.tipsGross * 12), `${pct(base.tipsGross / base.gross)}`],
    ['合计毛收入', money(base.gross * 12), '100%'],
    ['华为 IAP 15%', money(base.gross * 12 * 0.15), '15%'],
    ['增值税 6%', money(base.gross * 12 * 0.06), '6%'],
    ['退款 2%', money(base.gross * 12 * 0.02), '2%'],
    ['坏账/对账 1%', money(base.gross * 12 * 0.01), '1%'],
    ['净收入', money(base.net * 12), `${pct(CFG.netRate)}`],
  ],
));
out.push('');

out.push('## 8. 关键假设');
out.push('');
out.push(table(
  ['假设', '基准', '说明'],
  [
    ['月付价', '¥3', '年付 ¥30（10 个月）'],
    ['年付占比', '20%', '混合 ARPPU ¥2.90'],
    ['打赏渗透', '2% MAU/月', '客单 ¥6；净收入率同上'],
    ['净收入率', '76%', '渠道 15% + 税 6% + 退款 2% + 坏账 1%'],
    ['3 人全包', '¥12,000/人/月', '精益 ¥10k，市场 ¥15–18k'],
    ['基础服务器', '随 MAU 插值', '10 万 MAU ¥9,000/月；20 万 ¥16,000；30 万 ¥22,000'],
    ['单会员变动算力', '¥0.45/月', '周/月/季报 + 灯光图 + 存储 + 重试'],
    ['固定算力', '¥2,000/月', '渲染池/模型 API 保底/观测'],
    ['免费预览', '¥0.015/MAU/月', '10 万 MAU ¥1,500/月'],
    ['内容外包', '¥2,000/月', '模板/插画/印刷打样'],
    ['一次性', '¥300,000', '地图授权/设计/合规/测试/首批内容/预备'],
    ['月流失', '6%', '续费率 94%'],
  ],
));
out.push('');

fs.writeFileSync(path.resolve('prd/drafts/3.0/roi-tables.md'), out.join('\n'), 'utf8');
console.log('written prd/drafts/3.0/roi-tables.md');
console.log(JSON.stringify({
  base: {
    membershipGross: base.membershipGross,
    tipsGross: base.tipsGross,
    net: base.net,
    cost: base.cost,
    profit: base.profit,
    opRoi: base.opRoi,
    projectRoi: base.projectRoi,
  },
  beMembers100k,
  beMau10,
  beMau10Lean,
  beMau10Tip1: breakEvenMau(0.10, { tipRate: 0.01 }),
  beMau10Tip0: breakEvenMau(0.10, { tipRate: 0 }),
  scale: scale.map(([mau, members]) => {
    const s = steady({ mau, members });
    return { mau, members, net: s.net, cost: s.cost, profit: s.profit, opRoi: s.opRoi, annualProfit: s.annualProfit };
  }),
  y1: { revenue: y1.revenue, opCost: y1.opCost, projectProfit: y1.projectProfit, opRoi: y1.opRoi, projectRoi: y1.projectRoi, maxFunding: y1.maxFunding, avgMau: y1.avgMau, avgMembers: y1.avgMembers },
  y1Lean: { projectProfit: y1Lean.projectProfit, projectRoi: y1Lean.projectRoi, maxFunding: y1Lean.maxFunding },
}, null, 2));
