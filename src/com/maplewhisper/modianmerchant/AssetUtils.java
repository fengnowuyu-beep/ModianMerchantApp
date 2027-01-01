package com.maplewhisper.modianmerchant;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * 资源读取与 JS 字符串安全转义工具。
 */
public final class AssetUtils {
    private AssetUtils() {}

    public static String readAssetText(Context context, String assetName) {
        InputStream in = null;
        try {
            in = context.getAssets().open(assetName);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return "";
        } finally {
            if (in != null) {
                try {
                    in.close();
                } catch (IOException ignored) {}
            }
        }
    }

    public static String jsQuote(String value) {
        if (value == null) return "null";
        StringBuilder sb = new StringBuilder(value.length() + 16);
        sb.append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '\\': sb.append("\\\\"); break;
                case '"': sb.append("\\\""); break;
                case '\r': sb.append("\\r"); break;
                case '\n': sb.append("\\n"); break;
                case '\t': sb.append("\\t"); break;
                case '\u2028': sb.append("\\u2028"); break;
                case '\u2029': sb.append("\\u2029"); break;
                case '<': sb.append("\\u003c"); break;
                case '>': sb.append("\\u003e"); break;
                default:
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
            }
        }
        sb.append('"');
        return sb.toString();
    }

    public static String sanitizeFileName(String raw) {
        if (raw == null) return "modian_download.bin";
        String s = raw.trim();
        // Strip path separators & control chars
        s = s.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1F]+", "_");
        while (s.startsWith(".")) {
            s = s.substring(1);
        }
        s = s.replaceAll("\\s+", " ").trim();
        if (s.isEmpty()) return "modian_download.bin";
        if (s.length() > 120) {
            int dot = s.lastIndexOf('.');
            if (dot > 0 && s.length() - dot <= 10) {
                String ext = s.substring(dot);
                s = s.substring(0, 120 - ext.length()) + ext;
            } else {
                s = s.substring(0, 120);
            }
        }
        return s;
    }

    public static String formatFileSize(long bytes) {
        if (bytes < 0) return "未知大小";
        if (bytes < 1024) return bytes + "B";
        if (bytes < 1024 * 1024) return String.format("%.1fKB", bytes / 1024.0);
        return String.format("%.2fMB", bytes / (1024.0 * 1024.0));
    }
}
