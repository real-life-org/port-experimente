package org.reallife.lab.backgroundprobe;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/** The laptop's commands (adb): a new account, a job for later, the key deleted; the week started and ended. */
public final class Control extends BroadcastReceiver {
    /** Longer than the page's own deadline (Page.STEP_MS), so that the page can still say why there is no account. */
    private static final long ACCOUNT_MS = 12_000;

    private static boolean emulator() { return Build.HARDWARE.contains("ranchu") || Build.HARDWARE.contains("goldfish"); }

    /** Which system this is. Names of builds, the same on every device that runs them; nothing that names this one. */
    private static JSONObject system() throws Exception {
        android.content.pm.PackageInfo web = WebView.getCurrentWebViewPackage();
        return new JSONObject().put("android", Build.VERSION.RELEASE).put("sdk", Build.VERSION.SDK_INT).put("flavor", Build.PRODUCT + "-" + Build.TYPE).put("build", Build.DISPLAY)
            .put("emulator", emulator()).put("webview", web == null ? "none" : web.packageName + " " + web.versionName);
    }

    @Override public void onReceive(Context context, Intent intent) {
        PendingResult result = goAsync();
        Context app = context.getApplicationContext();
        new Thread(() -> {
            String said;
            try { said = act(app, intent); } catch (Exception e) { said = "failed: " + e.getClass().getSimpleName(); }
            result.setResultData(said);
            result.finish();
        }).start();
    }

    private static String act(Context app, Intent in) throws Exception {
        String scene = in.getStringExtra("scene"), command = String.valueOf(in.getAction());
        switch (command) {
            case "account": {
                WorkManager.getInstance(app).cancelUniqueWork("look").getResult().get();
                Run run = new Run(scene);
                run.add("system", new JSONObject().put("system", system()));
                int keys = in.getIntExtra("keys", 0);   // pickup keys, each made known on its own; 0: the account's own key
                if (keys > 0) Keys.create(app, keys); else Keys.create(app);
                try (Net net = Net.open(app, run)) {
                    for (int i = 0; i < keys; i++) new Page(run, "account", in.getStringExtra("mediator"), in.getStringExtra("base"), Keys.readOne(app, i)).apart(i).show(app, ACCOUNT_MS);
                    if (keys == 0) new Page(run, "account", in.getStringExtra("mediator"), in.getStringExtra("base"), Keys.read(app)).show(app, ACCOUNT_MS);
                    return "ok" + run.dids();   // why there is none is in the log
                } finally { run.add("end", "yes", null); }
            }
            case "schedule": {
                long delay = in.getIntExtra("delay", 60) * 1000L;
                Data data = new Data.Builder().putString("scene", scene).putString("mediator", in.getStringExtra("mediator")).putString("base", in.getStringExtra("base"))
                    .putString("of", in.getStringExtra("of")).putInt("slot", in.getIntExtra("slot", 0)).putBoolean("countAll", in.getIntExtra("count-all", 0) == 1).build();
                Probe.log().add("scheduled", new JSONObject().put("scene", scene).put("dueUp", SystemClock.elapsedRealtime() + delay));
                // "any": the control, a job that does not tell the system that it needs the network
                Constraints network = new Constraints.Builder().setRequiredNetworkType("any".equals(in.getStringExtra("network")) ? NetworkType.NOT_REQUIRED : NetworkType.CONNECTED).build();
                WorkManager.getInstance(app).enqueueUniqueWork("look", ExistingWorkPolicy.REPLACE,
                    new OneTimeWorkRequest.Builder(LookWorker.class).setConstraints(network).setInitialDelay(delay, TimeUnit.MILLISECONDS).setInputData(data).build()).getResult().get();
                return "ok";
            }
            case "week": {
                // answered at once: the system ends an app whose broadcast takes longer than 10 s. How it went is in the log.
                JSONObject system = system();
                new Thread(() -> Week.start(app, in.getStringExtra("trial"), in.getStringExtra("mediator"), in.getStringExtra("base"), in.getIntExtra("accounts", 10), system)).start();
                return "ok";
            }
            case "week-end": {   // it waits for a visit that is under way, so it is answered at once as well
                new Thread(() -> Week.end(app, String.valueOf(in.getStringExtra("trial")))).start();
                return "ok";
            }
            case "delete": Keys.delete(app); return "ok";
            default: return "unknown command";
        }
    }
}
