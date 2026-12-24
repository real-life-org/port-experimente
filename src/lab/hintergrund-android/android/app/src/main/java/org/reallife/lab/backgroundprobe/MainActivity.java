package org.reallife.lab.backgroundprobe;

import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.text.DateFormat;
import java.util.Date;

/** The app's screen: what this is, a button that takes the messages of the week, and one that deletes the keys. Showing
 *  the app does nothing by itself, since another app could do that. Everything else is driven from the laptop. */
public final class MainActivity extends Activity {
    private static final long COLLECT_MS = 60_000;
    private static final String WHAT = "Background probe. A test instrument with test accounts, for test devices only.\n\n";
    private TextView text;
    private Button take;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        text = new TextView(this);
        take = new Button(this);
        take.setText("Take the messages");
        take.setOnClickListener((v) -> { say("Taking the messages …"); take.setEnabled(false); new Thread(this::collect).start(); });
        Button delete = new Button(this);
        delete.setText("Stop and delete the keys");
        delete.setOnClickListener((v) -> { say("Stopping …"); new Thread(() -> say(attempt() ? "Stopped. The keys are deleted." : "The keys were not deleted.")).start(); });
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setFitsSystemWindows(true);
        // the system's insets take the place of the box's padding
        LinearLayout.LayoutParams side = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        side.setMargins(48, 24, 48, 24);
        for (View v : new View[] {text, take, delete}) box.addView(v, side);
        setContentView(box);
    }

    @Override protected void onResume() {
        super.onResume();
        say(Week.running(this) ? "The week is running. Press the button to take the messages." : "Ready.");
    }

    /** Asks only now whether a week is running: it may have started while this screen was already showing. */
    private void collect() {
        if (!Week.running(this)) { say("No week is running."); return; }
        Run run = new Run("week");
        Week.visit(getApplicationContext(), run, new Page[1], true, COLLECT_MS, () -> false);
        int taken = run.visits().values().stream().mapToInt(Run.Visit::released).sum();
        say("Taken at " + DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date()) + ": " + run.visits().size() + " accounts reached, " + taken + " messages.\nYou can close the app now.");
    }

    private boolean attempt() { try { Week.stop(getApplicationContext()); return true; } catch (Exception e) { return false; } }
    private void say(String s) { runOnUiThread(() -> { text.setText(WHAT + s); take.setEnabled(true); }); }
}
