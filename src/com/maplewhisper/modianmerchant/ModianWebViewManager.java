package com.maplewhisper.modianmerchant;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Message;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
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
import android.app.AlertDialog;
import android.content.DialogInterface;

/**
 * 摩点商家后台增强型 WebView 管理器：
 * - Cookie 与登录态持久化
 * - 多窗口 window.open / target=_blank 原页接管
 * - 文件选择上传（图片/Excel/PDF 多选，防取消死锁）
 * - HTTP 带 Cookie 下载 + JS 分片 Blob 导出
 * - 移动端自适应 CSS 与只读 Vuex/Router 桥接 JS 自动注入
 * - 「适配模式」⇄「PC原版模式」一键无缝切换
 */
public class ModianWebViewManager {
    public static final String MOBILE_UA_SUFFIX = " ModianMerchantApp/1.0";
    public static final String DESKTOP_UA =
            "Mozilla/5.0 (Linux; Android 13; Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 ModianMerchantApp/1.0";

    public interface Callbacks {
        void onPageStarted(String url);
        void onPageFinished(String url, ModianRoutes.UrlKind kind);
        void onProgressChanged(int progress);
        void onLoadError(String url, String description);
        void onRequestFileChooser(Intent chooserIntent, ValueCallback<Uri[]> callback);
        void onExternalUrl(String url);
        void onHttpDownloadStarted(String url);
    }

    private final Activity activity;
    private final WebView webView;
    private final DownloadStoreHelper downloadHelper;
    private final ModianJsBridge jsBridge;
    private final Callbacks callbacks;

    private final String mobileCss;
    private final String bridgeJs;
    private final String defaultMobileUa;
    private boolean desktopMode = false;

    public ModianWebViewManager(Activity activity,
                                WebView webView,
                                DownloadStoreHelper downloadHelper,
                                ModianJsBridge.Listener bridgeListener,
                                Callbacks callbacks) {
        this.activity = activity;
        this.webView = webView;
        this.downloadHelper = downloadHelper;
        this.callbacks = callbacks;
        this.jsBridge = new ModianJsBridge(activity, downloadHelper, bridgeListener);
        this.mobileCss = AssetUtils.readAssetText(activity, "modian_mobile.css");
        this.bridgeJs = AssetUtils.readAssetText(activity, "modian_bridge.js");
        this.defaultMobileUa = webView.getSettings().getUserAgentString() + MOBILE_UA_SUFFIX;
        configure();
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void configure() {
        WebSettings s = webView.getSettings();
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
        s.setUserAgentString(defaultMobileUa);
        s.setTextZoom(100);

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(webView, true);

        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);
        webView.addJavascriptInterface(jsBridge, "ModianBridge");
        webView.setWebViewClient(new Client());
        webView.setWebChromeClient(new ChromeClient());
        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimeType, long contentLength) {
                if (url == null || url.isEmpty()) return;
                if (url.startsWith("blob:") || url.startsWith("data:")) {
                    // Already intercepted by modian_bridge.js
                    return;
                }
                if (callbacks != null) callbacks.onHttpDownloadStarted(url);
                String referer = webView.getUrl() != null ? webView.getUrl() : ModianRoutes.HOME_URL;
                downloadHelper.downloadHttp(url, userAgent, contentDisposition, mimeType, referer,
                        new DownloadStoreHelper.DownloadCallback() {
                            @Override
                            public void onComplete(final ProjectModel.DownloadRecord record) {
                                activity.runOnUiThread(new Runnable() {
                                    @Override
                                    public void run() {
                                        jsBridge.showToast("已下载: " + record.fileName);
                                        if (callbacks instanceof MainActivity) {
                                            ((MainActivity) callbacks).onFileSaved(record);
                                        }
                                    }
                                });
                            }

                            @Override
                            public void onError(final String message) {
                                activity.runOnUiThread(new Runnable() {
                                    @Override
                                    public void run() {
                                        jsBridge.showToast("下载失败: " + message);
                                    }
                                });
                            }
                        });
            }
        });
    }

    public boolean isDesktopMode() {
        return desktopMode;
    }

    public void setDesktopMode(boolean desktop, boolean reloadIfNeeded) {
        this.desktopMode = desktop;
        WebSettings s = webView.getSettings();
        s.setUserAgentString(desktop ? DESKTOP_UA : defaultMobileUa);
        webView.setInitialScale(0);
        applyModeAndInject();
        if (reloadIfNeeded) {
            webView.reload();
        }
    }

    public void applyModeAndInject() {
        String mode = desktopMode ? "desktop" : "mobile";
        String script = "(function(){try{"
                + bridgeJs
                + "\nif(window.__modianSetMode){window.__modianSetMode("
                + AssetUtils.jsQuote(mode) + ","
                + AssetUtils.jsQuote(mobileCss)
                + ");}\n}catch(e){}})();";
        webView.evaluateJavascript(script, null);
    }

    public void syncNow() {
        webView.evaluateJavascript("try{window.__modianSyncNow&&window.__modianSyncNow();}catch(e){}", null);
    }

    public void navigate(String routeOrUrl) {
        String full = ModianRoutes.toFullUrl(routeOrUrl);
        String current = webView.getUrl();
        ModianRoutes.UrlKind curKind = ModianRoutes.classifyUrl(current);
        ModianRoutes.UrlKind dstKind = ModianRoutes.classifyUrl(full);

        if (curKind == ModianRoutes.UrlKind.MEMBER_SPA && dstKind == ModianRoutes.UrlKind.MEMBER_SPA) {
            String path = full.startsWith(ModianRoutes.MEMBER)
                    ? full.substring(ModianRoutes.MEMBER.length())
                    : routeOrUrl;
            String js = "try{if(window.__modianAppNavigate){window.__modianAppNavigate("
                    + AssetUtils.jsQuote(path) + ");}else{location.href="
                    + AssetUtils.jsQuote(full) + ";}}catch(e){location.href="
                    + AssetUtils.jsQuote(full) + ";}";
            webView.evaluateJavascript(js, null);
        } else {
            webView.loadUrl(full);
        }
    }

    public void selectProject(ProjectModel project, String targetSubRoute) {
        if (project == null) return;
        String full = ModianRoutes.toFullUrl(targetSubRoute);
        String path = full.startsWith(ModianRoutes.MEMBER)
                ? full.substring(ModianRoutes.MEMBER.length())
                : targetSubRoute;
        String current = webView.getUrl();
        if (ModianRoutes.classifyUrl(current) == ModianRoutes.UrlKind.MEMBER_SPA) {
            String js = "try{if(window.__modianSelectProject){window.__modianSelectProject("
                    + AssetUtils.jsQuote(project.id) + ","
                    + AssetUtils.jsQuote(project.tempId) + ","
                    + AssetUtils.jsQuote(path)
                    + ");}else{location.href=" + AssetUtils.jsQuote(full) + ";}}catch(e){location.href="
                    + AssetUtils.jsQuote(full) + ";}";
            webView.evaluateJavascript(js, null);
        } else {
            webView.loadUrl(full);
        }
    }

    public void clearCacheAndReload() {
        webView.clearCache(true);
        webView.reload();
    }

    public void clearCookiesAndRelogin() {
        clearCookiesAndLoadUrl(ModianRoutes.LOGIN_URL);
    }

    public void clearCookiesAndLoadUrl(final String targetUrl) {
        clearFrontendUserStorage();
        final CookieManager cm = CookieManager.getInstance();
        cm.removeAllCookies(new ValueCallback<Boolean>() {
            @Override
            public void onReceiveValue(Boolean value) {
                cm.flush();
                webView.clearHistory();
                webView.loadUrl(targetUrl);
            }
        });
    }

    public void restoreSessionAndLoad(final AccountVaultManager.SavedAccount account, final String targetUrl) {
        clearFrontendUserStorage();
        final CookieManager cm = CookieManager.getInstance();
        cm.removeAllCookies(new ValueCallback<Boolean>() {
            @Override
            public void onReceiveValue(Boolean value) {
                if (account != null && account.domainCookies != null) {
                    for (java.util.Map.Entry<String, String> entry : account.domainCookies.entrySet()) {
                        String domainUrl = entry.getKey();
                        String raw = entry.getValue();
                        // 写入共享 .modian.com 域与原具体域名，保证跨子域登录态同步恢复
                        for (String hdr : AccountVaultManager.buildSetCookieHeaders(raw, ".modian.com")) {
                            cm.setCookie("https://modian.com", hdr);
                        }
                        for (String hdr : AccountVaultManager.buildSetCookieHeaders(raw, null)) {
                            cm.setCookie(domainUrl, hdr);
                        }
                    }
                }
                cm.flush();
                webView.clearHistory();
                webView.loadUrl(targetUrl);
            }
        });
    }

    public void clearFrontendUserStorage() {
        try {
            webView.evaluateJavascript(
                    "try{localStorage.removeItem('MDUSERINFO');sessionStorage.clear();}catch(e){}",
                    null
            );
        } catch (Exception ignored) {}
    }

    public void fillLoginCredentials(String phone, String password) {
        String js = "try{if(window.__modianFillLogin){window.__modianFillLogin("
                + AssetUtils.jsQuote(phone == null ? "" : phone) + ","
                + AssetUtils.jsQuote(password == null ? "" : password)
                + ");}}catch(e){}";
        webView.evaluateJavascript(js, null);
    }

    public void handleWebBack(final ValueCallback<Boolean> callback) {
        try {
            webView.evaluateJavascript(
                    "try{window.__modianHandleBack?window.__modianHandleBack():'';}catch(e){''}",
                    new ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String value) {
                            boolean handled = value != null && value.contains("handled");
                            if (callback != null) callback.onReceiveValue(handled);
                        }
                    }
            );
        } catch (Exception e) {
            if (callback != null) callback.onReceiveValue(false);
        }
    }

    public void flushCookies() {
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {}
    }

    public void destroy() {
        flushCookies();
        webView.stopLoading();
        webView.setWebChromeClient(null);
        webView.setWebViewClient(null);
        webView.removeJavascriptInterface("ModianBridge");
        webView.destroy();
    }

    private class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null) return false;
            return handleUrl(view, uri.toString());
        }

        private boolean handleUrl(WebView view, String url) {
            if (url == null || url.isEmpty()) return false;
            String lower = url.toLowerCase();
            if (lower.startsWith("tel:") || lower.startsWith("mailto:")
                    || lower.startsWith("sms:") || lower.startsWith("weixin:")
                    || lower.startsWith("alipays:") || lower.startsWith("mqqapi:")
                    || lower.startsWith("intent:")) {
                if (callbacks != null) callbacks.onExternalUrl(url);
                return true;
            }
            ModianRoutes.UrlKind kind = ModianRoutes.classifyUrl(url);
            if (kind == ModianRoutes.UrlKind.EXTERNAL) {
                if (callbacks != null) callbacks.onExternalUrl(url);
                return true;
            }
            return false;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            if (callbacks != null) callbacks.onPageStarted(url);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            ModianRoutes.UrlKind kind = ModianRoutes.classifyUrl(url);
            if (kind != ModianRoutes.UrlKind.LOGIN_PAGE) {
                applyModeAndInject();
            } else {
                // 登录页保持原版布局，仅注入轻量桥接脚本（用于安全预填账号密码）
                view.evaluateJavascript(bridgeJs, null);
            }
            flushCookies();
            if (callbacks != null) callbacks.onPageFinished(url, kind);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request != null && request.isForMainFrame()) {
                String desc = error != null && error.getDescription() != null
                        ? error.getDescription().toString()
                        : "网络连接异常";
                if (callbacks != null) callbacks.onLoadError(String.valueOf(request.getUrl()), desc);
            }
        }
    }

    private class ChromeClient extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            if (callbacks != null) callbacks.onProgressChanged(newProgress);
            if (newProgress >= 40) {
                String url = view.getUrl();
                if (url != null && ModianRoutes.classifyUrl(url) != ModianRoutes.UrlKind.LOGIN_PAGE) {
                    applyModeAndInject();
                }
            }
        }

        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
            // 将摩点后台所有 window.open / target="_blank"（编辑项目、客服、文档下载等）在当前 WebView 内接管
            WebView temp = new WebView(activity);
            temp.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                    if (req != null && req.getUrl() != null) {
                        String u = req.getUrl().toString();
                        ModianRoutes.UrlKind kind = ModianRoutes.classifyUrl(u);
                        if (kind == ModianRoutes.UrlKind.EXTERNAL) {
                            if (callbacks != null) callbacks.onExternalUrl(u);
                        } else {
                            webView.loadUrl(u);
                        }
                    }
                    final WebView toDestroy = v;
                    webView.post(new Runnable() {
                        @Override
                        public void run() {
                            try { toDestroy.destroy(); } catch (Exception ignored) {}
                        }
                    });
                    return true;
                }
            });
            WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
            transport.setWebView(temp);
            resultMsg.sendToTarget();
            return true;
        }

        @Override
        public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback,
                                         FileChooserParams fileChooserParams) {
            Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            String[] acceptTypes = fileChooserParams != null ? fileChooserParams.getAcceptTypes() : null;
            if (acceptTypes != null && acceptTypes.length == 1
                    && acceptTypes[0] != null && !acceptTypes[0].trim().isEmpty()) {
                intent.setType(acceptTypes[0].trim());
            } else {
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
                        "image/*",
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        "application/vnd.ms-excel",
                        "text/csv",
                        "application/pdf",
                        "application/octet-stream"
                });
            }
            if (fileChooserParams != null && fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }
            Intent chooser = Intent.createChooser(intent, "选择图片或文件");
            if (callbacks != null) {
                callbacks.onRequestFileChooser(chooser, filePathCallback);
                return true;
            }
            filePathCallback.onReceiveValue(null);
            return false;
        }

        @Override
        public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
            if (activity.isFinishing()) { result.cancel(); return true; }
            new AlertDialog.Builder(activity)
                    .setTitle("摩点商家台提示")
                    .setMessage(message)
                    .setPositiveButton("知道了", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface dialog, int which) { result.confirm(); }
                    })
                    .setOnCancelListener(new DialogInterface.OnCancelListener() {
                        @Override
                        public void onCancel(DialogInterface dialog) { result.cancel(); }
                    })
                    .show();
            return true;
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
            if (activity.isFinishing()) { result.cancel(); return true; }
            new AlertDialog.Builder(activity)
                    .setTitle("请确认")
                    .setMessage(message)
                    .setPositiveButton("确认", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface dialog, int which) { result.confirm(); }
                    })
                    .setNegativeButton("取消", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface dialog, int which) { result.cancel(); }
                    })
                    .setOnCancelListener(new DialogInterface.OnCancelListener() {
                        @Override
                        public void onCancel(DialogInterface dialog) { result.cancel(); }
                    })
                    .show();
            return true;
        }

        @Override
        public boolean onJsPrompt(WebView view, String url, String message, String defaultValue,
                                  final JsPromptResult result) {
            if (activity.isFinishing()) { result.cancel(); return true; }
            final EditText input = new EditText(activity);
            input.setText(defaultValue == null ? "" : defaultValue);
            new AlertDialog.Builder(activity)
                    .setTitle(message)
                    .setView(input)
                    .setPositiveButton("确认", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface dialog, int which) {
                            result.confirm(input.getText().toString());
                        }
                    })
                    .setNegativeButton("取消", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface dialog, int which) { result.cancel(); }
                    })
                    .setOnCancelListener(new DialogInterface.OnCancelListener() {
                        @Override
                        public void onCancel(DialogInterface dialog) { result.cancel(); }
                    })
                    .show();
            return true;
        }
    }
}
