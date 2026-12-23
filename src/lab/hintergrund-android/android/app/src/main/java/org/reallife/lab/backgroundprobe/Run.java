package org.reallife.lab.backgroundprobe;

import java.util.Map;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

/** One run of the job (or one making of the account) in the log. After its end nothing is written under it any more. */
final class Run {
    /** What the page may note, and which fields of it are copied. */
    private static final Map<String, String[]> NOTES = Map.of(
        "js", new String[] {}, "webcrypto", new String[] {}, "signin", new String[] {},
        "status", new String[] {"count"}, "fetch", new String[] {"ids"}, "account", new String[] {"did"});

    final String id = UUID.randomUUID().toString();
    private final String scene;
    private boolean ended;
    private int count;

    Run(String scene) { this.scene = scene; }

    synchronized void add(String kind, JSONObject fields) {
        if (ended) return;
        try { Probe.log().add(kind, fields.put("run", id).put("scene", scene)); } catch (JSONException e) { throw new IllegalStateException(e); }
        if (kind.equals("end")) ended = true;
    }

    void add(String kind, String outcome, String why) {
        try {
            JSONObject f = new JSONObject().put("outcome", outcome);
            if (why != null) f.put("why", why);
            add(kind, f);
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    synchronized void note(String kind, String step) {
        String[] fields = NOTES.get(kind);
        if (fields == null) return;
        try {
            JSONObject in = new JSONObject(step), out = new JSONObject().put("outcome", in.getString("outcome"));
            if (in.has("why")) { String why = in.getString("why"); out.put("why", why.substring(0, Math.min(120, why.length()))); }
            if (in.has("code")) { String code = in.getString("code"); if (code.matches("[a-z-]{1,20}")) out.put("code", code); }
            for (String f : fields) if (in.has(f)) out.put(f, in.get(f));
            add(kind, out);
            if (!ended && kind.equals("status") && in.getString("outcome").equals("yes")) count = in.getInt("count");
        } catch (JSONException e) { add(kind, "open", "an unreadable note of the page"); }
    }

    /** How many messages the mediator said are waiting, in this run. */
    synchronized int waiting() { return count; }
}
