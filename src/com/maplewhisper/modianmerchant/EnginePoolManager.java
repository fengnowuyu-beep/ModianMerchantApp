package com.maplewhisper.modianmerchant;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 后台隐藏引擎池（EngineWebView 组）：
 * - member: 常驻 member.modian.com，承载全部 314 个官方读写 API 与项目状态
 * - im: 按需初始化并保活 account.modian.com/RongIM，承载在线客服实时长连接
 * - subsite: 按需加载 center/www/me/account 等跨域子站页面
 *
 * 关键实现细节：
 * - 隐藏引擎使用 View.INVISIBLE（而非 View.GONE）并置于 UiWebView 下层，确保 Chromium 渲染与 JS 定时器/WebSocket 不被系统冻结；
 * - 遇到登录验证或用户主动开启“原版安全舱”时，可将指定引擎切换至 VISIBLE 展示，操作完毕立即退回后台。
 */
public class EnginePoolManager {
    public static final String ENGINE_MEMBER = "member";
    public static final String ENGINE_IM = "im";
    public static final String ENGINE_SUBSITE = "subsite";

    private static final String DESKTOP_UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 ModianMerchantApp/2.0";

    public interface Listener {
        void onEngineRpcResult(String reqId, boolean ok, String dataJson, String errorMsg);
        void onEngineEvent(String engine, String eventName, String payloadJson);
        void onEnginePageFinished(String engine, String url, ModianRoutes.UrlKind kind);
        void onEngineFileSaved(ProjectModel.DownloadRecord record);
        void onEngineFileError(String error);
        void onRequestFileChooser(Intent chooserIntent, ValueCallback<Uri[]> callback);
    }

    private static class PendingFile {
        final String fileName;
        final String mimeType;
        final ByteArrayOutputStream buffer = new ByteArrayOutputStream();

        PendingFile(String fileName, String mimeType) {
            this.fileName = fileName;
            this.mimeType = mimeType;
        }
    }

    private final Activity activity;
    private final FrameLayout engineContainer;
    private final DownloadStoreHelper downloadHelper;
    private final Listener listener;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final String engineRuntimeJs;
    private final String fallbackMobileCss;
    private final String fallbackBridgeJs;

    private final Map<String, WebView> engines = new HashMap<>();
    private final Map<String, Boolean> engineLoaded = new HashMap<>();
    private final Map<String, PendingFile> pendingFiles = new ConcurrentHashMap<>();

    private String safeHatchEngine = null;
    private boolean safeHatchDesktopMode = false;

    public EnginePoolManager(Activity activity,
                             FrameLayout engineContainer,
                             DownloadStoreHelper downloadHelper,
                             Listener listener) {
        this.activity = activity;
        this.engineContainer = engineContainer;
        this.downloadHelper = downloadHelper;
        this.listener = listener;
        this.engineRuntimeJs = AssetUtils.readAssetText(activity, "engine_runtime.js");
        this.fallbackMobileCss = AssetUtils.readAssetText(activity, "modian_mobile.css");
        this.fallbackBridgeJs = AssetUtils.readAssetText(activity, "modian_bridge.js");

        // 预先初始化常驻的 member 主业务引擎
        WebView memberWv = createEngineWebView(ENGINE_MEMBER);
        engines.put(ENGINE_MEMBER, memberWv);
        engineLoaded.put(ENGINE_MEMBER, false);
    }

    public void startMemberEngine() {
        WebView wv = engines.get(ENGINE_MEMBER);
        if (wv != null) {
            engineLoaded.put(ENGINE_MEMBER, true);
            wv.loadUrl(ModianRoutes.HOME_URL);
        }
    }

    public void ensureImEngineStarted() {
        WebView wv = getOrCreateEngine(ENGINE_IM);
        if (!Boolean.TRUE.equals(engineLoaded.get(ENGINE_IM))) {
            engineLoaded.put(ENGINE_IM, true);
            wv.loadUrl(ModianRoutes.URL_RONG_IM);
        }
    }

    public void loadUrlInEngine(String engineRole, String url) {
        String role = normalizeRole(engineRole);
        WebView wv = getOrCreateEngine(role);
        engineLoaded.put(role, true);
        wv.loadUrl(ModianRoutes.toFullUrl(url));
    }

    public void invokeEngine(final String reqId, String engineRole, final String action, final String payloadJson) {
        final String role = normalizeRole(engineRole);
        final WebView wv = getOrCreateEngine(role);

        // 若目标引擎尚未首次加载，先自动启动它
        if (!Boolean.TRUE.equals(engineLoaded.get(role))) {
            engineLoaded.put(role, true);
            if (ENGINE_IM.equals(role)) {
                wv.loadUrl(ModianRoutes.URL_RONG_IM);
            } else if (ENGINE_MEMBER.equals(role)) {
                wv.loadUrl(ModianRoutes.HOME_URL);
            } else if (ENGINE_SUBSITE.equals(role)) {
                String navUrl = extractUrlFromPayload(payloadJson);
                if (!navUrl.isEmpty()) {
                    wv.loadUrl(ModianRoutes.toFullUrl(navUrl));
                }
            }
        }

        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                // 确保运行时脚本已注入后再分发 RPC
                String js = "(function(){try{"
                        + "window.__MD_ENGINE_ROLE=" + AssetUtils.jsQuote(role) + ";"
                        + "if(!window.__mdEngineInvoke){" + engineRuntimeJs + "}"
                        + "if(window.__mdEngineInvoke){"
                        + "window.__mdEngineInvoke("
                        + AssetUtils.jsQuote(reqId) + ","
                        + AssetUtils.jsQuote(action) + ","
                        + AssetUtils.jsQuote(payloadJson == null ? "{}" : payloadJson)
                        + ");"
                        + "}else if(window.EngineHost){"
                        + "window.EngineHost.onRpcResult(" + AssetUtils.jsQuote(reqId) + ",false,'','后台引擎尚未初始化完成');"
                        + "}"
                        + "}catch(e){"
                        + "if(window.EngineHost){"
                        + "window.EngineHost.onRpcResult(" + AssetUtils.jsQuote(reqId) + ",false,'',String(e&&e.message?e.message:e));"
                        + "}"
                        + "}})();";
                wv.evaluateJavascript(js, null);
            }
        });
    }

    public void showSafeHatch(String engineRole, String optionalUrl, boolean desktopMode) {
        String role = normalizeRole(engineRole);
        WebView target = getOrCreateEngine(role);
        this.safeHatchEngine = role;
        this.safeHatchDesktopMode = desktopMode;

        for (Map.Entry<String, WebView> entry : engines.entrySet()) {
            WebView wv = entry.getValue();
            if (entry.getKey().equals(role)) {
                wv.setVisibility(View.VISIBLE);
                wv.bringToFront();
            } else {
                wv.setVisibility(View.INVISIBLE);
            }
        }

        if (optionalUrl != null && !optionalUrl.trim().isEmpty()) {
            String full = ModianRoutes.toFullUrl(optionalUrl.trim());
            String cur = target.getUrl();
            if (cur == null || !cur.equals(full)) {
                engineLoaded.put(role, true);
                target.loadUrl(full);
            }
        } else if (!Boolean.TRUE.equals(engineLoaded.get(role))) {
            engineLoaded.put(role, true);
            target.loadUrl(ENGINE_IM.equals(role) ? ModianRoutes.URL_RONG_IM : ModianRoutes.HOME_URL);
        }

        applySafeHatchMode(target, desktopMode);
    }

    public void hideSafeHatch() {
        this.safeHatchEngine = null;
        for (WebView wv : engines.values()) {
            wv.setVisibility(View.INVISIBLE);
        }
    }

    public boolean isSafeHatchVisible() {
        return safeHatchEngine != null;
    }

    public String getSafeHatchEngine() {
        return safeHatchEngine;
    }

    public void toggleSafeHatchDesktopMode() {
        if (safeHatchEngine == null) return;
        safeHatchDesktopMode = !safeHatchDesktopMode;
        WebView wv = engines.get(safeHatchEngine);
        if (wv != null) {
            applySafeHatchMode(wv, safeHatchDesktopMode);
            wv.reload();
        }
    }

    public boolean isSafeHatchDesktopMode() {
        return safeHatchDesktopMode;
    }

    public void reloadSafeHatch() {
        if (safeHatchEngine == null) return;
        WebView wv = engines.get(safeHatchEngine);
        if (wv != null) wv.reload();
    }

    public void fillLoginInActiveEngine(String phone, String password) {
        String role = safeHatchEngine != null ? safeHatchEngine : ENGINE_MEMBER;
        try {
            JSONObject payload = new JSONObject();
            payload.put("phone", phone == null ? "" : phone);
            payload.put("password", password == null ? "" : password);
            invokeEngine("native_fill_" + System.currentTimeMillis(), role, "login.fill", payload.toString());
        } catch (Exception ignored) {}
    }

    public boolean canSafeHatchGoBack() {
        if (safeHatchEngine == null) return false;
        WebView wv = engines.get(safeHatchEngine);
        return wv != null && wv.canGoBack();
    }

    public void safeHatchGoBack() {
        if (safeHatchEngine == null) return;
        WebView wv = engines.get(safeHatchEngine);
        if (wv != null && wv.canGoBack()) {
            wv.goBack();
        }
    }

    public void clearAllSessionsAndLoadLogin() {
        clearAllFrontendStorage();
        final CookieManager cm = CookieManager.getInstance();
        cm.removeAllCookies(new ValueCallback<Boolean>() {
            @Override
            public void onReceiveValue(Boolean value) {
                cm.flush();
                resetEnginesAfterSessionChange(ModianRoutes.LOGIN_URL);
            }
        });
    }

    public void restoreSessionAndReload(final AccountVaultManager.SavedAccount account, final String targetUrl) {
        clearAllFrontendStorage();
        final CookieManager cm = CookieManager.getInstance();
        cm.removeAllCookies(new ValueCallback<Boolean>() {
            @Override
            public void onReceiveValue(Boolean value) {
                if (account != null && account.domainCookies != null) {
                    for (Map.Entry<String, String> entry : account.domainCookies.entrySet()) {
                        String domainUrl = entry.getKey();
                        String raw = entry.getValue();
                        for (String hdr : AccountVaultManager.buildSetCookieHeaders(raw, ".modian.com")) {
                            cm.setCookie("https://modian.com", hdr);
                        }
                        for (String hdr : AccountVaultManager.buildSetCookieHeaders(raw, null)) {
                            cm.setCookie(domainUrl, hdr);
                        }
                    }
                }
                cm.flush();
                resetEnginesAfterSessionChange(targetUrl != null ? targetUrl : ModianRoutes.HOME_URL);
            }
        });
    }

    private void resetEnginesAfterSessionChange(String memberTargetUrl) {
        WebView memberWv = engines.get(ENGINE_MEMBER);
        if (memberWv != null) {
            memberWv.clearHistory();
            engineLoaded.put(ENGINE_MEMBER, true);
            memberWv.loadUrl(memberTargetUrl);
        }
        // 重置已启动的客服/子站引擎，避免残留旧账号状态
        WebView imWv = engines.get(ENGINE_IM);
        if (imWv != null && Boolean.TRUE.equals(engineLoaded.get(ENGINE_IM))) {
            if (ModianRoutes.classifyUrl(memberTargetUrl) == ModianRoutes.UrlKind.LOGIN_PAGE) {
                engineLoaded.put(ENGINE_IM, false);
                imWv.loadUrl("about:blank");
            } else {
                imWv.loadUrl(ModianRoutes.URL_RONG_IM);
            }
        }
        WebView subWv = engines.get(ENGINE_SUBSITE);
        if (subWv != null && Boolean.TRUE.equals(engineLoaded.get(ENGINE_SUBSITE))) {
            engineLoaded.put(ENGINE_SUBSITE, false);
            subWv.loadUrl("about:blank");
        }
    }

    private void clearAllFrontendStorage() {
        for (WebView wv : engines.values()) {
            try {
                wv.evaluateJavascript("try{localStorage.removeItem('MDUSERINFO');sessionStorage.clear();}catch(e){}", null);
            } catch (Exception ignored) {}
        }
    }

    public void flushCookies() {
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {}
    }

    public void onPause() {
        flushCookies();
    }

    public void onResume() {
        for (WebView wv : engines.values()) {
            try { wv.onResume(); } catch (Exception ignored) {}
        }
    }

    public void destroy() {
        flushCookies();
        for (WebView wv : engines.values()) {
            try {
                wv.stopLoading();
                wv.removeJavascriptInterface("EngineHost");
                wv.destroy();
            } catch (Exception ignored) {}
        }
        engines.clear();
    }

    private WebView getOrCreateEngine(String role) {
        WebView existing = engines.get(role);
        if (existing != null) return existing;
        WebView created = createEngineWebView(role);
        engines.put(role, created);
        engineLoaded.put(role, false);
        return created;
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private WebView createEngineWebView(final String role) {
        WebView wv = new WebView(activity);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        );
        wv.setLayoutParams(lp);
        // 使用 INVISIBLE 保持 WebView 活性（非 GONE）
        wv.setVisibility(View.INVISIBLE);

        WebSettings s = wv.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setSupportMultipleWindows(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setUserAgentString(DESKTOP_UA);
        s.setTextZoom(100);

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(wv, true);

        wv.addJavascriptInterface(new EngineHostBridge(role), "EngineHost");
        wv.setWebViewClient(new EngineClient(role));
        wv.setWebChromeClient(new EngineChromeClient());
        wv.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimeType, long contentLength) {
                if (url == null || url.isEmpty() || url.startsWith("blob:") || url.startsWith("data:")) return;
                String referer = wv.getUrl() != null ? wv.getUrl() : ModianRoutes.HOME_URL;
                downloadHelper.downloadHttp(url, userAgent, contentDisposition, mimeType, referer,
                        new DownloadStoreHelper.DownloadCallback() {
                            @Override
                            public void onComplete(final ProjectModel.DownloadRecord record) {
                                mainHandler.post(new Runnable() {
                                    @Override
                                    public void run() {
                                        if (listener != null) listener.onEngineFileSaved(record);
                                    }
                                });
                            }

                            @Override
                            public void onError(final String message) {
                                mainHandler.post(new Runnable() {
                                    @Override
                                    public void run() {
                                        if (listener != null) listener.onEngineFileError(message);
                                    }
                                });
                            }
                        });
            }
        });

        engineContainer.addView(wv);
        return wv;
    }

    private void injectEngineRuntime(WebView wv, String role) {
        String js = "(function(){try{"
                + "window.__MD_ENGINE_ROLE=" + AssetUtils.jsQuote(role) + ";"
                + engineRuntimeJs
                + "}catch(e){}})();";
        wv.evaluateJavascript(js, null);
    }

    private void applySafeHatchMode(WebView wv, boolean desktopMode) {
        if (fallbackBridgeJs == null || fallbackBridgeJs.isEmpty()) return;
        String mode = desktopMode ? "desktop" : "mobile";
        String js = "(function(){try{"
                + fallbackBridgeJs
                + "\nif(window.__modianSetMode){window.__modianSetMode("
                + AssetUtils.jsQuote(mode) + ","
                + AssetUtils.jsQuote(fallbackMobileCss)
                + ");}\n}catch(e){}})();";
        wv.evaluateJavascript(js, null);
    }

    private String normalizeRole(String role) {
        if (ENGINE_IM.equalsIgnoreCase(role)) return ENGINE_IM;
        if (ENGINE_SUBSITE.equalsIgnoreCase(role)) return ENGINE_SUBSITE;
        return ENGINE_MEMBER;
    }

    private String extractUrlFromPayload(String payloadJson) {
        if (payloadJson == null || payloadJson.isEmpty()) return "";
        try {
            JSONObject obj = new JSONObject(payloadJson);
            return obj.optString("url", "");
        } catch (Exception e) {
            return "";
        }
    }

    private class EngineHostBridge {
        private final String role;

        EngineHostBridge(String role) {
            this.role = role;
        }

        @JavascriptInterface
        public void onRpcResult(final String reqId, final boolean ok, final String dataJson, final String errorMsg) {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (listener != null) {
                        listener.onEngineRpcResult(reqId, ok, dataJson, errorMsg);
                    }
                }
            });
        }

        @JavascriptInterface
        public void onEvent(final String engine, final String eventName, final String payloadJson) {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (listener != null) {
                        listener.onEngineEvent(engine != null && !engine.isEmpty() ? engine : role, eventName, payloadJson);
                    }
                }
            });
        }

        @JavascriptInterface
        public String beginBase64File(String fileName, String mimeType) {
            String token = UUID.randomUUID().toString();
            pendingFiles.put(token, new PendingFile(
                    AssetUtils.sanitizeFileName(fileName),
                    mimeType == null || mimeType.isEmpty() ? "application/octet-stream" : mimeType
            ));
            return token;
        }

        @JavascriptInterface
        public void appendBase64Chunk(String token, String base64Chunk) {
            if (token == null || base64Chunk == null) return;
            PendingFile pf = pendingFiles.get(token);
            if (pf == null) return;
            try {
                byte[] decoded = Base64.decode(base64Chunk, Base64.DEFAULT);
                synchronized (pf.buffer) {
                    pf.buffer.write(decoded, 0, decoded.length);
                }
            } catch (IllegalArgumentException e) {
                pendingFiles.remove(token);
                if (listener != null) listener.onEngineFileError("导出文件编码异常");
            }
        }

        @JavascriptInterface
        public void finishBase64File(String token) {
            if (token == null) return;
            final PendingFile pf = pendingFiles.remove(token);
            if (pf == null) return;
            final byte[] bytes;
            synchronized (pf.buffer) {
                bytes = pf.buffer.toByteArray();
            }
            new Thread(new Runnable() {
                @Override
                public void run() {
                    try {
                        final ProjectModel.DownloadRecord rec = downloadHelper.saveBytes(pf.fileName, pf.mimeType, bytes);
                        mainHandler.post(new Runnable() {
                            @Override
                            public void run() {
                                if (listener != null) listener.onEngineFileSaved(rec);
                            }
                        });
                    } catch (final Exception e) {
                        mainHandler.post(new Runnable() {
                            @Override
                            public void run() {
                                if (listener != null) {
                                    listener.onEngineFileError(e.getMessage() != null ? e.getMessage() : "文件保存失败");
                                }
                            }
                        });
                    }
                }
            }).start();
        }
    }

    private class EngineClient extends WebViewClient {
        private final String role;

        EngineClient(String role) {
            this.role = role;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String url = request != null && request.getUrl() != null ? request.getUrl().toString() : "";
            return handleUrl(view, url);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return handleUrl(view, url);
        }

        private boolean handleUrl(WebView view, String url) {
            if (url == null || url.isEmpty()) return false;
            if (url.startsWith("http://") || url.startsWith("https://")) {
                return false;
            }
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            flushCookies();
            injectEngineRuntime(view, role);
            if (role.equals(safeHatchEngine)) {
                applySafeHatchMode(view, safeHatchDesktopMode);
            }
            ModianRoutes.UrlKind kind = ModianRoutes.classifyUrl(url);
            if (listener != null) {
                listener.onEnginePageFinished(role, url, kind);
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request != null && request.isForMainFrame() && listener != null) {
                String msg = error != null && error.getDescription() != null
                        ? error.getDescription().toString() : "后台引擎网络连接失败";
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("url", request.getUrl() != null ? request.getUrl().toString() : "");
                    obj.put("message", msg);
                    listener.onEngineEvent(role, "engine.error", obj.toString());
                } catch (Exception ignored) {}
            }
        }
    }

    private class EngineChromeClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback,
                                         FileChooserParams fileChooserParams) {
            if (listener == null) return false;
            Intent intent;
            try {
                intent = fileChooserParams != null ? fileChooserParams.createIntent() : new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                if (fileChooserParams != null && fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
            } catch (Exception e) {
                intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
            }
            listener.onRequestFileChooser(intent, filePathCallback);
            return true;
        }

        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
            WebView temp = new WebView(activity);
            temp.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                    String u = req != null && req.getUrl() != null ? req.getUrl().toString() : "";
                    if (!u.isEmpty()) view.loadUrl(u);
                    v.destroy();
                    return true;
                }
            });
            WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
            transport.setWebView(temp);
            resultMsg.sendToTarget();
            return true;
        }

        @Override
        public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
            if (!isSafeHatchVisible() || activity.isFinishing()) {
                result.confirm();
                return true;
            }
            new AlertDialog.Builder(activity)
                    .setTitle("提示")
                    .setMessage(message)
                    .setPositiveButton("确定", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface dialog, int which) { result.confirm(); }
                    })
                    .setOnCancelListener(new DialogInterface.OnCancelListener() {
                        @Override
                        public void onCancel(DialogInterface dialog) { result.confirm(); }
                    })
                    .show();
            return true;
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
            if (!isSafeHatchVisible() || activity.isFinishing()) {
                result.confirm();
                return true;
            }
            new AlertDialog.Builder(activity)
                    .setTitle("请确认")
                    .setMessage(message)
                    .setPositiveButton("确定", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface dialog, int which) { result.confirm(); }
                    })
                    .setNegativeButton("取消", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface dialog, int which) { result.cancel(); }
                    })
                    .show();
            return true;
        }

        @Override
        public boolean onJsPrompt(WebView view, String url, String message, String defaultValue, final JsPromptResult result) {
            if (!isSafeHatchVisible() || activity.isFinishing()) {
                result.cancel();
                return true;
            }
            final EditText et = new EditText(activity);
            et.setText(defaultValue == null ? "" : defaultValue);
            new AlertDialog.Builder(activity)
                    .setTitle(message)
                    .setView(et)
                    .setPositiveButton("确定", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface dialog, int which) { result.confirm(et.getText().toString()); }
                    })
                    .setNegativeButton("取消", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface dialog, int which) { result.cancel(); }
                    })
                    .show();
            return true;
        }
    }
}
