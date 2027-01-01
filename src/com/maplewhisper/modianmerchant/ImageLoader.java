package com.maplewhisper.modianmerchant;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;
import android.widget.ImageView;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 轻量异步封面图加载器（零第三方依赖，带内存 LRU 缓存）。
 */
public final class ImageLoader {
    private static final ExecutorService EXECUTOR = Executors.newFixedThreadPool(3);
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final LruCache<String, Bitmap> CACHE = new LruCache<String, Bitmap>(6 * 1024) {
        @Override
        protected int sizeOf(String key, Bitmap value) {
            return Math.max(1, value.getByteCount() / 1024);
        }
    };

    private ImageLoader() {}

    public static void load(final ImageView view, final String url, final int fallbackResId) {
        if (view == null) return;
        if (url == null || url.trim().isEmpty()) {
            view.setTag(null);
            view.setImageResource(fallbackResId);
            return;
        }
        final String key = url.trim();
        view.setTag(key);
        Bitmap cached = CACHE.get(key);
        if (cached != null && !cached.isRecycled()) {
            view.setImageBitmap(cached);
            return;
        }
        view.setImageResource(fallbackResId);
        EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                Bitmap bmp = null;
                HttpURLConnection conn = null;
                InputStream in = null;
                try {
                    URL u = new URL(key);
                    conn = (HttpURLConnection) u.openConnection();
                    conn.setConnectTimeout(8000);
                    conn.setReadTimeout(8000);
                    conn.setRequestProperty("User-Agent", "Mozilla/5.0");
                    conn.setRequestProperty("Referer", ModianRoutes.MEMBER + "/");
                    if (conn.getResponseCode() == 200) {
                        in = conn.getInputStream();
                        bmp = BitmapFactory.decodeStream(in);
                        if (bmp != null) {
                            CACHE.put(key, bmp);
                        }
                    }
                } catch (Exception ignored) {
                } finally {
                    if (in != null) {
                        try { in.close(); } catch (Exception ignored) {}
                    }
                    if (conn != null) conn.disconnect();
                }
                final Bitmap result = bmp;
                MAIN.post(new Runnable() {
                    @Override
                    public void run() {
                        if (result != null && key.equals(view.getTag())) {
                            view.setImageBitmap(result);
                        }
                    }
                });
            }
        });
    }
}
