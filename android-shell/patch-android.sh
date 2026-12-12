#!/usr/bin/env bash
# Runs after `npx cap add android`: adds FREX's native SOS code, permissions,
# icon and splash screen to the generated Android project.
set -euo pipefail
cd "$(dirname "$0")"

PKG=android/app/src/main/java/ng/frex/app
mkdir -p "$PKG"
cp native/FrexSosPlugin.java "$PKG/"
cp native/MainActivity.java "$PKG/"

MAN=android/app/src/main/AndroidManifest.xml
perl -0pi -e 's#(\s*<application)#\n    <uses-permission android:name="android.permission.SEND_SMS" />\n    <uses-permission android:name="android.permission.CALL_PHONE" />\n    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />\n    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />\n    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-permission android:name="android.permission.RECORD_AUDIO" />\n    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />\n    <uses-permission android:name="android.permission.VIBRATE" />\n    <uses-feature android:name="android.hardware.telephony" android:required="false" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n$1#' "$MAN"

RES=android/app/src/main/res
rm -rf "$RES/mipmap-anydpi-v26"
for d in "$RES"/mipmap-*; do
  cp ../public/icon-192.png "$d/ic_launcher.png"
  cp ../public/icon-192.png "$d/ic_launcher_round.png"
  rm -f "$d/ic_launcher_foreground.png"
done
find "$RES" -name 'splash.png' -exec cp res/splash.png {} \;

echo "--- manifest permissions"
grep -n "uses-permission\|uses-feature" "$MAN"
