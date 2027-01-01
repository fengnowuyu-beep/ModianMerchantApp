package com.maplewhisper.modianmerchant;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.CookieManager;
import android.webkit.MimeTypeMap;
import android.webkit.URLUtil;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * 统一文件下载与导出管理器：
 * - Android 10+ 走 MediaStore.Downloads（无需额外存储权限）
 * - Android 7-9 写入公共 Downloads/ModianMerchant
 * - 支持 HTTP 带 Cookie 下载与 JS 分片 Base64 Blob 保存
 * - 持久化历史记录，支持一键打开/分享
 */
public class DownloadStoreHelper {
    private static final String PREFS = "modian_downloads_prefs";
    private static final String KEY_HISTORY = "history_json";
    private static final int MAX_HISTORY = 50;
    private static final String SUB_DIR = "ModianMerchant";

    public interface DownloadCallback {
        void onComplete(ProjectModel.DownloadRecord record);
        void onError(String message);
    }

    private final Context context;

    public DownloadStoreHelper(Context context) {
        this.context = context.getApplicationContext();
    }

    public ProjectModel.DownloadRecord saveBytes(String rawFileName, String mimeType, byte[] data) throws Exception {
        String fileName = AssetUtils.sanitizeFileName(rawFileName);
        String mime = resolveMime(fileName, mimeType);
        Uri uri;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver cr = context.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
            values.put(MediaStore.Downloads.MIME_TYPE, mime);
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + SUB_DIR);
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) {
                throw new IllegalStateException("无法创建下载文件记录");
            }
            OutputStream out = cr.openOutputStream(uri);
            if (out == null) {
                throw new IllegalStateException("无法打开下载输出流");
            }
            try {
                out.write(data);
                out.flush();
            } finally {
                out.close();
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.Downloads.IS_PENDING, 0);
            cr.update(uri, done, null, null);
        } else {
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), SUB_DIR);
            if (!dir.exists() && !dir.mkdirs()) {
                dir = new File(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), SUB_DIR);
                if (!dir.exists()) dir.mkdirs();
            }
            File target = uniqueFile(dir, fileName);
            FileOutputStream fos = new FileOutputStream(target);
            try {
                fos.write(data);
                fos.flush();
            } finally {
                fos.close();
            }
            uri = Uri.fromFile(target);
            fileName = target.getName();
        }

        ProjectModel.DownloadRecord rec = new ProjectModel.DownloadRecord(
                UUID.randomUUID().toString(),
                fileName,
                mime,
                uri.toString(),
                data.length,
                System.currentTimeMillis()
        );
        addRecord(rec);
        return rec;
    }

    public void downloadHttp(final String url, final String userAgent, final String contentDisposition,
                             final String mimeType, final String referer, final DownloadCallback callback) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                InputStream in = null;
                try {
                    String guessed = URLUtil.guessFileName(url, contentDisposition, mimeType);
                    URL u = new URL(url);
                    conn = (HttpURLConnection) u.openConnection();
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setInstanceFollowRedirects(true);
                    String cookie = CookieManager.getInstance().getCookie(url);
                    if (cookie != null && !cookie.isEmpty()) {
                        conn.setRequestProperty("Cookie", cookie);
                    }
                    if (userAgent != null && !userAgent.isEmpty()) {
                        conn.setRequestProperty("User-Agent", userAgent);
                    }
                    if (referer != null && !referer.isEmpty()) {
                        conn.setRequestProperty("Referer", referer);
                    }
                    int code = conn.getResponseCode();
                    if (code < 200 || code >= 300) {
                        throw new IllegalStateException("服务器返回异常状态码: " + code);
                    }
                    String cd = conn.getHeaderField("Content-Disposition");
                    if (cd != null && !cd.isEmpty()) {
                        guessed = URLUtil.guessFileName(url, cd, conn.getContentType());
                    }
                    String ct = conn.getContentType();
                    if (ct == null || ct.isEmpty()) ct = mimeType;
                    // Strip charset suffix if present
                    if (ct != null && ct.contains(";")) {
                        ct = ct.substring(0, ct.indexOf(';')).trim();
                    }

                    in = new BufferedInputStream(conn.getInputStream());
                    String safeName = AssetUtils.sanitizeFileName(guessed);
                    String finalMime = resolveMime(safeName, ct);
                    ProjectModel.DownloadRecord rec = streamToStorage(safeName, finalMime, in);
                    if (callback != null) callback.onComplete(rec);
                } catch (Exception e) {
                    if (callback != null) {
                        callback.onError(e.getMessage() != null ? e.getMessage() : "下载失败");
                    }
                } finally {
                    if (in != null) {
                        try { in.close(); } catch (Exception ignored) {}
                    }
                    if (conn != null) conn.disconnect();
                }
            }
        }).start();
    }

    private ProjectModel.DownloadRecord streamToStorage(String fileName, String mime, InputStream in) throws Exception {
        Uri uri;
        long total = 0;
        byte[] buf = new byte[8192];
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver cr = context.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
            values.put(MediaStore.Downloads.MIME_TYPE, mime);
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + SUB_DIR);
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new IllegalStateException("无法写入系统下载目录");
            OutputStream out = cr.openOutputStream(uri);
            if (out == null) throw new IllegalStateException("无法打开输出流");
            try {
                int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                    total += n;
                }
                out.flush();
            } finally {
                out.close();
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.Downloads.IS_PENDING, 0);
            cr.update(uri, done, null, null);
        } else {
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), SUB_DIR);
            if (!dir.exists() && !dir.mkdirs()) {
                dir = new File(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), SUB_DIR);
                if (!dir.exists()) dir.mkdirs();
            }
            File target = uniqueFile(dir, fileName);
            FileOutputStream fos = new FileOutputStream(target);
            try {
                int n;
                while ((n = in.read(buf)) != -1) {
                    fos.write(buf, 0, n);
                    total += n;
                }
                fos.flush();
            } finally {
                fos.close();
            }
            uri = Uri.fromFile(target);
            fileName = target.getName();
        }
        ProjectModel.DownloadRecord rec = new ProjectModel.DownloadRecord(
                UUID.randomUUID().toString(), fileName, mime, uri.toString(), total, System.currentTimeMillis()
        );
        addRecord(rec);
        return rec;
    }

    private File uniqueFile(File dir, String name) {
        File f = new File(dir, name);
        if (!f.exists()) return f;
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String ext = dot > 0 ? name.substring(dot) : "";
        for (int i = 1; i < 1000; i++) {
            File cand = new File(dir, base + "(" + i + ")" + ext);
            if (!cand.exists()) return cand;
        }
        return new File(dir, base + "_" + System.currentTimeMillis() + ext);
    }

    private String resolveMime(String fileName, String rawMime) {
        if (rawMime != null && !rawMime.isEmpty() && !"application/octet-stream".equalsIgnoreCase(rawMime)) {
            return rawMime;
        }
        int dot = fileName.lastIndexOf('.');
        if (dot >= 0 && dot < fileName.length() - 1) {
            String ext = fileName.substring(dot + 1).toLowerCase();
            if ("xlsx".equals(ext)) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            if ("xls".equals(ext)) return "application/vnd.ms-excel";
            if ("csv".equals(ext)) return "text/csv";
            String guessed = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            if (guessed != null && !guessed.isEmpty()) return guessed;
        }
        return "application/octet-stream";
    }

    public List<ProjectModel.DownloadRecord> getHistory() {
        SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = sp.getString(KEY_HISTORY, "[]");
        List<ProjectModel.DownloadRecord> list = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                ProjectModel.DownloadRecord r = ProjectModel.DownloadRecord.fromJson(arr.optJSONObject(i));
                if (r != null) list.add(r);
            }
        } catch (Exception ignored) {}
        return list;
    }

    private synchronized void addRecord(ProjectModel.DownloadRecord rec) {
        List<ProjectModel.DownloadRecord> list = getHistory();
        list.add(0, rec);
        while (list.size() > MAX_HISTORY) {
            list.remove(list.size() - 1);
        }
        JSONArray arr = new JSONArray();
        for (ProjectModel.DownloadRecord r : list) {
            arr.put(r.toJson());
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString(KEY_HISTORY, arr.toString()).apply();
    }

    public void openFile(Context activityContext, ProjectModel.DownloadRecord rec) {
        if (rec == null || rec.uriString.isEmpty()) return;
        try {
            Uri uri = Uri.parse(rec.uriString);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, rec.mimeType);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            activityContext.startActivity(Intent.createChooser(intent, "打开文件"));
        } catch (Exception e) {
            Toast.makeText(activityContext, "未找到可打开此文件的应用，文件已保存在下载目录/ModianMerchant", Toast.LENGTH_LONG).show();
        }
    }

    public void shareFile(Context activityContext, ProjectModel.DownloadRecord rec) {
        if (rec == null || rec.uriString.isEmpty()) return;
        try {
            Uri uri = Uri.parse(rec.uriString);
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType(rec.mimeType);
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            activityContext.startActivity(Intent.createChooser(intent, "分享文件"));
        } catch (Exception e) {
            Toast.makeText(activityContext, "分享失败: " + e.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }
}
