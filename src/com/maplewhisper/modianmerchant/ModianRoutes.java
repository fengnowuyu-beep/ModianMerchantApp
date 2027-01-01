package com.maplewhisper.modianmerchant;

import java.net.URI;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * 摩点商家后台完整路由目录、状态码映射与菜单权限规则。
 * 规则来源：实测解析 https://member.modian.com/femember/js/app.ddb4f2cc.js（只读公开前端资源）。
 */
public final class ModianRoutes {
    private ModianRoutes() {}

    public static final String MEMBER = "https://member.modian.com";
    public static final String ACCOUNT = "https://account.modian.com";
    public static final String CENTER = "https://center.modian.com";
    public static final String ZHONGCHOU = "https://zhongchou.modian.com";
    public static final String WWW = "https://www.modian.com";
    public static final String ME = "https://me.modian.com";
    public static final String SHOP_VERSE = "https://shop.modianverse.com";

    public static final String HOME_URL = MEMBER + "/project_manage/index";
    public static final String LOGIN_URL = ACCOUNT + "/?redirect_url=https%3A%2F%2Fmember.modian.com%2Fproject_manage%2Findex";

    // 全局运营/客服/账户/业务路由常量
    public static final String ROUTE_SPREAD = "/operate_manage/spread";
    public static final String ROUTE_DRAWTOOL = "/operate_manage/drawtool";
    public static final String ROUTE_GOODS_ALL = "/operate_manage/goods/all";
    public static final String ROUTE_VOTE = "/operate_manage/vote";
    public static final String ROUTE_TASK = "/operate_manage/task";
    public static final String ROUTE_GOLD = "/operate_manage/gold";
    public static final String ROUTE_SCORE = "/operate_manage/score/list";
    public static final String ROUTE_INITIATE_NEW = "/initiate/base";

    public static final String ROUTE_PAYEE = "/account/payee";
    public static final String ROUTE_INVOICE = "/account/invoice";
    public static final String ROUTE_TAX = "/account/tax";
    public static final String ROUTE_SHOP_CERT = "/account/shop_certificate";
    public static final String ROUTE_GUIDE = "/guide/basic";
    public static final String ROUTE_GUIDE_UPDATE = "/guide/update";
    public static final String ROUTE_GUIDE_QUAL = "/guide/qualification";

    public static final String URL_RONG_IM = ACCOUNT + "/RongIM";
    public static final String URL_CHAT_RECORD = ACCOUNT + "/ChatRecord";
    public static final String URL_CS_AI_CHAT = ACCOUNT + "/CustomerService/aiChat";
    public static final String URL_CS_MANAGE = ACCOUNT + "/CustomerService/manage";
    public static final String URL_CS_SUBACCOUNT = ACCOUNT + "/CustomerService/manageIndex";
    public static final String URL_MESSAGES = WWW + "/message/list";
    public static final String URL_USER_MANAGE = CENTER + "/ucenter/user_manage?from=cp";
    public static final String URL_DOC_DOWNLOAD = CENTER + "/ucenter/download?from=cp";
    public static final String URL_AUTH_VIEW = ME + "/u/user_auth_view";
    public static final String URL_MY_SHOP = CENTER + "/product";
    public static final String URL_DIGITAL_COLLECT = SHOP_VERSE + "/#/login?from=modian";
    public static final String URL_PROJECT_RULES = ZHONGCHOU + "/about/index/2/2.html";
    public static final String URL_AGREEMENT = ZHONGCHOU + "/about/index/3/2.html";
    public static final String URL_INITIATE_GUIDE = ZHONGCHOU + "/about/guide";

    public enum UrlKind {
        LOGIN_PAGE,
        MEMBER_SPA,
        MODIAN_SUBSITE,
        EXTERNAL
    }

    private static final Map<Integer, Set<String>> PRO_MENU = new HashMap<>();
    private static final Map<Integer, Set<String>> WDS_MENU = new HashMap<>();

    static {
        // 普通众筹项目 proMenu（与摩点 app.js 完全一致）
        putMenu(PRO_MENU, 0, "index", "initiate", "update", "question", "analysis", "order", "after_sale", "link", "settlementRate");
        putMenu(PRO_MENU, 1, "index", "initiate", "update", "question", "analysis", "order", "link", "settlementRate");
        putMenu(PRO_MENU, 2, "index", "initiate", "update", "question", "analysis", "order", "after_sale", "link", "settlementRate");
        putMenu(PRO_MENU, 3, "index", "initiate", "update", "question", "analysis", "order", "deliver", "after_sale", "settlement", "link", "settlementRate");
        putMenu(PRO_MENU, 6, "index", "initiate", "update", "question", "analysis", "order", "deliver", "after_sale", "settlementRate", "link");
        putMenu(PRO_MENU, 7, "index", "initiate", "update", "question", "analysis", "order", "deliver", "after_sale", "settlementRate", "link");
        putMenu(PRO_MENU, 8, "index", "initiate", "update", "question", "analysis", "order", "deliver", "after_sale", "link", "settlementRate");
        putMenu(PRO_MENU, -3, "index", "initiate");
        putMenu(PRO_MENU, -2, "index", "initiate", "settlementRate");
        putMenu(PRO_MENU, -5, "index", "initiate", "settlementRate");
        putMenu(PRO_MENU, 10, "index", "initiate", "settlementRate");
        putMenu(PRO_MENU, -1, "index", "initiate");
        putMenu(PRO_MENU, -4);
        putMenu(PRO_MENU, 12);
        putMenu(PRO_MENU, 13, "index", "initiate", "update", "question", "analysis", "order", "link", "settlementRate");

        // 微打赏项目 wdsMenu
        putMenu(WDS_MENU, -1, "index", "initiate");
        putMenu(WDS_MENU, -2, "index", "initiate");
        putMenu(WDS_MENU, -3, "index", "initiate");
        putMenu(WDS_MENU, 0, "index", "initiate", "update", "question", "analysis", "order");
        putMenu(WDS_MENU, 1, "index", "initiate", "update", "question", "analysis", "order");
        putMenu(WDS_MENU, 2, "index", "initiate", "update", "question", "analysis", "order");
        putMenu(WDS_MENU, 3, "index", "initiate", "update", "question", "analysis", "order");
        putMenu(WDS_MENU, 6, "index", "initiate", "update", "question", "analysis", "order");
        putMenu(WDS_MENU, 7, "index", "initiate", "update", "question", "analysis", "order");
        putMenu(WDS_MENU, 8, "index", "initiate", "update", "question", "analysis", "order");
    }

    private static void putMenu(Map<Integer, Set<String>> map, int status, String... keys) {
        if (keys == null || keys.length == 0) {
            map.put(status, Collections.<String>emptySet());
        } else {
            map.put(status, new HashSet<>(Arrays.asList(keys)));
        }
    }

    public static boolean isMenuAllowed(ProjectModel pro, String menuKey) {
        if (menuKey == null || menuKey.isEmpty()) return true;
        if (pro == null) return true;
        if (pro.statusCode == -999) return true; // 未知状态不擅自拦截

        // 将子菜单映射到对应的主权限键
        String permKey = mapToPermissionKey(menuKey);
        Map<Integer, Set<String>> table = pro.isWds() ? WDS_MENU : PRO_MENU;
        Set<String> allowed = table.get(pro.statusCode);
        if (allowed == null) return true;
        return allowed.contains(permKey);
    }

    private static String mapToPermissionKey(String menuKey) {
        switch (menuKey) {
            case "release_update":
            case "update_list":
            case "draft_list":
            case "pre_list":
                return "update";
            case "deliver_erp":
                return "deliver";
            case "complain_manage":
                return "after_sale";
            case "kollist":
                return "link";
            default:
                return menuKey;
        }
    }

    public static String getStatusLabel(int statusCode, String fallbackText) {
        if (fallbackText != null && !fallbackText.trim().isEmpty()) {
            return fallbackText.trim();
        }
        switch (statusCode) {
            case 0:
            case 2:
                return "众筹中";
            case 1:
            case 13:
                return "预热中";
            case 3:
                return "众筹成功";
            case 6:
            case 7:
                return "履约中";
            case 8:
                return "已结束";
            case -3:
                return "草稿";
            case -2:
            case -5:
            case 10:
                return "审核中";
            case -1:
                return "未通过";
            case -4:
                return "已删除";
            case 12:
                return "已下线";
            default:
                return "管理中";
        }
    }

    public static int getStatusColor(int statusCode) {
        switch (statusCode) {
            case 0:
            case 2:
                return 0xFF00C4A1; // 青绿
            case 3:
            case 6:
            case 7:
            case 8:
                return 0xFF2563EB; // 蓝
            case 1:
            case 13:
                return 0xFFF59E0B; // 橙
            case -2:
            case -5:
            case 10:
                return 0xFF7C3AED; // 紫
            case -1:
            case -4:
            case 12:
                return 0xFFE03E2D; // 红
            default:
                return 0xFF6B7280; // 灰
        }
    }

    public static String buildProjectUrl(String menuKey, ProjectModel pro) {
        if (pro == null || pro.effectiveId().isEmpty()) {
            switch (menuKey) {
                case "goods": return ROUTE_GOODS_ALL;
                case "kollist": return "/project_manage/link/kollist";
                case "release_update": return "/project_manage/update/release_update";
                case "update_list": return "/project_manage/update/update_list";
                case "draft_list": return "/project_manage/update/draft_list";
                case "pre_list": return "/project_manage/update/pre_list";
                default: return HOME_URL;
            }
        }
        String id = pro.id.isEmpty() || "0".equals(pro.id) ? pro.effectiveId() : pro.id;
        String tempId = pro.tempId;

        switch (menuKey) {
            case "index":
                if (pro.isDraftTemp()) return "/project_manage/index/temp/" + tempId;
                return "/project_manage/index/" + id;
            case "order":
                return "/project_manage/order/" + id;
            case "deliver":
                return "/project_manage/deliver/" + id;
            case "deliver_erp":
                return "/project_manage/deliver_erp/" + id;
            case "after_sale":
                return "/project_manage/after_sale/" + id;
            case "complain_manage":
                return "/project_manage/complain_manage/" + id;
            case "settlement":
                return "/project_manage/settlement/index/" + id;
            case "settlementRate":
                return "/project_manage/settlement/rate/" + id;
            case "update":
                return "/project_manage/update/index/" + id;
            case "release_update":
                return "/project_manage/update/release_update?pro_id=" + id;
            case "update_list":
                return "/project_manage/update/update_list";
            case "draft_list":
                return "/project_manage/update/draft_list";
            case "pre_list":
                return "/project_manage/update/pre_list";
            case "analysis":
                return "/project_manage/analysis/" + id;
            case "question":
                return "/project_manage/question/" + id;
            case "link":
                return "/project_manage/link/" + id;
            case "kollist":
                return "/project_manage/link/kollist";
            case "goals":
                return "/operate_manage/goals/" + id;
            case "goods":
                return "/operate_manage/goods/" + id;
            case "initiate":
                if (pro.isWds()) {
                    return MEMBER + "/initiate/base?id=" + id + "&from=cp";
                }
                if (pro.hasTempId()) {
                    return ACCOUNT + "/initiate/base?pro_id=0&temp_id=" + tempId;
                }
                return ACCOUNT + "/initiate/base?pro_id=" + id + "&temp_id=0";
            case "supplemental_agreement":
                return ACCOUNT + "/initiate/member?pro_id=" + id;
            case "public_page":
                return ZHONGCHOU + "/item/" + id + ".html";
            default:
                return "/project_manage/index/" + id;
        }
    }

    public static String toFullUrl(String routeOrUrl) {
        if (routeOrUrl == null || routeOrUrl.isEmpty()) return HOME_URL;
        if (routeOrUrl.startsWith("http://") || routeOrUrl.startsWith("https://")) {
            return routeOrUrl;
        }
        if (routeOrUrl.startsWith("/")) {
            return MEMBER + routeOrUrl;
        }
        return MEMBER + "/" + routeOrUrl;
    }

    public static UrlKind classifyUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return UrlKind.EXTERNAL;
        try {
            URI uri = URI.create(rawUrl.trim());
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
            if (!"http".equals(scheme) && !"https".equals(scheme)) return UrlKind.EXTERNAL;
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
            String path = uri.getPath() == null ? "" : uri.getPath().toLowerCase();

            if (host.equals("login.modian.com")) return UrlKind.LOGIN_PAGE;
            if (host.equals("account.modian.com") &&
                    (path.isEmpty() || path.equals("/") || path.startsWith("/login") || path.startsWith("/u/login"))) {
                return UrlKind.LOGIN_PAGE;
            }
            if ((host.equals("m.modian.com") || host.equals("me.modian.com") || host.equals("zhongchou.modian.com"))
                    && path.startsWith("/u/login")) {
                return UrlKind.LOGIN_PAGE;
            }
            if (host.equals("member.modian.com")) {
                return UrlKind.MEMBER_SPA;
            }
            if (host.endsWith(".modian.com") || host.equals("modian.com")
                    || host.endsWith(".modianverse.com") || host.equals("modianverse.com")) {
                return UrlKind.MODIAN_SUBSITE;
            }
            return UrlKind.EXTERNAL;
        } catch (Exception e) {
            return UrlKind.EXTERNAL;
        }
    }

    public static boolean isCustomerServiceUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        String u = rawUrl.toLowerCase();
        return u.contains("account.modian.com/rongim")
                || u.contains("account.modian.com/chatrecord")
                || u.contains("account.modian.com/customerservice")
                || u.contains("www.modian.com/message");
    }

    public static String getPageFriendlyName(String urlOrPath) {
        if (urlOrPath == null) return "后台管理";
        String p = urlOrPath.toLowerCase();
        if (p.contains("/project_manage/index")) return "项目概览";
        if (p.contains("/project_manage/order")) return "订单管理";
        if (p.contains("/project_manage/deliver_erp")) return "ERP发货";
        if (p.contains("/project_manage/deliver")) return "发货管理";
        if (p.contains("/project_manage/after_sale")) return "售后管理";
        if (p.contains("/project_manage/complain_manage")) return "工单管理";
        if (p.contains("/project_manage/settlement/rate")) return "结算费率";
        if (p.contains("/project_manage/settlement")) return "结算管理";
        if (p.contains("/project_manage/update/release_update")) return "创建更新";
        if (p.contains("/project_manage/update/update_list")) return "历史更新";
        if (p.contains("/project_manage/update/draft_list")) return "草稿箱";
        if (p.contains("/project_manage/update/pre_list")) return "待发布";
        if (p.contains("/project_manage/update")) return "项目更新";
        if (p.contains("/project_manage/analysis")) return "数据分析";
        if (p.contains("/project_manage/question")) return "常见问题";
        if (p.contains("/project_manage/link/kollist")) return "达人推广链接";
        if (p.contains("/project_manage/link")) return "宣传链接";
        if (p.contains("/operate_manage/goals")) return "解锁目标";
        if (p.contains("/operate_manage/goods")) return "商品管理";
        if (p.contains("/operate_manage/spread")) return "推广记录";
        if (p.contains("/operate_manage/drawtool")) return "抽奖与种草";
        if (p.contains("/operate_manage/vote")) return "投票管理";
        if (p.contains("/operate_manage/task")) return "任务中心";
        if (p.contains("/operate_manage/gold")) return "推广服务";
        if (p.contains("/operate_manage/score")) return "活动报名";
        if (p.contains("/account/payee")) return "收款账户";
        if (p.contains("/account/invoice")) return "发票管理";
        if (p.contains("/account/tax")) return "涉税信息报送";
        if (p.contains("/account/shop_certificate")) return "开店证明";
        if (p.contains("/guide/")) return "运营指南";
        if (p.contains("/initiate/")) return "编辑项目";
        if (p.contains("/rongim")) return "在线客服";
        if (p.contains("/chatrecord")) return "聊天记录";
        if (p.contains("/customerservice/aichat")) return "智能客服";
        if (p.contains("/customerservice/manageindex")) return "客服管理";
        if (p.contains("/customerservice")) return "客服设置";
        if (p.contains("/user_manage")) return "客户分组";
        if (p.contains("/message/list")) return "站内通知";
        if (p.contains("/ucenter/download")) return "公共文档下载";
        if (p.contains("/product")) return "我的小店";
        if (p.contains("zhongchou.modian.com/item/")) return "前台项目页";
        if (p.contains("modianverse.com")) return "数字藏品";
        return "摩点商家后台";
    }
}
