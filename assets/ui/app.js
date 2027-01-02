/* 摩点·听枫商家版 v2.0 - 应用主壳、6Tab路由、全量工作台与全局事件协同 */
(function (root) {
  'use strict';

  var g = root || window;
  var MD = g.MD;
  if (!MD) return;

  var TABS = [
    { id: 'overview', label: '概览', icon: MD.Icons.overview, defaultPage: 'overview' },
    { id: 'order', label: '订单', icon: MD.Icons.order, defaultPage: 'order' },
    { id: 'fulfill', label: '履约', icon: MD.Icons.fulfill, defaultPage: 'deliver' },
    { id: 'operate', label: '运营', icon: MD.Icons.operate, defaultPage: 'update_list' },
    { id: 'service', label: '客服', icon: MD.Icons.service, defaultPage: 'rongim', badge: true },
    { id: 'workspace', label: '工作台', icon: MD.Icons.workspace, defaultPage: 'workspace' },
  ];

  var SUBNAV_BY_TAB = {
    overview: [
      { id: 'overview', label: '项目概览', perm: 'index' },
      { id: 'analysis', label: '数据分析', perm: 'analysis' },
      { id: 'goals', label: '解锁目标', perm: '' },
      { id: 'question', label: '常见问题', perm: 'question' },
      { id: 'initiate', label: '编辑项目', perm: 'initiate' },
      { id: 'public_page', label: '前台主页', perm: '' },
    ],
    order: [
      { id: 'order', label: '订单管理', perm: 'order' },
      { id: 'after_sale', label: '售后管理', perm: 'after_sale' },
      { id: 'complain', label: '工单管理', perm: 'complain_manage' },
      { id: 'user_manage', label: '客户分组', perm: '' },
    ],
    fulfill: [
      { id: 'deliver', label: '发货管理', perm: 'deliver' },
      { id: 'deliver_erp', label: 'ERP发货', perm: 'deliver_erp' },
      { id: 'settlement', label: '结算管理', perm: 'settlement' },
      { id: 'settlement_rate', label: '结算费率', perm: 'settlementRate' },
      { id: 'payee', label: '收款账户', perm: '' },
      { id: 'invoice', label: '发票管理', perm: '' },
      { id: 'tax', label: '涉税报送', perm: '' },
    ],
    operate: [
      { id: 'update_list', label: '项目更新', perm: 'update' },
      { id: 'release_update', label: '创建更新', perm: 'release_update' },
      { id: 'link', label: '宣传链接', perm: 'link' },
      { id: 'drawtool', label: '抽奖&种草', perm: '' },
      { id: 'vote', label: '投票问卷', perm: '' },
      { id: 'goods', label: '商品管理', perm: '' },
      { id: 'task', label: '任务金币', perm: '' },
      { id: 'spread', label: '推广记录', perm: '' },
      { id: 'gold', label: '推广服务', perm: '' },
      { id: 'score', label: '活动报名', perm: '' },
    ],
    service: [
      { id: 'rongim', label: '在线客服', perm: '' },
      { id: 'chat_record', label: '聊天记录', perm: '' },
      { id: 'cs_ai', label: '智能客服', perm: '' },
      { id: 'cs_manage', label: '客服管理', perm: '' },
      { id: 'messages', label: '站内通知', perm: '' },
    ],
    workspace: [],
  };

  var PAGE_TO_TAB = {};
  Object.keys(SUBNAV_BY_TAB).forEach(function (t) {
    SUBNAV_BY_TAB[t].forEach(function (item) { PAGE_TO_TAB[item.id] = t; });
  });
  PAGE_TO_TAB.workspace = 'workspace';
  PAGE_TO_TAB.shop_cert = 'workspace';
  PAGE_TO_TAB.supplement = 'workspace';
  PAGE_TO_TAB.my_shop = 'workspace';
  PAGE_TO_TAB.doc_download = 'workspace';
  PAGE_TO_TAB.auth_view = 'workspace';
  PAGE_TO_TAB.guide = 'workspace';
  PAGE_TO_TAB.rules = 'workspace';
  PAGE_TO_TAB.digital_collect = 'workspace';

  var WORKSPACE_GROUPS = [
    {
      title: '项目核心管理',
      items: [
        { id: 'overview', icon: '📊', bg: '#E6FAF6', name: '项目概览', desc: '实时筹款与进度', perm: 'index' },
        { id: 'analysis', icon: '📈', bg: '#EFF6FF', name: '数据分析', desc: '转化漏斗与趋势', perm: 'analysis' },
        { id: 'goals', icon: '🎯', bg: '#FFFBEB', name: '解锁目标', desc: '阶梯福利配置', perm: '' },
        { id: 'question', icon: '❓', bg: '#F5F3FF', name: '常见问题', desc: '支持者问答维护', perm: 'question' },
        { id: 'initiate', icon: '🛠️', bg: '#F1F5F9', name: '编辑/发起项目', desc: '项目基础资料', perm: 'initiate' },
        { id: 'public_page', icon: '🌐', bg: '#E6FAF6', name: '前台主页', desc: '支持者展示效果', perm: '' },
      ],
    },
    {
      title: '订单、履约与售后',
      items: [
        { id: 'order', icon: '🧾', bg: '#E6FAF6', name: '订单管理', desc: '筛选详情与导出', perm: 'order' },
        { id: 'deliver', icon: '📦', bg: '#EFF6FF', name: '发货管理', desc: '单笔与批量发货', perm: 'deliver' },
        { id: 'deliver_erp', icon: '🏭', bg: '#F5F3FF', name: 'ERP发货', desc: 'SKU映射同步', perm: 'deliver_erp' },
        { id: 'after_sale', icon: '🛡️', bg: '#FEF2F2', name: '售后管理', desc: '退款换货审批', perm: 'after_sale' },
        { id: 'complain', icon: '📋', bg: '#FFFBEB', name: '工单管理', desc: '异常投诉处理', perm: 'complain_manage' },
        { id: 'user_manage', icon: '👥', bg: '#E6FAF6', name: '客户分组', desc: '支持者标签分层', perm: '' },
      ],
    },
    {
      title: '内容更新与营销运营',
      items: [
        { id: 'update_list', icon: '📰', bg: '#E6FAF6', name: '项目更新', desc: '历史/草稿/定时', perm: 'update' },
        { id: 'release_update', icon: '✍️', bg: '#EFF6FF', name: '创建新更新', desc: '移动端图文发布', perm: 'release_update' },
        { id: 'link', icon: '🔗', bg: '#FFFBEB', name: '宣传与达人链', desc: '短链与渠道追踪', perm: 'link' },
        { id: 'drawtool', icon: '🎁', bg: '#FEF2F2', name: '抽奖与种草', desc: '站内抽奖与红书', perm: '' },
        { id: 'vote', icon: '🗳️', bg: '#F5F3FF', name: '投票问卷', desc: '调研与选品投票', perm: '' },
        { id: 'goods', icon: '🛍️', bg: '#E6FAF6', name: '商品管理', desc: '档位与周边商品', perm: '' },
        { id: 'task', icon: '🏆', bg: '#FFFBEB', name: '任务与金币', desc: '领金币抵推广费', perm: '' },
        { id: 'spread', icon: '📣', bg: '#EFF6FF', name: '推广记录', desc: '站内资源投放', perm: '' },
        { id: 'gold', icon: '💎', bg: '#F5F3FF', name: '推广服务', desc: '套餐采买流水', perm: '' },
        { id: 'score', icon: '🎪', bg: '#FEF2F2', name: '活动报名', desc: '官方专题活动', perm: '' },
      ],
    },
    {
      title: '在线客服与消息',
      items: [
        { id: 'rongim', icon: '💬', bg: '#E6FAF6', name: '在线客服', desc: '实时手机聊天室', perm: '' },
        { id: 'chat_record', icon: '🗂️', bg: '#EFF6FF', name: '聊天记录', desc: '历史会话归档', perm: '' },
        { id: 'cs_ai', icon: '🤖', bg: '#F5F3FF', name: '智能客服', desc: '自动回复配置', perm: '' },
        { id: 'cs_manage', icon: '🎧', bg: '#FFFBEB', name: '客服管理', desc: '子账号与接待组', perm: '' },
        { id: 'messages', icon: '🔔', bg: '#FEF2F2', name: '站内通知', desc: '审核与系统提醒', perm: '' },
      ],
    },
    {
      title: '结算、财务与账户资质',
      items: [
        { id: 'settlement', icon: '💰', bg: '#E6FAF6', name: '结算管理', desc: '各期打款与确认', perm: 'settlement' },
        { id: 'settlement_rate', icon: '📐', bg: '#EFF6FF', name: '结算费率', desc: '平台费率与记录', perm: 'settlementRate' },
        { id: 'payee', icon: '🏦', bg: '#FFFBEB', name: '收款账户', desc: '对公与个人银行卡', perm: '' },
        { id: 'invoice', icon: '🧾', bg: '#F5F3FF', name: '发票管理', desc: '服务费开票申请', perm: '' },
        { id: 'tax', icon: '📑', bg: '#FEF2F2', name: '涉税报送', desc: '税务主体与导出', perm: '' },
        { id: 'shop_cert', icon: '📜', bg: '#E6FAF6', name: '开店证明', desc: '平台经营证明', perm: '' },
        { id: 'supplement', icon: '📎', bg: '#F1F5F9', name: '补充协议', desc: '资质与补充材料', perm: '' },
        { id: 'auth_view', icon: '🪪', bg: '#EFF6FF', name: '实名认证', desc: '主体实名信息', perm: '' },
      ],
    },
    {
      title: '子站与扩展中心',
      items: [
        { id: 'my_shop', icon: '🏪', bg: '#E6FAF6', name: '我的小店', desc: '商城商品管理', perm: '' },
        { id: 'doc_download', icon: '📥', bg: '#EFF6FF', name: '公共文档下载', desc: '官方模板文件', perm: '' },
        { id: 'guide', icon: '📖', bg: '#FFFBEB', name: '运营指南', desc: '众筹实操文档', perm: '' },
        { id: 'rules', icon: '⚖️', bg: '#F1F5F9', name: '平台规则', desc: '发起与审核规范', perm: '' },
        { id: 'digital_collect', icon: '✨', bg: '#F5F3FF', name: '数字藏品', desc: 'ModianVerse', perm: '' },
      ],
    },
  ];

  // ================= 工作台全功能总览页 =================
  MD.Pages.workspace = function (el) {
    var pro = MD.Store.currentProject;
    var user = MD.Store.user || {};
    var st = pro ? MD.statusInfo(pro.status_code, pro.status_text) : { label: '待选项目', badge: 'badge-gray' };

    var html =
      '<div class="card card-hero">' +
        '<div style="display:flex;align-items:center;gap:12px;">' +
          '<div class="proj-cover" style="width:48px;height:48px;border-radius:14px;background:rgba(255,255,255,0.22);color:#fff;font-size:18px;">' +
            (user.avatar ? '<img src="' + MD.esc(user.avatar) + '" alt=""/>' : MD.esc((user.nickname || '摩').slice(0, 1))) +
          '</div>' +
          '<div style="flex:1;min-width:0;">' +
            '<div style="font-size:16px;font-weight:800;">' + MD.esc(user.nickname || (MD.Store.loggedIn ? ('摩点商家 #' + user.user_id) : '未登录商家账号')) + '</div>' +
            '<div style="font-size:12px;opacity:0.9;margin-top:3px;">当前项目：' + MD.esc(pro ? pro.name : '未选择') + ' · 共 ' + (MD.Store.projects || []).length + ' 个项目</div>' +
          '</div>' +
        '</div>' +
        '<div class="btn-row" style="margin-top:12px;">' +
          '<button class="btn btn-sm" style="background:rgba(255,255,255,0.22);color:#fff;flex:1;" id="ws-pick">切换项目</button>' +
          '<button class="btn btn-sm" style="background:rgba(255,255,255,0.22);color:#fff;flex:1;" id="ws-acc">多账号保险库</button>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><div class="card-title">本地系统工具</div><span class="badge ' + st.badge + '">' + MD.esc(st.label) + '</span></div>' +
        '<div class="btn-row">' +
          '<button class="btn btn-soft btn-sm" id="ws-dl">📂 导出文件管理</button>' +
          '<button class="btn btn-outline btn-sm" id="ws-upd">🔄 检查版本更新</button>' +
          '<button class="btn btn-outline btn-sm" id="ws-hatch">🌐 原版安全舱</button>' +
          '<button class="btn btn-danger btn-sm" id="ws-logout">退出登录</button>' +
        '</div>' +
      '</div>';

    WORKSPACE_GROUPS.forEach(function (grp) {
      html += '<div class="ws-section-title">' + MD.esc(grp.title) + '</div><div class="ws-grid">';
      grp.items.forEach(function (item) {
        var allowed = !item.perm || MD.isMenuAllowed(pro, item.perm);
        html += '<div class="ws-tile ' + (allowed ? '' : 'locked') + '" data-pg="' + item.id + '" data-perm="' + (item.perm || '') + '" data-name="' + MD.esc(item.name) + '">' +
          '<div class="ws-tile-ic" style="background:' + item.bg + ';">' + item.icon + '</div>' +
          '<div style="min-width:0;flex:1;"><div class="ws-tile-name">' + MD.esc(item.name) + '</div><div class="ws-tile-desc">' + MD.esc(item.desc) + '</div></div>' +
        '</div>';
      });
      html += '</div>';
    });

    html += '<div style="text-align:center;font-size:11px;color:var(--text-3);padding:18px 8px 6px;">摩点·听枫商家版 v' + MD.esc(MD.Store.appInfo.versionName) + ' · 全新独立前端 + 本地隐藏引擎架构<br/>非官方开源辅助工具 · 所有账号凭据均本机加密保存</div>';
    el.innerHTML = html;

    el.querySelector('#ws-pick').onclick = openProjectPickerAndSwitch;
    el.querySelector('#ws-acc').onclick = MD.openAccountManager;
    el.querySelector('#ws-dl').onclick = MD.openDownloadsCenter;
    el.querySelector('#ws-upd').onclick = function () { MD.invokeNative('checkUpdate', {}); };
    el.querySelector('#ws-hatch').onclick = function () { MD.openOriginalPage('overview', '摩点原版后台'); };
    el.querySelector('#ws-logout').onclick = function () {
      MD.confirmDialog('退出当前账号', '确定退出当前登录状态并进入安全登录舱吗？已保存的免密快照不会删除。', '确认退出', true).then(function (ok) {
        if (ok) MD.invokeNative('logout', {});
      });
    };
    el.querySelectorAll('.ws-tile').forEach(function (tile) {
      tile.onclick = function () {
        navigate(tile.getAttribute('data-pg'), {}, tile.getAttribute('data-perm'), tile.getAttribute('data-name'));
      };
    });
  };

  // ================= 未登录引导视图 =================
  function renderLoginWelcome(stage) {
    stage.classList.remove('flush');
    stage.innerHTML =
      '<div class="card card-hero" style="padding:22px 18px;">' +
        '<div style="font-size:21px;font-weight:900;letter-spacing:-0.3px;">摩点·听枫商家版 v2</div>' +
        '<div style="font-size:13px;opacity:0.92;margin-top:6px;line-height:1.6;">全新重绘移动端商管界面，原版网页退居本地后台引擎。账号Cookie与密码100%留在本机AES-GCM加密保险库。</div>' +
        '<div class="btn-row" style="margin-top:16px;">' +
          '<button class="btn" style="background:#fff;color:var(--brand-dark);flex:1;" id="wel-login">安全登录摩点账号</button>' +
          '<button class="btn" style="background:rgba(255,255,255,0.22);color:#fff;" id="wel-acc">多账号切换</button>' +
        '</div>' +
      '</div>' +
      '<div id="wel-saved"></div>';

    stage.querySelector('#wel-login').onclick = function () { MD.invokeNative('openLogin', {}); };
    stage.querySelector('#wel-acc').onclick = MD.openAccountManager;

    MD.invokeNative('getAccounts', {}).then(function (res) {
      var list = (res && res.accounts) || [];
      if (list.length === 0) return;
      var box = stage.querySelector('#wel-saved');
      if (!box) return;
      box.innerHTML = '<div class="ws-section-title">本机已保存账号（一键免密切入）</div>' +
        list.map(function (a) {
          return '<div class="list-item wel-acc-row" data-key="' + MD.esc(a.accountKey) + '" style="cursor:pointer;">' +
            '<div class="list-row" style="align-items:center;">' +
              '<div class="im-avatar">' + MD.esc(a.avatarLetter || '摩') + '</div>' +
              '<div style="flex:1;min-width:0;"><div style="font-weight:700;">' + MD.esc(a.title) + '</div><div class="card-sub">' + MD.esc(a.subtitle) + '</div></div>' +
              '<span class="badge badge-mint">' + (a.hasSession ? '秒切' : '预填') + '</span>' +
            '</div></div>';
        }).join('');
      box.querySelectorAll('.wel-acc-row').forEach(function (n) {
        n.onclick = function () {
          MD.invokeNative('switchAccount', { accountKey: n.getAttribute('data-key') }).then(function (r) {
            MD.toast(r && r.mode === 'session_restored' ? ('正在免密切换至 ' + r.title) : '已打开登录舱并自动填入');
          });
        };
      });
    }).catch(function () {});
  }

  // ================= 主壳渲染与导航控制 =================
  function renderShell() {
    var rootEl = document.getElementById('app');
    rootEl.innerHTML =
      '<header class="app-header">' +
        '<div class="proj-pill" id="hdr-proj-pill">' +
          '<div class="proj-cover" id="hdr-cover">摩</div>' +
          '<div class="proj-meta">' +
            '<div class="proj-name" id="hdr-proj-name">摩点·听枫商家版</div>' +
            '<div class="proj-sub"><span class="status-dot" id="hdr-dot" style="background:#94A3B8;"></span><span id="hdr-proj-sub">正在连接后台引擎...</span></div>' +
          '</div>' +
          '<span style="width:16px;height:16px;color:var(--text-3);display:flex;align-items:center;">' + MD.Icons.chevron + '</span>' +
        '</div>' +
        '<button class="icon-btn" id="hdr-account" title="多账号切换">' + MD.Icons.account + '</button>' +
        '<button class="icon-btn" id="hdr-refresh" title="刷新当前页">' + MD.Icons.refresh + '</button>' +
        '<button class="hatch-pill" id="hdr-hatch">原版</button>' +
      '</header>' +
      '<nav class="subnav-bar" id="subnav-bar"></nav>' +
      '<main class="main-stage" id="main-stage"></main>' +
      '<footer class="bottom-nav" id="bottom-nav">' +
        TABS.map(function (t) {
          return '<button class="nav-item" data-tab="' + t.id + '">' +
            '<span class="nav-icon-wrap">' + t.icon + (t.badge ? '<span class="nav-badge" id="nav-im-badge" style="display:none;">0</span>' : '') + '</span>' +
            '<span>' + t.label + '</span>' +
          '</button>';
        }).join('') +
      '</footer>';

    document.getElementById('hdr-proj-pill').onclick = openProjectPickerAndSwitch;
    document.getElementById('hdr-account').onclick = MD.openAccountManager;
    document.getElementById('hdr-refresh').onclick = function () {
      MD.toast('正在刷新...');
      renderCurrentPage();
    };
    document.getElementById('hdr-hatch').onclick = function () {
      MD.openOriginalPage(MD.Store.activePage, '原版应急视图');
    };
    document.querySelectorAll('#bottom-nav .nav-item').forEach(function (btn) {
      btn.onclick = function () {
        var tid = btn.getAttribute('data-tab');
        var tabObj = TABS.find(function (x) { return x.id === tid; });
        if (!tabObj) return;
        MD.Store.activeTab = tid;
        var targetPage = tabObj.defaultPage;
        if (tid === 'fulfill' && MD.Store.currentProject && !MD.isMenuAllowed(MD.Store.currentProject, 'deliver')) {
          targetPage = MD.isMenuAllowed(MD.Store.currentProject, 'after_sale') ? 'after_sale' : 'settlement_rate';
        }
        navigate(targetPage, {});
      };
    });
  }

  function updateHeader() {
    var pro = MD.Store.currentProject;
    var nameEl = document.getElementById('hdr-proj-name');
    var subEl = document.getElementById('hdr-proj-sub');
    var dotEl = document.getElementById('hdr-dot');
    var covEl = document.getElementById('hdr-cover');
    if (!nameEl) return;

    if (pro) {
      var st = MD.statusInfo(pro.status_code, pro.status_text);
      nameEl.textContent = pro.name || '摩点项目';
      subEl.textContent = st.label + ' · 共' + (MD.Store.projects || []).length + '个项目';
      dotEl.style.background = st.color;
      covEl.innerHTML = pro.cover ? ('<img src="' + MD.esc(pro.cover) + '" alt=""/>') : MD.esc((pro.name || '摩').slice(0, 1));
    } else {
      nameEl.textContent = '摩点·听枫商家版';
      subEl.textContent = MD.Store.loggedIn ? '点击选择管理项目' : '请先登录商家账号';
      dotEl.style.background = MD.Store.loggedIn ? '#00C4A1' : '#94A3B8';
      covEl.textContent = '摩';
    }
    updateBadge();
  }

  function updateBadge() {
    var badge = document.getElementById('nav-im-badge');
    if (!badge) return;
    var total = Math.max(0, Number(MD.Store.unreadIm) || 0) + Math.max(0, Number(MD.Store.unreadMsg) || 0);
    if (total > 0) {
      badge.style.display = 'inline-flex';
      badge.textContent = total > 99 ? '99+' : String(total);
    } else {
      badge.style.display = 'none';
    }
  }

  function updateNavBars() {
    var tab = MD.Store.activeTab;
    var page = MD.Store.activePage;
    document.querySelectorAll('#bottom-nav .nav-item').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
    var bottomNav = document.getElementById('bottom-nav');
    if (bottomNav) bottomNav.classList.toggle('hidden', Boolean(MD.Store.imeVisible));

    var subBar = document.getElementById('subnav-bar');
    var items = SUBNAV_BY_TAB[tab] || [];
    if (!MD.Store.loggedIn || items.length === 0) {
      subBar.classList.add('hidden');
      return;
    }
    subBar.classList.remove('hidden');
    subBar.innerHTML = items.map(function (it) {
      var allowed = !it.perm || MD.isMenuAllowed(MD.Store.currentProject, it.perm);
      return '<button class="sub-chip ' + (page === it.id ? 'active' : '') + (allowed ? '' : ' disabled') + '" data-pg="' + it.id + '" data-perm="' + (it.perm || '') + '" data-lbl="' + MD.esc(it.label) + '">' + MD.esc(it.label) + '</button>';
    }).join('');
    subBar.querySelectorAll('.sub-chip').forEach(function (chip) {
      chip.onclick = function () {
        navigate(chip.getAttribute('data-pg'), {}, chip.getAttribute('data-perm'), chip.getAttribute('data-lbl'));
      };
    });
  }

  function navigate(pageId, params, permKey, friendlyName) {
    if (permKey && MD.Store.currentProject && !MD.isMenuAllowed(MD.Store.currentProject, permKey)) {
      var st = MD.statusInfo(MD.Store.currentProject.status_code, MD.Store.currentProject.status_text);
      MD.confirmDialog('当前状态暂未开放「' + (friendlyName || pageId) + '」',
        '当前项目《' + MD.Store.currentProject.name + '》处于「' + st.label + '」，摩点暂未对此状态开放此功能。是否切换至其他项目？',
        '切换项目', false).then(function (ok) {
          if (ok) openProjectPickerAndSwitch();
        });
      return;
    }

    if (MD.Store.activePage && MD.Store.activePage !== pageId) {
      MD.Store.historyStack.push({ page: MD.Store.activePage, params: MD.Store.pageParams });
      if (MD.Store.historyStack.length > 20) MD.Store.historyStack.shift();
    }
    MD.Store.activePage = pageId;
    MD.Store.pageParams = params || {};
    MD.Store.activeTab = PAGE_TO_TAB[pageId] || MD.Store.activeTab;

    updateNavBars();
    renderCurrentPage();
  }

  function renderCurrentPage() {
    var stage = document.getElementById('main-stage');
    if (!stage) return;

    if (!MD.Store.loggedIn && MD.Store.activePage !== 'workspace') {
      renderLoginWelcome(stage);
      return;
    }

    var isFlush = MD.Store.activePage === 'rongim';
    stage.classList.toggle('flush', isFlush);
    stage.scrollTop = 0;

    var renderer = MD.Pages[MD.Store.activePage];
    if (typeof renderer === 'function') {
      renderer(stage, MD.Store.pageParams || {});
    } else {
      MD.renderSubsitePage(stage, MD.Store.activePage, '功能模块');
    }
  }

  function openProjectPickerAndSwitch() {
    MD.openProjectPicker(function (picked) {
      MD.Store.currentProject = picked;
      try { localStorage.setItem('md_v2_last_pro_id', String(picked.id || picked.temp_id || '')); } catch (_) {}
      updateHeader();
      // 若当前页在新项目状态不可用，自动平滑回退到概览
      var subItems = SUBNAV_BY_TAB[MD.Store.activeTab] || [];
      var curSub = subItems.find(function (x) { return x.id === MD.Store.activePage; });
      if (curSub && curSub.perm && !MD.isMenuAllowed(picked, curSub.perm)) {
        MD.toast('已切换项目，当前功能未开放，自动返回概览');
        navigate('overview', {});
        return;
      }
      updateNavBars();
      renderCurrentPage();
    });
  }

  function applyEngineState(snap) {
    if (!snap || typeof snap !== 'object') return;
    var wasLoggedIn = MD.Store.loggedIn;
    var hadProject = Boolean(MD.Store.currentProject);
    MD.Store.loggedIn = Boolean(snap.loggedIn);
    MD.Store.apiReady = Boolean(snap.apiReady);
    if (snap.user) MD.Store.user = snap.user;
    if (typeof snap.unreadMsg === 'number') MD.Store.unreadMsg = snap.unreadMsg;
    if (typeof snap.unreadIm === 'number') MD.Store.unreadIm = snap.unreadIm;

    if (Array.isArray(snap.projects) && snap.projects.length > 0) {
      MD.Store.projects = MD.dedupeProjects(snap.projects);
      var savedId = '';
      try { savedId = localStorage.getItem('md_v2_last_pro_id') || ''; } catch (_) {}
      var curId = MD.getProId() || savedId || snap.currentProjectId || '';
      var matched = MD.Store.projects.find(function (p) {
        return (p.id && String(p.id) === String(curId)) || (p.temp_id && String(p.temp_id) === String(curId));
      });
      MD.Store.currentProject = matched || snap.currentProject || MD.Store.projects[0];
    } else if (snap.currentProject && !MD.Store.currentProject) {
      MD.Store.currentProject = snap.currentProject;
    }

    updateHeader();
    updateNavBars();

    if ((!wasLoggedIn && MD.Store.loggedIn) || (!hadProject && MD.Store.currentProject)) {
      renderCurrentPage();
    }
  }

  // 供原生 Activity 物理返回键调用
  g.__uiHandleBack = function () {
    if (MD.Store.sheet) {
      MD.closeSheet();
      return true;
    }
    if (typeof g.__mdImHandleBack === 'function' && g.__mdImHandleBack()) {
      return true;
    }
    if (MD.Store.historyStack.length > 0) {
      var prev = MD.Store.historyStack.pop();
      MD.Store.activePage = prev.page;
      MD.Store.pageParams = prev.params || {};
      MD.Store.activeTab = PAGE_TO_TAB[prev.page] || 'overview';
      updateNavBars();
      renderCurrentPage();
      return true;
    }
    if (MD.Store.activePage !== 'overview') {
      navigate('overview', {});
      return true;
    }
    return false;
  };

  g.__mdNavigate = navigate;
  g.__mdAppOpenPicker = openProjectPickerAndSwitch;
  g.__mdUpdateBadge = updateBadge;

  // ================= 启动入口 =================
  function boot() {
    renderShell();
    updateHeader();
    updateNavBars();

    MD.invokeNative('getAppInfo', {}).then(function (info) {
      if (info) MD.Store.appInfo = info;
    }).catch(function () {});

    MD.onEvent('engine.state', function (snap) {
      if (snap && snap.engine === 'member') {
        applyEngineState(snap);
      }
    });

    MD.onEvent('engine.loginRequired', function () {
      MD.Store.loggedIn = false;
      updateHeader();
      updateNavBars();
      renderCurrentPage();
    });

    MD.onEvent('auth.expired', function () {
      MD.Store.loggedIn = false;
      MD.toast('登录态已过期，请重新登录');
      MD.invokeNative('openLogin', {});
    });

    MD.onEvent('native.ime', function (ev) {
      MD.Store.imeVisible = Boolean(ev && ev.visible);
      updateNavBars();
    });

    // 通知原生层 UI 已挂载就绪，开始接收并回放后台事件
    if (g.AppHost && typeof g.AppHost.notifyUiReady === 'function') {
      g.AppHost.notifyUiReady();
    }

    // 兜底主动拉取一次项目列表（若后台刚好登录态有效）
    setTimeout(function () {
      MD.invokeEngine('member', 'state.get', {}).then(function (snap) {
        if (snap) applyEngineState(snap);
      }).catch(function () {});
    }, 1200);

    renderCurrentPage();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof window !== 'undefined' ? window : globalThis);
