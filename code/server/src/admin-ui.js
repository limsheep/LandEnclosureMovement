/**
 * 极简反馈管理后台，单文件 HTML（无外部依赖）。
 * 通过 /v1/admin/ui 访问；数据接口要求 x-admin-token。
 */
export function adminHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>圈地运动 · 问题与建议后台</title>
<style>
  :root{--ink:#24211d;--muted:#7b746a;--paper:#f4f1ea;--line:#e2dccf;--run:#d94a3d;--green:#1f7a4d;}
  *{box-sizing:border-box} body{margin:0;background:var(--paper);color:var(--ink);font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
  header{display:flex;align-items:center;gap:12px;padding:14px 20px;border-bottom:1px solid var(--line);background:#fffdf8;position:sticky;top:0;z-index:5}
  h1{font-size:17px;margin:0;font-weight:700} .grow{flex:1}
  button{font:inherit;border:1px solid var(--line);background:#fffdf8;color:var(--ink);border-radius:9px;padding:7px 12px;cursor:pointer}
  button.primary{background:var(--ink);color:#fff;border-color:var(--ink)} button.danger{color:#a3291f;border-color:#e6b8b2}
  input,select,textarea{font:inherit;border:1px solid var(--line);border-radius:9px;padding:8px 10px;background:#fffdf8;color:var(--ink);width:100%}
  textarea{min-height:160px;resize:vertical} .hidden{display:none!important}
  #login{max-width:420px;margin:12vh auto;padding:24px;background:#fffdf8;border:1px solid var(--line);border-radius:16px}
  #login h2{margin:0 0 8px;font-size:20px} #login p{color:var(--muted);margin:0 0 16px}
  main{display:grid;grid-template-columns:minmax(0,1fr) minmax(360px,44%);gap:16px;padding:16px 20px 40px;height:calc(100vh - 61px)}
  .panel{background:#fffdf8;border:1px solid var(--line);border-radius:14px;min-height:0;display:flex;flex-direction:column}
  .toolbar{display:flex;gap:8px;padding:12px;border-bottom:1px solid var(--line);flex-wrap:wrap}
  .toolbar input{flex:1;min-width:140px} .toolbar select{width:auto;min-width:110px}
  .stats{display:flex;gap:10px;flex-wrap:wrap;padding:10px 12px;border-bottom:1px solid var(--line);color:var(--muted);font-size:13px}
  .stats b{color:var(--ink)}
  #list{overflow:auto;padding:6px 10px 14px;flex:1}
  .item{padding:11px 10px;border-bottom:1px solid var(--line);cursor:pointer;border-radius:9px;
    display:grid;grid-template-columns:16px minmax(0,1fr) auto;gap:9px;align-items:start}
  .item:hover{background:#f7f2e8}.item.active{background:#efe6d7}
  .row1{display:flex;gap:8px;align-items:center}.row1 .title{font-weight:600;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .badge{font-size:12px;padding:2px 7px;border-radius:99px;background:#eee7da;color:#5d574d;white-space:nowrap}
  .badge.new{background:#fde4e0;color:#a3291f}.badge.in_progress{background:#fff0cf;color:#7a5513}
  .badge.resolved{background:#dff1e6;color:#1f6b45}.badge.closed{background:#e8e5df;color:#6c655b}
  .meta{font-size:12px;color:var(--muted);margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .item .body{flex:1;min-width:0}
  .item .pick,.batch input[type=checkbox]{width:16px;height:16px;min-width:16px;padding:0;margin:0;border:0;background:transparent;flex:0 0 auto;accent-color:#17211b;cursor:pointer}
  .item>.pick{margin-top:4px}
  .item>.badge{margin-top:1px}
  @media(max-width:1180px){.batch input[type=text]{flex:1 1 100%;order:4}}
  .batch input[type=text]{width:auto;flex:1;min-width:200px}
  .batch select{width:auto;min-width:120px;padding:6px 8px}
  .batch{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 12px;border-bottom:1px solid var(--line);background:#fbf7ef}
  .batch select{width:auto;min-width:120px} .batch input[type=text]{flex:1;min-width:200px}
  .batch .count{font-size:13px;color:var(--muted);white-space:nowrap}
  #detail{overflow:auto;padding:16px;flex:1} #detail h2{font-size:17px;margin:0 0 8px}
  .kv{display:grid;grid-template-columns:88px 1fr;gap:4px 8px;font-size:13px;margin:10px 0;color:var(--muted)}
  .kv b{color:var(--ink);font-weight:500}
  .content{white-space:pre-wrap;background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px;margin:10px 0}
  pre.logs{white-space:pre-wrap;word-break:break-word;background:#1f1d1a;color:#e9e3d8;border-radius:10px;padding:12px;max-height:300px;overflow:auto;font:12px/1.55 ui-monospace,SFMono-Regular,Consolas,monospace}
  .detail-actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
  .detail-actions select{width:auto;min-width:130px}
  .shots{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 12px}
  .shots .shot{display:flex;align-items:center;justify-content:center;width:132px;height:132px;
    border:1px solid var(--line);border-radius:10px;background:var(--paper);
    color:var(--muted);font-size:12px;text-decoration:none;overflow:hidden}
  .shots .shot img{width:100%;height:100%;object-fit:cover}
  .empty{color:var(--muted);padding:30px 10px;text-align:center}
  footer{color:var(--muted);font-size:12px;padding:0 20px 20px}
  @media(max-width:900px){main{grid-template-columns:1fr;height:auto}#detail{max-height:none}}
</style>
</head>
<body>
<header>
  <h1>问题与建议后台</h1>
  <span id="version" style="color:var(--muted);font-size:12px"></span>
  <span class="grow"></span>
  <button id="refresh">刷新</button>
  <button id="logout" class="danger hidden">退出</button>
</header>

<div id="login">
  <h2>管理员登录</h2>
  <p>输入服务端配置的 ADMIN_TOKEN。令牌只保存在本页 sessionStorage。</p>
  <input id="token" type="password" placeholder="ADMIN_TOKEN" autocomplete="current-password">
  <div style="height:12px"></div>
  <button class="primary" id="loginBtn" style="width:100%">进入后台</button>
  <p id="loginError" style="color:#a3291f;margin-top:12px"></p>
</div>

<main id="app" class="hidden">
  <section class="panel">
    <div class="toolbar">
      <input id="q" placeholder="搜索内容 / 昵称 / 联系方式 / ID">
      <select id="status">
        <option value="">全部状态</option>
        <option value="new">新反馈</option>
        <option value="in_progress">处理中</option>
        <option value="resolved">已解决</option>
        <option value="closed">已关闭</option>
      </select>
      <select id="platform">
        <option value="">全部系统</option>
        <option value="harmony">鸿蒙</option>
        <option value="android">安卓</option>
      </select>
      <select id="type">
        <option value="">全部类型</option>
        <option value="issue">问题</option>
        <option value="suggestion">建议</option>
      </select>
      <button class="primary" id="exportBtn" title="按当前筛选条件导出全部反馈">导出 Excel</button>
    </div>
    <div class="stats" id="stats"></div>
    <div class="batch" id="batchBar">
      <input type="checkbox" id="batchAll" title="全选当前列表">
      <span class="count" id="batchCount">已选 0 条</span>
      <select id="batchStatus">
        <option value="">不改变状态</option>
        <option value="new">新反馈</option>
        <option value="in_progress">处理中</option>
        <option value="resolved">已解决</option>
        <option value="closed">已关闭</option>
      </select>
      <input type="text" id="batchReply" placeholder="批量答复（留空则不改答复，用户可见）">
      <button class="primary" id="batchApply">应用到选中</button>
      <button id="batchClear">清除选择</button>
    </div>
    <div id="list"><div class="empty">加载中…</div></div>
  </section>
  <section class="panel">
    <div id="detail"><div class="empty">选择左侧一条反馈查看详情</div></div>
  </section>
</main>
<footer id="footer"></footer>

<script>
(function () {
  var API = '/v1';
  var token = sessionStorage.getItem('le-admin-token') || '';
  var currentId = '';
  var selected = {};
  var timer = -1;
  var esc = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  };  function timeText(value) {
    if (!value) { return ''; }
    var date = new Date(value);
    if (isNaN(date.getTime())) { return String(value); }
    return date.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai', hour12: false }).replace('T', ' ');
  }

  var statusLabel = {new:'新反馈',in_progress:'处理中',resolved:'已解决',closed:'已关闭'};
  var typeLabel = {issue:'问题',suggestion:'建议'};
  var categoryLabel = {login:'登录',location:'定位',map:'地图',settlement:'结算',record:'记录',performance:'性能',account:'账号',other:'其他'};

  function headers() {
    return {'content-type':'application/json','x-admin-token':token};
  }
  async function api(path, options) {
    var opts = options || {};
    opts.headers = headers();
    var res = await fetch(API + path, opts);
    var text = await res.text();
    var data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!res.ok) {
      var msg = data && data.error ? data.error.message : ('HTTP ' + res.status);
      var err = new Error(msg); err.status = res.status; throw err;
    }
    return data;
  }
  function showLogin(msg) {
    document.getElementById('login').classList.remove('hidden');
    document.getElementById('app').classList.add('hidden');
    document.getElementById('logout').classList.add('hidden');
    document.getElementById('loginError').textContent = msg || '';
  }
  function showApp() {
    document.getElementById('login').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
    document.getElementById('logout').classList.remove('hidden');
  }
  async function loadVersion() {
    try {
      var info = await (await fetch(API + '/version')).json();
      document.getElementById('version').textContent = 'v' + info.versionName + ' (' + info.versionCode + ')';
    } catch (e) { /* ignore */ }
  }
  function statusOptions(selected) {
    return ['new','in_progress','resolved','closed'].map(function (s) {
      return '<option value="' + s + '"' + (s === selected ? ' selected' : '') + '>' + statusLabel[s] + '</option>';
    }).join('');
  }
  async function loadStats() {
    try {
      var s = await api('/admin/stats');
      document.getElementById('stats').innerHTML =
        '总数 <b>' + s.total + '</b> · 新 <b>' + s.byStatus.new + '</b> · 处理中 <b>' +
        s.byStatus.in_progress + '</b> · 已解决 <b>' + s.byStatus.resolved + '</b> · 问题 <b>' +
        s.byType.issue + '</b> · 建议 <b>' + s.byType.suggestion + '</b>';
    } catch (e) { /* ignore */ }
  }
  async function loadList() {
    var q = encodeURIComponent(document.getElementById('q').value.trim());
    var status = document.getElementById('status').value;
    var type = document.getElementById('type').value;
    var platform = document.getElementById('platform').value;
    var path = '/admin/feedback?limit=100&q=' + q + '&status=' + status + '&type=' + type +
      '&platform=' + platform;
    try {
      var data = await api(path);
      var list = document.getElementById('list');
      if (!data.items.length) { list.innerHTML = '<div class="empty">没有符合条件的反馈</div>'; return; }
      list.innerHTML = data.items.map(function (item) {
        var active = item.id === currentId ? ' active' : '';
        var checked = selected[item.id] ? ' checked' : '';
        return '<div class="item' + active + '" data-id="' + esc(item.id) + '">' +
          '<input type="checkbox" class="pick" data-id="' + esc(item.id) + '"' + checked + '>' +
          '<div class="body"><div class="row1"><span class="title">' + esc(item.content).slice(0, 80) + '</span></div>' +
          '<div class="meta">' + esc(typeLabel[item.type] || item.type) + ' · ' +
          esc(categoryLabel[item.category] || item.category) + ' · ' +
          esc(item.nicknameSnapshot || '用户') + ' · v' + esc(item.appVersion || '-') + ' · ' +
          esc(timeText(item.createdAt)) + (item.logText ? ' · 含日志' : '') + '</div></div>' +
          '<span class="badge ' + esc(item.status) + '">' + esc(statusLabel[item.status] || item.status) + '</span></div>';
      }).join('');
      updateBatch();
    } catch (e) {
      if (e.status === 401 || e.status === 403) { showLogin('令牌无效或已过期'); return; }
      document.getElementById('list').innerHTML = '<div class="empty">' + esc(e.message) + '</div>';
    }
  }
  /**
   * 一键导出：带令牌取 xlsx，用 blob 下载。
   * 不把令牌拼进 URL（会被浏览器历史与日志记下来），所以走 fetch。
   */
  async function exportExcel() {
    var button = document.getElementById('exportBtn');
    var q = encodeURIComponent(document.getElementById('q').value.trim());
    var status = document.getElementById('status').value;
    var type = document.getElementById('type').value;
    var platform = document.getElementById('platform').value;
    var original = button.textContent;
    button.disabled = true;
    button.textContent = '导出中…';
    try {
      var res = await fetch(API + '/admin/feedback/export.xlsx?q=' + q + '&status=' + status +
        '&type=' + type + '&platform=' + platform, { headers: { 'x-admin-token': token } });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) { showLogin('令牌无效或已过期'); return; }
        var message = '导出失败（' + res.status + '）';
        try {
          var data = await res.json();
          if (data && data.message) { message = data.message; }
        } catch (ignore) { /* 非 JSON，用状态码 */ }
        alert(message);
        return;
      }
      var blob = await res.blob();
      var stamp = new Date().toISOString().slice(0, 10);
      var link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = '反馈-' + stamp + '.xlsx';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(function () { URL.revokeObjectURL(link.href); }, 10000);
    } catch (e) {
      alert('导出失败：' + e.message);
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  }

  function selectedIds() {
    return Object.keys(selected).filter(function (id) { return selected[id]; });
  }
  function updateBatch() {
    var ids = selectedIds();
    var count = document.getElementById('batchCount');
    var apply = document.getElementById('batchApply');
    var all = document.getElementById('batchAll');
    if (!count) { return; }
    count.textContent = '已选 ' + ids.length + ' 条';
    apply.disabled = ids.length === 0;
    var picks = document.querySelectorAll('#list .pick');
    all.checked = picks.length > 0 && ids.length === picks.length;
    all.indeterminate = ids.length > 0 && ids.length < picks.length;
  }
  async function applyBatch() {
    var ids = selectedIds();
    if (ids.length === 0) { alert('先勾选要处理的反馈'); return; }
    var status = document.getElementById('batchStatus').value;
    var reply = document.getElementById('batchReply').value.trim();
    if (!status && !reply) { alert('选一个状态，或者写一条答复'); return; }
    var patch = { ids: ids };
    if (status) { patch.status = status; }
    if (reply) { patch.reply = reply; }
    var what = [];
    if (status) { what.push('状态改为「' + (statusLabel[status] || status) + '」'); }
    if (reply) { what.push('写入同一条答复（用户可见）'); }
    if (!confirm('把选中的 ' + ids.length + ' 条反馈' + what.join('，') + '？')) { return; }
    var button = document.getElementById('batchApply');
    button.disabled = true;
    try {
      var result = await api('/admin/feedback/batch', { method: 'POST', body: JSON.stringify(patch) });
      var message = '已更新 ' + result.updated + ' 条';
      if (result.missing && result.missing.length) { message += '，' + result.missing.length + ' 条已不存在'; }
      alert(message);
      selected = {};
      clearBatchInputs();
      await loadStats();
      await loadList();
      if (currentId && ids.indexOf(currentId) >= 0) { await openDetail(currentId); }
    } catch (e) {
      alert(e.message);
    } finally {
      button.disabled = false;
      updateBatch();
    }
  }
  function clearBatchInputs() {
    document.getElementById('batchStatus').value = '';
    document.getElementById('batchReply').value = '';
  }

  async function openDetail(id) {
    currentId = id;
    await loadList();
    try {
      var data = await api('/admin/feedback/' + encodeURIComponent(id));
      var item = data.feedback;
      var logs = item.logText ? '<pre class="logs">' + esc(item.logText) + '</pre>' : '<div class="empty">没有附带日志</div>';
      var history = (item.history || []).slice().reverse().map(function (event) {
        var title = event.reply !== undefined
          ? '公开答复'
          : ('状态：' + (statusLabel[event.status] || event.status || '更新'));
        var body = event.reply !== undefined
          ? '<div class="content" style="margin:6px 0">' + esc(event.reply || '（空）') + '</div>'
          : '';
        return '<div style="border-left:2px solid var(--line);padding:2px 0 10px 10px;margin-left:4px">' +
          '<div style="font-size:12px;color:var(--muted)">' + esc(timeText(event.at)) + ' · ' + esc(title) + '</div>' +
          body + '</div>';
      }).join('');
      var images = Array.isArray(item.images) ? item.images : [];
      var shots = images.length === 0 ? '' :
        '<h3 style="font-size:14px;margin:16px 0 6px">截图（' + images.length + ' 张）</h3>' +
        '<div class="shots" id="shots">' + images.map(function (image, index) {
          return '<a class="shot" data-index="' + index + '"><span>加载中…</span></a>';
        }).join('') + '</div>';
      document.getElementById('detail').innerHTML =
        '<h2>' + esc(typeLabel[item.type] || item.type) + ' · ' + esc(categoryLabel[item.category] || item.category) + '</h2>' +
        '<div class="kv"><span>用户</span><b>' + esc(item.nicknameSnapshot || '-') + '</b>' +
        '<span>用户 ID</span><b>' + esc(item.userId) + '</b>' +
        '<span>联系方式</span><b>' + esc(item.contact || '-') + '</b>' +
        '<span>版本</span><b>v' + esc(item.appVersion || '-') + ' (' + esc(item.versionCode || 0) + ')</b>' +
        '<span>设备</span><b>' + esc(item.platform || '-') + ' · ' + esc(item.deviceModel || '-') + ' · ' + esc(item.osVersion || '-') + '</b>' +
        '<span>提交时间</span><b>' + esc(timeText(item.createdAt)) + '</b>' +
        '<span>更新时间</span><b>' + esc(timeText(item.updatedAt)) + '</b></div>' +
        '<div class="content">' + esc(item.content) + '</div>' +
        shots +
        '<div class="detail-actions"><select id="dstatus">' + statusOptions(item.status) + '</select>' +
        '<button class="primary" id="saveStatus">保存状态</button>' +
        '<button id="copyLogs">复制日志</button>' +
        '<button class="danger" id="deleteFb">删除</button></div>' +
        '<h3 style="font-size:14px;margin:16px 0 6px">公开答复（用户可见）</h3>' +
        '<textarea id="reply" placeholder="写给用户的答复，会显示在用户反馈详情里">' + esc(item.reply || '') + '</textarea>' +
        '<div style="height:8px"></div><button class="primary" id="saveReply">保存答复</button>' +
        '<h3 style="font-size:14px;margin:16px 0 6px">内部备注（用户不可见）</h3>' +
        '<textarea id="note" placeholder="内部备注">' + esc(item.adminNote || '') + '</textarea>' +
        '<div style="height:8px"></div><button id="saveNote">保存备注</button>' +
        '<h3 style="font-size:14px;margin:16px 0 6px">处理进展</h3>' +
        '<div>' + (history || '<div class="empty">暂无进展</div>') + '</div>' +
        '<h3 style="font-size:14px;margin:16px 0 6px">应用日志</h3>' + logs;
      document.getElementById('saveStatus').onclick = function () { savePatch({status: document.getElementById('dstatus').value}); };
      document.getElementById('saveReply').onclick = function () { savePatch({reply: document.getElementById('reply').value}); };
      document.getElementById('saveNote').onclick = function () { savePatch({adminNote: document.getElementById('note').value}); };
      // 截图要带管理员令牌取：<img> 不能加请求头，所以 fetch 成 blob 再挂上去。
      var shotNodes = document.querySelectorAll('#shots .shot');
      for (var s = 0; s < shotNodes.length; s++) {
        (function (node, index) {
          fetch(API + '/admin/feedback/' + encodeURIComponent(id) + '/image/' + index, {
            headers: {'x-admin-token': token}
          }).then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.blob();
          }).then(function (blob) {
            var url = URL.createObjectURL(blob);
            node.innerHTML = '<img src="' + url + '" alt="截图 ' + (index + 1) + '">';
            node.href = url;
            node.target = '_blank';
            node.rel = 'noopener';
          }).catch(function () {
            node.innerHTML = '<span>加载失败</span>';
          });
        })(shotNodes[s], s);
      }
      document.getElementById('copyLogs').onclick = async function () {
        try { await navigator.clipboard.writeText(item.logText || ''); this.textContent = '已复制'; } catch (e) { /* ignore */ }
      };
      document.getElementById('deleteFb').onclick = async function () {
        if (!confirm('删除后不可恢复，确定删除这条反馈？')) return;
        try {
          await api('/admin/feedback/' + encodeURIComponent(currentId), {method:'DELETE'});
          currentId = '';
          document.getElementById('detail').innerHTML = '<div class="empty">已删除</div>';
          await loadStats(); await loadList();
        } catch (e) { alert(e.message); }
      };
    } catch (e) { document.getElementById('detail').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; }
  }
  async function savePatch(patch) {
    if (!currentId) return;
    try {
      await api('/admin/feedback/' + encodeURIComponent(currentId), {method:'PATCH', body: JSON.stringify(patch)});
      await loadStats(); await openDetail(currentId);
    } catch (e) { alert(e.message); }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(loadList, 250);
  }
  document.getElementById('loginBtn').onclick = function () {
    token = document.getElementById('token').value.trim();
    if (!token) { showLogin('请输入 ADMIN_TOKEN'); return; }
    sessionStorage.setItem('le-admin-token', token);
    api('/admin/stats').then(function () { showApp(); loadStats(); loadList(); }).catch(function (e) {
      sessionStorage.removeItem('le-admin-token'); token = ''; showLogin(e.message);
    });
  };
  document.getElementById('logout').onclick = function () {
    sessionStorage.removeItem('le-admin-token'); token = ''; currentId = ''; showLogin('');
  };
  document.getElementById('refresh').onclick = function () { loadStats(); loadList(); };
  document.getElementById('exportBtn').onclick = exportExcel;
  document.getElementById('q').addEventListener('input', schedule);
  document.getElementById('status').addEventListener('change', loadList);
  document.getElementById('type').addEventListener('change', loadList);
  document.getElementById('platform').addEventListener('change', function () {
    selected = {};
    clearBatchInputs();
    loadList();
  });
  document.getElementById('list').addEventListener('click', function (event) {
    if (event.target && event.target.classList && event.target.classList.contains('pick')) { return; }
    var node = event.target;
    while (node && node !== this) {
      if (node.dataset && node.dataset.id) { openDetail(node.dataset.id); return; }
      node = node.parentNode;
    }
  });
  document.getElementById('list').addEventListener('change', function (event) {
    var target = event.target;
    if (!target || !target.classList || !target.classList.contains('pick')) { return; }
    selected[target.dataset.id] = target.checked;
    updateBatch();
  });
  document.getElementById('batchAll').addEventListener('change', function () {
    var checked = this.checked;
    var picks = document.querySelectorAll('#list .pick');
    selected = {};
    for (var i = 0; i < picks.length; i++) {
      picks[i].checked = checked;
      if (checked) { selected[picks[i].dataset.id] = true; }
    }
    updateBatch();
  });
  document.getElementById('batchApply').onclick = applyBatch;
  document.getElementById('batchClear').onclick = function () {
    selected = {};
    clearBatchInputs();
    var picks = document.querySelectorAll('#list .pick');
    for (var i = 0; i < picks.length; i++) { picks[i].checked = false; }
    updateBatch();
  };
  loadVersion();
  if (token) {
    api('/admin/stats').then(function () { showApp(); loadStats(); loadList(); }).catch(function () {
      sessionStorage.removeItem('le-admin-token'); token = ''; showLogin('');
    });
  } else {
    showLogin('');
  }
})();
</script>
</body>
</html>`;
}
