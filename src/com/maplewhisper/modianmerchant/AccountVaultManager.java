package com.maplewhisper.modianmerchant;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.webkit.CookieManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * 多账号保存与一键切换管理器：
 * - 自动保存已登录账号的 Cookie 会话快照（支持免密 1 秒秒切）
 * - 支持预存账号备注/手机号/密码（登录页一键自动预填）
 * - 敏感字段（密码、Cookie 快照）使用 Android Keystore AES/GCM/NoPadding 本机加密落盘
 * - 仅操作本机 App 私有存储与 Cookie，绝不向任何第三方上传凭据
 */
public class AccountVaultManager {
    private static final String PREFS = "modian_account_vault_prefs";
    private static final String KEY_ACCOUNTS = "accounts_json_v1";
    private static final String KEY_ACTIVE_KEY = "active_account_key";
    private static final String KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String KEY_ALIAS = "modian_vault_aes_v1";
    private static final String CIPHER_ALGO = "AES/GCM/NoPadding";
    private static final int GCM_TAG_BITS = 128;
    private static final int GCM_IV_BYTES = 12;

    public static final List<String> CORE_DOMAINS = Collections.unmodifiableList(Arrays.asList(
            "https://member.modian.com",
            "https://account.modian.com",
            "https://center.modian.com",
            "https://www.modian.com",
            "https://zhongchou.modian.com",
            "https://me.modian.com",
            "https://apim.modian.com"
    ));

    public static class SavedAccount {
        public String accountKey;
        public String userId;
        public String nickname;
        public String avatar;
        public String remark;
        public String phone;
        public String password;
        public Map<String, String> domainCookies;
        public long lastActiveAt;

        public SavedAccount() {
            this.accountKey = "";
            this.userId = "";
            this.nickname = "";
            this.avatar = "";
            this.remark = "";
            this.phone = "";
            this.password = "";
            this.domainCookies = new LinkedHashMap<>();
            this.lastActiveAt = System.currentTimeMillis();
        }

        public boolean hasSession() {
            for (String raw : domainCookies.values()) {
                if (raw != null && !extractUserIdFromCookie(raw).isEmpty()) {
                    return true;
                }
                if (raw != null && raw.contains("MDUSERTOKEN=")) {
                    String uid = extractTokenValue(raw);
                    if (!uid.isEmpty()) return true;
                }
            }
            return false;
        }

        public boolean hasCredentials() {
            return !safe(phone).isEmpty() && !safe(password).isEmpty();
        }

        public String displayTitle() {
            if (!safe(remark).isEmpty()) return safe(remark);
            if (!safe(nickname).isEmpty()) return safe(nickname);
            if (!safe(phone).isEmpty()) return maskPhone(phone);
            if (!safe(userId).isEmpty()) return "摩点商家 " + userId;
            return "未命名账号";
        }

        public String displaySubtitle() {
            StringBuilder sb = new StringBuilder();
            if (!safe(remark).isEmpty() && !safe(nickname).isEmpty()) {
                sb.append(safe(nickname));
            }
            if (!safe(phone).isEmpty()) {
                if (sb.length() > 0) sb.append(" · ");
                sb.append(maskPhone(phone));
            }
            if (!safe(userId).isEmpty()) {
                if (sb.length() > 0) sb.append(" · ");
                sb.append("UID:").append(userId);
            }
            if (sb.length() > 0) sb.append(" · ");
            if (hasSession()) {
                sb.append("免密秒切");
            } else if (hasCredentials()) {
                sb.append("密码预填");
            } else {
                sb.append("待登录");
            }
            return sb.toString();
        }

        public String avatarLetter() {
            String t = displayTitle();
            if (t == null || t.isEmpty()) return "摩";
            return t.substring(0, 1).toUpperCase();
        }
    }

    private final Context context;
    private final List<SavedAccount> accounts = new ArrayList<>();
    private String activeAccountKey = "";

    public AccountVaultManager(Context context) {
        this.context = context != null ? context.getApplicationContext() : null;
        if (this.context != null) {
            load();
        }
    }

    // ================= 纯静态工具（支持独立 JDK 单元测试） =================

    public static String extractUserIdFromCookie(String cookieHeader) {
        String tokenVal = extractTokenValue(cookieHeader);
        if (tokenVal.isEmpty()) return "";
        String decoded = tokenVal;
        try {
            if (tokenVal.contains("%23") || tokenVal.contains("%25")) {
                decoded = URLDecoder.decode(tokenVal, "UTF-8");
            }
        } catch (Exception ignored) {}
        int hashIdx = decoded.indexOf('#');
        String uid = hashIdx > 0 ? decoded.substring(0, hashIdx).trim() : "";
        if (uid.matches("\\d+")) return uid;
        return "";
    }

    private static String extractTokenValue(String cookieHeader) {
        if (cookieHeader == null || cookieHeader.isEmpty()) return "";
        String[] parts = cookieHeader.split(";");
        for (String part : parts) {
            String p = part.trim();
            if (p.startsWith("MDUSERTOKEN=")) {
                return p.substring("MDUSERTOKEN=".length()).trim();
            }
        }
        return "";
    }

    public static List<String> buildSetCookieHeaders(String rawCookieLine, String domainAttr) {
        List<String> out = new ArrayList<>();
        if (rawCookieLine == null || rawCookieLine.trim().isEmpty()) return out;
        String[] parts = rawCookieLine.split(";");
        for (String part : parts) {
            String kv = part.trim();
            if (kv.isEmpty()) continue;
            int eq = kv.indexOf('=');
            if (eq <= 0) continue;
            String name = kv.substring(0, eq).trim();
            if (name.isEmpty()) continue;
            StringBuilder sb = new StringBuilder();
            sb.append(kv).append("; Path=/");
            if (domainAttr != null && !domainAttr.trim().isEmpty()) {
                sb.append("; Domain=").append(domainAttr.trim());
            }
            out.add(sb.toString());
        }
        return out;
    }

    public static String maskPhone(String phone) {
        String p = safe(phone);
        if (p.length() == 11) {
            return p.substring(0, 3) + "****" + p.substring(7);
        }
        if (p.length() > 6) {
            return p.substring(0, 3) + "***" + p.substring(p.length() - 2);
        }
        return p;
    }

    public static String safe(String s) {
        return s == null ? "" : s.trim();
    }

    // ================= 会话采集与账号 CRUD =================

    public synchronized List<SavedAccount> listAccounts() {
        List<SavedAccount> copy = new ArrayList<>(accounts);
        Collections.sort(copy, new Comparator<SavedAccount>() {
            @Override
            public int compare(SavedAccount a, SavedAccount b) {
                return Long.compare(b.lastActiveAt, a.lastActiveAt);
            }
        });
        return copy;
    }

    public synchronized String getActiveAccountKey() {
        return activeAccountKey;
    }

    public synchronized void setActiveAccountKey(String key) {
        this.activeAccountKey = safe(key);
        if (context != null) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putString(KEY_ACTIVE_KEY, activeAccountKey).apply();
        }
    }

    public synchronized SavedAccount findByKey(String key) {
        String k = safe(key);
        if (k.isEmpty()) return null;
        for (SavedAccount a : accounts) {
            if (k.equals(a.accountKey)) return a;
        }
        return null;
    }

    /**
     * 捕获当前 WebView 的多域 Cookie 快照并更新对应账号（未登录时静默跳过，避免覆盖有效会话）。
     */
    public synchronized SavedAccount captureCurrentSession(ProjectModel.SyncState state, String pendingPhoneOrKey) {
        CookieManager cm = CookieManager.getInstance();
        Map<String, String> snapshot = new LinkedHashMap<>();
        String cookieUid = "";
        for (String domain : CORE_DOMAINS) {
            try {
                String raw = cm.getCookie(domain);
                if (raw != null && !raw.trim().isEmpty()) {
                    snapshot.put(domain, raw.trim());
                    if (cookieUid.isEmpty()) {
                        cookieUid = extractUserIdFromCookie(raw);
                    }
                }
            } catch (Exception ignored) {}
        }

        String stateUid = (state != null) ? safe(state.userId) : "";
        String uid = !cookieUid.isEmpty() ? cookieUid : stateUid;
        if (uid.isEmpty()) {
            // 当前处于未登录态，不动已有快照
            return null;
        }

        String newKey = "uid:" + uid;
        SavedAccount target = findByKey(newKey);

        // 如果之前通过预存手机号/密码登录，将其备注与密码无损合并升级为 uid 账号
        if (target == null && pendingPhoneOrKey != null && !pendingPhoneOrKey.isEmpty()) {
            SavedAccount pending = findByKey(pendingPhoneOrKey);
            if (pending != null && safe(pending.userId).isEmpty()) {
                target = pending;
                target.accountKey = newKey;
                target.userId = uid;
            }
        }

        if (target == null) {
            target = new SavedAccount();
            target.accountKey = newKey;
            target.userId = uid;
            accounts.add(target);
        }

        if (state != null) {
            if (!safe(state.nickname).isEmpty()) target.nickname = safe(state.nickname);
            if (!safe(state.avatar).isEmpty()) target.avatar = safe(state.avatar);
        }
        if (!snapshot.isEmpty()) {
            target.domainCookies.putAll(snapshot);
        }
        target.lastActiveAt = System.currentTimeMillis();
        activeAccountKey = newKey;
        persist();
        return target;
    }

    /**
     * 新增或编辑一个预存/已保存账号（备注名、手机号、密码）。
     */
    public synchronized SavedAccount upsertCredentialAccount(String existingKey, String remark,
                                                             String phone, String password) {
        String p = safe(phone);
        String r = safe(remark);
        String pwd = password == null ? "" : password;

        SavedAccount acc = findByKey(existingKey);
        if (acc == null && !p.isEmpty()) {
            // 按手机号匹配已有账号
            for (SavedAccount a : accounts) {
                if (p.equals(a.phone)) {
                    acc = a;
                    break;
                }
            }
        }
        if (acc == null) {
            acc = new SavedAccount();
            acc.accountKey = !p.isEmpty() ? ("phone:" + p) : ("manual:" + System.currentTimeMillis());
            accounts.add(acc);
        }
        acc.remark = r;
        if (!p.isEmpty()) acc.phone = p;
        // 如果编辑时密码留空且已有旧密码，保留旧密码；若用户输入了新密码则更新
        if (!pwd.isEmpty()) {
            acc.password = pwd;
        }
        acc.lastActiveAt = System.currentTimeMillis();
        persist();
        return acc;
    }

    public synchronized void clearAccountSession(String accountKey) {
        SavedAccount acc = findByKey(accountKey);
        if (acc == null) return;
        acc.domainCookies.clear();
        persist();
    }

    public synchronized void removeAccount(String accountKey) {
        String k = safe(accountKey);
        Iterator<SavedAccount> it = accounts.iterator();
        while (it.hasNext()) {
            if (k.equals(it.next().accountKey)) {
                it.remove();
                break;
            }
        }
        if (k.equals(activeAccountKey)) {
            activeAccountKey = "";
        }
        persist();
    }

    // ================= 加密持久化（Android Keystore AES-GCM） =================

    private synchronized void load() {
        accounts.clear();
        SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        activeAccountKey = safe(sp.getString(KEY_ACTIVE_KEY, ""));
        String raw = sp.getString(KEY_ACCOUNTS, "[]");
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                SavedAccount acc = new SavedAccount();
                acc.accountKey = o.optString("accountKey", "");
                acc.userId = o.optString("userId", "");
                acc.nickname = o.optString("nickname", "");
                acc.avatar = o.optString("avatar", "");
                acc.remark = o.optString("remark", "");
                acc.phone = o.optString("phone", "");
                acc.password = decryptString(o.optString("encPassword", ""));
                acc.lastActiveAt = o.optLong("lastActiveAt", 0L);

                String cookiesPlain = decryptString(o.optString("encCookies", ""));
                if (!cookiesPlain.isEmpty()) {
                    JSONObject cObj = new JSONObject(cookiesPlain);
                    Iterator<String> keys = cObj.keys();
                    while (keys.hasNext()) {
                        String dom = keys.next();
                        String val = cObj.optString(dom, "");
                        if (!val.isEmpty()) acc.domainCookies.put(dom, val);
                    }
                }
                if (!acc.accountKey.isEmpty()) {
                    accounts.add(acc);
                }
            }
        } catch (Exception ignored) {}
    }

    private synchronized void persist() {
        if (context == null) return;
        JSONArray arr = new JSONArray();
        for (SavedAccount acc : accounts) {
            try {
                JSONObject o = new JSONObject();
                o.put("accountKey", acc.accountKey);
                o.put("userId", acc.userId);
                o.put("nickname", acc.nickname);
                o.put("avatar", acc.avatar);
                o.put("remark", acc.remark);
                o.put("phone", acc.phone);
                o.put("encPassword", encryptString(acc.password));
                o.put("lastActiveAt", acc.lastActiveAt);

                JSONObject cObj = new JSONObject();
                for (Map.Entry<String, String> e : acc.domainCookies.entrySet()) {
                    cObj.put(e.getKey(), e.getValue());
                }
                o.put("encCookies", encryptString(cObj.toString()));
                arr.put(o);
            } catch (Exception ignored) {}
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_ACCOUNTS, arr.toString())
                .putString(KEY_ACTIVE_KEY, activeAccountKey)
                .apply();
    }

    private SecretKey getOrCreateKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            KeyStore.Entry entry = ks.getEntry(KEY_ALIAS, null);
            if (entry instanceof KeyStore.SecretKeyEntry) {
                return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
            }
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER);
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build();
        kg.init(spec);
        return kg.generateKey();
    }

    private String encryptString(String plain) {
        if (plain == null || plain.isEmpty()) return "";
        try {
            SecretKey key = getOrCreateKey();
            Cipher cipher = Cipher.getInstance(CIPHER_ALGO);
            cipher.init(Cipher.ENCRYPT_MODE, key);
            byte[] iv = cipher.getIV();
            byte[] ct = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
            byte[] combined = new byte[iv.length + ct.length];
            System.arraycopy(iv, 0, combined, 0, iv.length);
            System.arraycopy(ct, 0, combined, iv.length, ct.length);
            return "v1:" + Base64.encodeToString(combined, Base64.NO_WRAP);
        } catch (Exception e) {
            // 极老设备或无硬件 Keystore 时做包私有 Base64 回退，确保不崩溃
            return "b0:" + Base64.encodeToString(plain.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
        }
    }

    private String decryptString(String enc) {
        if (enc == null || enc.isEmpty()) return "";
        try {
            if (enc.startsWith("v1:")) {
                byte[] combined = Base64.decode(enc.substring(3), Base64.NO_WRAP);
                if (combined.length <= GCM_IV_BYTES) return "";
                byte[] iv = new byte[GCM_IV_BYTES];
                byte[] ct = new byte[combined.length - GCM_IV_BYTES];
                System.arraycopy(combined, 0, iv, 0, GCM_IV_BYTES);
                System.arraycopy(combined, GCM_IV_BYTES, ct, 0, ct.length);
                SecretKey key = getOrCreateKey();
                Cipher cipher = Cipher.getInstance(CIPHER_ALGO);
                cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
                return new String(cipher.doFinal(ct), StandardCharsets.UTF_8);
            }
            if (enc.startsWith("b0:")) {
                return new String(Base64.decode(enc.substring(3), Base64.NO_WRAP), StandardCharsets.UTF_8);
            }
        } catch (Exception ignored) {}
        return "";
    }
}
