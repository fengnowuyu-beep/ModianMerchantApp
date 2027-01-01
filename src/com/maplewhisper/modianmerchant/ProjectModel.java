package com.maplewhisper.modianmerchant;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * 摩点项目、商家账号与只读同步状态数据模型（纯 Java，支持独立单元测试）。
 */
public class ProjectModel {
    public final String id;
    public final String tempId;
    public final String name;
    public final String cover;
    public final int statusCode;
    public final String statusTxt;
    public final String proClass;

    public ProjectModel(String id, String tempId, String name, String cover,
                        int statusCode, String statusTxt, String proClass) {
        this.id = safe(id);
        this.tempId = safe(tempId).equals("0") ? "" : safe(tempId);
        this.name = safe(name).isEmpty() ? ("项目" + effectiveId()) : safe(name);
        this.cover = normalizeCover(cover);
        this.statusCode = statusCode;
        this.statusTxt = safe(statusTxt);
        this.proClass = safe(proClass);
    }

    public boolean hasTempId() {
        return !tempId.isEmpty();
    }

    public boolean isDraftTemp() {
        return hasTempId() && statusCode == -3 && !isWds();
    }

    public boolean isWds() {
        return "201".equals(proClass);
    }

    public String effectiveId() {
        if (!id.isEmpty() && !"0".equals(id)) return id;
        return tempId;
    }

    public String identityKey() {
        return id + "|" + tempId;
    }

    public String getDisplayStatus() {
        return ModianRoutes.getStatusLabel(statusCode, statusTxt);
    }

    public int getStatusColor() {
        return ModianRoutes.getStatusColor(statusCode);
    }

    public boolean sameAs(ProjectModel other) {
        if (other == null) return false;
        if (!id.isEmpty() && id.equals(other.id)) return true;
        return !tempId.isEmpty() && tempId.equals(other.tempId);
    }

    public static ProjectModel fromJson(JSONObject obj) {
        if (obj == null) return null;
        String id = obj.optString("id", "");
        String tempId = obj.optString("temp_id", "");
        String name = obj.optString("name", "");
        String cover = obj.optString("cover", "");
        int statusCode = obj.optInt("status_code", -999);
        String statusTxt = obj.optString("status_txt", "");
        String proClass = obj.optString("pro_class", "");
        if (id.isEmpty() && tempId.isEmpty() && name.isEmpty()) return null;
        return new ProjectModel(id, tempId, name, cover, statusCode, statusTxt, proClass);
    }

    private static String safe(String s) {
        return s == null ? "" : s.trim();
    }

    private static String normalizeCover(String raw) {
        String c = safe(raw);
        if (c.startsWith("//")) return "https:" + c;
        if (c.startsWith("http://")) return "https://" + c.substring(7);
        return c;
    }

    public static class SyncState {
        public String hostKind = "member";
        public String url = "";
        public String path = "";
        public String title = "";
        public boolean loggedIn = false;
        public String userId = "";
        public String nickname = "";
        public String avatar = "";
        public int unreadMsg = 0;
        public int unreadIm = 0;
        public String currentProjectId = "";
        public ProjectModel currentProject = null;
        public List<ProjectModel> projects = new ArrayList<>();
        public boolean hasRouter = false;

        public static SyncState fromJson(String json) {
            SyncState s = new SyncState();
            if (json == null || json.isEmpty()) return s;
            try {
                JSONObject o = new JSONObject(json);
                s.hostKind = o.optString("hostKind", "member");
                s.url = o.optString("url", "");
                s.path = o.optString("path", "");
                s.title = o.optString("title", "");
                s.loggedIn = o.optBoolean("loggedIn", false);
                JSONObject u = o.optJSONObject("user");
                if (u != null) {
                    s.userId = u.optString("user_id", "");
                    s.nickname = u.optString("nickname", "");
                    s.avatar = u.optString("avatar", "");
                }
                s.unreadMsg = o.optInt("unreadMsg", 0);
                s.unreadIm = o.optInt("unreadIm", 0);
                s.currentProjectId = o.optString("currentProjectId", "");
                s.currentProject = ProjectModel.fromJson(o.optJSONObject("currentProject"));
                s.hasRouter = o.optBoolean("hasRouter", false);
                JSONArray arr = o.optJSONArray("projects");
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) {
                        ProjectModel pm = ProjectModel.fromJson(arr.optJSONObject(i));
                        if (pm != null) s.projects.add(pm);
                    }
                }
            } catch (Exception ignored) {}
            return s;
        }
    }

    public static class DownloadRecord {
        public final String id;
        public final String fileName;
        public final String mimeType;
        public final String uriString;
        public final long sizeBytes;
        public final long timestamp;

        public DownloadRecord(String id, String fileName, String mimeType,
                              String uriString, long sizeBytes, long timestamp) {
            this.id = safe(id);
            this.fileName = safe(fileName);
            this.mimeType = safe(mimeType).isEmpty() ? "application/octet-stream" : safe(mimeType);
            this.uriString = safe(uriString);
            this.sizeBytes = sizeBytes;
            this.timestamp = timestamp;
        }

        public JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                o.put("id", id);
                o.put("fileName", fileName);
                o.put("mimeType", mimeType);
                o.put("uriString", uriString);
                o.put("sizeBytes", sizeBytes);
                o.put("timestamp", timestamp);
            } catch (Exception ignored) {}
            return o;
        }

        public static DownloadRecord fromJson(JSONObject o) {
            if (o == null) return null;
            return new DownloadRecord(
                    o.optString("id", ""),
                    o.optString("fileName", ""),
                    o.optString("mimeType", "application/octet-stream"),
                    o.optString("uriString", ""),
                    o.optLong("sizeBytes", 0),
                    o.optLong("timestamp", 0)
            );
        }
    }
}
