package com.maplewhisper.modianmerchant;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 前台全新重绘 UI 容器（UiWebView）：
 * - 通过虚拟同源 https://ui.modianmerchant.local/ 加载本地 assets/ui/ 资源（零网络请求、标准 origin、支持 localStorage）
 * - 通过 window.AppHost 暴露统一的引擎 RPC 与原生能力调用
 * - 缓冲页面就绪前到达的后台事件，页面加载完成后按序回放
 */
public class UiWebViewManager {
    public static final String UI_HOST = "ui.modianmerchant.local";
    public static final String UI_ORIGIN = "https://" + UI_HOST;
    public static final String UI_ENTRY_URL = UI_ORIGIN + "/index.html";

    public interface Listener {
        void onUiInvokeEngine(String reqId, String engine, String action, String payloadJson);
        void onUiInvokeNative(String reqId, String action, String payloadJson);
        void onUiReady();
    }

    private final Activity activity;
    private final WebView webView;
    private final Listener listener;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final List<String> pendingScripts = new ArrayList<>();
    private boolean pageReady = false;

    public UiWebViewManager(Activity activity, WebView webView, Listener listener) {
        this.activity = activity;
        this.webView = webView;
        this.listener = listener;
        configure();
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void configure() {
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setTextZoom(100);

        webView.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        webView.addJavascriptInterface(new AppHostBridge(), "AppHost");
        webView.setWebViewClient(new LocalUiClient());
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                return true;
            }
        });
    }

    public void loadUi() {
        pageReady = false;
        webView.loadUrl(UI_ENTRY_URL);
    }

    public void dispatchRpcResult(String reqId, boolean ok, String dataJson, String errorMsg) {
        String js = "try{window.__uiReceiveRpc&&window.__uiReceiveRpc("
                + AssetUtils.jsQuote(reqId) + ","
                + (ok ? "true" : "false") + ","
                + AssetUtils.jsQuote(dataJson == null ? "null" : dataJson) + ","
                + AssetUtils.jsQuote(errorMsg == null ? "" : errorMsg)
                + ");}catch(e){}";
        evalOrQueue(js);
    }

    public void dispatchEvent(String eventName, String payloadJson) {
        String js = "try{window.__uiReceiveEvent&&window.__uiReceiveEvent("
                + AssetUtils.jsQuote(eventName) + ","
                + AssetUtils.jsQuote(payloadJson == null ? "{}" : payloadJson)
                + ");}catch(e){}";
        evalOrQueue(js);
    }

    public void handleBackPressed(final android.webkit.ValueCallback<Boolean> callback) {
        if (!pageReady) {
            if (callback != null) callback.onReceiveValue(false);
            return;
        }
        webView.evaluateJavascript(
                "try{window.__uiHandleBack?String(window.__uiHandleBack()):'false';}catch(e){'false'}",
                new android.webkit.ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        boolean handled = value != null && value.contains("true");
                        if (callback != null) callback.onReceiveValue(handled);
                    }
                }
        );
    }

    private void evalOrQueue(final String script) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (!pageReady) {
                    if (pendingScripts.size() < 200) {
                        pendingScripts.add(script);
                    }
                    return;
                }
                webView.evaluateJavascript(script, null);
            }
        });
    }

    private void flushPending() {
        List<String> copy = new ArrayList<>(pendingScripts);
        pendingScripts.clear();
        for (String js : copy) {
            webView.evaluateJavascript(js, null);
        }
    }

    public void destroy() {
        try {
            webView.removeJavascriptInterface("AppHost");
            webView.destroy();
        } catch (Exception ignored) {}
    }

    private class AppHostBridge {
        @JavascriptInterface
        public void invokeEngine(final String reqId, final String engine, final String action, final String payloadJson) {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (listener != null) {
                        listener.onUiInvokeEngine(reqId, engine, action, payloadJson);
                    }
                }
            });
        }

        @JavascriptInterface
        public void invokeNative(final String reqId, final String action, final String payloadJson) {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (listener != null) {
                        listener.onUiInvokeNative(reqId, action, payloadJson);
                    }
                }
            });
        }

        @JavascriptInterface
        public void notifyUiReady() {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    pageReady = true;
                    flushPending();
                    if (listener != null) listener.onUiReady();
                }
            });
        }
    }

    private class LocalUiClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request != null ? request.getUrl() : null;
            if (uri == null || !UI_HOST.equalsIgnoreCase(uri.getHost())) {
                return super.shouldInterceptRequest(view, request);
            }
            String path = uri.getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) {
                path = "/index.html";
            }
            // 防路径穿越
            if (path.contains("..")) {
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", null, null);
            }
            String assetPath = "ui" + (path.startsWith("/") ? path : ("/" + path));
            try {
                InputStream is = activity.getAssets().open(assetPath);
                String mime = guessMime(assetPath);
                Map<String, String> headers = new HashMap<>();
                headers.put("Cache-Control", "no-store");
                headers.put("Access-Control-Allow-Origin", "*");
                return new WebResourceResponse(mime, "UTF-8", 200, "OK", headers, is);
            } catch (Exception e) {
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null);
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request != null ? request.getUrl() : null;
            if (uri != null && UI_HOST.equalsIgnoreCase(uri.getHost())) {
                return false;
            }
            return true;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            pageReady = true;
            flushPending();
        }

        private String guessMime(String path) {
            String p = path.toLowerCase();
            if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
            if (p.endsWith(".css")) return "text/css";
            if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript";
            if (p.endsWith(".json")) return "application/json";
            if (p.endsWith(".svg")) return "image/svg+xml";
            if (p.endsWith(".png")) return "image/png";
            if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
            if (p.endsWith(".webp")) return "image/webp";
            if (p.endsWith(".woff2")) return "font/woff2";
            return "application/octet-stream";
        }
    }
}
