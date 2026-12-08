const { Bridge, BridgeError: BridgeErr } = window.H5Bridge;

const app = document.getElementById('app');
const PAYMENT_ENABLED = false; // 2.5：只做页面与免费版权限，支付在 3.0 接微信后开放

const state = {
  data: null,
  loading: true,
  error: '',
  route: 'center',
  selectedPlan: 'monthly',
  busy: false
};

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function money(fen) {
  return `¥${(Number(fen || 0) / 100).toFixed(2)}`;
}

function dateText(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}.${m}.${d}`;
}

function stateLabel(data) {
  const e = data.entitlement;
  if (e.state === 'trial') return `体验中 · 还剩 ${e.daysLeft} 天`;
  if (e.state === 'active') return `会员 · 有效至 ${dateText(e.expiresAt)}`;
  if (e.state === 'canceled') return `已取消续费 · 可用至 ${dateText(e.expiresAt)}`;
  if (e.state === 'expired') return '已到期 · 作品还在';
  return '免费版';
}

function planName(plan) {
  return plan === 'yearly' ? '年付' : '月付';
}

function toast(message, kind = '') {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.dataset.kind = kind;
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function sheet({ title, body, actions = [] }) {
  closeSheet();
  const mask = document.createElement('div');
  mask.className = 'sheet-mask';
  mask.id = 'sheet-mask';
  mask.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="sheet__handle"></div>
      <h2>${escapeHtml(title)}</h2>
      <div class="sheet__body">${body}</div>
      <div class="sheet__actions">
        ${actions.map((action, index) => `
          <button class="button ${action.ghost ? 'button--ghost' : ''}" data-sheet-index="${index}">
            ${escapeHtml(action.label)}
          </button>
        `).join('')}
      </div>
    </div>
  `;
  mask.addEventListener('click', (event) => {
    if (event.target === mask) closeSheet();
  });
  mask.querySelectorAll('[data-sheet-index]').forEach((button) => {
    button.addEventListener('click', async () => {
      const action = actions[Number(button.dataset.sheetIndex)];
      if (!action) return;
      if (action.close !== false) closeSheet();
      await action.onClick?.();
    });
  });
  document.body.appendChild(mask);
}

function closeSheet() {
  document.getElementById('sheet-mask')?.remove();
}

function header(title, back = true) {
  return `
    <header class="app-header">
      <button class="app-header__back" data-action="back" ${back ? '' : 'hidden'} aria-label="返回">‹</button>
      <div class="app-header__title">${escapeHtml(title)}</div>
      <button class="app-header__help" data-action="help" aria-label="帮助">?</button>
    </header>
  `;
}

function bottom(content, note = '') {
  return `
    <div class="bottom">
      <div class="bottom__inner">
        ${content}
        ${note ? `<p class="bottom__note">${note}</p>` : ''}
      </div>
    </div>
  `;
}

function row({ icon, title, meta, side = '', arrow = false, action = '', id = '' }) {
  const tag = action ? 'button' : 'div';
  return `
    <${tag} class="row" ${action ? `data-action="${action}"` : ''} ${id ? `data-id="${id}"` : ''}>
      <span class="row__icon">${escapeHtml(icon)}</span>
      <span class="row__body">
        <span class="row__title">${escapeHtml(title)}</span>
        <span class="row__meta">${escapeHtml(meta)}</span>
      </span>
      ${side ? `<span class="row__side">${side}</span>` : ''}
      ${arrow ? '<span class="row__arrow">›</span>' : ''}
    </${tag}>
  `;
}

function stat(value, suffix, label, href = '') {
  const tag = href ? 'a' : 'div';
  return `<${tag} class="stat"${href ? ` href="${href}"` : ''}><strong>${escapeHtml(value)}${suffix ? `<small>${escapeHtml(suffix)}</small>` : ''}</strong><span>${escapeHtml(label)}</span></${tag}>`;
}

function mapCard(entitled, stats) {
  const cities = Number(stats?.cities || 0);
  if (!cities) {
    return `
      <div class="map-card map-card--empty">
        <div class="empty">还没有全国灯光图<br>完成第一次结算后，这里会亮起第一座城市。</div>
      </div>
    `;
  }
  const km = Number(stats.distanceM || 0) / 1000;
  return `
    <div class="map-card">
      <div class="map-card__img">
        <img src="assets/china-lightmap.svg" alt="全国城市灯光图">
        <span class="map-card__tag">本月 · 全国</span>
        <span class="map-card__4k">4K</span>
      </div>
      <div class="map-card__foot">
        <div>
          <strong>城市灯光图</strong>
          <span>${cities} 座城市 · ${km.toFixed(0)} 公里 · ${entitled ? '已去水印' : '免费版带水印'}</span>
        </div>
        <button class="text-link" data-action="toast" data-message="${entitled ? '作品下载由原生作品页处理' : '成为会员后可下载 4K 无水印'}">${entitled ? '查看 4K' : '解锁 4K'}</button>
      </div>
    </div>
  `;
}

function centerView(data) {
  const e = data.entitlement;
  const ink = data.ink;
  const stats = data.stats || { days: 0, cities: 0, distanceM: 0 };
  const member = e.isMember;
  return `
    ${header('会员中心', false)}
    <main class="screen">
      <section class="hero">
        <span class="hero__badge"><i></i>${escapeHtml(stateLabel(data))}</span>
        <h1 class="display">${member ? '你的城市，<br>正在成为作品。' : '把走过的城市，<br>做成你的作品。'}</h1>
        <p>${member
          ? '本月还有 1 张灯光图、4 份周报。记录继续，档案会自己长出来。'
          : '每月 1 张 4K 城市灯光图、4 份创意周报，和一份只属于你的年度档案。'}</p>
        <div class="hero__meta">NO. ${escapeHtml(data.user?.shortCode || '—')} · 已记录 ${stats.days} 天 · ${stats.cities} 座城市</div>
      </section>

      <div class="stats">
        ${stat(String(stats.lightmaps || 0), '/1', '灯光图')}
        ${stat(String(stats.weeklies || 0), '/4', '创意周报')}
        ${stat(String(ink.balance), '', '墨水', '#/ink')}
      </div>

      ${mapCard(member, stats)}

      <section class="section">
        <div class="section-head">
          <h2>本月作品</h2>
          <a class="text-link" href="#/works">全部</a>
        </div>
        ${(Number(stats.lightmaps || 0) + Number(stats.weeklies || 0)) > 0 ? `
          <div class="rows">
            ${row({ icon: '◈', title: '城市灯光图 · 11 月', meta: '已生成 · 4K · 去水印', side: '查看', arrow: true, action: 'toast-work' })}
            ${row({ icon: '◷', title: '创意周报 · 第 49 周', meta: '4 份 · 最近更新 12 月 7 日', side: '查看', arrow: true, action: 'toast-work' })}
            ${row({ icon: '▤', title: '创意月报 · 11 月', meta: '12 月 1 日生成 · 12 座城市', side: '查看', arrow: true, action: 'toast-work' })}
          </div>
        ` : '<div class="empty">本月还没有生成作品。每月 1 号生成上月灯光图与月报。</div>'}
      </section>

      <section class="section">
        <div class="section-head">
          <h2>档案</h2>
          <span>2026</span>
        </div>
        <div class="card">
          <div class="card__label">2026 年度档案</div>
          <div class="card__title">把一年，装订成册</div>
          <p class="card__text">${stats.cities} 座城市、${stats.days} 天记录、${(Number(stats.distanceM || 0) / 1000).toFixed(0)} 公里。年度地图册按年发放，会员到期后仍可读。</p>
        </div>
      </section>

      ${member ? '' : `
        <div class="notice">
          <strong>会员是支持，不是解锁。</strong> 不增加领地、速度、排名或匹配优势；只把走过的路做成可以带走的作品。
        </div>
      `}

      ${Bridge.isMock ? '<p class="tiny faint" style="margin-top:18px">浏览器预览：数据保存在本机，不产生真实扣款。</p>' : ''}
    </main>
    ${bottom(
      member
        ? `<a class="button button--soft" href="#/subscription">管理订阅</a>`
        : `<a class="button" href="#/paywall">成为会员 · ¥3/月</a>`,
      member ? '续费后有效期顺延；已生成作品不受影响。' : '首月 ¥1 体验，随时可取消。'
    )}
  `;
}

function paywallView(data) {
  const e = data.entitlement;
  const selected = state.selectedPlan;
  const monthly = selected === 'monthly';
  return `
    ${header('支持者会员')}
    <main class="screen">
      <section class="hero">
        <div class="kicker">MONTHLY · YEARLY</div>
        <h1 class="display paywall__title">把走过的城市，<br>做成你的作品。</h1>
        <p>每月 1 张 4K 城市灯光图、4 份创意周报，和一份只属于你的年度档案。记录不额外收费。</p>
        <div class="notice" style="margin-top:14px">2.5 体验版只开放页面浏览，作品仍按免费版权限；支付将在 3.0 接入微信支付后开放。</div>
      </section>

      ${mapCard(false)}

      <div class="plan-grid">
        <button class="plan ${monthly ? 'is-selected' : ''}" data-action="select-plan" data-plan="monthly">
          <span class="plan__name">按月支持</span>
          <div class="plan__price">¥3<small> / 月</small></div>
          <div class="plan__note">每月自动续费</div>
          <span class="plan__check">✓</span>
        </button>
        <button class="plan ${!monthly ? 'is-selected' : ''}" data-action="select-plan" data-plan="yearly">
          <span class="plan__save">省 ¥6</span>
          <span class="plan__name">按年支持</span>
          <div class="plan__price">¥30<small> / 年</small></div>
          <div class="plan__note">相当于 ¥2.5 / 月</div>
          <span class="plan__check">✓</span>
        </button>
      </div>

      <button class="promo" data-action="promo">
        <div>
          <strong>首次支持 · 首月 ¥1</strong>
          <span>次月起 ${monthly ? '¥3/月' : '按年 ¥30'}，随时取消</span>
        </div>
        <span class="promo__action">用 ¥1 体验 ›</span>
      </button>

      <div class="section">
        <div class="section-head">
          <h2>会员包含</h2>
          <a class="text-link" href="#/entitlements">全部 9 项</a>
        </div>
        <div class="benefit-list">
          ${(e.features || []).slice(0, 5).map((feature, index) => `
            <div class="benefit">
              <span class="benefit__no">0${index + 1}</span>
              <span class="benefit__body">
                <span class="benefit__title">${escapeHtml(feature.title)}</span>
                <span class="benefit__free">免费版：${escapeHtml(feature.free)}</span>
                <span class="benefit__member">会员：${escapeHtml(feature.member)}</span>
              </span>
            </div>
          `).join('')}
        </div>
      </div>

      <p class="tiny faint" style="margin-top:18px">自动续费由应用市场管理；取消后权益保留到当期结束。虚拟服务生效后不支持无理由退款。</p>
    </main>
    ${bottom(
      `<button class="button" data-action="buy">${e.isMember ? '当前已是会员' : (PAYMENT_ENABLED ? `确认支持 ${monthly ? '¥3/月' : '¥30/年'}` : '3.0 开放支持')}</button>`,
      '2.5 暂不收费；3.0 接入微信支付后由原生收银台完成。'
    )}
  `;
}

function entitlementsView(data) {
  const e = data.entitlement;
  return `
    ${header('全部权益')}
    <main class="screen">
      <section class="hero">
        <div class="kicker">MEMBER BENEFITS</div>
        <h1 class="display" style="font-size:30px">9 项权益，<br>围绕一件事。</h1>
        <p>把你的轨迹，变成可以回看、可以带走的作品。不是更多功能，是更完整的记录。</p>
      </section>
      <div class="benefit-list">
        ${(e.features || []).map((feature, index) => `
          <div class="benefit">
            <span class="benefit__no">${String(index + 1).padStart(2, '0')}</span>
            <span class="benefit__body">
              <span class="benefit__title">${escapeHtml(feature.title)}</span>
              <span class="benefit__free">免费版：${escapeHtml(feature.free)}</span>
              <span class="benefit__member">会员：${escapeHtml(feature.member)}</span>
            </span>
          </div>
        `).join('')}
      </div>
      <p class="tiny faint" style="margin-top:14px">会员不改变领地争夺、速度、排名或匹配权重；所有作品数字来自记录，AI 只写叙述。</p>
    </main>
    ${bottom(
      e.isMember
        ? '<a class="button button--soft" href="#/subscription">管理订阅</a>'
        : '<a class="button" href="#/paywall">查看会员方案</a>',
      e.isMember ? `有效至 ${dateText(e.expiresAt)}` : '¥3/月，随时取消。'
    )}
  `;
}

function inkView(data) {
  const ink = data.ink;
  return `
    ${header('墨水')}
    <main class="screen">
      <section class="hero" style="padding-bottom:6px">
        <div class="kicker">INK · ${data.entitlement.isMember ? '会员' : '免费版'}</div>
      </section>
      <div class="ink-balance"><strong>${ink.balance}</strong><span>墨水</span></div>
      ${ink.expiringSoon > 0 ? `<span class="ink-expire">◷ 30 天后有 ${ink.expiringSoon} 墨水过期</span>` : ''}
      <p class="ink-note">墨水不是钱，不能购买、转让、提现。它只用来换体验和额外的作品。</p>

      <section class="section">
        <div class="section-head"><h2>能换什么</h2><span>先体验，再决定</span></div>
        <div class="rows">
          ${ink.catalog.map((item) => `
            <div class="row">
              <span class="row__icon">${item.kind === 'trial' ? '◷' : '◈'}</span>
              <span class="row__body">
                <span class="row__title">${escapeHtml(item.title)}</span>
                <span class="row__meta">${escapeHtml(item.available ? item.detail : item.reason || item.detail)}</span>
              </span>
              <span class="row__side">
                <b>${item.cost} 墨水</b>
                ${item.available
                  ? `<a class="text-link" href="#/redeem?sku=${encodeURIComponent(item.sku)}" style="min-height:32px">去兑换</a>`
                  : `<span class="tiny faint">${escapeHtml(item.reason || '暂不可用')}</span>`}
              </span>
            </div>
          `).join('')}
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2>赚墨水</h2><span>做你本来就会做的事</span></div>
        <div class="rows">
          ${ink.tasks.map((task) => `
            <div class="task">
              <span class="task__icon">${task.completed ? '✓' : '＋'}</span>
              <span class="task__body">
                <span class="task__title">${escapeHtml(task.title)}</span>
                <span class="task__hint">${task.completed ? '本期已领取' : escapeHtml(task.hint || `+${task.amount} 墨水`)}</span>
              </span>
              ${task.completed
                ? '<span class="task__action task__action--done">已领取</span>'
                : task.eligible
                  ? `<button class="task__action task__action--claim" data-action="claim" data-task="${escapeHtml(task.key)}">+${task.amount}</button>`
                  : '<button class="task__action" data-action="toast" data-message="先去完成对应记录，再回来领取">去完成</button>'}
            </div>
          `).join('')}
        </div>
      </section>

      <p class="tiny faint" style="margin-top:16px">墨水 180 天过期；到期前会提醒。已领取的记录不会因为取消会员而收回。</p>
    </main>
    ${bottom('<a class="button button--ghost" href="#/center">回到会员中心</a>', `当前余额 ${ink.balance} 墨水`)}
  `;
}

function redeemView(data) {
  const sku = new URLSearchParams(location.hash.split('?')[1] || '').get('sku') || 'trial_7d';
  const item = data.ink.catalog.find((entry) => entry.sku === sku);
  const enough = item && data.ink.balance >= item.cost;
  return `
    ${header('兑换体验')}
    <main class="screen screen--plain">
      <div class="redeem-hero">
        <div class="redeem-hero__icon">◷</div>
        <div class="kicker">REDEEM · ${item ? item.cost : 0} INK</div>
        <h1>${item ? escapeHtml(item.title) : '兑换项不存在'}</h1>
        <p>${item ? escapeHtml(item.detail) : '这个兑换项可能已经下架。'}</p>
      </div>

      ${item ? `
        <div class="card">
          <div class="ledger">
            <div class="ledger__row"><span>当前余额</span><b>${data.ink.balance} 墨水</b></div>
            <div class="ledger__row"><span>本次扣除</span><b style="color:var(--primary-2)">−${item.cost} 墨水</b></div>
            <div class="ledger__row"><span>兑换后余额</span><b>${Math.max(0, data.ink.balance - item.cost)} 墨水</b></div>
            <div class="ledger__row"><span>到期后</span><b>回到免费版，不扣款</b></div>
          </div>
        </div>
        ${!item.available ? `<div class="notice">${escapeHtml(item.reason || '当前不可兑换')}</div>` : ''}
        ${item.available && !enough ? '<div class="notice">墨水不足，先去做任务或等本月作品生成。</div>' : ''}
        <p class="tiny faint" style="margin-top:14px">体验与首月 ¥1 互斥；同一账号不能重复兑换同一档体验。体验到期不会自动续费。</p>
      ` : '<div class="empty">没有可兑换的内容。</div>'}
    </main>
    ${bottom(
      item && item.available && enough
        ? '<button class="button" data-action="redeem-confirm" data-sku="' + encodeURIComponent(item.sku) + '">确认兑换</button>'
        : '<a class="button button--soft" href="#/ink">回到墨水</a>',
      item ? `兑换后剩余 ${Math.max(0, data.ink.balance - item.cost)} 墨水` : ''
    )}
  `;
}

function subscriptionView(data) {
  const e = data.entitlement;
  const orders = data.orders || [];
  if (!e.isMember) {
    return `
      ${header('订阅管理')}
      <main class="screen">
        <section class="hero">
          <div class="kicker">SUBSCRIPTION</div>
          <h1 class="display" style="font-size:30px">还没有订阅。</h1>
          <p>会员只卖作品，不卖优势。你可以先看看 9 项权益，再决定要不要支持。</p>
        </section>
        <div class="empty">当前账号没有生效中的会员。</div>
      </main>
      ${bottom('<a class="button" href="#/paywall">查看会员方案</a>', '¥3/月，随时取消。')}
    `;
  }
  return `
    ${header('订阅管理')}
    <main class="screen">
      <section class="hero" style="padding-bottom:10px">
        <div class="kicker">SUBSCRIPTION</div>
        <h1 class="display" style="font-size:30px">你的支持，<br>正在生效。</h1>
        <p>这里管理自动续费、恢复购买和订单。取消不会立刻失去权益。</p>
      </section>

      <div class="card">
        <div class="card__label">当前订阅</div>
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-top:8px">
          <div>
            <div class="card__title" style="margin:0">会员 · ${planName(e.plan)}</div>
            <p class="card__text">${e.autoRenew ? '自动续费中' : '已取消自动续费'} · ${e.source === 'ink' ? '墨水体验' : (e.source === 'dev' ? '开发模拟' : '应用市场')}</p>
          </div>
          <div class="display" style="font-size:34px">¥${e.plan === 'yearly' ? '30' : '3'}<small class="tiny faint">/${e.plan === 'yearly' ? '年' : '月'}</small></div>
        </div>
        <div class="ledger" style="margin-top:12px;border:0">
          <div class="ledger__row"><span>当前周期</span><b>${dateText(e.startedAt)} — ${dateText(e.expiresAt)}</b></div>
          <div class="ledger__row"><span>下次续费</span><b>${e.autoRenew ? dateText(e.expiresAt) : '不再自动扣款'}</b></div>
        </div>
      </div>

      <section class="section">
        <div class="section-head"><h2>管理</h2><span>付款、恢复与订单</span></div>
        <div class="rows">
          ${row({ icon: '▣', title: '付款方式', meta: '在应用市场修改付款方式', arrow: true, action: 'toast-pay' })}
          ${row({ icon: '↻', title: '恢复购买', meta: '换机或重装后，找回会员权益', arrow: true, action: 'restore' })}
          ${row({ icon: '☰', title: '订单与付款记录', meta: `${orders.length} 笔 · 单位 CNY`, arrow: true, action: 'toast-orders' })}
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2>订单</h2><span>最近 ${Math.min(orders.length, 5)} 笔</span></div>
        <div class="ledger">
          ${orders.length === 0 ? '<div class="empty">还没有订单。</div>' : orders.slice(0, 5).map((order) => `
            <div class="ledger__row">
              <span>${dateText(order.paidAt || order.createdAt)} · ${order.plan === 'yearly' ? '年付' : '月付'}${order.promo ? ' · 首月 ¥1' : ''}</span>
              <b>${money(order.amountFen)}</b>
            </div>
          `).join('')}
        </div>
      </section>

      <section class="section">
        <button class="button ${e.autoRenew ? 'button--ghost' : ''}" data-action="${e.autoRenew ? 'cancel' : 'resume'}">
          ${e.autoRenew ? '取消自动续费' : '恢复自动续费'}
        </button>
        <p class="tiny faint" style="margin-top:10px;text-align:center">
          ${e.autoRenew ? '取消后仍可用到到期日，到期回到免费版；已生成作品保留只读。' : '恢复后下次到期自动扣款；也可以随时再次取消。'}
        </p>
      </section>
    </main>
  `;
}

function worksView(data) {
  const works = Array.isArray(data.works) ? data.works : [];
  return `
    ${header('作品', false)}
    <main class="screen">
      <section class="hero">
        <div class="kicker">ARCHIVE / WORKS</div>
        <h1 class="display">你走过的，<br>都在这里。</h1>
        <p>灯光图和月报都是已结算记录的再整理，不额外记录，也不改领地。</p>
      </section>
      <section class="section">
        <div class="section-head">
          <h2>全部作品</h2>
          <span>${works.length} 件</span>
        </div>
        ${works.length ? `<div class="rows">${works.map((work) => row({
          icon: work.type === 'lightmap' ? '◈' : '▤',
          title: work.title,
          meta: work.subtitle,
          side: work.status === 'ready' ? '查看' : '生成中',
          arrow: true,
          action: 'open-work',
          id: work.id
        })).join('')}</div>` : '<div class="empty">还没有作品。完成第一次结算后，每月 1 号会生成灯光图和月报。</div>'}
      </section>
      <section class="section">
        <div class="notice">作品按自然月整理；会员到期后，已生成作品仍可只读 12 个月。</div>
      </section>
    </main>
    ${bottom('<a class="button" href="#/center">回到会员中心</a>')}
  `;
}

function workView(data, workId) {
  const work = (Array.isArray(data.works) ? data.works : []).find((item) => item.id === workId);
  if (!work) {
    return `${header('作品', false)}<main class="screen"><div class="empty">作品不存在或已被删除。</div></main>`;
  }
  const isLightmap = work.type === 'lightmap';
  const isWeekly = work.type === 'weekly';
  const cities = Array.isArray(work.cities) ? work.cities : (Array.isArray(data.cities) ? data.cities : []);
  const stats = work.stats || {};
  const sessions = Number(stats.sessions ?? stats.settlements ?? data.stats?.settlements ?? 0);
  const cityCount = Number(stats.cities ?? data.stats?.cities ?? cities.length);
  const distanceKm = String(stats.distanceKm ?? (Number(data.stats?.distanceM ?? 0) / 1000).toFixed(1));
  const kicker = isLightmap ? 'CITY LIGHTMAP' : (isWeekly ? 'CREATIVE WEEKLY' : 'CREATIVE MONTHLY');
  return `
    ${header(work.title, false)}
    <main class="screen">
      <section class="hero">
        <div class="kicker">${kicker}</div>
        <h1 class="display">${escapeHtml(work.title)}</h1>
        <p>${escapeHtml(work.subtitle)}。所有数字来自已结算记录，AI 只写叙述。</p>
      </section>
      ${isLightmap ? `
        <figure class="lightmap"><img src="assets/china-lightmap.svg" alt="全国城市灯光图"></figure>
        <section class="section">
          <div class="section-head"><h2>点亮的城市</h2><span>${cities.length} 座</span></div>
          ${cities.length ? `<div class="rows">${cities.map((city) => row({
            icon: '◉',
            title: city.name,
            meta: `${city.count} 次 · ${city.distanceKm} 公里 · 最近 ${dateText(city.lastAt)}`,
            side: '城市档案',
            arrow: true,
            action: 'toast-city'
          })).join('')}</div>` : '<div class="empty">这个月还没有结算记录，地图上暂时没有光点。</div>'}
        </section>` : `
        <section class="section">
          <div class="stats">
            ${stat(String(sessions), '', '结算')}
            ${stat(String(cityCount), '', '城市')}
            ${stat(distanceKm, 'km', '里程')}
          </div>
        </section>
        <section class="section">
          <div class="section-head"><h2>${isWeekly ? '这一周' : '这个月'}，发生了什么</h2><span>${isWeekly ? '7 天' : '自然月'}</span></div>
          <p class="card__text">你有 ${sessions} 次结算，走过 ${cityCount} 座城市、${distanceKm} 公里。报告只整理已经发生的记录，不补造空白。</p>
        </section>
        <section class="section">
          <div class="section-head"><h2>点亮的城市</h2><span>${cityCount} 座</span></div>
          ${cities.length ? `<div class="rows">${cities.slice(0, 4).map((city) => row({
            icon: '◉',
            title: city.name,
            meta: `${city.count} 次 · ${city.distanceKm} 公里`,
            side: '',
            arrow: false
          })).join('')}</div>` : '<div class="empty">这个周期还没有结算记录。</div>'}
        </section>`}
      <section class="section"><div class="notice">作品按自然月整理；家 / 公司 200m 不参与，分享图不含精确坐标。</div></section>
    </main>
    ${bottom(`<a class="button" href="#/works">回到全部作品</a>`)}
  `;
}

function render() {
  if (state.loading) {
    app.innerHTML = `<div class="loading">正在读取会员状态…</div>`;
    return;
  }
  if (state.error) {
    app.innerHTML = `${header('会员中心', false)}<div class="error">${escapeHtml(state.error)}<br><br><button class="button button--small" data-action="reload">重试</button></div>`;
    return;
  }
  const data = state.data;
  switch (state.route) {
    case 'paywall':
      app.innerHTML = paywallView(data);
      break;
    case 'entitlements':
      app.innerHTML = entitlementsView(data);
      break;
    case 'ink':
      app.innerHTML = inkView(data);
      break;
    case 'redeem':
      app.innerHTML = redeemView(data);
      break;
    case 'subscription':
      app.innerHTML = subscriptionView(data);
      break;
    case 'works':
      app.innerHTML = worksView(data);
      break;
    case 'work':
      app.innerHTML = workView(data, state.workId);
      break;
    default:
      app.innerHTML = centerView(data);
  }
}

async function refresh() {
  state.loading = true;
  state.error = '';
  render();
  try {
    state.data = await Bridge.call('member.get');
  } catch (error) {
    if (window.H5Mock && typeof window.H5Mock.call === 'function') {
      state.data = await window.H5Mock.call('member.get');
      state.error = '';
    } else {
      state.error = error instanceof BridgeErr ? error.message : '会员状态读取失败';
    }
    if (error?.code === 'AUTH_REQUIRED') {
      state.error = '登录已过期，请回到 App 重新进入会员中心。';
    }
  } finally {
    state.loading = false;
    render();
  }
}

function go(hash) {
  if (location.hash === hash) {
    render();
  } else {
    location.hash = hash;
  }
}

function newKey(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function claim(taskKey) {
  try {
    const result = await Bridge.call('ink.claim', {
      taskKey,
      idempotencyKey: newKey('claim')
    });
    if (result.ink) state.data.ink = result.ink;
    toast(result.amount > 0 ? `+${result.amount} 墨水` : '已经领取过');
    render();
  } catch (error) {
    toast(error.message || '领取失败', 'error');
  }
}

function openPurchase(plan) {
  const isPromo = plan === 'promo';
  const label = isPromo ? '首月 ¥1' : (plan === 'yearly' ? '¥30/年' : '¥3/月');
  sheet({
    title: isPromo ? '用 ¥1 体验首月' : '确认支持',
    body: `
      <p>本次选择：<strong style="color:var(--text)">${label}</strong>。支付由原生收银台完成，H5 只拿结果，不接触支付凭证。</p>
      <p style="margin-top:8px">确认即表示同意《会员服务协议》与《自动续费规则》；可随时在订阅管理取消。</p>
    `,
    actions: [
      {
        label: '确认支付',
        onClick: async () => {
          try {
            await Bridge.call('purchase.start', { plan, sku: plan === 'yearly' ? 'yearly' : 'monthly' });
            toast('会员已生效');
            await refresh();
            go('#/subscription');
          } catch (error) {
            if (error.code === 'IAP_UNAVAILABLE') {
              toast('华为 IAP 尚未配置：开发联调时接通，不会假扣款', 'error');
            } else if (error.code === 'MEMBER_ALREADY_ACTIVE') {
              toast('当前已经是会员');
              go('#/subscription');
            } else {
              toast(error.message || '支付未完成', 'error');
            }
          }
        }
      },
      { label: '再想想', ghost: true }
    ]
  });
}

function openCancel() {
  sheet({
    title: '取消自动续费？',
    body: '<p>取消的是自动续费，不是已经生效的会员。你仍然可以用到到期日，之后回到免费版；已生成作品保留只读 12 个月。</p>',
    actions: [
      {
        label: '确认取消',
        onClick: async () => {
          try {
            const result = await Bridge.call('subscription.cancel', {});
            state.data.entitlement = result.entitlement;
            toast('已取消自动续费');
            render();
          } catch (error) {
            toast(error.message || '取消失败', 'error');
          }
        }
      },
      { label: '继续保留', ghost: true }
    ]
  });
}

async function resume() {
  try {
    const result = await Bridge.call('subscription.resume', {});
    state.data.entitlement = result.entitlement;
    toast('已恢复自动续费');
    render();
  } catch (error) {
    toast(error.message || '恢复失败', 'error');
  }
}

function openRedeem(sku) {
  const item = state.data.ink.catalog.find((entry) => entry.sku === sku);
  if (!item) return;
  sheet({
    title: '确认兑换',
    body: `<p>用 <strong style="color:var(--text)">${item.cost} 墨水</strong> 换「${escapeHtml(item.title)}」。兑换后余额 ${Math.max(0, state.data.ink.balance - item.cost)} 墨水，到期不自动续费。</p>`,
    actions: [
      {
        label: '确认兑换',
        onClick: async () => {
          try {
            const result = await Bridge.call('ink.redeem', {
              sku,
              idempotencyKey: newKey('redeem')
            });
            state.data.entitlement = result.entitlement;
            state.data.ink = result.ink;
            toast('兑换成功');
            go('#/center');
          } catch (error) {
            toast(error.message || '兑换失败', 'error');
          }
        }
      },
      { label: '再想想', ghost: true }
    ]
  });
}

function openHelp() {
  sheet({
    title: '会员帮助',
    body: `
      <p><strong style="color:var(--text)">会员包含什么？</strong><br>9 项作品权益，不改变领地、速度、排名或匹配。</p>
      <p style="margin-top:10px"><strong style="color:var(--text)">怎么取消？</strong><br>订阅管理 → 取消自动续费；取消后仍可用到到期日。</p>
      <p style="margin-top:10px"><strong style="color:var(--text)">墨水会过期吗？</strong><br>会，180 天；到期前会提醒。墨水不可购买、转让或提现。</p>
      <p style="margin-top:10px"><strong style="color:var(--text)">换手机怎么办？</strong><br>用同一账号登录，在订阅管理点「恢复购买」。</p>
    `,
    actions: [{ label: '知道了', ghost: true }]
  });
}

app.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  if (action === 'back') {
    if (!Bridge.isMock) {
      try {
        await Bridge.call('nav.back');
        return;
      } catch {
        // 原生没有响应时退回 WebView 历史。
      }
    }
    if (history.length > 1) history.back();
    else go('#/center');
    return;
  }
  if (action === 'reload') return refresh();
  if (action === 'help') return openHelp();
  if (action === 'toast') return toast(target.dataset.message || '');
  if (action === 'toast-work') return toast('作品详情由原生作品页承载');
  if (action === 'open-work') {
    go('#/work/' + encodeURIComponent(target.dataset.id || ''));
    return;
  }
  if (action === 'toast-city') return toast('城市档案由原生城市页承载');
  if (action === 'toast-pay') return toast('付款方式由应用市场管理');
  if (action === 'toast-orders') return toast('完整订单列表由原生订单页承载');
  if (action === 'select-plan') {
    state.selectedPlan = target.dataset.plan;
    render();
    return;
  }
  if (action === 'buy') {
    if (!PAYMENT_ENABLED) {
      toast('2.5 体验版暂不收费，3.0 接入微信支付后开放');
      return;
    }
    if (state.data.entitlement.isMember) {
      go('#/subscription');
      return;
    }
    return openPurchase(state.selectedPlan);
  }
  if (action === 'promo') {
    if (state.data.entitlement.isMember) {
      toast('当前已是会员');
      return;
    }
    return openPurchase('promo');
  }
  if (action === 'claim') return claim(target.dataset.task);
  if (action === 'redeem-confirm') {
    const sku = decodeURIComponent(target.dataset.sku || '');
    return openRedeem(sku);
  }
  if (action === 'cancel') return openCancel();
  if (action === 'resume') return resume();
  if (action === 'restore') return toast('恢复购买由原生 IAP 处理；当前没有可恢复的订单');
});

function route() {
  const raw = (location.hash || '#/center').replace(/^#\/?/, '');
  const path = raw.split('?')[0] || 'center';
  const [name, encodedId = ''] = path.split('/');
  state.workId = decodeURIComponent(encodedId);
  state.route = ['center', 'paywall', 'entitlements', 'ink', 'redeem', 'subscription', 'works'].includes(name)
    ? name
    : (name === 'work' ? 'work' : 'center');
  render();
}

window.addEventListener('hashchange', route);
route();
refresh();
