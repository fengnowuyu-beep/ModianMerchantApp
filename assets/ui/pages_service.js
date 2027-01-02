/* 摩点·听枫商家版 v2.0 - 在线客服全系 & 通用跨域子站结构化读写引擎
 * 覆盖：在线客服(RongIM三层手机聊天室)、聊天记录、智能客服、客服管理、站内通知、客户分组
 */
(function (root) {
  'use strict';

  var MD = (root || window).MD;
  if (!MD) return;

  var QUICK_REPLIES = [
    '您好！感谢支持我们的项目，请问有什么可以帮您？',
    '您的订单我们已记录核实，目前正在按批次安排打包发货中，请耐心等待物流更新~',
    '修改收货地址请在摩点订单详情页直接提交，或把新地址（姓名+电话+详细地址）发给我登记。',
    '如有漏发或运输破损，麻烦拍一张快递面单+包裹内件照片发给我，我们第一时间为您安排补发！',
  ];

  // ================= 1. 在线客服（全新手机三层聊天室：会话列表 ⇄ 气泡对话 ⇄ 买家订单） =================
  MD.Pages.rongim = function (el) {
    var pane = 'list'; // list | chat | orders
    var searchKw = '';
    var snap = MD.Store.imSnapshot || null;
    var unsub = null;

    // 唤醒并保活后台 RongIM 引擎
    MD.invokeNative('ensureImEngine', {}).then(function () {
      refreshSnapshot();
    });

    function refreshSnapshot() {
      MD.invokeEngine('im', 'im.snapshot', {}).then(function (data) {
        if (data) {
          snap = data;
          MD.Store.imSnapshot = data;
          if (typeof data.totalUnread === 'number') {
            MD.Store.unreadIm = data.totalUnread;
            if (window.__mdUpdateBadge) window.__mdUpdateBadge();
          }
          render();
        }
      }).catch(function () {
        render();
      });
    }

    function render() {
      if (!el.isConnected) {
        if (unsub) { unsub(); unsub = null; }
        return;
      }

      if (!snap || !snap.ready) {
        el.innerHTML =
          '<div style="padding:14px;">' +
            '<div class="card"><div class="card-head"><div class="card-title">正在连接在线客服引擎...</div>' +
              '<button class="btn btn-soft btn-sm" id="im-retry">重试连接</button></div>' +
              '<div class="card-sub">后台客服引擎正在建立融云实时长连接并同步会话列表，首次打开约需2~4秒。</div>' +
              '<div style="margin-top:12px;"><div class="skeleton"></div><div class="skeleton" style="width:70%"></div></div>' +
              '<div class="btn-row" style="margin-top:12px;">' +
                '<button class="btn btn-outline btn-sm" id="im-hatch">原版客服安全舱</button>' +
              '</div></div>' +
          '</div>';
        el.querySelector('#im-retry').onclick = refreshSnapshot;
        el.querySelector('#im-hatch').onclick = function () { MD.openOriginalPage('rongim', '在线客服', 'im'); };
        return;
      }

      if (pane === 'list') {
        renderListPane();
      } else if (pane === 'chat') {
        renderChatPane();
      } else {
        renderOrdersPane();
      }
    }

    function renderListPane() {
      var friends = (snap.friends || []).filter(function (f) {
        if (!searchKw) return true;
        var q = searchKw.toLowerCase();
        return String(f.nickname || '').toLowerCase().indexOf(q) !== -1 ||
          String(f.lastText || '').toLowerCase().indexOf(q) !== -1;
      });
      el.innerHTML =
        '<div class="im-shell">' +
          '<div class="im-topbar">' +
            '<div style="font-weight:700;font-size:15px;">买家会话 (' + (snap.friends || []).length + ')</div>' +
            '<div class="btn-row">' +
              '<button class="btn btn-soft btn-sm" id="im-sync">同步</button>' +
              '<button class="btn btn-outline btn-sm" id="im-orig">原版</button>' +
            '</div>' +
          '</div>' +
          '<div style="padding:10px 12px 0;">' +
            '<div class="search-input-wrap"><span class="search-icon">' + MD.Icons.search + '</span>' +
            '<input id="im-kw" class="input" value="' + MD.esc(searchKw) + '" placeholder="搜索买家昵称或消息关键字..."/></div>' +
          '</div>' +
          '<div class="im-list">' +
            (friends.length === 0
              ? '<div class="empty-state"><div class="empty-icon">💬</div><div class="empty-title">暂无买家会话</div><div class="empty-desc">有新咨询时将在此实时弹出并响起未读角标</div></div>'
              : friends.map(function (f) {
                  return '<div class="im-friend" data-idx="' + f.index + '" data-tid="' + MD.esc(f.targetId) + '">' +
                    '<div class="im-avatar">' + (f.avatar ? '<img src="' + MD.esc(f.avatar) + '" alt=""/>' : MD.esc((f.nickname || '买').slice(0, 1))) + '</div>' +
                    '<div style="flex:1;min-width:0;">' +
                      '<div class="list-row" style="align-items:center;">' +
                        '<div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + MD.esc(f.nickname) + '</div>' +
                        '<span class="card-sub">' + MD.esc(f.sentTime ? MD.fmtTime(f.sentTime).slice(5) : '') + '</span>' +
                      '</div>' +
                      '<div class="list-row" style="align-items:center;margin-top:3px;">' +
                        '<div class="card-sub" style="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + MD.esc(f.lastText || '点击进入对话') + '</div>' +
                        (f.unread > 0 ? '<span class="badge badge-red">' + (f.unread > 99 ? '99+' : f.unread) + '</span>' : '') +
                      '</div>' +
                    '</div>' +
                  '</div>';
                }).join('')) +
          '</div>' +
        '</div>';

      el.querySelector('#im-sync').onclick = refreshSnapshot;
      el.querySelector('#im-orig').onclick = function () { MD.openOriginalPage('rongim', '在线客服', 'im'); };
      el.querySelector('#im-kw').oninput = function (e) {
        searchKw = e.target.value;
        renderListPane();
      };
      el.querySelectorAll('.im-friend').forEach(function (node) {
        node.onclick = function () {
          var idx = Number(node.getAttribute('data-idx'));
          var tid = node.getAttribute('data-tid');
          pane = 'chat';
          MD.invokeEngine('im', 'im.selectConversation', { index: idx, targetId: tid }).then(function (r) {
            if (r && r.snapshot) snap = r.snapshot;
            render();
          }).catch(function (e) { MD.toast(e.message); });
        };
      });
    }

    function renderChatPane() {
      var msgs = snap.messages || [];
      var orderCount = (snap.orderTotalZhongchou || 0) + (snap.orderTotalMall || 0);
      el.innerHTML =
        '<div class="im-shell">' +
          '<div class="im-topbar">' +
            '<button class="btn btn-outline btn-sm" id="im-back-list">← 会话</button>' +
            '<div style="flex:1;text-align:center;font-weight:700;font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + MD.esc(snap.targetName || '买家对话') + '</div>' +
            '<button class="btn btn-soft btn-sm" id="im-open-orders">订单' + (orderCount > 0 ? ('(' + orderCount + ')') : '') + '</button>' +
          '</div>' +
          '<div class="im-messages" id="im-msg-scroll">' +
            '<div style="text-align:center;"><button class="btn btn-outline btn-sm" id="im-load-more">加载更早消息</button></div>' +
            (msgs.length === 0
              ? '<div class="card-sub" style="text-align:center;padding:30px 0;">暂无聊天记录</div>'
              : msgs.map(function (m) {
                  var body = m.imageUrl
                    ? '<img src="' + MD.esc(m.imageUrl) + '" alt="图片"/>'
                    : MD.esc(m.text || '[' + m.type + ']');
                  return '<div class="msg-row ' + (m.isSelf ? 'self' : 'peer') + '">' +
                    '<div class="msg-bubble">' + body + '</div>' +
                    (m.sentTime ? '<div class="msg-time">' + MD.esc(MD.fmtTime(m.sentTime).slice(5)) + '</div>' : '') +
                  '</div>';
                }).join('')) +
          '</div>' +
          '<div class="im-composer">' +
            '<div class="btn-row" style="gap:6px;">' +
              '<button class="btn btn-outline btn-sm" id="im-quick-btn">⚡ 快捷回复</button>' +
              '<button class="btn btn-outline btn-sm" id="im-img-btn">🖼️ 发图片</button>' +
              '<button class="btn btn-outline btn-sm" id="im-card-btn">📦 发项目卡</button>' +
            '</div>' +
            '<div class="im-compose-row">' +
              '<textarea id="im-input" rows="1" placeholder="输入回复内容..."></textarea>' +
              '<button class="btn btn-primary btn-sm" id="im-send" style="height:38px;padding:0 16px;">发送</button>' +
            '</div>' +
          '</div>' +
        '</div>';

      var sc = el.querySelector('#im-msg-scroll');
      if (sc) sc.scrollTop = sc.scrollHeight;

      el.querySelector('#im-back-list').onclick = function () { pane = 'list'; render(); };
      el.querySelector('#im-open-orders').onclick = function () { pane = 'orders'; render(); };
      el.querySelector('#im-load-more').onclick = function () {
        MD.invokeEngine('im', 'im.loadMoreHistory', {}).then(function (r) {
          if (r && r.snapshot) snap = r.snapshot;
          render();
        });
      };
      el.querySelector('#im-quick-btn').onclick = function () {
        MD.openSheet('选择快捷回复话术',
          QUICK_REPLIES.map(function (q, i) {
            return '<div class="list-item qr-item" data-i="' + i + '" style="cursor:pointer;font-size:13.5px;">' + MD.esc(q) + '</div>';
          }).join(''),
          function (body) {
            body.querySelectorAll('.qr-item').forEach(function (n) {
              n.onclick = function () {
                var txt = QUICK_REPLIES[Number(n.getAttribute('data-i'))];
                MD.closeSheet();
                var inp = el.querySelector('#im-input');
                if (inp) { inp.value = txt; inp.focus(); }
              };
            });
          }
        );
      };
      el.querySelector('#im-img-btn').onclick = function () {
        MD.invokeNative('pickFiles', { accept: 'image/*', multiple: false }).then(function (res) {
          if (!res || res.cancelled || !res.files || res.files.length === 0) return;
          var f = res.files[0];
          MD.toast('正在发送图片...');
          return MD.invokeEngine('im', 'im.sendImage', f);
        }).then(function (r) {
          if (r && r.snapshot) { snap = r.snapshot; render(); }
        }).catch(function (e) { MD.toast(e.message); });
      };
      el.querySelector('#im-card-btn').onclick = function () {
        var pid = MD.getProId();
        var defaultUrl = pid ? ('https://zhongchou.modian.com/item/' + pid + '.html') : '';
        MD.openSheet('发送项目或商品卡片',
          '<div class="field"><label class="field-label">卡片类型</label><select id="ic-kind" class="select"><option value="zhongchou">众筹项目卡片</option><option value="mall">小店商品卡片</option></select></div>' +
          '<div class="field"><label class="field-label">链接地址</label><input id="ic-url" class="input" value="' + MD.esc(defaultUrl) + '" placeholder="https://zhongchou.modian.com/item/..."/></div>' +
          '<button class="btn btn-primary btn-block" id="ic-go">发送卡片</button>',
          function (body) {
            body.querySelector('#ic-go').onclick = function () {
              var u = body.querySelector('#ic-url').value.trim();
              if (!u) { MD.toast('请填写链接'); return; }
              MD.closeSheet();
              MD.invokeEngine('im', 'im.sendCard', { kind: body.querySelector('#ic-kind').value, url: u }).then(function (r) {
                if (r && r.snapshot) snap = r.snapshot;
                render();
              }).catch(function (e) { MD.toast(e.message); });
            };
          }
        );
      };
      el.querySelector('#im-send').onclick = function () {
        var inp = el.querySelector('#im-input');
        var text = inp ? inp.value.trim() : '';
        if (!text) return;
        inp.value = '';
        MD.invokeEngine('im', 'im.sendText', { text: text }).then(function (r) {
          if (r && r.snapshot) snap = r.snapshot;
          render();
        }).catch(function (e) { MD.toast('发送失败: ' + e.message); });
      };
    }

    function renderOrdersPane() {
      var orders = snap.orders || [];
      el.innerHTML =
        '<div class="im-shell">' +
          '<div class="im-topbar">' +
            '<button class="btn btn-outline btn-sm" id="im-back-chat">← 返回对话</button>' +
            '<div style="font-weight:700;">买家关联订单</div>' +
            '<span style="width:48px;"></span>' +
          '</div>' +
          '<div style="padding:10px 12px 0;">' +
            '<div class="seg-tabs">' +
              '<button class="seg-btn ' + (snap.orderType !== 2 ? 'active' : '') + '" data-ot="1">众筹订单(' + (snap.orderTotalZhongchou || 0) + ')</button>' +
              '<button class="seg-btn ' + (snap.orderType === 2 ? 'active' : '') + '" data-ot="2">店铺订单(' + (snap.orderTotalMall || 0) + ')</button>' +
            '</div>' +
          '</div>' +
          '<div class="im-list">' +
            (orders.length === 0
              ? '<div class="empty-state"><div class="empty-icon">📦</div><div class="empty-title">该买家暂无关联订单</div></div>'
              : orders.map(function (o) {
                  return '<div class="list-item">' +
                    '<div class="list-row"><div style="font-weight:700;">' + MD.esc(o.pro_name || o.title || o.goods_name || '订单') + '</div>' +
                    '<span class="badge badge-mint">' + MD.esc(o.status_text || o.status || '') + '</span></div>' +
                    '<div class="card-sub" style="margin-top:4px;">单号: ' + MD.esc(o.out_trade_no || o.order_id || o.id || '-') + ' · 金额: ' + MD.esc(o.money || o.pay_money || '-') + '</div>' +
                  '</div>';
                }).join('')) +
          '</div>' +
        '</div>';

      el.querySelector('#im-back-chat').onclick = function () { pane = 'chat'; render(); };
      el.querySelectorAll('[data-ot]').forEach(function (b) {
        b.onclick = function () {
          MD.invokeEngine('im', 'im.switchOrderType', { orderType: Number(b.getAttribute('data-ot')) }).then(function (r) {
            if (r && r.snapshot) snap = r.snapshot;
            render();
          });
        };
      });
    }

    // 注册实时消息监听 & 物理返回键二级联动
    unsub = MD.onEvent('im.update', function (newSnap) {
      snap = newSnap;
      MD.Store.imSnapshot = newSnap;
      if (MD.Store.activePage === 'rongim') render();
    });

    window.__mdImHandleBack = function () {
      if (MD.Store.activePage !== 'rongim') return false;
      if (pane === 'orders') { pane = 'chat'; render(); return true; }
      if (pane === 'chat') { pane = 'list'; render(); return true; }
      return false;
    };

    render();
  };

  // ================= 2. 站内通知（原生结构化列表，兼支持跳子站详情） =================
  MD.Pages.messages = function (el) {
    el.innerHTML = MD.CoreHelpers.skeletonHtml(3);
    function load() {
      MD.apiCall('getPCMessageList', { page: 1, page_size: 40 }).then(function (r) {
        var list = MD.CoreHelpers.extractList(MD.CoreHelpers.unwrap(r));
        el.innerHTML =
          '<div class="card"><div class="list-row" style="align-items:center;"><div class="card-title">站内通知中心 (' + list.length + ')</div>' +
            '<button class="btn btn-outline btn-sm" id="msg-orig">原版消息页</button></div></div>' +
          (list.length === 0
            ? '<div class="empty-state"><div class="empty-icon">🔔</div><div class="empty-title">暂无站内通知</div></div>'
            : list.map(function (m) {
                return '<div class="list-item">' +
                  '<div class="list-row"><div style="font-weight:700;flex:1;">' + MD.esc(m.title || '平台通知') + '</div>' +
                  '<span class="card-sub">' + MD.esc(MD.fmtTime(m.create_time || m.ctime)) + '</span></div>' +
                  '<div style="margin-top:6px;font-size:13px;color:var(--text-2);line-height:1.55;">' + MD.esc(m.content || m.desc || '') + '</div>' +
                '</div>';
              }).join(''));
        el.querySelector('#msg-orig').onclick = function () { MD.openOriginalPage('messages', '站内通知', 'subsite'); };
      }).catch(function () {
        MD.renderSubsitePage(el, 'messages', '站内通知');
      });
    }
    load();
  };

  // ================= 3. 通用跨域子站结构化读写视图（覆盖所有传统子站页面） =================
  function renderSubsitePage(el, pageId, title) {
    var targetUrl = MD.buildOriginalUrl(pageId, MD.Store.currentProject);
    el.innerHTML =
      '<div class="card">' +
        '<div class="list-row" style="align-items:center;">' +
          '<div><div class="card-title">' + MD.esc(title) + '</div><div class="card-sub">后台子站引擎正在同步页面数据...</div></div>' +
          '<button class="btn btn-soft btn-sm" id="sub-hatch">完整原版视图</button>' +
        '</div>' +
      '</div>' +
      MD.CoreHelpers.skeletonHtml(2);

    el.querySelector('#sub-hatch').onclick = function () {
      MD.openOriginalPage(pageId, title, 'subsite');
    };

    var unsubLoaded = null;

    function scrapeAndRender() {
      MD.invokeEngine('subsite', 'subsite.scrape', {}).then(function (data) {
        if (!el.isConnected) return;
        var tables = (data && data.tables) || [];
        var cards = (data && data.cards) || [];
        var inputs = (data && data.inputs) || [];
        var buttons = (data && data.buttons) || [];

        var html =
          '<div class="card">' +
            '<div class="list-row" style="align-items:center;">' +
              '<div><div class="card-title">' + MD.esc(title) + '</div>' +
              '<div class="card-sub">' + MD.esc((data && data.title) || targetUrl) + '</div></div>' +
              '<div class="btn-row">' +
                '<button class="btn btn-outline btn-sm" id="sub-refresh">刷新</button>' +
                '<button class="btn btn-soft btn-sm" id="sub-hatch2">原版交互</button>' +
              '</div>' +
            '</div>' +
          '</div>';

        if (inputs.length > 0) {
          html += '<div class="card"><div class="card-head"><div class="card-title">页面筛选 / 表单填写</div></div>' +
            inputs.slice(0, 12).map(function (inp) {
              return '<div class="field"><label class="field-label">' + MD.esc(inp.label || inp.name || ('字段' + (inp.index + 1))) + '</label>' +
                '<input class="input sub-field" data-idx="' + inp.index + '" value="' + MD.esc(inp.value) + '"/></div>';
            }).join('') +
            (buttons.length > 0
              ? '<div class="btn-row">' + buttons.slice(0, 6).map(function (b) {
                  return '<button class="btn btn-primary btn-sm sub-btn" data-bidx="' + b.index + '">' + MD.esc(b.text) + '</button>';
                }).join('') + '</div>' : '') +
          '</div>';
        }

        if (tables.length > 0) {
          tables.forEach(function (t, ti) {
            html += '<div class="card"><div class="card-head"><div class="card-title">数据列表 ' + (tables.length > 1 ? (ti + 1) : '') + ' (' + t.rows.length + ')</div></div>' +
              '<div class="mini-table-wrap"><table class="mini-table">' +
                (t.headers.length > 0 ? '<thead><tr>' + t.headers.map(function (h) { return '<th>' + MD.esc(h) + '</th>'; }).join('') + '</tr></thead>' : '') +
                '<tbody>' + t.rows.map(function (r) {
                  return '<tr>' + r.map(function (c) { return '<td>' + MD.esc(c) + '</td>'; }).join('') + '</tr>';
                }).join('') + '</tbody>' +
              '</table></div></div>';
          });
        } else if (cards.length > 0) {
          html += cards.slice(0, 25).map(function (c) {
            return '<div class="list-item"><div style="font-size:13.5px;color:var(--text);">' + MD.esc(c.text) + '</div></div>';
          }).join('');
        } else if (data && data.summaryText) {
          html += '<div class="card"><div style="font-size:13.5px;color:var(--text-2);line-height:1.65;white-space:pre-wrap;">' + MD.esc(data.summaryText) + '</div></div>';
        } else {
          html += '<div class="empty-state"><div class="empty-icon">📄</div><div class="empty-title">该模块内容尚未加载完毕</div>' +
            '<div class="empty-desc">可点击刷新重试，或直接打开原版安全舱进行复杂操作。</div>' +
            '<button class="btn btn-primary btn-sm" id="sub-empty-hatch">打开原版视图</button></div>';
        }

        el.innerHTML = html;
        var h2 = el.querySelector('#sub-hatch2');
        if (h2) h2.onclick = function () { MD.openOriginalPage(pageId, title, 'subsite'); };
        var eh = el.querySelector('#sub-empty-hatch');
        if (eh) eh.onclick = function () { MD.openOriginalPage(pageId, title, 'subsite'); };
        var rf = el.querySelector('#sub-refresh');
        if (rf) rf.onclick = function () {
          MD.invokeNative('loadSubsite', { url: targetUrl }).then(function () {
            setTimeout(scrapeAndRender, 1200);
          });
        };
        el.querySelectorAll('.sub-btn').forEach(function (btn) {
          btn.onclick = function () {
            var fields = [];
            el.querySelectorAll('.sub-field').forEach(function (f) {
              fields.push({ index: Number(f.getAttribute('data-idx')), value: f.value });
            });
            MD.invokeEngine('subsite', 'subsite.fillAndSubmit', {
              fields: fields,
              submitIndex: Number(btn.getAttribute('data-bidx')),
            }).then(function () {
              MD.toast('操作已同步提交');
              scrapeAndRender();
            }).catch(function (e) { MD.toast(e.message); });
          };
        });
      }).catch(function (err) {
        el.innerHTML = MD.CoreHelpers.errorCardHtml(pageId, title + '同步失败', err.message);
        MD.CoreHelpers.bindErrorActions(el, pageId, title, scrapeAndRender);
      });
    }

    unsubLoaded = MD.onEvent('subsite.loaded', function () {
      if (unsubLoaded) { unsubLoaded(); unsubLoaded = null; }
      setTimeout(scrapeAndRender, 500);
    });

    MD.invokeNative('loadSubsite', { url: targetUrl }).then(function () {
      setTimeout(scrapeAndRender, 1400);
    }).catch(function (err) {
      el.innerHTML = MD.CoreHelpers.errorCardHtml(pageId, title + '加载失败', err.message);
    });
  }

  MD.renderSubsitePage = renderSubsitePage;

  MD.Pages.chat_record = function (el) { renderSubsitePage(el, 'chat_record', '聊天记录'); };
  MD.Pages.cs_ai = function (el) { renderSubsitePage(el, 'cs_ai', '智能客服'); };
  MD.Pages.cs_manage = function (el) { renderSubsitePage(el, 'cs_manage', '客服管理与子账号'); };
  MD.Pages.user_manage = function (el) { renderSubsitePage(el, 'user_manage', '客户分组管理'); };
})(typeof window !== 'undefined' ? window : globalThis);
