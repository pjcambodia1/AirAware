package com.airtrueiq.airaware.qualitysmoke;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.accessibilityservice.AccessibilityServiceInfo;
import org.json.JSONArray;
import org.json.JSONObject;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.WebView;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

public final class PermissionSmoke extends Instrumentation {
    private WebView web;
    private Activity activity;
    private static final long WAIT = 30000;

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            Intent intent = getTargetContext().getPackageManager()
                .getLaunchIntentForPackage(getTargetContext().getPackageName());
            if (intent == null) throw new AssertionError("Launch activity not found");
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity = startActivitySync(intent);
            runOnMainSync(() -> web = findWebView(activity.getWindow().getDecorView()));
            if (web == null) throw new AssertionError("WebView missing");
            long deadline = SystemClock.uptimeMillis() + WAIT;
            while (!"true".equals(js("Boolean(window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Camera && Capacitor.Plugins.Geolocation)"))) {
                if (SystemClock.uptimeMillis() > deadline) throw new AssertionError("Bridge not ready");
                SystemClock.sleep(500);
            }
            AccessibilityServiceInfo info = getUiAutomation().getServiceInfo();
            info.flags |= AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;
            getUiAutomation().setServiceInfo(info);
            for (String name : new String[]{"Camera", "Geolocation"}) {
                String initial = call(name, "checkPermissions", "{}", false);
                String alias = name.equals("Camera") ? "camera" : "location";
                if ("granted".equals(state(initial, alias))) throw new AssertionError(name + " unexpectedly already granted: " + initial);
                String params = name.equals("Camera") ? "{permissions:['camera']}" : "{permissions:['location']}";
                String grant = call(name, "requestPermissions", params, true);
                if (!"granted".equals(state(grant, alias))) throw new AssertionError(name + " permission not granted: " + grant);
                String after = call(name, "checkPermissions", "{}", false);
                if (!"granted".equals(state(after, alias))) throw new AssertionError(name + " post-grant state: " + after);
                result.putString(name, "PASS: " + initial + " -> " + grant + " -> " + after);
            }
            result.putString("stream", "\nPERMISSION_SMOKE_PASS: Camera and Geolocation runtime dialogs, callbacks and permission checks\n");
            finish(Activity.RESULT_OK, result);
        } catch (Throwable error) {
            result.putString("stream", "\nPERMISSION_SMOKE_FAIL: " + error + "\n");
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private static String state(String response, String alias) throws Exception {
        String json = new JSONArray("[" + response + "]").getString(0);
        return new JSONObject(json).getJSONObject("ok").getString(alias);
    }

    private static WebView findWebView(View view) {
        if (view instanceof WebView) return (WebView)view;
        if (view instanceof ViewGroup) {
            ViewGroup parent = (ViewGroup)view;
            for (int i=0; i<parent.getChildCount(); i++) {
                WebView found = findWebView(parent.getChildAt(i));
                if (found != null) return found;
            }
        }
        return null;
    }

    private String js(String expression) throws Exception {
        AtomicReference<String> result = new AtomicReference<>();
        CountDownLatch latch = new CountDownLatch(1);
        runOnMainSync(() -> web.evaluateJavascript(expression, value -> {
            result.set(value);
            latch.countDown();
        }));
        if (!latch.await(8, TimeUnit.SECONDS)) throw new AssertionError("WebView evaluation timed out");
        return result.get();
    }

    private String call(String plugin, String method, String params, boolean grant) throws Exception {
        js("window.__aaPermissionResult=null; (async()=>{try{window.__aaPermissionResult={ok:await Capacitor.Plugins."
            + plugin + "." + method + "(" + params + ")};}catch(e){window.__aaPermissionResult={error:String(e)};}})(); true");
        long deadline = SystemClock.uptimeMillis() + WAIT;
        boolean clicked = false;
        while (SystemClock.uptimeMillis() < deadline) {
            if (grant && !clicked) clicked = clickAllow(getUiAutomation());
            String response = js("window.__aaPermissionResult===null?null:JSON.stringify(window.__aaPermissionResult)");
            if (response != null && !"null".equals(response)) {
                if (grant && !clicked) throw new AssertionError(plugin + " did not show a fresh permission dialog: " + response);
                if (response.contains("error")) throw new AssertionError(plugin + "." + method + ": " + response);
                return response;
            }
            SystemClock.sleep(400);
        }
        throw new AssertionError(plugin + "." + method + " timed out; clickedAllow=" + clicked);
    }

    private static boolean clickAllow(UiAutomation ui) {
        AccessibilityNodeInfo root = ui.getRootInActiveWindow();
        return root != null && clickNode(root);
    }
    private static boolean clickNode(AccessibilityNodeInfo node) {
        if (node == null) return false;
        String id = node.getViewIdResourceName();
        if (id != null && (id.endsWith(":id/permission_allow_foreground_only_button") ||
                           id.endsWith(":id/permission_allow_button") ||
                           id.endsWith(":id/permission_allow_one_time_button"))) {
            return node.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        }
        for (int i=0; i<node.getChildCount(); i++) if (clickNode(node.getChild(i))) return true;
        return false;
    }
}
