# Capacitor loads these plugins by their class names, and the JavaScript bridge
# identifies public methods and callback annotations at runtime.
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

-keep class com.capacitorjs.plugins.camera.CameraPlugin { *; }
-keep class com.capacitorjs.plugins.geolocation.GeolocationPlugin { *; }

-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
}
# The Capacitor Android library also supplies consumer ProGuard rules.
# Do not globally suppress missing-class or warning diagnostics.

# R8 full mode must retain runtime annotation interfaces themselves, not just
# their attributes; permission state is read through reflective annotations.
-keep @interface com.getcapacitor.annotation.** { *; }
-keep @interface com.getcapacitor.PluginMethod { *; }
-keep @interface com.getcapacitor.NativePlugin { *; }

# Preserve the small shared native bridge and both permission-protected plugins.
# Other Android libraries remain eligible for R8 shrinking and obfuscation.
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.plugins.camera.** { *; }
-keep class com.capacitorjs.plugins.geolocation.** { *; }
