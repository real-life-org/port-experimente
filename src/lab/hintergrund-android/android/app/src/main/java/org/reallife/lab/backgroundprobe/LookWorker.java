package org.reallife.lab.backgroundprobe;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import android.webkit.WebView;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import org.json.JSONObject;

/** The job: read the key, look at the mailbox in a WebView, post a notification if mail waits. It writes down each step
 *  as it ends; what the steps show is said elsewhere (judge.ts). */
public final class LookWorker extends Worker {
    private static final long PAGE_MS = 60_000, POST_MS = 5_000;
    private static final int NOTE = 1;
    private final Run run = new Run(getInputData().getString("scene"));
    private volatile Page page;

    public LookWorker(Context context, WorkerParameters params) { super(context, params); }

    @Override public Result doWork() {
        String end = "all steps made";
        try {
            android.content.pm.PackageInfo web = WebView.getCurrentWebViewPackage();
            run.add("start", new JSONObject().put("outcome", "yes").put("sdk", Build.VERSION.SDK_INT).put("emulator", Control.emulator()).put("webview", web == null ? null : web.versionName));
            byte[] seed = null;
            try { seed = Keys.read(getApplicationContext()); run.add("key", "yes", null); }
            catch (Keys.Absent e) { run.add("key", new JSONObject().put("outcome", "no").put("code", "no-key").put("why", "there is no key")); }
            catch (Exception e) { run.add("key", "no", "not readable: " + e.getClass().getSimpleName()); }
            if (seed == null) end = "no key";
            else {
                page = new Page(run, "look", seed, getInputData().getString("mediator"), getInputData().getString("base"));
                if (!page.show(getApplicationContext(), PAGE_MS)) end = "the page did not finish within " + PAGE_MS / 1000 + " s";
                else if (isStopped()) end = "stopped by the system";
                else if (run.waiting() > 0) post();
                else end = "no mail shown";
            }
        } catch (Exception e) { end = "broke off: " + e.getClass().getSimpleName(); }
        run.add("end", "yes", end);
        return Result.success();
    }

    @Override public void onStopped() {
        run.add("stopped", "yes", "reason " + (Build.VERSION.SDK_INT >= 31 ? getStopReason() : -1));
        if (page != null) page.stop();
    }

    /** Hands the notification to the system, then asks the system which one it shows. */
    private void post() throws Exception {
        NotificationManager nm = getApplicationContext().getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("mail", "Test mail", NotificationManager.IMPORTANCE_DEFAULT));
        Bundle own = new Bundle();
        own.putString("run", run.id);
        nm.notify(NOTE, new Notification.Builder(getApplicationContext(), "mail").setSmallIcon(android.R.drawable.ic_dialog_email).setContentTitle("Background probe")
            .setContentText("Test mail is waiting").setVisibility(Notification.VISIBILITY_PUBLIC).addExtras(own).build());
        long until = SystemClock.elapsedRealtime() + POST_MS;
        do {
            for (StatusBarNotification s : nm.getActiveNotifications())
                if (run.id.equals(s.getNotification().extras.getString("run"))) { run.add("notified", new JSONObject().put("outcome", "yes").put("postedAt", s.getPostTime())); return; }
            Thread.sleep(100);
        } while (SystemClock.elapsedRealtime() < until);
        run.add("notified", nm.areNotificationsEnabled() ? "open" : "no", nm.areNotificationsEnabled() ? "the system does not list it" : "notifications are not allowed");
    }
}
