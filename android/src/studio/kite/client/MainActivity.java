package studio.kite.client;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.IOException;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final int SAVE = 27;
    private static final int INK = 0xff15161a;
    private static final int MIN_WEBVIEW = 133;
    private final ExecutorService files = Executors.newSingleThreadExecutor();
    private FrameLayout root;
    private WebView browser;
    private WebMessagePort channel;
    private ExportFile pending;
    private boolean foreground;
    private boolean saving;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(INK);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        // Launcher intents never supply the page, host address or device token.
        try {
            PackageInfo provider = WebView.getCurrentWebViewPackage();
            if (provider == null || provider.versionName == null
                    || Integer.parseInt(provider.versionName.split("\\.", 2)[0]) < MIN_WEBVIEW) {
                showProblem(null, true);
                return;
            }
            WebView.setWebContentsDebuggingEnabled(false);
            browser = new WebView(this);
            configure(browser);
            root.addView(browser, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
            browser.loadUrl(StudioWebClient.HOME);
        } catch (RuntimeException | LinkageError unavailable) {
            showProblem(browser, true);
        }
    }

    @SuppressWarnings("deprecation")
    private void configure(WebView view) {
        view.setBackgroundColor(INK);
        view.setSaveEnabled(false);
        view.setSaveFromParentEnabled(false);
        view.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        view.setImportantForContentCapture(View.IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(false);
        cookies.setAcceptThirdPartyCookies(view, false);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setGeolocationEnabled(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        // Force target=_blank through onCreateWindow instead of replacing the studio.
        settings.setSupportMultipleWindows(true);
        view.setWebViewClient(new StudioWebClient(this));
        view.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onCreateWindow(WebView source, boolean dialog, boolean gesture, Message result) {
                return false;
            }
            @Override public void onPermissionRequest(PermissionRequest request) {
                request.deny();
            }
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                callback.invoke(origin, false, false);
            }
            @Override public boolean onShowFileChooser(WebView source, ValueCallback<Uri[]> answer, FileChooserParams params) {
                answer.onReceiveValue(null);
                return true;
            }
            @Override public boolean onJsAlert(WebView source, String url, String text, JsResult result) {
                result.cancel();
                return true;
            }
            @Override public boolean onJsConfirm(WebView source, String url, String text, JsResult result) {
                result.cancel();
                return true;
            }
            @Override public boolean onJsBeforeUnload(WebView source, String url, String text, JsResult result) {
                result.confirm();
                return true;
            }
            @Override public boolean onJsPrompt(WebView source, String url, String text, String value, JsPromptResult result) {
                result.cancel();
                return true;
            }
        });
        view.setDownloadListener((url, agent, disposition, type, length) -> {
            // Browser downloads, including ones initiated inside a preview, are disabled.
        });
    }

    private boolean trusted(WebView view) {
        return view != null && view == browser && StudioWebClient.HOME.equals(view.getUrl());
    }

    // Transfer one endpoint exclusively to the bundled main frame. A sandboxed
    // project has a different origin and gets neither a port nor a Java object.
    void offerChannel(WebView view) {
        if (channel != null || !trusted(view)) return;
        WebMessagePort[] pair = view.createWebMessageChannel();
        final WebMessagePort owner = pair[0];
        channel = owner;
        channel.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort port, WebMessage message) {
                // WebView implementations may wrap the callback's port. Match
                // the endpoint we registered to reject callbacks from old pages.
                if (channel != owner || !foreground || !trusted(view)) return;
                if (saving) {
                    notice("Finish the current save first.");
                    return;
                }
                WebMessagePort[] ports = message.getPorts();
                String text = message.getData();
                if ((ports != null && ports.length != 0) || text == null || text.length() > ExportFile.MAX_MESSAGE) {
                    notice("Choose a supported file up to 10 MB.");
                    return;
                }
                saving = true;
                files.execute(() -> {
                    ExportFile file = ExportFile.parse(text);
                    runOnUiThread(() -> chooseDestination(owner, file));
                });
            }
        });
        view.postWebMessage(new WebMessage("kite-save-port-v1", new WebMessagePort[]{pair[1]}),
                Uri.parse(StudioWebClient.ORIGIN));
    }

    void closeChannel() {
        WebMessagePort port = channel;
        channel = null;
        if (port != null) port.close();
    }

    @SuppressWarnings("deprecation")
    private void chooseDestination(WebMessagePort port, ExportFile file) {
        if (channel != port || !foreground || !trusted(browser) || isFinishing()) {
            saving = false;
            return;
        }
        if (file == null) {
            saving = false;
            notice("Check the filename and choose an HTML, C++ or image file up to 10 MB.");
            return;
        }
        // The destination comes only from Android's document picker. Keep the
        // payload in memory rather than putting it into an Intent or a Bundle.
        pending = file;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(file.type)
                .putExtra(Intent.EXTRA_TITLE, file.name);
        try {
            startActivityForResult(intent, SAVE);
        } catch (RuntimeException unavailable) {
            pending = null;
            saving = false;
            notice("Android could not open the Save dialog.");
        }
    }

    @SuppressWarnings("deprecation")
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != SAVE) return;
        ExportFile file = pending;
        pending = null;
        Uri uri = data == null ? null : data.getData();
        if (result != RESULT_OK) {
            saving = false;
            notice("Save canceled.");
            return;
        }
        if (file == null || uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())
                || uri.getAuthority() == null || checkUriPermission(uri, android.os.Process.myPid(),
                android.os.Process.myUid(), Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != PackageManager.PERMISSION_GRANTED) {
            saving = false;
            notice("Could not save here. Open the project and try again.");
            return;
        }
        files.execute(() -> {
            boolean success = false;
            try (OutputStream stream = getContentResolver().openOutputStream(uri, "w")) {
                if (stream == null) throw new IOException();
                stream.write(file.bytes);
                success = true;
            } catch (IOException | RuntimeException failed) {
                success = false;
            }
            final boolean saved = success;
            runOnUiThread(() -> {
                saving = false;
                notice(saved ? "File saved." : "Could not save the file. Try a different location.");
            });
        });
    }

    private void notice(String message) {
        if (!isDestroyed()) Toast.makeText(getApplicationContext(), message, Toast.LENGTH_SHORT).show();
    }

    // Close the top sheet through its normal cancellation handler. Otherwise
    // leave expanded preview or background the task, preserving unsaved work.
    private static final String BACK =
            "(()=>{const open=document.querySelectorAll('dialog[open]');"
            + "const dialog=document.activeElement?.closest('dialog[open]')||open[open.length-1];"
            + "if(dialog){if(dialog.requestClose)dialog.requestClose();"
            + "else if(dialog.dispatchEvent(new Event('cancel',{cancelable:true})))dialog.close();return true}"
            + "if(document.fullscreenElement){document.exitFullscreen();return true}"
            + "if(document.body.classList.contains('expanded')){document.getElementById('expand').click();return true}"
            + "return false})()";

    private void back() {
        final WebView view = browser;
        if (!trusted(view)) {
            moveTaskToBack(true);
            return;
        }
        view.evaluateJavascript(BACK, result -> {
            if (foreground && browser == view && !"true".equals(result)) moveTaskToBack(true);
        });
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        back();
    }

    void showProblem(WebView view, boolean update) {
        if (view != browser || isDestroyed()) return;
        disposeBrowser();
        LinearLayout message = new LinearLayout(this);
        message.setOrientation(LinearLayout.VERTICAL);
        message.setGravity(Gravity.CENTER);
        int gap = Math.round(24 * getResources().getDisplayMetrics().density);
        message.setPadding(gap, gap, gap, gap);
        TextView label = new TextView(this);
        label.setText(update
                ? "Kite Studio needs Android System WebView 133 or newer. Update WebView or Chrome, then try again."
                : "Kite Studio couldn't open its local workspace. Reopen the app to try again.");
        label.setTextSize(18);
        label.setGravity(Gravity.CENTER);
        label.setPadding(0, 0, 0, gap);
        message.addView(label);
        Button retry = new Button(this);
        retry.setText("Try again");
        retry.setOnClickListener(v -> recreate());
        message.addView(retry);
        root.addView(message, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }

    @Override protected void onResume() {
        super.onResume();
        foreground = true;
        if (browser != null) browser.onResume();
    }

    @Override protected void onPause() {
        foreground = false;
        if (browser != null) browser.onPause();
        super.onPause();
    }

    private void disposeBrowser() {
        closeChannel();
        if (browser == null) return;
        WebView view = browser;
        browser = null;
        root.removeView(view);
        view.destroy();
    }

    @Override protected void onDestroy() {
        foreground = false;
        pending = null;
        disposeBrowser();
        files.shutdown();
        super.onDestroy();
    }
}
