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
