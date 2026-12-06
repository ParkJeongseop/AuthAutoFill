package com.parkjeongseop.authautofill.samsung;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * 확장 팝업 화면(popup.html)을 그대로 띄우는 설정 화면.
 * 팝업 스크립트가 쓰는 확장 API(i18n, storage.sync)는 bridgeScript()가 흉내 내고,
 * 저장소는 확장과 공유하는 SettingsStore로 연결한다. (Safari 앱의 ViewController.swift와 같은 구조)
 */
public class SettingsActivity extends Activity {

    private static final String TAG = "SettingsActivity";

    /** 웹뷰 안에서만 쓰는 가상 주소. 요청은 모두 앱의 assets/ext(확장 파일)에서 꺼내 준다. */
    private static final String HOST = "app.invalid";
    private static final String PAGE = "https://" + HOST + "/popup.html";
    private static final String ASSET_DIRECTORY = "ext";

    /** 밖으로 나가는 요청은 사이트 목록의 아이콘(script.js의 favicon)만 허용한다. */
    private static final String FAVICON_HOST = "www.google.com";
    private static final String FAVICON_PATH = "/s2/favicons";

    private WebView webView;
    private boolean loaded;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(false);
        webView.setBackgroundColor(getColor(R.color.window_background));
        webView.addJavascriptInterface(new NativeBridge(), "AuthAutofillNative");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return serve(request.getUrl());
            }

            /** 앱 안의 화면만 연다. */
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !HOST.equals(request.getUrl().getHost());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                loaded = true;
            }
        });

        // 시스템 바(상태 표시줄, 내비게이션 바)와 키보드에 가리지 않게 한다.
        // Android 15부터는 앱 화면이 시스템 바 밑까지 깔리므로(edge-to-edge) 그만큼 안쪽으로 들인다.
        FrameLayout root = new FrameLayout(this);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        } else {
            root.setFitsSystemWindows(true);
        }
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);

        // 밝은 테마에서는 내비게이션 바 아이콘을 어둡게 한다. (상태 표시줄은 테마의 windowLightStatusBar)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && getResources().getBoolean(R.bool.light_system_bars)) {
            View decor = getWindow().getDecorView();
            decor.setSystemUiVisibility(decor.getSystemUiVisibility() | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }

        webView.loadUrl(PAGE);
    }

    @Override
    protected void onResume() {
        super.onResume();
        // 그 사이 확장에서 바뀐 설정(허용한 사이트 등)을 화면에 반영한다.
        if (loaded) {
            webView.evaluateJavascript("typeof refreshFromStore === 'function' && refreshFromStore()", null);
        }
    }

    @Override
    protected void onDestroy() {
        webView.destroy();
        super.onDestroy();
    }

    // ----- 팝업 화면 연결 -----

    /**
     * 가상 주소로 온 요청을 assets/ext의 파일로 답한다. popup.html에는 bridgeScript()를 끼워 넣는다.
     * 그 밖의 주소는 막는다.
     */
    private WebResourceResponse serve(Uri url) {
        String path = url.getPath();
        if (FAVICON_HOST.equals(url.getHost()) && FAVICON_PATH.equals(path) && "https".equals(url.getScheme())) {
            return null; // 웹뷰가 직접 가져온다
        }
        if (!HOST.equals(url.getHost()) || path == null || path.contains("..")) {
            return notFound();
        }
        try {
            byte[] content = readAsset(ASSET_DIRECTORY + path);
            if (path.equals("/popup.html")) {
                String html = new String(content, StandardCharsets.UTF_8);
                html = html.replaceFirst("<head>", "<head>\n<script>" + bridgeScript().replace("\\", "\\\\").replace("$", "\\$") + "</script>");
                content = html.getBytes(StandardCharsets.UTF_8);
            }
            String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(MimeTypeMap.getFileExtensionFromUrl(path));
            return new WebResourceResponse(type == null ? "application/octet-stream" : type, "UTF-8", new ByteArrayInputStream(content));
        } catch (IOException e) {
            return notFound();
        }
    }

    private static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
    }

    private byte[] readAsset(String name) throws IOException {
        try (InputStream in = getAssets().open(name); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = in.read(buffer)) != -1) {
                out.write(buffer, 0, count);
            }
            return out.toByteArray();
        }
    }

    /** 페이지 스크립트보다 먼저 실행되어 browser(i18n, storage.sync)와 authAutofillApp을 만든다. */
    private String bridgeScript() {
        String language = "ko".equals(Locale.getDefault().getLanguage()) ? "ko" : "en";
        String messages = "{}";
        try {
            messages = new String(readAsset(ASSET_DIRECTORY + "/_locales/" + language + "/messages.json"), StandardCharsets.UTF_8);
        } catch (IOException e) {
            Log.e(TAG, "messages.json", e);
        }
        // messages.json은 JSON이라 그대로 JS 객체 리터럴로 쓸 수 있다. </script>로 끊기지 않게만 한다.
        messages = messages.replace("</", "<\\/");

        return "(function () {\n"
                + "    const messages = " + messages + ";\n"
                + "    const native = window.AuthAutofillNative;\n"
                // messages.json의 $NAME$ 자리표시자를 인자로 바꾼다 (browser.i18n.getMessage와 같은 규칙)
                + "    const getMessage = function (key, substitutions) {\n"
                + "        const entry = messages[key];\n"
                + "        if (!entry) {\n"
                + "            return '';\n"
                + "        }\n"
                + "        const args = substitutions === undefined ? [] : [].concat(substitutions);\n"
                + "        const argument = function (match, index) {\n"
                + "            return args[index - 1] === undefined ? '' : args[index - 1];\n"
                + "        };\n"
                + "        return entry.message.replace(/\\$(\\w+)\\$/g, function (match, name) {\n"
                + "            const placeholder = (entry.placeholders || {})[name.toLowerCase()];\n"
                + "            return placeholder ? placeholder.content.replace(/\\$(\\d)/g, argument) : match;\n"
                + "        });\n"
                + "    };\n"
                + "\n"
                + "    document.documentElement.lang = '" + language + "';\n"
                + "    window.authAutofillApp = {\n"
                + "        platform: 'android',\n"
                + "        canOpenSettings: true,\n"
                + "        openSettings: function () {\n"
                + "            native.openAddons();\n"
                + "        },\n"
                + "    };\n"
                + "    window.browser = {\n"
                + "        i18n: { getMessage: getMessage },\n"
                + "        storage: {\n"
                + "            sync: {\n"
                + "                get: function (callback) {\n"
                + "                    const data = JSON.parse(native.getSettings());\n"
                + "                    Promise.resolve().then(function () {\n"
                + "                        callback(data);\n"
                + "                    });\n"
                + "                },\n"
                + "                set: function (items, callback) {\n"
                + "                    native.setSettings(JSON.stringify(items));\n"
                + "                    if (callback) {\n"
                + "                        Promise.resolve().then(callback);\n"
                + "                    }\n"
                + "                },\n"
                + "            },\n"
                + "        },\n"
                + "    };\n"
                + "})();\n";
    }

    /** 웹뷰의 화면(popup.html)에서만 부를 수 있다. 다른 주소는 열리지 않는다. */
    private final class NativeBridge {

        @JavascriptInterface
        public String getSettings() {
            return SettingsStore.load(SettingsActivity.this);
        }

        @JavascriptInterface
        public void setSettings(String itemsJson) {
            try {
                SettingsStore.merge(SettingsActivity.this, itemsJson);
            } catch (Exception e) {
                Log.e(TAG, "setSettings", e);
            }
        }

        @JavascriptInterface
        public void openAddons() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (!SamsungInternet.openAddons(SettingsActivity.this)) {
                        Toast.makeText(SettingsActivity.this, R.string.samsung_internet_missing, Toast.LENGTH_LONG).show();
                    }
                }
            });
        }
    }
}
