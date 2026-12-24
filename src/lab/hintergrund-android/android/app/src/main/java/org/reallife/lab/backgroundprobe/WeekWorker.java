package org.reallife.lab.backgroundprobe;

import android.content.Context;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/** The periodic job of the week. */
public final class WeekWorker extends Worker {
    private static final long PAGE_MS = 5 * 60_000;
    private final Run run = new Run("week");
    private final Page[] page = new Page[1];

    public WeekWorker(Context context, WorkerParameters params) { super(context, params); }

    @Override public Result doWork() {
        Week.visit(getApplicationContext(), run, page, false, PAGE_MS, this::isStopped);
        return Result.success();
    }

    @Override public void onStopped() {
        run.add("stopped", "yes", "reason " + getStopReason());
        if (page[0] != null) page[0].stop();
    }
}
