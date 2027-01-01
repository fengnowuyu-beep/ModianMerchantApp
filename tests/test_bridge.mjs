// 自动化单元测试：验证 modian_bridge.js 与 modian_mobile.css
// 运行方式：node tests/test_bridge.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const bridgeSrc = fs.readFileSync(path.join(root, 'assets', 'modian_bridge.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'assets', 'modian_mobile.css'), 'utf8');

// 1. 静态检查 CSS：大括号成对平衡、无未闭合注释、覆盖核心 PC 固定宽类
let brace = 0;
for (const ch of cssSrc) {
  if (ch === '{') brace++;
  else if (ch === '}') brace--;
  assert.ok(brace >= 0, 'CSS 大括号出现多余右括号');
}
assert.equal(brace, 0, 'CSS 大括号未闭合');
for (const mustHave of [
  '#initiate_header',
  '.pc-wrap',
  '.mian-box',
  '.index-wrap-big',
  '.update_inner',
  '.member_inner',
  '.erp_inner',
  '.el-table',
  '.el-dialog',
  '.el-drawer',
  '.el-date-range-picker',
  '.tox-tinymce',
  '[data-md-fluid="1"]',
  'html.md-app-mobile.md-host-member',
  'html.md-app-mobile.md-host-subsite',
  'html.md-app-mobile.md-page-rongim',
  'html.md-app-mobile.md-page-chatrecord',
  'html.md-app-mobile.md-page-cs',
  'html.md-app-mobile.md-page-msglist',
  '.md-deliver-split',
  '.md-update-preview-box',
  '#md-im-send-btn',
  '#md-im-back-btn',
  '#md-im-orders-btn',
  '#md-im-order-back',
  '.md-im-page-header',
  '.md-im-flex-parent',
]) {
  assert.ok(cssSrc.includes(mustHave), `CSS 缺少关键选择器: ${mustHave}`);
}
// 确认 chat 模式下不再依赖易失效的直接子代 .home > .header，并启用 fixed 全屏贴合防止输入框被裁切
assert.ok(!cssSrc.includes('[data-md-im-pane="chat"] .home > .header'), '不应再依赖 .home > .header 隐藏聊天大 header');
assert.ok(!cssSrc.includes('[data-md-im-pane="orders"] .home > .header'), '不应再依赖 .home > .header 隐藏订单大 header');
assert.ok(/\[data-md-im-pane="chat"\]\s+\.home\s+\.center[\s\S]*?position:\s*fixed\s*!important;/.test(cssSrc), 'chat 模式 .center 应固定贴合视口四边');
assert.ok(/#md-im-send-btn\s*\{[\s\S]*?position:\s*static\s*!important;/.test(cssSrc), '发送按钮应改为稳健 Flex 子项而非绝对定位');
assert.ok(/\.inputField\s+\.input\s+textarea\s*\{[\s\S]*?pointer-events:\s*auto\s*!important;/.test(cssSrc), '聊天输入框必须确保可点击聚焦');
// 确认窄屏下 .tips-pop 不再强制单行裁切，且无重复定义 .chats-box grid-template-areas
assert.equal((cssSrc.match(/grid-template-areas:\s*none\s*!important;/g) || []).length, 2, '仅图表与结算卡片各保留1处 grid-template-areas: none');
assert.ok(!/\.tips-pop\s*\{[^}]*white-space:\s*nowrap/s.test(cssSrc), '.tips-pop 不应强制 nowrap 导致窄屏裁切');
console.log('[PASS] CSS 静态结构、去重与关键选择器校验通过');

// 2. 构建轻量 DOM + Vue3 Store 沙箱
function makeClassList() {
  const set = new Set();
  return {
    add: (...xs) => xs.forEach((x) => set.add(x)),
    remove: (...xs) => xs.forEach((x) => set.delete(x)),
    contains: (x) => set.has(x),
    list: () => [...set],
  };
}

function makeEl(tag, attrs = {}, style = {}, className = '') {
  const attrMap = new Map(Object.entries(attrs));
  return {
    tagName: tag.toUpperCase(),
    className,
    style: { ...style },
    children: [],
    textContent: '',
    classList: makeClassList(),
    setAttribute: (k, v) => attrMap.set(k, String(v)),
    getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
    appendChild(c) { this.children.push(c); return c; },
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

const pushedRoutes = [];
const syncEvents = [];
const savedChunks = [];
const finalFiles = [];
const sessionStore = new Map();

const styleElMap = new Map();
const headEl = makeEl('head');
let viewportMeta = null;
headEl.appendChild = (el) => {
  headEl.children.push(el);
  if (el.id) styleElMap.set(el.id, el);
  if (el.getAttribute('name') === 'viewport') viewportMeta = el;
  return el;
};

const wideDiv = makeEl('div', {}, { width: '980px' }, 'custom-panel');
const tableEl = makeEl('table', {}, { width: '1200px' }, 'raw-table');
const canvasEl = makeEl('canvas', {}, { width: '600px' }, '');
const bodyEl = makeEl('body');
bodyEl.querySelectorAll = (sel) => {
  if (sel === '[style*="width"]') return [wideDiv, tableEl, canvasEl];
  return [];
};

const mockStore = {
  state: {
    user: {
      user_id: '10086',
      userDetail: { nickname: '听枫馆测试店', icon: 'https://p6.moimg.net/avatar.png' },
    },
    project: {
      firstProList: [
        {
          id: 162211,
          temp_id: 0,
          name: '《诡镇奇谈TRPG：南极大地》（众筹中）',
          wb_logo_1: 'https://p6.moimg.net/arkham.jpg',
          status_code: 0,
          status_txt: '众筹中',
          pro_class: '1',
        },
        {
          id: 150613,
          temp_id: 0,
          name: '《猫！喵影奇谋》（已完成）',
          wb_logo_1: 'https://p6.moimg.net/cat.jpg',
          status_code: 3,
          status_txt: '众筹成功',
          pro_class: '1',
        },
      ],
      proList: [
        // 故意重复一项验证去重
        {
          id: 162211,
          temp_id: 0,
          name: '《诡镇奇谈TRPG：南极大地》（众筹中）',
          wb_logo_1: 'https://p6.moimg.net/arkham.jpg',
          status_code: 0,
          status_txt: '众筹中',
          pro_class: '1',
        },
      ],
      proInfo: {
        id: 162211,
        info: {
          id: 162211,
          name: '《诡镇奇谈TRPG：南极大地》（众筹中）',
          status_code: 0,
          status_txt: '众筹中',
        },
      },
    },
    message: { messageNum: 4 },
    im: { unreadCount: 2 },
  },
};

const replacedRoutes = [];
const localStore = new Map();
const mockRouter = {
  afterEachHooks: [],
  afterEach(fn) { this.afterEachHooks.push(fn); },
  push(to) { pushedRoutes.push(to); return Promise.resolve(); },
  replace(to) { replacedRoutes.push(to); return Promise.resolve(); },
};

const appRoot = {
  __vue_app__: { config: { globalProperties: { $store: mockStore, $router: mockRouter } } },
};

const doc = {
  cookie: 'MDUSERTOKEN=10086#fake_token_for_unit_test',
  title: '项目概览',
  documentElement: makeEl('html'),
  head: headEl,
  body: bodyEl,
  getElementById: (id) => {
    if (id === 'app') return appRoot;
    return styleElMap.get(id) || null;
  },
  querySelector: (sel) => {
    if (sel === '#app') return appRoot;
    if (sel === 'meta[name="viewport"]') return viewportMeta;
    return null;
  },
  createElement: (tag) => makeEl(tag),
  addEventListener: () => {},
};

let resizedCount = 0;
const win = {
  document: doc,
  location: { hostname: 'member.modian.com', pathname: '/project_manage/index/162211', search: '', href: 'https://member.modian.com/project_manage/index/162211' },
  localStorage: {
    getItem: (k) => (localStore.has(k) ? localStore.get(k) : null),
    setItem: (k, v) => localStore.set(k, String(v)),
    removeItem: (k) => localStore.delete(k),
  },
  sessionStorage: {
    setItem: (k, v) => sessionStore.set(k, v),
    removeItem: (k) => sessionStore.delete(k),
    getItem: (k) => sessionStore.get(k) || null,
  },
  URL: { createObjectURL: () => 'blob:https://member.modian.com/test-blob' },
  HTMLAnchorElement: function () {},
  Event: function (t) { this.type = t; },
  dispatchEvent: (e) => { if (e && e.type === 'resize') resizedCount++; },
  addEventListener: () => {},
  btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  setTimeout: (fn) => { fn(); return 1; },
  clearTimeout: () => {},
  ModianBridge: {
    onStateSync: (json) => syncEvents.push(JSON.parse(json)),
    beginBase64File: (name, mime) => {
      const tok = 'tok-' + (finalFiles.length + 1);
      savedChunks.push({ tok, name, mime, chunks: [] });
      return tok;
    },
    appendBase64Chunk: (tok, chunk) => {
      const entry = savedChunks.find((x) => x.tok === tok);
      entry.chunks.push(chunk);
    },
    finishBase64File: (tok) => {
      const entry = savedChunks.find((x) => x.tok === tok);
      finalFiles.push({ ...entry, body: entry.chunks.join('') });
    },
    showToast: () => {},
  },
};
win.HTMLAnchorElement.prototype = { click() {} };
win.window = win;

vm.runInNewContext(bridgeSrc, win, { filename: 'modian_bridge.js' });

// 3. 测试主域名分类
assert.equal(win.__modianDebug.classifyHost('member.modian.com'), 'member');
win.location.hostname = 'account.modian.com';
win.location.pathname = '/';
assert.equal(win.__modianDebug.classifyHost('account.modian.com'), 'login');
win.location.hostname = 'center.modian.com';
win.location.pathname = '/ucenter/user_manage';
assert.equal(win.__modianDebug.classifyHost('center.modian.com'), 'subsite');
win.location.hostname = 'member.modian.com';
win.location.pathname = '/project_manage/index/162211';
console.log('[PASS] 主机域名分类校验通过');

// 4. 测试只读 Vuex 状态采集与去重
const st = win.__modianDebug.collectReadOnlyState();
assert.equal(st.loggedIn, true);
assert.equal(st.user.nickname, '听枫馆测试店');
assert.equal(st.unreadMsg, 4);
assert.equal(st.unreadIm, 2);
assert.equal(st.projects.length, 2, '重复项目应被去重为 2 个');
assert.equal(st.projects[0].status_code, 0);
assert.equal(st.projects[1].status_code, 3);
assert.equal(st.currentProjectId, '162211');
console.log('[PASS] 只读 Vuex 状态同步与项目去重校验通过');

// 5. 测试适配模式 / PC 模式切换 & 布局守护
win.__modianSetMode('mobile', cssSrc);
assert.equal(doc.documentElement.classList.contains('md-app-mobile'), true);
assert.ok(viewportMeta.getAttribute('content').includes('width=device-width'));
assert.equal(wideDiv.getAttribute('data-md-fluid'), '1', '普通大宽 div 应被标记 data-md-fluid');
assert.equal(tableEl.getAttribute('data-md-fluid'), null, 'TABLE 标签不应被强改');
assert.equal(canvasEl.getAttribute('data-md-fluid'), null, 'CANVAS 标签不应被强改');
assert.ok(resizedCount >= 1, '检测到图表时应触发 resize 重绘');

win.__modianSetMode('desktop', cssSrc);
assert.equal(doc.documentElement.classList.contains('md-app-mobile'), false);
assert.ok(viewportMeta.getAttribute('content').includes('width=1280'));
console.log('[PASS] 手机适配 / PC 原版双模式与动态布局守护校验通过');

// 6. 测试 SPA 瞬切路由 & 切项目
win.__modianAppNavigate('/project_manage/order/150613');
win.__modianSelectProject('150613', '', '/project_manage/deliver/150613');
assert.deepEqual(pushedRoutes, ['/project_manage/order/150613', '/project_manage/deliver/150613']);
assert.equal(win.sessionStorage.getItem('isTemp'), null);
win.__modianSelectProject('0', '9998', '');
assert.equal(win.sessionStorage.getItem('isTemp'), 'true');
assert.equal(pushedRoutes[2], '/project_manage/index/temp/9998');
console.log('[PASS] SPA 路由瞬切与项目切换校验通过');

// 7. 测试中文 data: URL 导出（UTF-8 无报错）
let dataExport = null;
const origSend = win.__modianDebug.sendBase64ToNative;
const csvDataUrl = 'data:text/csv;charset=utf-8,' + encodeURIComponent('订单号,收件人\n1001,张三');
const handled = win.__modianDebug.interceptDownloadAnchor({
  getAttribute: (k) => (k === 'href' ? csvDataUrl : k === 'download' ? '中文订单.csv' : null),
  href: csvDataUrl,
  download: '中文订单.csv',
});
assert.equal(handled, true);
assert.equal(finalFiles.length, 1);
assert.equal(finalFiles[0].name, '中文订单.csv');
assert.equal(Buffer.from(finalFiles[0].body, 'base64').toString('utf8'), '订单号,收件人\n1001,张三');
console.log('[PASS] 中文 CSV data: URL 导出校验通过');

// 8. 测试大文件分片 Blob 导出（> 1.2MB，至少 3 片规避 Binder 1MB 上限）
const bigBase64 = 'A'.repeat(1300 * 1024);
const sent = origSend(
  'orders_2027.xlsx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  bigBase64
);
assert.equal(sent, true);
assert.equal(finalFiles.length, 2);
assert.equal(finalFiles[1].chunks.length, 3, '1.3MB Base64 应切分为 3 片（512KB/片）');
assert.equal(finalFiles[1].body.length, bigBase64.length);
assert.equal(finalFiles[1].name, 'orders_2027.xlsx');
console.log('[PASS] 大文件分片导出拦截校验通过');

// 9. 测试首页空父路由自愈跳转（避免点掉通知后主面板空白）
replacedRoutes.length = 0;
win.location.hostname = 'member.modian.com';
win.location.pathname = '/project_manage/index';
win.__modianDebug.ensureMemberHomeLanded();
assert.equal(replacedRoutes[0], '/project_manage/index/162211', '空父路由应自动跳转首个项目概览');
win.location.pathname = '/project_manage/order/162211';
win.__modianDebug.ensureMemberHomeLanded();
assert.equal(replacedRoutes.length, 1, '已在具体业务页不应重复跳转');
console.log('[PASS] 首页空父路由自愈跳转校验通过');

// 10. 测试通知弹窗关闭记忆与跨路由去重（不调用后台已读写接口）
let closeClicked = 0;
const closeListeners = [];
const notifyNode = {
  style: {
    props: {},
    setProperty(k, v) { this.props[k] = v; },
  },
  addEventListener: () => {},
  querySelector(sel) {
    if (sel === '.el-notification__title') return { textContent: '众筹售后登记通知' };
    if (sel === '.el-notification__content') return { textContent: '您有1条新的售后登记(10924978) 查看详情 设为已读 查看全部' };
    if (sel === '.el-notification__closeBtn') {
      return {
        addEventListener: (ev, fn) => { if (ev === 'click') closeListeners.push(fn); },
        click: () => { closeClicked++; },
      };
    }
    return null;
  },
  querySelectorAll: () => [],
};
const origBodyQsa = bodyEl.querySelectorAll;
bodyEl.querySelectorAll = (sel) => (sel === '.el-notification' ? [notifyNode] : origBodyQsa(sel));
win.__modianDebug.processNotifications();
assert.equal(closeListeners.length, 1, '应绑定关闭按钮记忆事件');
// 模拟用户手动点 × 关闭一次
closeListeners[0]();
// 模拟切页后同条通知再次渲染
const notifyNode2 = {
  style: { props: {}, setProperty(k, v) { this.props[k] = v; } },
  addEventListener: () => {},
  querySelector: (sel) => notifyNode.querySelector(sel),
  querySelectorAll: () => [],
};
bodyEl.querySelectorAll = (sel) => (sel === '.el-notification' ? [notifyNode2] : origBodyQsa(sel));
win.__modianDebug.processNotifications();
assert.equal(notifyNode2.style.props.display, 'none', '已关闭通知切页再现时应被立即隐藏');
assert.equal(closeClicked, 1, '已关闭通知应自动触发前端关闭移除');
bodyEl.querySelectorAll = origBodyQsa;
console.log('[PASS] 通知关闭记忆与去重不复弹校验通过');

// 11. 测试 RongIM 页面标记、三视图切换、物理返回键与发送按钮
assert.equal(win.__modianDebug.classifyPage('account.modian.com', '/RongIM'), 'rongim');
assert.equal(win.__modianDebug.classifyPage('account.modian.com', '/ChatRecord'), 'chatrecord');
assert.equal(win.__modianDebug.classifyPage('account.modian.com', '/CustomerService/aiChat'), 'cs');
assert.equal(win.__modianDebug.classifyPage('www.modian.com', '/message/list'), 'msglist');

doc.documentElement.classList.add('md-app-mobile', 'md-page-rongim');
let sendFunCalled = 0;
let lastSendEvent = null;
const mockTextarea = {
  value: '您好，已为您安排补发',
  parentNode: { __vue__: { sendFun: (ev) => { sendFunCalled++; lastSendEvent = ev; } } },
  dispatchEvent: () => {},
};
const origDocQs = doc.querySelector;
doc.querySelector = (sel) => {
  if (sel === '.talkSession .inputField .input textarea') return mockTextarea;
  return origDocQs(sel);
};
win.__modianDebug.setImPane('orders');
assert.equal(doc.documentElement.getAttribute('data-md-im-pane'), 'orders');
assert.equal(win.__modianHandleBack(), 'handled');
assert.equal(doc.documentElement.getAttribute('data-md-im-pane'), 'chat', '返回键应从买家订单退回对话窗口');
assert.equal(win.__modianHandleBack(), 'handled');
assert.equal(doc.documentElement.getAttribute('data-md-im-pane'), 'list', '返回键应从对话窗口退回会话列表');
assert.equal(win.__modianHandleBack(), '', '在会话列表时交回原生返回逻辑');
assert.equal(win.__modianDebug.triggerRongImSend(), true);
assert.equal(sendFunCalled, 1, '手机发送按钮应触发 Vue sendFun');
assert.ok(lastSendEvent && lastSendEvent.keyCode === 13 && lastSendEvent.key === 'Enter', '发送事件应包含 keyCode=13 与 key=Enter');
doc.querySelector = origDocQs;
console.log('[PASS] RongIM 三视图切换、返回键联动与发送按钮校验通过');

// 12. 测试登录页自动切换密码 Tab 并预填账号密码
let tabClicked = false;
const mockPhone = { value: '', dispatchEvent: () => {} };
const mockPwd = { value: '', dispatchEvent: () => {} };
doc.querySelectorAll = (sel) => (sel.includes('.tab') ? [{ textContent: '账号密码登录', click: () => { tabClicked = true; } }] : []);
doc.querySelector = (sel) => {
  if (sel.includes('.m_account')) return mockPhone;
  if (sel.includes('password')) return mockPwd;
  return origDocQs(sel);
};
assert.equal(win.__modianFillLogin('13800001111', 'SecretPass!'), 'filled');
assert.equal(tabClicked, true, '应自动切换到账号密码登录Tab');
assert.equal(mockPhone.value, '13800001111');
assert.equal(mockPwd.value, 'SecretPass!');
doc.querySelector = origDocQs;
console.log('[PASS] 登录页自动预填手机号与密码校验通过');

// 13. 确认脚本不包含任何自动点击提交/删除/设为已读等写操作
assert.ok(!/\.submit\s*\(/.test(bridgeSrc), '严禁包含 form.submit() 自动提交');
assert.ok(!/['"](DELETE|PUT|PATCH|POST)['"]/i.test(bridgeSrc), '严禁包含写操作 HTTP 方法字符串');
assert.ok(!/setPCMessageRead/.test(bridgeSrc), '严禁自动调用后台设为已读接口');
console.log('[PASS] 只读安全红线静态审查通过');
console.log('\n=== ALL BRIDGE TESTS PASSED (13/13) ===');
