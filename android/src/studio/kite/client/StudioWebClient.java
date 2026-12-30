package studio.kite.client;

import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.net.http.SslError;
import android.webkit.ClientCertRequest;
import android.webkit.HttpAuthHandler;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** Serve only the packaged studio at the origin already allowed by Kite Host. */
final class StudioWebClient extends WebViewClient {
    private static final String HOST = "studio.kite.example";
    static final String ORIGIN = "https://" + HOST;
    static final String HOME = ORIGIN + "/index.html";

    private final MainActivity activity;
    private final AssetManager assets;

    StudioWebClient(MainActivity activity) {
        this.activity = activity;
        assets = activity.getAssets();
    }

    private static String mime(String name) {
        switch (name) {
            case "ridge.html": case "signal.html": case "ember.html": case "wreck.html": case "farm.html":
            case "index.html": case "starcatcher.html": case "vault.html": case "orbit.html": case "ink.html":
                return "text/html";
            case "babylon.min.js": case "rot.min.js": case "phaser.min.js": case "matter.min.js": case "svg.min.js":
            case "app.js": case "syntax.js": case "editor.js": case "studio.js":
            case "workbench.js": case "ideas.js": case "photos.js": case "three.min.js":
                return "text/javascript";
            case "style.css": case "studio.css": case "editor.css": case "workbench.css":
            case "ideas.css": case "photos.css":
                return "text/css";
            case "kite.svg": case "covers.svg": case "skies.svg": return "image/svg+xml";
            case "ridge.jpg": case "signal.jpg": case "sample.jpg": case "ink.jpg": case "orbit.jpg": case "ember.jpg": case "wreck.jpg": case "farm.jpg":
            case "vault.jpg": return "image/jpeg";
            case "aurora.png": case "dawn.png": case "dusk.png": return "image/png";
            case "app.webmanifest": return "application/manifest+json";
            case "connection.json": return "application/json";
            case "babylon-license.txt": case "rot-license.txt": case "phaser-license.txt": case "matter-license.txt": case "svg-license.txt":
            case "three-license.txt": return "text/plain";
            default: return null;
        }
    }

    private static WebResourceResponse response(int status, String reason, String type, InputStream body) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("X-Content-Type-Options", "nosniff");
        headers.put("Referrer-Policy", "no-referrer");
        headers.put("Permissions-Policy", "geolocation=(), camera=(), microphone=(), usb=(), payment=()");
        return new WebResourceResponse(type, (type.equals("image/png") || type.equals("image/jpeg")) ? null : "UTF-8",
                status, reason, headers, body);
    }

    private static WebResourceResponse blocked() {
        return response(403, "Forbidden", "text/plain", new ByteArrayInputStream(new byte[0]));
    }

    private static boolean framePage(String url) {
        return "about:blank".equals(url) || "about:srcdoc".equals(url);
    }

    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        String url = request.getUrl().toString();
        return request.isForMainFrame() ? !HOME.equals(url) : !framePage(url);
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        boolean main = request.isForMainFrame();
        if (!main && framePage(uri.toString())) return null;
        if (main && !HOME.equals(uri.toString())) return blocked();
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getEncodedUserInfo() != null)
            return blocked();
        String path = uri.getEncodedPath();
        if (path == null || !path.startsWith("/")) return blocked();
        String method = request.getMethod();
        if (HOST.equalsIgnoreCase(uri.getHost())) {
            if (!HOST.equals(uri.getEncodedAuthority()) || !"GET".equals(method)) return blocked();
            String name = path.substring(1);
            String type = mime(name);
            if (type == null) return blocked();
            try {
                return response(200, "OK", type, assets.open("web/" + name, AssetManager.ACCESS_STREAMING));
            } catch (IOException absent) {
                // The public client has no connection.json. Never fall through to DNS.
                return response(404, "Not Found", "text/plain", new ByteArrayInputStream(new byte[0]));
            }
        }
        // Let the browser enforce TLS and CORS, including preflight. No native
        // HTTP proxy sees the device credential or rewrites the Origin header.
        if (!main && path.startsWith("/api/") &&
                ("GET".equals(method) || "POST".equals(method) || "OPTIONS".equals(method))) return null;
        return blocked();
    }

    @Override public void onPageStarted(WebView view, String url, Bitmap favicon) {
        activity.closeChannel();
        if (!HOME.equals(url)) {
            view.stopLoading();
            activity.showProblem(view, false);
        }
    }

    @Override public void onPageFinished(WebView view, String url) {
        if (HOME.equals(url)) activity.offerChannel(view);
    }

    @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        if (request.isForMainFrame()) activity.showProblem(view, false);
    }

    @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse error) {
        if (request.isForMainFrame()) activity.showProblem(view, false);
    }

    @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        activity.showProblem(view, false);
        return true;
    }

    @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
        handler.cancel();
    }

    @Override public void onReceivedClientCertRequest(WebView view, ClientCertRequest request) {
        request.cancel();
    }

    @Override public void onReceivedHttpAuthRequest(WebView view, HttpAuthHandler handler, String host, String realm) {
        handler.cancel();
    }
}
