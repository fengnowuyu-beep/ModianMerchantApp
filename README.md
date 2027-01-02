<p align="center">
  <img src="docs/logo.png" width="108" alt="摩点·听枫商家版 Logo" />
</p>

# 摩点·听枫商家版 v2.0（ModianMerchantApp）

![License: MIT](https://img.shields.io/badge/License-MIT-00C4A1.svg)
![Platform: Android](https://img.shields.io/badge/Platform-Android%207.0%2B%20(API%2024--34)-2563EB.svg)
![Version: v2.0.0](https://img.shields.io/badge/Version-v2.0.0-00C4A1.svg)

面向摩点创作者/商家的**非官方第三方安卓移动商管客户端**。v2.0完成彻底的**双WebView前后端分离重构**：
- **前台全新重绘UI（`UiWebView`）**：彻底抛弃“在PC网页上打CSS补丁”的旧模式，按真正的手机App体验从零重绘清新浅色现代商管界面，覆盖全部38个后台模块；
- **后台本地隐藏引擎（`EnginePoolManager`）**：摩点官方原版网页退居手机本地后台运行，负责维持登录态Cookie、合法执行官方页面内置读写接口、保持融云客服（`RongIM`）实时长连接；**零外部中转服务器、零私有签名代码复制、账号凭据100%留在本机**；
- **全量读写闭环+原版安全舱兜底**：支持用户主动触发的全部读/写操作（订单查询与导出、单笔与Excel批量发货、售后审批、工单回复、移动端图文富文本发更新、客服实时文字/图片/卡片收发、问答/解锁目标/任务金币/投票/活动报名等）；遇到登录滑块验证或极端情况可一键切出原版安全舱应急。

> [!IMPORTANT]
> **非官方与商标免责声明（Unofficial Disclaimer）**
>
> - 本项目为独立的开源第三方创作者辅助工具，**与摩点官方（北京摩点会想科技有限公司）无任何隶属、授权、背书或合作关系**。
> - **「摩点」名称及相关商标、平台界面与服务内容权利均归其原权利人所有。**
> - 本软件不包含、不复制、不分发摩点任何私有前端源码或接口签名算法；所有业务请求均在用户本机后台隐藏WebView加载的官方网页运行时内合法触发。
> - 本项目按`MIT License`以「现状（AS IS）」开源提供。**支持用户主动点击触发的完整读/写操作，但绝不会背着用户自动提交、修改或删除后台任何数据。**

---

## 一、v2.0 核心架构亮点

1. **三层彻底解耦架构**（详见[docs/V2_ARCHITECTURE_AND_API_CONTRACT.md](docs/V2_ARCHITECTURE_AND_API_CONTRACT.md)）
   - **前台全新UI层（`assets/ui/`）**：通过虚拟同源`https://ui.modianmerchant.local/`加载本地独立移动端前端，采用清新薄荷青绿浅色卡片设计系统，支持原生级底部6Tab、项目切换抽屉、轻量SVG趋势折线图、移动端图文富文本编辑器与三层客服聊天室。
   - **Android原生中枢层（Java）**：双向异步RPC消息总线、多账号Android Keystore AES-GCM加密保险库、MediaStore大文件与CSV/Excel导出分享、原生相册/文件上传、GitHub Release应用内更新与原版安全舱调度。
   - **后台隐藏引擎池（`member` / `im` / `subsite`）**：主业务引擎常驻、客服引擎独立保活不断线、子站引擎按需加载；通过Webpack运行时特征自动发现绑定官方页面API，天然抗前端发版Hash变化。

2. **全量38个后台模块全读写覆盖**
   - **项目核心**：项目概览（进度环/快捷入口/售后电话修改）、数据分析（SVG趋势图）、解锁目标（增改）、常见问题（增删改）、编辑/发起项目、前台主页。
   - **订单与履约**：订单管理（筛选/搜索/详情复制/导出）、发货管理（单笔填单/Excel批量上传）、ERP发货（SKU映射读写）、售后管理（同意/驳回审批）、工单管理（异常回复）、结算管理与费率、客户分组。
   - **内容与运营**：项目更新（已发布/草稿/待发布管理）、创建更新（移动端图文富文本编辑器+选图插入+草稿/定时/发布）、宣传与达人推广链接、抽奖与种草、投票问卷、商品管理、任务中心（一键领金币）、推广记录与服务、活动报名。
   - **在线客服与财务子站**：在线客服（独立保活三层手机聊天室：会话列表/气泡消息与发图发卡片/买家订单）、聊天记录、智能客服、客服管理、站内通知、收款账户、发票管理、涉税信息报送、开店证明、补充协议、我的小店、公共文档下载、实名认证、运营指南与平台规则。

3. **多账号加密保险库与原版安全舱**
   - 已登录账号自动捕获多域Cookie快照实现**免密秒切**；支持预存备注/手机号/密码在登录安全舱自动预填；全部敏感字段经**Android Keystore `AES/GCM/NoPadding`本机加密**。
   - 顶栏右上角常驻「**原版**」安全舱入口：登录验证码自动唤起并在登录成功后自动收起切回新版；任何页面需要复杂原版操作时均可一键切出应急。

---

## 二、目录结构

```text
ModianMerchantApp/
├── AndroidManifest.xml
├── build.ps1                                   # 零Gradle一键编译、对齐、签名与验签脚本
├── docs/
│   ├── logo.png
│   └── V2_ARCHITECTURE_AND_API_CONTRACT.md     # v2.0 双WebView架构蓝图与全站接口契约
├── assets/
│   ├── engine_runtime.js                       # 后台隐藏引擎统一运行时（API自发现+RPC+RongIM+子站桥接）
│   ├── ui/                                     # 全新重绘清新浅色移动端前端（零外部CDN依赖）
│   │   ├── index.html
│   │   ├── styles.css
│   │   ├── core.js                             # 双向RPC总线、权限矩阵、SVG图表、原生弹窗组件
│   │   ├── pages_core.js                       # 概览/订单/发货/ERP/售后/工单/结算/分析/更新编辑器/问答/链接
│   │   ├── pages_service.js                    # 在线客服三层聊天室/站内通知/通用跨域子站读写引擎
│   │   ├── pages_operate.js                    # 运营工具/财务账户/项目发起/长尾子站全量模块
│   │   └── app.js                              # 6Tab主壳、工作台、登录欢迎页、返回键路由栈
│   ├── modian_bridge.js                        # 原版安全舱应急辅助脚本
│   └── modian_mobile.css                       # 原版安全舱应急样式表
├── src/com/maplewhisper/modianmerchant/
│   ├── MainActivity.java                       # v2.0 双WebView总控与原生能力中枢
│   ├── EnginePoolManager.java                  # 后台隐藏三引擎池与安全舱调度器
│   ├── UiWebViewManager.java                   # 前台虚拟同源本地UI容器
│   ├── AccountVaultManager.java                # 多账号Keystore AES-GCM加密保险库
│   ├── AppUpdateChecker.java                   # GitHub Release检测、下载与覆盖安装
│   ├── ApkInstallProvider.java                 # 只读更新APK安装通道
│   ├── DownloadStoreHelper.java                # MediaStore导出下载与打开/分享管理
│   ├── ModianRoutes.java                       # 全站路由目录、状态码与权限矩阵
│   ├── ProjectModel.java
│   ├── AssetUtils.java
│   └── ImageLoader.java
└── tests/
    ├── test_v2_engine_and_ui.mjs               # v2.0 引擎运行时与全新UI自动化测试
    ├── test_bridge.mjs                         # 安全舱兼容脚本测试
    └── RouteAndModelTest.java                  # JDK核心路由/账号/更新单元测试
```

---

## 三、从源码构建与运行测试

仅需**JDK17+**、**Android SDK（API35、`build-tools 35.0.0`）**、**Python3**与**Node.js**：

```powershell
# 1. 一键编译、对齐、签名与验签
pwsh -NoProfile -ExecutionPolicy Bypass -File .\build.ps1

# 2. 运行 v2.0 引擎与全新前端自动化测试
node .\tests\test_v2_engine_and_ui.mjs

# 3. 运行原版安全舱脚本测试
node .\tests\test_bridge.mjs

# 4. 运行 Java 核心单元测试
javac -encoding UTF-8 -cp "build\classes;$env:ANDROID_SDK_ROOT\platforms\android-35\android.jar" -d build\test-classes tests\RouteAndModelTest.java
java -cp "build\classes;build\test-classes;$env:ANDROID_SDK_ROOT\platforms\android-35\android.jar" RouteAndModelTest
```

---

## 四、开源协议

本项目基于[MIT License](LICENSE)开源。
