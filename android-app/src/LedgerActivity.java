package com.krishpatel.vahivat;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Map;

public final class LedgerActivity extends Activity {
    private static final String HOST = "vahivat.onrender.com";
    private static final String HOME = "https://" + HOST + "/";
    private WebView web;

    private static boolean trusted(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getAuthority());
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(0xff104b49);
        frame.setFitsSystemWindows(true);
        web = new WebView(this);
        web.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_YES);
        frame.addView(web);
        setContentView(frame);
        WebSettings prefs = web.getSettings();
        prefs.setJavaScriptEnabled(true);
        prefs.setDomStorageEnabled(true);
        prefs.setAllowFileAccess(false);
        prefs.setAllowContentAccess(false);
        prefs.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !HOME.equals(req.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                String path = uri.getPath();
                if (trusted(uri) && path != null && !path.contains("..")) {
                    if (path.startsWith("/api/") && !req.isForMainFrame()) return null;
                    if ("GET".equals(req.getMethod())) {
                        String asset = path.equals("/") ? "index.html" : path.substring(1);
                        String mime = asset.endsWith(".js") ? "text/javascript" :
                            asset.endsWith(".css") ? "text/css" : asset.endsWith(".png") ? "image/png" :
                            asset.equals("index.html") ? "text/html" : null;
                        if (mime != null) {
                            try {
                                WebResourceResponse response = new WebResourceResponse(mime, asset.endsWith(".png") ? null : "UTF-8", getAssets().open(asset));
                                response.setResponseHeaders(java.util.Collections.singletonMap("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'"));
                                return response;
                            } catch (IOException absent) { /* Only packaged screens are allowed. */ }
                        }
                    }
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",null,new ByteArrayInputStream(new byte[0]));
            }
        });
        web.loadUrl(HOME);
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.dispatchEvent(new Event('vahivat-back',{cancelable:true}))",
            value -> { if (!"false".equals(value)) moveTaskToBack(true); });
    }

    @Override protected void onPause() {
        CookieManager.getInstance().flush();
        super.onPause();
    }
}
