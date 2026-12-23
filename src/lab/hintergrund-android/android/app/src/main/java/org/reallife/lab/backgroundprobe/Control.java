package org.reallife.lab.backgroundprobe;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/** The laptop's commands (adb): a new account, a job for later, the key deleted. */
public final class Control extends BroadcastReceiver {
    static boolean emulator() { return Build.HARDWARE.contains("ranchu") || Build.HARDWARE.contains("goldfish"); }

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
                Keys.create(app);
                Run run = new Run(scene);
                boolean ok = new Page(run, "account", Keys.read(app), in.getStringExtra("mediator"), in.getStringExtra("base")).show(app, 8_000);
                run.add("end", "yes", null);
                return ok ? "ok" : "no account";
            }
            case "schedule": {
                long delay = in.getIntExtra("delay", 60) * 1000L;
                Data data = new Data.Builder().putString("scene", scene).putString("mediator", in.getStringExtra("mediator")).putString("base", in.getStringExtra("base")).build();
                Probe.log().add("scheduled", new JSONObject().put("scene", scene).put("dueUp", SystemClock.elapsedRealtime() + delay).put("emulator", emulator()));
                WorkManager.getInstance(app).enqueueUniqueWork("look", ExistingWorkPolicy.REPLACE,
                    new OneTimeWorkRequest.Builder(LookWorker.class).setInitialDelay(delay, TimeUnit.MILLISECONDS).setInputData(data).build()).getResult().get();
                return "ok";
            }
            case "delete": Keys.delete(app); return "ok";
            default: return "unknown command";
        }
    }
}
