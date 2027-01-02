package org.reallife.lab.backgroundprobe;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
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
        Net net = null;
        try {
            run.add("start", new JSONObject().put("outcome", "yes").put("given", getNetwork() != null).put("slot", getInputData().getInt("slot", 0)));   // given: the system handed the job a network
            net = Net.open(getApplicationContext(), run);
            String of = getInputData().getString("of");   // the account a pickup key asks for; null: the key is the account's own
            int slot = getInputData().getInt("slot", 0);
            byte[] seed = null;
            try { seed = of == null ? Keys.read(getApplicationContext()) : Keys.readOne(getApplicationContext(), slot); run.add("key", "yes", null); }
            catch (Keys.Absent e) { run.add("key", new JSONObject().put("outcome", "no").put("code", "no-key").put("why", "there is no key")); }
            catch (Exception e) { run.add("key", "no", "not readable: " + e.getClass().getSimpleName()); }
            if (seed == null) end = "no key";
            else {
                String mediator = getInputData().getString("mediator"), base = getInputData().getString("base");
                page = of == null ? new Page(run, "look", mediator, base, seed) : Page.pickup(run, slot, of, getInputData().getBoolean("countAll", false), mediator, base, seed);
                if (!page.show(getApplicationContext(), PAGE_MS)) end = "the page did not finish within " + PAGE_MS / 1000 + " s";
                else if (isStopped()) end = "stopped by the system";
                else if (of == null ? run.waiting() > 0 : run.says().equals("mail")) post();
                else end = of != null && run.says().equals("no-look") ? "no look possible" : "no mail shown";
            }
        } catch (Exception e) { end = "broke off: " + e.getClass().getSimpleName(); }
        finally { if (net != null) net.close(); }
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
