package app.iskra.motion;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PICK = 7;
    private WebView web;
    private ValueCallback<Uri[]> picker;

    private static String mime(String p) {
        String e = p.substring(p.lastIndexOf('.') + 1).toLowerCase();
        switch (e) {
            case "html": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "wasm": return "application/wasm";
            case "ttf": return "font/ttf";
            case "png": return "image/png";
            case "jpg": return "image/jpeg";
            case "svg": return "image/svg+xml";
            case "json": return "application/json";
            default: return "application/octet-stream";
        }
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.rgb(13, 14, 21));
        getWindow().setNavigationBarColor(Color.rgb(13, 14, 21));
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/", path -> {
                try {
                    String m = mime(path);
                    return new WebResourceResponse(m, m.startsWith("text/") ? "utf-8" : null, getAssets().open("www/" + path));
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
                }
            }).build();
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(13, 14, 21));
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return loader.shouldInterceptRequest(r.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { web = null; recreate(); return true; }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picker != null) picker.onReceiveValue(null);
                picker = cb;
                // Типы вроде .glb и .iskra Android не знает, тогда показываем все файлы
                java.util.ArrayList<String> t = new java.util.ArrayList<>();
                boolean any = false;
                for (String x : p.getAcceptTypes()) for (String y : x.split(",")) { y = y.trim(); if (y.isEmpty()) continue; if (y.contains("/")) t.add(y); else any = true; }
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(!any && t.size() == 1 ? t.get(0) : "*/*");
                if (!any && t.size() > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, t.toArray(new String[0]));
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(i, PICK); return true; } catch (ActivityNotFoundException e) { picker = null; cb.onReceiveValue(null); return true; }
            }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override
    protected void onActivityResult(int q, int res, Intent d) {
        if (q != PICK) { super.onActivityResult(q, res, d); return; }
        if (picker == null) return;
        Uri[] out = null;
        if (res == RESULT_OK && d != null) {
            ClipData c = d.getClipData();
            if (c != null) { out = new Uri[c.getItemCount()]; for (int i = 0; i < out.length; i++) out[i] = c.getItemAt(i).getUri(); }
            else if (d.getData() != null) out = new Uri[]{d.getData()};
        }
        picker.onReceiveValue(out);
        picker = null;
    }

    @Override
    public void onBackPressed() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("!!(window.appBack&&window.appBack())", v -> { if (!"true".equals(v)) moveTaskToBack(true); });
    }

    @Override protected void onPause() { super.onPause(); if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('pagehide'))", null); }
    @Override protected void onDestroy() { if (web != null) web.destroy(); super.onDestroy(); }

    private static class Out { OutputStream os; Uri uri; File file; String where; }
    private final Map<String, Out> outs = new ConcurrentHashMap<>();
    private int nextId = 1;

    /** Сохранение готовых роликов в галерею телефона. */
    private class Bridge {
        @JavascriptInterface
        public synchronized String begin(String name, String mime) {
            try {
                name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
                String dir = mime.startsWith("video/") ? Environment.DIRECTORY_MOVIES : mime.startsWith("image/") ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS;
                Out o = new Out();
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, dir + "/Iskra");
                    v.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    ContentResolver r = getContentResolver();
                    Uri base = mime.startsWith("video/") ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : mime.startsWith("image/") ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    o.uri = r.insert(base, v);
                    if (o.uri == null) return "";
                    o.os = r.openOutputStream(o.uri);
                    o.where = (mime.startsWith("video/") || mime.startsWith("image/") ? "Галерея, папка Iskra: " : "Загрузки, папка Iskra: ") + name;
                } else {
                    o.file = new File(getExternalFilesDir(dir), name);
                    o.os = new FileOutputStream(o.file);
                    o.where = o.file.getAbsolutePath();
                }
                String id = String.valueOf(nextId++);
                outs.put(id, o);
                return id;
            } catch (Exception e) { return ""; }
        }

        @JavascriptInterface
        public boolean chunk(String id, String b64) {
            Out o = outs.get(id);
            if (o == null) return false;
            try { o.os.write(Base64.decode(b64, Base64.DEFAULT)); return true; }
            catch (Exception e) {
                outs.remove(id);
                try { o.os.close(); } catch (Exception x) { }
                if (o.uri != null) getContentResolver().delete(o.uri, null, null); else if (o.file != null) o.file.delete();
                return false;
            }
        }

        @JavascriptInterface
        public String end(String id) throws IOException {
            Out o = outs.remove(id);
            if (o == null) return "";
            o.os.close();
            if (o.uri != null) { ContentValues v = new ContentValues(); v.put(MediaStore.MediaColumns.IS_PENDING, 0); getContentResolver().update(o.uri, v, null, null); }
            return o.where;
        }

        @JavascriptInterface
        public void keepOn(boolean on) {
            runOnUiThread(() -> { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); });
        }
    }
}