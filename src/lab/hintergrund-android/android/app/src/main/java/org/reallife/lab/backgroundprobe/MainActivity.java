package org.reallife.lab.backgroundprobe;

import android.app.Activity;
import android.os.Bundle;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.text.DateFormat;
import java.util.Date;

/** The app's screen: what this is, and a button that deletes the keys. In the week, opening it takes the messages, as
 *  opening a messenger does. Everything else is driven from the laptop. */
public final class MainActivity extends Activity {
    private static final long COLLECT_MS = 60_000;
    private static final String WHAT = "Background probe. A test instrument with test accounts, for test devices only.\n\n";
    private TextView text;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        text = new TextView(this);
        text.setText(WHAT);
        Button delete = new Button(this);
        delete.setText("Stop and delete the keys");
        delete.setOnClickListener((v) -> new Thread(() -> say(attempt() ? "Stopped. The keys are deleted." : "The keys were not deleted.")).start());
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setFitsSystemWindows(true);
        box.addView(text);
        box.addView(delete);
        // the system's insets take the place of the box's padding
        LinearLayout.LayoutParams side = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        side.setMargins(48, 24, 48, 24);
        text.setLayoutParams(side);
        delete.setLayoutParams(side);
        setContentView(box);
    }

    private boolean attempt() { try { Week.stop(getApplicationContext()); return true; } catch (Exception e) { return false; } }
    private void say(String s) { runOnUiThread(() -> text.setText(WHAT + s)); }

    /** Every time the app comes to the front, also right after it was left. */
    @Override protected void onResume() {
        super.onResume();
        if (!Week.running(this)) return;
        say("The week is running. Taking the messages …");
        new Thread(() -> {
            Run run = new Run("week");
            Week.visit(getApplicationContext(), run, new Page[1], true, COLLECT_MS, () -> false);
            int taken = run.visits().values().stream().mapToInt(Run.Visit::released).sum();
            say("The week is running.\nOpened at " + DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date()) + ": "
                + run.visits().size() + " accounts reached, " + taken + " messages taken.\nYou can close the app now.");
        }).start();
    }
}
