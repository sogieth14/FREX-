package ng.frex.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.telephony.PhoneNumberUtils;
import android.telephony.TelephonyManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.telephony.SmsManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

/**
 * FREX SOS: sends the emergency text straight from the SIM (no data, no tap)
 * and reads GPS without data. Called from the web app via lib/client/native.ts.
 */
@CapacitorPlugin(
    name = "FrexSos",
    permissions = {
        @Permission(alias = "sms", strings = { Manifest.permission.SEND_SMS }),
        @Permission(alias = "phone", strings = { Manifest.permission.CALL_PHONE }),
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION })
    }
)
public class FrexSosPlugin extends Plugin {

    private JSObject states() {
        JSObject r = new JSObject();
        r.put("sms", getPermissionState("sms").toString());
        r.put("location", getPermissionState("location").toString());
        r.put("phone", getPermissionState("phone").toString());
        return r;
    }

    private boolean granted(String alias) {
        return getPermissionState(alias) == PermissionState.GRANTED;
    }

    @PluginMethod
    public void checkAll(PluginCall call) {
        call.resolve(states());
    }

    @PluginMethod
    public void requestAll(PluginCall call) {
        if (granted("sms") && granted("location") && granted("phone")) {
            call.resolve(states());
            return;
        }
        requestAllPermissions(call, "allDone");
    }

    @PermissionCallback
    private void allDone(PluginCall call) {
        call.resolve(states());
    }

    // ---------------------------------------------------------------- SMS

    @PluginMethod
    public void send(PluginCall call) {
        if (!granted("sms")) {
            requestPermissionForAlias("sms", call, "smsDone");
            return;
        }
        doSend(call);
    }

    @PermissionCallback
    private void smsDone(PluginCall call) {
        if (granted("sms")) doSend(call);
        else call.reject("SMS permission was not given.");
    }

    private void doSend(PluginCall call) {
        JSArray phones = call.getArray("phones");
        String message = call.getString("message", "");
        if (phones == null || phones.length() == 0 || message == null || message.isEmpty()) {
            call.reject("No phone numbers or message.");
            return;
        }
        SmsManager sms;
        if (Build.VERSION.SDK_INT >= 31) sms = getContext().getSystemService(SmsManager.class);
        else sms = SmsManager.getDefault();
        if (sms == null) {
            call.reject("This phone can't send SMS.");
            return;
        }
        ArrayList<String> parts = sms.divideMessage(message);
        int sent = 0;
        JSArray failed = new JSArray();
        for (int i = 0; i < phones.length(); i++) {
            String to = phones.optString(i, "").replaceAll("[^0-9+]", "");
            if (to.isEmpty()) continue;
            try {
                sms.sendMultipartTextMessage(to, null, parts, null, null);
                sent++;
            } catch (Exception e) {
                failed.put(to);
            }
        }
        JSObject r = new JSObject();
        r.put("sent", sent);
        r.put("failed", failed);
        call.resolve(r);
    }

    // --------------------------------------------------------------- Call

    /**
     * Calls the number. Android only lets apps place a call straight away for
     * ordinary numbers (CALL_PHONE). Numbers the SIM/network lists as emergency
     * numbers (112 always) are blocked for apps by Android itself, so for those
     * the phone dialer opens with the number typed in and one tap rings it.
     */
    @PluginMethod
    public void call(PluginCall call) {
        if (!granted("phone")) {
            requestPermissionForAlias("phone", call, "phoneDone");
            return;
        }
        doCall(call);
    }

    @PermissionCallback
    private void phoneDone(PluginCall call) {
        doCall(call);
    }

    private void doCall(PluginCall call) {
        String number = call.getString("number", "112").replaceAll("[^0-9+]", "");
        boolean emergency = false;
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                TelephonyManager tm = (TelephonyManager) getContext().getSystemService(Context.TELEPHONY_SERVICE);
                if (tm != null) emergency = tm.isEmergencyNumber(number);
            } else {
                emergency = PhoneNumberUtils.isEmergencyNumber(number);
            }
        } catch (Exception ignored) {
        }
        boolean direct = granted("phone") && !emergency;
        Intent intent = new Intent(direct ? Intent.ACTION_CALL : Intent.ACTION_DIAL, Uri.parse("tel:" + number));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getActivity().startActivity(intent);
        } catch (Exception e) {
            call.reject("Could not open the phone app.");
            return;
        }
        JSObject r = new JSObject();
        r.put("direct", direct);
        r.put("emergency", emergency);
        r.put("number", number);
        call.resolve(r);
    }

    // ----------------------------------------------------------- Location

    @PluginMethod
    public void locate(PluginCall call) {
        if (!granted("location")) {
            requestPermissionForAlias("location", call, "locationDone");
            return;
        }
        doLocate(call);
    }

    @PermissionCallback
    private void locationDone(PluginCall call) {
        if (granted("location")) doLocate(call);
        else call.reject("Location permission was not given.");
    }

    @SuppressWarnings("MissingPermission")
    private void doLocate(final PluginCall call) {
        final LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) {
            call.reject("No location service.");
            return;
        }
        final int timeout = call.getInt("timeoutMs", 8000);
        Location best = null;
        for (String p : lm.getProviders(true)) {
            try {
                Location l = lm.getLastKnownLocation(p);
                if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
            } catch (SecurityException ignored) {
            }
        }
        final Location last = best;
        if (last != null && System.currentTimeMillis() - last.getTime() < 120000) {
            call.resolve(toJs(last));
            return;
        }
        final boolean[] done = { false };
        final LocationListener listener = new LocationListener() {
            @Override
            public void onLocationChanged(Location l) {
                if (done[0]) return;
                done[0] = true;
                lm.removeUpdates(this);
                call.resolve(toJs(l));
            }

            @Override
            public void onStatusChanged(String provider, int status, Bundle extras) {}

            @Override
            public void onProviderEnabled(String provider) {}

            @Override
            public void onProviderDisabled(String provider) {}
        };
        try {
            if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0L, 0f, listener, Looper.getMainLooper());
            }
            if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 0L, 0f, listener, Looper.getMainLooper());
            }
        } catch (SecurityException e) {
            call.reject("Location permission was not given.");
            return;
        }
        new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
            @Override
            public void run() {
                if (done[0]) return;
                done[0] = true;
                lm.removeUpdates(listener);
                if (last != null) call.resolve(toJs(last));
                else call.reject("No GPS fix yet.");
            }
        }, timeout);
    }

    private JSObject toJs(Location l) {
        JSObject r = new JSObject();
        r.put("lat", l.getLatitude());
        r.put("lng", l.getLongitude());
        r.put("accuracy", l.getAccuracy());
        r.put("ageMs", System.currentTimeMillis() - l.getTime());
        return r;
    }

    /** Haptics: plays an on/off pattern in ms ({ pattern: [on, off, on, ...] }) on the vibration motor. */
    @PluginMethod
    public void haptic(PluginCall call) {
        try {
            JSArray arr = call.getArray("pattern");
            int n = arr == null ? 0 : arr.length();
            if (n == 0) { call.resolve(); return; }
            long[] timings = new long[n + 1];
            timings[0] = 0; // start straight away
            for (int i = 0; i < n; i++) timings[i + 1] = Math.max(0, Math.min(1000, arr.getLong(i)));
            Vibrator v;
            if (Build.VERSION.SDK_INT >= 31) {
                VibratorManager vm = (VibratorManager) getContext().getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                v = vm == null ? null : vm.getDefaultVibrator();
            } else {
                v = (Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (v == null || !v.hasVibrator()) { call.resolve(); return; }
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(timings, -1));
            else v.vibrate(timings, -1);
            call.resolve();
        } catch (Exception e) {
            call.reject("Vibration failed: " + e.getMessage());
        }
    }
}