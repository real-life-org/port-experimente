package org.reallife.lab.backgroundprobe;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import java.util.Arrays;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The WebView of one run, without a window. It is made on the main thread, loads the bundled page and nothing else,
 *  gets its task once and is destroyed at the end. */
final class Page {
    private static final String PAGE = "https://appassets.androidplatform.net/assets/index.html";
    private static final long STEP_MS = 10_000;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final CountDownLatch done = new CountDownLatch(1);
    private final Run run;
    private WebView view;
    private String task, profile;

    Page(Run run, String mode, String mediatorDid, String base, byte[]... seeds) throws JSONException {
        this.run = run;
        JSONArray all = new JSONArray();
        for (byte[] seed : seeds) all.put(Base64.encodeToString(seed, Base64.NO_WRAP));
        task = new JSONObject().put("mode", mode).put("seeds", all).put("mediatorDid", mediatorDid)
            .put("base", base).put("deadlineMs", STEP_MS).toString();
        for (byte[] seed : seeds) Arrays.fill(seed, (byte) 0);
    }

    /** A look with the pickup key number `slot` for the account `of`. */
    static Page pickup(Run run, int slot, String of, boolean countAll, String mediatorDid, String base, byte[] seed) throws JSONException {
        Page p = new Page(run, "pickup", mediatorDid, base, seed).apart(slot);
        p.task = new JSONObject(p.task).put("of", of).put("countAll", countAll).toString();
        return p;
    }

    /** A profile of the WebView for each pickup key: connections are kept by profile, so none can serve two of them. */
    Page apart(int slot) { profile = "pickup-" + slot; return this; }

    /** Called off the main thread. True where the page said it is done within the time. */
    boolean show(Context context, long ms) throws InterruptedException {
        main.post(() -> {
            try { open(context.getApplicationContext()); } catch (RuntimeException e) { fail("no WebView: " + e.getClass().getSimpleName()); }
        });
        try { return done.await(ms, TimeUnit.MILLISECONDS); } finally {
            // gone before this returns: nothing of the page asks the mediator any more
            CountDownLatch gone = new CountDownLatch(1);
            main.post(() -> { if (view != null) view.destroy(); view = null; gone.countDown(); });
            gone.await();
        }
    }

    void stop() { done.countDown(); }

    private void fail(String why) { run.add("page", "no", why); done.countDown(); }

    private void open(Context context) {
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder().addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(context)).build();
        view = new WebView(context);
        if (profile != null) {
            ProfileStore.getInstance().getOrCreateProfile(profile);
            WebViewCompat.setProfile(view, profile);
            try { run.add("profile", new JSONObject().put("outcome", "yes").put("profile", WebViewCompat.getProfile(view).getName())); } catch (JSONException e) { throw new IllegalStateException(e); }
        }
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowContentAccess(false);
        // The page is https, as WebCrypto asks for; the test mediator is plain HTTP.
        view.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        view.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return loader.shouldInterceptRequest(r.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) fail("the page did not load, error " + e.getErrorCode()); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { v.destroy(); view = null; fail("the WebView's process ended, crash " + d.didCrash()); return true; }
        });
        view.addJavascriptInterface(new Host(), "Host");
        view.loadUrl(PAGE);
    }

    private final class Host {
        @JavascriptInterface public String take() { synchronized (Page.this) { String t = task; task = null; return t; } }
        @JavascriptInterface public double now() { return SystemClock.elapsedRealtime(); }
        @JavascriptInterface public void note(String kind, String step) { run.note(kind, step); }
        @JavascriptInterface public void done() { done.countDown(); }
    }
}
