package com.maplewhisper.modianmerchant;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.LayoutInflater;
import android.view.MenuItem;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * 摩点·听枫商家版 主界面：
 * - 原生顶栏（项目切换胶囊 + 多账号切换 + 适配/PC切换 + 刷新 + 更多）
 * - 上下文子模块快捷 Chip 条（按项目状态智能提示可用性）
 * - 底部 6 Tab（概览 / 订单 / 履约 / 运营 / 客服 / 工作台）
 * - 多账号加密保存与一键免密秒切 / 预存密码自动预填
 * - 原生卡片式全功能工作台（覆盖 30+ 后台模块）
 * - 原生底部项目切换弹窗 & 下载/导出文件管理弹窗
 * - 严格只读辅助，绝不改动用户摩点后台任何资料
 */
public class MainActivity extends Activity implements
        ModianJsBridge.Listener,
        ModianWebViewManager.Callbacks {

    private static final int REQ_FILE_CHOOSER = 1001;
    private static final String PREFS = "modian_merchant_prefs";
    private static final String KEY_DESKTOP_MODE = "desktop_mode";

    private enum Tab {
        OVERVIEW, ORDER, FULFILL, OPERATE, SERVICE, WORKSPACE
    }

    private static class ChipItem {
        final String label;
        final String menuKey;
        final String target;
        final boolean isProjectScoped;

        ChipItem(String label, String menuKey, String target, boolean isProjectScoped) {
            this.label = label;
            this.menuKey = menuKey;
            this.target = target;
            this.isProjectScoped = isProjectScoped;
        }
    }

    // Views
    private View rootContainer;
    private View btnBackBackend;
    private TextView tvLoginTitle;
    private View projectPill;
    private ImageView ivProjectCover;
    private TextView tvProjectName;
    private View viewStatusDot;
    private TextView tvProjectSub;
    private View btnAccountSwitch;
    private View btnModeToggle;
    private ImageView ivModeIcon;
    private TextView tvModeLabel;
    private View btnRefresh;
    private View btnMore;
    private HorizontalScrollView chipScroll;
    private LinearLayout chipContainer;
    private ProgressBar progressBar;
    private WebView webView;
    private View workspaceView;
    private View errorView;
    private TextView tvErrorDetail;
    private View downloadBanner;
    private TextView tvDownloadBannerName;
    private View bottomDivider;
    private View bottomNav;

    // Workspace views
    private ImageView wsCover;
    private TextView wsAccountLine;
    private TextView wsProjectLine;
    private TextView wsStatProjects;
    private TextView wsStatStatus;
    private TextView wsStatDownloads;
    private LinearLayout wsSectionsContainer;
    private TextView wsFooterVersion;

    // Tab views
    private ImageView ivTabOverview, ivTabOrder, ivTabFulfill, ivTabOperate, ivTabService, ivTabWorkspace;
    private TextView tvTabOverview, tvTabOrder, tvTabFulfill, tvTabOperate, tvTabService, tvTabWorkspace;
    private TextView tvServiceBadge;

    // Controllers & State
    private DownloadStoreHelper downloadHelper;
    private AccountVaultManager accountVault;
    private AppUpdateChecker updateChecker;
    private ModianWebViewManager webManager;
    private ProjectModel.SyncState lastState = new ProjectModel.SyncState();
    private ProjectModel currentProject = null;
    private List<ProjectModel> knownProjects = new ArrayList<>();
    private Tab activeTab = Tab.OVERVIEW;
    private String activeChipKey = "index";
    private boolean isLoginPage = false;
    private boolean isSubsitePage = false;
    private boolean isServicePage = false;
    private boolean isImeVisible = false;
    private String lastUrl = ModianRoutes.HOME_URL;
    private String pendingAutofillAccountKey = null;
    private ValueCallback<Uri[]> pendingFileCallback = null;
    private ProjectModel.DownloadRecord lastSavedRecord = null;
    private long lastBackPressMs = 0L;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable hideBannerRunnable = new Runnable() {
        @Override
        public void run() {
            if (downloadBanner != null) downloadBanner.setVisibility(View.GONE);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        bindViews();
        applyEdgeToEdgeInsets();

        downloadHelper = new DownloadStoreHelper(this);
        accountVault = new AccountVaultManager(this);
        updateChecker = new AppUpdateChecker();
        webManager = new ModianWebViewManager(this, webView, downloadHelper, this, this);

        SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);
        boolean savedDesktop = sp.getBoolean(KEY_DESKTOP_MODE, false);
        webManager.setDesktopMode(savedDesktop, false);
        updateModeButtonUi();
        updateWorkspaceFooterVersion();

        wireListeners();
        selectTab(Tab.OVERVIEW, false);
        webView.loadUrl(ModianRoutes.HOME_URL);

        // 启动 3 秒后静默检查一次 GitHub Release 新版本（12 小时冷却，支持忽略）
        mainHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (!isFinishing() && updateChecker != null) {
                    updateChecker.checkForUpdates(MainActivity.this, false);
                }
            }
        }, 3000L);
    }

    private void bindViews() {
        rootContainer = findViewById(R.id.rootContainer);
        btnBackBackend = findViewById(R.id.btnBackBackend);
        tvLoginTitle = findViewById(R.id.tvLoginTitle);
        projectPill = findViewById(R.id.projectPill);
        ivProjectCover = findViewById(R.id.ivProjectCover);
        tvProjectName = findViewById(R.id.tvProjectName);
        viewStatusDot = findViewById(R.id.viewStatusDot);
        tvProjectSub = findViewById(R.id.tvProjectSub);
        btnAccountSwitch = findViewById(R.id.btnAccountSwitch);
        btnModeToggle = findViewById(R.id.btnModeToggle);
        ivModeIcon = findViewById(R.id.ivModeIcon);
        tvModeLabel = findViewById(R.id.tvModeLabel);
        btnRefresh = findViewById(R.id.btnRefresh);
        btnMore = findViewById(R.id.btnMore);
        chipScroll = findViewById(R.id.chipScroll);
        chipContainer = findViewById(R.id.chipContainer);
        progressBar = findViewById(R.id.progressBar);
        webView = findViewById(R.id.webView);
        workspaceView = findViewById(R.id.workspaceView);
        errorView = findViewById(R.id.errorView);
        tvErrorDetail = findViewById(R.id.tvErrorDetail);
        downloadBanner = findViewById(R.id.downloadBanner);
        tvDownloadBannerName = findViewById(R.id.tvDownloadBannerName);
        bottomDivider = findViewById(R.id.bottomDivider);
        bottomNav = findViewById(R.id.bottomNav);

        wsCover = findViewById(R.id.wsCover);
        wsAccountLine = findViewById(R.id.wsAccountLine);
        wsProjectLine = findViewById(R.id.wsProjectLine);
        wsStatProjects = findViewById(R.id.wsStatProjects);
        wsStatStatus = findViewById(R.id.wsStatStatus);
        wsStatDownloads = findViewById(R.id.wsStatDownloads);
        wsSectionsContainer = findViewById(R.id.wsSectionsContainer);
        wsFooterVersion = findViewById(R.id.wsFooterVersion);

        ivTabOverview = findViewById(R.id.ivTabOverview);
        ivTabOrder = findViewById(R.id.ivTabOrder);
        ivTabFulfill = findViewById(R.id.ivTabFulfill);
        ivTabOperate = findViewById(R.id.ivTabOperate);
        ivTabService = findViewById(R.id.ivTabService);
        ivTabWorkspace = findViewById(R.id.ivTabWorkspace);
        tvTabOverview = findViewById(R.id.tvTabOverview);
        tvTabOrder = findViewById(R.id.tvTabOrder);
        tvTabFulfill = findViewById(R.id.tvTabFulfill);
        tvTabOperate = findViewById(R.id.tvTabOperate);
        tvTabService = findViewById(R.id.tvTabService);
        tvTabWorkspace = findViewById(R.id.tvTabWorkspace);
        tvServiceBadge = findViewById(R.id.tvServiceBadge);
    }

    private void applyEdgeToEdgeInsets() {
        rootContainer.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                int top;
                int bottom;
                if (android.os.Build.VERSION.SDK_INT >= 30) {
                    android.graphics.Insets sysBars = insets.getInsets(WindowInsets.Type.systemBars());
                    android.graphics.Insets ime = insets.getInsets(WindowInsets.Type.ime());
                    top = sysBars.top;
                    bottom = Math.max(sysBars.bottom, ime.bottom);
                    boolean nextImeVisible = insets.isVisible(WindowInsets.Type.ime()) && ime.bottom > sysBars.bottom;
                    if (nextImeVisible != isImeVisible) {
                        isImeVisible = nextImeVisible;
                        updateBottomNavVisibility();
                    }
                } else {
                    top = insets.getSystemWindowInsetTop();
                    bottom = insets.getSystemWindowInsetBottom();
                }
                v.setPadding(0, top, 0, bottom);
                return insets;
            }
        });
    }

    private void updateBottomNavVisibility() {
        int vis = (isLoginPage || isImeVisible) ? View.GONE : View.VISIBLE;
        if (bottomNav != null) bottomNav.setVisibility(vis);
        if (bottomDivider != null) bottomDivider.setVisibility(vis);
    }

    private void wireListeners() {
        projectPill.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showProjectPickerDialog();
            }
        });

        btnBackBackend.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    openProjectMenu("index");
                }
            }
        });

        btnAccountSwitch.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showAccountSwitcherDialog();
            }
        });

        btnModeToggle.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                boolean nextDesktop = !webManager.isDesktopMode();
                getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                        .putBoolean(KEY_DESKTOP_MODE, nextDesktop).apply();
                webManager.setDesktopMode(nextDesktop, true);
                updateModeButtonUi();
                Toast.makeText(MainActivity.this,
                        nextDesktop ? "已切换为PC原版视图（可双指缩放）" : "已切换为手机适配视图",
                        Toast.LENGTH_SHORT).show();
            }
        });

        btnRefresh.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                errorView.setVisibility(View.GONE);
                webView.reload();
            }
        });

        btnMore.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showMoreMenu(v);
            }
        });

        findViewById(R.id.btnErrorRetry).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                errorView.setVisibility(View.GONE);
                webView.reload();
            }
        });

        findViewById(R.id.btnErrorHome).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                errorView.setVisibility(View.GONE);
                webView.loadUrl(ModianRoutes.HOME_URL);
            }
        });

        findViewById(R.id.btnBannerOpen).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                downloadBanner.setVisibility(View.GONE);
                if (lastSavedRecord != null) downloadHelper.openFile(MainActivity.this, lastSavedRecord);
            }
        });

        findViewById(R.id.btnBannerShare).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                downloadBanner.setVisibility(View.GONE);
                if (lastSavedRecord != null) downloadHelper.shareFile(MainActivity.this, lastSavedRecord);
            }
        });

        findViewById(R.id.btnBannerClose).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                downloadBanner.setVisibility(View.GONE);
            }
        });

        findViewById(R.id.wsBtnSwitch).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showProjectPickerDialog();
            }
        });

        findViewById(R.id.wsBtnSwitchAccount).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showAccountSwitcherDialog();
            }
        });

        findViewById(R.id.tabOverview).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { selectTab(Tab.OVERVIEW, true); }
        });
        findViewById(R.id.tabOrder).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { selectTab(Tab.ORDER, true); }
        });
        findViewById(R.id.tabFulfill).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { selectTab(Tab.FULFILL, true); }
        });
        findViewById(R.id.tabOperate).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { selectTab(Tab.OPERATE, true); }
        });
        findViewById(R.id.tabService).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { selectTab(Tab.SERVICE, true); }
        });
        findViewById(R.id.tabWorkspace).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { selectTab(Tab.WORKSPACE, false); }
        });
    }

    private void updateModeButtonUi() {
        boolean desktop = webManager.isDesktopMode();
        ivModeIcon.setImageResource(desktop ? R.drawable.ic_mode_desktop : R.drawable.ic_mode_mobile);
        tvModeLabel.setText(desktop ? R.string.mode_desktop : R.string.mode_mobile);
    }

    private void selectTab(Tab tab, boolean navigateDefault) {
        this.activeTab = tab;
        updateTabHighlight();

        if (tab == Tab.WORKSPACE) {
            workspaceView.setVisibility(View.VISIBLE);
            chipScroll.setVisibility(View.GONE);
            rebuildWorkspace();
            return;
        }

        workspaceView.setVisibility(View.GONE);
        if (!isLoginPage) {
            chipScroll.setVisibility(View.VISIBLE);
        }
        rebuildChipsForTab(tab);

        if (navigateDefault) {
            switch (tab) {
                case OVERVIEW:
                    openProjectMenu("index");
                    break;
                case ORDER:
                    openProjectMenu("order");
                    break;
                case FULFILL:
                    if (currentProject != null && ModianRoutes.isMenuAllowed(currentProject, "deliver")) {
                        openProjectMenu("deliver");
                    } else if (currentProject != null && ModianRoutes.isMenuAllowed(currentProject, "after_sale")) {
                        openProjectMenu("after_sale");
                    } else {
                        openProjectMenu("settlementRate");
                    }
                    break;
                case OPERATE:
                    openProjectMenu("update");
                    break;
                case SERVICE:
                    openRoute(ModianRoutes.URL_RONG_IM, "在线客服");
                    break;
                default:
                    break;
            }
        }
    }

    private void updateWorkspaceFooterVersion() {
        if (wsFooterVersion == null) return;
        String ver = "";
        try {
            ver = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception ignored) {}
        String verLabel = (ver != null && !ver.isEmpty()) ? ("v" + ver) : "";
        wsFooterVersion.setText(getString(R.string.app_name)
                + (verLabel.isEmpty() ? "" : (" " + verLabel))
                + " · 非官方第三方辅助浏览器（不改动任何后台数据）");
    }

    private void updateTabHighlight() {
        int active = getColor(R.color.brand_primary);
        int normal = getColor(R.color.text_secondary);
        setTabVisual(ivTabOverview, tvTabOverview, activeTab == Tab.OVERVIEW, active, normal);
        setTabVisual(ivTabOrder, tvTabOrder, activeTab == Tab.ORDER, active, normal);
        setTabVisual(ivTabFulfill, tvTabFulfill, activeTab == Tab.FULFILL, active, normal);
        setTabVisual(ivTabOperate, tvTabOperate, activeTab == Tab.OPERATE, active, normal);
        setTabVisual(ivTabService, tvTabService, activeTab == Tab.SERVICE, active, normal);
        setTabVisual(ivTabWorkspace, tvTabWorkspace, activeTab == Tab.WORKSPACE, active, normal);
    }

    private void setTabVisual(ImageView iv, TextView tv, boolean selected, int active, int normal) {
        iv.setColorFilter(selected ? active : normal);
        tv.setTextColor(selected ? active : normal);
        tv.setTypeface(null, selected ? android.graphics.Typeface.BOLD : android.graphics.Typeface.NORMAL);
    }

    private List<ChipItem> getChipsForTab(Tab tab) {
        List<ChipItem> items = new ArrayList<>();
        switch (tab) {
            case OVERVIEW:
                items.add(new ChipItem("项目概览", "index", null, true));
                items.add(new ChipItem("数据分析", "analysis", null, true));
                items.add(new ChipItem("解锁目标", "goals", null, true));
                items.add(new ChipItem("常见问题", "question", null, true));
                items.add(new ChipItem("编辑项目", "initiate", null, true));
                items.add(new ChipItem("前台主页", "public_page", null, true));
                break;
            case ORDER:
                items.add(new ChipItem("订单管理", "order", null, true));
                items.add(new ChipItem("售后管理", "after_sale", null, true));
                items.add(new ChipItem("工单管理", "complain_manage", null, true));
                items.add(new ChipItem("客户分组", "", ModianRoutes.URL_USER_MANAGE, false));
                break;
            case FULFILL:
                items.add(new ChipItem("发货管理", "deliver", null, true));
                items.add(new ChipItem("ERP发货", "deliver_erp", null, true));
                items.add(new ChipItem("结算管理", "settlement", null, true));
                items.add(new ChipItem("结算费率", "settlementRate", null, true));
                items.add(new ChipItem("收款账户", "", ModianRoutes.ROUTE_PAYEE, false));
                items.add(new ChipItem("发票管理", "", ModianRoutes.ROUTE_INVOICE, false));
                break;
            case OPERATE:
                items.add(new ChipItem("项目更新", "update", null, true));
                items.add(new ChipItem("创建更新", "release_update", null, true));
                items.add(new ChipItem("宣传链接", "link", null, true));
                items.add(new ChipItem("达人链接", "kollist", null, true));
                items.add(new ChipItem("抽奖&种草", "", ModianRoutes.ROUTE_DRAWTOOL, false));
                items.add(new ChipItem("投票管理", "", ModianRoutes.ROUTE_VOTE, false));
                items.add(new ChipItem("推广记录", "", ModianRoutes.ROUTE_SPREAD, false));
                items.add(new ChipItem("活动报名", "", ModianRoutes.ROUTE_SCORE, false));
                break;
            case SERVICE:
                items.add(new ChipItem("在线客服", "", ModianRoutes.URL_RONG_IM, false));
                items.add(new ChipItem("聊天记录", "", ModianRoutes.URL_CHAT_RECORD, false));
                items.add(new ChipItem("智能客服", "", ModianRoutes.URL_CS_AI_CHAT, false));
                items.add(new ChipItem("客服管理", "", ModianRoutes.URL_CS_SUBACCOUNT, false));
                items.add(new ChipItem("站内通知", "", ModianRoutes.URL_MESSAGES, false));
                break;
            default:
                break;
        }
        return items;
    }

    private void rebuildChipsForTab(Tab tab) {
        chipContainer.removeAllViews();
        List<ChipItem> chips = getChipsForTab(tab);
        for (final ChipItem item : chips) {
            boolean allowed = !item.isProjectScoped || item.menuKey.equals("public_page")
                    || item.menuKey.equals("goals")
                    || ModianRoutes.isMenuAllowed(currentProject, item.menuKey);
            boolean selected = !activeChipKey.isEmpty() && (
                    activeChipKey.equals(item.menuKey)
                    || (item.target != null && !item.target.isEmpty() && lastUrl.contains(item.target))
            );

            TextView tv = new TextView(this);
            tv.setText(item.label);
            tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            tv.setGravity(Gravity.CENTER);
            int ph = dp(12);
            tv.setPadding(ph, 0, ph, 0);
            if (selected) {
                tv.setBackgroundResource(R.drawable.bg_chip_selected);
                tv.setTextColor(getColor(R.color.brand_primary_dark));
                tv.setTypeface(null, android.graphics.Typeface.BOLD);
            } else {
                tv.setBackgroundResource(R.drawable.bg_chip_normal);
                tv.setTextColor(getColor(allowed ? R.color.text_secondary : R.color.text_disabled));
                tv.setTypeface(null, android.graphics.Typeface.NORMAL);
            }

            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, dp(30));
            lp.rightMargin = dp(8);
            tv.setLayoutParams(lp);
            tv.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    if (item.isProjectScoped) {
                        openProjectMenu(item.menuKey);
                    } else {
                        openRoute(item.target, item.label);
                    }
                }
            });
            chipContainer.addView(tv);
        }
    }

    private void openProjectMenu(String menuKey) {
        if (currentProject != null
                && !menuKey.equals("public_page")
                && !menuKey.equals("goals")
                && !ModianRoutes.isMenuAllowed(currentProject, menuKey)) {
            showUnavailableHint(menuKey);
            return;
        }
        workspaceView.setVisibility(View.GONE);
        if (!isLoginPage) chipScroll.setVisibility(View.VISIBLE);
        errorView.setVisibility(View.GONE);
        activeChipKey = menuKey;
        String url = ModianRoutes.buildProjectUrl(menuKey, currentProject);
        webManager.navigate(url);
        rebuildChipsForTab(activeTab);
    }

    private void openRoute(String routeOrUrl, String titleHint) {
        workspaceView.setVisibility(View.GONE);
        errorView.setVisibility(View.GONE);
        activeChipKey = "";
        if (!isLoginPage && activeTab != Tab.WORKSPACE) {
            chipScroll.setVisibility(View.VISIBLE);
        }
        webManager.navigate(routeOrUrl);
        if (titleHint != null && !titleHint.isEmpty()) {
            tvProjectSub.setText(titleHint);
        }
        rebuildChipsForTab(activeTab);
    }

    private void showUnavailableHint(final String menuKey) {
        String status = currentProject != null ? currentProject.getDisplayStatus() : "当前状态";
        String modName = getMenuDisplayName(menuKey);
        new AlertDialog.Builder(this)
                .setTitle("暂未开启「" + modName + "」")
                .setMessage("当前项目《" + (currentProject != null ? currentProject.name : "") + "》处于「"
                        + status + "」，摩点后台暂未对此状态开放「" + modName + "」功能。\n\n"
                        + "如需查看已完成/众筹成功项目的发货或结算，可点击下方切换项目。")
                .setPositiveButton("切换项目", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        showProjectPickerDialog();
                    }
                })
                .setNegativeButton("我知道了", null)
                .show();
    }

    private String getMenuDisplayName(String key) {
        switch (key) {
            case "deliver": return "发货管理";
            case "deliver_erp": return "ERP发货";
            case "settlement": return "结算管理";
            case "after_sale": return "售后管理";
            case "complain_manage": return "工单管理";
            case "link": return "宣传链接";
            case "kollist": return "达人推广链接";
            case "update": return "项目更新";
            case "release_update": return "创建更新";
            case "analysis": return "数据分析";
            case "order": return "订单管理";
            case "question": return "常见问题";
            default: return key;
        }
    }

    private void updateHeaderUi() {
        if (isLoginPage) {
            projectPill.setVisibility(View.GONE);
            btnBackBackend.setVisibility(View.GONE);
            btnAccountSwitch.setVisibility(View.VISIBLE);
            btnModeToggle.setVisibility(View.GONE);
            btnMore.setVisibility(View.GONE);
            tvLoginTitle.setVisibility(View.VISIBLE);
            chipScroll.setVisibility(View.GONE);
            bottomNav.setVisibility(View.GONE);
            bottomDivider.setVisibility(View.GONE);
            return;
        }

        tvLoginTitle.setVisibility(View.GONE);
        projectPill.setVisibility(View.VISIBLE);
        btnAccountSwitch.setVisibility(View.VISIBLE);
        btnModeToggle.setVisibility(View.VISIBLE);
        btnMore.setVisibility(View.VISIBLE);
        updateBottomNavVisibility();
        btnBackBackend.setVisibility(isSubsitePage && !isServicePage ? View.VISIBLE : View.GONE);

        if (activeTab == Tab.WORKSPACE) {
            chipScroll.setVisibility(View.GONE);
        } else {
            chipScroll.setVisibility(View.VISIBLE);
        }

        if (currentProject != null) {
            tvProjectName.setText(currentProject.name);
            String pageName = ModianRoutes.getPageFriendlyName(lastUrl);
            tvProjectSub.setText(currentProject.getDisplayStatus() + " · " + pageName);
            GradientDrawable dot = new GradientDrawable();
            dot.setShape(GradientDrawable.OVAL);
            dot.setColor(currentProject.getStatusColor());
            viewStatusDot.setBackground(dot);
            ImageLoader.load(ivProjectCover, currentProject.cover, R.drawable.ic_brand_badge);
        } else {
            tvProjectName.setText(getString(R.string.app_name));
            tvProjectSub.setText(knownProjects.isEmpty()
                    ? getString(R.string.select_project_hint)
                    : ("共" + knownProjects.size() + "个项目 · 点击选择"));
            GradientDrawable dot = new GradientDrawable();
            dot.setShape(GradientDrawable.OVAL);
            dot.setColor(getColor(R.color.text_muted));
            viewStatusDot.setBackground(dot);
            ivProjectCover.setImageResource(R.drawable.ic_brand_badge);
        }

        int totalUnread = Math.max(0, lastState.unreadMsg) + Math.max(0, lastState.unreadIm);
        if (tvServiceBadge != null) {
            if (totalUnread > 0) {
                tvServiceBadge.setVisibility(View.VISIBLE);
                tvServiceBadge.setText(totalUnread > 99 ? "99+" : String.valueOf(totalUnread));
            } else {
                tvServiceBadge.setVisibility(View.GONE);
            }
        }
    }

    private void inferTabFromUrl(String url) {
        if (url == null) return;
        String u = url.toLowerCase();
        if (u.contains("/project_manage/index")) {
            activeTab = Tab.OVERVIEW;
            activeChipKey = "index";
        } else if (u.contains("/project_manage/analysis")) {
            activeTab = Tab.OVERVIEW;
            activeChipKey = "analysis";
        } else if (u.contains("/project_manage/question")) {
            activeTab = Tab.OVERVIEW;
            activeChipKey = "question";
        } else if (u.contains("/operate_manage/goals")) {
            activeTab = Tab.OVERVIEW;
            activeChipKey = "goals";
        } else if (u.contains("/project_manage/order")) {
            activeTab = Tab.ORDER;
            activeChipKey = "order";
        } else if (u.contains("/project_manage/after_sale")) {
            activeTab = Tab.ORDER;
            activeChipKey = "after_sale";
        } else if (u.contains("/project_manage/complain_manage")) {
            activeTab = Tab.ORDER;
            activeChipKey = "complain_manage";
        } else if (u.contains("/project_manage/deliver_erp")) {
            activeTab = Tab.FULFILL;
            activeChipKey = "deliver_erp";
        } else if (u.contains("/project_manage/deliver")) {
            activeTab = Tab.FULFILL;
            activeChipKey = "deliver";
        } else if (u.contains("/project_manage/settlement/rate")) {
            activeTab = Tab.FULFILL;
            activeChipKey = "settlementRate";
        } else if (u.contains("/project_manage/settlement")) {
            activeTab = Tab.FULFILL;
            activeChipKey = "settlement";
        } else if (u.contains("/project_manage/update/release_update")) {
            activeTab = Tab.OPERATE;
            activeChipKey = "release_update";
        } else if (u.contains("/project_manage/update")) {
            activeTab = Tab.OPERATE;
            activeChipKey = "update";
        } else if (u.contains("/project_manage/link/kollist")) {
            activeTab = Tab.OPERATE;
            activeChipKey = "kollist";
        } else if (u.contains("/project_manage/link")) {
            activeTab = Tab.OPERATE;
            activeChipKey = "link";
        } else if (ModianRoutes.isCustomerServiceUrl(url)) {
            activeTab = Tab.SERVICE;
            activeChipKey = "";
        }
    }

    // ================= 原生工作台（覆盖全部30+后台模块） =================
    private void rebuildWorkspace() {
        String acct = lastState.nickname != null && !lastState.nickname.isEmpty()
                ? lastState.nickname
                : (lastState.loggedIn ? "已登录商家账号" : "未登录");
        if (!lastState.userId.isEmpty()) {
            acct += " (ID:" + lastState.userId + ")";
        }
        wsAccountLine.setText(acct);
        if (currentProject != null) {
            wsProjectLine.setText("当前项目: " + currentProject.name);
            wsStatStatus.setText("状态: " + currentProject.getDisplayStatus());
            ImageLoader.load(wsCover, currentProject.cover, R.drawable.ic_brand_badge);
        } else {
            wsProjectLine.setText("尚未选中项目（点击右上切换）");
            wsStatStatus.setText("状态: 待同步");
            wsCover.setImageResource(R.drawable.ic_brand_badge);
        }
        wsStatProjects.setText("项目: " + knownProjects.size() + "个");
        wsStatDownloads.setText("下载: " + downloadHelper.getHistory().size() + "个");

        wsSectionsContainer.removeAllViews();

        // 1. 当前项目管理
        List<WsEntry> projectEntries = new ArrayList<>();
        projectEntries.add(wsProj("项目概览", "实时筹款与进度", "index"));
        projectEntries.add(wsProj("编辑项目", "详情/档位/图文", "initiate"));
        projectEntries.add(wsProj("项目更新", "已发与草稿列表", "update"));
        projectEntries.add(wsProj("创建更新", "发布项目进展", "release_update"));
        projectEntries.add(wsProj("历史更新", "全部历史动态", "update_list"));
        projectEntries.add(wsProj("更新草稿箱", "继续编辑草稿", "draft_list"));
        projectEntries.add(wsProj("待发布更新", "审核中/定时", "pre_list"));
        projectEntries.add(wsProj("订单管理", "查单/锁址/导出", "order"));
        projectEntries.add(wsProj("发货管理", "单笔与批量发货", "deliver"));
        projectEntries.add(wsProj("ERP发货", "SKU与库存映射", "deliver_erp"));
        projectEntries.add(wsProj("售后管理", "退款/售后处理", "after_sale"));
        projectEntries.add(new WsEntry("工单管理", "投诉与异常单", "complain_manage", null, true, false));
        projectEntries.add(wsProj("结算管理", "首款/尾款结算", "settlement"));
        projectEntries.add(wsProj("结算费率", "费率规则与记录", "settlementRate"));
        projectEntries.add(wsProj("数据分析", "转化与流量看板", "analysis"));
        projectEntries.add(wsProj("常见问题", "FAQ管理", "question"));
        projectEntries.add(wsProj("解锁目标", "众筹解锁项配置", "goals"));
        projectEntries.add(wsProj("宣传链接", "渠道追踪链接", "link"));
        projectEntries.add(wsProj("达人推广", "KOL推广链接", "kollist"));
        projectEntries.add(wsProj("补充协议", "合同与资质补交", "supplemental_agreement"));
        projectEntries.add(wsProj("前台项目页", "买家视角预览", "public_page"));
        addWorkspaceSection("当前项目管理", projectEntries);

        // 2. 客服与客户
        List<WsEntry> csEntries = new ArrayList<>();
        csEntries.add(wsGlobal("在线客服", "IM实时回复买家", ModianRoutes.URL_RONG_IM));
        csEntries.add(wsGlobal("聊天记录", "历史会话检索", ModianRoutes.URL_CHAT_RECORD));
        csEntries.add(wsGlobal("智能客服", "AI辅助应答", ModianRoutes.URL_CS_AI_CHAT));
        csEntries.add(wsGlobal("客服管理", "子账号协同配置", ModianRoutes.URL_CS_SUBACCOUNT));
        csEntries.add(wsGlobal("站内通知", "系统通知与私信", ModianRoutes.URL_MESSAGES));
        csEntries.add(wsGlobal("客户分组", "支持者标签管理", ModianRoutes.URL_USER_MANAGE));
        addWorkspaceSection("客服与客户", csEntries);

        // 3. 全局运营
        List<WsEntry> opEntries = new ArrayList<>();
        opEntries.add(wsGlobal("商品管理", "全局商品与档位", ModianRoutes.ROUTE_GOODS_ALL));
        opEntries.add(wsGlobal("抽奖&种草", "互动活动创建", ModianRoutes.ROUTE_DRAWTOOL));
        opEntries.add(wsGlobal("投票管理", "支持者问卷投票", ModianRoutes.ROUTE_VOTE));
        opEntries.add(wsGlobal("推广记录", "投放与流量记录", ModianRoutes.ROUTE_SPREAD));
        opEntries.add(wsGlobal("推广服务", "站内资源与推广", ModianRoutes.ROUTE_GOLD));
        opEntries.add(wsGlobal("任务中心", "官方运营任务", ModianRoutes.ROUTE_TASK));
        opEntries.add(wsGlobal("活动报名", "专题与大促报名", ModianRoutes.ROUTE_SCORE));
        opEntries.add(wsGlobal("发起新项目", "创建新众筹", ModianRoutes.ROUTE_INITIATE_NEW));
        addWorkspaceSection("全局运营", opEntries);

        // 4. 财务与账户
        List<WsEntry> finEntries = new ArrayList<>();
        finEntries.add(wsGlobal("收款账户", "银行卡与绑定", ModianRoutes.ROUTE_PAYEE));
        finEntries.add(wsGlobal("发票管理", "开票申请与记录", ModianRoutes.ROUTE_INVOICE));
        finEntries.add(wsGlobal("涉税信息报送", "税务合规填报", ModianRoutes.ROUTE_TAX));
        finEntries.add(wsGlobal("开店证明", "下载证明材料", ModianRoutes.ROUTE_SHOP_CERT));
        finEntries.add(wsGlobal("账号认证", "查看实名认证", ModianRoutes.URL_AUTH_VIEW));
        finEntries.add(wsGlobal("公共文档下载", "模板与规范文档", ModianRoutes.URL_DOC_DOWNLOAD));
        addWorkspaceSection("财务与账户", finEntries);

        // 5. 其他业务与指南
        List<WsEntry> bizEntries = new ArrayList<>();
        bizEntries.add(wsGlobal("我的小店", "摩点电商店铺", ModianRoutes.URL_MY_SHOP));
        bizEntries.add(wsGlobal("数字藏品", "数藏管理入口", ModianRoutes.URL_DIGITAL_COLLECT));
        bizEntries.add(wsGlobal("运营指南", "官方操作手册", ModianRoutes.ROUTE_GUIDE));
        bizEntries.add(wsGlobal("项目规范", "平台审核准则", ModianRoutes.URL_PROJECT_RULES));
        addWorkspaceSection("其他业务与规则", bizEntries);

        // 6. App 工具箱
        List<WsEntry> toolEntries = new ArrayList<>();
        toolEntries.add(wsAction("多账号切换", "保存与秒切多店铺", "accounts"));
        toolEntries.add(wsAction("导出/下载记录", "查看Excel与文件", "downloads"));
        toolEntries.add(wsAction(webManager.isDesktopMode() ? "切回手机适配" : "切换PC原版",
                "双模式随时互切", "toggle_mode"));
        toolEntries.add(wsAction("复制当前链接", "便于发到电脑打开", "copy_url"));
        toolEntries.add(wsAction("系统浏览器打开", "外部浏览器查看", "open_ext"));
        toolEntries.add(wsAction("清理网页缓存", "保留登录态刷新", "clear_cache"));
        toolEntries.add(wsAction("退出当前账号", "清除Cookie重新登录", "logout"));
        toolEntries.add(wsAction("检查版本更新", "GitHub Release在线升级", "check_update"));
        toolEntries.add(wsAction("关于与免责声明", "MIT开源协议与说明", "about"));
        addWorkspaceSection("App工具箱", toolEntries);
    }

    private static class WsEntry {
        final String title;
        final String subtitle;
        final String menuKey;
        final String urlOrAction;
        final boolean isProject;
        final boolean isAction;

        WsEntry(String title, String subtitle, String menuKey, String urlOrAction,
                boolean isProject, boolean isAction) {
            this.title = title;
            this.subtitle = subtitle;
            this.menuKey = menuKey;
            this.urlOrAction = urlOrAction;
            this.isProject = isProject;
            this.isAction = isAction;
        }
    }

    private WsEntry wsProj(String title, String sub, String menuKey) {
        return new WsEntry(title, sub, menuKey, null, true, false);
    }

    private WsEntry wsGlobal(String title, String sub, String url) {
        return new WsEntry(title, sub, null, url, false, false);
    }

    private WsEntry wsAction(String title, String sub, String action) {
        return new WsEntry(title, sub, null, action, false, true);
    }

    private void addWorkspaceSection(String sectionTitle, List<WsEntry> entries) {
        TextView header = new TextView(this);
        header.setText(sectionTitle);
        header.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        header.setTextColor(getColor(R.color.text_secondary));
        header.setTypeface(null, android.graphics.Typeface.BOLD);
        LinearLayout.LayoutParams hlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hlp.topMargin = dp(14);
        hlp.bottomMargin = dp(8);
        hlp.leftMargin = dp(2);
        header.setLayoutParams(hlp);
        wsSectionsContainer.addView(header);

        for (int i = 0; i < entries.size(); i += 2) {
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            rlp.bottomMargin = dp(8);
            row.setLayoutParams(rlp);

            row.addView(buildWsCard(entries.get(i), true));
            if (i + 1 < entries.size()) {
                row.addView(buildWsCard(entries.get(i + 1), false));
            } else {
                View spacer = new View(this);
                LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(0, 1, 1f);
                slp.leftMargin = dp(4);
                spacer.setLayoutParams(slp);
                row.addView(spacer);
            }
            wsSectionsContainer.addView(row);
        }
    }

    private View buildWsCard(final WsEntry entry, boolean isLeft) {
        boolean allowed = !entry.isProject
                || "public_page".equals(entry.menuKey)
                || "goals".equals(entry.menuKey)
                || "supplemental_agreement".equals(entry.menuKey)
                || ModianRoutes.isMenuAllowed(currentProject, entry.menuKey);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackgroundResource(allowed ? R.drawable.bg_card : R.drawable.bg_card_disabled);
        int pad = dp(12);
        card.setPadding(pad, dp(10), pad, dp(10));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        if (isLeft) lp.rightMargin = dp(4);
        else lp.leftMargin = dp(4);
        card.setLayoutParams(lp);

        TextView t = new TextView(this);
        t.setText(entry.title);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        t.setTextColor(getColor(allowed ? R.color.text_primary : R.color.text_muted));
        t.setTypeface(null, android.graphics.Typeface.BOLD);
        t.setMaxLines(1);
        card.addView(t);

        TextView s = new TextView(this);
        s.setText(allowed ? entry.subtitle : "当前项目状态未开放");
        s.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        s.setTextColor(getColor(allowed ? R.color.text_muted : R.color.text_disabled));
        s.setMaxLines(1);
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        slp.topMargin = dp(3);
        s.setLayoutParams(slp);
        card.addView(s);

        card.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (entry.isAction) {
                    handleToolAction(entry.urlOrAction);
                } else if (entry.isProject) {
                    activeTab = Tab.OVERVIEW;
                    inferTabFromUrl(ModianRoutes.buildProjectUrl(entry.menuKey, currentProject));
                    updateTabHighlight();
                    openProjectMenu(entry.menuKey);
                } else {
                    if (ModianRoutes.isCustomerServiceUrl(entry.urlOrAction)) {
                        activeTab = Tab.SERVICE;
                    } else {
                        activeTab = Tab.OPERATE;
                    }
                    updateTabHighlight();
                    openRoute(entry.urlOrAction, entry.title);
                }
            }
        });
        return card;
    }

    private void handleToolAction(String action) {
        switch (action) {
            case "accounts":
                showAccountSwitcherDialog();
                break;
            case "downloads":
                showDownloadsDialog();
                break;
            case "toggle_mode":
                btnModeToggle.performClick();
                rebuildWorkspace();
                break;
            case "copy_url":
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                String u = webView.getUrl() != null ? webView.getUrl() : lastUrl;
                if (cm != null && u != null) {
                    cm.setPrimaryClip(ClipData.newPlainText("url", u));
                    Toast.makeText(this, "已复制当前页面链接", Toast.LENGTH_SHORT).show();
                }
                break;
            case "open_ext":
                openInExternalBrowser(webView.getUrl() != null ? webView.getUrl() : lastUrl);
                break;
            case "clear_cache":
                webManager.clearCacheAndReload();
                Toast.makeText(this, "已清理网页缓存（保留登录态）", Toast.LENGTH_SHORT).show();
                break;
            case "logout":
                confirmLogout();
                break;
            case "check_update":
                updateChecker.checkForUpdates(this, true);
                break;
            case "about":
                showAboutDialog();
                break;
            default:
                break;
        }
    }

    // ================= 弹窗：项目切换 / 下载管理 / 消息 / 更多 =================
    private void showProjectPickerDialog() {
        final Dialog dialog = new Dialog(this, R.style.BottomSheetDialog);
        View view = LayoutInflater.from(this).inflate(R.layout.dialog_project_picker, null);
        dialog.setContentView(view);
        Window w = dialog.getWindow();
        if (w != null) {
            w.setGravity(Gravity.BOTTOM);
            w.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT);
        }

        final LinearLayout listContainer = view.findViewById(R.id.pickerListContainer);
        final TextView tvEmpty = view.findViewById(R.id.tvPickerEmpty);
        final EditText etSearch = view.findViewById(R.id.etPickerSearch);
        view.findViewById(R.id.pickerSearchWrap).setVisibility(
                knownProjects.size() > 3 ? View.VISIBLE : View.GONE);

        final Runnable renderList = new Runnable() {
            @Override
            public void run() {
                String kw = etSearch.getText().toString().trim().toLowerCase();
                listContainer.removeAllViews();
                int count = 0;
                for (final ProjectModel pm : knownProjects) {
                    if (!kw.isEmpty()
                            && !pm.name.toLowerCase().contains(kw)
                            && !pm.effectiveId().toLowerCase().contains(kw)) {
                        continue;
                    }
                    count++;
                    View row = LayoutInflater.from(MainActivity.this)
                            .inflate(R.layout.item_project_row, listContainer, false);
                    ImageView iv = row.findViewById(R.id.ivRowCover);
                    TextView tvTitle = row.findViewById(R.id.tvRowTitle);
                    TextView tvStatus = row.findViewById(R.id.tvRowStatus);
                    TextView tvMeta = row.findViewById(R.id.tvRowMeta);
                    TextView tvCurrent = row.findViewById(R.id.tvRowCurrent);

                    tvTitle.setText(pm.name);
                    tvStatus.setText(pm.getDisplayStatus());
                    GradientDrawable bg = new GradientDrawable();
                    bg.setCornerRadius(dp(9));
                    bg.setColor(pm.getStatusColor());
                    tvStatus.setBackground(bg);

                    String idText = pm.effectiveId().isEmpty() ? "点击进入" : ("ID: " + pm.effectiveId());
                    tvMeta.setText(idText + (pm.isWds() ? " · 微打赏" : ""));
                    boolean isCur = currentProject != null && currentProject.sameAs(pm);
                    tvCurrent.setVisibility(isCur ? View.VISIBLE : View.GONE);
                    ImageLoader.load(iv, pm.cover, R.drawable.ic_brand_badge);

                    row.setOnClickListener(new View.OnClickListener() {
                        @Override
                        public void onClick(View v) {
                            dialog.dismiss();
                            switchToProject(pm);
                        }
                    });
                    listContainer.addView(row);
                }
                tvEmpty.setVisibility(count == 0 ? View.VISIBLE : View.GONE);
            }
        };

        renderList.run();
        etSearch.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { renderList.run(); }
            @Override public void afterTextChanged(Editable s) {}
        });

        view.findViewById(R.id.btnPickerClose).setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { dialog.dismiss(); }
        });
        view.findViewById(R.id.btnPickerRefresh).setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                webManager.syncNow();
                webView.loadUrl(ModianRoutes.HOME_URL);
                dialog.dismiss();
                Toast.makeText(MainActivity.this, "正在刷新项目列表…", Toast.LENGTH_SHORT).show();
            }
        });
        view.findViewById(R.id.btnPickerNew).setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                dialog.dismiss();
                openRoute(ModianRoutes.ROUTE_INITIATE_NEW, "发起新项目");
            }
        });

        dialog.show();
    }

    private void switchToProject(ProjectModel target) {
        currentProject = target;
        // 若当前在项目子模块且目标项目也允许该模块，无缝保留所在子页面（如订单页切项目直达新项目订单）
        String subKey = activeChipKey;
        if (subKey == null || subKey.isEmpty() || !ModianRoutes.isMenuAllowed(target, subKey)) {
            subKey = "index";
            activeTab = Tab.OVERVIEW;
        }
        activeChipKey = subKey;
        workspaceView.setVisibility(View.GONE);
        chipScroll.setVisibility(View.VISIBLE);
        errorView.setVisibility(View.GONE);

        String url = ModianRoutes.buildProjectUrl(subKey, target);
        webManager.selectProject(target, url);
        updateTabHighlight();
        updateHeaderUi();
        rebuildChipsForTab(activeTab);
    }

    private void showDownloadsDialog() {
        final Dialog dialog = new Dialog(this, R.style.BottomSheetDialog);
        View view = LayoutInflater.from(this).inflate(R.layout.dialog_downloads, null);
        dialog.setContentView(view);
        Window w = dialog.getWindow();
        if (w != null) {
            w.setGravity(Gravity.BOTTOM);
            w.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT);
        }

        LinearLayout container = view.findViewById(R.id.dlListContainer);
        TextView tvEmpty = view.findViewById(R.id.tvDlEmpty);
        List<ProjectModel.DownloadRecord> history = downloadHelper.getHistory();
        if (history.isEmpty()) {
            tvEmpty.setVisibility(View.VISIBLE);
        } else {
            tvEmpty.setVisibility(View.GONE);
            SimpleDateFormat sdf = new SimpleDateFormat("MM-dd HH:mm", Locale.CHINA);
            for (final ProjectModel.DownloadRecord rec : history) {
                View row = LayoutInflater.from(this).inflate(R.layout.item_download_row, container, false);
                TextView name = row.findViewById(R.id.tvDlName);
                TextView meta = row.findViewById(R.id.tvDlMeta);
                name.setText(rec.fileName);
                meta.setText(AssetUtils.formatFileSize(rec.sizeBytes) + " · " + sdf.format(new Date(rec.timestamp)));
                row.findViewById(R.id.btnDlOpen).setOnClickListener(new View.OnClickListener() {
                    @Override public void onClick(View v) { downloadHelper.openFile(MainActivity.this, rec); }
                });
                row.findViewById(R.id.btnDlShare).setOnClickListener(new View.OnClickListener() {
                    @Override public void onClick(View v) { downloadHelper.shareFile(MainActivity.this, rec); }
                });
                container.addView(row);
            }
        }
        view.findViewById(R.id.btnDlClose).setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { dialog.dismiss(); }
        });
        dialog.show();
    }

    // ================= 多账号保存与一键切换弹窗 =================
    private void showAccountSwitcherDialog() {
        // 打开弹窗前顺手刷新保存当前在线账号会话
        if (!isLoginPage && lastState != null && lastState.loggedIn) {
            accountVault.captureCurrentSession(lastState, pendingAutofillAccountKey);
        }

        final Dialog dialog = new Dialog(this, R.style.BottomSheetDialog);
        View view = LayoutInflater.from(this).inflate(R.layout.dialog_account_switcher, null);
        dialog.setContentView(view);
        Window w = dialog.getWindow();
        if (w != null) {
            w.setGravity(Gravity.BOTTOM);
            w.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT);
        }

        final LinearLayout listContainer = view.findViewById(R.id.acctListContainer);
        final TextView tvEmpty = view.findViewById(R.id.tvAcctEmpty);

        final Runnable renderAccounts = new Runnable() {
            @Override
            public void run() {
                listContainer.removeAllViews();
                List<AccountVaultManager.SavedAccount> list = accountVault.listAccounts();
                if (list.isEmpty()) {
                    tvEmpty.setVisibility(View.VISIBLE);
                    return;
                }
                tvEmpty.setVisibility(View.GONE);
                String activeKey = accountVault.getActiveAccountKey();
                for (final AccountVaultManager.SavedAccount acc : list) {
                    View row = LayoutInflater.from(MainActivity.this)
                            .inflate(R.layout.item_account_row, listContainer, false);
                    TextView tvLetter = row.findViewById(R.id.tvAcctAvatarLetter);
                    ImageView ivAvatar = row.findViewById(R.id.ivAcctAvatar);
                    TextView tvTitle = row.findViewById(R.id.tvAcctTitle);
                    TextView tvSub = row.findViewById(R.id.tvAcctSub);
                    TextView tvCur = row.findViewById(R.id.tvAcctBadgeCurrent);

                    tvTitle.setText(acc.displayTitle());
                    tvSub.setText(acc.displaySubtitle());
                    tvLetter.setText(acc.avatarLetter());
                    if (acc.avatar != null && !acc.avatar.isEmpty()) {
                        ivAvatar.setVisibility(View.VISIBLE);
                        ImageLoader.load(ivAvatar, acc.avatar, R.drawable.ic_brand_badge);
                    } else {
                        ivAvatar.setVisibility(View.GONE);
                    }
                    boolean isCur = !isLoginPage && !activeKey.isEmpty() && activeKey.equals(acc.accountKey);
                    tvCur.setVisibility(isCur ? View.VISIBLE : View.GONE);

                    row.setOnClickListener(new View.OnClickListener() {
                        @Override
                        public void onClick(View v) {
                            dialog.dismiss();
                            switchToAccount(acc);
                        }
                    });
                    row.findViewById(R.id.btnAcctEdit).setOnClickListener(new View.OnClickListener() {
                        @Override
                        public void onClick(View v) {
                            showAccountEditDialog(acc, this_render(listContainer, tvEmpty));
                        }
                    });
                    row.findViewById(R.id.btnAcctDelete).setOnClickListener(new View.OnClickListener() {
                        @Override
                        public void onClick(View v) {
                            new AlertDialog.Builder(MainActivity.this)
                                    .setTitle("移除保存账号")
                                    .setMessage("确认移除「" + acc.displayTitle() + "」的本机保存记录？这不会影响摩点官方账号本身。")
                                    .setPositiveButton("移除", new DialogInterface.OnClickListener() {
                                        @Override
                                        public void onClick(DialogInterface d, int which) {
                                            accountVault.removeAccount(acc.accountKey);
                                            run();
                                        }
                                    })
                                    .setNegativeButton("取消", null)
                                    .show();
                        }
                    });
                    listContainer.addView(row);
                }
            }

            private Runnable this_render(LinearLayout lc, TextView te) {
                return this;
            }
        };

        renderAccounts.run();

        view.findViewById(R.id.btnAcctClose).setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { dialog.dismiss(); }
        });
        view.findViewById(R.id.btnAcctAddCred).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showAccountEditDialog(null, renderAccounts);
            }
        });
        view.findViewById(R.id.btnAcctLoginNew).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
                loginNewAccount();
            }
        });

        dialog.show();
    }

    private void showAccountEditDialog(final AccountVaultManager.SavedAccount existing,
                                       final Runnable onSaved) {
        View form = LayoutInflater.from(this).inflate(R.layout.dialog_account_edit, null);
        final EditText etRemark = form.findViewById(R.id.etAcctRemark);
        final EditText etPhone = form.findViewById(R.id.etAcctPhone);
        final EditText etPassword = form.findViewById(R.id.etAcctPassword);

        if (existing != null) {
            etRemark.setText(existing.remark);
            etPhone.setText(existing.phone);
            if (!existing.password.isEmpty()) {
                etPassword.setHint("已加密保存（留空则不修改）");
            }
        }

        new AlertDialog.Builder(this)
                .setTitle(existing == null ? "预存账号密码" : "编辑账号信息")
                .setView(form)
                .setPositiveButton("保存", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        String remark = etRemark.getText().toString().trim();
                        String phone = etPhone.getText().toString().trim();
                        String pwd = etPassword.getText().toString();
                        if (phone.isEmpty() && (existing == null || existing.userId.isEmpty())) {
                            Toast.makeText(MainActivity.this, "请输入手机号或登录账号", Toast.LENGTH_SHORT).show();
                            return;
                        }
                        accountVault.upsertCredentialAccount(
                                existing != null ? existing.accountKey : "",
                                remark,
                                phone,
                                pwd
                        );
                        Toast.makeText(MainActivity.this, "已加密保存到本机", Toast.LENGTH_SHORT).show();
                        if (onSaved != null) onSaved.run();
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void switchToAccount(AccountVaultManager.SavedAccount target) {
        if (target == null) return;
        // 先归档当前在线会话，防止原账号 Cookie 丢失
        if (!isLoginPage && lastState != null && lastState.loggedIn) {
            accountVault.captureCurrentSession(lastState, pendingAutofillAccountKey);
        }

        knownProjects.clear();
        currentProject = null;
        lastState = new ProjectModel.SyncState();
        workspaceView.setVisibility(View.GONE);
        errorView.setVisibility(View.GONE);
        activeTab = Tab.OVERVIEW;
        activeChipKey = "index";
        updateTabHighlight();

        if (target.hasSession()) {
            accountVault.setActiveAccountKey(target.accountKey);
            pendingAutofillAccountKey = (target.hasCredentials() || !target.phone.isEmpty())
                    ? target.accountKey : null;
            webManager.restoreSessionAndLoad(target, ModianRoutes.HOME_URL);
            Toast.makeText(this, "正在切换至：" + target.displayTitle(), Toast.LENGTH_SHORT).show();
        } else {
            pendingAutofillAccountKey = target.accountKey;
            webManager.clearCookiesAndLoadUrl(ModianRoutes.LOGIN_URL);
            Toast.makeText(this, "正在打开登录页并预填：" + target.displayTitle(), Toast.LENGTH_SHORT).show();
        }
    }

    private void loginNewAccount() {
        if (!isLoginPage && lastState != null && lastState.loggedIn) {
            accountVault.captureCurrentSession(lastState, pendingAutofillAccountKey);
        }
        knownProjects.clear();
        currentProject = null;
        lastState = new ProjectModel.SyncState();
        pendingAutofillAccountKey = null;
        workspaceView.setVisibility(View.GONE);
        errorView.setVisibility(View.GONE);
        activeTab = Tab.OVERVIEW;
        updateTabHighlight();
        webManager.clearCookiesAndLoadUrl(ModianRoutes.LOGIN_URL);
        Toast.makeText(this, "原账号已保留在切换列表中，请登录新账号", Toast.LENGTH_SHORT).show();
    }

    private void showAboutDialog() {
        String ver = updateChecker.getCurrentVersion(this);
        String msg = "当前版本：v" + ver
                + "\n开源协议：MIT License"
                + "\nGitHub仓库：" + AppUpdateChecker.GITHUB_REPO_URL
                + "\n\n【非官方与免责声明】\n"
                + "本应用为独立的第三方创作者辅助浏览器（Unofficial），与摩点官方无任何隶属、授权或合作关系；「摩点」名称及相关商标权利归其原权利人所有。\n\n"
                + "应用仅提供移动端排版适配、多账号本机加密会话管理、导出/上传增强与客服三视图优化，绝不自动修改或上传任何后台资料与账号凭据。";
        new AlertDialog.Builder(this)
                .setTitle("关于 摩点·听枫商家版")
                .setMessage(msg)
                .setPositiveButton("打开GitHub仓库", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        openInExternalBrowser(AppUpdateChecker.GITHUB_REPO_URL);
                    }
                })
                .setNeutralButton("检查更新", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        updateChecker.checkForUpdates(MainActivity.this, true);
                    }
                })
                .setNegativeButton("关闭", null)
                .show();
    }

    private void showMoreMenu(View anchor) {
        PopupMenu pm = new PopupMenu(this, anchor);
        pm.getMenu().add(0, 6, 0, "多账号管理与切换");
        pm.getMenu().add(0, 1, 1, "导出与下载文件");
        pm.getMenu().add(0, 7, 2, "检查版本更新");
        pm.getMenu().add(0, 2, 3, "复制当前页面链接");
        pm.getMenu().add(0, 3, 4, "在系统浏览器中打开");
        pm.getMenu().add(0, 4, 5, "清理网页缓存");
        pm.getMenu().add(0, 8, 6, "关于与免责声明");
        pm.getMenu().add(0, 5, 7, "退出当前账号");
        pm.setOnMenuItemClickListener(new PopupMenu.OnMenuItemClickListener() {
            @Override
            public boolean onMenuItemClick(MenuItem item) {
                switch (item.getItemId()) {
                    case 6: showAccountSwitcherDialog(); break;
                    case 1: showDownloadsDialog(); break;
                    case 7: updateChecker.checkForUpdates(MainActivity.this, true); break;
                    case 2: handleToolAction("copy_url"); break;
                    case 3: handleToolAction("open_ext"); break;
                    case 4: handleToolAction("clear_cache"); break;
                    case 8: showAboutDialog(); break;
                    case 5: confirmLogout(); break;
                    default: break;
                }
                return true;
            }
        });
        pm.show();
    }

    private void confirmLogout() {
        new AlertDialog.Builder(this)
                .setTitle("退出当前账号")
                .setMessage("这将清除当前登录Cookie并返回登录页（本机已保存的账号密码备注仍保留，可在右上角切换账号找回），不会影响后台任何项目资料。")
                .setPositiveButton("退出登录", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        String activeKey = accountVault.getActiveAccountKey();
                        if (!activeKey.isEmpty()) {
                            accountVault.clearAccountSession(activeKey);
                        }
                        knownProjects.clear();
                        currentProject = null;
                        lastState = new ProjectModel.SyncState();
                        pendingAutofillAccountKey = null;
                        workspaceView.setVisibility(View.GONE);
                        errorView.setVisibility(View.GONE);
                        activeTab = Tab.OVERVIEW;
                        updateTabHighlight();
                        webManager.clearCookiesAndRelogin();
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void openInExternalBrowser(String url) {
        if (url == null || url.isEmpty()) return;
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "无法打开外部应用处理此链接", Toast.LENGTH_SHORT).show();
        }
    }

    // ================= ModianJsBridge.Listener =================
    @Override
    public void onStateSync(ProjectModel.SyncState state) {
        this.lastState = state;
        if (state.projects != null && !state.projects.isEmpty()) {
            this.knownProjects = state.projects;
        }
        if (state.currentProject != null && !state.currentProject.effectiveId().isEmpty()) {
            this.currentProject = state.currentProject;
        } else if (!state.currentProjectId.isEmpty()) {
            for (ProjectModel pm : knownProjects) {
                if (state.currentProjectId.equals(pm.id) || state.currentProjectId.equals(pm.tempId)) {
                    this.currentProject = pm;
                    break;
                }
            }
        } else if (this.currentProject == null && !knownProjects.isEmpty()) {
            this.currentProject = knownProjects.get(0);
        }

        if (!state.url.isEmpty()) {
            this.lastUrl = state.url;
            ModianRoutes.UrlKind kind = ModianRoutes.classifyUrl(state.url);
            this.isLoginPage = (kind == ModianRoutes.UrlKind.LOGIN_PAGE);
            this.isSubsitePage = (kind == ModianRoutes.UrlKind.MODIAN_SUBSITE);
            this.isServicePage = ModianRoutes.isCustomerServiceUrl(state.url);
            inferTabFromUrl(state.url);
        }

        // 登录状态下自动保存/更新当前账号加密会话快照
        if (state.loggedIn && !isLoginPage) {
            AccountVaultManager.SavedAccount saved = accountVault.captureCurrentSession(state, pendingAutofillAccountKey);
            if (saved != null && pendingAutofillAccountKey != null) {
                pendingAutofillAccountKey = null;
            }
        }

        updateHeaderUi();
        updateTabHighlight();
        if (activeTab == Tab.WORKSPACE) {
            rebuildWorkspace();
        } else if (!isLoginPage) {
            rebuildChipsForTab(activeTab);
        }
    }

    @Override
    public void onFileSaved(ProjectModel.DownloadRecord record) {
        this.lastSavedRecord = record;
        tvDownloadBannerName.setText("已保存: " + record.fileName + " (" + AssetUtils.formatFileSize(record.sizeBytes) + ")");
        downloadBanner.setVisibility(View.VISIBLE);
        mainHandler.removeCallbacks(hideBannerRunnable);
        mainHandler.postDelayed(hideBannerRunnable, 8000);
        if (activeTab == Tab.WORKSPACE) {
            wsStatDownloads.setText("下载: " + downloadHelper.getHistory().size() + "个");
        }
    }

    @Override
    public void onFileError(String error) {
        Toast.makeText(this, "导出失败: " + error, Toast.LENGTH_LONG).show();
    }

    // ================= ModianWebViewManager.Callbacks =================
    @Override
    public void onPageStarted(String url) {
        this.lastUrl = url;
        ModianRoutes.UrlKind kind = ModianRoutes.classifyUrl(url);
        this.isLoginPage = (kind == ModianRoutes.UrlKind.LOGIN_PAGE);
        this.isSubsitePage = (kind == ModianRoutes.UrlKind.MODIAN_SUBSITE);
        this.isServicePage = ModianRoutes.isCustomerServiceUrl(url);
        errorView.setVisibility(View.GONE);
        updateHeaderUi();
    }

    @Override
    public void onPageFinished(String url, ModianRoutes.UrlKind kind) {
        this.lastUrl = url;
        this.isLoginPage = (kind == ModianRoutes.UrlKind.LOGIN_PAGE);
        this.isSubsitePage = (kind == ModianRoutes.UrlKind.MODIAN_SUBSITE);
        this.isServicePage = ModianRoutes.isCustomerServiceUrl(url);
        progressBar.setVisibility(View.GONE);
        inferTabFromUrl(url);

        if (isLoginPage && pendingAutofillAccountKey != null) {
            final AccountVaultManager.SavedAccount acc = accountVault.findByKey(pendingAutofillAccountKey);
            if (acc != null && (!acc.phone.isEmpty() || !acc.password.isEmpty())) {
                mainHandler.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        if (webManager != null && isLoginPage) {
                            webManager.fillLoginCredentials(acc.phone, acc.password);
                        }
                    }
                }, 420);
            }
        } else if (!isLoginPage && lastState != null && lastState.loggedIn) {
            accountVault.captureCurrentSession(lastState, pendingAutofillAccountKey);
        }

        updateHeaderUi();
        updateTabHighlight();
        if (!isLoginPage && activeTab != Tab.WORKSPACE) {
            rebuildChipsForTab(activeTab);
        }
    }

    @Override
    public void onProgressChanged(int progress) {
        if (progress >= 100) {
            progressBar.setVisibility(View.GONE);
        } else {
            progressBar.setVisibility(View.VISIBLE);
            progressBar.setProgress(progress);
        }
    }

    @Override
    public void onLoadError(String url, String description) {
        progressBar.setVisibility(View.GONE);
        tvErrorDetail.setText(description + "\n请检查手机网络后重试");
        errorView.setVisibility(View.VISIBLE);
    }

    @Override
    public void onRequestFileChooser(Intent chooserIntent, ValueCallback<Uri[]> callback) {
        if (pendingFileCallback != null) {
            pendingFileCallback.onReceiveValue(null);
            pendingFileCallback = null;
        }
        pendingFileCallback = callback;
        try {
            startActivityForResult(chooserIntent, REQ_FILE_CHOOSER);
        } catch (Exception e) {
            pendingFileCallback.onReceiveValue(null);
            pendingFileCallback = null;
            Toast.makeText(this, "无法打开文件选择器", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public void onExternalUrl(String url) {
        openInExternalBrowser(url);
    }

    @Override
    public void onHttpDownloadStarted(String url) {
        Toast.makeText(this, "正在后台下载文件…", Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    results = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        results[i] = clip.getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            if (pendingFileCallback != null) {
                pendingFileCallback.onReceiveValue(results);
                pendingFileCallback = null;
            }
        } else if (requestCode == AppUpdateChecker.REQ_INSTALL_UNKNOWN_APP) {
            if (updateChecker != null) {
                updateChecker.resumePendingInstall(this);
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (activeTab == Tab.WORKSPACE) {
            selectTab(Tab.OVERVIEW, false);
            return;
        }
        if (errorView.getVisibility() == View.VISIBLE) {
            errorView.setVisibility(View.GONE);
            return;
        }
        if (webManager != null && isServicePage && !isLoginPage) {
            webManager.handleWebBack(new ValueCallback<Boolean>() {
                @Override
                public void onReceiveValue(Boolean handled) {
                    if (Boolean.TRUE.equals(handled)) {
                        return;
                    }
                    performDefaultBack();
                }
            });
            return;
        }
        performDefaultBack();
    }

    private void performDefaultBack() {
        if (webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPressMs < 2000L) {
            MainActivity.super.onBackPressed();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, R.string.exit_confirm, Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webManager != null) {
            webManager.flushCookies();
            if (!isLoginPage && lastState != null && lastState.loggedIn && accountVault != null) {
                accountVault.captureCurrentSession(lastState, pendingAutofillAccountKey);
            }
        }
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        if (pendingFileCallback != null) {
            pendingFileCallback.onReceiveValue(null);
            pendingFileCallback = null;
        }
        if (webManager != null) {
            webManager.destroy();
            webManager = null;
        }
        super.onDestroy();
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
