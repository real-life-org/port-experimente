package org.reallife.lab.backgroundprobe;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.TrafficStats;
import android.os.BatteryManager;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.Process;
import android.os.SystemClock;
import android.os.health.HealthStats;
import android.os.health.SystemHealthManager;
import android.os.health.UidHealthStats;
import android.service.notification.StatusBarNotification;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.TimeUnit;
import org.json.JSONException;
import org.json.JSONObject;

/** The week: a periodic job that visits every account, and a button that takes the messages. What it
 *  writes down is read elsewhere (week/judge.ts). The accounts go by their numbers here; to the mediator each one is
 *  alone, with its own key, sign-in and token. */
final class Week {
    private static final long EVERY_MIN = 15, MADE_MS = 120_000, POST_MS = 5_000;
    private static final int NOTE = 2;
    static final String WORK = "week";

    private Week() { }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("week", Context.MODE_PRIVATE); }
    static boolean running(Context c) { return prefs(c).getInt("accounts", 0) > 0; }
    private static JSONObject of(String trial) throws JSONException { return new JSONObject().putOpt("trial", trial); }

    /** Starts the week. The last entry is "week-start", or "week-failed" with the reason. */
    static synchronized void start(Context app, String trial, String mediator, String base, int accounts, JSONObject system) {
        String failed;
        boolean other = running(app);
        try { failed = make(app, trial, mediator, base, accounts, system); } catch (Exception e) { failed = e.getClass().getSimpleName(); }
        // a start that failed halfway leaves no job and no key
        if (failed != null && !other) try { stop(app); } catch (Exception e) { failed += ", and it was not cleaned up: " + e.getClass().getSimpleName(); }
        try { if (failed != null) Probe.log().add("week-failed", of(trial).put("why", failed)); } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    /** New accounts, made known to the mediator, and the job every 15 minutes, the shortest the system allows. */
    private static String make(Context app, String trial, String mediator, String base, int accounts, JSONObject system) throws Exception {
        if (trial == null) return "a week needs a name";
        if (accounts < 1 || accounts > 300) return "between 1 and 300 accounts";
        if (running(app)) return "another week is running";
        // the system halts an app that is not on the screen, in the middle of making the accounts
        if (Probe.visible == 0) return "the app is not on the screen";
        stop(app);
        Run run = new Run("week");
        run.trial = trial;
        run.add("system", new JSONObject().put("system", system).put("accounts", accounts));
        try {
            Keys.create(app, accounts);
            new Page(run, "accounts", mediator, base, Keys.read(app, accounts)).show(app, MADE_MS);
        } finally { run.add("end", "yes", null); }
        if (!prefs(app).edit().putString("trial", trial).putString("mediator", mediator).putString("base", base).putInt("accounts", accounts)
            .putLong("exits", System.currentTimeMillis()).commit()) return "the week was not stored";
        PeriodicWorkRequest work = new PeriodicWorkRequest.Builder(WeekWorker.class, EVERY_MIN, TimeUnit.MINUTES)
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build();
        WorkManager.getInstance(app).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.CANCEL_AND_REENQUEUE, work).getResult().get();
        Probe.log().add("week-start", of(trial).put("everyMs", EVERY_MIN * 60_000));
        return null;   // which accounts there are is in the log
    }

    /** Ends the week of that name and no other. The last entry is "week-stop", or "week-not-stopped" with the reason. */
    static synchronized void end(Context app, String trial) {
        String failed = null;
        try {
            String now = prefs(app).getString("trial", null);
            if (now != null && !now.equals(trial)) failed = "another week is running"; else stop(app);
        } catch (Exception e) { failed = e.getClass().getSimpleName(); }
        try { Probe.log().add(failed == null ? "week-stopped" : "week-not-stopped", of(trial).putOpt("why", failed)); } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    /** Ends whatever week is running. A visit that is under way is waited for, so that what it releases is in the log.
     *  When this returns, nothing of the week asks, tells or writes any more. */
    static void stop(Context app) throws Exception {
        WorkManager.getInstance(app).cancelUniqueWork(WORK).getResult().get();
        clear(app);
    }

    private static synchronized void clear(Context app) throws Exception {
        String trial = prefs(app).getString("trial", null);
        if (!prefs(app).edit().clear().commit()) throw new IllegalStateException("the week was not deleted");
        Keys.delete(app);
        app.getSystemService(NotificationManager.class).cancel(NOTE);
        if (trial != null) Probe.log().add("week-stop", of(trial));
    }

    /** One visit to all accounts, one at a time in this process: the job's (`collect` false) or the button's. */
    static synchronized void visit(Context app, Run run, Page[] shown, boolean collect, long ms, java.util.function.BooleanSupplier stopped) {
        String end = "all steps made";
        Net net = null;
        try {
            int n = prefs(app).getInt("accounts", 0);
            run.trial = prefs(app).getString("trial", null);
            run.add("start", new JSONObject().put("cause", collect ? "opened" : "job").put("accounts", n).put("env", env(app)).put("cost", cost(app)));
            exits(app, run);
            if (n == 0) { end = "no week"; return; }
            net = Net.open(app, run);
            byte[][] seeds;
            try { seeds = Keys.read(app, n); run.add("key", "yes", null); }
            catch (Exception e) { run.add("key", "no", "not readable: " + e.getClass().getSimpleName()); end = "no key"; return; }
            shown[0] = new Page(run, collect ? "collect" : "visit", prefs(app).getString("mediator", null), prefs(app).getString("base", null), seeds);
            boolean whole = !stopped.getAsBoolean() && shown[0].show(app, ms);
            if (stopped.getAsBoolean()) end = "stopped by the system";
            else if (!whole) end = "the page did not finish within " + ms / 1000 + " s";
            // what was seen counts, also where the visit did not come to its end
            tell(app, run, collect, n);
        } catch (Exception e) { end = "broke off: " + e.getClass().getSimpleName(); }
        finally {
            if (net != null) net.close();
            try { run.add("cost", new JSONObject().put("cost", cost(app))); } catch (Exception e) { run.add("cost", "open", e.getClass().getSimpleName()); }
            run.add("end", "yes", end);
        }
    }

    /** Posts a notification if an account has more waiting than was told before. Taking the messages takes it away; what
     *  could not be taken is then told again by the next look. */
    private static void tell(Context app, Run run, boolean collect, int accounts) throws Exception {
        SharedPreferences.Editor told = prefs(app).edit();
        JSONObject fresh = new JSONObject();
        if (collect) for (int i = 0; i < accounts; i++) told.putInt("told-" + i, 0);
        else for (Map.Entry<Integer, Run.Visit> e : run.visits().entrySet()) {
            String key = "told-" + e.getKey();
            int count = e.getValue().count(), before = prefs(app).getInt(key, 0);
            if (count > before) { fresh.put(String.valueOf(e.getKey()), count); told.putInt(key, count); }
            else if (count < before) told.putInt(key, count);
        }
        NotificationManager nm = app.getSystemService(NotificationManager.class);
        if (collect) nm.cancel(NOTE);
        // told is stored only after the system lists the notification: a lost one is posted again at the next visit
        if ((fresh.length() == 0 || post(app, nm, run, fresh)) && !told.commit()) throw new IllegalStateException("what was told was not stored");
    }

    private static boolean post(Context app, NotificationManager nm, Run run, JSONObject fresh) throws Exception {
        nm.createNotificationChannel(new NotificationChannel("mail", "Test mail", NotificationManager.IMPORTANCE_DEFAULT));
        Bundle own = new Bundle();
        own.putString("run", run.id);
        PendingIntent open = PendingIntent.getActivity(app, 0, new Intent(app, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
        nm.notify(NOTE, new Notification.Builder(app, "mail").setSmallIcon(android.R.drawable.ic_dialog_email).setContentTitle("Background probe")
            .setContentText("Test mail is waiting").setVisibility(Notification.VISIBILITY_PUBLIC).setContentIntent(open).addExtras(own).build());
        for (long until = SystemClock.elapsedRealtime() + POST_MS; SystemClock.elapsedRealtime() < until; Thread.sleep(100))
            for (StatusBarNotification s : nm.getActiveNotifications())
                if (run.id.equals(s.getNotification().extras.getString("run"))) {
                    run.add("notified", new JSONObject().put("outcome", "yes").put("postedAt", s.getPostTime()).put("fresh", fresh));
                    return true;
                }
        boolean allowed = nm.areNotificationsEnabled();
        run.add("notified", new JSONObject().put("outcome", allowed ? "open" : "no").put("why", allowed ? "the system does not list it" : "notifications are not allowed").put("fresh", fresh));
        return false;
    }

    /** The device at this moment: nothing in it names this one. */
    private static JSONObject env(Context c) throws JSONException {
        BatteryManager b = c.getSystemService(BatteryManager.class);
        ConnectivityManager cm = c.getSystemService(ConnectivityManager.class);
        NetworkCapabilities n = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return new JSONObject().put("battery", b.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)).put("charging", b.isCharging())
            .put("saver", c.getSystemService(PowerManager.class).isPowerSaveMode())
            .put("exempt", c.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(c.getPackageName()))
            .put("bucket", c.getSystemService(android.app.usage.UsageStatsManager.class).getAppStandbyBucket())
            .put("net", n == null ? "none" : n.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ? "wifi" : n.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ? "mobile" : "other")
            .put("zoneMin", TimeZone.getDefault().getOffset(System.currentTimeMillis()) / 60_000);
    }

    /** What the system counts for this app: bytes since the device started, processor time of this process (the WebView's
     *  own process is not in it), and the system's estimate of time and charge
     *  while on battery, which it sets back when it likes. */
    private static JSONObject cost(Context c) throws JSONException {
        JSONObject o = new JSONObject().put("rx", TrafficStats.getUidRxBytes(Process.myUid())).put("tx", TrafficStats.getUidTxBytes(Process.myUid()))
            .put("cpuMs", Process.getElapsedCpuTime());
        HealthStats h = c.getSystemService(SystemHealthManager.class).takeMyUidSnapshot();
        for (Map.Entry<String, Integer> m : Map.of("cpuUserMs", UidHealthStats.MEASUREMENT_USER_CPU_TIME_MS, "cpuSystemMs", UidHealthStats.MEASUREMENT_SYSTEM_CPU_TIME_MS,
                "cpuMams", UidHealthStats.MEASUREMENT_CPU_POWER_MAMS, "wifiMams", UidHealthStats.MEASUREMENT_WIFI_POWER_MAMS, "mobileMams", UidHealthStats.MEASUREMENT_MOBILE_POWER_MAMS).entrySet())
            if (h.hasMeasurement(m.getValue())) o.put(m.getKey(), h.getMeasurement(m.getValue()));
        return o;
    }

    /** Why earlier processes of the app ended, each once: swiped away, stopped by hand, killed by the system. */
    private static void exits(Context c, Run run) throws JSONException {
        long seen = prefs(c).getLong("exits", 0), last = seen;
        for (ApplicationExitInfo e : c.getSystemService(ActivityManager.class).getHistoricalProcessExitReasons(null, 0, 0)) {
            // the WebView's own processes come and go under other names
            if (e.getTimestamp() <= seen || !c.getPackageName().equals(e.getProcessName())) continue;
            last = Math.max(last, e.getTimestamp());
            run.add("exit", new JSONObject().put("exitAt", e.getTimestamp()).put("reason", e.getReason()).put("description", String.valueOf(e.getDescription())));
        }
        prefs(c).edit().putLong("exits", last).apply();
    }
}
