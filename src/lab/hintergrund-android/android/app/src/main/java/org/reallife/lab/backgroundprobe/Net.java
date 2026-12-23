package org.reallife.lab.backgroundprobe;

import android.app.ActivityManager;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONException;
import org.json.JSONObject;

/** What the system says about the network of this app during one run: "open", "blocked" (there is a network, and the
 *  system keeps this app from it) or "none". The first entry is written before open() returns, then one a change. */
final class Net extends ConnectivityManager.NetworkCallback implements AutoCloseable {
    private static final long FIRST_MS = 1_000;
    private final ConnectivityManager cm;
    private final CountDownLatch first = new CountDownLatch(1);
    private final Run run;
    private String last;

    private Net(Context context, Run run) { cm = context.getSystemService(ConnectivityManager.class); this.run = run; }

    static Net open(Context context, Run run) throws InterruptedException {
        Net net = new Net(context, run);
        net.cm.registerDefaultNetworkCallback(net);
        // without any network the system calls nothing
        if (!net.first.await(FIRST_MS, TimeUnit.MILLISECONDS)) net.say("none", true);
        return net;
    }

    @Override public void close() { cm.unregisterNetworkCallback(this); }
    /** The system calls this after every onAvailable as well. */
    @Override public void onBlockedStatusChanged(Network n, boolean blocked) { say(blocked ? "blocked" : "open", false); }
    @Override public void onLost(Network n) { say("none", false); }

    private synchronized void say(String net, boolean onlyFirst) {
        if (net.equals(last) || (onlyFirst && last != null)) return;
        last = net;
        ActivityManager.RunningAppProcessInfo own = new ActivityManager.RunningAppProcessInfo();
        ActivityManager.getMyMemoryState(own);
        try { run.add("net", new JSONObject().put("net", net).put("importance", own.importance)); } catch (JSONException e) { throw new IllegalStateException(e); }
        first.countDown();
    }
}
