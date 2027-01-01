<p align="center">
  <img src="docs/logo.png" width="108" alt="摩点·听枫商家版 Logo" />
</p>

# 摩点·听枫商家版（ModianMerchantApp）

![License: MIT](https://img.shields.io/badge/License-MIT-00C4A1.svg)
![Platform: Android](https://img.shields.io/badge/Platform-Android%207.0%2B%20(API%2024--34)-2563EB.svg)
![Latest Release](https://img.shields.io/github/v/release/fengnowuyu-beep/ModianMerchantApp?color=FF9A2B&label=Release)

面向摩点创作者/商家的**非官方第三方安卓管理辅助浏览器**。底层基于增强型Android WebView完整承载摩点官方网页后台（`member.modian.com`及客服/账户等相关子域），外层采用纯原生Android界面包装，解决手机浏览器打开PC固定宽度后台错乱、客服页面难以操作、多窗口跳转失效、导出Excel失败、多账号切换繁琐等问题。

> [!IMPORTANT]
> **非官方与商标免责声明（Unofficial Disclaimer）**
>
> - 本项目为独立的开源第三方创作者辅助工具，**与摩点官方（北京摩点会想科技有限公司）无任何隶属、授权、背书或合作关系**。
> - **「摩点」名称及相关商标、平台界面与服务内容权利均归其原权利人所有。**
> - 本软件不包含、不复制、不分发摩点任何私有前端源码、接口签名算法或官方素材；所有移动端优化均通过前端CSS重排与标准WebView容器实现。
> - 本项目按`MIT License`以「现状（AS IS）」开源提供，仅作学习与创作者日常移动办公辅助之用，使用风险自担；**应用绝不会自动提交、修改或删除你摩点后台的任何项目、订单或消息已读状态**。

---

## 一、下载与安装

- **直接下载最新APK**：前往[GitHub Releases](https://github.com/fengnowuyu-beep/ModianMerchantApp/releases/latest)下载`ModianMerchant-vX.Y.Z.apk`。
- **系统要求**：Android7.0（API24）及以上（`targetSdkVersion=34`，`compileSdkVersion=35`）。
- **包名**：`com.maplewhisper.modianmerchant`
- **体积**：约140KB（纯Android Framework编写，零第三方臃肿SDK）。
- **权限说明**（最小化）：
  - `INTERNET` / `ACCESS_NETWORK_STATE`：加载摩点官方网页后台及检查GitHub Release更新。
  - `REQUEST_INSTALL_PACKAGES`：仅用于用户主动点击「立即下载安装」新版APK时调起系统安装器覆盖升级。
  - `WRITE_EXTERNAL_STORAGE`（`maxSdkVersion="28"`）：仅限Android9及以下下载导出文件；Android10+走`MediaStore.Downloads`无需存储权限。

---

## 二、核心功能一览

### 1. 底部6Tab原生导航+项目切换胶囊
- 底部固定6Tab：**`概览` | `订单` | `履约` | `运营` | `客服` | `工作台`**，实时未读消息角标直接显示在「客服」Tab上。
- 顶栏左上角**项目切换胶囊**自动只读同步账号下的全部项目（带封面、状态色标与搜索），跨项目切换时智能保留当前子模块（例如在订单页切项目直达新项目订单；若目标项目状态未开放该功能则自动回概览并友好提示）。
- 工作台页以原生双列卡片聚合30+后台模块，严格遵循摩点项目状态权限规则（众筹中/预热/众筹成功/草稿/微打赏）。

### 2. 全站移动端自适应+PC原版随时互切
- 默认「**适配模式**」：自动隐藏PC顶栏、左侧栏、页脚与桌面悬浮窗，将60+业务chunk中`800px~1680px`固定大宽容器重排为手机自适应布局；Element Plus表格支持横向滑屏，弹窗/抽屉/日期选择器自动限宽，创建更新页TinyMCE与预览区改为上下竖排。
- 点击右上角「适配」按钮可随时切回「**PC原版模式**」（支持双指缩放）。
- 自动处理空父路由重定向至首个项目概览，修复点掉通知后主面板空白问题；纯前端记忆已关闭/查看的通知指纹24小时（不调用后台「设为已读」接口），切换页面不再重复弹出同一条通知。

### 3. 客服全系页面深度移动端适配
- 底部独立「**客服**」Tab集成：`在线客服`（`/RongIM`）、`聊天记录`、`智能客服`、`客服管理`、`站内通知`。
- **`RongIM`单屏三视图切换**：手机上自动拆分为**会话列表 ⇄ 对话窗口 ⇄ 买家订单**三层视图，支持物理返回键逐级回退。
- **注入手机「发送」按钮**：在输入框右下角补充绿色「发送」按钮，解决PC原版仅能按Enter发送的问题；同步限宽商品/众筹/历史消息/视频等弹窗。

### 4. 多账号本机加密保存与一键切换
- 顶栏右上角（登录页同样可用）与工作台顶部均提供**「切换账号」**入口。
- 已登录账号自动保存多域Cookie会话快照，支持**免密秒切**；同时支持**预存备注/手机号/密码**并在登录页一键自动填入。
- 所有敏感字段（密码、Cookie快照）均经**Android Keystore `AES/GCM/NoPadding`本机加密存储**在App私有目录，**绝不上传任何第三方服务器**。

### 5. 上传/下载与GitHub Release内更新
- **文件上传**：支持图片、Excel（`.xlsx`/`.xls`/`.csv`）、PDF及多选上传，修复Android WebView取消选择后无法再次触发文件框的问题。
- **导出下载**：同时支持HTTP带Cookie直下与JS Blob/`data:`分片导出（512KB/片规避Android Binder1MB限制，兼容中文CSV与大体积Excel），Android10+保存到`Download/ModianMerchant/`并支持底部快捷条一键**打开/分享**。
- **应用内更新检测**：
  - 更新源直连本仓库`https://api.github.com/repos/fengnowuyu-beep/ModianMerchantApp/releases/latest`；
  - 启动3秒后后台静默检查（12小时冷却，支持「忽略此版本」）；也可在**工作台→检查版本更新**或**顶栏更多(`⋮`)→检查版本更新**手动触发；
  - 发现新版支持**应用内带进度条下载APK并自动调起系统安装器覆盖升级**（同步备份至`Download/ModianMerchant/`），并提供「浏览器下载」兜底。

---

## 三、隐私与安全架构

1. **零凭据硬编码**：源码、测试与公开仓库均不包含任何真实账号、手机号、Token或正式签名私钥（`keystore/`已被`.gitignore`严格排除）。
2. **只读辅助原则**：注入脚本[modian_bridge.js](assets/modian_bridge.js)仅执行UI重排、只读状态读取、路由跳转、纯前端通知隐藏与文件导出拦截，严禁自动发起任何修改/删除/设为已读等业务写请求。
3. **本地加密存储**：多账号快照与预存密码仅存放于手机本机私有存储，并由Android Keystore AES-256-GCM密钥保护。
4. **安全安装通道**：应用内更新APK仅通过纯原生[ApkInstallProvider.java](src/com/maplewhisper/modianmerchant/ApkInstallProvider.java)以只读方式暴露缓存目录`updates/`内的`.apk`文件（带规范路径校验防路径穿越）。

---

## 四、目录结构

```text
ModianMerchantApp/
├── .gitignore                         # 严格排除私钥、构建缓存与成品APK
├── LICENSE                            # MIT License
├── AndroidManifest.xml
├── build.ps1                          # 零Gradle一键编译、对齐、签名与验签脚本
├── README.md
├── assets/
│   ├── modian_mobile.css              # 全站60+业务chunk+客服全系移动端重排CSS
│   └── modian_bridge.js               # 只读同步+通知记忆+首页自愈+RongIM三视图+Blob导出+登录预填
├── res/                               # 纯原生Framework矢量图标（含自定义Adaptive Icon）、配色与布局
├── src/com/maplewhisper/modianmerchant/
│   ├── AccountVaultManager.java       # 多账号Keystore AES-GCM加密保险库
│   ├── ApkInstallProvider.java        # 纯原生更新APK只读ContentProvider
│   ├── AppUpdateChecker.java          # GitHub Release检测、下载与覆盖安装
│   ├── AssetUtils.java
│   ├── DownloadStoreHelper.java       # MediaStore下载与打开/分享管理
│   ├── ImageLoader.java               # 轻量LRU异步封面图加载
│   ├── MainActivity.java              # 6Tab原生壳、弹窗与交互中枢
│   ├── ModianJsBridge.java            # 只读状态桥接与分片导出接收
│   ├── ModianRoutes.java              # 全站路由表、状态码与权限矩阵
│   ├── ModianWebViewManager.java      # WebView配置、Cookie快照恢复、多窗口与上传拦截
│   └── ProjectModel.java
└── tests/
    ├── test_bridge.mjs                # Node自动化测试（13/13 通过）
    └── RouteAndModelTest.java         # JDK单元测试（72项断言通过）
```

---

## 五、从源码构建与运行测试

本项目无需Gradle，仅需**JDK17+**、**Android SDK（API35、`build-tools 35.0.0`）**及**Python3**即可秒级构建：

1. 可通过环境变量`JAVA_HOME`、`ANDROID_SDK_ROOT`（或`ANDROID_HOME`）指定本机工具链路径。
2. 开源克隆者直接运行`build.ps1`会自动在本地未跟踪的`keystore/debug-local.jks`生成测试密钥完成签名；正式维护者可通过本地未入库的`keystore/signing.local.json`或环境变量`MODIAN_KS_PATH`/`MODIAN_KS_ALIAS`/`MODIAN_KS_PASS`使用正式签名密钥。

```powershell
# 一键编译、对齐、签名与验签
pwsh -NoProfile -ExecutionPolicy Bypass -File .\build.ps1

# 运行JS桥接与CSS测试
node .\tests\test_bridge.mjs

# 运行Java单元测试（替换为你本机的JDK与android.jar路径）
javac -encoding UTF-8 -cp "build\classes;$env:ANDROID_SDK_ROOT\platforms\android-35\android.jar" -d build\test-classes tests\RouteAndModelTest.java
java -cp "build\classes;build\test-classes;$env:ANDROID_SDK_ROOT\platforms\android-35\android.jar" RouteAndModelTest
```

---

## 六、开源协议

本项目基于[MIT License](LICENSE)开源。
