package com.moathmubarak.aghrabbasahbab;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * تطبيق أندرويد الرسمي المحصّن لمنصة «أغراب بس أحباب» v4.4
 * مربوط لحظياً بلوحة التحكم + وضع الصيانة + نظام التحديثات (إجباري/اختياري)
 * جميع الحقوق محفوظة © 2026 — برمجة وتطوير معاذ مبارك
 */
public class MainActivity extends Activity {

    private static final String APP_URL = "https://aghrab-bas-ahbab.onrender.com/";
    private static final String STATUS_API_URL = "https://aghrab-bas-ahbab.onrender.com/api/app-status";
    private static final String ALLOWED_HOST = "aghrab-bas-ahbab.onrender.com";
    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_AUDIO_PERMISSION = 1002;

    private WebView webView;
    private LinearLayout splashOverlay;
    private LinearLayout errorOverlay;
    private LinearLayout maintenanceOverlay;
    private TextView maintenanceMsgView;
    private LinearLayout updateOverlay;
    private TextView updateTitleView;
    private TextView updateSubView;
    private TextView updateMsgView;
    private Button updateDownloadBtn;
    private Button updateLaterBtn;

    private ValueCallback<Uri[]> filePathCallback;
    private PermissionRequest pendingWebPermission;
    private long lastBackPressMs = 0L;
    private long lastStatusCheckMs = 0L;
    private int currentVersionCode = 16;
    private String currentVersionName = "7.0";
    private String pendingUpdateUrl = "https://aghrab-bas-ahbab.onrender.com/downloads/aghrab-bas-ahbab.apk";
    private boolean updateDismissedThisSession = false;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 1. حماية ضد التصوير وتسجيل الشاشة وكشف المعاينة في التطبيقات الأخيرة (FLAG_SECURE)
        getWindow().setFlags(
                WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE
        );

        // 2. منع فحص وتصحيح طبقات WebView عبر Chrome DevTools أو ADB
        WebView.setWebContentsDebuggingEnabled(false);

        // 3. فحص سلامة الحزمة ومنع تشغيل نسخ معدّلة أو مقلّدة (Anti-Tamper / Anti-Repackaging)
        boolean isTampered = !"com.moathmubarak.aghrabbasahbab".equals(getPackageName())
                || ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        if (isTampered) {
            Toast.makeText(this, "نسخة غير رسمية من التطبيق", Toast.LENGTH_LONG).show();
            finish();
            return;
        }

        readOwnVersionInfo();

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#090D18"));
        // 4. حماية ضد هجمات الطبقات الوهمية العائمة (Anti-Overlay / Tapjacking)
        root.setFilterTouchesWhenObscured(true);

        // 5. WebView الرئيسي المحصّن
        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#090D18"));
        webView.setFilterTouchesWhenObscured(true);
        // السماح بالضغط المطوّل داخل حقول الكتابة فقط (للنسخ واللصق)، ومنعه على الشعار والصور
        webView.setOnLongClickListener(v -> {
            WebView.HitTestResult hit = webView.getHitTestResult();
            return hit == null || hit.getType() != WebView.HitTestResult.EDIT_TEXT_TYPE;
        });
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(false);
        settings.setAllowFileAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setAllowContentAccess(true);
        settings.setSaveFormData(false);
        settings.setGeolocationEnabled(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        // تعريف التطبيق في User-Agent لتمكين لوحة التحكم من حساب متصلي التطبيق مقابل الويب بدقة
        String baseUa = settings.getUserAgentString();
        settings.setUserAgentString((baseUa != null ? baseUa : "") + " AghrabAndroidApp/" + currentVersionName);

        // جسر آمن ومحدود الصلاحيات للربط اللحظي بالصيانة والتحديثات من لوحة التحكم
        webView.addJavascriptInterface(new AghrabNativeBridge(), "AghrabNative");

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri != null ? uri.getHost() : "";
                if (host != null && host.equalsIgnoreCase(ALLOWED_HOST)) {
                    String path = uri.getPath();
                    if (path != null && path.endsWith(".apk")) {
                        openExternalUrl(uri.toString());
                        return true;
                    }
                    return false;
                }
                if (uri != null && ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))) {
                    openExternalUrl(uri.toString());
                    return true;
                }
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (splashOverlay != null) {
                    splashOverlay.setVisibility(View.GONE);
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame()) {
                    showErrorScreen();
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            // دعم رفع الصور والملفات الصوتية من معرض الهاتف
            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams params
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;

                try {
                    Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    String[] acceptTypes = params.getAcceptTypes();
                    if (acceptTypes != null && acceptTypes.length > 0 && acceptTypes[0] != null && !acceptTypes[0].isEmpty()) {
                        if (acceptTypes[0].startsWith("image/")) {
                            intent.setType("image/*");
                        } else if (acceptTypes[0].startsWith("audio/")) {
                            intent.setType("audio/*");
                        } else {
                            intent.setType("*/*");
                        }
                    } else {
                        intent.setType("*/*");
                    }
                    startActivityForResult(Intent.createChooser(intent, "اختر ملفاً"), REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }

            // دعم أذونات الكاميرا والميكروفون لدردشة الفيديو WebRTC والتسجيل الصوتي
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    Uri origin = request.getOrigin();
                    if (origin == null || !ALLOWED_HOST.equalsIgnoreCase(origin.getHost())) {
                        request.deny();
                        return;
                    }
                    String[] resources = request.getResources();
                    List<String> needed = new ArrayList<>();
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && resources != null) {
                        for (String res : resources) {
                            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) &&
                                    checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                                needed.add(Manifest.permission.CAMERA);
                            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) &&
                                    checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                                needed.add(Manifest.permission.RECORD_AUDIO);
                            }
                        }
                    }
                    if (!needed.isEmpty()) {
                        pendingWebPermission = request;
                        requestPermissions(needed.toArray(new String[0]), REQ_AUDIO_PERMISSION);
                    } else {
                        request.grant(resources);
                    }
                });
            }
        });

        splashOverlay = buildSplashOverlay();
        errorOverlay = buildErrorOverlay();
        maintenanceOverlay = buildMaintenanceOverlay();
        updateOverlay = buildUpdateOverlay();

        root.addView(webView);
        root.addView(splashOverlay);
        root.addView(errorOverlay);
        root.addView(maintenanceOverlay);
        root.addView(updateOverlay);
        setContentView(root);

        webView.loadUrl(APP_URL);
        checkServerStatusAsync(true);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (System.currentTimeMillis() - lastStatusCheckMs > 30000L) {
            checkServerStatusAsync(false);
        }
    }

    private void readOwnVersionInfo() {
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            if (info != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    currentVersionCode = (int) info.getLongVersionCode();
                } else {
                    @SuppressWarnings("deprecation")
                    int legacyCode = info.versionCode;
                    currentVersionCode = legacyCode;
                }
                if (info.versionName != null && !info.versionName.isEmpty()) {
                    currentVersionName = info.versionName;
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void checkServerStatusAsync(boolean forceCheck) {
        lastStatusCheckMs = System.currentTimeMillis();
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(STATUS_API_URL);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);
                conn.setUseCaches(false);
                conn.setRequestProperty("Cache-Control", "no-cache");
                conn.setRequestProperty("User-Agent", "AghrabAndroidApp/" + currentVersionName + " (Android)");

                if (conn.getResponseCode() == 200) {
                    BufferedReader reader = new BufferedReader(
                            new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
                    );
                    StringBuilder sb = new StringBuilder();
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line);
                    }
                    reader.close();

                    JSONObject rootJson = new JSONObject(sb.toString());
                    JSONObject maint = rootJson.optJSONObject("maintenance");
                    if (maint != null) {
                        boolean enabled = maint.optBoolean("enabled", false);
                        String msg = maint.optString("message", "المنصة قيد التطوير والصيانة حالياً.");
                        applyNativeMaintenance(enabled, msg);
                    }

                    JSONObject appUpdate = rootJson.optJSONObject("appUpdate");
                    if (appUpdate != null) {
                        if (forceCheck) {
                            updateDismissedThisSession = false;
                        }
                        applyNativeAppUpdate(appUpdate);
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        }).start();
    }

    private void applyNativeMaintenance(boolean enabled, String message) {
        runOnUiThread(() -> {
            if (maintenanceMsgView != null && message != null && !message.isEmpty()) {
                maintenanceMsgView.setText(message);
            }
            if (maintenanceOverlay != null) {
                maintenanceOverlay.setVisibility(enabled ? View.VISIBLE : View.GONE);
            }
            if (enabled && splashOverlay != null) {
                splashOverlay.setVisibility(View.GONE);
            }
        });
    }

    private void applyNativeAppUpdate(JSONObject appUpdate) {
        if (appUpdate == null) return;
        int latestCode = appUpdate.optInt("latestVersionCode", currentVersionCode);
        int minCode = appUpdate.optInt("minVersionCode", 1);
        boolean forceFlag = appUpdate.optBoolean("forceUpdate", false);
        String latestVer = appUpdate.optString("latestVersion", currentVersionName);
        String msg = appUpdate.optString("message", "يتوفر إصدار جديد بتحسينات مهمة في الأداء والأمان.");
        String dlUrl = appUpdate.optString("downloadUrl", pendingUpdateUrl);

        if (latestCode <= currentVersionCode) {
            runOnUiThread(() -> {
                if (updateOverlay != null) updateOverlay.setVisibility(View.GONE);
            });
            return;
        }

        boolean mandatory = forceFlag || (currentVersionCode < minCode);
        if (!mandatory && updateDismissedThisSession) {
            return;
        }

        if (dlUrl != null && dlUrl.startsWith("https://")) {
            pendingUpdateUrl = dlUrl;
        }

        runOnUiThread(() -> {
            if (updateTitleView != null) {
                updateTitleView.setText(mandatory ? "⚡ تحديث إجباري جديد (v" + latestVer + ")" : "🚀 تحديث جديد متاح (v" + latestVer + ")");
            }
            if (updateSubView != null) {
                updateSubView.setText("إصدارك الحالي: v" + currentVersionName + "  ←  الإصدار الأحدث: v" + latestVer);
            }
            if (updateMsgView != null) {
                updateMsgView.setText(msg);
            }
            if (updateLaterBtn != null) {
                updateLaterBtn.setVisibility(mandatory ? View.GONE : View.VISIBLE);
            }
            if (updateOverlay != null) {
                updateOverlay.setVisibility(View.VISIBLE);
            }
        });
    }

    private void openExternalUrl(String url) {
        if (url == null || (!url.startsWith("https://") && !url.startsWith("http://"))) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception ignored) {
        }
    }

    private class AghrabNativeBridge {
        @JavascriptInterface
        public void onMaintenanceChanged(boolean enabled, String message) {
            applyNativeMaintenance(enabled, message);
        }

        @JavascriptInterface
        public void onAppUpdatePolicy(String jsonStr) {
            if (jsonStr == null || jsonStr.isEmpty()) return;
            try {
                JSONObject obj = new JSONObject(jsonStr);
                updateDismissedThisSession = false;
                applyNativeAppUpdate(obj);
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void copyToClipboard(String text) {
            if (text == null || text.isEmpty()) return;
            runOnUiThread(() -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) {
                        cm.setPrimaryClip(ClipData.newPlainText("AghrabInvite", text));
                    }
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void shareLink(String title, String url) {
            if (url == null || url.isEmpty()) return;
            runOnUiThread(() -> {
                try {
                    Intent sendIntent = new Intent(Intent.ACTION_SEND);
                    sendIntent.setType("text/plain");
                    String body = (title != null && !title.isEmpty()) ? (title + "\n" + url) : url;
                    sendIntent.putExtra(Intent.EXTRA_TEXT, body);
                    startActivity(Intent.createChooser(sendIntent, "مشاركة رابط الدعوة"));
                } catch (Exception ignored) {
                }
            });
        }
    }

    private LinearLayout buildSplashOverlay() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#090D18"));
        box.setPadding(48, 48, 48, 48);

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.ic_launcher);
        LinearLayout.LayoutParams lpLogo = new LinearLayout.LayoutParams(240, 240);
        lpLogo.bottomMargin = 32;
        logo.setLayoutParams(lpLogo);

        TextView title = new TextView(this);
        title.setText("أغراب بس أحباب");
        title.setTextColor(Color.WHITE);
        title.setTextSize(24f);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);

        TextView sub = new TextView(this);
        sub.setText("جاري الاتصال الآمن بالمنصة...");
        sub.setTextColor(Color.parseColor("#94A3B8"));
        sub.setTextSize(14f);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, 12, 0, 32);

        ProgressBar spinner = new ProgressBar(this);

        TextView credit = new TextView(this);
        credit.setText("برمجة وتطوير معاذ مبارك • v" + currentVersionName);
        credit.setTextColor(Color.parseColor("#64748B"));
        credit.setTextSize(12f);
        credit.setGravity(Gravity.CENTER);
        credit.setPadding(0, 48, 0, 0);

        box.addView(logo);
        box.addView(title);
        box.addView(sub);
        box.addView(spinner);
        box.addView(credit);
        return box;
    }

    private LinearLayout buildErrorOverlay() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#090D18"));
        box.setPadding(64, 64, 64, 64);
        box.setVisibility(View.GONE);

        TextView title = new TextView(this);
        title.setText("تعذر الاتصال بالمنصة");
        title.setTextColor(Color.WHITE);
        title.setTextSize(20f);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);

        TextView desc = new TextView(this);
        desc.setText("تأكد من اتصالك بالإنترنت أو انتظر لحظات لاستيقاظ الخادم ثم اضغط إعادة المحاولة.");
        desc.setTextColor(Color.parseColor("#94A3B8"));
        desc.setTextSize(14f);
        desc.setGravity(Gravity.CENTER);
        desc.setPadding(0, 16, 0, 36);

        Button retryBtn = new Button(this);
        retryBtn.setText("إعادة المحاولة 🔄");
        retryBtn.setTextColor(Color.WHITE);
        retryBtn.setBackgroundColor(Color.parseColor("#4F46E5"));
        retryBtn.setPadding(48, 24, 48, 24);
        retryBtn.setOnClickListener(v -> {
            errorOverlay.setVisibility(View.GONE);
            splashOverlay.setVisibility(View.VISIBLE);
            webView.loadUrl(APP_URL);
            checkServerStatusAsync(true);
        });

        box.addView(title);
        box.addView(desc);
        box.addView(retryBtn);
        return box;
    }

    private LinearLayout buildMaintenanceOverlay() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#F2090D18"));
        box.setPadding(64, 64, 64, 64);
        box.setVisibility(View.GONE);
        box.setClickable(true);

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.ic_launcher);
        LinearLayout.LayoutParams lpLogo = new LinearLayout.LayoutParams(190, 190);
        lpLogo.bottomMargin = 28;
        logo.setLayoutParams(lpLogo);

        TextView badge = new TextView(this);
        badge.setText("🚧 وضع الصيانة مفعّل");
        badge.setTextColor(Color.parseColor("#FDE68A"));
        badge.setTextSize(15f);
        badge.setTypeface(Typeface.DEFAULT_BOLD);
        badge.setGravity(Gravity.CENTER);

        TextView title = new TextView(this);
        title.setText("المنصة قيد التطوير والصيانة حالياً");
        title.setTextColor(Color.WHITE);
        title.setTextSize(20f);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, 14, 0, 12);

        maintenanceMsgView = new TextView(this);
        maintenanceMsgView.setText("نعمل حالياً على تحديث المنصة لتقديم تجربة أفضل. نعود خلال دقائق!");
        maintenanceMsgView.setTextColor(Color.parseColor("#CBD5E1"));
        maintenanceMsgView.setTextSize(15f);
        maintenanceMsgView.setGravity(Gravity.CENTER);
        maintenanceMsgView.setPadding(0, 8, 0, 36);

        Button checkBtn = new Button(this);
        checkBtn.setText("🔄 التحقق من عودة المنصة");
        checkBtn.setTextColor(Color.WHITE);
        checkBtn.setBackgroundColor(Color.parseColor("#4F46E5"));
        checkBtn.setPadding(52, 26, 52, 26);
        checkBtn.setOnClickListener(v -> {
            Toast.makeText(this, "جاري فحص حالة الخادم...", Toast.LENGTH_SHORT).show();
            checkServerStatusAsync(true);
        });

        TextView credit = new TextView(this);
        credit.setText("برمجة وتطوير معاذ مبارك");
        credit.setTextColor(Color.parseColor("#64748B"));
        credit.setTextSize(12f);
        credit.setGravity(Gravity.CENTER);
        credit.setPadding(0, 40, 0, 0);

        box.addView(logo);
        box.addView(badge);
        box.addView(title);
        box.addView(maintenanceMsgView);
        box.addView(checkBtn);
        box.addView(credit);
        return box;
    }

    private LinearLayout buildUpdateOverlay() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#F5090D18"));
        box.setPadding(64, 64, 64, 64);
        box.setVisibility(View.GONE);
        box.setClickable(true);

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.ic_launcher);
        LinearLayout.LayoutParams lpLogo = new LinearLayout.LayoutParams(180, 180);
        lpLogo.bottomMargin = 24;
        logo.setLayoutParams(lpLogo);

        updateTitleView = new TextView(this);
        updateTitleView.setText("🚀 تحديث جديد متاح");
        updateTitleView.setTextColor(Color.parseColor("#22D3EE"));
        updateTitleView.setTextSize(20f);
        updateTitleView.setTypeface(Typeface.DEFAULT_BOLD);
        updateTitleView.setGravity(Gravity.CENTER);

        updateSubView = new TextView(this);
        updateSubView.setText("");
        updateSubView.setTextColor(Color.parseColor("#94A3B8"));
        updateSubView.setTextSize(13f);
        updateSubView.setGravity(Gravity.CENTER);
        updateSubView.setPadding(0, 10, 0, 16);

        updateMsgView = new TextView(this);
        updateMsgView.setText("تحديث جديد متاح لتطبيق أغراب بس أحباب.");
        updateMsgView.setTextColor(Color.WHITE);
        updateMsgView.setTextSize(15f);
        updateMsgView.setGravity(Gravity.CENTER);
        updateMsgView.setPadding(0, 8, 0, 36);

        updateDownloadBtn = new Button(this);
        updateDownloadBtn.setText("⬇️ تحميل التحديث الآن (APK)");
        updateDownloadBtn.setTextColor(Color.WHITE);
        updateDownloadBtn.setBackgroundColor(Color.parseColor("#0EA5E9"));
        updateDownloadBtn.setPadding(52, 26, 52, 26);
        updateDownloadBtn.setOnClickListener(v -> openExternalUrl(pendingUpdateUrl));

        updateLaterBtn = new Button(this);
        updateLaterBtn.setText("لاحقاً");
        updateLaterBtn.setTextColor(Color.parseColor("#CBD5E1"));
        updateLaterBtn.setBackgroundColor(Color.parseColor("#1E293B"));
        LinearLayout.LayoutParams lpLater = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        lpLater.topMargin = 20;
        updateLaterBtn.setLayoutParams(lpLater);
        updateLaterBtn.setPadding(56, 20, 56, 20);
        updateLaterBtn.setOnClickListener(v -> {
            updateDismissedThisSession = true;
            updateOverlay.setVisibility(View.GONE);
        });

        box.addView(logo);
        box.addView(updateTitleView);
        box.addView(updateSubView);
        box.addView(updateMsgView);
        box.addView(updateDownloadBtn);
        box.addView(updateLaterBtn);
        return box;
    }

    private void showErrorScreen() {
        runOnUiThread(() -> {
            if (splashOverlay != null) splashOverlay.setVisibility(View.GONE);
            if (errorOverlay != null) errorOverlay.setVisibility(View.VISIBLE);
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER && filePathCallback != null) {
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                Uri dataUri = data.getData();
                if (dataUri != null) {
                    results = new Uri[]{dataUri};
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_AUDIO_PERMISSION && pendingWebPermission != null) {
            boolean allGranted = grantResults.length > 0;
            for (int r : grantResults) {
                if (r != PackageManager.PERMISSION_GRANTED) {
                    allGranted = false;
                    break;
                }
            }
            if (allGranted) {
                pendingWebPermission.grant(pendingWebPermission.getResources());
            } else {
                pendingWebPermission.deny();
                Toast.makeText(this, "يرجى منح إذن الكاميرا والميكروفون لاستخدام الفيديو والصوت", Toast.LENGTH_SHORT).show();
            }
            pendingWebPermission = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPressMs < 2000) {
            super.onBackPressed();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, "اضغط رجوع مرة أخرى للخروج من أغراب بس أحباب", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            try {
                webView.evaluateJavascript("window.__aghrabDisconnect && window.__aghrabDisconnect();", null);
                webView.loadUrl("about:blank");
            } catch (Exception ignored) {
            }
            webView.clearHistory();
            webView.clearCache(true);
            webView.destroy();
        }
        super.onDestroy();
    }
}
