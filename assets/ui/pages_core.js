/* 摩点·听枫商家版 v2.0 - 核心业务全读写页面模块
 * 覆盖：项目概览、订单管理、发货/ERP、售后/工单、结算/费率、数据分析、项目更新(含移动端图文编辑器)、常见问题、宣传/达人链接
 */
(function (root) {
  'use strict';

  var MD = (root || window).MD;
  if (!MD) return;

  function unwrap(res) {
    if (!res) return null;
    if (typeof res === 'object' && 'status' in res && 'data' in res) {
      if (Number(res.status) !== 0 && Number(res.status) !== 200) {
        throw new Error(res.message || res.msg || ('接口返回异常(' + res.status + ')'));
      }
      return res.data;
    }
    return res;
  }

  function extractList(data) {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    var keys = ['list', 'rows', 'items', 'data', 'records', 'update_list', 'goal_list', 'quest_list'];
    for (var i = 0; i < keys.length; i++) {
      if (Array.isArray(data[keys[i]])) return data[keys[i]];
    }
    return [];
  }

  function skeletonHtml(count) {
    var html = '';
    for (var i = 0; i < (count || 3); i++) {
      html += '<div class="card"><div class="skeleton" style="width:45%"></div><div class="skeleton" style="width:92%"></div><div class="skeleton" style="width:68%"></div></div>';
    }
    return html;
  }

  function errorCardHtml(pageId, title, errMsg) {
    return '<div class="empty-state">' +
      '<div class="empty-icon">⚡</div>' +
      '<div class="empty-title">' + MD.esc(title || '加载遇到问题') + '</div>' +
      '<div class="empty-desc">' + MD.esc(errMsg || '网络或登录态异常') + '</div>' +
      '<div class="btn-row" style="justify-content:center;">' +
        '<button class="btn btn-primary btn-sm" id="pg-retry">重新加载</button>' +
        '<button class="btn btn-outline btn-sm" id="pg-hatch">切原版页查看</button>' +
      '</div></div>';
  }

  function bindErrorActions(el, pageId, title, retryFn) {
    var r = el.querySelector('#pg-retry');
    if (r) r.onclick = retryFn;
    var h = el.querySelector('#pg-hatch');
    if (h) h.onclick = function () { MD.openOriginalPage(pageId, title); };
  }

  function needProjectGuard(el) {
    var pid = MD.getProId();
    if (!pid) {
      el.innerHTML = '<div class="empty-state"><div class="empty-icon">📦</div>' +
        '<div class="empty-title">请先选择管理项目</div>' +
        '<div class="empty-desc">点击左上角项目胶囊或下方按钮选择你的摩点项目。</div>' +
        '<button class="btn btn-primary" id="guard-pick">选择项目</button></div>';
      el.querySelector('#guard-pick').onclick = function () {
        if (window.__mdAppOpenPicker) window.__mdAppOpenPicker();
      };
      return false;
    }
    return true;
  }

  // ================= 1. 项目概览（含快捷操作、客服电话读写、驳回原因、站内消息） =================
  MD.Pages.overview = function (el) {
    if (!needProjectGuard(el)) return;
    var pid = MD.getProId();
    var pro = MD.Store.currentProject || {};
    var isTemp = pro.temp_id && pro.temp_id !== '0' && Number(pro.status_code) === -3;
    el.innerHTML = skeletonHtml(3);

    function load() {
      el.innerHTML = skeletonHtml(3);
      MD.apiBatch([
        { key: 'info', method: 'getCpAdminProjectInfo', params: isTemp ? { pro_id: 0, temp_id: pro.temp_id } : { pro_id: pid, temp_id: 0 } },
        { key: 'quick', method: 'getProQuickActions', params: { pro_id: pid } },
        { key: 'orderStat', method: 'getOrderStatistics', params: { pro_id: pid } },
        { key: 'notice', method: 'getPCMessageList', params: { page: 1, page_size: 5 } },
      ]).then(function (results) {
        var map = {};
        (results || []).forEach(function (r) { map[r.key] = r; });
        var info = (map.info && map.info.ok && map.info.data && (map.info.data.data || map.info.data)) || {};
        var quick = (map.quick && map.quick.ok && map.quick.data && (map.quick.data.data || map.quick.data)) || {};
        var oStat = (map.orderStat && map.orderStat.ok && map.orderStat.data && (map.orderStat.data.data || map.orderStat.data)) || {};
        var notices = extractList(map.notice && map.notice.ok && map.notice.data && (map.notice.data.data || map.notice.data));

        var st = MD.statusInfo(info.status_code != null ? info.status_code : pro.status_code, info.status || pro.status_text);
        var backerMoney = Number(info.backer_money != null ? info.backer_money : pro.backer_money) || 0;
        var goalMoney = Number(info.install_money != null ? info.install_money : (info.goal_money || pro.install_money)) || 0;
        var rate = info.rate != null ? Number(info.rate) : (goalMoney > 0 ? Math.round((backerMoney / goalMoney) * 100) : 0);
        var backers = info.backer_count != null ? info.backer_count : (pro.backer_count || 0);
        var phone = info.telephone || info.service_phone || info.mobile || '';
        var endTime = info.end_time || pro.end_time || '';

        el.innerHTML =
          '<div class="card card-hero">' +
            '<div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">' +
              '<div class="proj-cover" style="width:52px;height:52px;border-radius:14px;background:rgba(255,255,255,0.22);color:#fff;font-size:18px;">' +
                (pro.cover ? '<img src="' + MD.esc(pro.cover) + '" alt=""/>' : MD.esc((pro.name || '摩').slice(0, 1))) +
              '</div>' +
              '<div style="flex:1;min-width:0;">' +
                '<div style="font-size:16px;font-weight:800;line-height:1.3;">' + MD.esc(info.name || pro.name) + '</div>' +
                '<div style="display:flex;align-items:center;gap:6px;margin-top:5px;font-size:11.5px;opacity:0.92;">' +
                  '<span style="background:rgba(255,255,255,0.24);padding:2px 8px;border-radius:999px;font-weight:600;">' + MD.esc(st.label) + '</span>' +
                  '<span>ID:' + MD.esc(pid) + '</span>' +
                  (endTime ? '<span>· 截止 ' + MD.esc(String(endTime).slice(0, 10)) + '</span>' : '') +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div style="display:flex;justify-content:space-between;align-items:baseline;">' +
              '<div><div style="font-size:11.5px;opacity:0.85;">已筹金额</div><div style="font-size:26px;font-weight:900;letter-spacing:-0.5px;">' + MD.esc(MD.fmtMoney(backerMoney)) + '</div></div>' +
              '<div style="text-align:right;"><div style="font-size:11.5px;opacity:0.85;">达成率</div><div style="font-size:20px;font-weight:800;">' + MD.esc(rate) + '%</div></div>' +
            '</div>' +
            '<div class="progress-track"><div class="progress-fill" style="width:' + Math.min(100, Math.max(0, rate)) + '%"></div></div>' +
            '<div class="kpi-grid cols-3" style="margin:10px 0 0 0;">' +
              '<div class="kpi-box tint"><div class="kpi-label">目标金额</div><div class="kpi-val">' + MD.esc(goalMoney ? ('¥' + MD.fmtInt(goalMoney)) : '-') + '</div></div>' +
              '<div class="kpi-box tint"><div class="kpi-label">支持人次</div><div class="kpi-val">' + MD.esc(MD.fmtInt(backers)) + '</div></div>' +
              '<div class="kpi-box tint"><div class="kpi-label">关注/预约</div><div class="kpi-val">' + MD.esc(MD.fmtInt(info.subscribe_count || info.attention_count || info.favor_count || 0)) + '</div></div>' +
            '</div>' +
          '</div>' +

          '<div class="kpi-grid">' +
            '<div class="kpi-box" data-go="order" style="cursor:pointer;"><div class="kpi-label">全部订单</div><div class="kpi-val">' + MD.esc(MD.fmtInt(oStat.all || oStat.total || oStat.pay_success || 0)) + '</div><div class="kpi-hint">点击管理订单 →</div></div>' +
            '<div class="kpi-box" data-go="deliver" style="cursor:pointer;"><div class="kpi-label">待发货 / 履约</div><div class="kpi-val">' + MD.esc(MD.fmtInt(oStat.wait_deliver || oStat.un_deliver || 0)) + '</div><div class="kpi-hint">进入发货台 →</div></div>' +
            '<div class="kpi-box" data-go="after_sale" style="cursor:pointer;"><div class="kpi-label">退款 / 售后</div><div class="kpi-val">' + MD.esc(MD.fmtInt(oStat.refund || oStat.after_sale || 0)) + '</div><div class="kpi-hint">处理售后 →</div></div>' +
            '<div class="kpi-box" data-go="rongim" style="cursor:pointer;"><div class="kpi-label">未读客服消息</div><div class="kpi-val">' + MD.esc(MD.fmtInt(MD.Store.unreadIm || 0)) + '</div><div class="kpi-hint">进入在线客服 →</div></div>' +
          '</div>' +

          '<div class="card">' +
            '<div class="card-head"><div class="card-title">高频快捷操作</div></div>' +
            '<div class="btn-row">' +
              '<button class="btn btn-primary btn-sm" data-go="release_update">✍️ 发布新更新</button>' +
              '<button class="btn btn-soft btn-sm" data-go="order">📋 查订单</button>' +
              '<button class="btn btn-soft btn-sm" data-go="deliver">📦 去发货</button>' +
              '<button class="btn btn-soft btn-sm" data-go="analysis">📈 看数据</button>' +
              '<button class="btn btn-outline btn-sm" id="ov-edit-phone">📞 售后电话</button>' +
              '<button class="btn btn-outline btn-sm" id="ov-copy-link">🔗 复制项目页</button>' +
            '</div>' +
            (phone ? '<div class="card-sub" style="margin-top:8px;">当前公开售后联系电话：<b>' + MD.esc(phone) + '</b></div>' : '') +
            (Array.isArray(quick.actions) && quick.actions.length > 0
              ? '<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--divider);font-size:12.5px;color:var(--text-2);">' +
                  quick.actions.slice(0, 4).map(function (a) { return '• ' + MD.esc(a.title || a.name || JSON.stringify(a)); }).join('<br/>') +
                '</div>' : '') +
          '</div>' +

          (notices.length > 0
            ? '<div class="card"><div class="card-head"><div class="card-title">最新后台通知</div><button class="btn btn-outline btn-sm" data-go="messages">全部</button></div>' +
                notices.slice(0, 3).map(function (n) {
                  return '<div style="padding:8px 0;border-bottom:1px solid var(--divider);">' +
                    '<div style="font-size:13px;font-weight:600;">' + MD.esc(n.title || n.content || '系统通知') + '</div>' +
                    '<div class="card-sub" style="margin-top:2px;">' + MD.esc(MD.fmtTime(n.create_time || n.ctime || '')) + '</div>' +
                  '</div>';
                }).join('') +
              '</div>' : '');

        el.querySelectorAll('[data-go]').forEach(function (node) {
          node.onclick = function () {
            if (window.__mdNavigate) window.__mdNavigate(node.getAttribute('data-go'));
          };
        });

        var copyBtn = el.querySelector('#ov-copy-link');
        if (copyBtn) {
          copyBtn.onclick = function () {
            MD.invokeNative('copyText', { text: 'https://zhongchou.modian.com/item/' + pid + '.html' });
          };
        }

        var phoneBtn = el.querySelector('#ov-edit-phone');
        if (phoneBtn) {
          phoneBtn.onclick = function () {
            MD.openSheet('修改项目售后联系电话',
              '<div class="field"><label class="field-label">客服/售后电话</label>' +
              '<input id="ov-phone-val" class="input" value="' + MD.esc(phone) + '" placeholder="输入手机号或座机号"/></div>' +
              '<button class="btn btn-primary btn-block" id="ov-phone-save">保存修改</button>',
              function (body) {
                body.querySelector('#ov-phone-save').onclick = function () {
                  var val = body.querySelector('#ov-phone-val').value.trim();
                  if (!val) { MD.toast('请输入有效电话'); return; }
                  MD.apiCall('updateProTelephone', { pro_id: pid, telephone: val }).then(function (r) {
                    unwrap(r);
                    MD.closeSheet();
                    MD.toast('售后电话已更新');
                    load();
                  }).catch(function (e) { MD.toast(e.message); });
                };
              }
            );
          };
        }
      }).catch(function (err) {
        el.innerHTML = errorCardHtml('overview', '项目概览加载失败', err.message);
        bindErrorActions(el, 'overview', '项目概览', load);
      });
    }
    load();
  };

  // ================= 2. 订单管理（筛选/搜索/统计/详情抽屉/导出） =================
  MD.Pages.order = function (el) {
    if (!needProjectGuard(el)) return;
    var pid = MD.getProId();
    var state = { page: 1, page_size: 20, status: '', keyword: '', list: [], total: 0, stats: {} };

    var tabs = [
      { key: '', label: '全部' },
      { key: '1', label: '已支付' },
      { key: '2', label: '待发货' },
      { key: '3', label: '已发货' },
      { key: '4', label: '已完成' },
      { key: '5', label: '退款/关闭' },
    ];

    function renderFrame() {
      el.innerHTML =
        '<div class="search-bar">' +
          '<div class="search-input-wrap"><span class="search-icon">' + MD.Icons.search + '</span>' +
          '<input id="ord-kw" class="input" value="' + MD.esc(state.keyword) + '" placeholder="搜订单号 / 买家昵称 / 手机号 / 运单号"/></div>' +
          '<button id="ord-search" class="btn btn-primary btn-sm">查询</button>' +
          '<button id="ord-export" class="btn btn-soft btn-sm">导出</button>' +
        '</div>' +
        '<div class="seg-tabs" id="ord-tabs">' +
          tabs.map(function (t) {
            return '<button class="seg-btn ' + (state.status === t.key ? 'active' : '') + '" data-st="' + t.key + '">' + t.label + '</button>';
          }).join('') +
        '</div>' +
        '<div id="ord-body">' + skeletonHtml(3) + '</div>';

      el.querySelector('#ord-search').onclick = function () {
        state.keyword = el.querySelector('#ord-kw').value.trim();
        state.page = 1;
        fetchOrders();
      };
      el.querySelector('#ord-kw').onkeydown = function (ev) {
        if (ev.key === 'Enter') el.querySelector('#ord-search').click();
      };
      el.querySelectorAll('#ord-tabs .seg-btn').forEach(function (b) {
        b.onclick = function () {
          state.status = b.getAttribute('data-st');
          state.page = 1;
          renderFrame();
          fetchOrders();
        };
      });
      el.querySelector('#ord-export').onclick = function () {
        if (state.list.length === 0) { MD.toast('当前列表暂无可导出订单'); return; }
        var headers = ['订单号', '状态', '买家昵称', '回报档位', '数量', '实付金额', '收货人', '手机号', '收货地址', '下单时间'];
        var rows = state.list.map(function (o) {
          return [
            o.out_trade_no || o.order_id || o.id || '',
            o.status_text || o.status_name || o.order_status || '',
            o.nickname || o.username || o.user_name || '',
            o.reward_title || o.title || o.back_title || '',
            o.num || o.count || 1,
            o.pay_money || o.backer_money || o.money || '',
            o.receiver_name || o.consignee || '',
            o.receiver_phone || o.mobile || '',
            o.address || o.receiver_address || '',
            MD.fmtTime(o.pay_time || o.ctime || o.create_time),
          ];
        });
        MD.exportRowsToCsv('modian_orders_' + pid + '_p' + state.page + '.csv', headers, rows);
      };
    }

    function fetchOrders() {
      var body = el.querySelector('#ord-body');
      body.innerHTML = skeletonHtml(3);
      var params = {
        pro_id: pid,
        page: state.page,
        page_size: state.page_size,
        order_status: state.status,
        keyword: state.keyword,
        search_val: state.keyword,
      };
      MD.apiCall('getOrderManager', params).then(function (raw) {
        var data = unwrap(raw) || {};
        var list = extractList(data);
        state.list = list;
        state.total = Number(data.total || list.length) || 0;

        if (list.length === 0) {
          body.innerHTML = '<div class="empty-state"><div class="empty-icon">🧾</div><div class="empty-title">暂无符合条件的订单</div><div class="empty-desc">可切换筛选状态或清空搜索词重试</div></div>';
          return;
        }

        body.innerHTML = list.map(function (o, idx) {
          var orderNo = o.out_trade_no || o.order_id || o.id || '-';
          var money = o.pay_money != null ? o.pay_money : (o.backer_money != null ? o.backer_money : (o.money || 0));
          var reward = o.reward_title || o.back_title || o.title || '回报档位';
          var buyer = o.nickname || o.username || o.receiver_name || '支持者';
          var stLabel = o.status_text || o.status_name || o.deliver_status_text || '已记录';
          return '<div class="list-item" data-idx="' + idx + '">' +
            '<div class="list-row">' +
              '<div style="font-size:12px;color:var(--text-3);font-family:monospace;">#' + MD.esc(orderNo) + '</div>' +
              '<span class="badge badge-mint">' + MD.esc(stLabel) + '</span>' +
            '</div>' +
            '<div style="font-weight:700;font-size:14px;margin-top:5px;">' + MD.esc(reward) + '</div>' +
            '<div class="kv-grid">' +
              '<div class="kv-item"><div class="kv-k">买家</div><div class="kv-v">' + MD.esc(buyer) + '</div></div>' +
              '<div class="kv-item"><div class="kv-k">实付金额</div><div class="kv-v" style="color:var(--brand-dark);">' + MD.esc(MD.fmtMoney(money)) + ' ×' + MD.esc(o.num || o.count || 1) + '</div></div>' +
              '<div class="kv-item"><div class="kv-k">下单时间</div><div class="kv-v">' + MD.esc(MD.fmtTime(o.pay_time || o.create_time || o.ctime)) + '</div></div>' +
              '<div class="kv-item"><div class="kv-k">物流/备注</div><div class="kv-v">' + MD.esc(o.express_no || o.remark || '暂无') + '</div></div>' +
            '</div>' +
            '<div class="btn-row" style="margin-top:10px;">' +
              '<button class="btn btn-soft btn-sm ord-detail" data-idx="' + idx + '">查看详情</button>' +
              '<button class="btn btn-outline btn-sm ord-copy" data-no="' + MD.esc(orderNo) + '">复制单号</button>' +
            '</div>' +
          '</div>';
        }).join('') +
        '<div class="pager-bar">' +
          '<button class="btn btn-outline btn-sm" id="ord-prev" ' + (state.page <= 1 ? 'disabled' : '') + '>上一页</button>' +
          '<span>第 ' + state.page + ' 页 · 共 ' + state.total + ' 条</span>' +
          '<button class="btn btn-outline btn-sm" id="ord-next" ' + (state.page * state.page_size >= state.total ? 'disabled' : '') + '>下一页</button>' +
        '</div>';

        body.querySelectorAll('.ord-copy').forEach(function (b) {
          b.onclick = function () { MD.invokeNative('copyText', { text: b.getAttribute('data-no') }); };
        });
        body.querySelectorAll('.ord-detail').forEach(function (b) {
          b.onclick = function () {
            var item = list[Number(b.getAttribute('data-idx'))];
            showOrderDetailSheet(item);
          };
        });
        var prev = body.querySelector('#ord-prev');
        var next = body.querySelector('#ord-next');
        if (prev) prev.onclick = function () { if (state.page > 1) { state.page--; fetchOrders(); } };
        if (next) next.onclick = function () { state.page++; fetchOrders(); };
      }).catch(function (err) {
        body.innerHTML = errorCardHtml('order', '订单列表加载失败', err.message);
        bindErrorActions(body, 'order', '订单管理', fetchOrders);
      });
    }

    function showOrderDetailSheet(item) {
      var orderId = item.order_id || item.id || item.out_trade_no;
      var addr = [item.receiver_name || item.consignee, item.receiver_phone || item.mobile, item.address || item.receiver_address].filter(Boolean).join(' ');
      var detailRows = Object.keys(item).filter(function (k) {
        var v = item[k];
        return v !== null && v !== '' && (typeof v === 'string' || typeof v === 'number');
      }).slice(0, 24);

      MD.openSheet('订单详情 #' + (item.out_trade_no || orderId),
        (addr ? '<div class="card" style="background:var(--brand-soft);border-color:var(--brand-border);">' +
          '<div class="field-label">收货信息</div><div style="font-size:13.5px;font-weight:600;">' + MD.esc(addr) + '</div>' +
          '<button class="btn btn-primary btn-sm" style="margin-top:8px;" id="od-copy-addr">复制收货地址</button></div>' : '') +
        '<div class="card">' +
          detailRows.map(function (k) {
            return '<div class="list-row" style="padding:6px 0;border-bottom:1px solid var(--divider);font-size:12.5px;">' +
              '<span style="color:var(--text-3);">' + MD.esc(k) + '</span>' +
              '<span style="font-weight:600;text-align:right;max-width:65%;word-break:break-all;">' + MD.esc(item[k]) + '</span>' +
            '</div>';
          }).join('') +
        '</div>' +
        '<div class="btn-row">' +
          '<button class="btn btn-soft" style="flex:1;" id="od-go-deliver">去发货管理</button>' +
          '<button class="btn btn-outline" style="flex:1;" id="od-open-orig">原版订单页</button>' +
        '</div>',
        function (body) {
          var ca = body.querySelector('#od-copy-addr');
          if (ca) ca.onclick = function () { MD.invokeNative('copyText', { text: addr }); };
          body.querySelector('#od-go-deliver').onclick = function () {
            MD.closeSheet();
            if (window.__mdNavigate) window.__mdNavigate('deliver');
          };
          body.querySelector('#od-open-orig').onclick = function () {
            MD.closeSheet();
            MD.openOriginalPage('order', '订单管理');
          };
        }
      );
    }

    renderFrame();
    fetchOrders();
  };

  // ================= 3. 发货管理（单笔填写物流发货 + Excel批量发货 + 按档位一键发货） =================
  MD.Pages.deliver = function (el) {
    if (!needProjectGuard(el)) return;
    var pid = MD.getProId();
    var state = { page: 1, page_size: 20, status: '', keyword: '', expressList: [], list: [], total: 0 };

    function loadExpressCompanies() {
      if (state.expressList.length > 0) return Promise.resolve(state.expressList);
      return MD.apiCall('getExpressCompanyList', {}).then(function (r) {
        var d = unwrap(r);
        state.expressList = extractList(d);
        return state.expressList;
      }).catch(function () {
        state.expressList = [
          { name: '顺丰速运', code: 'SF' }, { name: '圆通速递', code: 'YTO' },
          { name: '中通快递', code: 'ZTO' }, { name: '申通快递', code: 'STO' },
          { name: '韵达快递', code: 'YD' }, { name: '京东物流', code: 'JD' },
          { name: '邮政快递包裹', code: 'YZPY' }, { name: '极兔速递', code: 'JTSD' },
        ];
        return state.expressList;
      });
    }

    function openSingleDeliverSheet(order) {
      loadExpressCompanies().then(function (comps) {
        var oid = order.aftersale_id || order.order_id || order.id || '';
        MD.openSheet('填写物流并确认发货',
          '<div class="card" style="background:var(--surface-muted);">' +
            '<div style="font-weight:700;">单号: ' + MD.esc(order.out_trade_no || oid) + '</div>' +
            '<div class="card-sub" style="margin-top:4px;">' + MD.esc(order.receiver_name || order.nickname || '') + ' ' + MD.esc(order.address || '') + '</div>' +
          '</div>' +
          '<div class="field"><label class="field-label">快递公司</label>' +
            '<select id="dlv-comp" class="select">' +
              comps.map(function (c) {
                var name = c.name || c.company_name || c.label || String(c);
                var val = c.code || c.company_code || c.id || name;
                return '<option value="' + MD.esc(val) + '">' + MD.esc(name) + '</option>';
              }).join('') +
            '</select></div>' +
          '<div class="field"><label class="field-label">物流运单号</label>' +
            '<input id="dlv-no" class="input" placeholder="输入或粘贴快递单号"/></div>' +
          '<button class="btn btn-primary btn-block" id="dlv-submit">确认提交发货</button>',
          function (body) {
            body.querySelector('#dlv-submit').onclick = function () {
              var comp = body.querySelector('#dlv-comp').value;
              var no = body.querySelector('#dlv-no').value.trim();
              if (!no) { MD.toast('请填写快递运单号'); return; }
              body.querySelector('#dlv-submit').disabled = true;
              MD.apiCall('postOrderDeliver', {
                pro_id: pid,
                aftersale_id: order.aftersale_id || order.id || '',
                order_id: order.order_id || order.id || '',
                express_company: comp,
                express_no: no,
              }).then(function (r) {
                unwrap(r);
                MD.closeSheet();
                MD.toast('发货提交成功！');
                fetchList();
              }).catch(function (e) {
                body.querySelector('#dlv-submit').disabled = false;
                MD.toast(e.message);
              });
            };
          }
        );
      });
    }

    function openBatchExcelDeliver() {
      MD.invokeNative('pickFiles', { accept: '*/*', multiple: false }).then(function (res) {
        if (!res || res.cancelled || !res.files || res.files.length === 0) return;
        var f = res.files[0];
        MD.toast('正在上传发货单 ' + f.fileName + '...');
        return MD.apiUpload('xlsxUpload', f, { pro_id: pid }, 'file').then(function (upRes) {
          var upData = unwrap(upRes);
          var filePath = (typeof upData === 'string') ? upData : (upData && (upData.filePath || upData.path || upData.url));
          if (!filePath) throw new Error('上传成功但未返回临时文件路径');
          return MD.apiCall('mdlogisticsOrderDeliver', { proId: pid, filePath: filePath, type: 'md', force: 0 });
        }).then(function (delivRes) {
          var d = unwrap(delivRes);
          MD.toast('批量发货任务已提交' + (d && d.checkKey ? ('，批次号:' + d.checkKey) : ''));
          fetchList();
        });
      }).catch(function (e) { MD.toast('批量发货失败: ' + e.message); });
    }

    function fetchList() {
      el.innerHTML =
        '<div class="card">' +
          '<div class="card-head"><div class="card-title">发货操作台</div></div>' +
          '<div class="btn-row">' +
            '<button class="btn btn-primary btn-sm" id="dlv-batch-xlsx">📤 上传Excel批量发货</button>' +
            '<button class="btn btn-soft btn-sm" id="dlv-go-erp">🏭 ERP发货配置</button>' +
            '<button class="btn btn-outline btn-sm" id="dlv-orig">原版发货页</button>' +
          '</div>' +
        '</div>' +
        '<div class="search-bar">' +
          '<div class="search-input-wrap"><span class="search-icon">' + MD.Icons.search + '</span>' +
          '<input id="dlv-kw" class="input" value="' + MD.esc(state.keyword) + '" placeholder="搜订单号/收货人/手机号"/></div>' +
          '<button class="btn btn-primary btn-sm" id="dlv-search">查询</button>' +
        '</div>' +
        '<div id="dlv-list">' + skeletonHtml(3) + '</div>';

      el.querySelector('#dlv-batch-xlsx').onclick = openBatchExcelDeliver;
      el.querySelector('#dlv-go-erp').onclick = function () { if (window.__mdNavigate) window.__mdNavigate('deliver_erp'); };
      el.querySelector('#dlv-orig').onclick = function () { MD.openOriginalPage('deliver', '发货管理'); };
      el.querySelector('#dlv-search').onclick = function () {
        state.keyword = el.querySelector('#dlv-kw').value.trim();
        state.page = 1;
        fetchList();
      };

      var listEl = el.querySelector('#dlv-list');
      MD.apiCall('getSaleOrderManager', {
        pro_id: pid,
        page: state.page,
        page_size: state.page_size,
        keyword: state.keyword,
        status: state.status,
      }).then(function (r) {
        var d = unwrap(r) || {};
        var list = extractList(d);
        state.list = list;
        state.total = Number(d.total || list.length) || 0;
        if (list.length === 0) {
          listEl.innerHTML = '<div class="empty-state"><div class="empty-icon">📦</div><div class="empty-title">暂无待处理发货记录</div><div class="empty-desc">可直接上传Excel批量发货或切原版查看全部发货批次</div></div>';
          return;
        }
        listEl.innerHTML = list.map(function (item, idx) {
          return '<div class="list-item">' +
            '<div class="list-row">' +
              '<div style="font-weight:700;">#' + MD.esc(item.out_trade_no || item.order_id || item.id) + '</div>' +
              '<span class="badge badge-blue">' + MD.esc(item.status_text || item.deliver_status_text || '待处理') + '</span>' +
            '</div>' +
            '<div class="card-sub" style="margin-top:4px;">' + MD.esc(item.reward_title || item.title || '') + '</div>' +
            '<div class="kv-grid">' +
              '<div class="kv-item"><div class="kv-k">收货人</div><div class="kv-v">' + MD.esc(item.receiver_name || item.nickname || '-') + '</div></div>' +
              '<div class="kv-item"><div class="kv-k">物流单号</div><div class="kv-v">' + MD.esc(item.express_no || '未发货') + '</div></div>' +
            '</div>' +
            '<div class="btn-row" style="margin-top:10px;">' +
              '<button class="btn btn-primary btn-sm dlv-one" data-idx="' + idx + '">填写单号发货</button>' +
            '</div></div>';
        }).join('');
        listEl.querySelectorAll('.dlv-one').forEach(function (b) {
          b.onclick = function () { openSingleDeliverSheet(list[Number(b.getAttribute('data-idx'))]); };
        });
      }).catch(function (err) {
        listEl.innerHTML = errorCardHtml('deliver', '发货数据加载失败', err.message);
        bindErrorActions(listEl, 'deliver', '发货管理', fetchList);
      });
    }
    fetchList();
  };

  // ================= 4. ERP发货（读取ERP配置 + SKU绑定读写） =================
  MD.Pages.deliver_erp = function (el) {
    if (!needProjectGuard(el)) return;
    var pid = MD.getProId();
    el.innerHTML = skeletonHtml(2);

    function load() {
      el.innerHTML = skeletonHtml(2);
      MD.apiBatch([
        { key: 'cfg', method: 'getErpConfig', params: { pro_id: pid } },
        { key: 'skus', method: 'getRewardSkuRelationList', params: { pro_id: pid, page: 1, page_size: 50 } },
      ]).then(function (res) {
        var map = {};
        (res || []).forEach(function (r) { map[r.key] = r; });
        var cfg = (map.cfg && map.cfg.ok && map.cfg.data && (map.cfg.data.data || map.cfg.data)) || {};
        var skus = extractList(map.skus && map.skus.ok && map.skus.data && (map.skus.data.data || map.skus.data));

        el.innerHTML =
          '<div class="card">' +
            '<div class="card-head"><div class="card-title">ERP对接状态</div><span class="badge badge-mint">' + MD.esc(cfg.erp_name || (cfg.status ? '已开启' : '配置中')) + '</span></div>' +
            '<div class="card-sub">支持查看档位SKU映射并保存ERP发货配置。</div>' +
            '<div class="btn-row" style="margin-top:10px;">' +
              '<button class="btn btn-primary btn-sm" id="erp-confirm">确认启用ERP发货</button>' +
              '<button class="btn btn-outline btn-sm" id="erp-orig">原版ERP页</button>' +
            '</div>' +
          '</div>' +
          '<div class="card"><div class="card-head"><div class="card-title">档位SKU映射 (' + skus.length + ')</div></div>' +
            (skus.length === 0
              ? '<div class="card-sub">当前项目暂无已映射SKU记录</div>'
              : skus.map(function (s, idx) {
                  return '<div class="list-item" style="box-shadow:none;margin-bottom:8px;">' +
                    '<div style="font-weight:700;">' + MD.esc(s.reward_title || s.title || ('档位 ' + (idx + 1))) + '</div>' +
                    '<div style="display:flex;gap:8px;margin-top:8px;">' +
                      '<input class="input sku-inp" data-idx="' + idx + '" value="' + MD.esc(s.sku_code || s.outer_sku_id || '') + '" placeholder="输入外部ERP SKU编码"/>' +
                      '<button class="btn btn-soft btn-sm sku-save" data-idx="' + idx + '">保存</button>' +
                    '</div></div>';
                }).join('')) +
          '</div>';

        el.querySelector('#erp-orig').onclick = function () { MD.openOriginalPage('deliver_erp', 'ERP发货'); };
        el.querySelector('#erp-confirm').onclick = function () {
          MD.apiCall('proErpConfirm', { pro_id: pid }).then(function (r) {
            unwrap(r);
            MD.toast('已提交ERP发货确认');
            load();
          }).catch(function (e) { MD.toast(e.message); });
        };
        el.querySelectorAll('.sku-save').forEach(function (btn) {
          btn.onclick = function () {
            var idx = Number(btn.getAttribute('data-idx'));
            var item = skus[idx];
            var val = el.querySelector('.sku-inp[data-idx="' + idx + '"]').value.trim();
            MD.apiCall('batchUpdateRewardSkuRelation', {
              pro_id: pid,
              list: [{ id: item.id, reward_id: item.reward_id, sku_code: val }],
            }).then(function (r) {
              unwrap(r);
              MD.toast('SKU编码已保存');
            }).catch(function (e) { MD.toast(e.message); });
          };
        });
      }).catch(function (err) {
        el.innerHTML = errorCardHtml('deliver_erp', 'ERP配置加载失败', err.message);
        bindErrorActions(el, 'deliver_erp', 'ERP发货', load);
      });
    }
    load();
  };

  // ================= 5. 售后管理（退款统计/列表/详情/同意或驳回审批写操作） =================
  MD.Pages.after_sale = function (el) {
    if (!needProjectGuard(el)) return;
    var pid = MD.getProId();
    var state = { page: 1, refundStatus: 0, refundType: 0 };

    function load() {
      el.innerHTML =
        '<div class="seg-tabs">' +
          [['0', '全部售后'], ['1', '待审核'], ['2', '已同意'], ['3', '已拒绝']].map(function (t) {
            return '<button class="seg-btn ' + (String(state.refundStatus) === t[0] ? 'active' : '') + '" data-st="' + t[0] + '">' + t[1] + '</button>';
          }).join('') +
        '</div>' +
        '<div id="as-list">' + skeletonHtml(3) + '</div>';

      el.querySelectorAll('.seg-btn').forEach(function (b) {
        b.onclick = function () {
          state.refundStatus = Number(b.getAttribute('data-st'));
          state.page = 1;
          load();
        };
      });

      var host = el.querySelector('#as-list');
      MD.apiCall('getRefundManager', {
        pro_id: pid,
        page: state.page,
        page_size: 20,
        refundStatus: state.refundStatus,
        refundType: state.refundType,
      }).then(function (r) {
        var d = unwrap(r) || {};
        var list = extractList(d);
        if (list.length === 0) {
          host.innerHTML = '<div class="empty-state"><div class="empty-icon">🛡️</div><div class="empty-title">暂无售后退款申请</div><div class="empty-desc">项目履约很顺利，当前筛选下没有待处理售后</div></div>';
          return;
        }
        host.innerHTML = list.map(function (item, idx) {
          return '<div class="list-item">' +
            '<div class="list-row">' +
              '<div style="font-weight:700;">售后 #' + MD.esc(item.refund_id || item.id) + '</div>' +
              '<span class="badge badge-amber">' + MD.esc(item.status_text || item.refund_status_text || '待处理') + '</span>' +
            '</div>' +
            '<div class="kv-grid">' +
              '<div class="kv-item"><div class="kv-k">买家</div><div class="kv-v">' + MD.esc(item.nickname || item.username || '-') + '</div></div>' +
              '<div class="kv-item"><div class="kv-k">退款金额</div><div class="kv-v" style="color:var(--red);">' + MD.esc(MD.fmtMoney(item.refund_money || item.money || 0)) + '</div></div>' +
              '<div class="kv-item"><div class="kv-k">申请原因</div><div class="kv-v">' + MD.esc(item.reason || item.refund_reason || '-') + '</div></div>' +
              '<div class="kv-item"><div class="kv-k">申请时间</div><div class="kv-v">' + MD.esc(MD.fmtTime(item.ctime || item.create_time)) + '</div></div>' +
            '</div>' +
            '<div class="btn-row" style="margin-top:10px;">' +
              '<button class="btn btn-primary btn-sm as-agree" data-idx="' + idx + '">同意退款</button>' +
              '<button class="btn btn-danger btn-sm as-refuse" data-idx="' + idx + '">驳回申请</button>' +
            '</div></div>';
        }).join('');

        host.querySelectorAll('.as-agree').forEach(function (b) {
          b.onclick = function () {
            var row = list[Number(b.getAttribute('data-idx'))];
            MD.confirmDialog('确认同意退款', '确定同意售后单 #' + (row.refund_id || row.id) + ' 的退款申请吗？', '确认同意', false).then(function (ok) {
              if (!ok) return;
              MD.apiCall('postRefundAudit', {
                pro_id: row.pro_id || pid,
                refund_id: row.refund_id || row.id,
                agree: 1,
                reason: '',
              }).then(function (res) {
                unwrap(res);
                MD.toast('已同意售后申请');
                load();
              }).catch(function (e) { MD.toast(e.message); });
            });
          };
        });

        host.querySelectorAll('.as-refuse').forEach(function (b) {
          b.onclick = function () {
            var row = list[Number(b.getAttribute('data-idx'))];
            MD.openSheet('驳回售后申请',
              '<div class="field"><label class="field-label">驳回理由（将展示给买家）</label>' +
              '<textarea id="as-reason" class="textarea" placeholder="请写明驳回依据，例如已按约定发出且签收完好..."></textarea></div>' +
              '<button class="btn btn-danger-solid btn-block" id="as-do-refuse">提交驳回</button>',
              function (body) {
                body.querySelector('#as-do-refuse').onclick = function () {
                  var reason = body.querySelector('#as-reason').value.trim();
                  if (!reason) { MD.toast('请填写驳回理由'); return; }
                  MD.apiCall('postRefundAudit', {
                    pro_id: row.pro_id || pid,
                    refund_id: row.refund_id || row.id,
                    agree: 0,
                    reason: reason,
                  }).then(function (res) {
                    unwrap(res);
                    MD.closeSheet();
                    MD.toast('已驳回该售后申请');
                    load();
                  }).catch(function (e) { MD.toast(e.message); });
                };
              }
            );
          };
        });
      }).catch(function (err) {
        host.innerHTML = errorCardHtml('after_sale', '售后列表加载失败', err.message);
        bindErrorActions(host, 'after_sale', '售后管理', load);
      });
    }
    load();
  };

  // ================= 6. 工单/异常管理（读取+创建处理记录） =================
  MD.Pages.complain = function (el) {
    if (!needProjectGuard(el)) return;
    var pid = MD.getProId();
    var status = 0;

    function load() {
      el.innerHTML =
        '<div class="seg-tabs">' +
          [['0', '全部工单'], ['1', '待处理'], ['2', '处理中'], ['3', '已完结']].map(function (t) {
            return '<button class="seg-btn ' + (String(status) === t[0] ? 'active' : '') + '" data-st="' + t[0] + '">' + t[1] + '</button>';
          }).join('') +
        '</div><div id="cmp-body">' + skeletonHtml(2) + '</div>';

      el.querySelectorAll('.seg-btn').forEach(function (b) {
        b.onclick = function () { status = Number(b.getAttribute('data-st')); load(); };
      });

      var host = el.querySelector('#cmp-body');
      MD.apiCall('getSaleAbnormal', { pro_id: pid, status: status }).then(function (r) {
        var list = extractList(unwrap(r));
        if (list.length === 0) {
          host.innerHTML = '<div class="empty-state"><div class="empty-icon">✅</div><div class="empty-title">暂无异常投诉工单</div></div>';
          return;
        }
        host.innerHTML = list.map(function (item, idx) {
          return '<div class="list-item">' +
            '<div class="list-row"><div style="font-weight:700;">工单 #' + MD.esc(item.id || item.order_id) + '</div><span class="badge badge-purple">' + MD.esc(item.status_text || '待回复') + '</span></div>' +
            '<div style="margin-top:6px;font-size:13px;color:var(--text-2);">' + MD.esc(item.content || item.reason || item.desc || '') + '</div>' +
            '<div class="btn-row" style="margin-top:10px;"><button class="btn btn-primary btn-sm cmp-reply" data-idx="' + idx + '">提交处理回复</button></div>' +
          '</div>';
        }).join('');
        host.querySelectorAll('.cmp-reply').forEach(function (b) {
          b.onclick = function () {
            var row = list[Number(b.getAttribute('data-idx'))];
            MD.openSheet('回复异常工单 #' + row.id,
              '<div class="field"><label class="field-label">商家处理说明</label><textarea id="cmp-txt" class="textarea" placeholder="填写具体处理进度或解决方案..."></textarea></div>' +
              '<button class="btn btn-primary btn-block" id="cmp-send">提交回复</button>',
              function (body) {
                body.querySelector('#cmp-send').onclick = function () {
                  var content = body.querySelector('#cmp-txt').value.trim();
                  if (!content) { MD.toast('请输入回复内容'); return; }
                  MD.apiCall('createAbnormalRecord', { id: row.id, pro_id: pid, order_id: row.order_id, content: content, proof: [] }).then(function (res) {
                    unwrap(res);
                    MD.closeSheet();
                    MD.toast('工单回复已提交');
                    load();
                  }).catch(function (e) { MD.toast(e.message); });
                };
              }
            );
          };
        });
      }).catch(function (err) {
        host.innerHTML = errorCardHtml('complain', '工单加载失败', err.message);
        bindErrorActions(host, 'complain', '工单管理', load);
      });
    }
    load();
  };

  // ================= 7. 结算管理 & 结算费率 =================
  MD.Pages.settlement = function (el) {
    if (!needProjectGuard(el)) return;
    var pid = MD.getProId();
    el.innerHTML = skeletonHtml(3);

    function load() {
      el.innerHTML = skeletonHtml(3);
      MD.apiCall('getManager', { pro_id: pid, page: 1, page_size: 30 }).then(function (r) {
        var d = unwrap(r) || {};
        var list = extractList(d);
        el.innerHTML =
          '<div class="card"><div class="card-head"><div class="card-title">项目结算单 (' + list.length + ')</div>' +
            '<button class="btn btn-soft btn-sm" id="st-rate-btn">查看结算费率</button></div>' +
            '<div class="card-sub">支持查看各期结算明细、核对并提交结算确认。</div></div>' +
          (list.length === 0
            ? '<div class="empty-state"><div class="empty-icon">💰</div><div class="empty-title">暂无结算单</div><div class="empty-desc">项目众筹成功达到结算节点后将在此生成</div></div>'
            : list.map(function (s, idx) {
                return '<div class="list-item">' +
                  '<div class="list-row"><div style="font-weight:700;">' + MD.esc(s.title || s.stage_name || ('结算批次 #' + (s.id || idx + 1))) + '</div>' +
                  '<span class="badge badge-blue">' + MD.esc(s.status_text || s.audit_status_text || '结算中') + '</span></div>' +
                  '<div class="kv-grid">' +
                    '<div class="kv-item"><div class="kv-k">应结金额</div><div class="kv-v" style="color:var(--brand-dark);">' + MD.esc(MD.fmtMoney(s.settlement_money || s.amount || s.money || 0)) + '</div></div>' +
                    '<div class="kv-item"><div class="kv-k">创建时间</div><div class="kv-v">' + MD.esc(MD.fmtTime(s.ctime || s.create_time)) + '</div></div>' +
                  '</div>' +
                  '<div class="btn-row" style="margin-top:10px;">' +
                    '<button class="btn btn-primary btn-sm st-audit" data-id="' + MD.esc(s.id || '') + '">确认结算申请</button>' +
                    '<button class="btn btn-outline btn-sm st-orig">原版凭证</button>' +
                  '</div></div>';
              }).join(''));

        el.querySelector('#st-rate-btn').onclick = function () { if (window.__mdNavigate) window.__mdNavigate('settlement_rate'); };
        el.querySelectorAll('.st-orig').forEach(function (b) { b.onclick = function () { MD.openOriginalPage('settlement', '结算管理'); }; });
        el.querySelectorAll('.st-audit').forEach(function (b) {
          b.onclick = function () {
            var sid = b.getAttribute('data-id');
            MD.confirmDialog('提交结算确认', '确定提交该笔结算单的确认申请吗？', '确认提交', false).then(function (ok) {
              if (!ok) return;
              MD.apiCall('mdAudit', { pro_id: pid, id: sid }).then(function (res) {
                unwrap(res);
                MD.toast('结算确认已提交');
                load();
              }).catch(function (e) { MD.toast(e.message); });
            });
          };
        });
      }).catch(function (err) {
        el.innerHTML = errorCardHtml('settlement', '结算管理加载失败', err.message);
        bindErrorActions(el, 'settlement', '结算管理', load);
      });
    }
    load();
  };

  MD.Pages.settlement_rate = function (el) {
    if (!needProjectGuard(el)) return;
    var pid = MD.getProId();
    el.innerHTML = skeletonHtml(2);
    function load() {
      MD.apiBatch([
        { key: 'st', method: 'getProStatus', params: { pro_id: pid } },
        { key: 'log', method: 'getRateLog', params: { pro_id: pid } },
      ]).then(function (res) {
        var map = {};
        (res || []).forEach(function (r) { map[r.key] = r; });
        var stData = (map.st && map.st.ok && map.st.data && (map.st.data.data || map.st.data)) || {};
        var logs = extractList(map.log && map.log.ok && map.log.data && (map.log.data.data || map.log.data));
        el.innerHTML =
          '<div class="card">' +
            '<div class="card-head"><div class="card-title">当前结算费率</div><span class="badge badge-mint">' + MD.esc((stData.rate || stData.service_rate || '-') + '') + '</span></div>' +
            '<div class="card-sub">' + MD.esc(stData.desc || stData.tips || '按平台服务协议约定费率执行') + '</div>' +
          '</div>' +
          '<div class="card"><div class="card-head"><div class="card-title">费率变更记录 (' + logs.length + ')</div></div>' +
            (logs.length === 0 ? '<div class="card-sub">暂无历史变更记录</div>' : logs.map(function (l) {
              return '<div style="padding:8px 0;border-bottom:1px solid var(--divider);font-size:13px;">' +
                '<div><b>' + MD.esc(l.rate || l.value || '-') + '</b> · ' + MD.esc(l.remark || l.reason || '') + '</div>' +
                '<div class="card-sub">' + MD.esc(MD.fmtTime(l.ctime || l.create_time)) + '</div>' +
              '</div>';
            }).join('')) +
          '</div>';
      }).catch(function (err) {
        el.innerHTML = errorCardHtml('settlement_rate', '结算费率加载失败', err.message);
        bindErrorActions(el, 'settlement_rate', '结算费率', load);
      });
    }
    load();
  };

  // ================= 8. 数据分析（移动端SVG折线图+核心漏斗） =================
  MD.Pages.analysis = function (el) {
    if (!needProjectGuard(el)) return;
    var pid = MD.getProId();
    var metric = 'money';
    el.innerHTML = skeletonHtml(3);

    function load() {
      el.innerHTML = skeletonHtml(3);
      MD.apiBatch([
        { key: 'stat', method: 'getAjaxDataAnalysis', params: { pro_id: pid } },
        { key: 'cp', method: 'getCpProjectAnalysis', params: { pro_id: pid } },
      ]).then(function (res) {
        var map = {};
        (res || []).forEach(function (r) { map[r.key] = r; });
        var stat = (map.stat && map.stat.ok && map.stat.data && (map.stat.data.data || map.stat.data)) || {};
        var cp = (map.cp && map.cp.ok && map.cp.data && (map.cp.data.data || map.cp.data)) || {};
        var merged = Object.assign({}, stat, cp);
        var trendRaw = extractList(merged.trend || merged.daily || merged.chart_list || merged.list || []);

        function renderView() {
          var points = trendRaw.map(function (row, idx) {
            var lbl = row.date || row.day || row.time || ('D' + (idx + 1));
            var val = metric === 'money'
              ? (row.money || row.backer_money || row.amount || 0)
              : (metric === 'backers' ? (row.backer_count || row.order_count || row.users || 0) : (row.pv || row.uv || row.views || 0));
            return { label: String(lbl), value: Number(val) || 0 };
          });
          el.innerHTML =
            '<div class="kpi-grid">' +
              '<div class="kpi-box"><div class="kpi-label">累计浏览(PV)</div><div class="kpi-val">' + MD.esc(MD.fmtInt(merged.pv || merged.view_count || 0)) + '</div></div>' +
              '<div class="kpi-box"><div class="kpi-label">访客数(UV)</div><div class="kpi-val">' + MD.esc(MD.fmtInt(merged.uv || merged.visitor_count || 0)) + '</div></div>' +
              '<div class="kpi-box"><div class="kpi-label">累计筹款</div><div class="kpi-val" style="color:var(--brand-dark);">' + MD.esc(MD.fmtMoney(merged.backer_money || merged.total_money || 0)) + '</div></div>' +
              '<div class="kpi-box"><div class="kpi-label">下单转化率</div><div class="kpi-val">' + MD.esc(merged.conversion_rate || merged.pay_rate || '-') + '</div></div>' +
            '</div>' +
            '<div class="card">' +
              '<div class="card-head"><div class="card-title">趋势分析图</div></div>' +
              '<div class="seg-tabs">' +
                [['money', '筹款趋势'], ['backers', '支持人数'], ['views', '访问流量']].map(function (m) {
                  return '<button class="seg-btn ' + (metric === m[0] ? 'active' : '') + '" data-m="' + m[0] + '">' + m[1] + '</button>';
                }).join('') +
              '</div>' +
              MD.renderLineChart(points, { color: metric === 'money' ? '#00C4A1' : (metric === 'backers' ? '#2563EB' : '#F59E0B') }) +
            '</div>';
          el.querySelectorAll('[data-m]').forEach(function (b) {
            b.onclick = function () { metric = b.getAttribute('data-m'); renderView(); };
          });
        }
        renderView();
      }).catch(function (err) {
        el.innerHTML = errorCardHtml('analysis', '数据分析加载失败', err.message);
        bindErrorActions(el, 'analysis', '数据分析', load);
      });
    }
    load();
  };

  // ================= 9. 项目更新列表 & 全新移动端图文富文本编辑器 =================
  MD.Pages.update_list = function (el) {
    if (!needProjectGuard(el)) return;
    var pid = MD.getProId();
    var listType = 1; // 1已发布 2草稿箱 3待发布

    function load() {
      el.innerHTML =
        '<div class="card"><div class="list-row" style="align-items:center;">' +
          '<div><div class="card-title">项目更新管理</div><div class="card-sub">支持草稿编辑、撤回、复审与移动端图文发布</div></div>' +
          '<button class="btn btn-primary btn-sm" id="upd-new">+ 写更新</button>' +
        '</div></div>' +
        '<div class="seg-tabs">' +
          [[1, '已发布/全部'], [2, '草稿箱'], [3, '定时/待发布']].map(function (t) {
            return '<button class="seg-btn ' + (listType === t[0] ? 'active' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>';
          }).join('') +
        '</div><div id="upd-body">' + skeletonHtml(3) + '</div>';

      el.querySelector('#upd-new').onclick = function () {
        if (window.__mdNavigate) window.__mdNavigate('release_update', {});
      };
      el.querySelectorAll('.seg-btn').forEach(function (b) {
        b.onclick = function () { listType = Number(b.getAttribute('data-t')); load(); };
      });

      var host = el.querySelector('#upd-body');
      MD.apiCall('getCpUpdateList', { pro_id: pid, list_type: listType, page: 1, page_size: 30 }).then(function (r) {
        var list = extractList(unwrap(r));
        if (list.length === 0) {
          host.innerHTML = '<div class="empty-state"><div class="empty-icon">📝</div><div class="empty-title">当前分类暂无更新</div><button class="btn btn-primary btn-sm" id="upd-empty-new">立即撰写一条更新</button></div>';
          host.querySelector('#upd-empty-new').onclick = function () { if (window.__mdNavigate) window.__mdNavigate('release_update', {}); };
          return;
        }
        host.innerHTML = list.map(function (u, idx) {
          var uid = u.id || u.update_id || '';
          return '<div class="list-item">' +
            '<div class="list-row"><div style="font-weight:700;font-size:14.5px;flex:1;">' + MD.esc(u.title || '无标题更新') + '</div>' +
            '<span class="badge badge-mint">' + MD.esc(u.status_text || (listType === 2 ? '草稿' : '已发布')) + '</span></div>' +
            '<div class="card-sub" style="margin-top:6px;">' + MD.esc(MD.fmtTime(u.release_time || u.ctime || u.create_time)) + '</div>' +
            '<div class="btn-row" style="margin-top:10px;">' +
              '<button class="btn btn-soft btn-sm upd-edit" data-idx="' + idx + '">编辑</button>' +
              (listType === 3 ? '<button class="btn btn-outline btn-sm upd-cancel" data-id="' + MD.esc(uid) + '">取消发布</button>' : '') +
              '<button class="btn btn-danger btn-sm upd-del" data-id="' + MD.esc(uid) + '">删除</button>' +
            '</div></div>';
        }).join('');

        host.querySelectorAll('.upd-edit').forEach(function (b) {
          b.onclick = function () {
            var item = list[Number(b.getAttribute('data-idx'))];
            if (window.__mdNavigate) window.__mdNavigate('release_update', { draft: item });
          };
        });
        host.querySelectorAll('.upd-cancel').forEach(function (b) {
          b.onclick = function () {
            MD.apiCall('cancelReleaseUpdate', { pro_id: pid, update_id: b.getAttribute('data-id') }).then(function (res) {
              unwrap(res);
              MD.toast('已取消定时发布');
              load();
            }).catch(function (e) { MD.toast(e.message); });
          };
        });
        host.querySelectorAll('.upd-del').forEach(function (b) {
          b.onclick = function () {
            var uid = b.getAttribute('data-id');
            MD.confirmDialog('删除项目更新', '确定要删除这条更新记录吗？删除后无法恢复。', '确认删除', true).then(function (ok) {
              if (!ok) return;
              MD.apiCall('deleteProjectUpdate', { pro_id: pid, update_id: uid, id: uid }).then(function (res) {
                unwrap(res);
                MD.toast('已删除');
                load();
              }).catch(function (e) { MD.toast(e.message); });
            });
          };
        });
      }).catch(function (err) {
        host.innerHTML = errorCardHtml('update_list', '更新列表加载失败', err.message);
        bindErrorActions(host, 'update_list', '项目更新', load);
      });
    }
    load();
  };

  MD.Pages.release_update = function (el, params) {
    if (!needProjectGuard(el)) return;
    var pid = MD.getProId();
    var draft = (params && params.draft) || {};
    var previewMode = false;

    el.innerHTML =
      '<div class="card">' +
        '<div class="card-head"><div class="card-title">✍️ 撰写项目更新</div>' +
          '<button class="btn btn-outline btn-sm" id="ru-preview-toggle">预览效果</button></div>' +
        '<div class="field"><label class="field-label">更新标题</label>' +
          '<input id="ru-title" class="input" value="' + MD.esc(draft.title || '') + '" placeholder="例如：打样实物图公布与发货排期说明"/></div>' +
        '<div class="field"><label class="field-label">正文内容（支持图文混排）</label>' +
          '<div class="rte-toolbar">' +
            '<button type="button" class="rte-btn" data-cmd="bold"><b>B 加粗</b></button>' +
            '<button type="button" class="rte-btn" data-cmd="h3">小标题</button>' +
            '<button type="button" class="rte-btn" data-cmd="quote">引用块</button>' +
            '<button type="button" class="rte-btn" data-cmd="hr">分割线</button>' +
            '<button type="button" class="rte-btn" id="ru-insert-img">🖼️ 插图</button>' +
          '</div>' +
          '<div id="ru-editor" class="rte-editor" contenteditable="true">' + (draft.content || '<p>各位支持者大家好：</p><p><br/></p>') + '</div>' +
          '<div id="ru-preview" class="rte-editor" style="display:none;background:var(--surface-muted);"></div>' +
        '</div>' +
        '<div class="field"><label class="field-label">发布方式</label>' +
          '<select id="ru-mode" class="select">' +
            '<option value="now">立即发布</option>' +
            '<option value="schedule">定时发布（填写下方时间）</option>' +
          '</select></div>' +
        '<div class="field" id="ru-time-wrap" style="display:none;"><label class="field-label">定时发布时间 (YYYY-MM-DD HH:mm:ss)</label>' +
          '<input id="ru-time" class="input" placeholder="2027-01-10 18:00:00"/></div>' +
        '<div class="btn-row">' +
          '<button class="btn btn-outline" style="flex:1;" id="ru-save-draft">保存草稿</button>' +
          '<button class="btn btn-primary" style="flex:1;" id="ru-publish">正式发布</button>' +
        '</div>' +
      '</div>';

    var editor = el.querySelector('#ru-editor');
    var preview = el.querySelector('#ru-preview');

    el.querySelectorAll('.rte-btn[data-cmd]').forEach(function (btn) {
      btn.onclick = function () {
        editor.focus();
        var cmd = btn.getAttribute('data-cmd');
        if (cmd === 'bold') document.execCommand('bold');
        else if (cmd === 'h3') document.execCommand('formatBlock', false, 'h3');
        else if (cmd === 'quote') document.execCommand('formatBlock', false, 'blockquote');
        else if (cmd === 'hr') document.execCommand('insertHorizontalRule');
      };
    });

    el.querySelector('#ru-insert-img').onclick = function () {
      MD.invokeNative('pickFiles', { accept: 'image/*', multiple: true }).then(function (res) {
        if (!res || res.cancelled || !res.files || res.files.length === 0) return;
        res.files.forEach(function (f) {
          var src = 'data:' + (f.mimeType || 'image/jpeg') + ';base64,' + f.base64;
          editor.focus();
          document.execCommand('insertHTML', false, '<p><img src="' + src + '" alt="插图"/></p>');
        });
        MD.toast('已插入 ' + res.files.length + ' 张图片');
      }).catch(function (e) { MD.toast(e.message); });
    };

    el.querySelector('#ru-preview-toggle').onclick = function () {
      previewMode = !previewMode;
      preview.innerHTML = '<h3>' + MD.esc(el.querySelector('#ru-title').value) + '</h3>' + editor.innerHTML;
      editor.style.display = previewMode ? 'none' : 'block';
      preview.style.display = previewMode ? 'block' : 'none';
      el.querySelector('#ru-preview-toggle').textContent = previewMode ? '返回编辑' : '预览效果';
    };

    el.querySelector('#ru-mode').onchange = function (ev) {
      el.querySelector('#ru-time-wrap').style.display = ev.target.value === 'schedule' ? 'block' : 'none';
    };

    function submitUpdate(isDraft) {
      var title = el.querySelector('#ru-title').value.trim();
      var content = editor.innerHTML.trim();
      if (!title) { MD.toast('请填写更新标题'); return; }
      if (!content || content === '<br>') { MD.toast('请填写更新正文'); return; }
      var isNow = el.querySelector('#ru-mode').value === 'now' ? 1 : 0;
      var payload = {
        pro_id: pid,
        update_id: draft.id || draft.update_id || '',
        title: title,
        content: content,
        is_draft: isDraft ? 1 : 0,
        is_now_relase: isDraft ? 0 : isNow,
        release_time: isNow ? '' : el.querySelector('#ru-time').value.trim(),
      };
      var fn = isDraft ? 'saveProjectUpdate' : 'releaseProjectUpdate';
      MD.toast(isDraft ? '正在保存草稿...' : '正在提交发布...');
      MD.apiCall(fn, payload).then(function (r) {
        unwrap(r);
        MD.toast(isDraft ? '草稿保存成功' : '项目更新发布成功！');
        if (window.__mdNavigate) window.__mdNavigate('update_list');
      }).catch(function (e) { MD.toast('提交失败: ' + e.message); });
    }

    el.querySelector('#ru-save-draft').onclick = function () { submitUpdate(true); };
    el.querySelector('#ru-publish').onclick = function () {
      MD.confirmDialog('确认发布更新', '发布后将推送给项目支持者，确认立即提交吗？', '确认发布', false).then(function (ok) {
        if (ok) submitUpdate(false);
      });
    };
  };

  // ================= 10. 常见问题（增删改全读写） =================
  MD.Pages.question = function (el) {
    if (!needProjectGuard(el)) return;
    var pid = MD.getProId();

    function openQuestionForm(existing) {
      MD.openSheet(existing ? '编辑常见问题' : '新增常见问题',
        '<div class="field"><label class="field-label">问题标题</label><input id="qa-q" class="input" value="' + MD.esc(existing ? (existing.question || existing.title) : '') + '" placeholder="例如：什么时候开始发货？"/></div>' +
        '<div class="field"><label class="field-label">官方回复内容</label><textarea id="qa-a" class="textarea" placeholder="清晰解答支持者疑问...">' + MD.esc(existing ? (existing.answer || existing.content) : '') + '</textarea></div>' +
        '<button class="btn btn-primary btn-block" id="qa-save">保存问答</button>',
        function (body) {
          body.querySelector('#qa-save').onclick = function () {
            var q = body.querySelector('#qa-q').value.trim();
            var a = body.querySelector('#qa-a').value.trim();
            if (!q || !a) { MD.toast('请填写完整的问题与回答'); return; }
            var fn = existing ? 'updateCommonQuestion' : 'addCommonQuestion';
            var payload = { pro_id: pid, question: q, answer: a };
            if (existing) payload.id = existing.id;
            MD.apiCall(fn, payload).then(function (r) {
              unwrap(r);
              MD.closeSheet();
              MD.toast('保存成功');
              load();
            }).catch(function (e) { MD.toast(e.message); });
          };
        }
      );
    }

    function load() {
      el.innerHTML = '<div class="card"><div class="list-row" style="align-items:center;"><div class="card-title">项目常见问题</div>' +
        '<button class="btn btn-primary btn-sm" id="qa-add">+ 新增问答</button></div></div><div id="qa-list">' + skeletonHtml(2) + '</div>';
      el.querySelector('#qa-add').onclick = function () { openQuestionForm(null); };
      var host = el.querySelector('#qa-list');
      MD.apiCall('getQuestionList', { pro_id: pid, page: 1, page_size: 50 }).then(function (r) {
        var list = extractList(unwrap(r));
        if (list.length === 0) {
          host.innerHTML = '<div class="empty-state"><div class="empty-icon">❓</div><div class="empty-title">暂无常见问题</div><div class="empty-desc">添加高频问答可显著降低客服咨询压力</div></div>';
          return;
        }
        host.innerHTML = list.map(function (item, idx) {
          return '<div class="list-item">' +
            '<div style="font-weight:700;">Q: ' + MD.esc(item.question || item.title) + '</div>' +
            '<div style="margin-top:6px;font-size:13px;color:var(--text-2);line-height:1.55;">A: ' + MD.esc(item.answer || item.content) + '</div>' +
            '<div class="btn-row" style="margin-top:10px;">' +
              '<button class="btn btn-soft btn-sm qa-edit" data-idx="' + idx + '">编辑</button>' +
              '<button class="btn btn-danger btn-sm qa-del" data-id="' + MD.esc(item.id) + '">删除</button>' +
            '</div></div>';
        }).join('');
        host.querySelectorAll('.qa-edit').forEach(function (b) {
          b.onclick = function () { openQuestionForm(list[Number(b.getAttribute('data-idx'))]); };
        });
        host.querySelectorAll('.qa-del').forEach(function (b) {
          b.onclick = function () {
            var qid = b.getAttribute('data-id');
            MD.confirmDialog('删除问答', '确定删除这条常见问题吗？', '删除', true).then(function (ok) {
              if (!ok) return;
              MD.apiCall('delCommonQuestion', { pro_id: pid, id: qid }).then(function (res) {
                unwrap(res);
                MD.toast('已删除');
                load();
              }).catch(function (e) { MD.toast(e.message); });
            });
          };
        });
      }).catch(function (err) {
        host.innerHTML = errorCardHtml('question', '常见问题加载失败', err.message);
        bindErrorActions(host, 'question', '常见问题', load);
      });
    }
    load();
  };

  // ================= 11. 宣传链接 & 达人推广链接 =================
  MD.Pages.link = function (el) {
    if (!needProjectGuard(el)) return;
    var pid = MD.getProId();
    el.innerHTML = skeletonHtml(2);
    function load() {
      MD.apiBatch([
        { key: 'pub', method: 'getProPublicityLink', params: { pro_id: pid } },
        { key: 'kol', method: 'getPublicityKolList', params: { pro_id: pid, page: 1, page_size: 30 } },
      ]).then(function (res) {
        var map = {};
        (res || []).forEach(function (r) { map[r.key] = r; });
        var pub = (map.pub && map.pub.ok && map.pub.data && (map.pub.data.data || map.pub.data)) || {};
        var kols = extractList(map.kol && map.kol.ok && map.kol.data && (map.kol.data.data || map.kol.data));
        var mainUrl = pub.url || pub.short_url || ('https://zhongchou.modian.com/item/' + pid + '.html');
        el.innerHTML =
          '<div class="card">' +
            '<div class="card-head"><div class="card-title">项目官方宣传链接</div></div>' +
            '<div style="padding:10px;background:var(--surface-muted);border-radius:10px;font-size:12.5px;word-break:break-all;margin-bottom:10px;">' + MD.esc(mainUrl) + '</div>' +
            '<div class="btn-row">' +
              '<button class="btn btn-primary btn-sm" id="lk-copy">一键复制链接</button>' +
              '<button class="btn btn-soft btn-sm" id="lk-new-kol">+ 新建达人专属链接</button>' +
            '</div>' +
          '</div>' +
          '<div class="card"><div class="card-head"><div class="card-title">达人推广渠道 (' + kols.length + ')</div></div>' +
            (kols.length === 0 ? '<div class="card-sub">尚未创建达人推广监测链接</div>' : kols.map(function (k) {
              var kurl = k.url || k.short_url || k.link || '';
              return '<div class="list-item" style="box-shadow:none;">' +
                '<div class="list-row"><div style="font-weight:700;">' + MD.esc(k.kol_name || k.name || k.channel || '推广渠道') + '</div><span class="badge badge-mint">转化 ' + MD.esc(MD.fmtMoney(k.money || k.order_money || 0)) + '</span></div>' +
                '<div class="card-sub" style="margin:4px 0 8px;word-break:break-all;">' + MD.esc(kurl) + '</div>' +
                (kurl ? '<button class="btn btn-outline btn-sm lk-copy-item" data-u="' + MD.esc(kurl) + '">复制渠道链</button>' : '') +
              '</div>';
            }).join('')) +
          '</div>';
        el.querySelector('#lk-copy').onclick = function () { MD.invokeNative('copyText', { text: mainUrl }); };
        el.querySelectorAll('.lk-copy-item').forEach(function (b) {
          b.onclick = function () { MD.invokeNative('copyText', { text: b.getAttribute('data-u') }); };
        });
        el.querySelector('#lk-new-kol').onclick = function () {
          MD.openSheet('创建达人推广监测链接',
            '<div class="field"><label class="field-label">达人/渠道名称</label><input id="kol-name" class="input" placeholder="例如：B站UP主某老师"/></div>' +
            '<div class="field"><label class="field-label">备注说明（选填）</label><input id="kol-note" class="input" placeholder="投放批次或平台说明"/></div>' +
            '<button class="btn btn-primary btn-block" id="kol-create">生成推广链接</button>',
            function (body) {
              body.querySelector('#kol-create').onclick = function () {
                var name = body.querySelector('#kol-name').value.trim();
                if (!name) { MD.toast('请填写渠道名称'); return; }
                MD.apiCall('createKolPublicityLink', { pro_id: pid, kol_name: name, name: name, remark: body.querySelector('#kol-note').value.trim() }).then(function (r) {
                  unwrap(r);
                  MD.closeSheet();
                  MD.toast('达人链接创建成功');
                  load();
                }).catch(function (e) { MD.toast(e.message); });
              };
            }
          );
        };
      }).catch(function (err) {
        el.innerHTML = errorCardHtml('link', '宣传链接加载失败', err.message);
        bindErrorActions(el, 'link', '宣传链接', load);
      });
    }
    load();
  };

  MD.Pages.kollist = MD.Pages.link;
  MD.CoreHelpers = { unwrap: unwrap, extractList: extractList, skeletonHtml: skeletonHtml, errorCardHtml: errorCardHtml, bindErrorActions: bindErrorActions, needProjectGuard: needProjectGuard };
})(typeof window !== 'undefined' ? window : globalThis);
