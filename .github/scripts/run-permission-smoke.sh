#!/usr/bin/env bash
set -euo pipefail
apk="$1"
sdk="$ANDROID_HOME"
bt="$(dirname "$(find "$sdk/build-tools" -name apksigner | sort -V | tail -1)")"
jar="$sdk/platforms/android-36/android.jar"
tmp="$(mktemp -d)"
trap 'adb logcat -d -t 1500 > "$RUNNER_TEMP/permission-smoke-logcat.txt" || true; adb emu kill || true; rm -rf "$tmp"' EXIT
test -f "$jar"
mkdir -p "$tmp/classes" "$tmp/dex"
cat > "$tmp/AndroidManifest.xml" <<'EOF'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.airtrueiq.airaware.qualitysmoke">
    <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="35"/>
    <application android:label="Permission smoke test" android:hasCode="true"/>
    <instrumentation android:name=".PermissionSmoke" android:targetPackage="com.airtrueiq.airaware.qualitytest2" android:functionalTest="true"/>
</manifest>
EOF
javac -source 8 -target 8 -classpath "$jar" -d "$tmp/classes" .github/scripts/PermissionSmoke.java
"$bt/d8" --lib "$jar" --min-api 24 --output "$tmp/dex" $(find "$tmp/classes" -name '*.class')
"$bt/aapt" package -f -M "$tmp/AndroidManifest.xml" -I "$jar" -F "$tmp/unsigned.apk"
(cd "$tmp/dex" && zip -q "$tmp/unsigned.apk" classes.dex)
"$bt/zipalign" -f 4 "$tmp/unsigned.apk" "$tmp/aligned.apk"
"$bt/apksigner" sign --ks "$HOME/.android/debug.keystore" --ks-pass pass:android --key-pass pass:android --ks-key-alias androiddebugkey --out "$tmp/smoke.apk" "$tmp/aligned.apk"
"$bt/apksigner" verify "$tmp/smoke.apk"

# GitHub hosted Linux x86_64 runner, hardware accelerated Android 15 image.
sudo chmod 666 /dev/kvm
image="system-images;android-35;google_apis;x86_64"
sdkmanager "$image"
echo no | avdmanager create avd --force --name airaware_permission_ci --package "$image" --device pixel_6
"$sdk/emulator/emulator" -avd airaware_permission_ci -no-window -no-audio -no-snapshot -gpu swiftshader_indirect -no-boot-anim > "$RUNNER_TEMP/permission-emulator.log" 2>&1 &
timeout 240 adb wait-for-device
timeout 240 bash -c 'until [ "$(adb shell getprop sys.boot_completed | tr -d "\r")" = 1 ]; do sleep 3; done'
adb shell input keyevent 82
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb install "$apk"
adb install "$tmp/smoke.apk"
adb logcat -c
timeout 150 adb shell am instrument -w -r com.airtrueiq.airaware.qualitysmoke/.PermissionSmoke | tee "$RUNNER_TEMP/permission-smoke.txt"
grep -F 'PERMISSION_SMOKE_PASS:' "$RUNNER_TEMP/permission-smoke.txt"
if grep -qE 'PERMISSION_SMOKE_FAIL:|Process crashed|INSTRUMENTATION_FAILED' "$RUNNER_TEMP/permission-smoke.txt"; then exit 1; fi
