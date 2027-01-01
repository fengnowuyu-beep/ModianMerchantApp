import com.maplewhisper.modianmerchant.AccountVaultManager;
import com.maplewhisper.modianmerchant.AppUpdateChecker;
import com.maplewhisper.modianmerchant.AssetUtils;
import com.maplewhisper.modianmerchant.ModianRoutes;
import com.maplewhisper.modianmerchant.ProjectModel;
import java.util.List;

/**
 * 纯 Java 单元测试：验证 ModianRoutes、ProjectModel 与 AssetUtils 核心逻辑。
 * 编译运行方式（JDK 17）：
 *   javac -encoding UTF-8 -cp build/classes -d build/test-classes tests/RouteAndModelTest.java
 *   java -cp build/classes;build/test-classes;D:\Tools\dsh-android\sdk\platforms\android-35\android.jar RouteAndModelTest
 */
public class RouteAndModelTest {
    private static int passed = 0;

    private static void check(boolean cond, String msg) {
        if (!cond) throw new AssertionError("FAIL: " + msg);
        passed++;
    }

    public static void main(String[] args) {
        // 1. 众筹中项目 vs 已完成项目权限矩阵
        ProjectModel active = new ProjectModel("162211", "", "南极大地", "//p6.moimg.net/a.jpg", 0, "众筹中", "1");
        ProjectModel done = new ProjectModel("150613", "0", "喵影奇谋", "http://p6.moimg.net/b.jpg", 3, "", "1");
        ProjectModel draft = new ProjectModel("0", "7788", "草稿新项目", "", -3, "", "1");
        ProjectModel wds = new ProjectModel("200001", "", "微打赏项目", "", 3, "进行中", "201");

        check(active.cover.equals("https://p6.moimg.net/a.jpg"), "封面协议补全 https");
        check(done.cover.equals("https://p6.moimg.net/b.jpg"), "封面升级 https");
        check(done.tempId.isEmpty(), "tempId=0 规范化为空");
        check(draft.isDraftTemp(), "草稿项目识别");
        check(wds.isWds(), "微打赏项目识别");

        check(ModianRoutes.isMenuAllowed(active, "index"), "众筹中允许概览");
        check(ModianRoutes.isMenuAllowed(active, "order"), "众筹中允许订单");
        check(ModianRoutes.isMenuAllowed(active, "update"), "众筹中允许更新");
        check(ModianRoutes.isMenuAllowed(active, "release_update"), "众筹中允许创建更新");
        check(!ModianRoutes.isMenuAllowed(active, "deliver"), "众筹中未开放发货");
        check(!ModianRoutes.isMenuAllowed(active, "settlement"), "众筹中未开放结算");

        check(ModianRoutes.isMenuAllowed(done, "deliver"), "已完成/众筹成功开放发货");
        check(ModianRoutes.isMenuAllowed(done, "deliver_erp"), "已完成/众筹成功开放ERP发货");
        check(ModianRoutes.isMenuAllowed(done, "settlement"), "已完成/众筹成功开放结算");
        check(ModianRoutes.isMenuAllowed(done, "after_sale"), "已完成/众筹成功开放售后");

        check(ModianRoutes.isMenuAllowed(draft, "index"), "草稿允许概览");
        check(!ModianRoutes.isMenuAllowed(draft, "order"), "草稿未开放订单");

        check(ModianRoutes.isMenuAllowed(wds, "order"), "微打赏允许订单");
        check(!ModianRoutes.isMenuAllowed(wds, "deliver"), "微打赏无发货管理");
        check(!ModianRoutes.isMenuAllowed(wds, "settlement"), "微打赏无结算管理");

        // 2. 路由生成验证
        check(ModianRoutes.buildProjectUrl("index", active).equals("/project_manage/index/162211"), "概览路由");
        check(ModianRoutes.buildProjectUrl("index", draft).equals("/project_manage/index/temp/7788"), "草稿概览路由");
        check(ModianRoutes.buildProjectUrl("order", active).equals("/project_manage/order/162211"), "订单路由");
        check(ModianRoutes.buildProjectUrl("deliver", done).equals("/project_manage/deliver/150613"), "发货路由");
        check(ModianRoutes.buildProjectUrl("settlement", done).equals("/project_manage/settlement/index/150613"), "结算路由");
        check(ModianRoutes.buildProjectUrl("settlementRate", active).equals("/project_manage/settlement/rate/162211"), "费率路由");
        check(ModianRoutes.buildProjectUrl("public_page", active).equals("https://zhongchou.modian.com/item/162211.html"), "前台页路由");
        check(ModianRoutes.buildProjectUrl("initiate", active).equals("https://account.modian.com/initiate/base?pro_id=162211&temp_id=0"), "编辑普通项目路由");
        check(ModianRoutes.buildProjectUrl("initiate", draft).equals("https://account.modian.com/initiate/base?pro_id=0&temp_id=7788"), "编辑草稿项目路由");
        check(ModianRoutes.buildProjectUrl("initiate", wds).equals("https://member.modian.com/initiate/base?id=200001&from=cp"), "编辑微打赏项目路由");

        // 3. URL 域名归类
        check(ModianRoutes.classifyUrl("https://member.modian.com/project_manage/index/162211") == ModianRoutes.UrlKind.MEMBER_SPA, "member 主站");
        check(ModianRoutes.classifyUrl("https://account.modian.com/") == ModianRoutes.UrlKind.LOGIN_PAGE, "account 登录根路径");
        check(ModianRoutes.classifyUrl("http://m.modian.com/u/login?redirect_url=x") == ModianRoutes.UrlKind.LOGIN_PAGE, "http m 登录页");
        check(ModianRoutes.classifyUrl("https://account.modian.com/RongIM") == ModianRoutes.UrlKind.MODIAN_SUBSITE, "客服 RongIM 子站");
        check(ModianRoutes.classifyUrl("https://center.modian.com/ucenter/user_manage?from=cp") == ModianRoutes.UrlKind.MODIAN_SUBSITE, "客户分组子站");
        check(ModianRoutes.classifyUrl("https://shop.modianverse.com/#/login?from=modian") == ModianRoutes.UrlKind.MODIAN_SUBSITE, "数藏子站");
        check(ModianRoutes.classifyUrl("https://example.com/foo") == ModianRoutes.UrlKind.EXTERNAL, "外部域名");

        // 4. 文件名安全清理与大小格式化
        check(AssetUtils.sanitizeFileName("../订单:2027/01*?.xlsx").equals("_订单_2027_01_.xlsx")
                || !AssetUtils.sanitizeFileName("../订单:2027/01*?.xlsx").contains("/"), "清理非法路径字符");
        check(AssetUtils.sanitizeFileName("   ").equals("modian_download.bin"), "空文件名兜底");
        check(AssetUtils.formatFileSize(512).equals("512B"), "B 格式化");
        check(AssetUtils.formatFileSize(2048).equals("2.0KB"), "KB 格式化");
        check(AssetUtils.jsQuote("a\"b\nc</script>").equals("\"a\\\"b\\nc\\u003c/script\\u003e\""), "JS 转义防注入");

        // 5. 状态兜底中文标签
        check(ModianRoutes.getStatusLabel(0, "").equals("众筹中"), "状态 0 兜底");
        check(ModianRoutes.getStatusLabel(3, "").equals("众筹成功"), "状态 3 兜底");
        check(ModianRoutes.getStatusLabel(3, "自定义状态").equals("自定义状态"), "接口状态文本优先");

        // 6. v1.1.0 首页与客服路由验证
        check(ModianRoutes.HOME_URL.equals("https://member.modian.com/project_manage/index"), "默认首页直达 /project_manage/index");
        check(ModianRoutes.isCustomerServiceUrl("https://account.modian.com/RongIM"), "RongIM 识别为客服页");
        check(ModianRoutes.isCustomerServiceUrl("https://account.modian.com/ChatRecord"), "ChatRecord 识别为客服页");
        check(ModianRoutes.isCustomerServiceUrl("https://account.modian.com/CustomerService/aiChat"), "aiChat 识别为客服页");
        check(ModianRoutes.isCustomerServiceUrl("https://account.modian.com/CustomerService/manageIndex"), "manageIndex 识别为客服页");
        check(ModianRoutes.isCustomerServiceUrl("https://www.modian.com/message/list"), "message/list 识别为客服页");
        check(!ModianRoutes.isCustomerServiceUrl("https://member.modian.com/project_manage/order/150613"), "订单页非客服页");
        check(ModianRoutes.getPageFriendlyName("https://account.modian.com/RongIM").equals("在线客服"), "客服友好名称");
        check(ModianRoutes.getPageFriendlyName("https://account.modian.com/ChatRecord").equals("聊天记录"), "聊天记录友好名称");
        check(ModianRoutes.getPageFriendlyName("https://account.modian.com/CustomerService/aiChat").equals("智能客服"), "智能客服友好名称");

        // 7. v1.1.0 多账号 Cookie 解析与 Set-Cookie 构建
        check(AccountVaultManager.extractUserIdFromCookie("foo=bar; MDUSERTOKEN=889911#abc123; path=/").equals("889911"), "标准 Cookie 解析 userId");
        check(AccountVaultManager.extractUserIdFromCookie("MDUSERTOKEN=776655%23tokxyz").equals("776655"), "URL编码 Cookie 解析 userId");
        check(AccountVaultManager.extractUserIdFromCookie("foo=bar").isEmpty(), "无 Token Cookie 返回空");
        List<String> setCookies = AccountVaultManager.buildSetCookieHeaders("a=1; MDUSERTOKEN=9#t; ; invalid", ".modian.com");
        check(setCookies.size() == 2, "Set-Cookie 过滤空项和非法项");
        check(setCookies.get(0).equals("a=1; Path=/; Domain=.modian.com"), "Set-Cookie 拼接 Domain 与 Path");
        check(AccountVaultManager.maskPhone("13800138000").equals("138****8000"), "手机号脱敏");

        AccountVaultManager.SavedAccount sa = new AccountVaultManager.SavedAccount();
        sa.phone = "13800138000";
        sa.password = "demo";
        check(!sa.hasSession(), "未捕获Cookie时无免密会话");
        check(sa.hasCredentials(), "已预存账号密码");
        sa.domainCookies.put("https://member.modian.com", "MDUSERTOKEN=123456#token");
        check(sa.hasSession(), "含有效MDUSERTOKEN即支持免密秒切");
        sa.remark = "听枫主号";
        check(sa.displayTitle().equals("听枫主号"), "备注名优先展示");
        check(sa.displaySubtitle().contains("免密秒切"), "副标题提示免密秒切");

        // 8. v1.2.0 GitHub Release 版本比较与 JSON 解析测试
        check(AppUpdateChecker.normalizeVersion("v1.2.0+build4").equals("1.2.0"), "版本号规范化");
        check(AppUpdateChecker.compareVersions("v1.2.0", "1.1.0") > 0, "1.2.0 > 1.1.0");
        check(AppUpdateChecker.compareVersions("v1.10.0", "v1.2.0") > 0, "1.10.0 > 1.2.0 数值比较");
        check(AppUpdateChecker.compareVersions("1.2.0", "v1.2.0") == 0, "v前缀相等");
        check(AppUpdateChecker.compareVersions("1.2.0", "1.2.0-beta1") > 0, "正式版 > 预发布版");
        check(AppUpdateChecker.compareVersions("1.1.9", "1.2.0") < 0, "1.1.9 < 1.2.0");

        String sampleReleaseJson = "{\"tag_name\":\"v1.2.0\",\"name\":\"Release v1.2.0\",\"draft\":false,"
                + "\"body\":\"新增应用内更新检测\",\"html_url\":\"https://github.com/fengnowuyu-beep/ModianMerchantApp/releases/tag/v1.2.0\","
                + "\"assets\":[{\"name\":\"notes.txt\",\"size\":100,\"browser_download_url\":\"https://example.com/notes.txt\"},"
                + "{\"name\":\"ModianMerchant-v1.2.0.apk\",\"size\":145000,\"browser_download_url\":\"https://github.com/fengnowuyu-beep/ModianMerchantApp/releases/download/v1.2.0/ModianMerchant-v1.2.0.apk\"}]}";
        boolean hasRealOrgJson = false;
        try {
            new org.json.JSONObject("{}");
            hasRealOrgJson = true;
        } catch (Throwable ignored) {
            System.out.println("[SKIP] 桌面 android.jar org.json 为 Stub，跳过 parseReleaseJson JVM 断言（真机运行时正常）");
        }
        if (hasRealOrgJson) {
            AppUpdateChecker.ReleaseInfo rel = AppUpdateChecker.parseReleaseJson(sampleReleaseJson);
            check(rel != null, "正常 Release JSON 解析");
            check(rel.tagName.equals("v1.2.0"), "tag_name 提取");
            check(rel.apkName.equals("ModianMerchant-v1.2.0.apk"), "优先匹配 .apk 附件");
            check(rel.apkSizeBytes == 145000L, "APK 字节大小解析");
            check(rel.apkDownloadUrl.endsWith(".apk"), "APK 下载直链提取");

            String draftJson = "{\"tag_name\":\"v9.9.9\",\"draft\":true,\"assets\":[]}";
            check(AppUpdateChecker.parseReleaseJson(draftJson) == null, "跳过 draft 草稿版本");
        }

        System.out.println("=== ALL JAVA UNIT TESTS PASSED (" + passed + " assertions) ===");
    }
}
