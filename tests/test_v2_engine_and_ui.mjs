import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root = path.resolve(process.cwd());
const engineJs = fs.readFileSync(path.join(root, 'assets', 'engine_runtime.js'), 'utf8');
const uiFiles = ['core.js', 'pages_core.js', 'pages_service.js', 'pages_operate.js', 'app.js'];
const uiCodeMap = Object.fromEntries(
  uiFiles.map((f) => [f, fs.readFileSync(path.join(root, 'assets', 'ui', f), 'utf8')])
);
const uiCss = fs.readFileSync(path.join(root, 'assets', 'ui', 'styles.css'), 'utf8');
const uiHtml = fs.readFileSync(path.join(root, 'assets', 'ui', 'index.html'), 'utf8');

let passed = 0;
function test(name, fn) {
  const r = fn();
  if (r && typeof r.then === 'function') {
    return r.then(() => {
      passed++;
      console.log('[PASS]', name);
    });
  }
  passed++;
  console.log('[PASS]', name);
  return Promise.resolve();
}

function makeMockDom(initialUrl = 'https://member.modian.com/project_manage/index/162211') {
  const u = new URL(initialUrl);
  const listeners = {};
  const rpcResults = [];
  const events = [];

  const mockStore = {
    state: {
      user: { user_id: '90001', userDetail: { username: '听枫馆', icon: 'https://p6.moimg.net/u.png' } },
      project: {
        firstProList: [
          { id: 155590, name: '2077原作，夜之城巨献！赛博朋克红TRPG', status_code: 3, status: '众筹成功', logo: '//p6.moimg.net/cp1.jpg' },
        ],
        proList: [
          { id: 155590, temp_id: 0, name: '2077原作，夜之城巨献！赛博朋克红TRPG', status_code: 3, status: '众筹成功', logo: 'http://p6.moimg.net/cp2.jpg' },
          { id: 150613, temp_id: '0', name: '喵影奇谋', status_code: 3, status: '众筹成功', logo: 'https://p6.moimg.net/b.jpg' },
        ],
        proInfo: { id: 155590, info: { id: 155590, temp_id: 0, name: '2077原作，夜之城巨献！赛博朋克红TRPG', status_code: 3 } },
      },
      message: { messageNum: 3 },
      im: { unReadCount: 5 },
    },
    dispatch: () => Promise.resolve(),
  };

  const mockApis = {
    getBuildProductList: (p) => Promise.resolve({ status: 0, data: { list: mockStore.state.project.proList, params: p } }),
    getOrderManager: (p) => Promise.resolve({ status: 0, data: { total: 1, list: [{ out_trade_no: 'MD2027001', pay_money: 199, pro_id: p.pro_id }] } }),
    getCpUpdateList: () => Promise.resolve({ status: 0, data: [] }),
    getRefundManager: () => Promise.resolve({ status: 0, data: { list: [] } }),
    getSaleOrderManager: () => Promise.resolve({ status: 0, data: { list: [] } }),
    getTaskList: () => Promise.resolve({ status: 0, data: [] }),
    getQuestionList: () => Promise.resolve({ status: 0, data: [] }),
    getAjaxDataAnalysis: () => Promise.resolve({ status: 0, data: {} }),
    postOrderDeliver: (p) => Promise.resolve({ status: 0, data: { delivered: true, express_no: p.express_no } }),
  };

  const wpCache = {
    abc1: { exports: { foo: 1 } },
    api_mod: { exports: mockApis },
  };
  const webpackJsonp = [];
  webpackJsonp.push = function (chunk) {
    const modMap = chunk[1];
    const req = () => {};
    req.c = wpCache;
    for (const k of Object.keys(modMap)) {
      modMap[k]({}, {}, req);
    }
    return Array.prototype.push.call(this, chunk);
  };

  const rootEl = {
    id: 'app',
    __vue_app__: {
      config: { globalProperties: { $store: mockStore, $router: { push: () => Promise.resolve(), afterEach: () => {} } } },
    },
  };

  const doc = {
    readyState: 'complete',
    title: '摩点商家后台',
    cookie: 'MDUSERTOKEN=90001#fake_token_for_unit_test',
    body: { innerText: '表格示例内容' },
    getElementById: (id) => (id === 'app' ? rootEl : null),
    querySelector: (sel) => (sel === '#app' ? rootEl : null),
    querySelectorAll: () => [],
    addEventListener: (ev, fn) => { (listeners[ev] ||= []).push(fn); },
  };

  const sandbox = {
    document: doc,
    location: { href: u.href, hostname: u.hostname, pathname: u.pathname, search: u.search },
    webpackJsonp,
    EngineHost: {
      onRpcResult: (reqId, ok, dataJson, err) => rpcResults.push({ reqId, ok, dataJson, err }),
      onEvent: (engine, name, payload) => events.push({ engine, name, payload }),
      beginBase64File: () => 'tok1',
      appendBase64Chunk: () => {},
      finishBase64File: () => {},
    },
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    atob: (b64) => Buffer.from(b64, 'base64').toString('binary'),
    Blob: class MockBlob { constructor(parts, opts) { this.parts = parts; this.type = opts?.type || ''; this.size = 4; } },
    URL: { createObjectURL: () => 'blob:mock' },
    console,
    Promise,
    Date,
    Math,
    JSON,
    Map,
    Uint8Array,
    Object,
    Array,
    Number,
    String,
    Boolean,
    Error,
    RegExp,
    decodeURIComponent,
    encodeURIComponent,
    __MD_ENGINE_ROLE: 'member',
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  return { sandbox, rpcResults, events, mockApis };
}

async function run() {
  await test('静态合规审查：v2引擎与前端零硬编码摩点私有签名密钥或真实账号', () => {
    const allSrc = [engineJs, uiCss, uiHtml, ...Object.values(uiCodeMap)].join('\n');
    assert.ok(!allSrc.includes('MzgxOTg3ZDMZTgxO'), '不得包含摩点私有签名常量');
    assert.ok(!allSrc.includes('MDUSERTOKEN=1'), '不得硬编码真实用户Token');
    assert.ok(uiHtml.includes('/core.js') && uiHtml.includes('/app.js'), 'index.html 正确引入模块化UI脚本');
    assert.ok(uiCss.includes('--brand: #00c4a1'), '浅色薄荷青绿设计Token存在');
  });

  await test('后台引擎：Webpack 特征自发现零硬编码模块ID绑定全部官方API', () => {
    const { sandbox } = makeMockDom();
    vm.runInNewContext(engineJs, sandbox);
    const dict = sandbox.__mdEngineDebug.discoverMemberApis();
    assert.ok(dict, '应自动发现 API 字典');
    assert.equal(typeof dict.getOrderManager, 'function');
    assert.equal(typeof dict.postOrderDeliver, 'function');
  });

  await test('后台引擎：state.get 状态同步与项目列表去重', async () => {
    const { sandbox, rpcResults } = makeMockDom();
    vm.runInNewContext(engineJs, sandbox);
    sandbox.__mdEngineInvoke('req_state_1', 'state.get', '{}');
    await new Promise((r) => setTimeout(r, 40));
    const res = rpcResults.find((x) => x.reqId === 'req_state_1');
    assert.ok(res && res.ok);
    const data = JSON.parse(res.dataJson);
    assert.equal(data.loggedIn, true);
    assert.equal(data.apiReady, true);
    assert.equal(data.user.nickname, '听枫馆');
    assert.equal(data.projects.length, 2, '重复项目 155590 (temp_id空 vs temp_id=0) 必须去重为 1 条');
    assert.equal(data.projects[0].temp_id, '', 'temp_id=0 必须归空');
    assert.ok(data.projects[0].cover.startsWith('https://'), '封面协议自动升级为 https');
    assert.equal(data.unreadIm, 5);
  });

  await test('后台引擎：全量读写 RPC (api.call 读订单 + postOrderDeliver 写发货 + api.batch)', async () => {
    const { sandbox, rpcResults } = makeMockDom();
    vm.runInNewContext(engineJs, sandbox);

    sandbox.__mdEngineInvoke('req_ord', 'api.call', JSON.stringify({ method: 'getOrderManager', params: { pro_id: '162211', page: 1 } }));
    sandbox.__mdEngineInvoke('req_dlv', 'api.call', JSON.stringify({ method: 'postOrderDeliver', params: { pro_id: '162211', express_no: 'SF998877' } }));
    sandbox.__mdEngineInvoke('req_bat', 'api.batch', JSON.stringify({ calls: [{ key: 'o', method: 'getOrderManager', params: { pro_id: '162211' } }] }));

    await new Promise((r) => setTimeout(r, 60));
    const rOrd = rpcResults.find((x) => x.reqId === 'req_ord');
    const rDlv = rpcResults.find((x) => x.reqId === 'req_dlv');
    const rBat = rpcResults.find((x) => x.reqId === 'req_bat');

    assert.ok(rOrd && rOrd.ok);
    assert.equal(JSON.parse(rOrd.dataJson).data.list[0].out_trade_no, 'MD2027001');
    assert.ok(rDlv && rDlv.ok);
    assert.equal(JSON.parse(rDlv.dataJson).data.express_no, 'SF998877');
    assert.ok(rBat && rBat.ok);
    assert.equal(JSON.parse(rBat.dataJson)[0].key, 'o');
  });

  await test('后台引擎：RongIM Vue2 会话快照与文本发送读写桥接', async () => {
    const { sandbox, rpcResults } = makeMockDom('https://account.modian.com/RongIM');
    sandbox.__MD_ENGINE_ROLE = 'im';
    let sentContent = '';
    const imVm = {
      friendList: [{ to_uid: '777', username: '热心支持者', unreadMessageCount: 2, latestMessage: { content: { content: '什么时候发货？' } }, sentTime: 1700000000000 }],
      nowTargetId: 'md_777',
      targetName: '热心支持者',
      messageList: [{ messageUId: 'm1', messageDirection: 2, content: { content: '什么时候发货？' }, sentTime: 1700000000000 }],
      order_total_zhongchou: 1,
      order_total_mall: 0,
      orderList: [{ out_trade_no: 'ZC001', pro_name: '南极大地', money: 299 }],
      send_content: '',
      sendFun() {
        sentContent = this.send_content;
        this.messageList.push({ messageUId: 'm2', messageDirection: 1, content: { content: this.send_content }, sentTime: Date.now() });
      },
    };
    sandbox.document.querySelector = (sel) => (sel === '.home' ? { __vue__: imVm } : null);
    vm.runInNewContext(engineJs, sandbox);

    sandbox.__mdEngineInvoke('im_snap', 'im.snapshot', '{}');
    sandbox.__mdEngineInvoke('im_send', 'im.sendText', JSON.stringify({ text: '下周一开始陆续发出~' }));
    await new Promise((r) => setTimeout(r, 420));

    const sRes = rpcResults.find((x) => x.reqId === 'im_snap');
    assert.ok(sRes && sRes.ok);
    const snap = JSON.parse(sRes.dataJson);
    assert.equal(snap.ready, true);
    assert.equal(snap.friends.length, 1);
    assert.equal(snap.totalUnread, 2);

    const sendRes = rpcResults.find((x) => x.reqId === 'im_send');
    assert.ok(sendRes && sendRes.ok);
    assert.equal(sentContent, '下周一开始陆续发出~');
    assert.equal(JSON.parse(sendRes.dataJson).snapshot.messages.length, 2);
  });

  await test('全新前端：5个JS模块全部语法无误加载并注册完整38+业务页面', () => {
    const appEl = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
    const uiSandbox = {
      document: {
        readyState: 'loading',
        getElementById: () => appEl,
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: () => ({ style: {}, addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [] }),
        addEventListener: () => {},
        body: { appendChild: () => {} },
      },
      localStorage: { getItem: () => '', setItem: () => {} },
      AppHost: { invokeNative: () => {}, invokeEngine: () => {}, notifyUiReady: () => {} },
      setTimeout, clearTimeout, console, Promise, Date, Math, JSON, Object, Array, Number, String, Boolean, Error, RegExp,
    };
    uiSandbox.window = uiSandbox;
    uiSandbox.globalThis = uiSandbox;

    for (const f of uiFiles) {
      vm.runInNewContext(uiCodeMap[f], uiSandbox, { filename: f });
    }

    const MD = uiSandbox.MD;
    assert.ok(MD, 'MD 命名空间已挂载');
    const requiredPages = [
      'overview', 'order', 'deliver', 'deliver_erp', 'after_sale', 'complain',
      'settlement', 'settlement_rate', 'analysis', 'update_list', 'release_update',
      'question', 'link', 'kollist', 'rongim', 'chat_record', 'cs_ai', 'cs_manage',
      'messages', 'user_manage', 'goals', 'goods', 'drawtool', 'vote', 'task',
      'spread', 'gold', 'score', 'payee', 'invoice', 'tax', 'shop_cert',
      'initiate', 'supplement', 'public_page', 'my_shop', 'doc_download',
      'auth_view', 'guide', 'rules', 'digital_collect', 'workspace',
    ];
    for (const pg of requiredPages) {
      assert.equal(typeof MD.Pages[pg], 'function', '缺少重绘页面模块: ' + pg);
    }

    // 验证权限矩阵与 SVG 图表
    const activePro = { id: '162211', status_code: 0, pro_class: '1' };
    const donePro = { id: '150613', status_code: 3, pro_class: '1' };
    assert.equal(MD.isMenuAllowed(activePro, 'deliver'), false);
    assert.equal(MD.isMenuAllowed(donePro, 'deliver'), true);
    const svg = MD.renderLineChart([{ label: '01-01', value: 100 }, { label: '01-02', value: 350 }]);
    assert.ok(svg.includes('<svg') && svg.includes('<polyline'), 'SVG 趋势图正常渲染');

    // 验证前端二次去重与精确契约关键字
    const deduped = MD.dedupeProjects([
      { id: '155590', temp_id: '', name: '赛博朋克红' },
      { id: '155590', temp_id: '0', name: '赛博朋克红' },
      { id: '150613', temp_id: '0', name: '喵影奇谋' },
    ]);
    assert.equal(deduped.length, 2, '前端 dedupeProjects 彻底消除重复项');
    assert.ok(uiCodeMap['pages_core.js'].includes('var listType = 3'), '更新页默认展示 list_type=3 (已发布)');
    assert.ok(uiCodeMap['pages_core.js'].includes('getCpUpdateDetail'), '更新页支持点击调用 getCpUpdateDetail 查看图文正文');
    assert.ok(uiCodeMap['pages_core.js'].includes('getOrderDeliver_info'), '订单详情调用官方 getOrderDeliver_info');
    assert.ok(uiCodeMap['pages_core.js'].includes("key: '202'"), '订单状态筛选对齐官方 202 待发货枚举');
    assert.ok(uiCodeMap['pages_core.js'].includes('o.riqi'), '数据分析对齐官方 riqi/all_money 平行数组');
    assert.ok(uiCodeMap['pages_core.js'].includes('project_id: pid'), '常见问题对齐官方 project_id 字段');
    assert.ok(uiCodeMap['pages_operate.js'].includes('mdTicket_manager'), '发票列表对齐官方 mdTicket_manager');
    assert.ok(uiCodeMap['pages_operate.js'].includes('downloadShopCertificate'), '开店证明支持官方PDF直下');
  });

  await test('全新前端：RPC 总线双向回调与错误处理闭环', async () => {
    const calls = [];
    const uiSandbox = {
      document: { readyState: 'loading', addEventListener: () => {} },
      AppHost: {
        invokeEngine: (reqId, engine, action, payload) => {
          calls.push({ reqId, engine, action, payload });
          setTimeout(() => uiSandbox.__uiReceiveRpc(reqId, true, JSON.stringify({ status: 0, data: { ok: 42 } }), ''), 10);
        },
        invokeNative: () => {},
      },
      setTimeout, clearTimeout, console, Promise, Date, Math, JSON, Object, Array, Number, String, Boolean, Error,
    };
    uiSandbox.window = uiSandbox;
    uiSandbox.globalThis = uiSandbox;
    vm.runInNewContext(uiCodeMap['core.js'], uiSandbox);

    const res = await uiSandbox.MD.apiCall('getOrderManager', { pro_id: '162211' });
    assert.equal(res.data.ok, 42);
    assert.equal(calls[0].engine, 'member');
    assert.equal(calls[0].action, 'api.call');
  });

  await test('端到端页面渲染回归：概览/订单/更新详情/数据分析/任务/发票/涉税/开店证明全链路无异常', async () => {
    const apiLog = [];
    function mockNode() {
      const n = {
        innerHTML: '',
        textContent: '',
        value: '',
        style: {},
        isConnected: true,
        classList: { toggle: () => {}, add: () => {}, remove: () => {} },
        children: [],
        attrs: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        getAttribute(k) { return this.attrs[k] || ''; },
        addEventListener: () => {},
        remove: () => {},
        appendChild: () => {},
        querySelector: () => mockNode(),
        querySelectorAll: () => [],
      };
      return n;
    }

    const uiSandbox = {
      document: {
        readyState: 'loading',
        getElementById: () => mockNode(),
        querySelector: () => mockNode(),
        querySelectorAll: () => [],
        createElement: () => mockNode(),
        addEventListener: () => {},
        body: mockNode(),
      },
      localStorage: { getItem: () => '', setItem: () => {} },
      AppHost: {
        notifyUiReady: () => {},
        invokeNative: (reqId, action) => {
          setTimeout(() => uiSandbox.__uiReceiveRpc(reqId, true, JSON.stringify({ ok: true }), ''), 5);
        },
        invokeEngine: (reqId, engine, action, payloadJson) => {
          const p = JSON.parse(payloadJson || '{}');
          const respond = (data) => setTimeout(() => uiSandbox.__uiReceiveRpc(reqId, true, JSON.stringify(data), ''), 5);
          if (action === 'api.call') {
            apiLog.push({ method: p.method, params: p.params });
            if (p.method === 'getCpUpdateList') {
              respond({ status: 0, data: [{ id: '901', title: '骰子正在陆续发出', release_time: '2027-01-02 21:58:21', logo: '//p6.moimg.net/u.jpg' }] });
            } else if (p.method === 'getCpUpdateDetail') {
              respond({ status: 0, data: { id: '901', title: '骰子正在陆续发出', result_view: 0, content: '<p>完整图文正文</p>' } });
            } else if (p.method === 'getAjaxDataAnalysis') {
              respond({ status: 0, data: { riqi: ['11-01', '11-02'], all_money: [1000, 2000], net_money: [980, 1950], refund_money: [20, 50], all_order: [10, 20], independent: [9, 18], md_plan: [{ name: '来自摩点首页', value: 20 }] } });
            } else if (p.method === 'getOrderManager') {
              respond({ status: 0, data: { total: 1, list: [{ order_id: 'MD001', order_status_name: '待发货', pay_money: 198, reward_title: '典藏版' }] } });
            } else if (p.method === 'getQuestionList') {
              respond({ status: 0, data: { list: [{ id: 1, question: '何时发货', reply: '1月中旬' }] } });
            } else if (p.method === 'mdTicket_manager') {
              respond({ status: 0, data: { list: [{ ticket_no: 'TK1', title: '听枫馆', money: 1000 }] } });
            } else if (p.method === 'getTaxSubjects') {
              respond({ status: 0, data: [{ subject_id: 'S1', subject_type: 'company', subject_name: '听枫馆' }] });
            } else if (p.method === 'getTaxIncomes') {
              respond({ status: 0, data: { list: [{ month: '2027-01', income: 5000 }] } });
            } else {
              respond({ status: 0, data: { list: [] } });
            }
          } else if (action === 'api.batch') {
            const results = (p.calls || []).map((c) => {
              apiLog.push({ method: c.method, params: c.params });
              if (c.method === 'getTaskList') return { key: c.key, ok: true, data: { status: 0, data: { week_task_list: [{ task_id: 1, task_name: '发更新', prize: 100 }] } } };
              if (c.method === 'getOrderStatistics') return { key: c.key, ok: true, data: { status: 0, data: { total: 956, await_deliver: 120, partial_deliver: 8 } } };
              if (c.method === 'getCpAdminProjectInfo') return { key: c.key, ok: true, data: { status: 0, data: { title: '喵影奇谋', backer_money: 215800, goal: 30000 } } };
              return { key: c.key, ok: true, data: { status: 0, data: {} } };
            });
            respond(results);
          } else {
            respond({ ready: true, friends: [], messages: [], orders: [] });
          }
        },
      },
      setTimeout, clearTimeout, console, Promise, Date, Math, JSON, Object, Array, Number, String, Boolean, Error, RegExp,
    };
    uiSandbox.window = uiSandbox;
    uiSandbox.globalThis = uiSandbox;
    for (const f of uiFiles) vm.runInNewContext(uiCodeMap[f], uiSandbox, { filename: f });

    const MD = uiSandbox.MD;
    MD.Store.loggedIn = true;
    MD.Store.currentProject = { id: '150613', temp_id: '', name: '喵影奇谋', status_code: 3, status_text: '众筹成功' };
    MD.Store.projects = [MD.Store.currentProject];

    const pagesToRender = ['overview', 'order', 'update_list', 'analysis', 'question', 'task', 'invoice', 'tax', 'shop_cert', 'workspace'];
    const hosts = {};
    for (const pg of pagesToRender) {
      hosts[pg] = mockNode();
      MD.Pages[pg](hosts[pg], {});
    }
    await new Promise((r) => setTimeout(r, 80));

    // 校验关键页面发起的官方接口与精确入参
    const updCall = apiLog.find((c) => c.method === 'getCpUpdateList');
    assert.ok(updCall && updCall.params.list_type === 3, '更新页默认必须请求 list_type=3 (已发布)');
    const qaCall = apiLog.find((c) => c.method === 'getQuestionList');
    assert.ok(qaCall && qaCall.params.project_id === '150613', '常见问题必须传 project_id');
    assert.ok(hosts.overview.innerHTML.includes('215,800'), '概览页正确渲染已筹金额');
    assert.ok(hosts.overview.innerHTML.includes('956'), '概览页正确渲染订单总数');
    assert.ok(hosts.analysis.innerHTML.includes('<svg') && hosts.analysis.innerHTML.includes('摩点首页'), '数据分析页正确渲染SVG趋势图和渠道来源');
    assert.ok(hosts.task.innerHTML.includes('发更新'), '任务中心正确展开 week_task_list');
    assert.ok(hosts.shop_cert.innerHTML.includes('下载开店证明 PDF'), '开店证明提供官方PDF直下按钮');
  });

  console.log(`\n=== ALL V2 ENGINE & UI TESTS PASSED (${passed}/${passed}) ===`);
}

run().catch((e) => {
  console.error('TEST FAILED:', e);
  process.exit(1);
});
