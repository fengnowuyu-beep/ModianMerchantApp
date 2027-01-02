/* 摩点·听枫商家版 v2.0 - 后台隐藏引擎统一运行时脚本
 * 运行环境：后台隐藏的 member / im / subsite WebView
 * 设计原则：
 * 1. 零硬编码摩点私有签名密钥或算法，完全通过运行时特征发现复用官方页面自带的合法 API 字典与请求器；
 * 2. 支持用户主动触发的完整读/写操作（含 JSON 请求、FormData 文件上传、Blob 分片导出、RongIM 实时收发）；
 * 3. 绝不背着用户自动篡改任何业务数据。
 */
(function (root) {
  'use strict';

  var g = root || (typeof window !== 'undefined' ? window : globalThis);
  if (!g || !g.document) return;

  var doc = g.document;
  var loc = g.location;
  var ENGINE_ROLE = g.__MD_ENGINE_ROLE || 'member';
  var CHUNK_SIZE = 512 * 1024;
  var MAX_BLOB_CACHE = 12;

  // ================= 1. 域名与页面分类 =================
  function classifyHost(hostname, pathname) {
    var h = String(hostname || (loc && loc.hostname) || '').toLowerCase();
    var p = String(pathname != null ? pathname : (loc && loc.pathname) || '').toLowerCase();
    if (h === 'member.modian.com') return 'member';
    if (
      h === 'login.modian.com' ||
      (h === 'account.modian.com' && (p === '/' || p === '' || p.indexOf('/login') === 0 || p.indexOf('/u/login') === 0)) ||
      (p.indexOf('/u/login') === 0 && (h === 'm.modian.com' || h === 'me.modian.com' || h === 'zhongchou.modian.com'))
    ) {
      return 'login';
    }
    if (h === 'account.modian.com' && (p.indexOf('/rongim') === 0 || p.indexOf('/chatrecord') === 0 || p.indexOf('/customerservice') === 0)) {
      return 'im';
    }
    return 'subsite';
  }

  function hasAuthTokenCookie() {
    try {
      var ck = doc.cookie || '';
      return /(?:^|;\s*)MDUSERTOKEN=[^;]+/.test(ck);
    } catch (_) {
      return false;
    }
  }

  // ================= 2. 原生桥接通信辅助 =================
  function sendEvent(eventName, payload) {
    try {
      if (g.EngineHost && typeof g.EngineHost.onEvent === 'function') {
        g.EngineHost.onEvent(ENGINE_ROLE, String(eventName || ''), JSON.stringify(payload || {}));
      }
    } catch (_) {}
  }

  function sendRpcResult(reqId, ok, data, errorMsg) {
    try {
      if (g.EngineHost && typeof g.EngineHost.onRpcResult === 'function') {
        var dataStr = '';
        if (ok) {
          try {
            dataStr = JSON.stringify(data === undefined ? null : data);
          } catch (serErr) {
            ok = false;
            errorMsg = '响应序列化失败: ' + (serErr && serErr.message ? serErr.message : String(serErr));
            dataStr = '';
          }
        }
        g.EngineHost.onRpcResult(
          String(reqId || ''),
          Boolean(ok),
          dataStr,
          ok ? '' : String(errorMsg || '请求失败')
        );
      }
    } catch (_) {}
  }

  // ================= 3. Webpack 运行时官方 API 自动发现（零硬编码模块ID） =================
  var runtimeCache = {
    wpRequire: null,
    apiDict: null,
    transport: null,
    probed: false,
  };

  function captureWebpackRequire() {
    if (runtimeCache.wpRequire) return runtimeCache.wpRequire;
    var jsonp = g.webpackJsonp;
    if (!Array.isArray(jsonp) && !(jsonp && typeof jsonp.push === 'function')) {
      return null;
    }
    try {
      var probeId = '__md_v2_probe_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
      var modMap = {};
      modMap[probeId] = function (m, e, req) {
        runtimeCache.wpRequire = req;
      };
      jsonp.push([[probeId], modMap, [[probeId]]]);
    } catch (_) {}
    return runtimeCache.wpRequire;
  }

  function discoverMemberApis() {
    if (runtimeCache.apiDict && Object.keys(runtimeCache.apiDict).length > 50) {
      return runtimeCache.apiDict;
    }
    var req = captureWebpackRequire();
    if (!req || !req.c) return null;

    var bestDict = null;
    var bestScore = 0;
    var anchorNames = [
      'getBuildProductList',
      'getOrderManager',
      'getCpUpdateList',
      'getRefundManager',
      'getSaleOrderManager',
      'getTaskList',
      'getQuestionList',
      'getAjaxDataAnalysis',
    ];

    var cache = req.c;
    for (var id in cache) {
      if (!Object.prototype.hasOwnProperty.call(cache, id)) continue;
      var mod = cache[id];
      var exp = mod && mod.exports;
      if (!exp || (typeof exp !== 'object' && typeof exp !== 'function')) continue;
      var candidates = [exp, exp.default];
      for (var ci = 0; ci < candidates.length; ci++) {
        var obj = candidates[ci];
        if (!obj || typeof obj !== 'object') continue;
        var score = 0;
        for (var ai = 0; ai < anchorNames.length; ai++) {
          if (typeof obj[anchorNames[ai]] === 'function') score++;
        }
        if (score > bestScore) {
          bestScore = score;
          bestDict = obj;
        }
      }
    }

    if (bestDict && bestScore >= 3) {
      runtimeCache.apiDict = bestDict;
      return bestDict;
    }
    return null;
  }

  function waitForApiDict(timeoutMs) {
    var limit = Number(timeoutMs || 12000);
    var existing = discoverMemberApis();
    if (existing) return Promise.resolve(existing);
    return new Promise(function (resolve, reject) {
      var start = Date.now();
      var timer = g.setInterval(function () {
        var d = discoverMemberApis();
        if (d) {
          g.clearInterval(timer);
          resolve(d);
          return;
        }
        if (Date.now() - start >= limit) {
          g.clearInterval(timer);
          reject(new Error(hasAuthTokenCookie() ? '后台引擎正在初始化，请稍后重试' : '尚未登录摩点商家账号'));
        }
      }, 220);
    });
  }

  // ================= 4. Vue / Vuex / Router 状态读取 =================
  function getVueContext() {
    var out = { app: null, store: null, router: null, vm: null };
    try {
      var rootEl = doc.getElementById('app') || doc.querySelector('#app');
      if (rootEl) {
        if (rootEl.__vue_app__) {
          out.app = rootEl.__vue_app__;
          var gp = out.app.config && out.app.config.globalProperties;
          if (gp) {
            if (gp.$store) out.store = gp.$store;
            if (gp.$router) out.router = gp.$router;
          }
        }
        if (rootEl.__vue__) {
          out.vm = rootEl.__vue__;
          if (!out.store && out.vm.$store) out.store = out.vm.$store;
          if (!out.router && out.vm.$router) out.router = out.vm.$router;
        }
      }
    } catch (_) {}
    return out;
  }

  function normalizeProject(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var rawId = raw.id != null ? String(raw.id).trim() : (raw.pro_id != null ? String(raw.pro_id).trim() : '');
    var id = (rawId && rawId !== '0') ? rawId : '';
    var rawTemp = raw.temp_id != null ? String(raw.temp_id).trim() : '';
    var tempId = (rawTemp && rawTemp !== '0') ? rawTemp : '';
    var name = String(raw.name || raw.pro_name || raw.title || '').trim();
    if (!id && !tempId && !name) return null;
    var rawCover = String(raw.logo || raw.cover || raw.pc_cover || raw.mobile_cover || raw.pro_pic || '').trim();
    if (rawCover.indexOf('//') === 0) rawCover = 'https:' + rawCover;
    else if (rawCover.indexOf('http://') === 0) rawCover = 'https://' + rawCover.slice(7);
    return {
      id: id,
      temp_id: tempId,
      name: name || ('项目 ' + (id || tempId)),
      cover: rawCover,
      status_code: raw.status_code != null ? Number(raw.status_code) : -999,
      status_text: String(raw.status || raw.status_str || raw.status_text || ''),
      pro_class: raw.pro_class != null ? String(raw.pro_class) : '',
      backer_money: raw.backer_money != null ? raw.backer_money : (raw.goal_money || ''),
      install_money: raw.install_money != null ? raw.install_money : (raw.goal || ''),
      backer_count: raw.backer_count != null ? raw.backer_count : '',
      rate: raw.rate != null ? raw.rate : '',
      end_time: raw.end_time || '',
    };
  }

  function projectDedupeKey(norm) {
    if (norm.id) return 'id:' + norm.id;
    if (norm.temp_id) return 'temp:' + norm.temp_id;
    return 'name:' + norm.name;
  }

  function mergeProjectFields(base, incoming) {
    if (!base) return incoming;
    if (!incoming) return base;
    return {
      id: base.id || incoming.id,
      temp_id: base.temp_id || incoming.temp_id,
      name: base.name && base.name.indexOf('项目 ') !== 0 ? base.name : (incoming.name || base.name),
      cover: base.cover || incoming.cover,
      status_code: base.status_code !== -999 ? base.status_code : incoming.status_code,
      status_text: base.status_text || incoming.status_text,
      pro_class: base.pro_class || incoming.pro_class,
      backer_money: base.backer_money !== '' ? base.backer_money : incoming.backer_money,
      install_money: base.install_money !== '' ? base.install_money : incoming.install_money,
      backer_count: base.backer_count !== '' ? base.backer_count : incoming.backer_count,
      rate: base.rate !== '' ? base.rate : incoming.rate,
      end_time: base.end_time || incoming.end_time,
    };
  }

  function collectStateSnapshot() {
    var ctx = getVueContext();
    var state = (ctx.store && ctx.store.state) || {};
    var userState = state.user || {};
    var userDetail = userState.userDetail || {};
    var projState = state.project || {};
    var msgState = state.message || {};
    var imState = state.im || {};

    var userId = String(userState.user_id || userState.userId || userDetail.user_id || userDetail.id || '');
    if (!userId) {
      try {
        var m = (doc.cookie || '').match(/(?:^|;\s*)MDUSERTOKEN=([^;]+)/);
        if (m && m[1]) {
          var dec = decodeURIComponent(m[1]);
          var parts = dec.split('#');
          if (parts[0]) userId = parts[0];
        }
      } catch (_) {}
    }

    var nickname = String(
      userDetail.username ||
      userDetail.nickname ||
      userDetail.user_name ||
      (userState.user && (userState.user.nickname || userState.user.username)) ||
      ''
    ).trim();
    var avatar = String(userDetail.icon || userDetail.logo || userState.userIcon || '').trim();
    var loggedIn = Boolean(hasAuthTokenCookie() || userId);

    var merged = [];
    var seenIdx = {};
    function pushList(arr) {
      if (!Array.isArray(arr)) return;
      for (var i = 0; i < arr.length; i++) {
        var norm = normalizeProject(arr[i]);
        if (!norm) continue;
        var key = projectDedupeKey(norm);
        if (seenIdx[key] != null) {
          merged[seenIdx[key]] = mergeProjectFields(merged[seenIdx[key]], norm);
        } else {
          seenIdx[key] = merged.length;
          merged.push(norm);
        }
      }
    }
    pushList(projState.firstProList);
    pushList(projState.proList);

    var curProInfo = projState.proInfo || {};
    var curNorm = normalizeProject(curProInfo.info);
    if (curNorm && (curNorm.id || curNorm.temp_id)) {
      var ck = projectDedupeKey(curNorm);
      if (seenIdx[ck] != null) {
        merged[seenIdx[ck]] = mergeProjectFields(merged[seenIdx[ck]], curNorm);
      } else {
        seenIdx[ck] = merged.length;
        merged.unshift(curNorm);
      }
    }

    var unreadMsg = Number(msgState.messageNum || 0) || 0;
    var unreadIm = 0;
    if (typeof imState.unreadCount === 'number') unreadIm = imState.unreadCount;
    else if (typeof imState.unReadCount === 'number') unreadIm = imState.unReadCount;
    else if (typeof imState.imNum === 'number') unreadIm = imState.imNum;
    else if (typeof imState.unReadNum === 'number') unreadIm = imState.unReadNum;

    var apiDict = discoverMemberApis();

    return {
      engine: ENGINE_ROLE,
      hostKind: classifyHost(),
      url: loc ? String(loc.href || '') : '',
      path: loc ? String((loc.pathname || '') + (loc.search || '')) : '',
      title: String(doc.title || ''),
      loggedIn: loggedIn,
      apiReady: Boolean(apiDict),
      apiCount: apiDict ? Object.keys(apiDict).length : 0,
      user: {
        user_id: userId,
        nickname: nickname,
        avatar: avatar,
      },
      unreadMsg: unreadMsg,
      unreadIm: unreadIm,
      currentProjectId: curProInfo.id != null ? String(curProInfo.id) : (curNorm ? curNorm.id : ''),
      currentProject: curNorm,
      projects: merged,
    };
  }

  var stateSyncTimer = null;
  var lastStateJson = '';
  function scheduleStateEmit(force) {
    if (stateSyncTimer) g.clearTimeout(stateSyncTimer);
    stateSyncTimer = g.setTimeout(function () {
      stateSyncTimer = null;
      var snap = collectStateSnapshot();
      var s = JSON.stringify(snap);
      if (!force && s === lastStateJson) return;
      lastStateJson = s;
      sendEvent('engine.state', snap);
    }, force ? 30 : 280);
  }

  // ================= 5. Base64 <-> File / Blob 工具 & 下载分片拦截 =================
  function base64ToBlob(base64, mimeType) {
    var clean = String(base64 || '');
    var idx = clean.indexOf(',');
    if (idx !== -1 && clean.slice(0, idx).indexOf('base64') !== -1) {
      clean = clean.slice(idx + 1);
    }
    var bin = g.atob(clean);
    var len = bin.length;
    var arr = new Uint8Array(len);
    for (var i = 0; i < len; i++) {
      arr[i] = bin.charCodeAt(i);
    }
    return new g.Blob([arr], { type: mimeType || 'application/octet-stream' });
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new g.FileReader();
      reader.onloadend = function () {
        var res = String(reader.result || '');
        var idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = function () {
        reject(new Error('Blob 读取失败'));
      };
      reader.readAsDataURL(blob);
    });
  }

  var blobCache = new Map();
  var blobOrder = [];
  function rememberBlob(url, blob) {
    try {
      blobCache.set(url, blob);
      blobOrder.push(url);
      while (blobOrder.length > MAX_BLOB_CACHE) {
        blobCache.delete(blobOrder.shift());
      }
    } catch (_) {}
  }

  function sendBase64FileToNative(filename, mime, base64Body) {
    var host = g.EngineHost;
    if (!host) return false;
    var body = String(base64Body || '');
    if (
      typeof host.beginBase64File === 'function' &&
      typeof host.appendBase64Chunk === 'function' &&
      typeof host.finishBase64File === 'function'
    ) {
      var token = host.beginBase64File(filename, mime || 'application/octet-stream');
      if (!token) return false;
      for (var i = 0; i < body.length; i += CHUNK_SIZE) {
        host.appendBase64Chunk(token, body.slice(i, i + CHUNK_SIZE));
      }
      host.finishBase64File(token);
      return true;
    }
    return false;
  }

  function installDownloadHooks() {
    if (g.URL && typeof g.URL.createObjectURL === 'function' && !g.URL.__mdV2Hooked) {
      var origCreate = g.URL.createObjectURL.bind(g.URL);
      g.URL.createObjectURL = function (obj) {
        var url = origCreate(obj);
        if (obj && typeof obj.size === 'number') rememberBlob(url, obj);
        return url;
      };
      g.URL.__mdV2Hooked = true;
    }
  }

  // ================= 6. RongIM 在线客服 Vue2 实时读写桥接 =================
  function findRongImVm() {
    // 向上或向下查找持有 friendList 与 sendFun 的 Vue2 实例
    var selectors = ['.home', '.talkSession', '.center', '#app > div', '#app'];
    for (var si = 0; si < selectors.length; si++) {
      var el = doc.querySelector ? doc.querySelector(selectors[si]) : null;
      var cur = el;
      for (var d = 0; d < 8 && cur; d++) {
        var vm = cur.__vue__;
        if (vm && (Array.isArray(vm.friendList) || typeof vm.sendFun === 'function')) {
          return vm;
        }
        cur = cur.parentNode;
      }
    }
    // 广度遍历根 Vue 实例子组件
    var rootEl = doc.getElementById('app');
    if (rootEl && rootEl.__vue__) {
      var queue = [rootEl.__vue__];
      var visited = 0;
      while (queue.length > 0 && visited < 80) {
        var node = queue.shift();
        visited++;
        if (node && (Array.isArray(node.friendList) || typeof node.sendFun === 'function')) {
          return node;
        }
        if (node && Array.isArray(node.$children)) {
          for (var i = 0; i < node.$children.length; i++) {
            queue.push(node.$children[i]);
          }
        }
      }
    }
    return null;
  }

  function safeSerialize(obj, depth) {
    var d = depth == null ? 4 : depth;
    if (obj === null || obj === undefined) return obj;
    var t = typeof obj;
    if (t === 'string' || t === 'number' || t === 'boolean') return obj;
    if (d <= 0) return String(obj);
    if (Array.isArray(obj)) {
      var arr = [];
      var max = Math.min(obj.length, 200);
      for (var i = 0; i < max; i++) arr.push(safeSerialize(obj[i], d - 1));
      return arr;
    }
    if (t === 'object') {
      var out = {};
      var keys = Object.keys(obj);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (key.indexOf('_') === 0 || key.indexOf('$') === 0) continue;
        var val = obj[key];
        if (typeof val === 'function') continue;
        out[key] = safeSerialize(val, d - 1);
      }
      return out;
    }
    return undefined;
  }

  function collectRongImSnapshot() {
    var vm = findRongImVm();
    if (!vm) {
      return {
        ready: false,
        url: loc ? String(loc.href || '') : '',
        hostKind: classifyHost(),
        loggedIn: hasAuthTokenCookie(),
        friends: [],
        messages: [],
        orders: [],
      };
    }

    var friends = [];
    if (Array.isArray(vm.friendList)) {
      for (var i = 0; i < vm.friendList.length; i++) {
        var f = vm.friendList[i] || {};
        var latest = f.latestMessage || f.lastMessage || {};
        var latestContent = '';
        if (typeof latest === 'string') {
          latestContent = latest;
        } else if (latest && latest.content) {
          latestContent = typeof latest.content === 'string'
            ? latest.content
            : (latest.content.content || latest.content.text || (latest.messageName === 'ImageMessage' ? '[图片]' : '[消息]'));
        } else if (f.content) {
          latestContent = String(f.content);
        }
        friends.push({
          index: i,
          to_uid: String(f.to_uid || f.userId || f.targetId || ''),
          targetId: f.targetId ? String(f.targetId) : (f.to_uid ? ('md_' + f.to_uid) : ''),
          nickname: String(f.username || f.nickname || f.name || f.targetName || ('用户 ' + (f.to_uid || i))),
          avatar: String(f.icon || f.avatar || f.logo || ''),
          unread: Number(f.unreadMessageCount || f.unread || 0) || 0,
          lastText: String(latestContent || '').slice(0, 80),
          sentTime: Number(f.sentTime || latest.sentTime || f.update_time || 0) || 0,
          isTop: Boolean(f.isTop),
        });
      }
    }

    // 尝试提取当前会话消息列表
    var rawMsgs = vm.messageList || vm.msgList || vm.historyList || vm.chatList || [];
    if ((!rawMsgs || rawMsgs.length === 0) && vm.historyObj && vm.nowTargetId && Array.isArray(vm.historyObj[vm.nowTargetId])) {
      rawMsgs = vm.historyObj[vm.nowTargetId];
    }
    var messages = [];
    if (Array.isArray(rawMsgs)) {
      var startIdx = Math.max(0, rawMsgs.length - 120);
      for (var mi = startIdx; mi < rawMsgs.length; mi++) {
        var m = rawMsgs[mi] || {};
        var c = m.content || {};
        var msgType = String(m.messageType || m.objectName || m.messageName || 'RC:TxtMsg');
        var text = '';
        var imageUrl = '';
        var extra = null;
        if (typeof c === 'string') {
          text = c;
        } else if (c && typeof c === 'object') {
          text = String(c.content || c.text || c.title || '');
          imageUrl = String(c.imageUri || c.imageUrl || c.img || '');
          if (c.extra) extra = safeSerialize(c.extra, 2);
        }
        var isSelf = Boolean(
          m.messageDirection === 1 ||
          m.direction === 1 ||
          m.isSelf ||
          (vm.myUserId && String(m.senderUserId) === String(vm.myUserId))
        );
        messages.push({
          id: String(m.messageUId || m.messageId || m.sentTime || mi),
          type: msgType,
          isSelf: isSelf,
          senderId: String(m.senderUserId || ''),
          text: text,
          imageUrl: imageUrl,
          sentTime: Number(m.sentTime || 0) || 0,
          extra: extra,
        });
      }
    }

    // 提取右侧买家订单
    var rawOrders = vm.orderList || vm.zhongchouOrderList || vm.mallOrderList || [];
    var orders = [];
    if (Array.isArray(rawOrders)) {
      for (var oi = 0; oi < Math.min(rawOrders.length, 50); oi++) {
        orders.push(safeSerialize(rawOrders[oi], 3));
      }
    }

    return {
      ready: true,
      url: loc ? String(loc.href || '') : '',
      loggedIn: hasAuthTokenCookie(),
      nowTargetId: String(vm.nowTargetId || ''),
      targetName: String(vm.targetName || ''),
      isCustomerService: Boolean(vm.is_customer_service),
      orderType: Number(vm.order_type || 1),
      orderTotalZhongchou: Number(vm.order_total_zhongchou || 0),
      orderTotalMall: Number(vm.order_total_mall || 0),
      totalUnread: friends.reduce(function (acc, x) { return acc + (x.unread || 0); }, 0),
      friends: friends,
      messages: messages,
      orders: orders,
    };
  }

  function handleImAction(action, payload) {
    var p = payload || {};
    var vm = findRongImVm();
    if (action === 'im.snapshot') {
      return Promise.resolve(collectRongImSnapshot());
    }
    if (!vm) {
      return Promise.reject(new Error('在线客服引擎尚未就绪，请稍候重试'));
    }

    if (action === 'im.selectConversation') {
      var idx = Number(p.index);
      var targetId = String(p.targetId || '');
      var items = doc.querySelectorAll ? doc.querySelectorAll('#friend_list > div, .friend_list > div') : [];
      var clicked = false;
      if (!isNaN(idx) && items[idx] && typeof items[idx].click === 'function') {
        items[idx].click();
        clicked = true;
      } else if (Array.isArray(vm.friendList)) {
        for (var i = 0; i < vm.friendList.length; i++) {
          var f = vm.friendList[i];
          var fid = f && (f.targetId || ('md_' + f.to_uid));
          if (fid === targetId || String(f && f.to_uid) === targetId) {
            if (typeof vm.selectFriend === 'function') {
              vm.selectFriend(f, i);
              clicked = true;
            } else if (items[i] && typeof items[i].click === 'function') {
              items[i].click();
              clicked = true;
            }
            break;
          }
        }
      }
      return new Promise(function (resolve) {
        g.setTimeout(function () {
          resolve({ clicked: clicked, snapshot: collectRongImSnapshot() });
        }, 420);
      });
    }

    if (action === 'im.sendText') {
      var txt = String(p.text || '').trim();
      if (!txt) return Promise.reject(new Error('发送内容不能为空'));
      vm.send_content = txt;
      var ta = doc.querySelector ? doc.querySelector('.talkSession .inputField .input textarea') : null;
      if (ta) {
        ta.value = txt;
        try {
          ta.dispatchEvent(new g.Event('input', { bubbles: true }));
        } catch (_) {}
      }
      var sent = false;
      if (typeof vm.sendFun === 'function') {
        vm.sendFun({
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
        });
        sent = true;
      }
      return new Promise(function (resolve) {
        g.setTimeout(function () {
          resolve({ sent: sent, snapshot: collectRongImSnapshot() });
        }, 350);
      });
    }

    if (action === 'im.sendCard') {
      var url = String(p.url || '').trim();
      if (!url) return Promise.reject(new Error('缺少卡片链接'));
      if (p.kind === 'mall' && typeof vm.SendMall === 'function') {
        vm.SendMall(url);
      } else if (typeof vm.SendZhongchou === 'function') {
        vm.SendZhongchou(url);
      } else {
        return handleImAction('im.sendText', { text: url });
      }
      return new Promise(function (resolve) {
        g.setTimeout(function () {
          resolve({ sent: true, snapshot: collectRongImSnapshot() });
        }, 350);
      });
    }

    if (action === 'im.switchOrderType') {
      var ot = Number(p.orderType || 1);
      if (typeof vm.changeOrderTtpe === 'function') {
        vm.changeOrderTtpe(ot);
      } else if (typeof vm.changeOrderType === 'function') {
        vm.changeOrderType(ot);
      } else {
        vm.order_type = ot;
      }
      return new Promise(function (resolve) {
        g.setTimeout(function () {
          resolve({ snapshot: collectRongImSnapshot() });
        }, 380);
      });
    }

    if (action === 'im.loadMoreHistory') {
      var listEl = doc.querySelector ? doc.querySelector('.itemList') : null;
      if (listEl) {
        listEl.scrollTop = 0;
        try { listEl.dispatchEvent(new g.Event('scroll')); } catch (_) {}
      }
      return new Promise(function (resolve) {
        g.setTimeout(function () {
          resolve({ snapshot: collectRongImSnapshot() });
        }, 500);
      });
    }

    if (action === 'im.sendImage') {
      var fileInput = doc.querySelector ? doc.querySelector('.talkSession input[type="file"], input[type="file"][accept*="image"]') : null;
      if (!fileInput || !p.base64) {
        return Promise.reject(new Error('未找到客服图片上传通道'));
      }
      try {
        var blob = base64ToBlob(p.base64, p.mimeType || 'image/jpeg');
        var file = new g.File([blob], p.fileName || 'image.jpg', { type: p.mimeType || 'image/jpeg' });
        var dt = new g.DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new g.Event('change', { bubbles: true }));
      } catch (e) {
        return Promise.reject(new Error('图片注入失败: ' + (e && e.message ? e.message : String(e))));
      }
      return new Promise(function (resolve) {
        g.setTimeout(function () {
          resolve({ sent: true, snapshot: collectRongImSnapshot() });
        }, 900);
      });
    }

    return Promise.reject(new Error('未知客服指令: ' + action));
  }

  // ================= 7. 通用子站结构化提取与动作转发（用于跨域子站全量覆盖） =================
  function scrapeStructuredPage() {
    var tables = [];
    if (doc.querySelectorAll) {
      var tEls = doc.querySelectorAll('table');
      for (var ti = 0; ti < Math.min(tEls.length, 6); ti++) {
        var t = tEls[ti];
        var headers = [];
        var ths = t.querySelectorAll('thead th, tr:first-child th');
        for (var hi = 0; hi < ths.length; hi++) {
          headers.push(String(ths[hi].textContent || '').replace(/\s+/g, ' ').trim());
        }
        var rows = [];
        var trs = t.querySelectorAll('tbody tr');
        if (trs.length === 0) trs = t.querySelectorAll('tr');
        for (var ri = 0; ri < Math.min(trs.length, 60); ri++) {
          var tds = trs[ri].querySelectorAll('td');
          if (tds.length === 0) continue;
          var cells = [];
          for (var ci = 0; ci < tds.length; ci++) {
            cells.push(String(tds[ci].textContent || '').replace(/\s+/g, ' ').trim());
          }
          rows.push(cells);
        }
        if (headers.length > 0 || rows.length > 0) {
          tables.push({ headers: headers, rows: rows });
        }
      }
    }

    var cards = [];
    var selectors = ['.message-item', '.msg-item', '.list-item', '.item', '.el-card', '.card', 'li'];
    for (var si = 0; si < selectors.length && cards.length < 40; si++) {
      var els = doc.querySelectorAll ? doc.querySelectorAll(selectors[si]) : [];
      for (var ei = 0; ei < Math.min(els.length, 40); ei++) {
        var el = els[ei];
        var txt = String(el.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt.length < 8 || txt.length > 500) continue;
        var linkEl = el.querySelector ? el.querySelector('a[href]') : null;
        cards.push({
          text: txt,
          href: linkEl ? String(linkEl.href || '') : '',
        });
        if (cards.length >= 40) break;
      }
      if (cards.length >= 6) break;
    }

    var inputs = [];
    if (doc.querySelectorAll) {
      var fEls = doc.querySelectorAll('input:not([type="hidden"]), textarea, select');
      for (var fi = 0; fi < Math.min(fEls.length, 40); fi++) {
        var inp = fEls[fi];
        var label = '';
        if (inp.placeholder) label = inp.placeholder;
        else if (inp.name) label = inp.name;
        inputs.push({
          index: fi,
          tag: String(inp.tagName || '').toLowerCase(),
          type: String(inp.type || 'text'),
          name: String(inp.name || ''),
          label: String(label || ''),
          value: String(inp.value || ''),
        });
      }
    }

    var buttons = [];
    if (doc.querySelectorAll) {
      var bEls = doc.querySelectorAll('button, .el-button, a.btn, input[type="submit"]');
      for (var bi = 0; bi < Math.min(bEls.length, 30); bi++) {
        var btn = bEls[bi];
        var btxt = String(btn.textContent || btn.value || '').replace(/\s+/g, ' ').trim();
        if (!btxt || btxt.length > 40) continue;
        buttons.push({ index: bi, text: btxt });
      }
    }

    var bodyText = doc.body ? String(doc.body.innerText || doc.body.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 1800) : '';

    return {
      url: loc ? String(loc.href || '') : '',
      title: String(doc.title || ''),
      hostKind: classifyHost(),
      loggedIn: hasAuthTokenCookie(),
      tables: tables,
      cards: cards,
      inputs: inputs,
      buttons: buttons,
      summaryText: bodyText,
    };
  }

  // ================= 8. 登录页密码预填 =================
  function fillLoginForm(phone, password) {
    var p = String(phone || '').trim();
    var pwd = String(password || '');
    if (!p && !pwd) return { status: 'empty' };

    var tabs = doc.querySelectorAll ? doc.querySelectorAll('.tab div, .tab span, .tab li') : [];
    for (var i = 0; i < tabs.length; i++) {
      var t = String(tabs[i].textContent || '').trim();
      if (t.indexOf('密码') !== -1 && typeof tabs[i].click === 'function') {
        try { tabs[i].click(); } catch (_) {}
        break;
      }
    }

    function setVal(el, val) {
      if (!el) return false;
      try {
        var proto = g.HTMLInputElement && g.HTMLInputElement.prototype;
        var desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
        if (desc && desc.set) desc.set.call(el, val);
        else el.value = val;
      } catch (_) {
        el.value = val;
      }
      try {
        el.dispatchEvent(new g.Event('input', { bubbles: true }));
        el.dispatchEvent(new g.Event('change', { bubbles: true }));
      } catch (_) {}
      return true;
    }

    var phoneEl = doc.querySelector
      ? doc.querySelector('.m_account input[type="text"], .m_account input[type="tel"], input.phone, input[name="phone"], input[placeholder*="手机"], input[placeholder*="账号"]')
      : null;
    var pwdEl = doc.querySelector
      ? doc.querySelector('input[type="password"], input.password')
      : null;
    var ok1 = p ? setVal(phoneEl, p) : false;
    var ok2 = pwd ? setVal(pwdEl, pwd) : false;
    return { status: (ok1 || ok2) ? 'filled' : 'not_found' };
  }

  // ================= 9. 统一异步 RPC 入口 =================
  function invokeApiMethod(apiDict, method, params) {
    if (!method || typeof apiDict[method] !== 'function') {
      return Promise.reject(new Error('未找到官方接口方法: ' + String(method)));
    }
    var rawPromise;
    try {
      rawPromise = Promise.resolve(apiDict[method](params || {}));
    } catch (e) {
      return Promise.reject(e);
    }
    return rawPromise.then(function (res) {
      // 如果返回的是 Blob（例如下载接口），自动转 Base64 落盘并返回元信息
      if (res && typeof g.Blob === 'function' && res instanceof g.Blob) {
        return blobToBase64(res).then(function (b64) {
          var defaultName = method === 'downloadShopCertificate'
            ? '摩点平台开店证明.pdf'
            : ('modian_export_' + Date.now() + '.xlsx');
          var fname = (params && params.__fileName) || defaultName;
          var mime = res.type || (fname.indexOf('.pdf') !== -1 ? 'application/pdf' : 'application/octet-stream');
          sendBase64FileToNative(fname, mime, b64);
          return { __blobSaved: true, fileName: fname, mimeType: mime, size: res.size };
        });
      }
      return res;
    });
  }

  g.__mdEngineInvoke = function (reqId, action, payloadJson) {
    var payload = {};
    if (payloadJson && typeof payloadJson === 'string') {
      try { payload = JSON.parse(payloadJson); } catch (_) { payload = {}; }
    } else if (payloadJson && typeof payloadJson === 'object') {
      payload = payloadJson;
    }

    var promise;
    try {
      if (action === 'state.get') {
        promise = Promise.resolve(collectStateSnapshot());
      } else if (action === 'state.refreshProjects') {
        var ctx = getVueContext();
        if (ctx.store && typeof ctx.store.dispatch === 'function') {
          promise = Promise.resolve(ctx.store.dispatch('getProList', 1)).then(function () {
            return collectStateSnapshot();
          });
        } else {
          promise = waitForApiDict(8000).then(function (dict) {
            return invokeApiMethod(dict, 'getBuildProductList', payload || { page: 1, page_size: 50 });
          });
        }
      } else if (action === 'api.listMethods') {
        promise = waitForApiDict(8000).then(function (dict) {
          return Object.keys(dict).filter(function (k) { return typeof dict[k] === 'function'; }).sort();
        });
      } else if (action === 'api.call') {
        promise = waitForApiDict(12000).then(function (dict) {
          return invokeApiMethod(dict, payload.method, payload.params || {});
        });
      } else if (action === 'api.batch') {
        var calls = Array.isArray(payload.calls) ? payload.calls : [];
        promise = waitForApiDict(12000).then(function (dict) {
          return Promise.all(calls.map(function (item) {
            return invokeApiMethod(dict, item.method, item.params || {})
              .then(function (val) { return { key: item.key || item.method, ok: true, data: val }; })
              .catch(function (err) { return { key: item.key || item.method, ok: false, error: err && err.message ? err.message : String(err) }; });
          }));
        });
      } else if (action === 'api.uploadFile') {
        promise = waitForApiDict(12000).then(function (dict) {
          var blob = base64ToBlob(payload.base64, payload.mimeType || 'application/octet-stream');
          var file = typeof g.File === 'function'
            ? new g.File([blob], payload.fileName || 'upload.bin', { type: payload.mimeType || 'application/octet-stream' })
            : blob;
          var formObj = {};
          if (payload.extra && typeof payload.extra === 'object') {
            var ekeys = Object.keys(payload.extra);
            for (var i = 0; i < ekeys.length; i++) {
              formObj[ekeys[i]] = payload.extra[ekeys[i]];
            }
          }
          formObj[payload.fieldName || 'file'] = file;
          return invokeApiMethod(dict, payload.method, formObj);
        });
      } else if (action === 'nav.go') {
        var target = String(payload.url || '');
        var vctx = getVueContext();
        if (target.indexOf('/') === 0 && classifyHost() === 'member' && vctx.router && typeof vctx.router.push === 'function') {
          promise = Promise.resolve(vctx.router.push(target)).then(function () { return { navigated: target }; }).catch(function () { return { navigated: target }; });
        } else if (target) {
          loc.href = target;
          promise = Promise.resolve({ navigated: target });
        } else {
          promise = Promise.reject(new Error('缺少跳转地址'));
        }
      } else if (action === 'login.fill') {
        promise = Promise.resolve(fillLoginForm(payload.phone, payload.password));
      } else if (action.indexOf('im.') === 0) {
        promise = handleImAction(action, payload);
      } else if (action === 'subsite.scrape') {
        promise = Promise.resolve(scrapeStructuredPage());
      } else if (action === 'subsite.fetchJson') {
        var url = String(payload.url || '');
        var method = String(payload.method || 'GET').toUpperCase();
        var opts = { method: method, credentials: 'include', headers: payload.headers || {} };
        if (method !== 'GET' && payload.body != null) {
          opts.body = typeof payload.body === 'string' ? payload.body : JSON.stringify(payload.body);
        }
        promise = g.fetch(url, opts).then(function (r) {
          return r.text().then(function (txt) {
            try { return { status: r.status, json: JSON.parse(txt) }; }
            catch (_) { return { status: r.status, text: txt.slice(0, 8000) }; }
          });
        });
      } else if (action === 'subsite.clickButton') {
        var bEls = doc.querySelectorAll ? doc.querySelectorAll('button, .el-button, a.btn, input[type="submit"]') : [];
        var bIdx = Number(payload.index);
        if (!isNaN(bIdx) && bEls[bIdx] && typeof bEls[bIdx].click === 'function') {
          bEls[bIdx].click();
          promise = new Promise(function (resolve) {
            g.setTimeout(function () { resolve(scrapeStructuredPage()); }, 500);
          });
        } else {
          promise = Promise.reject(new Error('未找到目标操作按钮'));
        }
      } else if (action === 'subsite.fillAndSubmit') {
        var fields = Array.isArray(payload.fields) ? payload.fields : [];
        var fEls = doc.querySelectorAll ? doc.querySelectorAll('input:not([type="hidden"]), textarea, select') : [];
        for (var fi = 0; fi < fields.length; fi++) {
          var item = fields[fi];
          var el = fEls[Number(item.index)];
          if (el) {
            el.value = String(item.value != null ? item.value : '');
            try {
              el.dispatchEvent(new g.Event('input', { bubbles: true }));
              el.dispatchEvent(new g.Event('change', { bubbles: true }));
            } catch (_) {}
          }
        }
        if (payload.submitIndex != null) {
          var sbEls = doc.querySelectorAll ? doc.querySelectorAll('button, .el-button, a.btn, input[type="submit"]') : [];
          var sbtn = sbEls[Number(payload.submitIndex)];
          if (sbtn && typeof sbtn.click === 'function') sbtn.click();
        }
        promise = new Promise(function (resolve) {
          g.setTimeout(function () { resolve(scrapeStructuredPage()); }, 600);
        });
      } else {
        promise = Promise.reject(new Error('未知引擎指令: ' + String(action)));
      }
    } catch (err) {
      promise = Promise.reject(err);
    }

    promise.then(
      function (result) { sendRpcResult(reqId, true, result, ''); },
      function (err) {
        var msg = (err && err.message) ? err.message : String(err || '引擎执行异常');
        sendRpcResult(reqId, false, null, msg);
      }
    );
  };

  // ================= 10. 自动保活监听与实时事件推送 =================
  function installImWatcher() {
    if (ENGINE_ROLE !== 'im' || g.__mdImWatcherInstalled) return;
    g.__mdImWatcherInstalled = true;
    var lastImHash = '';
    g.setInterval(function () {
      if (classifyHost() !== 'im') return;
      var snap = collectRongImSnapshot();
      if (!snap.ready) return;
      var hash = snap.nowTargetId + '|' + snap.totalUnread + '|' + snap.friends.length + '|' + snap.messages.length + '|' +
        (snap.messages.length > 0 ? snap.messages[snap.messages.length - 1].id : '');
      if (hash !== lastImHash) {
        lastImHash = hash;
        sendEvent('im.update', snap);
      }
    }, 1500);
  }

  function bootstrap() {
    installDownloadHooks();
    discoverMemberApis();
    scheduleStateEmit(true);
    installImWatcher();

    // 监听 member 引擎路由与状态变化
    if (ENGINE_ROLE === 'member' && !g.__mdMemberWatcherInstalled) {
      g.__mdMemberWatcherInstalled = true;
      var tries = 0;
      var bootTimer = g.setInterval(function () {
        tries++;
        var api = discoverMemberApis();
        var ctx = getVueContext();
        if (ctx.router && !ctx.router.__mdV2Hooked && typeof ctx.router.afterEach === 'function') {
          ctx.router.__mdV2Hooked = true;
          ctx.router.afterEach(function () { scheduleStateEmit(true); });
        }
        if (api || tries >= 25) {
          scheduleStateEmit(true);
          if (api && tries >= 5) g.clearInterval(bootTimer);
        }
      }, 400);
    }
  }

  g.__mdEngineDebug = {
    classifyHost: classifyHost,
    discoverMemberApis: discoverMemberApis,
    collectStateSnapshot: collectStateSnapshot,
    collectRongImSnapshot: collectRongImSnapshot,
    scrapeStructuredPage: scrapeStructuredPage,
    fillLoginForm: fillLoginForm,
    base64ToBlob: base64ToBlob,
  };

  if (!g.__MD_ENGINE_RUNTIME_INSTALLED__) {
    g.__MD_ENGINE_RUNTIME_INSTALLED__ = true;
    if (typeof g.addEventListener === 'function') {
      g.addEventListener('load', bootstrap);
    }
    if (doc.readyState === 'complete' || doc.readyState === 'interactive') {
      bootstrap();
    } else if (typeof doc.addEventListener === 'function') {
      doc.addEventListener('DOMContentLoaded', bootstrap);
    }
  } else {
    bootstrap();
  }
})(typeof window !== 'undefined' ? window : globalThis);
