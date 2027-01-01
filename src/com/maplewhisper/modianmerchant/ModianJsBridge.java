package com.maplewhisper.modianmerchant;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * WebView ↔ Native 安全双向桥接：
 * - onStateSync: 纯只读同步 Vuex/Router 状态给原生界面
 * - beginBase64File / appendBase64Chunk / finishBase64File: 分片落盘 Blob 导出（规避 Binder 1MB 上限）
 * - saveBase64File: 小文件直存兜底
 * - copyText / showToast: 实用交互辅助
 */
public class ModianJsBridge {
    public interface Listener {
        void onStateSync(ProjectModel.SyncState state);
        void onFileSaved(ProjectModel.DownloadRecord record);
        void onFileError(String error);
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

    private final Context context;
    private final DownloadStoreHelper downloadHelper;
    private final Listener listener;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Map<String, PendingFile> pendingFiles = new ConcurrentHashMap<>();

    public ModianJsBridge(Context context, DownloadStoreHelper downloadHelper, Listener listener) {
        this.context = context.getApplicationContext();
        this.downloadHelper = downloadHelper;
        this.listener = listener;
    }

    @JavascriptInterface
    public void onStateSync(final String jsonPayload) {
        final ProjectModel.SyncState state = ProjectModel.SyncState.fromJson(jsonPayload);
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (listener != null) listener.onStateSync(state);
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
            notifyError("导出文件编码异常");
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
        saveBytesAsync(pf.fileName, pf.mimeType, bytes);
    }

    @JavascriptInterface
    public void saveBase64File(String fileName, String mimeType, String base64Body) {
        try {
            byte[] bytes = Base64.decode(base64Body == null ? "" : base64Body, Base64.DEFAULT);
            saveBytesAsync(AssetUtils.sanitizeFileName(fileName), mimeType, bytes);
        } catch (Exception e) {
            notifyError("导出文件失败: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void copyText(final String text) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                try {
                    ClipboardManager cm = (ClipboardManager) context.getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) {
                        cm.setPrimaryClip(ClipData.newPlainText("modian", text == null ? "" : text));
                        Toast.makeText(context, "已复制到剪贴板", Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception ignored) {}
            }
        });
    }

    @JavascriptInterface
    public void showToast(final String message) {
        if (message == null || message.trim().isEmpty()) return;
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(context, message, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void saveBytesAsync(final String fileName, final String mimeType, final byte[] bytes) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    final ProjectModel.DownloadRecord rec = downloadHelper.saveBytes(fileName, mimeType, bytes);
                    mainHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            if (listener != null) listener.onFileSaved(rec);
                        }
                    });
                } catch (final Exception e) {
                    notifyError(e.getMessage() != null ? e.getMessage() : "保存文件失败");
                }
            }
        }).start();
    }

    private void notifyError(final String msg) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (listener != null) listener.onFileError(msg);
            }
        });
    }
}
