package org.reallife.lab.backgroundprobe;

import android.app.Activity;
import android.app.Application;
import android.os.Bundle;
import java.util.UUID;

/** The process: a random name made when it starts, whether an activity of it is on screen, and the one log. */
public final class Probe extends Application {
    static final String PROCESS = UUID.randomUUID().toString();
    static volatile int visible;
    private static RunLog log;

    static RunLog log() { return log; }

    @Override public void onCreate() {
        super.onCreate();
        log = new RunLog(this);
        registerActivityLifecycleCallbacks(new ActivityLifecycleCallbacks() {
            @Override public void onActivityStarted(Activity a) { visible++; }
            @Override public void onActivityStopped(Activity a) { visible--; }
            @Override public void onActivityCreated(Activity a, Bundle b) { }
            @Override public void onActivityResumed(Activity a) { }
            @Override public void onActivityPaused(Activity a) { }
            @Override public void onActivitySaveInstanceState(Activity a, Bundle b) { }
            @Override public void onActivityDestroyed(Activity a) { }
        });
    }
}
