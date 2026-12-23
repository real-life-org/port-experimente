package org.reallife.lab.backgroundprobe;

import android.app.Activity;
import android.os.Bundle;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** The app's screen: what this is, and a button that deletes the key. Everything else is driven from the laptop. */
public final class MainActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        TextView text = new TextView(this);
        text.setText("Background probe. A test instrument with a test account, for test devices only.");
        Button delete = new Button(this);
        delete.setText("Delete the key");
        delete.setOnClickListener((v) -> { try { Keys.delete(this); text.setText("The key is deleted."); } catch (Exception e) { text.setText("The key was not deleted."); } });
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(48, 200, 48, 48);
        box.addView(text);
        box.addView(delete);
        setContentView(box);
    }
}
