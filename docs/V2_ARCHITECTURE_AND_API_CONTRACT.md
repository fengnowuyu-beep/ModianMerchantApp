# 摩点·听枫商家版 v2.0 双WebView彻底解耦架构与全站接口契约

## 1. 架构目标与核心原则

v2.0将应用从“原版PC网页+CSS补丁重排”升级为**三层彻底解耦架构**：

1. **前台全新UI层（`UiWebView`）**：
   - 加载本地`assets/ui/`（通过自定义`WebViewClient.shouldInterceptRequest`映射虚拟同源`https://ui.modianmerchant.local/`，零跨文件权限隐患，原生支持ES模块与标准Fetch/History）。
   - 采用**清新浅色现代商管风**（白/浅灰底 `#F5F7FA` + 薄荷青绿主色 `#00C4A1` + 卡片化层次）。
   - 与摩点原版HTML/CSS/DOM完全隔离，全量38个路由按纯手机App交互习惯从零重绘。
2. **Android原生中枢层（Java）**：
   - **双向RPC消息总线（`ModianBusBridge`）**：转发前台`UiWebView`与后台`EngineWebView`组之间的异步请求、响应与实时事件推送。
   - **多账号AES-GCM加密保险库（`AccountVaultManager`）**：延续并升级本机加密存储、Cookie多域快照秒切、账号密码自动预填。
   - **系统级原生能力**：MediaStore大文件与Excel导出分享、原生相册与文件选择上传（直传后台或转DataURL给新UI）、GitHub Release应用内更新、物理返回键统一调度。
   - **原版安全舱（Safe-Hatch）**：当遇到登录验证码/滑块、实名认证、或用户主动点击“查看原版页”时，将后台对应的真实`EngineWebView`无缝切到前台显示；完成或返回后立即退回后台。
3. **后台隐藏引擎层（`EngineWebView`组）**：
   - **`MemberEngine`（常驻`member.modian.com`）**：承载商家后台SPA，通过运行时Webpack模块特征发现绑定官方页面自带的314个命名API函数与Vuex/Router状态——**绝不复制或硬编码任何摩点私有签名算法**，全量读写均由本地加载的官方页面运行时合法执行。
   - **`ImEngine`（按需启动并保活`account.modian.com/RongIM`）**：保持融云长连接在线，桥接客服Vue组件实例实现会话列表、实时消息推送、发消息/发图/发商品众筹卡片与买家订单读取；同时兼任`ChatRecord`/`CustomerService`业务引擎。
   - **`SubsiteEngine`（按需加载`center.modian.com`/`www.modian.com`/`account.modian.com/initiate`等）**：承接发起/编辑项目、站内通知、客户分组、我的小店、公共文档下载等跨域子站读写。

## 2. 读写安全原则（v2.0修订）

- **全量读写闭环**：用户在新界面主动触发的查询、筛选、导出、发货、售后审批、工单回复、发更新、回客服消息、配置修改均通过后台引擎执行并回显真实结果。
- **绝不静默篡改**：任何写操作必须由用户明确点击确认触发；写操作失败或登录失效时清晰提示并支持一键切出原版安全舱应急处理。

## 3. 双向总线协议（UiWebView ⇄ Native ⇄ EngineWebView）

| 方向 | 通道方法 | 说明 |
|---|---|---|
| UI → Native | `window.AppHost.invokeEngine(reqId, engine, action, payloadJson)` | 异步调用指定后台引擎动作（`member` / `im` / `subsite`） |
| UI → Native | `window.AppHost.invokeNative(reqId, action, payloadJson)` | 调用原生能力（多账号、导出管理、打开/分享文件、文件选择、应用更新、切换安全舱、复制剪贴板、Toast） |
| Engine → Native | `window.EngineHost.onRpcResult(reqId, ok, dataJson, errorMsg)` | 后台引擎回传异步RPC结果 |
| Engine → Native | `window.EngineHost.onEvent(engine, eventName, payloadJson)` | 后台引擎推送状态同步、登录状态变化、新客服消息、未读角标、路由变化 |
| Native → UI | `window.__uiReceiveRpc(reqId, ok, dataJson, errorMsg)` / `window.__uiReceiveEvent(eventName, payloadJson)` | 原生派发结果与实时事件至前台UI |

## 4. 摩点后台全量模块与核心API映射（30服务模块 · 314端点）

- **公共与项目概览**：`getBuildProductList`、`GetUserInfo`、`getIMUnreadCount`、`getMessageUnread`、`getPCMessageList`、`getCpAdminProjectInfo`、`getProjectInfo`、`getProQuickActions`、`getRejectReason`、`getPreviewToken`、`updateProTelephone`
- **订单管理**：`getOrderManager`、`getOrderInfo`、`getOrderStatistics`、`getSuccinctRewardList`、`getWaitlistOrderCount`、`getWaitlistRewardList`、`getOrderManager_download`、`getOrderQuery_manager_download`
- **发货与ERP**：`getSaleOrderManager`、`getSaleOrderStatistics`、`getExpressCompanyList`、`postOrderDeliver`、`mdlogisticsOrderDeliver`、`orderQueryDeliver`、`rewardAllDeliver`、`queryRewardAllDeliver`、`QueryEewardAllDeliverRecord`、`xlsxUpload`、`getErpConfig`、`proErpConfirm`、`getRewardSkuRelationList`、`batchUpdateRewardSkuRelation`
- **售后与工单**：`getRefundStatistics`、`getRefundManager`、`getRefundDetail`、`postRefundAudit`、`getSaleAbnormal`、`createAbnormalRecord`、`getSaleAbnormalRecord`
- **结算与费率**：`getManager`、`mdPreview`、`mdAudit`、`mdProof`、`settlementAmountApi`、`settlementList`、`settlementInfoApi`、`settlementOrderListApi`、`settlementOrderRefundlistApi`、`getProStatus`、`getRateLog`、`submitRateValue`
- **项目更新**：`getCpUpdateList`、`saveProjectUpdate`、`releaseProjectUpdate`、`applyReAuditUpdate`、`cancelReleaseUpdate`、`deleteProjectUpdate`、`getUpdateViolationTips`
- **数据分析/问答/宣传**：`getAjaxDataAnalysis`、`getCpProjectAnalysis`、`getQuestionList`、`addCommonQuestion`、`updateCommonQuestion`、`delCommonQuestion`、`rankCommonQuestion`、`applyCommonQuestion`、`getProPublicityLink`、`createKolPublicityLink`、`getPublicityKolList`、`getPublicityKolDetail`
- **营销与运营工具**：`getNnlockGoalList`、`createGoal`、`editGoal`、`getGoalPrizeList`、`createGoalPrize`、`editGoalPrize`、`getGoalGiveaway`、`saveGoalGiveaway`、`getDrawActivityList`、`getDrawItemList`、`addRaffleActivity`、`getQuestList`、`show_vote_list`、`add_new_questionnaire`、`editQuest`、`delQuest`、`getQuestData`、`getTaskList`、`postReceiveCoins`、`getCoinBlance`、`getCoinHistory`、`getPromotionList`、`getPromotionRecordList`、`postPromotion`、`postCancelPromotion`、`getMarketRecordList`、`getPurchaseRecordList`、`getActivitySubmitableList`、`getSubmitableProList`、`createProSubmitableActivity`、`cancelProSubmitableActivity`、`getRednoteProList`、`rednoteDrawManageV2`
- **账户财务与发起项目**：`getShroffList`、`getBankList`、`createShroff`、`accountList`、`accountAdd`、`accountInfo`、`accountUnbind`、`mdApply_ticket`、`mdTicket_info`、`getTaxIncomes`、`getTaxSubjects`、`downloadTaxIncomes`、`getShopInfo`、`getRelationInfo`、`addRelation`、`delRelation`、`getSupplementMaterial`、`saveSupplementMaterial`、`getIdeaCategoryList`、`createIdea`、`editIdea`
- **客服与跨域子站**：`account.modian.com/RongIM`（Vue2+RongIMLib实时桥接）、`ChatRecord`、`CustomerService/aiChat`、`CustomerService/manageIndex`、`www.modian.com/message/list`、`center.modian.com/ucenter/user_manage`、`center.modian.com/product`、`center.modian.com/ucenter/download`、`me.modian.com/u/user_auth_view`
