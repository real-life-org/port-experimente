package org.reallife.lab.backgroundprobe;

import android.app.KeyguardManager;
import android.content.Context;
import android.os.PowerManager;
import android.os.Process;
import android.os.SystemClock;
import android.provider.Settings;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/** The log on the device, one JSON object a line, each on disk before the next step. Every entry carries both clocks,
 *  the count of the device's starts, the process and what the system says about the device at that moment. No key, token
 *  or message ever gets here: the page's notes pass Run.note, which copies named fields only. */
final class RunLog {
    static final String FILE = "log.jsonl";
    private final Context context;

    RunLog(Context context) { this.context = context; }

    synchronized void add(String kind, JSONObject fields) {
        try {
            JSONObject state = new JSONObject()
                .put("locked", context.getSystemService(KeyguardManager.class).isDeviceLocked())
                .put("idle", context.getSystemService(PowerManager.class).isDeviceIdleMode())
                .put("screen", context.getSystemService(PowerManager.class).isInteractive())
                .put("visible", Probe.visible > 0);
            fields.put("kind", kind).put("up", SystemClock.elapsedRealtime()).put("at", System.currentTimeMillis())
                .put("process", Probe.PROCESS).put("pid", Process.myPid()).put("boot", Settings.Global.getInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, -1)).put("state", state);
            try (FileOutputStream out = new FileOutputStream(new File(context.getFilesDir(), FILE), true)) {
                out.write((fields + "\n").getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            }
        } catch (JSONException | IOException e) {
            throw new IllegalStateException("the log cannot be written", e);
        }
    }
}
