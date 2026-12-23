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

/** The seed of the test account, closed under a key of the Android keystore that asks for no confirmation and does not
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

    /** A new account; the one before is gone. */
    static void create(Context c) throws Exception {
        delete(c);
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).setUserAuthenticationRequired(false).setUnlockedDeviceRequired(false).build());
        SecretKey key = g.generateKey();
        byte[] seed = new byte[32];
        new SecureRandom().nextBytes(seed);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key);
        byte[] closed = cipher.doFinal(seed);
        java.util.Arrays.fill(seed, (byte) 0);
        if (!prefs(c).edit().putString(SEED, Base64.encodeToString(closed, Base64.NO_WRAP)).putString(IV, Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP)).commit())
            throw new IllegalStateException("the account was not stored");
    }

    static byte[] read(Context c) throws Exception {
        String seed = prefs(c).getString(SEED, null), iv = prefs(c).getString(IV, null);
        java.security.Key key = store().getKey(ALIAS, null);
        if (key == null && seed == null && iv == null) throw new Absent();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
        return cipher.doFinal(Base64.decode(seed, Base64.NO_WRAP));
    }

    static void delete(Context c) throws Exception {
        store().deleteEntry(ALIAS);
        if (!prefs(c).edit().clear().commit()) throw new IllegalStateException("the account was not deleted");
    }
}
