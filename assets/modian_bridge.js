/* 摩点商家台 - 只读状态桥接、布局守护、SPA路由控制与Blob分片导出拦截脚本
 * 绝对红线：本脚本对摩点业务数据 100% 只读，绝不自动提交/修改/删除任何项目或订单资料。
 */
(function (root) {
  'use strict';

  var g = root || (typeof window !== 'undefined' ? window : globalThis);
  if (!g || !g.document) return;

  var doc = g.document;
  var loc = g.location;
  var CHUNK_SIZE = 512 * 1024; // 512KB per Binder call to avoid TransactionTooLargeException
  var MAX_BLOB_CACHE = 12;

  function classifyHost(hostname) {
    var h = (hostname || '').toLowerCase();
    var p = (loc && loc.pathname ? loc.pathname : '').toLowerCase();
    if (h === 'member.modian.com') return 'member';
    if (
      h === 'login.modian.com' ||
      (h === 'account.modian.com' && (p === '/' || p === '' || p.indexOf('/login') === 0 || p.indexOf('/u/login') === 0)) ||
      (p.indexOf('/u/login') === 0 && (h === 'm.modian.com' || h === 'me.modian.com' || h === 'zhongchou.modian.com'))
    ) {
      return 'login';
    }
    return 'subsite';
  }

  function classifyPage(hostname, pathname) {
    var h = (hostname || '').toLowerCase();
    var p = (pathname || '').toLowerCase();
    if (h === 'account.modian.com') {
      if (p.indexOf('/rongim') === 0) return 'rongim';
      if (p.indexOf('/chatrecord') === 0) return 'chatrecord';
      if (p.indexOf('/customerservice') === 0) return 'cs';
    }
    if (h === 'www.modian.com' && p.indexOf('/message') === 0) return 'msglist';
    return '';
  }

  function applyHostClasses() {
    var htmlEl = doc.documentElement;
    if (!htmlEl || !htmlEl.classList) return;
    htmlEl.classList.remove(
      'md-host-member',
      'md-host-login',
      'md-host-subsite',
      'md-page-rongim',
      'md-page-chatrecord',
      'md-page-cs',
      'md-page-msglist'
    );
    var kind = classifyHost(loc && loc.hostname);
    htmlEl.classList.add('md-host-' + kind);
    var page = classifyPage(loc && loc.hostname, loc && loc.pathname);
    if (page) {
      htmlEl.classList.add('md-page-' + page);
      if (page === 'rongim' && typeof htmlEl.getAttribute === 'function' && !htmlEl.getAttribute('data-md-im-pane')) {
        htmlEl.setAttribute('data-md-im-pane', 'list');
      }
    }
    return kind;
  }

  function ensureViewport(mode) {
    if (!doc.head) return;
    var meta = doc.querySelector('meta[name="viewport"]');
    if (!meta) {
      meta = doc.createElement('meta');
      meta.setAttribute('name', 'viewport');
      doc.head.appendChild(meta);
    }
    if (mode === 'desktop') {
      meta.setAttribute(
        'content',
        'width=1280,initial-scale=0.32,minimum-scale=0.25,maximum-scale=3.0,user-scalable=yes'
      );
    } else {
      meta.setAttribute(
        'content',
        'width=device-width,initial-scale=1.0,maximum-scale=3.0,user-scalable=yes'
      );
    }
  }

  function injectCss(cssText) {
    if (!cssText || !doc.head) return;
    var el = doc.getElementById('md-app-mobile-style');
    if (!el) {
      el = doc.createElement('style');
      el.id = 'md-app-mobile-style';
      el.type = 'text/css';
      doc.head.appendChild(el);
    }
    if (el.textContent !== cssText) {
      el.textContent = cssText;
    }
  }

  function parseInlinePx(val) {
    if (!val || typeof val !== 'string') return 0;
    var m = val.match(/^\s*(\d+(?:\.\d+)?)px\s*$/i);
    return m ? parseFloat(m[1]) : 0;
  }

  function tagCompatContainers() {
    if (!doc.body) return;
    try {
      var boxes = doc.body.querySelectorAll('.box > .content');
      for (var i = 0; i < boxes.length; i++) {
        var b = boxes[i];
        if (b && b.querySelector && b.querySelector(':scope > .content-left')) {
          if (b.classList && !b.classList.contains('md-deliver-split')) {
            b.classList.add('md-deliver-split');
          }
        }
      }
      var previewBoxes = doc.body.querySelectorAll('.box');
      for (var j = 0; j < previewBoxes.length; j++) {
        var pb = previewBoxes[j];
        if (pb && pb.querySelector && pb.querySelector('.previewEditor')) {
          if (pb.classList && !pb.classList.contains('md-update-preview-box')) {
            pb.classList.add('md-update-preview-box');
          }
        }
      }
    } catch (_) {}
  }

  function runFluidGuard() {
    var htmlEl = doc.documentElement;
    if (!htmlEl || !htmlEl.classList.contains('md-app-mobile') || !htmlEl.classList.contains('md-host-member')) {
      return;
    }
    if (!doc.body) return;
    tagCompatContainers();
    var nodes = doc.body.querySelectorAll('[style*="width"]');
    var hasChart = false;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (!n || !n.tagName) continue;
      var tag = n.tagName.toUpperCase();
      if (
        tag === 'TABLE' ||
        tag === 'COLGROUP' ||
        tag === 'COL' ||
        tag === 'THEAD' ||
        tag === 'TBODY' ||
        tag === 'TR' ||
        tag === 'TD' ||
        tag === 'TH' ||
        tag === 'CANVAS' ||
        tag === 'SVG' ||
        tag === 'IMG'
      ) {
        if (tag === 'CANVAS') hasChart = true;
        continue;
      }
      var cls = typeof n.className === 'string' ? n.className : '';
      if (
        cls.indexOf('el-table__') !== -1 ||
        cls.indexOf('tox-') !== -1 ||
        cls.indexOf('el-scrollbar__') !== -1
      ) {
        continue;
      }
      var w = parseInlinePx(n.style && n.style.width);
      var mw = parseInlinePx(n.style && n.style.minWidth);
      if (w >= 450 || mw >= 450) {
        n.setAttribute('data-md-fluid', '1');
      }
    }
    if (hasChart && typeof g.dispatchEvent === 'function' && typeof g.Event === 'function') {
      try {
        g.setTimeout(function () {
          try {
            g.dispatchEvent(new g.Event('resize'));
          } catch (_) {}
        }, 120);
      } catch (_) {}
    }
  }

  function getVueContext() {
    var appEl = doc.getElementById('app') || doc.querySelector('#app');
    var vueApp = appEl && appEl.__vue_app__;
    var gp = vueApp && vueApp.config && vueApp.config.globalProperties;
    if (!gp) return { store: null, router: null };
    return {
      store: gp.$store || null,
      router: gp.$router || null,
    };
  }

  function normalizeProject(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = raw.id != null ? String(raw.id) : (raw.pro_id != null ? String(raw.pro_id) : '');
    var tempId = raw.temp_id != null && String(raw.temp_id) !== '0' ? String(raw.temp_id) : '';
    var name = String(raw.title || raw.name || raw.pro_name || '').trim();
    if (!id && !tempId) return null;
    var cover = String(raw.wb_logo_1 || raw.logo || raw.cover || raw.pic || '').trim();
    var statusCode = -999;
    if (raw.status_code !== undefined && raw.status_code !== null && raw.status_code !== '') {
      var parsed = parseInt(raw.status_code, 10);
      if (!isNaN(parsed)) statusCode = parsed;
    }
    var statusTxt = String(raw.status_txt || raw.status_name || raw.status_desc || '').trim();
    var proClass = String(raw.pro_class || '').trim();
    return {
      id: id,
      temp_id: tempId,
      name: name || ('项目 ' + (id || tempId)),
      cover: cover,
      status_code: statusCode,
      status_txt: statusTxt,
      pro_class: proClass,
    };
  }

  function extractDomProjects() {
    var out = [];
    var seen = {};
    var items = doc.querySelectorAll('.pro_item, .drawer-pro-item');
    for (var i = 0; i < items.length; i++) {
      var el = items[i];
      var p = el.querySelector('p');
      var img = el.querySelector('img');
      var name = p ? String(p.textContent || '').trim() : '';
      if (!name || seen[name]) continue;
      seen[name] = true;
      var cover = img ? (img.getAttribute('src') || '') : '';
      out.push({
        id: '',
        temp_id: '',
        name: name,
        cover: cover,
        status_code: -999,
        status_txt: '',
        pro_class: '',
      });
    }
    return out;
  }

  function collectReadOnlyState() {
    var ctx = getVueContext();
    var store = ctx.store;
    var state = (store && store.state) || {};
    var userState = state.user || {};
    var userDetail = userState.userDetail || {};
    var projState = state.project || {};
    var msgState = state.message || {};
    var imState = state.im || {};

    var cookieStr = '';
    try {
      cookieStr = doc.cookie || '';
    } catch (_) {}
    var hasTokenCookie = cookieStr.indexOf('MDUSERTOKEN=') !== -1;

    var userId = String(userState.user_id || userState.userId || userDetail.user_id || userDetail.id || '');
    var nickname = String(
      userDetail.username ||
      userDetail.nickname ||
      userDetail.user_name ||
      (userState.user && (userState.user.nickname || userState.user.username)) ||
      ''
    ).trim();
    var avatar = String(
      userDetail.icon || userDetail.logo || userState.userIcon || ''
    ).trim();

    var loggedIn = Boolean(hasTokenCookie || userId);

    // Deduplicate projects from firstProList + proList
    var merged = [];
    var seen = {};
    function pushList(arr) {
      if (!Array.isArray(arr)) return;
      for (var i = 0; i < arr.length; i++) {
        var norm = normalizeProject(arr[i]);
        if (!norm) continue;
        var key = (norm.id || '') + '|' + (norm.temp_id || '');
        if (seen[key]) continue;
        seen[key] = true;
        merged.push(norm);
      }
    }
    pushList(projState.firstProList);
    pushList(projState.proList);

    var curProInfo = projState.proInfo || {};
    var curId = curProInfo.id != null ? String(curProInfo.id) : '';
    var curNorm = normalizeProject(curProInfo.info);
    if (curNorm && curNorm.id) {
      var curKey = curNorm.id + '|' + curNorm.temp_id;
      if (!seen[curKey]) {
        seen[curKey] = true;
        merged.unshift(curNorm);
      }
    }
    if (merged.length === 0 && classifyHost(loc && loc.hostname) === 'member') {
      var domList = extractDomProjects();
      if (domList.length > 0) merged = domList;
    }

    var unreadMsg = Number(msgState.messageNum || 0) || 0;
    var unreadIm = 0;
    if (typeof imState.unreadCount === 'number') unreadIm = imState.unreadCount;
    else if (typeof imState.imNum === 'number') unreadIm = imState.imNum;
    else if (typeof imState.unReadNum === 'number') unreadIm = imState.unReadNum;

    return {
      hostKind: classifyHost(loc && loc.hostname),
      url: loc ? String(loc.href || '') : '',
      path: loc ? String((loc.pathname || '') + (loc.search || '')) : '',
      title: String(doc.title || ''),
      loggedIn: loggedIn,
      user: {
        user_id: userId,
        nickname: nickname,
        avatar: avatar,
      },
      unreadMsg: unreadMsg,
      unreadIm: unreadIm,
      currentProjectId: curId || (curNorm ? curNorm.id : ''),
      currentProject: curNorm,
      projects: merged,
      hasRouter: Boolean(ctx.router),
    };
  }

  var syncTimer = null;
  var lastPayloadStr = '';
  function scheduleStateSync(force) {
    if (syncTimer) g.clearTimeout(syncTimer);
    syncTimer = g.setTimeout(function () {
      syncTimer = null;
      try {
        var payload = collectReadOnlyState();
        var s = JSON.stringify(payload);
        if (!force && s === lastPayloadStr) return;
        lastPayloadStr = s;
        if (g.ModianBridge && typeof g.ModianBridge.onStateSync === 'function') {
          g.ModianBridge.onStateSync(s);
        }
      } catch (_) {}
    }, force ? 20 : 220);
  }

  // ================= Blob / Data URL 分片下载拦截 =================
  var blobCache = new Map();
  var blobOrder = [];
  function rememberBlob(url, blob) {
    try {
      blobCache.set(url, blob);
      blobOrder.push(url);
      while (blobOrder.length > MAX_BLOB_CACHE) {
        var oldest = blobOrder.shift();
        blobCache.delete(oldest);
      }
    } catch (_) {}
  }

  function guessFileName(anchor, mime) {
    var raw = '';
    try {
      raw = (anchor && (anchor.getAttribute('download') || anchor.download)) || '';
    } catch (_) {}
    raw = String(raw || '').trim();
    if (raw) return raw;
    var ext = '.bin';
    var m = String(mime || '').toLowerCase();
    if (m.indexOf('spreadsheetml') !== -1) ext = '.xlsx';
    else if (m.indexOf('ms-excel') !== -1) ext = '.xls';
    else if (m.indexOf('csv') !== -1) ext = '.csv';
    else if (m.indexOf('pdf') !== -1) ext = '.pdf';
    else if (m.indexOf('png') !== -1) ext = '.png';
    else if (m.indexOf('jpeg') !== -1 || m.indexOf('jpg') !== -1) ext = '.jpg';
    else if (m.indexOf('zip') !== -1) ext = '.zip';
    else if (m.indexOf('json') !== -1) ext = '.json';
    else if (m.indexOf('text/plain') !== -1) ext = '.txt';
    var d = new Date();
    var ts =
      d.getFullYear() +
      String(d.getMonth() + 1).padStart(2, '0') +
      String(d.getDate()).padStart(2, '0') +
      '_' +
      String(d.getHours()).padStart(2, '0') +
      String(d.getMinutes()).padStart(2, '0') +
      String(d.getSeconds()).padStart(2, '0');
    return 'modian_export_' + ts + ext;
  }

  function sendBase64ToNative(filename, mime, base64Body) {
    var bridge = g.ModianBridge;
    if (!bridge) return false;
    var body = String(base64Body || '');
    if (
      typeof bridge.beginBase64File === 'function' &&
      typeof bridge.appendBase64Chunk === 'function' &&
      typeof bridge.finishBase64File === 'function'
    ) {
      var token = bridge.beginBase64File(filename, mime || 'application/octet-stream');
      if (!token) return false;
      for (var i = 0; i < body.length; i += CHUNK_SIZE) {
        bridge.appendBase64Chunk(token, body.slice(i, i + CHUNK_SIZE));
      }
      bridge.finishBase64File(token);
      return true;
    }
    if (typeof bridge.saveBase64File === 'function') {
      bridge.saveBase64File(filename, mime || 'application/octet-stream', body);
      return true;
    }
    return false;
  }

  function interceptDownloadAnchor(anchor) {
    if (!anchor || !anchor.getAttribute) return false;
    var href = anchor.getAttribute('href') || anchor.href || '';
    if (!href) return false;
    var isBlob = href.indexOf('blob:') === 0;
    var isData = href.indexOf('data:') === 0;
    if (!isBlob && !isData) return false;
    if (!g.ModianBridge) return false;

    if (isData) {
      var comma = href.indexOf(',');
      if (comma === -1) return false;
      var header = href.slice(5, comma);
      var mime = header.split(';')[0] || 'application/octet-stream';
      var isB64 = header.indexOf(';base64') !== -1;
      var rawBody = href.slice(comma + 1);
      var b64 = '';
      if (isB64) {
        b64 = rawBody;
      } else if (typeof g.btoa === 'function') {
        try {
          var decoded = decodeURIComponent(rawBody);
          b64 = g.btoa(unescape(encodeURIComponent(decoded)));
        } catch (_) {
          b64 = '';
        }
      }
      var fname = guessFileName(anchor, mime);
      sendBase64ToNative(fname, mime, b64);
      return true;
    }

    var blobPromise;
    if (blobCache.has(href)) {
      blobPromise = Promise.resolve(blobCache.get(href));
    } else if (typeof g.fetch === 'function') {
      blobPromise = g.fetch(href).then(function (r) {
        return r.blob();
      });
    } else {
      return false;
    }

    var hintedName = '';
    try {
      hintedName = anchor.getAttribute('download') || anchor.download || '';
    } catch (_) {}

    blobPromise
      .then(function (blob) {
        return new Promise(function (resolve, reject) {
          var reader = new g.FileReader();
          reader.onloadend = function () {
            var res = String(reader.result || '');
            var idx = res.indexOf(',');
            var b64Body = idx >= 0 ? res.slice(idx + 1) : res;
            var mime = (blob && blob.type) || 'application/octet-stream';
            var finalName = hintedName ? hintedName : guessFileName(anchor, mime);
            resolve(sendBase64ToNative(finalName, mime, b64Body));
          };
          reader.onerror = function () {
            reject(new Error('FileReader error'));
          };
          reader.readAsDataURL(blob);
        });
      })
      .catch(function (err) {
        if (g.ModianBridge && typeof g.ModianBridge.showToast === 'function') {
          g.ModianBridge.showToast('导出失败: ' + (err && err.message ? err.message : '读取文件异常'));
        }
      });

    return true;
  }

  function installDownloadHooks() {
    if (g.URL && typeof g.URL.createObjectURL === 'function' && !g.URL.__mdHooked) {
      var origCreate = g.URL.createObjectURL.bind(g.URL);
      g.URL.createObjectURL = function (obj) {
        var url = origCreate(obj);
        if (obj && (typeof g.Blob === 'function' ? obj instanceof g.Blob : typeof obj.size === 'number')) {
          rememberBlob(url, obj);
        }
        return url;
      };
      g.URL.__mdHooked = true;
    }

    if (g.HTMLAnchorElement && g.HTMLAnchorElement.prototype && !g.HTMLAnchorElement.prototype.__mdClickHooked) {
      var origAnchorClick = g.HTMLAnchorElement.prototype.click;
      g.HTMLAnchorElement.prototype.click = function () {
        if (interceptDownloadAnchor(this)) return;
        return origAnchorClick.apply(this, arguments);
      };
      g.HTMLAnchorElement.prototype.__mdClickHooked = true;
    }

    doc.addEventListener(
      'click',
      function (ev) {
        var el = ev && ev.target;
        while (el && el !== doc) {
          if (el.tagName && el.tagName.toUpperCase() === 'A') {
            if (interceptDownloadAnchor(el)) {
              ev.preventDefault();
              ev.stopPropagation();
            }
            break;
          }
          el = el.parentNode;
        }
      },
      true
    );
  }

  function installReadOnlyNetworkObserver() {
    if (!g.XMLHttpRequest || !g.XMLHttpRequest.prototype || g.XMLHttpRequest.prototype.__mdObserved) return;
    var origOpen = g.XMLHttpRequest.prototype.open;
    var origSend = g.XMLHttpRequest.prototype.send;
    g.XMLHttpRequest.prototype.open = function (method, url) {
      try {
        this.__mdReqUrl = String(url || '');
      } catch (_) {}
      return origOpen.apply(this, arguments);
    };
    g.XMLHttpRequest.prototype.send = function () {
      var self = this;
      var u = self.__mdReqUrl || '';
      if (
        u.indexOf('build_product_list') !== -1 ||
        u.indexOf('pro_info') !== -1 ||
        u.indexOf('user_info') !== -1 ||
        u.indexOf('unread') !== -1
      ) {
        self.addEventListener('loadend', function () {
          scheduleStateSync(true);
        });
      }
      return origSend.apply(this, arguments);
    };
    g.XMLHttpRequest.prototype.__mdObserved = true;
  }

  var routerHooked = false;
  function tryHookRouter() {
    if (routerHooked) return;
    var ctx = getVueContext();
    if (ctx.router && typeof ctx.router.afterEach === 'function') {
      routerHooked = true;
      ctx.router.afterEach(function () {
        applyHostClasses();
        scheduleStateSync(true);
        processNotifications();
        g.setTimeout(ensureMemberHomeLanded, 200);
        g.setTimeout(runFluidGuard, 260);
      });
    }
  }

  // ================= 首页空父路由自愈跳转（修复点掉通知后主面板一片空白） =================
  var homeLandingTimer = null;
  var homeLandingRetries = 0;
  function ensureMemberHomeLanded() {
    if (classifyHost(loc && loc.hostname) !== 'member') return;
    var p = (loc && loc.pathname ? loc.pathname : '').replace(/\/+$/, '') || '/';
    if (p !== '/' && p !== '/project_manage' && p !== '/project_manage/index') {
      homeLandingRetries = 0;
      return;
    }
    var ctx = getVueContext();
    var store = ctx.store;
    var router = ctx.router;
    if (!store || !router || typeof router.replace !== 'function') {
      if (homeLandingRetries < 5) {
        homeLandingRetries++;
        if (homeLandingTimer) g.clearTimeout(homeLandingTimer);
        homeLandingTimer = g.setTimeout(ensureMemberHomeLanded, 450);
      }
      return;
    }
    var ps = (store.state && store.state.project) || {};
    var list = (Array.isArray(ps.proList) && ps.proList.length > 0)
      ? ps.proList
      : (Array.isArray(ps.firstProList) ? ps.firstProList : []);
    if (list.length > 0) {
      var p0 = list[0];
      var tid = p0 && p0.temp_id != null ? String(p0.temp_id) : '';
      var pid = p0 && p0.id != null ? String(p0.id) : '';
      var isTemp = tid && tid !== '0' && Number(p0.status_code) === -3 && String(p0.pro_class) !== '201';
      var target = isTemp ? ('/project_manage/index/temp/' + tid) : (pid ? '/project_manage/index/' + pid : '');
      if (target) {
        homeLandingRetries = 0;
        var res = router.replace(target);
        if (res && typeof res.catch === 'function') res.catch(function () {});
        scheduleStateSync(true);
      }
      return;
    }
    // 仅有登录态 Cookie 且尚无项目时尝试只读拉取一次列表
    var hasToken = false;
    try { hasToken = (doc.cookie || '').indexOf('MDUSERTOKEN=') !== -1; } catch (_) {}
    if (hasToken && homeLandingRetries < 4) {
      homeLandingRetries++;
      if (homeLandingTimer) g.clearTimeout(homeLandingTimer);
      homeLandingTimer = g.setTimeout(function () {
        if (typeof store.dispatch === 'function') {
          try {
            var d = store.dispatch('getProList', 1);
            if (d && typeof d.then === 'function') {
              d.then(function () { ensureMemberHomeLanded(); }).catch(function () {});
              return;
            }
          } catch (_) {}
        }
        ensureMemberHomeLanded();
      }, 900);
    }
  }

  // ================= 通知弹窗关闭记忆与去重（纯前端，绝不调用后台已读写接口） =================
  var NOTIFY_STORE_KEY = 'md_dismissed_notifies_v1';
  var NOTIFY_TTL_MS = 24 * 60 * 60 * 1000;

  function getCurrentUidForKey() {
    try {
      var m = (doc.cookie || '').match(/(?:^|;\s*)MDUSERTOKEN=([^;]+)/);
      if (m && m[1]) {
        var val = decodeURIComponent(m[1]);
        var parts = val.split('#');
        if (parts[0]) return parts[0];
      }
    } catch (_) {}
    return 'default';
  }

  function loadDismissedNotifies() {
    var out = {};
    try {
      var raw = g.localStorage ? g.localStorage.getItem(NOTIFY_STORE_KEY) : null;
      if (!raw) return out;
      var parsed = JSON.parse(raw);
      var now = Date.now();
      if (parsed && typeof parsed === 'object') {
        for (var k in parsed) {
          if (Object.prototype.hasOwnProperty.call(parsed, k) && Number(parsed[k]) > now) {
            out[k] = Number(parsed[k]);
          }
        }
      }
    } catch (_) {}
    return out;
  }

  function saveDismissedNotifies(map) {
    try {
      if (g.localStorage) {
        g.localStorage.setItem(NOTIFY_STORE_KEY, JSON.stringify(map));
      }
    } catch (_) {}
  }

  function getNotifyFingerprint(notifyEl) {
    if (!notifyEl) return '';
    var titleEl = notifyEl.querySelector ? notifyEl.querySelector('.el-notification__title') : null;
    var contEl = notifyEl.querySelector ? notifyEl.querySelector('.el-notification__content') : null;
    var titleTxt = titleEl ? String(titleEl.textContent || '') : '';
    var bodyTxt = contEl ? String(contEl.textContent || '') : '';
    // 剔除按钮固定文案避免干扰指纹
    bodyTxt = bodyTxt.replace(/设为已读|查看全部/g, '');
    var raw = (titleTxt + '|' + bodyTxt).replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!raw || raw === '|') return '';
    return getCurrentUidForKey() + '|' + raw;
  }

  function rememberDismissedNotify(fp) {
    if (!fp) return;
    var map = loadDismissedNotifies();
    map[fp] = Date.now() + NOTIFY_TTL_MS;
    saveDismissedNotifies(map);
  }

  function processNotifications() {
    if (!doc.body || !doc.body.querySelectorAll) return;
    var list = doc.body.querySelectorAll('.el-notification');
    if (!list || list.length === 0) return;
    var dismissed = loadDismissedNotifies();
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var fp = getNotifyFingerprint(el);
      if (fp && dismissed[fp]) {
        try {
          if (el.style && typeof el.style.setProperty === 'function') {
            el.style.setProperty('display', 'none', 'important');
          } else if (el.style) {
            el.style.display = 'none';
          }
        } catch (_) {}
        if (!el.__mdAutoClosed) {
          el.__mdAutoClosed = true;
          var closeBtn = el.querySelector ? el.querySelector('.el-notification__closeBtn') : null;
          if (closeBtn && typeof closeBtn.click === 'function') {
            try { closeBtn.click(); } catch (_) {}
          }
        }
        continue;
      }
      if (!el.__mdNotifyBound && typeof el.addEventListener === 'function') {
        el.__mdNotifyBound = true;
        (function (node, key) {
          var mark = function () { rememberDismissedNotify(key); };
          var cb = node.querySelector ? node.querySelector('.el-notification__closeBtn') : null;
          if (cb && typeof cb.addEventListener === 'function') cb.addEventListener('click', mark, true);
          var btn1 = node.querySelector ? node.querySelector('#customButton1') : null;
          if (btn1 && typeof btn1.addEventListener === 'function') btn1.addEventListener('click', mark, true);
          var btn2 = node.querySelector ? node.querySelector('#customButton2') : null;
          if (btn2 && typeof btn2.addEventListener === 'function') btn2.addEventListener('click', mark, true);
          var links = node.querySelectorAll ? node.querySelectorAll('a') : [];
          for (var j = 0; j < links.length; j++) {
            if (links[j] && typeof links[j].addEventListener === 'function') {
              links[j].addEventListener('click', mark, true);
            }
          }
        })(el, fp);
      }
    }
  }

  // ================= RongIM 客服手机单屏三视图与发送按钮 =================
  function setImPane(pane) {
    var htmlEl = doc.documentElement;
    if (!htmlEl || !htmlEl.setAttribute) return;
    htmlEl.setAttribute('data-md-im-pane', pane);
    if (pane === 'chat') {
      g.setTimeout(function () {
        var msgList = doc.querySelector ? doc.querySelector('.itemList') : null;
        if (msgList && typeof msgList.scrollHeight === 'number') {
          msgList.scrollTop = msgList.scrollHeight;
        }
      }, 80);
    }
  }

  function triggerRongImSend() {
    var ta = doc.querySelector ? doc.querySelector('.talkSession .inputField .input textarea') : null;
    if (!ta) return false;
    // 优先调用所在 Vue2 组件的 sendFun 方法（补齐 Enter 键完整字段）
    var cur = ta;
    for (var depth = 0; depth < 8 && cur; depth++) {
      var vm = cur.__vue__;
      if (vm && typeof vm.sendFun === 'function') {
        try {
          var ev = {
            type: 'keydown',
            key: 'Enter',
            code: 'Enter',
            keyCode: 13,
            which: 13,
            shiftKey: false,
            ctrlKey: false,
            metaKey: false,
            preventDefault: function () {},
            stopPropagation: function () {},
          };
          vm.sendFun(ev);
          return true;
        } catch (_) {}
      }
      cur = cur.parentNode;
    }
    // 兜底：派发标准 Enter keydown 事件（确保 keyCode/which 均可读取）
    if (typeof g.KeyboardEvent === 'function' && typeof ta.dispatchEvent === 'function') {
      var kev = new g.KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true,
      });
      try {
        Object.defineProperty(kev, 'keyCode', { value: 13 });
        Object.defineProperty(kev, 'which', { value: 13 });
      } catch (_) {}
      ta.dispatchEvent(kev);
      return true;
    }
    return false;
  }

  function scrollRongImToBottom() {
    var msgList = doc.querySelector ? doc.querySelector('.itemList') : null;
    if (msgList && typeof msgList.scrollHeight === 'number') {
      msgList.scrollTop = msgList.scrollHeight;
    }
  }

  var rongDelegated = false;
  var rongViewportBound = false;
  function enhanceRongImMobile() {
    var htmlEl = doc.documentElement;
    if (!htmlEl || !htmlEl.classList || !htmlEl.classList.contains('md-page-rongim')) return;
    if (!htmlEl.getAttribute('data-md-im-pane')) {
      htmlEl.setAttribute('data-md-im-pane', 'list');
    }

    // 标记非 .center 内部的页面大 header，确保 chat/orders 模式下无残留占位
    if (doc.querySelectorAll) {
      var headers = doc.querySelectorAll('.home .header');
      for (var hi = 0; hi < headers.length; hi++) {
        var hdr = headers[hi];
        if (!hdr || (hdr.closest && hdr.closest('.center'))) continue;
        if (hdr.classList && !hdr.classList.contains('md-im-page-header')) {
          hdr.classList.add('md-im-page-header');
        }
        var hp = hdr.parentNode;
        if (
          hp &&
          hp.classList &&
          !hp.classList.contains('home') &&
          hp.querySelector &&
          !hp.querySelector('.center') &&
          !hp.classList.contains('md-im-page-header')
        ) {
          hp.classList.add('md-im-page-header');
        }
      }
    }

    // 为 .home 与 .center 之间的中间包装层补充弹性容器类
    var homeEl = doc.querySelector ? doc.querySelector('.home') : null;
    var centerEl = doc.querySelector ? doc.querySelector('.home .center') : null;
    if (homeEl && centerEl) {
      var anc = centerEl.parentNode;
      while (anc && anc !== homeEl && anc !== doc.body) {
        if (anc.classList && !anc.classList.contains('md-im-flex-parent')) {
          anc.classList.add('md-im-flex-parent');
        }
        anc = anc.parentNode;
      }
    }

    if (!rongViewportBound) {
      rongViewportBound = true;
      var onVpResize = function () {
        if (
          htmlEl.classList &&
          htmlEl.classList.contains('md-page-rongim') &&
          htmlEl.getAttribute('data-md-im-pane') === 'chat'
        ) {
          g.setTimeout(scrollRongImToBottom, 60);
        }
      };
      if (g.visualViewport && typeof g.visualViewport.addEventListener === 'function') {
        g.visualViewport.addEventListener('resize', onVpResize);
      } else if (typeof g.addEventListener === 'function') {
        g.addEventListener('resize', onVpResize);
      }
    }

    if (!rongDelegated && typeof doc.addEventListener === 'function') {
      rongDelegated = true;
      doc.addEventListener('click', function (ev) {
        var el = ev && ev.target;
        while (el && el !== doc) {
          if (el.id === 'friend_list') break;
          var cls = typeof el.className === 'string' ? el.className : '';
          if (cls.indexOf('item') !== -1 && el.parentNode && (el.parentNode.id === 'friend_list' || (el.parentNode.className || '').indexOf('friend_list') !== -1)) {
            setImPane('chat');
            break;
          }
          el = el.parentNode;
        }
      }, true);
    }

    var topBar = doc.querySelector ? doc.querySelector('.sessionList .top') : null;
    if (topBar && !doc.getElementById('md-im-back-btn')) {
      var backBtn = doc.createElement('button');
      backBtn.id = 'md-im-back-btn';
      backBtn.type = 'button';
      backBtn.textContent = '← 会话';
      backBtn.addEventListener('click', function () { setImPane('list'); });
      if (typeof topBar.insertBefore === 'function' && topBar.firstChild) {
        topBar.insertBefore(backBtn, topBar.firstChild);
      } else {
        topBar.appendChild(backBtn);
      }
    }

    var orderField = doc.querySelector ? doc.querySelector('.home .center .orderField') : null;
    var ordersBtn = doc.getElementById('md-im-orders-btn');
    if (topBar && orderField && !ordersBtn) {
      ordersBtn = doc.createElement('button');
      ordersBtn.id = 'md-im-orders-btn';
      ordersBtn.type = 'button';
      ordersBtn.textContent = '订单';
      ordersBtn.addEventListener('click', function () { setImPane('orders'); });
      topBar.appendChild(ordersBtn);
    }
    if (ordersBtn) {
      ordersBtn.style.visibility = orderField ? 'visible' : 'hidden';
    }

    if (orderField && !doc.getElementById('md-im-order-back')) {
      var ob = doc.createElement('div');
      ob.id = 'md-im-order-back';
      ob.textContent = '← 返回当前对话';
      ob.addEventListener('click', function () { setImPane('chat'); });
      if (typeof orderField.insertBefore === 'function' && orderField.firstChild) {
        orderField.insertBefore(ob, orderField.firstChild);
      } else {
        orderField.appendChild(ob);
      }
    }

    var inputWrap = doc.querySelector ? doc.querySelector('.talkSession .inputField .input') : null;
    if (inputWrap && !doc.getElementById('md-im-send-btn')) {
      var sendBtn = doc.createElement('button');
      sendBtn.id = 'md-im-send-btn';
      sendBtn.type = 'button';
      sendBtn.textContent = '发送';
      sendBtn.addEventListener('click', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        triggerRongImSend();
      });
      inputWrap.appendChild(sendBtn);
    }

    var chatTa = doc.querySelector ? doc.querySelector('.talkSession .inputField .input textarea') : null;
    if (chatTa && !chatTa.__mdFocusBound && typeof chatTa.addEventListener === 'function') {
      chatTa.__mdFocusBound = true;
      chatTa.addEventListener('focus', function () {
        g.setTimeout(function () {
          scrollRongImToBottom();
          if (typeof chatTa.scrollIntoView === 'function') {
            try { chatTa.scrollIntoView({ block: 'nearest' }); } catch (_) {}
          }
        }, 150);
        g.setTimeout(scrollRongImToBottom, 350);
      });
    }
  }

  var observerTimer = null;
  function installMutationObserver() {
    if (typeof g.MutationObserver !== 'function' || !doc.body) return;
    if (g.__mdMutationObserver) return;
    var obs = new g.MutationObserver(function () {
      if (observerTimer) g.clearTimeout(observerTimer);
      observerTimer = g.setTimeout(function () {
        observerTimer = null;
        tryHookRouter();
        processNotifications();
        enhanceRongImMobile();
        ensureMemberHomeLanded();
        runFluidGuard();
        scheduleStateSync(false);
      }, 280);
    });
    obs.observe(doc.body, { childList: true, subtree: true });
    g.__mdMutationObserver = obs;
  }

  // ================= 对外暴露给原生层调用的API =================
  g.__modianSetMode = function (mode, cssText) {
    var m = mode === 'desktop' ? 'desktop' : 'mobile';
    var htmlEl = doc.documentElement;
    applyHostClasses();
    if (cssText) injectCss(cssText);
    if (m === 'desktop') {
      if (htmlEl && htmlEl.classList) htmlEl.classList.remove('md-app-mobile');
      ensureViewport('desktop');
    } else {
      if (htmlEl && htmlEl.classList) htmlEl.classList.add('md-app-mobile');
      ensureViewport('mobile');
      runFluidGuard();
    }
    try {
      g.setTimeout(function () {
        try {
          g.dispatchEvent(new g.Event('resize'));
        } catch (_) {}
      }, 150);
    } catch (_) {}
    return m;
  };

  g.__modianSyncNow = function () {
    applyHostClasses();
    tryHookRouter();
    processNotifications();
    enhanceRongImMobile();
    ensureMemberHomeLanded();
    scheduleStateSync(true);
  };

  g.__modianHandleBack = function () {
    var htmlEl = doc.documentElement;
    if (htmlEl && htmlEl.classList && htmlEl.classList.contains('md-app-mobile') && htmlEl.classList.contains('md-page-rongim')) {
      var pane = htmlEl.getAttribute('data-md-im-pane') || 'list';
      if (pane === 'orders') {
        setImPane('chat');
        return 'handled';
      }
      if (pane === 'chat') {
        setImPane('list');
        return 'handled';
      }
    }
    return '';
  };

  g.__modianFillLogin = function (phone, password) {
    var p = String(phone || '').trim();
    var pwd = String(password || '');
    if (!p && !pwd) return 'empty';
    // 尝试切换到「账号密码登录」标签页
    var tabs = doc.querySelectorAll ? doc.querySelectorAll('.tab div, .tab span, .tab li') : [];
    for (var i = 0; i < tabs.length; i++) {
      var t = String(tabs[i].textContent || '').trim();
      if (t.indexOf('密码') !== -1 && typeof tabs[i].click === 'function') {
        try { tabs[i].click(); } catch (_) {}
        break;
      }
    }
    function setNativeVal(el, val) {
      if (!el) return false;
      try {
        var proto = g.HTMLInputElement && g.HTMLInputElement.prototype;
        var desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
        if (desc && desc.set) desc.set.call(el, val);
        else el.value = val;
      } catch (_) {
        el.value = val;
      }
      if (typeof el.dispatchEvent === 'function' && typeof g.Event === 'function') {
        el.dispatchEvent(new g.Event('input', { bubbles: true }));
        el.dispatchEvent(new g.Event('change', { bubbles: true }));
      }
      return true;
    }
    var fill = function () {
      var phoneEl = doc.querySelector
        ? (doc.querySelector('.m_account input[type="text"], .m_account input[type="tel"], input.phone, input[name="phone"], input[placeholder*="手机"], input[placeholder*="账号"]') || null)
        : null;
      var pwdEl = doc.querySelector
        ? (doc.querySelector('input[type="password"], input.password') || null)
        : null;
      var ok1 = p ? setNativeVal(phoneEl, p) : false;
      var ok2 = pwd ? setNativeVal(pwdEl, pwd) : false;
      return (ok1 || ok2) ? 'filled' : 'not_found';
    };
    var res = fill();
    if (res === 'not_found') {
      g.setTimeout(fill, 450);
    }
    return res;
  };

  g.__modianAppNavigate = function (target) {
    var t = String(target || '').trim();
    if (!t) return false;
    var ctx = getVueContext();
    var onMember = loc && (loc.hostname || '').toLowerCase() === 'member.modian.com';
    if (t.indexOf('/') === 0 && onMember && ctx.router && typeof ctx.router.push === 'function') {
      ctx.router.push(t).catch(function () {});
      scheduleStateSync(true);
      return true;
    }
    if (onMember && t.indexOf('https://member.modian.com/') === 0 && ctx.router && typeof ctx.router.push === 'function') {
      var rel = t.slice('https://member.modian.com'.length);
      ctx.router.push(rel).catch(function () {});
      scheduleStateSync(true);
      return true;
    }
    loc.href = t;
    return true;
  };

  g.__modianSelectProject = function (proId, tempId, fallbackUrl) {
    var pid = String(proId || '').trim();
    var tid = String(tempId || '').trim();
    var target = String(fallbackUrl || '').trim();
    try {
      if (tid && tid !== '0') {
        g.sessionStorage.setItem('isTemp', 'true');
      } else {
        g.sessionStorage.removeItem('isTemp');
      }
    } catch (_) {}

    if (target) {
      return g.__modianAppNavigate(target);
    }
    if (tid && tid !== '0') {
      return g.__modianAppNavigate('/project_manage/index/temp/' + tid);
    }
    if (pid) {
      return g.__modianAppNavigate('/project_manage/index/' + pid);
    }
    return false;
  };

  // Expose internals for automated unit testing only (read-only helpers)
  g.__modianDebug = {
    classifyHost: classifyHost,
    classifyPage: classifyPage,
    collectReadOnlyState: collectReadOnlyState,
    normalizeProject: normalizeProject,
    parseInlinePx: parseInlinePx,
    runFluidGuard: runFluidGuard,
    sendBase64ToNative: sendBase64ToNative,
    interceptDownloadAnchor: interceptDownloadAnchor,
    ensureMemberHomeLanded: ensureMemberHomeLanded,
    processNotifications: processNotifications,
    getNotifyFingerprint: getNotifyFingerprint,
    enhanceRongImMobile: enhanceRongImMobile,
    setImPane: setImPane,
    triggerRongImSend: triggerRongImSend,
  };

  // ================= 初始化（幂等防重入） =================
  if (!g.__MODIAN_BRIDGE_INSTALLED__) {
    g.__MODIAN_BRIDGE_INSTALLED__ = true;
    applyHostClasses();
    installDownloadHooks();
    installReadOnlyNetworkObserver();
    g.addEventListener('popstate', function () {
      applyHostClasses();
      scheduleStateSync(true);
    });
    g.addEventListener('hashchange', function () {
      applyHostClasses();
      scheduleStateSync(true);
    });
    g.addEventListener('load', function () {
      applyHostClasses();
      tryHookRouter();
      processNotifications();
      enhanceRongImMobile();
      ensureMemberHomeLanded();
      runFluidGuard();
      scheduleStateSync(true);
    });
    if (doc.body) {
      installMutationObserver();
    } else {
      doc.addEventListener('DOMContentLoaded', function () {
        applyHostClasses();
        tryHookRouter();
        processNotifications();
        enhanceRongImMobile();
        ensureMemberHomeLanded();
        runFluidGuard();
        installMutationObserver();
        scheduleStateSync(true);
      });
    }
  }

  tryHookRouter();
  processNotifications();
  enhanceRongImMobile();
  ensureMemberHomeLanded();
  scheduleStateSync(true);
})(typeof window !== 'undefined' ? window : globalThis);
