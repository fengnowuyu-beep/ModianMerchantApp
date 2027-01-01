package com.maplewhisper.modianmerchant;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * GitHub Release 应用内更新检测、下载与覆盖安装模块。
 * 更新源：https://api.github.com/repos/fengnowuyu-beep/ModianMerchantApp/releases/latest
 */
public class AppUpdateChecker {
    public static final String REPO_OWNER = "fengnowuyu-beep";
    public static final String REPO_NAME = "ModianMerchantApp";
    public static final String GITHUB_REPO_URL = "https://github.com/" + REPO_OWNER + "/" + REPO_NAME;
    public static final String RELEASES_PAGE_URL = GITHUB_REPO_URL + "/releases";
    public static final String LATEST_API_URL = "https://api.github.com/repos/" + REPO_OWNER + "/" + REPO_NAME + "/releases/latest";

    public static final int REQ_INSTALL_UNKNOWN_APP = 1002;
    private static final String PREFS = "modian_update_prefs";
    private static final String KEY_IGNORED_TAG = "ignored_tag";
    private static final String KEY_LAST_AUTO_CHECK = "last_auto_check_ms";
    private static final long AUTO_CHECK_INTERVAL_MS = 12L * 60L * 60L * 1000L; // 12 小时

    public static class ReleaseInfo {
        public final String tagName;
        public final String version;
        public final String name;
        public final String body;
        public final String htmlUrl;
        public final String apkDownloadUrl;
        public final String apkName;
        public final long apkSizeBytes;

        public ReleaseInfo(String tagName, String version, String name, String body,
                           String htmlUrl, String apkDownloadUrl, String apkName, long apkSizeBytes) {
            this.tagName = safe(tagName);
            this.version = safe(version);
            this.name = safe(name);
            this.body = safe(body);
            this.htmlUrl = safe(htmlUrl).isEmpty() ? RELEASES_PAGE_URL : safe(htmlUrl);
            this.apkDownloadUrl = safe(apkDownloadUrl);
            this.apkName = safe(apkName).isEmpty() ? ("ModianMerchant-" + this.tagName + ".apk") : safe(apkName);
            this.apkSizeBytes = apkSizeBytes;
        }
    }

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private File pendingApkFile = null;
    private boolean checking = false;

    // ================= 纯静态语义化版本比较与 JSON 解析（支持 JDK 单元测试） =================

    public static String normalizeVersion(String raw) {
        if (raw == null) return "";
        String s = raw.trim();
        if (s.startsWith("v") || s.startsWith("V")) {
            s = s.substring(1).trim();
        }
        int plus = s.indexOf('+');
        if (plus >= 0) {
            s = s.substring(0, plus).trim();
        }
        return s;
    }

    /**
     * 语义化版本比较：v1 > v2 返回正数，相等返回 0，v1 < v2 返回负数。
     * 同主版本下，正式版（1.2.0）高于预发布版（1.2.0-beta1）。
     */
    public static int compareVersions(String raw1, String raw2) {
        String v1 = normalizeVersion(raw1);
        String v2 = normalizeVersion(raw2);
        if (v1.equals(v2)) return 0;

        String[] p1 = splitPreRelease(v1);
        String[] p2 = splitPreRelease(v2);

        String[] n1 = p1[0].split("\\.");
        String[] n2 = p2[0].split("\\.");
        int len = Math.max(n1.length, n2.length);
        for (int i = 0; i < len; i++) {
            String s1 = i < n1.length ? n1[i].trim() : "0";
            String s2 = i < n2.length ? n2[i].trim() : "0";
            boolean isNum1 = s1.matches("\\d+");
            boolean isNum2 = s2.matches("\\d+");
            if (isNum1 && isNum2) {
                int i1 = Integer.parseInt(s1);
                int i2 = Integer.parseInt(s2);
                if (i1 != i2) return Integer.compare(i1, i2);
            } else {
                int cmp = s1.compareToIgnoreCase(s2);
                if (cmp != 0) return cmp;
            }
        }

        // 主版本相同，比较预发布标记
        boolean pre1 = !p1[1].isEmpty();
        boolean pre2 = !p2[1].isEmpty();
        if (!pre1 && pre2) return 1;
        if (pre1 && !pre2) return -1;
        return p1[1].compareToIgnoreCase(p2[1]);
    }

    private static String[] splitPreRelease(String v) {
        int dash = v.indexOf('-');
        if (dash < 0) return new String[]{v, ""};
        return new String[]{v.substring(0, dash), v.substring(dash + 1)};
    }

    public static ReleaseInfo parseReleaseJson(String json) {
        if (json == null || json.trim().isEmpty()) return null;
        try {
            JSONObject o = new JSONObject(json);
            if (o.optBoolean("draft", false)) return null;
            String tag = o.optString("tag_name", "").trim();
            if (tag.isEmpty()) return null;
            String ver = normalizeVersion(tag);
            String name = o.optString("name", tag);
            String body = o.optString("body", "");
            String htmlUrl = o.optString("html_url", RELEASES_PAGE_URL);
            String apkUrl = "";
            String apkName = "";
            long apkSize = 0L;

            JSONArray assets = o.optJSONArray("assets");
            if (assets != null) {
                for (int i = 0; i < assets.length(); i++) {
                    JSONObject a = assets.optJSONObject(i);
                    if (a == null) continue;
                    String an = a.optString("name", "");
                    String dl = a.optString("browser_download_url", "");
                    if (an.toLowerCase().endsWith(".apk") && !dl.isEmpty()) {
                        apkUrl = dl;
                        apkName = an;
                        apkSize = a.optLong("size", 0L);
                        break;
                    }
                }
            }
            return new ReleaseInfo(tag, ver, name, body, htmlUrl, apkUrl, apkName, apkSize);
        } catch (Exception e) {
            return null;
        }
    }

    private static String safe(String s) {
        return s == null ? "" : s.trim();
    }

    // ================= 在线检测、下载与拉起安装 =================

    public String getCurrentVersion(Context context) {
        try {
            String ver = context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName;
            return ver == null ? "0.0.0" : ver;
        } catch (Exception e) {
            return "0.0.0";
        }
    }

    public void checkForUpdates(final Activity activity, final boolean manual) {
        if (activity == null || activity.isFinishing() || checking) return;
        final SharedPreferences sp = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        if (!manual) {
            long last = sp.getLong(KEY_LAST_AUTO_CHECK, 0L);
            if (now - last < AUTO_CHECK_INTERVAL_MS) return;
        }

        checking = true;
        final String currentVer = getCurrentVersion(activity);
        if (manual) {
            Toast.makeText(activity, "正在检查GitHub更新…", Toast.LENGTH_SHORT).show();
        }

        new Thread(new Runnable() {
            @Override
            public void run() {
                int code = -1;
                String json = "";
                String err = "";
                try {
                    HttpResult res = httpGetFollowRedirects(LATEST_API_URL, true, currentVer);
                    code = res.code;
                    json = res.body;
                } catch (Exception e) {
                    err = e.getMessage() != null ? e.getMessage() : "网络连接失败";
                }

                final int fCode = code;
                final String fErr = err;
                final ReleaseInfo info = (code == 200) ? parseReleaseJson(json) : null;

                mainHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        checking = false;
                        if (activity.isFinishing()) return;
                        sp.edit().putLong(KEY_LAST_AUTO_CHECK, System.currentTimeMillis()).apply();

                        if (fCode == 404) {
                            if (manual) {
                                Toast.makeText(activity, "GitHub仓库暂无已发布的Release版本", Toast.LENGTH_SHORT).show();
                            }
                            return;
                        }
                        if (fCode != 200 || info == null) {
                            if (manual) {
                                showCheckFailedDialog(activity, fErr.isEmpty() ? ("HTTP " + fCode) : fErr);
                            }
                            return;
                        }
                        if (compareVersions(info.tagName, currentVer) <= 0) {
                            if (manual) {
                                Toast.makeText(activity, "当前已是最新版本 v" + currentVer, Toast.LENGTH_SHORT).show();
                            }
                            return;
                        }
                        if (!manual) {
                            String ignored = sp.getString(KEY_IGNORED_TAG, "");
                            if (info.tagName.equals(ignored)) return;
                        }
                        showUpdateDialog(activity, currentVer, info, manual);
                    }
                });
            }
        }).start();
    }

    private void showCheckFailedDialog(final Activity activity, String detail) {
        new AlertDialog.Builder(activity)
                .setTitle("检查更新失败")
                .setMessage("暂时无法连接到GitHub更新源（" + detail + "）。\n你也可以直接在浏览器打开Release页面查看最新版本。")
                .setPositiveButton("打开Release页", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        openUrl(activity, RELEASES_PAGE_URL);
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void showUpdateDialog(final Activity activity, String currentVer,
                                  final ReleaseInfo info, final boolean manual) {
        StringBuilder msg = new StringBuilder();
        msg.append("当前版本：v").append(currentVer)
                .append("  →  最新版本：").append(info.tagName);
        if (info.apkSizeBytes > 0) {
            msg.append("\n安装包大小：").append(AssetUtils.formatFileSize(info.apkSizeBytes));
        }
        String notes = info.body.isEmpty() ? "体验优化与问题修复" : info.body.trim();
        if (notes.length() > 600) {
            notes = notes.substring(0, 600) + "\n…";
        }
        msg.append("\n\n更新内容：\n").append(notes);

        AlertDialog.Builder builder = new AlertDialog.Builder(activity)
                .setTitle("发现新版本 " + info.tagName)
                .setMessage(msg.toString());

        if (!info.apkDownloadUrl.isEmpty()) {
            builder.setPositiveButton("立即下载安装", new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface dialog, int which) {
                    startDownloadAndInstall(activity, info);
                }
            });
            builder.setNeutralButton("浏览器下载", new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface dialog, int which) {
                    openUrl(activity, info.htmlUrl);
                }
            });
        } else {
            builder.setPositiveButton("前往GitHub下载", new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface dialog, int which) {
                    openUrl(activity, info.htmlUrl);
                }
            });
        }

        if (manual) {
            builder.setNegativeButton("稍后", null);
        } else {
            builder.setNegativeButton("忽略此版本", new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface dialog, int which) {
                    activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                            .edit().putString(KEY_IGNORED_TAG, info.tagName).apply();
                }
            });
        }
        builder.show();
    }

    private void startDownloadAndInstall(final Activity activity, final ReleaseInfo info) {
        final AtomicBoolean cancelled = new AtomicBoolean(false);
        int pad = Math.round(20 * activity.getResources().getDisplayMetrics().density);

        LinearLayout box = new LinearLayout(activity);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(pad, pad, pad, pad / 2);

        final TextView tvStatus = new TextView(activity);
        tvStatus.setText("正在连接GitHub下载 " + info.apkName + "…");
        tvStatus.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        box.addView(tvStatus);

        final ProgressBar pb = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
        pb.setMax(100);
        pb.setIndeterminate(true);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = pad / 2;
        pb.setLayoutParams(lp);
        box.addView(pb);

        final AlertDialog progressDialog = new AlertDialog.Builder(activity)
                .setTitle("正在下载更新")
                .setView(box)
                .setCancelable(false)
                .setNegativeButton("取消", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        cancelled.set(true);
                    }
                })
                .create();
        progressDialog.show();

        final String currentVer = getCurrentVersion(activity);
        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                InputStream in = null;
                FileOutputStream fos = null;
                File targetFile = null;
                try {
                    conn = openFollowRedirects(info.apkDownloadUrl, false, currentVer);
                    int code = conn.getResponseCode();
                    if (code < 200 || code >= 300) {
                        throw new IllegalStateException("下载服务器返回异常: HTTP " + code);
                    }
                    long total = conn.getContentLengthLong();
                    if (total <= 0) total = info.apkSizeBytes;

                    File dir = ApkInstallProvider.getUpdatesDir(activity);
                    String safeName = AssetUtils.sanitizeFileName(info.apkName);
                    if (!safeName.toLowerCase().endsWith(".apk")) safeName += ".apk";
                    targetFile = new File(dir, safeName);
                    File tmpFile = new File(dir, safeName + ".part");

                    in = new BufferedInputStream(conn.getInputStream());
                    fos = new FileOutputStream(tmpFile);
                    byte[] buf = new byte[16 * 1024];
                    long downloaded = 0L;
                    int lastPct = -1;
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        if (cancelled.get()) {
                            throw new IllegalStateException("已取消下载");
                        }
                        fos.write(buf, 0, n);
                        downloaded += n;
                        final long fDl = downloaded;
                        final long fTot = total;
                        if (fTot > 0) {
                            final int pct = (int) Math.min(100, (fDl * 100L) / fTot);
                            if (pct != lastPct) {
                                lastPct = pct;
                                mainHandler.post(new Runnable() {
                                    @Override
                                    public void run() {
                                        pb.setIndeterminate(false);
                                        pb.setProgress(pct);
                                        tvStatus.setText("已下载 " + AssetUtils.formatFileSize(fDl)
                                                + " / " + AssetUtils.formatFileSize(fTot) + " (" + pct + "%)");
                                    }
                                });
                            }
                        } else {
                            mainHandler.post(new Runnable() {
                                @Override
                                public void run() {
                                    tvStatus.setText("已下载 " + AssetUtils.formatFileSize(fDl));
                                }
                            });
                        }
                    }
                    fos.flush();
                    fos.close();
                    fos = null;

                    if (targetFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        targetFile.delete();
                    }
                    if (!tmpFile.renameTo(targetFile)) {
                        throw new IllegalStateException("重命名安装包失败");
                    }

                    // 顺手备份一份到系统 Download/ModianMerchant/ 方便留存
                    backupToDownloads(activity, targetFile);

                    final File finalApk = targetFile;
                    mainHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            if (progressDialog.isShowing()) progressDialog.dismiss();
                            if (!activity.isFinishing()) {
                                promptInstallApk(activity, finalApk);
                            }
                        }
                    });
                } catch (final Exception e) {
                    mainHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            if (progressDialog.isShowing()) progressDialog.dismiss();
                            if (cancelled.get() || activity.isFinishing()) return;
                            new AlertDialog.Builder(activity)
                                    .setTitle("下载更新失败")
                                    .setMessage((e.getMessage() != null ? e.getMessage() : "网络异常")
                                            + "\n是否改为打开浏览器从GitHub下载？")
                                    .setPositiveButton("浏览器下载", new DialogInterface.OnClickListener() {
                                        @Override
                                        public void onClick(DialogInterface dialog, int which) {
                                            openUrl(activity, info.htmlUrl);
                                        }
                                    })
                                    .setNegativeButton("取消", null)
                                    .show();
                        }
                    });
                } finally {
                    if (fos != null) { try { fos.close(); } catch (Exception ignored) {} }
                    if (in != null) { try { in.close(); } catch (Exception ignored) {} }
                    if (conn != null) conn.disconnect();
                }
            }
        }).start();
    }

    private void backupToDownloads(Context context, File apkFile) {
        try {
            FileInputStream fis = new FileInputStream(apkFile);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[16 * 1024];
            int n;
            while ((n = fis.read(buf)) != -1) bos.write(buf, 0, n);
            fis.close();
            new DownloadStoreHelper(context).saveBytes(
                    apkFile.getName(),
                    "application/vnd.android.package-archive",
                    bos.toByteArray()
            );
        } catch (Exception ignored) {}
    }

    public void promptInstallApk(final Activity activity, File apkFile) {
        if (apkFile == null || !apkFile.exists()) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !activity.getPackageManager().canRequestPackageInstalls()) {
            pendingApkFile = apkFile;
            new AlertDialog.Builder(activity)
                    .setTitle("需要开启安装权限")
                    .setMessage("安装包已下载完成！请在系统设置中允许「摩点·听枫商家版」安装未知应用，返回后将自动继续覆盖安装。")
                    .setPositiveButton("去开启", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface dialog, int which) {
                            try {
                                Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                        Uri.parse("package:" + activity.getPackageName()));
                                activity.startActivityForResult(i, REQ_INSTALL_UNKNOWN_APP);
                            } catch (Exception e) {
                                Toast.makeText(activity, "请在系统设置中手动开启未知来源安装权限", Toast.LENGTH_LONG).show();
                            }
                        }
                    })
                    .setNegativeButton("取消", null)
                    .show();
            return;
        }
        launchInstaller(activity, apkFile);
    }

    public void resumePendingInstall(Activity activity) {
        if (pendingApkFile == null) return;
        File f = pendingApkFile;
        pendingApkFile = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !activity.getPackageManager().canRequestPackageInstalls()) {
            Toast.makeText(activity, "未开启安装权限，安装包已备份至下载目录/ModianMerchant", Toast.LENGTH_LONG).show();
            return;
        }
        launchInstaller(activity, f);
    }

    private void launchInstaller(Activity activity, File apkFile) {
        try {
            Uri uri = ApkInstallProvider.buildUriForFile(apkFile);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(activity, "拉起安装器失败，请前往下载目录/ModianMerchant手动安装", Toast.LENGTH_LONG).show();
        }
    }

    private static class HttpResult {
        final int code;
        final String body;
        HttpResult(int code, String body) {
            this.code = code;
            this.body = body;
        }
    }

    private HttpResult httpGetFollowRedirects(String urlStr, boolean isGitHubApi, String currentVer) throws Exception {
        HttpURLConnection conn = openFollowRedirects(urlStr, isGitHubApi, currentVer);
        try {
            int code = conn.getResponseCode();
            InputStream in = (code >= 200 && code < 400) ? conn.getInputStream() : conn.getErrorStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            if (in != null) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                in.close();
            }
            return new HttpResult(code, new String(out.toByteArray(), StandardCharsets.UTF_8));
        } finally {
            conn.disconnect();
        }
    }

    private HttpURLConnection openFollowRedirects(String urlStr, boolean isGitHubApi, String currentVer) throws Exception {
        String current = urlStr;
        for (int hops = 0; hops < 6; hops++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(isGitHubApi ? 15000 : 30000);
            conn.setRequestProperty("User-Agent", "ModianMerchantApp/" + currentVer);
            // 仅对 api.github.com 携带 Accept JSON 头，重定向到对象存储下载 APK 时不带，防 400/415
            if (isGitHubApi && current.contains("api.github.com")) {
                conn.setRequestProperty("Accept", "application/vnd.github+json");
            }
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                    || code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == HttpURLConnection.HTTP_SEE_OTHER
                    || code == 307 || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) {
                    throw new IllegalStateException("重定向缺少目标地址");
                }
                current = new URL(new URL(current), loc).toString();
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("重定向次数过多");
    }

    private void openUrl(Activity activity, String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(activity, "无法打开浏览器", Toast.LENGTH_SHORT).show();
        }
    }
}
