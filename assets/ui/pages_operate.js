/* 摩点·听枫商家版 v2.0 - 营销运营工具、账户财务与长尾子站全量读写模块
 * 覆盖：解锁目标、商品、抽奖种草、投票、任务金币、推广记录、推广服务、活动报名、收款账户、发票、涉税、开店证明、发起/编辑项目、补充协议及全部子站
 */
(function (root) {
  'use strict';

  var MD = (root || window).MD;
  if (!MD) return;

  function H() { return MD.CoreHelpers; }

  // ================= 1. 解锁目标（增改全读写） =================
  MD.Pages.goals = function (el) {
    if (!H().needProjectGuard(el)) return;
    var pid = MD.getProId();

    function openGoalForm(existing) {
      MD.openSheet(existing ? '编辑解锁目标' : '新建解锁目标',
        '<div class="field"><label class="field-label">解锁档位标题</label><input id="gl-title" class="input" value="' + MD.esc(existing ? (existing.title || existing.name) : '') + '" placeholder="例如：突破10万元解锁全员特典徽章"/></div>' +
        '<div class="field"><label class="field-label">目标解锁金额（元）</label><input id="gl-money" type="number" class="input" value="' + MD.esc(existing ? (existing.goal_money || existing.money || '') : '') + '" placeholder="例如：100000"/></div>' +
        '<div class="field"><label class="field-label">解锁说明</label><textarea id="gl-desc" class="textarea" placeholder="详细说明解锁福利内容与发放条件...">' + MD.esc(existing ? (existing.desc || existing.content || '') : '') + '</textarea></div>' +
        '<button class="btn btn-primary btn-block" id="gl-save">保存目标</button>',
        function (body) {
          body.querySelector('#gl-save').onclick = function () {
            var title = body.querySelector('#gl-title').value.trim();
            var money = body.querySelector('#gl-money').value.trim();
            if (!title || !money) { MD.toast('请填写标题与目标金额'); return; }
            var fn = existing ? 'editGoal' : 'createGoal';
            var payload = { pro_id: pid, title: title, goal_money: money, desc: body.querySelector('#gl-desc').value.trim() };
            if (existing) payload.id = existing.id;
            MD.apiCall(fn, payload).then(function (r) {
              H().unwrap(r);
              MD.closeSheet();
              MD.toast('解锁目标保存成功');
              load();
            }).catch(function (e) { MD.toast(e.message); });
          };
        }
      );
    }

    function load() {
      el.innerHTML = '<div class="card"><div class="list-row" style="align-items:center;"><div class="card-title">项目解锁目标</div>' +
        '<button class="btn btn-primary btn-sm" id="gl-add">+ 新建解锁</button></div></div><div id="gl-list">' + H().skeletonHtml(2) + '</div>';
      el.querySelector('#gl-add').onclick = function () { openGoalForm(null); };
      var host = el.querySelector('#gl-list');
      MD.apiCall('getNnlockGoalList', { pro_id: pid }).then(function (r) {
        var list = H().extractList(H().unwrap(r));
        if (list.length === 0) {
          host.innerHTML = '<div class="empty-state"><div class="empty-icon">🎯</div><div class="empty-title">暂未设置解锁目标</div></div>';
          return;
        }
        host.innerHTML = list.map(function (g, idx) {
          return '<div class="list-item">' +
            '<div class="list-row"><div style="font-weight:700;">' + MD.esc(g.title || g.name || ('目标 #' + (idx + 1))) + '</div>' +
            '<span class="badge badge-mint">' + MD.esc(MD.fmtMoney(g.goal_money || g.money || 0)) + '</span></div>' +
            '<div class="card-sub" style="margin-top:6px;">' + MD.esc(g.desc || g.content || '') + '</div>' +
            '<div class="btn-row" style="margin-top:10px;"><button class="btn btn-soft btn-sm gl-edit" data-idx="' + idx + '">编辑</button></div>' +
          '</div>';
        }).join('');
        host.querySelectorAll('.gl-edit').forEach(function (b) {
          b.onclick = function () { openGoalForm(list[Number(b.getAttribute('data-idx'))]); };
        });
      }).catch(function (err) {
        host.innerHTML = H().errorCardHtml('goals', '解锁目标加载失败', err.message);
        H().bindErrorActions(host, 'goals', '解锁目标', load);
      });
    }
    load();
  };

  // ================= 2. 商品管理 =================
  MD.Pages.goods = function (el) {
    var pid = MD.getProId();
    el.innerHTML = H().skeletonHtml(2);
    function load() {
      MD.apiCall('getGoalPrizeList', { pro_id: pid, page: 1, page_size: 40 }).then(function (r) {
        var list = H().extractList(H().unwrap(r));
        el.innerHTML = '<div class="card"><div class="list-row" style="align-items:center;"><div class="card-title">商品与奖品管理 (' + list.length + ')</div>' +
          '<button class="btn btn-outline btn-sm" id="gd-orig">原版编辑</button></div></div>' +
          (list.length === 0
            ? '<div class="empty-state"><div class="empty-icon">🛍️</div><div class="empty-title">暂无关联商品</div></div>'
            : list.map(function (it) {
                return '<div class="list-item"><div class="list-row"><div style="font-weight:700;">' + MD.esc(it.title || it.name || it.goods_name) + '</div>' +
                  '<span class="badge badge-blue">' + MD.esc(it.price != null ? MD.fmtMoney(it.price) : (it.status_text || '在售')) + '</span></div>' +
                  '<div class="card-sub" style="margin-top:4px;">库存: ' + MD.esc(it.stock != null ? it.stock : '-') + ' · 销量: ' + MD.esc(it.sale_num || it.sales || 0) + '</div></div>';
              }).join(''));
        el.querySelector('#gd-orig').onclick = function () { MD.openOriginalPage('goods', '商品管理'); };
      }).catch(function (err) {
        el.innerHTML = H().errorCardHtml('goods', '商品管理加载失败', err.message);
        H().bindErrorActions(el, 'goods', '商品管理', load);
      });
    }
    load();
  };

  // ================= 3. 抽奖与种草 =================
  MD.Pages.drawtool = function (el) {
    var tab = 'draw';
    function load() {
      el.innerHTML =
        '<div class="seg-tabs">' +
          '<button class="seg-btn ' + (tab === 'draw' ? 'active' : '') + '" data-t="draw">抽奖活动</button>' +
          '<button class="seg-btn ' + (tab === 'rednote' ? 'active' : '') + '" data-t="rednote">小红书种草抽奖</button>' +
        '</div><div id="dt-body">' + H().skeletonHtml(2) + '</div>';
      el.querySelectorAll('.seg-btn').forEach(function (b) {
        b.onclick = function () { tab = b.getAttribute('data-t'); load(); };
      });
      var host = el.querySelector('#dt-body');
      var fn = tab === 'draw' ? 'getDrawActivityList' : 'getRednoteProList';
      MD.apiCall(fn, { page: 1, page_size: 30, pro_id: MD.getProId() }).then(function (r) {
        var list = H().extractList(H().unwrap(r));
        if (list.length === 0) {
          host.innerHTML = '<div class="empty-state"><div class="empty-icon">🎁</div><div class="empty-title">暂无活动记录</div>' +
            '<button class="btn btn-soft btn-sm" id="dt-orig">前往原版创建活动</button></div>';
          host.querySelector('#dt-orig').onclick = function () { MD.openOriginalPage('drawtool', '抽奖与种草'); };
          return;
        }
        host.innerHTML = list.map(function (a) {
          return '<div class="list-item">' +
            '<div class="list-row"><div style="font-weight:700;">' + MD.esc(a.title || a.activity_name || a.pro_name || '抽奖活动') + '</div>' +
            '<span class="badge badge-mint">' + MD.esc(a.status_text || a.status_str || '进行中') + '</span></div>' +
            '<div class="card-sub" style="margin-top:4px;">参与人数: ' + MD.esc(a.join_num || a.partake_num || 0) + ' · 时间: ' + MD.esc(MD.fmtTime(a.start_time || a.ctime)) + '</div>' +
          '</div>';
        }).join('');
      }).catch(function (err) {
        host.innerHTML = H().errorCardHtml('drawtool', '抽奖活动加载失败', err.message);
        H().bindErrorActions(host, 'drawtool', '抽奖与种草', load);
      });
    }
    load();
  };

  // ================= 4. 投票与问卷管理（增删读写） =================
  MD.Pages.vote = function (el) {
    el.innerHTML = H().skeletonHtml(2);
    function load() {
      MD.apiCall('getQuestList', { pro_id: MD.getProId(), page: 1, page_size: 30 }).then(function (r) {
        var list = H().extractList(H().unwrap(r));
        el.innerHTML =
          '<div class="card"><div class="list-row" style="align-items:center;"><div class="card-title">投票与问卷 (' + list.length + ')</div>' +
            '<button class="btn btn-soft btn-sm" id="vt-orig">+ 创建/管理</button></div></div>' +
          (list.length === 0
            ? '<div class="empty-state"><div class="empty-icon">🗳️</div><div class="empty-title">暂无投票或问卷</div></div>'
            : list.map(function (q) {
                var qid = q.quest_id || q.id || '';
                return '<div class="list-item">' +
                  '<div class="list-row"><div style="font-weight:700;">' + MD.esc(q.title || q.name || '未命名问卷') + '</div>' +
                  '<span class="badge badge-blue">' + MD.esc(q.status_text || '有效') + '</span></div>' +
                  '<div class="card-sub" style="margin-top:4px;">回收数: ' + MD.esc(q.answer_num || q.count || 0) + ' · ' + MD.esc(MD.fmtTime(q.ctime || q.create_time)) + '</div>' +
                  '<div class="btn-row" style="margin-top:10px;">' +
                    '<button class="btn btn-danger btn-sm vt-del" data-id="' + MD.esc(qid) + '">删除</button>' +
                  '</div></div>';
              }).join(''));
        el.querySelector('#vt-orig').onclick = function () { MD.openOriginalPage('vote', '投票管理'); };
        el.querySelectorAll('.vt-del').forEach(function (b) {
          b.onclick = function () {
            var qid = b.getAttribute('data-id');
            MD.confirmDialog('删除投票/问卷', '确认删除该条记录吗？', '删除', true).then(function (ok) {
              if (!ok) return;
              MD.apiCall('delQuest', { quest_id: qid, id: qid }).then(function (res) {
                H().unwrap(res);
                MD.toast('已删除');
                load();
              }).catch(function (e) { MD.toast(e.message); });
            });
          };
        });
      }).catch(function (err) {
        el.innerHTML = H().errorCardHtml('vote', '投票管理加载失败', err.message);
        H().bindErrorActions(el, 'vote', '投票管理', load);
      });
    }
    load();
  };

  // ================= 5. 任务中心与商家金币（完整解析 week/goal/newbie 三组官方任务+活动任务） =================
  MD.Pages.task = function (el) {
    el.innerHTML = H().skeletonHtml(2);
    function flattenTaskGroups(data) {
      if (!data || typeof data !== 'object') return [];
      var groups = [
        { label: '每周任务', arr: data.week_task_list },
        { label: '阶段目标任务', arr: data.goal_task_list },
        { label: '新手成长任务', arr: data.newbie_task_list },
      ];
      var out = [];
      groups.forEach(function (g) {
        if (!Array.isArray(g.arr)) return;
        g.arr.forEach(function (item) {
          if (item && Array.isArray(item.task_list)) {
            item.task_list.forEach(function (sub) {
              out.push(Object.assign({ __group: item.task_name || g.label }, sub));
            });
          } else if (item) {
            out.push(Object.assign({ __group: g.label }, item));
          }
        });
      });
      if (out.length === 0) return H().extractList(data);
      return out;
    }

    function load() {
      MD.apiBatch([
        { key: 'bal', method: 'getCoinBlance', params: {} },
        { key: 'tasks', method: 'getTaskList', params: {} },
        { key: 'act', method: 'getActivityTaskList', params: {} },
      ]).then(function (res) {
        var map = {};
        (res || []).forEach(function (r) { map[r.key] = r; });
        var bal = (map.bal && map.bal.ok && map.bal.data && (map.bal.data.data || map.bal.data)) || {};
        var tData = (map.tasks && map.tasks.ok && map.tasks.data && (map.tasks.data.data || map.tasks.data)) || {};
        var tasks = flattenTaskGroups(tData);
        var actList = H().extractList(map.act && map.act.ok && map.act.data && (map.act.data.data || map.act.data));
        actList.forEach(function (a) { tasks.push(Object.assign({ __group: '平台活动礼' }, a)); });

        el.innerHTML =
          '<div class="card card-hero">' +
            '<div style="font-size:12px;opacity:0.86;">当前可用推广金币余额</div>' +
            '<div style="font-size:28px;font-weight:900;margin-top:4px;">' + MD.esc(MD.fmtInt(bal.balance || bal.coins || bal.coin || 0)) + '</div>' +
            '<div class="card-sub" style="color:rgba(255,255,255,0.86);margin-top:4px;">活动金币：' + MD.esc(MD.fmtInt(bal.activity_coin_balance || 0)) + ' · 完成任务可随时领取</div>' +
          '</div>' +
          (tasks.length === 0
            ? '<div class="empty-state"><div class="empty-icon">🏆</div><div class="empty-title">暂无待完成任务</div></div>'
            : tasks.map(function (t) {
                var coins = t.prize || t.reward_coins || t.coins || t.score || 0;
                return '<div class="list-item">' +
                  '<div class="list-row"><div style="font-weight:700;flex:1;">' + MD.esc(t.task_name || t.title || '商家任务') + '</div>' +
                  '<span class="badge badge-amber">+' + MD.esc(coins) + ' 金币</span></div>' +
                  '<div class="card-sub" style="margin-top:4px;">[' + MD.esc(t.__group || '任务') + '] ' + MD.esc(t.desc || t.description || t.task_desc || '') + '</div>' +
                  '<div class="btn-row" style="margin-top:10px;">' +
                    '<button class="btn btn-primary btn-sm tk-claim" data-id="' + MD.esc(t.task_id || t.id || '') + '">领取奖励</button>' +
                  '</div></div>';
              }).join(''));
        el.querySelectorAll('.tk-claim').forEach(function (b) {
          b.onclick = function () {
            MD.apiCall('postReceiveCoins', { task_id: b.getAttribute('data-id'), pro_id: MD.getProId() }).then(function (r) {
              H().unwrap(r);
              MD.toast('金币奖励已领取！');
              load();
            }).catch(function (e) { MD.toast(e.message); });
          };
        });
      }).catch(function (err) {
        el.innerHTML = H().errorCardHtml('task', '任务中心加载失败', err.message);
        H().bindErrorActions(el, 'task', '任务中心', load);
      });
    }
    load();
  };

  // ================= 6. 推广记录 & 推广服务 & 活动报名 =================
  MD.Pages.spread = function (el) {
    el.innerHTML = H().skeletonHtml(2);
    function load() {
      MD.apiCall('getPromotionRecordList', { pro_id: MD.getProId(), page: 1, page_size: 30 }).then(function (r) {
        var list = H().extractList(H().unwrap(r));
        el.innerHTML = '<div class="card"><div class="list-row" style="align-items:center;"><div class="card-title">推广记录 (' + list.length + ')</div>' +
          '<button class="btn btn-outline btn-sm" id="sp-orig">原版投放</button></div></div>' +
          (list.length === 0 ? '<div class="empty-state"><div class="empty-icon">📣</div><div class="empty-title">暂无推广投放记录</div></div>' : list.map(function (it) {
            return '<div class="list-item"><div class="list-row"><div style="font-weight:700;">' + MD.esc(it.title || it.resource_name || '资源位推广') + '</div>' +
              '<span class="badge badge-mint">' + MD.esc(it.status_text || '投放中') + '</span></div>' +
              '<div class="card-sub" style="margin-top:4px;">' + MD.esc(MD.fmtTime(it.start_time || it.ctime)) + '</div>' +
              '<div class="btn-row" style="margin-top:8px;"><button class="btn btn-danger btn-sm sp-cancel" data-id="' + MD.esc(it.id || it.record_id || '') + '">取消投放</button></div></div>';
          }).join(''));
        el.querySelector('#sp-orig').onclick = function () { MD.openOriginalPage('spread', '推广记录'); };
        el.querySelectorAll('.sp-cancel').forEach(function (b) {
          b.onclick = function () {
            MD.confirmDialog('取消推广', '确定取消该条推广投放吗？', '确认取消', true).then(function (ok) {
              if (!ok) return;
              MD.apiCall('postCancelPromotion', { id: b.getAttribute('data-id'), record_id: b.getAttribute('data-id') }).then(function (res) {
                H().unwrap(res);
                MD.toast('已取消推广');
                load();
              }).catch(function (e) { MD.toast(e.message); });
            });
          };
        });
      }).catch(function (err) {
        el.innerHTML = H().errorCardHtml('spread', '推广记录加载失败', err.message);
        H().bindErrorActions(el, 'spread', '推广记录', load);
      });
    }
    load();
  };

  MD.Pages.gold = function (el) {
    el.innerHTML = H().skeletonHtml(2);
    function load() {
      MD.apiBatch([
        { key: 'rec', method: 'getMarketRecordList', params: { page: 1, page_size: 20 } },
        { key: 'buy', method: 'getPurchaseRecordList', params: { page: 1, page_size: 20 } },
      ]).then(function (res) {
        var map = {};
        (res || []).forEach(function (r) { map[r.key] = r; });
        var list = H().extractList(map.rec && map.rec.ok && map.rec.data && (map.rec.data.data || map.rec.data));
        var buys = H().extractList(map.buy && map.buy.ok && map.buy.data && (map.buy.data.data || map.buy.data));
        el.innerHTML =
          '<div class="card"><div class="list-row" style="align-items:center;"><div class="card-title">推广服务与采买</div>' +
          '<button class="btn btn-soft btn-sm" id="gd-buy">原版选购套餐</button></div></div>' +
          '<div class="card"><div class="card-title" style="margin-bottom:8px;">服务记录 (' + list.length + ')</div>' +
          (list.length === 0 ? '<div class="card-sub">暂无推广服务订单</div>' : list.map(function (x) {
            return '<div style="padding:8px 0;border-bottom:1px solid var(--divider);"><b>' + MD.esc(x.title || x.name || '推广服务') + '</b> · ' + MD.esc(MD.fmtMoney(x.amount || x.money || 0)) + '</div>';
          }).join('')) + '</div>' +
          '<div class="card"><div class="card-title" style="margin-bottom:8px;">购买流水 (' + buys.length + ')</div>' +
          (buys.length === 0 ? '<div class="card-sub">暂无购买记录</div>' : buys.map(function (x) {
            return '<div style="padding:8px 0;border-bottom:1px solid var(--divider);"><b>' + MD.esc(x.title || x.order_no || '采买订单') + '</b> · ' + MD.esc(MD.fmtTime(x.ctime)) + '</div>';
          }).join('')) + '</div>';
        el.querySelector('#gd-buy').onclick = function () { MD.openOriginalPage('gold', '推广服务'); };
      }).catch(function (err) {
        el.innerHTML = H().errorCardHtml('gold', '推广服务加载失败', err.message);
        H().bindErrorActions(el, 'gold', '推广服务', load);
      });
    }
    load();
  };

  MD.Pages.score = function (el) {
    el.innerHTML = H().skeletonHtml(2);
    function load() {
      MD.apiCall('getActivitySubmitableList', { page: 1, page_size: 30 }).then(function (r) {
        var list = H().extractList(H().unwrap(r));
        el.innerHTML = '<div class="card"><div class="list-row" style="align-items:center;"><div class="card-title">平台活动报名 (' + list.length + ')</div>' +
          '<button class="btn btn-outline btn-sm" id="sc-orig">原版报名页</button></div></div>' +
          (list.length === 0 ? '<div class="empty-state"><div class="empty-icon">🎪</div><div class="empty-title">当前暂无可报名平台活动</div></div>' : list.map(function (a) {
            return '<div class="list-item"><div class="list-row"><div style="font-weight:700;">' + MD.esc(a.title || a.activity_name || '官方专题活动') + '</div>' +
              '<span class="badge badge-purple">' + MD.esc(a.status_text || '报名中') + '</span></div>' +
              '<div class="card-sub" style="margin-top:4px;">' + MD.esc(a.desc || a.time_range || '') + '</div>' +
              '<div class="btn-row" style="margin-top:10px;">' +
                '<button class="btn btn-primary btn-sm sc-join" data-id="' + MD.esc(a.id || a.activity_id || '') + '">用当前项目报名</button>' +
              '</div></div>';
          }).join(''));
        el.querySelector('#sc-orig').onclick = function () { MD.openOriginalPage('score', '活动报名'); };
        el.querySelectorAll('.sc-join').forEach(function (b) {
          b.onclick = function () {
            var pid = MD.getProId();
            if (!pid) { MD.toast('请先选择要报名的项目'); return; }
            MD.apiCall('createProSubmitableActivity', { activity_id: b.getAttribute('data-id'), pro_id: pid }).then(function (res) {
              H().unwrap(res);
              MD.toast('活动报名已提交！');
              load();
            }).catch(function (e) { MD.toast(e.message); });
          };
        });
      }).catch(function (err) {
        el.innerHTML = H().errorCardHtml('score', '活动报名加载失败', err.message);
        H().bindErrorActions(el, 'score', '活动报名', load);
      });
    }
    load();
  };

  // ================= 7. 账户与财务：收款账户、发票管理、涉税信息、开店证明 =================
  MD.Pages.payee = function (el) {
    el.innerHTML = H().skeletonHtml(2);
    function load() {
      MD.apiBatch([
        { key: 'shroff', method: 'getShroffList', params: {} },
        { key: 'acc', method: 'accountList', params: { page: 1, page_size: 30 } },
      ]).then(function (res) {
        var map = {};
        (res || []).forEach(function (r) { map[r.key] = r; });
        var list1 = H().extractList(map.shroff && map.shroff.ok && map.shroff.data && (map.shroff.data.data || map.shroff.data));
        var list2 = H().extractList(map.acc && map.acc.ok && map.acc.data && (map.acc.data.data || map.acc.data));
        var list = list2.length > 0 ? list2 : list1;
        el.innerHTML = '<div class="card"><div class="list-row" style="align-items:center;"><div class="card-title">收款账户管理 (' + list.length + ')</div>' +
          '<button class="btn btn-primary btn-sm" id="py-orig">+ 绑定/认证账户</button></div></div>' +
          (list.length === 0 ? '<div class="empty-state"><div class="empty-icon">🏦</div><div class="empty-title">暂未绑定收款账户</div></div>' : list.map(function (a) {
            return '<div class="list-item"><div class="list-row"><div style="font-weight:700;">' + MD.esc(a.account_name || a.bank_name || a.name || '收款账户') + '</div>' +
              '<span class="badge badge-mint">' + MD.esc(a.status_text || '正常') + '</span></div>' +
              '<div class="card-sub" style="margin-top:4px;">账号: ' + MD.esc(a.bank_card || a.card_no || a.account_no || '-') + ' · ' + MD.esc(a.bank_branch || a.bank_name || '') + '</div></div>';
          }).join(''));
        el.querySelector('#py-orig').onclick = function () { MD.openOriginalPage('payee', '收款账户'); };
      }).catch(function (err) {
        el.innerHTML = H().errorCardHtml('payee', '收款账户加载失败', err.message);
        H().bindErrorActions(el, 'payee', '收款账户', load);
      });
    }
    load();
  };

  MD.Pages.invoice = function (el) {
    var queryType = 1;
    function load() {
      el.innerHTML =
        '<div class="card"><div class="list-row" style="align-items:center;"><div class="card-title">发票管理</div>' +
          '<button class="btn btn-primary btn-sm" id="inv-apply">+ 申请开票</button></div>' +
          '<div class="seg-tabs" style="margin:10px 0 0;">' +
            [[1, '可开票/记录'], [2, '开票历史']].map(function (t) {
              return '<button class="seg-btn ' + (queryType === t[0] ? 'active' : '') + '" data-qt="' + t[0] + '">' + t[1] + '</button>';
            }).join('') +
          '</div></div><div id="inv-body">' + H().skeletonHtml(2) + '</div>';
      el.querySelector('#inv-apply').onclick = function () { MD.openOriginalPage('invoice', '发票管理'); };
      el.querySelectorAll('[data-qt]').forEach(function (b) {
        b.onclick = function () { queryType = Number(b.getAttribute('data-qt')); load(); };
      });
      var host = el.querySelector('#inv-body');
      MD.apiCall('mdTicket_manager', { query_type: queryType, page: 1, page_size: 30 }).then(function (r) {
        var list = H().extractList(H().unwrap(r));
        if (list.length === 0) {
          host.innerHTML = '<div class="empty-state"><div class="empty-icon">🧾</div><div class="empty-title">暂无发票记录</div></div>';
          return;
        }
        host.innerHTML = list.map(function (iv) {
          var tno = iv.ticket_no || iv.id || '';
          return '<div class="list-item">' +
            '<div class="list-row"><div style="font-weight:700;">' + MD.esc(iv.title || iv.company_name || iv.pro_name || ('发票 #' + tno)) + '</div>' +
            '<span class="badge badge-blue">' + MD.esc(MD.fmtMoney(iv.money || iv.amount || iv.ticket_money || 0)) + '</span></div>' +
            '<div class="card-sub" style="margin-top:4px;">状态: ' + MD.esc(iv.status_text || '-') + ' · ' + MD.esc(MD.fmtTime(iv.ctime || iv.create_time)) + '</div>' +
            (tno ? '<div class="btn-row" style="margin-top:8px;"><button class="btn btn-soft btn-sm inv-detail" data-no="' + MD.esc(tno) + '">查看票面详情</button></div>' : '') +
          '</div>';
        }).join('');
        host.querySelectorAll('.inv-detail').forEach(function (b) {
          b.onclick = function () {
            MD.apiCall('mdTicket_info', { ticket_no: b.getAttribute('data-no') }).then(function (dr) {
              var d = H().unwrap(dr) || {};
              var imgs = d.ticket_imgs ? String(d.ticket_imgs).split(',').filter(Boolean) : [];
              MD.openSheet('发票详情 #' + b.getAttribute('data-no'),
                imgs.map(function (im) { return '<img src="' + MD.esc(H().fixImgUrl(im)) + '" style="width:100%;border-radius:10px;margin-bottom:8px;"/>'; }).join('') +
                '<div class="card-sub">抬头：' + MD.esc(d.title || d.company_name || '-') + '<br/>金额：' + MD.esc(MD.fmtMoney(d.money || d.ticket_money || 0)) + '</div>'
              );
            }).catch(function (e) { MD.toast(e.message); });
          };
        });
      }).catch(function (err) {
        host.innerHTML = H().errorCardHtml('invoice', '发票管理加载失败', err.message);
        H().bindErrorActions(host, 'invoice', '发票管理', load);
      });
    }
    load();
  };

  MD.Pages.tax = function (el) {
    var nowYear = new Date().getFullYear();
    var state = { year: nowYear, quarter: 1, subjects: [], selectedSubIdx: 0 };
    var quarters = [
      { q: 1, label: '第一季度 (1-3月)', s: '01', e: '03' },
      { q: 2, label: '第二季度 (4-6月)', s: '04', e: '06' },
      { q: 3, label: '第三季度 (7-9月)', s: '07', e: '09' },
      { q: 4, label: '第四季度 (10-12月)', s: '10', e: '12' },
    ];
    el.innerHTML = H().skeletonHtml(2);

    function queryIncomes() {
      var host = el.querySelector('#tx-list');
      var sub = state.subjects[state.selectedSubIdx];
      if (!sub) {
        host.innerHTML = '<div class="empty-state"><div class="empty-icon">📑</div><div class="empty-title">暂无关联纳税主体</div></div>';
        return;
      }
      var qObj = quarters.find(function (x) { return x.q === state.quarter; }) || quarters[0];
      var params = {
        start_month: state.year + '-' + qObj.s,
        end_month: state.year + '-' + qObj.e,
        subject_id: sub.subject_id || sub.id || '',
        subject_type: sub.subject_type || sub.type || '',
        page: 1,
        page_size: 30,
      };
      host.innerHTML = H().skeletonHtml(2);
      MD.apiCall('getTaxIncomes', params).then(function (r) {
        var list = H().extractList(H().unwrap(r));
        if (list.length === 0) {
          host.innerHTML = '<div class="empty-state"><div class="empty-icon">📑</div><div class="empty-title">该季度暂无涉税收入明细</div></div>';
          return;
        }
        host.innerHTML = list.map(function (row) {
          return '<div class="list-item"><div class="list-row"><div style="font-weight:700;">' + MD.esc(row.month || row.period || row.pro_name || '收入明细') + '</div>' +
            '<span class="badge badge-mint">' + MD.esc(MD.fmtMoney(row.income || row.amount || 0)) + '</span></div>' +
            '<div class="card-sub" style="margin-top:4px;">' + MD.esc(row.subject_name || row.status_text || '') + '</div></div>';
        }).join('');
      }).catch(function (err) {
        host.innerHTML = H().errorCardHtml('tax', '涉税明细加载失败', err.message);
        H().bindErrorActions(host, 'tax', '涉税信息报送', queryIncomes);
      });
    }

    function load() {
      MD.apiCall('getTaxSubjects', {}).then(function (r) {
        var subs = H().extractList(H().unwrap(r));
        state.subjects = subs;
        el.innerHTML =
          '<div class="card">' +
            '<div class="card-head"><div class="card-title">涉税信息报送</div><button class="btn btn-soft btn-sm" id="tx-dl">导出明细</button></div>' +
            '<div class="field"><label class="field-label">纳税主体</label><select id="tx-sub" class="select">' +
              (subs.length === 0 ? '<option value="">无可用主体</option>' : subs.map(function (s, i) {
                return '<option value="' + i + '">' + MD.esc(s.subject_name || s.name || ('主体 #' + (i + 1))) + '</option>';
              }).join('')) +
            '</select></div>' +
            '<div style="display:flex;gap:8px;">' +
              '<select id="tx-year" class="select" style="flex:1;">' +
                [nowYear, nowYear - 1, nowYear - 2].map(function (y) { return '<option value="' + y + '">' + y + '年</option>'; }).join('') +
              '</select>' +
              '<select id="tx-q" class="select" style="flex:1.4;">' +
                quarters.map(function (q) { return '<option value="' + q.q + '">' + q.label + '</option>'; }).join('') +
              '</select>' +
            '</div>' +
          '</div><div id="tx-list"></div>';

        el.querySelector('#tx-sub').onchange = function (e) { state.selectedSubIdx = Number(e.target.value) || 0; queryIncomes(); };
        el.querySelector('#tx-year').onchange = function (e) { state.year = Number(e.target.value) || nowYear; queryIncomes(); };
        el.querySelector('#tx-q').onchange = function (e) { state.quarter = Number(e.target.value) || 1; queryIncomes(); };
        el.querySelector('#tx-dl').onclick = function () {
          var sub = state.subjects[state.selectedSubIdx];
          var qObj = quarters.find(function (x) { return x.q === state.quarter; }) || quarters[0];
          MD.apiCall('downloadTaxIncomes', {
            start_month: state.year + '-' + qObj.s,
            end_month: state.year + '-' + qObj.e,
            subject_id: sub ? (sub.subject_id || sub.id) : '',
            subject_type: sub ? (sub.subject_type || sub.type) : '',
          }).then(function () { MD.toast('已发起涉税明细下载'); }).catch(function (e) { MD.toast(e.message); });
        };
        queryIncomes();
      }).catch(function (err) {
        el.innerHTML = H().errorCardHtml('tax', '涉税主体加载失败', err.message);
        H().bindErrorActions(el, 'tax', '涉税信息报送', load);
      });
    }
    load();
  };

  MD.Pages.shop_cert = function (el) {
    el.innerHTML =
      '<div class="card">' +
        '<div class="card-head"><div class="card-title">📜 摩点平台开店证明</div><span class="badge badge-mint">官方PDF</span></div>' +
        '<div class="card-sub" style="margin-bottom:14px;">一键下载摩点官方签章的平台开店经营证明PDF原件至本地 Download/ModianMerchant/ 目录。</div>' +
        '<div class="btn-row">' +
          '<button class="btn btn-primary" style="flex:1;" id="sc-cert-dl">下载开店证明 PDF</button>' +
          '<button class="btn btn-outline" id="sc-cert-orig">原版页</button>' +
        '</div>' +
      '</div>';
    el.querySelector('#sc-cert-orig').onclick = function () { MD.openOriginalPage('shop_cert', '开店证明'); };
    el.querySelector('#sc-cert-dl').onclick = function () {
      MD.toast('正在获取开店证明PDF...');
      MD.apiCall('downloadShopCertificate', { __fileName: '摩点平台开店证明.pdf' }).then(function () {
        MD.toast('开店证明PDF已保存至下载目录');
      }).catch(function (e) { MD.toast('下载失败: ' + e.message); });
    };
  };

  // ================= 8. 发起/编辑项目、补充协议与其余全量子站 =================
  MD.Pages.initiate = function (el) {
    var pid = MD.getProId();
    var pro = MD.Store.currentProject || {};
    el.innerHTML =
      '<div class="card">' +
        '<div class="card-head"><div class="card-title">🛠️ 项目信息编辑与发起</div></div>' +
        '<div class="card-sub" style="margin-bottom:12px;">当前项目：<b>' + MD.esc(pro.name || '新建项目') + '</b></div>' +
        '<div class="field"><label class="field-label">项目名称（快速修改）</label><input id="ini-name" class="input" value="' + MD.esc(pro.name || '') + '"/></div>' +
        '<div class="btn-row">' +
          '<button class="btn btn-primary" style="flex:1;" id="ini-save">保存基础名称</button>' +
          '<button class="btn btn-soft" style="flex:1;" id="ini-full">完整多步编辑器</button>' +
        '</div>' +
      '</div>';
    el.querySelector('#ini-save').onclick = function () {
      var name = el.querySelector('#ini-name').value.trim();
      if (!name || !pid) { MD.toast('请先选择项目并填写名称'); return; }
      MD.apiCall('editBase', { pro_id: pid, name: name }).then(function (r) {
        H().unwrap(r);
        MD.toast('项目基础信息已更新');
      }).catch(function (e) { MD.toast(e.message); });
    };
    el.querySelector('#ini-full').onclick = function () {
      MD.openOriginalPage('initiate', '编辑/发起项目', 'subsite');
    };
  };

  MD.Pages.supplement = function (el) {
    if (!H().needProjectGuard(el)) return;
    var pid = MD.getProId();
    el.innerHTML = H().skeletonHtml(2);
    MD.apiCall('getSupplementMaterial', { pro_id: pid }).then(function (r) {
      var d = H().unwrap(r) || {};
      el.innerHTML = '<div class="card"><div class="card-head"><div class="card-title">项目补充协议与资料</div></div>' +
        '<div class="card-sub" style="margin-bottom:12px;">状态：' + MD.esc(d.status_text || '待查看') + '</div>' +
        '<button class="btn btn-primary btn-block" id="sup-open">进入补充资料填写</button></div>';
      el.querySelector('#sup-open').onclick = function () { MD.openOriginalPage('supplement', '补充协议', 'subsite'); };
    }).catch(function () {
      MD.renderSubsitePage(el, 'supplement', '补充协议');
    });
  };

  MD.Pages.public_page = function (el) { MD.renderSubsitePage(el, 'public_page', '前台项目展示页'); };
  MD.Pages.my_shop = function (el) { MD.renderSubsitePage(el, 'my_shop', '我的摩点小店'); };
  MD.Pages.doc_download = function (el) { MD.renderSubsitePage(el, 'doc_download', '公共文档下载'); };
  MD.Pages.auth_view = function (el) { MD.renderSubsitePage(el, 'auth_view', '实名认证信息'); };
  MD.Pages.guide = function (el) { MD.renderSubsitePage(el, 'guide', '创作者运营指南'); };
  MD.Pages.rules = function (el) { MD.renderSubsitePage(el, 'rules', '摩点平台项目规则'); };
  MD.Pages.digital_collect = function (el) { MD.renderSubsitePage(el, 'digital_collect', '摩点数字藏品'); };
})(typeof window !== 'undefined' ? window : globalThis);
