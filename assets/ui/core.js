/* 摩点·听枫商家版 v2.0 - 核心总线、状态库、路由权限矩阵与通用UI组件 */
(function (root) {
  'use strict';

  var g = root || window;
  var pendingRpc = {};
  var rpcSeq = 0;
  var eventHandlers = {};

  // ================= 1. 双向 RPC 与原生总线客户端 =================
  function invokeNative(action, payload, timeoutMs) {
    return new Promise(function (resolve, reject) {
      if (!g.AppHost || typeof g.AppHost.invokeNative !== 'function') {
        reject(new Error('原生宿主未连接'));
        return;
      }
      var reqId = 'n_' + (++rpcSeq) + '_' + Date.now();
      var timer = setTimeout(function () {
        delete pendingRpc[reqId];
        reject(new Error('原生调用超时: ' + action));
      }, timeoutMs || 25000);
      pendingRpc[reqId] = { resolve: resolve, reject: reject, timer: timer };
      try {
        g.AppHost.invokeNative(reqId, String(action), JSON.stringify(payload || {}));
      } catch (e) {
        clearTimeout(timer);
        delete pendingRpc[reqId];
        reject(e);
      }
    });
  }

  function invokeEngine(engine, action, payload, timeoutMs) {
    return new Promise(function (resolve, reject) {
      if (!g.AppHost || typeof g.AppHost.invokeEngine !== 'function') {
        reject(new Error('后台引擎宿主未连接'));
        return;
      }
      var reqId = 'e_' + (++rpcSeq) + '_' + Date.now();
      var timer = setTimeout(function () {
        delete pendingRpc[reqId];
        reject(new Error('后台引擎响应超时 (' + action + ')，请检查网络或刷新重试'));
      }, timeoutMs || 25000);
      pendingRpc[reqId] = { resolve: resolve, reject: reject, timer: timer };
      try {
        g.AppHost.invokeEngine(reqId, String(engine || 'member'), String(action), JSON.stringify(payload || {}));
      } catch (e) {
        clearTimeout(timer);
        delete pendingRpc[reqId];
        reject(e);
      }
    });
  }

  function apiCall(method, params, timeoutMs) {
    return invokeEngine('member', 'api.call', { method: method, params: params || {} }, timeoutMs || 25000).then(function (res) {
      if (res && typeof res === 'object' && 'status' in res) {
        if (Number(res.status) === 10000) {
          emitLocal('auth.expired', {});
          throw new Error('登录状态已过期，请重新登录');
        }
      }
      return res;
    });
  }

  function apiBatch(calls, timeoutMs) {
    return invokeEngine('member', 'api.batch', { calls: calls || [] }, timeoutMs || 25000);
  }

  function apiUpload(method, fileObj, extra, fieldName) {
    return invokeEngine('member', 'api.uploadFile', {
      method: method,
      fieldName: fieldName || 'file',
      fileName: fileObj.fileName,
      mimeType: fileObj.mimeType,
      base64: fileObj.base64,
      extra: extra || {},
    }, 45000);
  }

  g.__uiReceiveRpc = function (reqId, ok, dataJson, errorMsg) {
    var slot = pendingRpc[reqId];
    if (!slot) return;
    clearTimeout(slot.timer);
    delete pendingRpc[reqId];
    if (ok) {
      var parsed = null;
      if (dataJson && dataJson !== 'null') {
        try { parsed = JSON.parse(dataJson); } catch (_) { parsed = dataJson; }
      }
      slot.resolve(parsed);
    } else {
      slot.reject(new Error(errorMsg || '请求失败'));
    }
  };

  function emitLocal(name, payload) {
    var list = eventHandlers[name] || [];
    for (var i = 0; i < list.length; i++) {
      try { list[i](payload); } catch (_) {}
    }
  }

  g.__uiReceiveEvent = function (eventName, payloadJson) {
    var parsed = {};
    if (payloadJson && typeof payloadJson === 'string') {
      try { parsed = JSON.parse(payloadJson); } catch (_) { parsed = {}; }
    }
    emitLocal(eventName, parsed);
  };

  function onEvent(name, fn) {
    if (!eventHandlers[name]) eventHandlers[name] = [];
    eventHandlers[name].push(fn);
    return function () {
      eventHandlers[name] = (eventHandlers[name] || []).filter(function (f) { return f !== fn; });
    };
  }

  // ================= 2. 权限矩阵、状态码与38全路由注册表 =================
  var PRO_MENU = {
    0: ['index', 'initiate', 'update', 'question', 'analysis', 'order', 'after_sale', 'link', 'settlementRate'],
    1: ['index', 'initiate', 'update', 'question', 'analysis', 'order', 'link', 'settlementRate'],
    2: ['index', 'initiate', 'update', 'question', 'analysis', 'order', 'after_sale', 'link', 'settlementRate'],
    3: ['index', 'initiate', 'update', 'question', 'analysis', 'order', 'deliver', 'after_sale', 'settlement', 'link', 'settlementRate'],
    6: ['index', 'initiate', 'update', 'question', 'analysis', 'order', 'deliver', 'after_sale', 'settlementRate', 'link'],
    7: ['index', 'initiate', 'update', 'question', 'analysis', 'order', 'deliver', 'after_sale', 'settlementRate', 'link'],
    8: ['index', 'initiate', 'update', 'question', 'analysis', 'order', 'deliver', 'after_sale', 'link', 'settlementRate'],
    '-3': ['index', 'initiate'],
    '-2': ['index', 'initiate', 'settlementRate'],
    '-5': ['index', 'initiate', 'settlementRate'],
    10: ['index', 'initiate', 'settlementRate'],
    '-1': ['index', 'initiate'],
    '-4': [],
    12: [],
    13: ['index', 'initiate', 'update', 'question', 'analysis', 'order', 'link', 'settlementRate'],
  };

  var WDS_MENU = {
    '-1': ['index', 'initiate'],
    '-2': ['index', 'initiate'],
    '-3': ['index', 'initiate'],
    0: ['index', 'initiate', 'update', 'question', 'analysis', 'order'],
    1: ['index', 'initiate', 'update', 'question', 'analysis', 'order'],
    2: ['index', 'initiate', 'update', 'question', 'analysis', 'order'],
    3: ['index', 'initiate', 'update', 'question', 'analysis', 'order'],
    6: ['index', 'initiate', 'update', 'question', 'analysis', 'order'],
    7: ['index', 'initiate', 'update', 'question', 'analysis', 'order'],
    8: ['index', 'initiate', 'update', 'question', 'analysis', 'order'],
  };

  function isMenuAllowed(pro, menuKey) {
    if (!menuKey || !pro) return true;
    var code = Number(pro.status_code);
    if (isNaN(code) || code === -999) return true;
    var mapKey = menuKey;
    if (menuKey === 'release_update' || menuKey === 'update_list' || menuKey === 'draft_list' || menuKey === 'pre_list') mapKey = 'update';
    else if (menuKey === 'deliver_erp') mapKey = 'deliver';
    else if (menuKey === 'complain_manage') mapKey = 'after_sale';
    else if (menuKey === 'kollist') mapKey = 'link';
    var isWds = String(pro.pro_class || '') === '201';
    var table = isWds ? WDS_MENU : PRO_MENU;
    var allowed = table[code];
    if (!allowed) return true;
    return allowed.indexOf(mapKey) !== -1;
  }

  function statusInfo(code, fallback) {
    var c = Number(code);
    var map = {
      0: ['众筹中', '#00C4A1', 'badge-mint'],
      2: ['众筹中', '#00C4A1', 'badge-mint'],
      1: ['预热中', '#F59E0B', 'badge-amber'],
      13: ['预热中', '#F59E0B', 'badge-amber'],
      3: ['众筹成功', '#2563EB', 'badge-blue'],
      6: ['履约中', '#2563EB', 'badge-blue'],
      7: ['履约中', '#2563EB', 'badge-blue'],
      8: ['已结束', '#2563EB', 'badge-blue'],
      '-3': ['草稿', '#6B7280', 'badge-gray'],
      '-2': ['审核中', '#7C3AED', 'badge-purple'],
      '-5': ['审核中', '#7C3AED', 'badge-purple'],
      10: ['审核中', '#7C3AED', 'badge-purple'],
      '-1': ['未通过', '#EF4444', 'badge-red'],
      '-4': ['已删除', '#EF4444', 'badge-red'],
      12: ['已下线', '#EF4444', 'badge-red'],
    };
    var info = map[c] || ['管理中', '#6B7280', 'badge-gray'];
    return {
      label: (fallback && String(fallback).trim()) ? String(fallback).trim() : info[0],
      color: info[1],
      badge: info[2],
    };
  }

  function buildOriginalUrl(pageId, pro) {
    var id = pro && (pro.id && pro.id !== '0' ? pro.id : pro.temp_id) || '';
    var isTemp = pro && pro.temp_id && pro.temp_id !== '0' && Number(pro.status_code) === -3;
    var map = {
      overview: isTemp ? ('/project_manage/index/temp/' + pro.temp_id) : (id ? '/project_manage/index/' + id : '/project_manage/index'),
      analysis: id ? '/project_manage/analysis/' + id : '/project_manage/index',
      goals: id ? '/operate_manage/goals/' + id : '/project_manage/index',
      question: id ? '/project_manage/question/' + id : '/project_manage/index',
      initiate: id ? ('https://account.modian.com/initiate/base?pro_id=' + (isTemp ? '0&temp_id=' + pro.temp_id : id + '&temp_id=0')) : '/initiate/base',
      public_page: id ? ('https://zhongchou.modian.com/item/' + id + '.html') : 'https://zhongchou.modian.com/',
      order: id ? '/project_manage/order/' + id : '/project_manage/index',
      after_sale: id ? '/project_manage/after_sale/' + id : '/project_manage/index',
      complain: id ? '/project_manage/complain_manage/' + id : '/project_manage/index',
      user_manage: 'https://center.modian.com/ucenter/user_manage?from=cp',
      deliver: id ? '/project_manage/deliver/' + id : '/project_manage/index',
      deliver_erp: id ? '/project_manage/deliver_erp/' + id : '/project_manage/index',
      settlement: id ? '/project_manage/settlement/index/' + id : '/project_manage/index',
      settlement_rate: id ? '/project_manage/settlement/rate/' + id : '/project_manage/index',
      payee: '/account/payee',
      invoice: '/account/invoice',
      tax: '/account/tax',
      shop_cert: '/account/shop_certificate',
      update_list: id ? '/project_manage/update/index/' + id : '/project_manage/update/update_list',
      release_update: id ? '/project_manage/update/release_update?pro_id=' + id : '/project_manage/update/release_update',
      link: id ? '/project_manage/link/' + id : '/project_manage/index',
      kollist: '/project_manage/link/kollist',
      drawtool: '/operate_manage/drawtool',
      vote: '/operate_manage/vote',
      spread: '/operate_manage/spread',
      score: '/operate_manage/score/list',
      goods: id ? '/operate_manage/goods/' + id : '/operate_manage/goods/all',
      task: '/operate_manage/task',
      gold: '/operate_manage/gold',
      rongim: 'https://account.modian.com/RongIM',
      chat_record: 'https://account.modian.com/ChatRecord',
      cs_ai: 'https://account.modian.com/CustomerService/aiChat',
      cs_manage: 'https://account.modian.com/CustomerService/manageIndex',
      messages: 'https://www.modian.com/message/list',
      my_shop: 'https://center.modian.com/product',
      doc_download: 'https://center.modian.com/ucenter/download?from=cp',
      auth_view: 'https://me.modian.com/u/user_auth_view',
      guide: '/guide/basic',
      supplement: id ? ('https://account.modian.com/initiate/member?pro_id=' + id) : '/project_manage/index',
      rules: 'https://zhongchou.modian.com/about/index/2/2.html',
      digital_collect: 'https://shop.modianverse.com/#/login?from=modian',
    };
    return map[pageId] || '/project_manage/index';
  }

  // ================= 3. 全局应用状态 Store =================
  var Store = {
    appInfo: { versionName: '0.0.8', versionCode: 8 },
    loggedIn: false,
    apiReady: false,
    user: { user_id: '', nickname: '', avatar: '' },
    projects: [],
    currentProject: null,
    unreadMsg: 0,
    unreadIm: 0,
    activeTab: 'overview',
    activePage: 'overview',
    pageParams: {},
    historyStack: [],
    imSnapshot: null,
    imeVisible: false,
    sheet: null, // { title, html, onMount, onClose }
  };

  function dedupeProjects(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    var idxMap = {};
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!p || typeof p !== 'object') continue;
      var rawId = p.id != null ? String(p.id).trim() : '';
      var id = (rawId && rawId !== '0') ? rawId : '';
      var rawTemp = p.temp_id != null ? String(p.temp_id).trim() : '';
      var tempId = (rawTemp && rawTemp !== '0') ? rawTemp : '';
      var key = id ? ('id:' + id) : (tempId ? ('temp:' + tempId) : ('name:' + String(p.name || '')));
      var norm = Object.assign({}, p, { id: id, temp_id: tempId });
      if (idxMap[key] != null) {
        var prev = out[idxMap[key]];
        out[idxMap[key]] = Object.assign({}, norm, prev, {
          cover: prev.cover || norm.cover,
          name: prev.name || norm.name,
          status_text: prev.status_text || norm.status_text,
          status_code: prev.status_code !== -999 ? prev.status_code : norm.status_code,
        });
      } else {
        idxMap[key] = out.length;
        out.push(norm);
      }
    }
    return out;
  }

  function getProId() {
    var p = Store.currentProject;
    if (!p) return '';
    return (p.id && p.id !== '0') ? String(p.id) : String(p.temp_id || '');
  }

  // ================= 4. 工具与安全转义 =================
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtMoney(v) {
    var n = Number(v);
    if (isNaN(n)) return '¥0.00';
    return '¥' + n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtInt(v) {
    var n = Number(v);
    if (isNaN(n)) return '0';
    return Math.round(n).toLocaleString('zh-CN');
  }

  function fmtTime(ts) {
    if (!ts) return '';
    var s = String(ts);
    if (s.indexOf('-') !== -1 || s.indexOf('/') !== -1) return s;
    var n = Number(ts);
    if (isNaN(n) || n <= 0) return s;
    if (n < 1e12) n *= 1000;
    var d = new Date(n);
    var pad = function (x) { return x < 10 ? '0' + x : String(x); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  var toastTimer = null;
  function toast(msg) {
    var old = document.getElementById('md-toast');
    if (old) old.remove();
    var el = document.createElement('div');
    el.id = 'md-toast';
    el.className = 'toast-box';
    el.textContent = String(msg || '');
    document.body.appendChild(el);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }, 2400);
  }

  function openSheet(title, bodyHtml, onMount) {
    closeSheet();
    var mask = document.createElement('div');
    mask.id = 'md-sheet-mask';
    mask.className = 'modal-mask';
    mask.innerHTML =
      '<div class="sheet-panel">' +
        '<div class="sheet-head">' +
          '<div class="sheet-title">' + esc(title) + '</div>' +
          '<button class="icon-btn" id="md-sheet-close" aria-label="关闭">' + Icons.close + '</button>' +
        '</div>' +
        '<div class="sheet-body" id="md-sheet-body">' + bodyHtml + '</div>' +
      '</div>';
    mask.addEventListener('click', function (ev) {
      if (ev.target === mask) closeSheet();
    });
    document.body.appendChild(mask);
    var closeBtn = document.getElementById('md-sheet-close');
    if (closeBtn) closeBtn.addEventListener('click', closeSheet);
    Store.sheet = { title: title };
    if (typeof onMount === 'function') {
      onMount(document.getElementById('md-sheet-body'), closeSheet);
    }
  }

  function closeSheet() {
    var mask = document.getElementById('md-sheet-mask');
    if (mask) mask.remove();
    Store.sheet = null;
  }

  function confirmDialog(title, message, confirmLabel, danger) {
    return new Promise(function (resolve) {
      openSheet(title || '请确认',
        '<div style="font-size:14px;color:var(--text-2);line-height:1.65;margin-bottom:18px;">' + esc(message) + '</div>' +
        '<div class="btn-row">' +
          '<button class="btn btn-outline" style="flex:1" id="cfm-cancel">取消</button>' +
          '<button class="btn ' + (danger ? 'btn-danger-solid' : 'btn-primary') + '" style="flex:1" id="cfm-ok">' + esc(confirmLabel || '确定') + '</button>' +
        '</div>',
        function (el) {
          el.querySelector('#cfm-cancel').onclick = function () { closeSheet(); resolve(false); };
          el.querySelector('#cfm-ok').onclick = function () { closeSheet(); resolve(true); };
        }
      );
    });
  }

  // ================= 5. 通用轻量 SVG 趋势图 =================
  function renderLineChart(points, opts) {
    opts = opts || {};
    var arr = Array.isArray(points) ? points : [];
    if (arr.length === 0) {
      return '<div class="card-sub" style="text-align:center;padding:24px 0;">暂无趋势数据</div>';
    }
    var w = 340, h = 156, padL = 38, padR = 14, padT = 16, padB = 26;
    var vals = arr.map(function (p) { return Number(p.value) || 0; });
    var maxV = Math.max.apply(null, vals.concat([1]));
    var minV = 0;
    var innerW = w - padL - padR;
    var innerH = h - padT - padB;
    var stepX = arr.length > 1 ? innerW / (arr.length - 1) : innerW;

    var coords = arr.map(function (p, i) {
      var x = padL + (arr.length > 1 ? i * stepX : innerW / 2);
      var y = padT + innerH - ((Number(p.value) || 0) - minV) / (maxV - minV) * innerH;
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), label: String(p.label || ''), value: Number(p.value) || 0 };
    });

    var poly = coords.map(function (c) { return c.x + ',' + c.y; }).join(' ');
    var area = padL + ',' + (padT + innerH) + ' ' + poly + ' ' + coords[coords.length - 1].x + ',' + (padT + innerH);
    var color = opts.color || '#00C4A1';

    var gridLines = '';
    for (var gi = 0; gi <= 3; gi++) {
      var gy = padT + (innerH / 3) * gi;
      var gv = Math.round(maxV * (1 - gi / 3));
      gridLines += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (w - padR) + '" y2="' + gy + '" stroke="#EEF2F6" stroke-width="1"/>';
      gridLines += '<text x="' + (padL - 5) + '" y="' + (gy + 3) + '" text-anchor="end" fill="#8A94A6" font-size="9">' + gv + '</text>';
    }

    var xLabels = '';
    var stepLabel = Math.max(1, Math.ceil(coords.length / 5));
    for (var li = 0; li < coords.length; li += stepLabel) {
      xLabels += '<text x="' + coords[li].x + '" y="' + (h - 6) + '" text-anchor="middle" fill="#8A94A6" font-size="9">' + esc(coords[li].label.slice(-5)) + '</text>';
    }

    var dots = coords.length <= 20
      ? coords.map(function (c) { return '<circle cx="' + c.x + '" cy="' + c.y + '" r="3" fill="#fff" stroke="' + color + '" stroke-width="2"/>'; }).join('')
      : '';

    return '<div class="chart-wrap"><svg viewBox="0 0 ' + w + ' ' + h + '">' +
      '<defs><linearGradient id="mdAreaGrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="' + color + '" stop-opacity="0.26"/>' +
      '<stop offset="100%" stop-color="' + color + '" stop-opacity="0.01"/></linearGradient></defs>' +
      gridLines +
      '<polygon points="' + area + '" fill="url(#mdAreaGrad)"/>' +
      '<polyline points="' + poly + '" fill="none" stroke="' + color + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      dots + xLabels +
      '</svg></div>';
  }

  // ================= 6. 极简线性 SVG 图标库 =================
  var Icons = {
    overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/></svg>',
    order: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M6 3h12a2 2 0 0 1 2 2v14l-3-2-3 2-2-2-2 2-3-2-3 2V5a2 2 0 0 1 2-2z"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="13" y2="12"/></svg>',
    fulfill: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/></svg>',
    operate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 19h16"/><path d="M7 15l4-5 3 3 5-7"/><circle cx="19" cy="6" r="1.5" fill="currentColor"/></svg>',
    service: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M21 12a8.5 8.5 0 0 1-12.5 7.5L3 21l1.5-5A8.5 8.5 0 1 1 21 12z"/><line x1="8.5" y1="11" x2="15.5" y2="11"/><line x1="8.5" y1="14.5" x2="13" y2="14.5"/></svg>',
    workspace: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="6.5" r="2.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>',
    account: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-3.8 4.5-5.5 8-5.5s6.5 1.7 8 5.5"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 11a8 8 0 1 0 2 5.3"/><polyline points="20 4 20 11 13 11"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.5" y2="16.5"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="15 18 9 12 15 6"/></svg>',
  };

  // ================= 7. 通用原生弹窗面板（项目选择、多账号管理、本地导出中心） =================
  function openProjectPicker(onSelect) {
    var projects = Store.projects || [];
    var curId = getProId();
    openSheet('切换管理项目 (' + projects.length + ')',
      '<div class="search-bar"><div class="search-input-wrap"><span class="search-icon">' + Icons.search + '</span>' +
      '<input id="pp-search" class="input" placeholder="搜索项目名称或ID..." /></div>' +
      '<button id="pp-refresh" class="btn btn-soft btn-sm">同步</button></div>' +
      '<div id="pp-list"></div>',
      function (body) {
        function renderList(kw) {
          var q = String(kw || '').trim().toLowerCase();
          var filtered = projects.filter(function (p) {
            if (!q) return true;
            return String(p.name || '').toLowerCase().indexOf(q) !== -1 ||
              String(p.id || '').indexOf(q) !== -1 ||
              String(p.temp_id || '').indexOf(q) !== -1;
          });
          var host = body.querySelector('#pp-list');
          if (filtered.length === 0) {
            host.innerHTML = '<div class="empty-state"><div class="empty-title">未找到匹配项目</div></div>';
            return;
          }
          host.innerHTML = filtered.map(function (p, idx) {
            var pid = (p.id && p.id !== '0') ? p.id : p.temp_id;
            var active = String(pid) === String(curId);
            var st = statusInfo(p.status_code, p.status_text);
            return '<div class="list-item" data-idx="' + idx + '" style="cursor:pointer;' + (active ? 'border-color:var(--brand);background:var(--brand-soft);' : '') + '">' +
              '<div class="list-row" style="align-items:center;">' +
                '<div class="proj-cover" style="width:42px;height:42px;border-radius:10px;">' +
                  (p.cover ? '<img src="' + esc(p.cover) + '" alt=""/>' : esc((p.name || '摩').slice(0, 1))) +
                '</div>' +
                '<div style="flex:1;min-width:0;">' +
                  '<div style="font-weight:700;font-size:14px;color:var(--text);">' + esc(p.name) + '</div>' +
                  '<div style="display:flex;align-items:center;gap:6px;margin-top:4px;">' +
                    '<span class="badge ' + st.badge + '">' + esc(st.label) + '</span>' +
                    '<span class="card-sub">ID: ' + esc(pid) + '</span>' +
                  '</div>' +
                '</div>' +
                (active ? '<span class="badge badge-mint">当前</span>' : '') +
              '</div></div>';
          }).join('');
          host.querySelectorAll('.list-item').forEach(function (el) {
            el.onclick = function () {
              var picked = filtered[Number(el.getAttribute('data-idx'))];
              closeSheet();
              if (picked && typeof onSelect === 'function') onSelect(picked);
            };
          });
        }
        renderList('');
        body.querySelector('#pp-search').oninput = function (e) { renderList(e.target.value); };
        body.querySelector('#pp-refresh').onclick = function () {
          toast('正在同步账号下全部项目...');
          invokeEngine('member', 'state.refreshProjects', { page: 1, page_size: 80 }).then(function (snap) {
            if (snap && Array.isArray(snap.projects)) {
              Store.projects = snap.projects;
              projects = snap.projects;
              renderList(body.querySelector('#pp-search').value);
              toast('已同步 ' + projects.length + ' 个项目');
            }
          }).catch(function (err) { toast(err.message); });
        };
      }
    );
  }

  function openAccountManager() {
    openSheet('多账号切换与加密保险库',
      '<div id="acc-body"><div class="skeleton"></div><div class="skeleton"></div></div>',
      function (body) {
        function loadAccounts() {
          invokeNative('getAccounts', {}).then(function (res) {
            var list = (res && res.accounts) || [];
            var html = '<div class="card-sub" style="margin-bottom:10px;">账号Cookie与密码均经Android Keystore AES-GCM本机加密存储，绝不上传任何第三方服务器。</div>';
            if (list.length === 0) {
              html += '<div class="empty-state"><div class="empty-title">暂无已保存账号</div><div class="empty-desc">登录后会自动保存免密快照，也可手动添加常用商家号。</div></div>';
            } else {
              html += list.map(function (a) {
                return '<div class="list-item" style="' + (a.active ? 'border-color:var(--brand);' : '') + '">' +
                  '<div class="list-row" style="align-items:center;">' +
                    '<div class="im-avatar">' + esc(a.avatarLetter || '摩') + '</div>' +
                    '<div style="flex:1;min-width:0;">' +
                      '<div style="font-weight:700;">' + esc(a.title) + (a.active ? ' <span class="badge badge-mint">当前</span>' : '') + '</div>' +
                      '<div class="card-sub" style="margin-top:2px;">' + esc(a.subtitle) + '</div>' +
                    '</div>' +
                  '</div>' +
                  '<div class="btn-row" style="margin-top:10px;">' +
                    '<button class="btn btn-primary btn-sm acc-switch" data-key="' + esc(a.accountKey) + '">' + (a.hasSession ? '免密秒切' : '预填登录') + '</button>' +
                    '<button class="btn btn-outline btn-sm acc-edit" data-key="' + esc(a.accountKey) + '">编辑</button>' +
                    '<button class="btn btn-danger btn-sm acc-del" data-key="' + esc(a.accountKey) + '">移除</button>' +
                  '</div></div>';
              }).join('');
            }
            html += '<div class="btn-row" style="margin-top:12px;">' +
              '<button class="btn btn-soft" style="flex:1" id="acc-add">+ 预存新账号</button>' +
              '<button class="btn btn-outline" style="flex:1" id="acc-login">打开安全登录舱</button>' +
            '</div>';
            body.querySelector('#acc-body').innerHTML = html;

            body.querySelectorAll('.acc-switch').forEach(function (btn) {
              btn.onclick = function () {
                var k = btn.getAttribute('data-key');
                invokeNative('switchAccount', { accountKey: k }).then(function (r) {
                  closeSheet();
                  toast(r && r.mode === 'session_restored' ? ('已免密切换至 ' + r.title) : '已打开安全登录舱并自动填入凭据');
                }).catch(function (e) { toast(e.message); });
              };
            });
            body.querySelectorAll('.acc-edit').forEach(function (btn) {
              btn.onclick = function () {
                var k = btn.getAttribute('data-key');
                var target = list.find(function (x) { return x.accountKey === k; });
                openAccountForm(target, loadAccounts);
              };
            });
            body.querySelectorAll('.acc-del').forEach(function (btn) {
              btn.onclick = function () {
                var k = btn.getAttribute('data-key');
                invokeNative('deleteAccount', { accountKey: k }).then(function () {
                  toast('已移除账号');
                  loadAccounts();
                });
              };
            });
            body.querySelector('#acc-add').onclick = function () { openAccountForm(null, loadAccounts); };
            body.querySelector('#acc-login').onclick = function () {
              closeSheet();
              invokeNative('openLogin', {});
            };
          }).catch(function (e) {
            body.querySelector('#acc-body').innerHTML = '<div class="empty-state">' + esc(e.message) + '</div>';
          });
        }
        loadAccounts();
      }
    );
  }

  function openAccountForm(existing, onDone) {
    openSheet(existing ? '编辑已存账号' : '新增预存商家账号',
      '<div class="field"><label class="field-label">备注名称（例如：听枫主号）</label>' +
      '<input id="af-remark" class="input" value="' + esc(existing ? existing.remark : '') + '" placeholder="方便区分多个商家号"/></div>' +
      '<div class="field"><label class="field-label">登录手机号</label>' +
      '<input id="af-phone" class="input" value="' + esc(existing ? existing.phone : '') + '" placeholder="11位手机号"/></div>' +
      '<div class="field"><label class="field-label">登录密码（本机AES-GCM加密保存）</label>' +
      '<input id="af-pwd" type="password" class="input" placeholder="' + (existing ? '留空保持原密码不变' : '选填，登录页自动预填') + '"/></div>' +
      '<button class="btn btn-primary btn-block" id="af-save">加密保存</button>',
      function (body) {
        body.querySelector('#af-save').onclick = function () {
          var remark = body.querySelector('#af-remark').value.trim();
          var phone = body.querySelector('#af-phone').value.trim();
          var pwd = body.querySelector('#af-pwd').value;
          if (!remark && !phone) { toast('请至少填写备注或手机号'); return; }
          invokeNative('saveAccount', {
            accountKey: existing ? existing.accountKey : '',
            remark: remark,
            phone: phone,
            password: pwd,
          }).then(function () {
            toast('已加密保存至本机保险库');
            openAccountManager();
          }).catch(function (e) { toast(e.message); });
        };
      }
    );
  }

  function openDownloadsCenter() {
    openSheet('本地导出与下载管理',
      '<div id="dl-list"><div class="skeleton"></div></div>',
      function (body) {
        invokeNative('getDownloads', {}).then(function (list) {
          var arr = Array.isArray(list) ? list : [];
          if (arr.length === 0) {
            body.querySelector('#dl-list').innerHTML = '<div class="empty-state"><div class="empty-title">暂无导出文件</div><div class="empty-desc">导出的订单Excel、发货单、涉税报表都会保存在 Download/ModianMerchant/。</div></div>';
            return;
          }
          body.querySelector('#dl-list').innerHTML = arr.map(function (r) {
            return '<div class="list-item">' +
              '<div style="font-weight:700;word-break:break-all;">' + esc(r.fileName) + '</div>' +
              '<div class="card-sub" style="margin:4px 0 8px;">' + esc(r.sizeLabel || '') + ' · ' + esc(fmtTime(r.createdAt)) + '</div>' +
              '<div class="btn-row">' +
                '<button class="btn btn-soft btn-sm dl-open" data-id="' + esc(r.id) + '">打开文件</button>' +
                '<button class="btn btn-outline btn-sm dl-share" data-id="' + esc(r.id) + '">分享转发</button>' +
              '</div></div>';
          }).join('');
          body.querySelectorAll('.dl-open').forEach(function (b) {
            b.onclick = function () { invokeNative('openDownload', { id: b.getAttribute('data-id') }); };
          });
          body.querySelectorAll('.dl-share').forEach(function (b) {
            b.onclick = function () { invokeNative('shareDownload', { id: b.getAttribute('data-id') }); };
          });
        }).catch(function (e) {
          body.querySelector('#dl-list').innerHTML = '<div class="empty-state">' + esc(e.message) + '</div>';
        });
      }
    );
  }

  // ================= 8. 通用 CSV 导出辅助（前端即时生成本地Excel兼容CSV） =================
  function exportRowsToCsv(fileName, headers, rows) {
    var escapeCell = function (val) {
      var s = String(val == null ? '' : val).replace(/"/g, '""');
      return '"' + s + '"';
    };
    var lines = [headers.map(escapeCell).join(',')];
    for (var i = 0; i < rows.length; i++) {
      lines.push(rows[i].map(escapeCell).join(','));
    }
    return invokeNative('saveExportFile', {
      fileName: fileName,
      mimeType: 'text/csv',
      text: lines.join('\r\n'),
    }).then(function (rec) {
      toast('已导出至下载目录: ' + (rec && rec.fileName ? rec.fileName : fileName));
      return rec;
    });
  }

  function openOriginalPage(pageId, title, engine) {
    var url = buildOriginalUrl(pageId, Store.currentProject);
    var eng = engine || (url.indexOf('account.modian.com/RongIM') !== -1 ? 'im' : (url.indexOf('http') === 0 && url.indexOf('member.modian.com') === -1 ? 'subsite' : 'member'));
    return invokeNative('openSafeHatch', {
      engine: eng,
      url: url,
      title: title || '原版应急视图',
      desktop: false,
    });
  }

  g.MD = {
    Store: Store,
    Icons: Icons,
    invokeNative: invokeNative,
    invokeEngine: invokeEngine,
    apiCall: apiCall,
    apiBatch: apiBatch,
    apiUpload: apiUpload,
    onEvent: onEvent,
    isMenuAllowed: isMenuAllowed,
    statusInfo: statusInfo,
    buildOriginalUrl: buildOriginalUrl,
    dedupeProjects: dedupeProjects,
    getProId: getProId,
    esc: esc,
    fmtMoney: fmtMoney,
    fmtInt: fmtInt,
    fmtTime: fmtTime,
    toast: toast,
    openSheet: openSheet,
    closeSheet: closeSheet,
    confirmDialog: confirmDialog,
    renderLineChart: renderLineChart,
    openProjectPicker: openProjectPicker,
    openAccountManager: openAccountManager,
    openDownloadsCenter: openDownloadsCenter,
    exportRowsToCsv: exportRowsToCsv,
    openOriginalPage: openOriginalPage,
    Pages: {},
  };
})(typeof window !== 'undefined' ? window : globalThis);
