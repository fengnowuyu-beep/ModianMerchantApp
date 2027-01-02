package com.maplewhisper.modianmerchant;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * 摩点·听枫商家版 v2.0 主中枢 Activity：
 * - 双 WebView 彻底隔离架构：前台全新重绘本地 UI (UiWebView) + 后台隐藏三引擎池 (EnginePoolManager)
 * - 统一原生双向消息总线：转发引擎 RPC、实时事件推送、多账号 AES-GCM 加密库、MediaStore 导出与文件上传、GitHub Release 应用内更新
 * - 原版安全舱（Safe-Hatch）：登录滑块/验证码自动弹出、任意页面一键应急切原版、登录成功后自动抓快照切回新版
 */
public class MainActivity extends Activity implements
        UiWebViewManager.Listener,
        EnginePoolManager.Listener {

    private static final int REQ_ENGINE_FILE_CHOOSER = 1001;
    private static final int REQ_UI_FILE_PICKER = 1002;
    private static final long MAX_PICK_FILE_BYTES = 12 * 1024 * 1024; // 12MB

    private View rootContainer;
    private View safeHatchBar;
    private View safeHatchDivider;
    private TextView tvSafeHatchTitle;
    private TextView btnSafeHatchMode;
    private FrameLayout engineContainer;
    private WebView uiWebView;
    private View downloadBanner;
    private TextView tvDownloadBannerName;

    private DownloadStoreHelper downloadHelper;
    private AccountVaultManager accountVault;
    private AppUpdateChecker updateChecker;
    private EnginePoolManager enginePool;
    private UiWebViewManager uiManager;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private ValueCallback<Uri[]> pendingEngineFileCallback = null;
    private String pendingUiFilePickReqId = null;
    private String pendingAutofillAccountKey = null;
    private boolean safeHatchIsLoginAuto = false;
    private ProjectModel.DownloadRecord lastSavedRecord = null;
    private long lastBackPressMs = 0L;

    private final Runnable hideBannerRunnable = new Runnable() {
        @Override
        public void run() {
            if (downloadBanner != null) downloadBanner.setVisibility(View.GONE);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        bindViews();
        applyEdgeToEdgeInsets();

        downloadHelper = new DownloadStoreHelper(this);
        accountVault = new AccountVaultManager(this);
        updateChecker = new AppUpdateChecker();
        enginePool = new EnginePoolManager(this, engineContainer, downloadHelper, this);
        uiManager = new UiWebViewManager(this, uiWebView, this);

        wireSafeHatchAndBannerListeners();

        // 并行启动全新本地前端 UI 与后台 member 主业务引擎
        uiManager.loadUi();
        enginePool.startMemberEngine();

        // 启动 4 秒后静默检查 GitHub Release 新版本
        mainHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (!isFinishing() && updateChecker != null) {
                    updateChecker.checkForUpdates(MainActivity.this, false);
                }
            }
        }, 4000L);
    }

    private void bindViews() {
        rootContainer = findViewById(R.id.rootContainer);
        safeHatchBar = findViewById(R.id.safeHatchBar);
        safeHatchDivider = findViewById(R.id.safeHatchDivider);
        tvSafeHatchTitle = findViewById(R.id.tvSafeHatchTitle);
        btnSafeHatchMode = findViewById(R.id.btnSafeHatchMode);
        engineContainer = findViewById(R.id.engineContainer);
        uiWebView = findViewById(R.id.uiWebView);
        downloadBanner = findViewById(R.id.downloadBanner);
        tvDownloadBannerName = findViewById(R.id.tvDownloadBannerName);
    }

    private void applyEdgeToEdgeInsets() {
        rootContainer.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                int top;
                int bottom;
                if (Build.VERSION.SDK_INT >= 30) {
                    android.graphics.Insets sysBars = insets.getInsets(WindowInsets.Type.systemBars());
                    android.graphics.Insets ime = insets.getInsets(WindowInsets.Type.ime());
                    top = sysBars.top;
                    bottom = Math.max(sysBars.bottom, ime.bottom);
                    boolean imeVisible = insets.isVisible(WindowInsets.Type.ime()) && ime.bottom > sysBars.bottom;
                    notifyUiImeChanged(imeVisible);
                } else {
                    top = insets.getSystemWindowInsetTop();
                    bottom = insets.getSystemWindowInsetBottom();
                }
                v.setPadding(0, top, 0, bottom);
                return insets;
            }
        });
    }

    private void notifyUiImeChanged(boolean imeVisible) {
        if (uiManager == null) return;
        try {
            JSONObject obj = new JSONObject();
            obj.put("visible", imeVisible);
            uiManager.dispatchEvent("native.ime", obj.toString());
        } catch (Exception ignored) {}
    }

    private void wireSafeHatchAndBannerListeners() {
        findViewById(R.id.btnCloseSafeHatch).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                closeSafeHatch();
            }
        });

        findViewById(R.id.btnSafeHatchAccount).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showQuickAccountFillDialog();
            }
        });

        btnSafeHatchMode.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                enginePool.toggleSafeHatchDesktopMode();
                btnSafeHatchMode.setText(enginePool.isSafeHatchDesktopMode() ? "PC版" : "适配");
            }
        });

        findViewById(R.id.btnSafeHatchRefresh).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                enginePool.reloadSafeHatch();
            }
        });

        findViewById(R.id.btnBannerOpen).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                downloadBanner.setVisibility(View.GONE);
                if (lastSavedRecord != null) downloadHelper.openFile(MainActivity.this, lastSavedRecord);
            }
        });

        findViewById(R.id.btnBannerShare).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                downloadBanner.setVisibility(View.GONE);
                if (lastSavedRecord != null) downloadHelper.shareFile(MainActivity.this, lastSavedRecord);
            }
        });

        findViewById(R.id.btnBannerClose).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                downloadBanner.setVisibility(View.GONE);
            }
        });
    }

    // ================= 安全舱（Safe-Hatch）显隐控制 =================

    private void openSafeHatch(String engineRole, String url, String title, boolean desktopMode, boolean isLoginAuto) {
        this.safeHatchIsLoginAuto = isLoginAuto;
        enginePool.showSafeHatch(engineRole, url, desktopMode);
        uiWebView.setVisibility(View.GONE);
        safeHatchBar.setVisibility(View.VISIBLE);
        safeHatchDivider.setVisibility(View.VISIBLE);
        tvSafeHatchTitle.setText(title != null && !title.isEmpty() ? title : (isLoginAuto ? "安全登录舱" : "原版应急视图"));
        btnSafeHatchMode.setText(desktopMode ? "PC版" : "适配");
        emitSafeHatchEvent(true, engineRole, isLoginAuto);
    }

    private void closeSafeHatch() {
        this.safeHatchIsLoginAuto = false;
        enginePool.hideSafeHatch();
        safeHatchBar.setVisibility(View.GONE);
        safeHatchDivider.setVisibility(View.GONE);
        uiWebView.setVisibility(View.VISIBLE);
        emitSafeHatchEvent(false, "", false);
        // 切回新版后立即同步一次最新后台状态
        enginePool.invokeEngine("sync_back_" + System.currentTimeMillis(), EnginePoolManager.ENGINE_MEMBER, "state.get", "{}");
    }

    private void emitSafeHatchEvent(boolean open, String engine, boolean isLogin) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("open", open);
            obj.put("engine", engine == null ? "" : engine);
            obj.put("isLogin", isLogin);
            uiManager.dispatchEvent("native.safeHatch", obj.toString());
        } catch (Exception ignored) {}
    }

    private void showQuickAccountFillDialog() {
        final List<AccountVaultManager.SavedAccount> list = accountVault.listAccounts();
        if (list.isEmpty()) {
            Toast.makeText(this, "暂未保存账号，请直接登录或在新版账号中心添加", Toast.LENGTH_SHORT).show();
            return;
        }
        String[] labels = new String[list.size()];
        for (int i = 0; i < list.size(); i++) {
            AccountVaultManager.SavedAccount a = list.get(i);
            labels[i] = a.displayTitle() + " (" + a.displaySubtitle() + ")";
        }
        new AlertDialog.Builder(this)
                .setTitle("选择已保存账号")
                .setItems(labels, new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        AccountVaultManager.SavedAccount acc = list.get(which);
                        if (acc.hasSession()) {
                            pendingAutofillAccountKey = null;
                            accountVault.setActiveAccountKey(acc.accountKey);
                            enginePool.restoreSessionAndReload(acc, ModianRoutes.HOME_URL);
                            closeSafeHatch();
                            Toast.makeText(MainActivity.this, "正在免密切换至 " + acc.displayTitle(), Toast.LENGTH_SHORT).show();
                        } else if (acc.hasCredentials()) {
                            pendingAutofillAccountKey = acc.accountKey;
                            enginePool.fillLoginInActiveEngine(acc.phone, acc.password);
                            Toast.makeText(MainActivity.this, "已填入账号密码，请点击登录", Toast.LENGTH_SHORT).show();
                        } else {
                            Toast.makeText(MainActivity.this, "该账号未存密码或登录态", Toast.LENGTH_SHORT).show();
                        }
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    // ================= UiWebViewManager.Listener =================

    @Override
    public void onUiInvokeEngine(String reqId, String engine, String action, String payloadJson) {
        enginePool.invokeEngine(reqId, engine, action, payloadJson);
    }

    @Override
    public void onUiInvokeNative(String reqId, String action, String payloadJson) {
        JSONObject payload;
        try {
            payload = (payloadJson != null && !payloadJson.trim().isEmpty())
                    ? new JSONObject(payloadJson) : new JSONObject();
        } catch (Exception e) {
            payload = new JSONObject();
        }

        try {
            switch (action) {
                case "getAppInfo": {
                    JSONObject info = new JSONObject();
                    String ver = "2.0.0";
                    int code = 7;
                    try {
                        android.content.pm.PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                        ver = pi.versionName;
                        code = pi.versionCode;
                    } catch (Exception ignored) {}
                    info.put("versionName", ver);
                    info.put("versionCode", code);
                    info.put("safeHatchOpen", enginePool.isSafeHatchVisible());
                    info.put("activeAccountKey", accountVault.getActiveAccountKey());
                    uiManager.dispatchRpcResult(reqId, true, info.toString(), "");
                    break;
                }
                case "getAccounts": {
                    uiManager.dispatchRpcResult(reqId, true, buildAccountsJson().toString(), "");
                    break;
                }
                case "saveAccount": {
                    String existingKey = payload.optString("accountKey", "");
                    String remark = payload.optString("remark", "");
                    String phone = payload.optString("phone", "");
                    String password = payload.optString("password", "");
                    accountVault.upsertCredentialAccount(existingKey, remark, phone, password);
                    uiManager.dispatchRpcResult(reqId, true, buildAccountsJson().toString(), "");
                    break;
                }
                case "deleteAccount": {
                    String key = payload.optString("accountKey", "");
                    accountVault.removeAccount(key);
                    uiManager.dispatchRpcResult(reqId, true, buildAccountsJson().toString(), "");
                    break;
                }
                case "clearAccountSession": {
                    String key = payload.optString("accountKey", "");
                    accountVault.clearAccountSession(key);
                    uiManager.dispatchRpcResult(reqId, true, buildAccountsJson().toString(), "");
                    break;
                }
                case "switchAccount": {
                    String key = payload.optString("accountKey", "");
                    AccountVaultManager.SavedAccount acc = accountVault.findByKey(key);
                    if (acc == null) {
                        uiManager.dispatchRpcResult(reqId, false, "", "未找到指定账号");
                        return;
                    }
                    if (acc.hasSession()) {
                        pendingAutofillAccountKey = null;
                        accountVault.setActiveAccountKey(acc.accountKey);
                        enginePool.restoreSessionAndReload(acc, ModianRoutes.HOME_URL);
                        JSONObject res = new JSONObject();
                        res.put("mode", "session_restored");
                        res.put("title", acc.displayTitle());
                        uiManager.dispatchRpcResult(reqId, true, res.toString(), "");
                    } else {
                        pendingAutofillAccountKey = acc.accountKey;
                        enginePool.clearAllSessionsAndLoadLogin();
                        openSafeHatch(EnginePoolManager.ENGINE_MEMBER, ModianRoutes.LOGIN_URL, "安全登录 · " + acc.displayTitle(), false, true);
                        JSONObject res = new JSONObject();
                        res.put("mode", "login_required");
                        res.put("title", acc.displayTitle());
                        uiManager.dispatchRpcResult(reqId, true, res.toString(), "");
                    }
                    break;
                }
                case "logout": {
                    pendingAutofillAccountKey = null;
                    accountVault.setActiveAccountKey("");
                    enginePool.clearAllSessionsAndLoadLogin();
                    openSafeHatch(EnginePoolManager.ENGINE_MEMBER, ModianRoutes.LOGIN_URL, "安全登录舱", false, true);
                    uiManager.dispatchRpcResult(reqId, true, "{\"ok\":true}", "");
                    break;
                }
                case "openLogin": {
                    openSafeHatch(EnginePoolManager.ENGINE_MEMBER, ModianRoutes.LOGIN_URL, "安全登录舱", false, true);
                    uiManager.dispatchRpcResult(reqId, true, "{\"ok\":true}", "");
                    break;
                }
                case "openSafeHatch": {
                    String engine = payload.optString("engine", EnginePoolManager.ENGINE_MEMBER);
                    String url = payload.optString("url", "");
                    String title = payload.optString("title", "原版应急视图");
                    boolean desktop = payload.optBoolean("desktop", false);
                    openSafeHatch(engine, url, title, desktop, false);
                    uiManager.dispatchRpcResult(reqId, true, "{\"ok\":true}", "");
                    break;
                }
                case "closeSafeHatch": {
                    closeSafeHatch();
                    uiManager.dispatchRpcResult(reqId, true, "{\"ok\":true}", "");
                    break;
                }
                case "ensureImEngine": {
                    enginePool.ensureImEngineStarted();
                    uiManager.dispatchRpcResult(reqId, true, "{\"ok\":true}", "");
                    break;
                }
                case "loadSubsite": {
                    String url = payload.optString("url", "");
                    if (url.isEmpty()) {
                        uiManager.dispatchRpcResult(reqId, false, "", "缺少目标地址");
                        return;
                    }
                    enginePool.loadUrlInEngine(EnginePoolManager.ENGINE_SUBSITE, url);
                    uiManager.dispatchRpcResult(reqId, true, "{\"loading\":true}", "");
                    break;
                }
                case "getDownloads": {
                    uiManager.dispatchRpcResult(reqId, true, buildDownloadsJson().toString(), "");
                    break;
                }
                case "openDownload": {
                    ProjectModel.DownloadRecord rec = findDownloadById(payload.optString("id", ""));
                    if (rec != null) downloadHelper.openFile(this, rec);
                    uiManager.dispatchRpcResult(reqId, true, "{\"ok\":true}", "");
                    break;
                }
                case "shareDownload": {
                    ProjectModel.DownloadRecord rec = findDownloadById(payload.optString("id", ""));
                    if (rec != null) downloadHelper.shareFile(this, rec);
                    uiManager.dispatchRpcResult(reqId, true, "{\"ok\":true}", "");
                    break;
                }
                case "saveExportFile": {
                    final String fName = payload.optString("fileName", "modian_export.csv");
                    final String mime = payload.optString("mimeType", "text/csv");
                    final String b64 = payload.optString("base64", "");
                    final String text = payload.optString("text", "");
                    final String finalReqId = reqId;
                    new Thread(new Runnable() {
                        @Override
                        public void run() {
                            try {
                                byte[] bytes = !b64.isEmpty()
                                        ? Base64.decode(b64, Base64.DEFAULT)
                                        : ("\uFEFF" + text).getBytes("UTF-8");
                                final ProjectModel.DownloadRecord rec = downloadHelper.saveBytes(fName, mime, bytes);
                                mainHandler.post(new Runnable() {
                                    @Override
                                    public void run() {
                                        showDownloadBanner(rec);
                                        uiManager.dispatchRpcResult(finalReqId, true, rec.toJson().toString(), "");
                                    }
                                });
                            } catch (final Exception e) {
                                mainHandler.post(new Runnable() {
                                    @Override
                                    public void run() {
                                        uiManager.dispatchRpcResult(finalReqId, false, "",
                                                e.getMessage() != null ? e.getMessage() : "导出保存失败");
                                    }
                                });
                            }
                        }
                    }).start();
                    break;
                }
                case "pickFiles": {
                    String accept = payload.optString("accept", "*/*");
                    boolean multiple = payload.optBoolean("multiple", false);
                    pendingUiFilePickReqId = reqId;
                    Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType(accept.isEmpty() ? "*/*" : accept);
                    if (multiple) intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    startActivityForResult(Intent.createChooser(intent, "选择文件"), REQ_UI_FILE_PICKER);
                    break;
                }
                case "copyText": {
                    String text = payload.optString("text", "");
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("modian", text));
                    Toast.makeText(this, "已复制到剪贴板", Toast.LENGTH_SHORT).show();
                    uiManager.dispatchRpcResult(reqId, true, "{\"ok\":true}", "");
                    break;
                }
                case "showToast": {
                    String msg = payload.optString("message", "");
                    if (!msg.isEmpty()) Toast.makeText(this, msg, Toast.LENGTH_SHORT).show();
                    uiManager.dispatchRpcResult(reqId, true, "{\"ok\":true}", "");
                    break;
                }
                case "openExternal": {
                    String url = payload.optString("url", "");
                    if (!url.isEmpty()) {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                    }
                    uiManager.dispatchRpcResult(reqId, true, "{\"ok\":true}", "");
                    break;
                }
                case "checkUpdate": {
                    updateChecker.checkForUpdates(this, true);
                    uiManager.dispatchRpcResult(reqId, true, "{\"ok\":true}", "");
                    break;
                }
                default:
                    uiManager.dispatchRpcResult(reqId, false, "", "未知原生指令: " + action);
                    break;
            }
        } catch (Exception e) {
            uiManager.dispatchRpcResult(reqId, false, "", e.getMessage() != null ? e.getMessage() : "原生执行失败");
        }
    }

    @Override
    public void onUiReady() {
        // UI 就绪后主动拉一次后台引擎当前状态
        enginePool.invokeEngine("boot_state_" + System.currentTimeMillis(), EnginePoolManager.ENGINE_MEMBER, "state.get", "{}");
    }

    // ================= EnginePoolManager.Listener =================

    @Override
    public void onEngineRpcResult(String reqId, boolean ok, String dataJson, String errorMsg) {
        if (reqId != null && (reqId.startsWith("boot_state_") || reqId.startsWith("sync_back_"))) {
            if (ok && dataJson != null && !dataJson.isEmpty()) {
                handleEngineStateSnapshot(EnginePoolManager.ENGINE_MEMBER, dataJson);
                uiManager.dispatchEvent("engine.state", dataJson);
            }
            return;
        }
        if (reqId != null && reqId.startsWith("native_fill_")) {
            return;
        }
        uiManager.dispatchRpcResult(reqId, ok, dataJson, errorMsg);
    }

    @Override
    public void onEngineEvent(String engine, String eventName, String payloadJson) {
        if ("engine.state".equals(eventName)) {
            handleEngineStateSnapshot(engine, payloadJson);
        }
        uiManager.dispatchEvent(eventName, payloadJson);
    }

    @Override
    public void onEnginePageFinished(String engine, String url, ModianRoutes.UrlKind kind) {
        // 1. 登录页自动填入预存密码（若有）
        if (kind == ModianRoutes.UrlKind.LOGIN_PAGE) {
            if (pendingAutofillAccountKey != null) {
                AccountVaultManager.SavedAccount acc = accountVault.findByKey(pendingAutofillAccountKey);
                if (acc != null && acc.hasCredentials()) {
                    enginePool.fillLoginInActiveEngine(acc.phone, acc.password);
                }
            }
            if (EnginePoolManager.ENGINE_MEMBER.equals(engine)) {
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("engine", engine);
                    obj.put("url", url);
                    uiManager.dispatchEvent("engine.loginRequired", obj.toString());
                } catch (Exception ignored) {}
            }
            return;
        }

        // 2. 子站页面加载完成后通知 UI 可抓取最新结构化快照
        if (EnginePoolManager.ENGINE_SUBSITE.equals(engine)) {
            try {
                JSONObject obj = new JSONObject();
                obj.put("url", url);
                obj.put("title", ModianRoutes.getPageFriendlyName(url));
                uiManager.dispatchEvent("subsite.loaded", obj.toString());
            } catch (Exception ignored) {}
        }

        // 3. 登录成功后若正处于“自动登录安全舱”，自动抓取快照并收起安全舱回到全新前端！
        if (EnginePoolManager.ENGINE_MEMBER.equals(engine) && kind == ModianRoutes.UrlKind.MEMBER_SPA) {
            ProjectModel.SyncState minimal = new ProjectModel.SyncState();
            AccountVaultManager.SavedAccount saved = accountVault.captureCurrentSession(minimal, pendingAutofillAccountKey);
            if (saved != null) {
                pendingAutofillAccountKey = null;
                if (safeHatchIsLoginAuto && enginePool.isSafeHatchVisible()) {
                    closeSafeHatch();
                    Toast.makeText(this, "登录成功，已切回新版工作台", Toast.LENGTH_SHORT).show();
                }
            }
        }
    }

    private void handleEngineStateSnapshot(String engine, String payloadJson) {
        if (!EnginePoolManager.ENGINE_MEMBER.equals(engine) || payloadJson == null) return;
        try {
            ProjectModel.SyncState st = ProjectModel.SyncState.fromJson(payloadJson);
            if (st.loggedIn) {
                AccountVaultManager.SavedAccount saved = accountVault.captureCurrentSession(st, pendingAutofillAccountKey);
                if (saved != null) {
                    pendingAutofillAccountKey = null;
                    if (safeHatchIsLoginAuto && enginePool.isSafeHatchVisible()) {
                        closeSafeHatch();
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onEngineFileSaved(ProjectModel.DownloadRecord record) {
        showDownloadBanner(record);
        try {
            uiManager.dispatchEvent("native.downloadSaved", record.toJson().toString());
        } catch (Exception ignored) {}
    }

    @Override
    public void onEngineFileError(String error) {
        Toast.makeText(this, error != null ? error : "导出失败", Toast.LENGTH_SHORT).show();
    }

    @Override
    public void onRequestFileChooser(Intent chooserIntent, ValueCallback<Uri[]> callback) {
        if (pendingEngineFileCallback != null) {
            pendingEngineFileCallback.onReceiveValue(null);
        }
        pendingEngineFileCallback = callback;
        try {
            startActivityForResult(Intent.createChooser(chooserIntent, "选择文件"), REQ_ENGINE_FILE_CHOOSER);
        } catch (Exception e) {
            pendingEngineFileCallback.onReceiveValue(null);
            pendingEngineFileCallback = null;
            Toast.makeText(this, "无法打开文件选择器", Toast.LENGTH_SHORT).show();
        }
    }

    // ================= 辅助序列化与文件读取 =================

    private JSONObject buildAccountsJson() {
        JSONObject out = new JSONObject();
        JSONArray arr = new JSONArray();
        String activeKey = accountVault.getActiveAccountKey();
        for (AccountVaultManager.SavedAccount a : accountVault.listAccounts()) {
            try {
                JSONObject o = new JSONObject();
                o.put("accountKey", a.accountKey);
                o.put("userId", a.userId);
                o.put("nickname", a.nickname);
                o.put("avatar", a.avatar);
                o.put("remark", a.remark);
                o.put("phone", a.phone);
                o.put("maskedPhone", AccountVaultManager.maskPhone(a.phone));
                o.put("title", a.displayTitle());
                o.put("subtitle", a.displaySubtitle());
                o.put("avatarLetter", a.avatarLetter());
                o.put("hasSession", a.hasSession());
                o.put("hasCredentials", a.hasCredentials());
                o.put("active", a.accountKey.equals(activeKey));
                o.put("lastActiveAt", a.lastActiveAt);
                arr.put(o);
            } catch (Exception ignored) {}
        }
        try {
            out.put("activeKey", activeKey);
            out.put("accounts", arr);
        } catch (Exception ignored) {}
        return out;
    }

    private JSONArray buildDownloadsJson() {
        JSONArray arr = new JSONArray();
        for (ProjectModel.DownloadRecord r : downloadHelper.getHistory()) {
            JSONObject o = r.toJson();
            try {
                o.put("sizeLabel", AssetUtils.formatFileSize(r.sizeBytes));
            } catch (Exception ignored) {}
            arr.put(o);
        }
        return arr;
    }

    private ProjectModel.DownloadRecord findDownloadById(String id) {
        if (id == null || id.isEmpty()) return null;
        for (ProjectModel.DownloadRecord r : downloadHelper.getHistory()) {
            if (id.equals(r.id)) return r;
        }
        return null;
    }

    private void showDownloadBanner(ProjectModel.DownloadRecord record) {
        if (record == null || downloadBanner == null) return;
        lastSavedRecord = record;
        tvDownloadBannerName.setText("已保存: " + record.fileName + " (" + AssetUtils.formatFileSize(record.sizeBytes) + ")");
        downloadBanner.setVisibility(View.VISIBLE);
        mainHandler.removeCallbacks(hideBannerRunnable);
        mainHandler.postDelayed(hideBannerRunnable, 8000L);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_ENGINE_FILE_CHOOSER) {
            if (pendingEngineFileCallback == null) return;
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    ClipData clip = data.getClipData();
                    results = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        results[i] = clip.getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            pendingEngineFileCallback.onReceiveValue(results);
            pendingEngineFileCallback = null;
            return;
        }

        if (requestCode == REQ_UI_FILE_PICKER) {
            final String reqId = pendingUiFilePickReqId;
            pendingUiFilePickReqId = null;
            if (reqId == null) return;
            if (resultCode != RESULT_OK || data == null) {
                uiManager.dispatchRpcResult(reqId, true, "{\"cancelled\":true,\"files\":[]}", "");
                return;
            }
            final List<Uri> uris = new ArrayList<>();
            if (data.getClipData() != null) {
                ClipData clip = data.getClipData();
                for (int i = 0; i < clip.getItemCount(); i++) {
                    uris.add(clip.getItemAt(i).getUri());
                }
            } else if (data.getData() != null) {
                uris.add(data.getData());
            }
            new Thread(new Runnable() {
                @Override
                public void run() {
                    JSONArray filesArr = new JSONArray();
                    ContentResolver cr = getContentResolver();
                    for (Uri u : uris) {
                        try {
                            String name = queryFileName(cr, u);
                            String mime = cr.getType(u);
                            if (mime == null || mime.isEmpty()) mime = "application/octet-stream";
                            InputStream is = cr.openInputStream(u);
                            if (is == null) continue;
                            ByteArrayOutputStream bos = new ByteArrayOutputStream();
                            byte[] buf = new byte[8192];
                            int n;
                            long total = 0;
                            boolean overflow = false;
                            while ((n = is.read(buf)) != -1) {
                                total += n;
                                if (total > MAX_PICK_FILE_BYTES) {
                                    overflow = true;
                                    break;
                                }
                                bos.write(buf, 0, n);
                            }
                            is.close();
                            if (overflow) continue;
                            JSONObject fObj = new JSONObject();
                            fObj.put("fileName", AssetUtils.sanitizeFileName(name));
                            fObj.put("mimeType", mime);
                            fObj.put("size", total);
                            fObj.put("base64", Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP));
                            filesArr.put(fObj);
                        } catch (Exception ignored) {}
                    }
                    final JSONObject resp = new JSONObject();
                    try {
                        resp.put("cancelled", false);
                        resp.put("files", filesArr);
                    } catch (Exception ignored) {}
                    mainHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            uiManager.dispatchRpcResult(reqId, true, resp.toString(), "");
                        }
                    });
                }
            }).start();
        }
    }

    private String queryFileName(ContentResolver cr, Uri uri) {
        Cursor c = null;
        try {
            c = cr.query(uri, null, null, null, null);
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String n = c.getString(idx);
                    if (n != null && !n.isEmpty()) return n;
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (c != null) c.close();
        }
        String last = uri.getLastPathSegment();
        return last != null && !last.isEmpty() ? last : ("file_" + System.currentTimeMillis());
    }

    @Override
    public void onBackPressed() {
        if (enginePool.isSafeHatchVisible()) {
            if (enginePool.canSafeHatchGoBack()) {
                enginePool.safeHatchGoBack();
            } else {
                closeSafeHatch();
            }
            return;
        }
        uiManager.handleBackPressed(new ValueCallback<Boolean>() {
            @Override
            public void onReceiveValue(Boolean handled) {
                if (Boolean.TRUE.equals(handled)) return;
                long now = System.currentTimeMillis();
                if (now - lastBackPressMs < 2000L) {
                    finish();
                } else {
                    lastBackPressMs = now;
                    Toast.makeText(MainActivity.this, "再按一次返回退出应用", Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (enginePool != null) enginePool.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (enginePool != null) enginePool.onResume();
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        if (uiManager != null) uiManager.destroy();
        if (enginePool != null) enginePool.destroy();
        super.onDestroy();
    }
}
