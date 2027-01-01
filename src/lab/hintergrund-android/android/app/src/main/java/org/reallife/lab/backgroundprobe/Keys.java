package org.reallife.lab.backgroundprobe;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyStore;
import java.security.SecureRandom;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** The seeds of the test accounts (one, or the numbered ones of the week), each closed under a key of its own in the Android keystore, which asks for no confirmation and does not
 *  need the device to be unlocked. That is the relaxation under test; a product would not do it by default. */
final class Keys {
    private static final String ALIAS = "background-probe", SEED = "seed", IV = "iv";

    /** The keystore was asked and holds no key, and no closed seed is there either: the account was deleted. */
    static final class Absent extends Exception { }

    private static KeyStore store() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        return ks;
    }
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("account", Context.MODE_PRIVATE); }

    /** A new account; whatever was there before is gone. */
    static void create(Context c) throws Exception { delete(c); add(c, ""); }

    /** The accounts of the week, 0 to n - 1; whatever was there before is gone. */
    static void create(Context c, int n) throws Exception { delete(c); for (int i = 0; i < n; i++) add(c, "-" + i); }

    private static void add(Context c, String slot) throws Exception {
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(ALIAS + slot, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).setUserAuthenticationRequired(false).setUnlockedDeviceRequired(false).build());
        SecretKey key = g.generateKey();
        byte[] seed = new byte[32];
        new SecureRandom().nextBytes(seed);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key);
        byte[] closed = cipher.doFinal(seed);
        java.util.Arrays.fill(seed, (byte) 0);
        if (!prefs(c).edit().putString(SEED + slot, Base64.encodeToString(closed, Base64.NO_WRAP)).putString(IV + slot, Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP)).commit())
            throw new IllegalStateException("the account was not stored");
    }

    static byte[] read(Context c) throws Exception { return read(c, ""); }
    /** The one with this number. */
    static byte[] readOne(Context c, int i) throws Exception { return read(c, "-" + i); }

    static byte[][] read(Context c, int n) throws Exception {
        byte[][] seeds = new byte[n][];
        for (int i = 0; i < n; i++) seeds[i] = read(c, "-" + i);
        return seeds;
    }

    private static byte[] read(Context c, String slot) throws Exception {
        String seed = prefs(c).getString(SEED + slot, null), iv = prefs(c).getString(IV + slot, null);
        java.security.Key key = store().getKey(ALIAS + slot, null);
        if (key == null && seed == null && iv == null) throw new Absent();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
        return cipher.doFinal(Base64.decode(seed, Base64.NO_WRAP));
    }

    static void delete(Context c) throws Exception {
        KeyStore ks = store();
        for (String alias : java.util.Collections.list(ks.aliases())) if (alias.startsWith(ALIAS)) ks.deleteEntry(alias);
        if (!prefs(c).edit().clear().commit()) throw new IllegalStateException("the account was not deleted");
    }
}
