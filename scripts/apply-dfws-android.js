import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ANDROID_MAIN = path.join(ROOT, 'android', 'app', 'src', 'main');
const JAVA_DIR = path.join(ANDROID_MAIN, 'java', 'be', 'dualsfwshield', 'dfwmaps');
const MANIFEST_PATH = path.join(ANDROID_MAIN, 'AndroidManifest.xml');
const GRADLE_PATH = path.join(ROOT, 'android', 'app', 'build.gradle');
const SCHEME = 'dfws-dfwmaps';

if (!fs.existsSync(ANDROID_MAIN)) {
  console.error('[DFWS] android/app/src/main not found.');
  process.exit(1);
}

fs.mkdirSync(JAVA_DIR, { recursive: true });

fs.writeFileSync(
  path.join(JAVA_DIR, 'DFWSLauncherPlugin.java'),
  `package be.dualsfwshield.dfwmaps;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "DFWSLauncher")
public class DFWSLauncherPlugin extends Plugin {

    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        if (url == null) return null;
        String scheme = url.getScheme();
        if (scheme == null) return null;
        if (scheme.equals("http") || scheme.equals("https")) {
            String host = url.getHost();
            if (host != null && !host.equals("localhost") && !host.equals("127.0.0.1")) {
                try {
                    Intent i = new Intent(Intent.ACTION_VIEW, url);
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(i);
                    return true;
                } catch (Throwable ignored) {}
            }
        }
        return null;
    }

    @PluginMethod
    public void isInstalled(PluginCall call) {
        JSArray ids = call.getArray("packageIds");
        String single = call.getString("packageId");
        PackageManager pm = getContext().getPackageManager();
        String found = null;
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                String p = ids.optString(i, null);
                if (p != null && isPkgInstalled(pm, p)) { found = p; break; }
            }
        } else if (single != null && isPkgInstalled(pm, single)) {
            found = single;
        }
        JSObject ret = new JSObject();
        ret.put("installed", found != null);
        ret.put("packageId", found);
        call.resolve(ret);
    }

    @PluginMethod
    public void openApp(PluginCall call) {
        JSArray ids = call.getArray("packageIds");
        String scheme = call.getString("scheme", "");
        String syncToken = call.getString("syncToken", "");
        String fallbackUrl = call.getString("url", "");
        PackageManager pm = getContext().getPackageManager();

        String installedPkg = null;
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                String p = ids.optString(i, null);
                if (p != null && isPkgInstalled(pm, p)) { installedPkg = p; break; }
            }
        }

        if (installedPkg != null) {
            if (scheme != null && !scheme.isEmpty() && syncToken != null && !syncToken.isEmpty()) {
                try {
                    Uri deepUri = Uri.parse(scheme + "://open?dfws_sync=" + Uri.encode(syncToken));
                    Intent deepIntent = new Intent(Intent.ACTION_VIEW, deepUri);
                    deepIntent.setPackage(installedPkg);
                    deepIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    if (deepIntent.resolveActivity(pm) != null) {
                        getContext().startActivity(deepIntent);
                        JSObject ret = new JSObject();
                        ret.put("opened", true);
                        ret.put("mode", "deep-link");
                        ret.put("packageId", installedPkg);
                        call.resolve(ret);
                        return;
                    }
                } catch (Throwable ignored) {}
            }
            Intent launchIntent = pm.getLaunchIntentForPackage(installedPkg);
            if (launchIntent != null) {
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(launchIntent);
                JSObject ret = new JSObject();
                ret.put("opened", true);
                ret.put("mode", "native");
                ret.put("packageId", installedPkg);
                call.resolve(ret);
                return;
            }
        }

        if (fallbackUrl != null && !fallbackUrl.isEmpty()) {
            try {
                Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl));
                browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(browserIntent);
                JSObject ret = new JSObject();
                ret.put("opened", true);
                ret.put("mode", "browser");
                call.resolve(ret);
                return;
            } catch (Throwable err) {
                call.reject("Unable to open URL", err.getMessage());
                return;
            }
        }
        call.reject("App not installed and no fallback URL");
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String rawName = call.getString("filename", "dfws-export.json");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String data = call.getString("data", "");
        String encoding = call.getString("encoding", "utf8");

        if (data == null) {
            call.reject("Missing file data");
            return;
        }

        String safeName = new File(rawName != null ? rawName : "dfws-export.json").getName()
            .replace('/', '_')
            .replace('\\\\', '_')
            .trim();
        if (safeName.isEmpty()) {
            safeName = "dfws-export.json";
        }

        byte[] bytes;
        try {
            if ("base64".equalsIgnoreCase(encoding)) {
                String cleanB64 = data;
                int commaIdx = cleanB64.indexOf(',');
                if (cleanB64.startsWith("data:") && commaIdx != -1) {
                    cleanB64 = cleanB64.substring(commaIdx + 1);
                }
                bytes = Base64.decode(cleanB64, Base64.DEFAULT);
            } else {
                bytes = data.getBytes(StandardCharsets.UTF_8);
            }
        } catch (Throwable err) {
            call.reject("Failed to encode file data", err.getMessage());
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                ContentResolver resolver = getContext().getContentResolver();
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri != null) {
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) {
                            throw new IOException("Unable to open MediaStore output stream");
                        }
                        out.write(bytes);
                        out.flush();
                    }
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    resolver.update(uri, done, null, null);

                    JSObject ret = new JSObject();
                    ret.put("saved", true);
                    ret.put("mode", "downloads");
                    ret.put("filename", safeName);
                    ret.put("uri", uri.toString());
                    call.resolve(ret);
                    return;
                }
            } catch (Throwable ignored) {
                // Fall back to FileProvider share sheet below
            }
        }

        try {
            File outDir = new File(getContext().getCacheDir(), "exports");
            if (!outDir.exists()) {
                outDir.mkdirs();
            }
            File outFile = new File(outDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(bytes);
                fos.flush();
            }
            Uri shareUri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                outFile
            );
            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType(mimeType);
            shareIntent.putExtra(Intent.EXTRA_STREAM, shareUri);
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            Intent chooser = Intent.createChooser(shareIntent, safeName);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("saved", true);
            ret.put("mode", "share");
            ret.put("filename", safeName);
            call.resolve(ret);
        } catch (Throwable err) {
            call.reject("Unable to save or share file", err.getMessage());
        }
    }

    private boolean isPkgInstalled(PackageManager pm, String p) {
        try {
            pm.getPackageInfo(p, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }
}
`,
  'utf8'
);

fs.writeFileSync(
  path.join(JAVA_DIR, 'MainActivity.java'),
  `package be.dualsfwshield.dfwmaps;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DFWWidgetPlugin.class);
        registerPlugin(GlyphMatrixPlugin.class);
        registerPlugin(DFWSLauncherPlugin.class);
        super.onCreate(savedInstanceState);
        handleSyncIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleSyncIntent(intent);
    }

    private void handleSyncIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data == null) return;
        String token = data.getQueryParameter("dfws_sync");
        if (token != null && !token.isEmpty() && getBridge() != null && getBridge().getWebView() != null) {
            String quoted = JSONObject.quote(token);
            getBridge().getWebView().post(() ->
                getBridge().eval("window.DFWSEngine && window.DFWSEngine.applySyncToken && window.DFWSEngine.applySyncToken(" + quoted + ");", null)
            );
        }
    }
}
`,
  'utf8'
);

if (fs.existsSync(MANIFEST_PATH)) {
  let manifest = fs.readFileSync(MANIFEST_PATH, 'utf8');
  if (!manifest.includes('android:scheme="' + SCHEME + '"')) {
    const deepFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${SCHEME}" android:host="open" />
            </intent-filter>`;
    manifest = manifest.replace('</activity>', deepFilter + '\n        </activity>');
  }
  if (!manifest.includes('<queries>')) {
    const pkgs = ["be.dualsfwshield.dfwstore","be.beerdex.app.online","be.beerdex.app.offline","co.median.android.yeenpjz","com.dualsfwshield.dfwatch","org.dfwol.app","be.dualsfwshield.dfwshare","be.dualsfwshield.dfwmaps","be.dualsfwshield.dfwvoid","be.dualsfwshield.dfwupdown","be.dualsfwshield.dfwcode","be.dualsfwshield.dfwblur","be.dualsfwshield.dfwchess","be.dualsfwshield.dfwbureacracy","be.dualsfwshield.dfwmeteo","be.dualsfwshield.dfwspotify","be.dualsfwshield.dfwprofiler","be.dualsfwshield.dfwpersona"].map((id) => `        <package android:name="${id}" />`).join('\n');
    manifest = manifest.replace('</manifest>', `\n    <queries>\n${pkgs}\n        <intent><action android:name="android.intent.action.VIEW" /><category android:name="android.intent.category.BROWSABLE" /><data android:scheme="https" /></intent>\n    </queries>\n</manifest>`);
  }
  fs.writeFileSync(MANIFEST_PATH, manifest, 'utf8');
}

if (fs.existsSync(GRADLE_PATH)) {
  let gradle = fs.readFileSync(GRADLE_PATH, 'utf8');
  const runNum = Number(process.env.RUN_NUM || process.env.GITHUB_RUN_NUMBER || '1');
  const versionCode = 100 + runNum;
  const versionName = '1.0.' + runNum;
  gradle = gradle.replace(/versionCode\s+\d+/, 'versionCode ' + versionCode);
  gradle = gradle.replace(/versionName\s+"[^"]+"/, 'versionName "' + versionName + '"');
  fs.writeFileSync(GRADLE_PATH, gradle, 'utf8');
}

console.log('[DFWS] Android launcher, deep-link (' + SCHEME + ') &amp; versionCode updated.');


// === DFW Widget &amp; Nothing Glyph Matrix Toy ===
const RES_DIR = path.join(ANDROID_MAIN, 'res');
fs.mkdirSync(path.join(RES_DIR, 'layout'), { recursive: true });
fs.mkdirSync(path.join(RES_DIR, 'xml'), { recursive: true });
fs.mkdirSync(path.join(RES_DIR, 'drawable'), { recursive: true });
fs.mkdirSync(path.join(RES_DIR, 'values'), { recursive: true });

const AAR_SRC = path.join(ROOT, 'libs', 'GlyphMatrixSDK.aar');
const AAR_DST_DIR = path.join(ROOT, 'android', 'app', 'libs');
if (fs.existsSync(AAR_SRC)) {
  fs.mkdirSync(AAR_DST_DIR, { recursive: true });
  fs.copyFileSync(AAR_SRC, path.join(AAR_DST_DIR, 'GlyphMatrixSDK.aar'));
}

fs.writeFileSync(path.join(JAVA_DIR, 'GlyphMatrixPlugin.java'), "package be.dualsfwshield.dfwmaps;\n\nimport android.content.ComponentName;\nimport android.content.Context;\nimport android.content.Intent;\nimport android.content.pm.PackageManager;\nimport android.os.Build;\nimport android.os.Handler;\nimport android.os.Looper;\nimport android.util.Log;\nimport com.getcapacitor.JSArray;\nimport com.getcapacitor.JSObject;\nimport com.getcapacitor.Plugin;\nimport com.getcapacitor.PluginCall;\nimport com.getcapacitor.PluginMethod;\nimport com.getcapacitor.annotation.CapacitorPlugin;\nimport java.lang.reflect.Field;\nimport java.lang.reflect.Method;\nimport java.lang.reflect.Proxy;\nimport java.util.Locale;\nimport java.util.concurrent.atomic.AtomicBoolean;\n\n@CapacitorPlugin(name = \"GlyphMatrix\")\npublic class GlyphMatrixPlugin extends Plugin {\n\n    private static final String TAG = \"GlyphMatrixPlugin\";\n    private static final String CLASS_MANAGER = \"com.nothing.ketchum.GlyphMatrixManager\";\n    private static final String CLASS_CALLBACK = \"com.nothing.ketchum.GlyphMatrixManager$Callback\";\n    private static final String CLASS_GLYPH = \"com.nothing.ketchum.Glyph\";\n    private static final String CLASS_COMMON = \"com.nothing.ketchum.Common\";\n    private static final int DEFAULT_MATRIX_SIZE = 25;\n    private static final int MAX_HARDWARE_BRIGHTNESS = 4095;\n    private static final long INIT_TIMEOUT_MS = 2500L;\n\n    private Object managerInstance = null;\n    private Object callbackProxy = null;\n    private volatile boolean serviceConnected = false;\n    private volatile int matrixSize = DEFAULT_MATRIX_SIZE;\n\n    private static int toHardwareBrightness(int val) {\n        int clamped = Math.max(0, Math.min(255, val));\n        return (clamped * MAX_HARDWARE_BRIGHTNESS) / 255;\n    }\n\n    private boolean isSdkPresent() {\n        try {\n            Class.forName(CLASS_MANAGER);\n            return true;\n        } catch (Throwable t) {\n            return false;\n        }\n    }\n\n    private boolean isNothingHardwareDevice() {\n        String manufacturer = Build.MANUFACTURER != null ? Build.MANUFACTURER.toLowerCase(Locale.ROOT) : \"\";\n        String brand = Build.BRAND != null ? Build.BRAND.toLowerCase(Locale.ROOT) : \"\";\n        return manufacturer.contains(\"nothing\") || brand.contains(\"nothing\");\n    }\n\n    private boolean checkHardwareSupport() {\n        if (Build.VERSION.SDK_INT < 33 || !isSdkPresent() || !isNothingHardwareDevice()) {\n            return false;\n        }\n        int detectedLen = readCommonMatrixLength();\n        matrixSize = (detectedLen >= 5 && detectedLen <= 64) ? detectedLen : DEFAULT_MATRIX_SIZE;\n        String modelUpper = Build.MODEL != null ? Build.MODEL.toUpperCase(Locale.ROOT) : \"\";\n        return modelUpper.contains(\"A024\")\n            || modelUpper.contains(\"A069P\")\n            || invokeCommonBoolean(\"is23112\")\n            || invokeCommonBoolean(\"is25111p\")\n            || detectedLen > 0\n            || hasNothingPackage(\"com.nothing.thirdparty\")\n            || hasNothingPackage(\"com.nothing.glyph\");\n    }\n\n    private int readCommonMatrixLength() {\n        try {\n            Class<?> commonCls = Class.forName(CLASS_COMMON);\n            Method m = commonCls.getMethod(\"getDeviceMatrixLength\");\n            Object res = m.invoke(null);\n            if (res instanceof Number) return ((Number) res).intValue();\n        } catch (Throwable ignored) {}\n        return -1;\n    }\n\n    private boolean invokeCommonBoolean(String methodName) {\n        try {\n            Class<?> commonCls = Class.forName(CLASS_COMMON);\n            Method m = commonCls.getMethod(methodName);\n            return Boolean.TRUE.equals(m.invoke(null));\n        } catch (Throwable ignored) {\n            return false;\n        }\n    }\n\n    private boolean hasNothingPackage(String packageName) {\n        try {\n            Context ctx = getContext();\n            if (ctx == null) return false;\n            ctx.getPackageManager().getPackageInfo(packageName, 0);\n            return true;\n        } catch (Throwable ignored) {\n            return false;\n        }\n    }\n\n    private String resolveDeviceTarget() {\n        boolean is25111p = invokeCommonBoolean(\"is25111p\");\n        String fieldName = is25111p ? \"DEVICE_25111p\" : \"DEVICE_23112\";\n        String fallback = is25111p ? \"A069P\" : \"A024\";\n        try {\n            Class<?> glyphCls = Class.forName(CLASS_GLYPH);\n            Field f = glyphCls.getField(fieldName);\n            Object val = f.get(null);\n            if (val instanceof String && !((String) val).isEmpty()) return (String) val;\n        } catch (Throwable ignored) {}\n        return fallback;\n    }\n\n    @PluginMethod\n    public void isSupported(PluginCall call) {\n        boolean supported = checkHardwareSupport();\n        JSObject ret = new JSObject();\n        ret.put(\"supported\", supported);\n        ret.put(\"matrixSize\", matrixSize);\n        ret.put(\"sdkPresent\", isSdkPresent());\n        ret.put(\"isNothingDevice\", isNothingHardwareDevice());\n        call.resolve(ret);\n    }\n\n    @PluginMethod\n    public void init(PluginCall call) {\n        if (!checkHardwareSupport()) {\n            JSObject ret = new JSObject();\n            ret.put(\"initialized\", false);\n            ret.put(\"supported\", false);\n            ret.put(\"matrixSize\", matrixSize);\n            call.resolve(ret);\n            return;\n        }\n        if (serviceConnected && managerInstance != null) {\n            JSObject ret = new JSObject();\n            ret.put(\"initialized\", true);\n            ret.put(\"supported\", true);\n            ret.put(\"matrixSize\", matrixSize);\n            call.resolve(ret);\n            return;\n        }\n        final AtomicBoolean resolved = new AtomicBoolean(false);\n        final Handler mainHandler = new Handler(Looper.getMainLooper());\n        try {\n            Context appContext = getContext().getApplicationContext();\n            Class<?> managerCls = Class.forName(CLASS_MANAGER);\n            Class<?> callbackCls = Class.forName(CLASS_CALLBACK);\n            Method getInstanceMethod = managerCls.getMethod(\"getInstance\", Context.class);\n            managerInstance = getInstanceMethod.invoke(null, appContext);\n            if (managerInstance == null) {\n                JSObject ret = new JSObject();\n                ret.put(\"initialized\", false);\n                ret.put(\"supported\", true);\n                call.resolve(ret);\n                return;\n            }\n            callbackProxy = Proxy.newProxyInstance(\n                callbackCls.getClassLoader(),\n                new Class<?>[]{callbackCls},\n                (proxy, method, args) -> {\n                    String name = method.getName();\n                    if (\"onServiceConnected\".equals(name)) {\n                        serviceConnected = true;\n                        try {\n                            Method registerMethod = managerCls.getMethod(\"register\", String.class);\n                            registerMethod.invoke(managerInstance, resolveDeviceTarget());\n                        } catch (Throwable t) {\n                            Log.e(TAG, \"register failed\", t);\n                        }\n                        if (resolved.compareAndSet(false, true)) {\n                            JSObject ret = new JSObject();\n                            ret.put(\"initialized\", true);\n                            ret.put(\"supported\", true);\n                            ret.put(\"matrixSize\", matrixSize);\n                            call.resolve(ret);\n                        }\n                        return null;\n                    } else if (\"onServiceDisconnected\".equals(name)) {\n                        serviceConnected = false;\n                        return null;\n                    } else if (\"equals\".equals(name)) {\n                        return args != null && args.length > 0 && proxy == args[0];\n                    } else if (\"hashCode\".equals(name)) {\n                        return System.identityHashCode(proxy);\n                    } else if (\"toString\".equals(name)) {\n                        return \"GlyphMatrixCallbackProxy\";\n                    }\n                    return null;\n                }\n            );\n            mainHandler.postDelayed(() -> {\n                if (resolved.compareAndSet(false, true)) {\n                    JSObject ret = new JSObject();\n                    ret.put(\"initialized\", serviceConnected);\n                    ret.put(\"supported\", true);\n                    ret.put(\"matrixSize\", matrixSize);\n                    call.resolve(ret);\n                }\n            }, INIT_TIMEOUT_MS);\n            Method initMethod = managerCls.getMethod(\"init\", callbackCls);\n            initMethod.invoke(managerInstance, callbackProxy);\n        } catch (Throwable t) {\n            if (resolved.compareAndSet(false, true)) {\n                JSObject ret = new JSObject();\n                ret.put(\"initialized\", false);\n                ret.put(\"supported\", true);\n                call.resolve(ret);\n            }\n        }\n    }\n\n    @PluginMethod\n    public void setFrame(PluginCall call) {\n        JSArray pixels = call.getArray(\"pixels\");\n        if (pixels == null || !serviceConnected || managerInstance == null) {\n            JSObject ret = new JSObject();\n            ret.put(\"rendered\", false);\n            call.resolve(ret);\n            return;\n        }\n        int total = matrixSize * matrixSize;\n        int[] frame = new int[total];\n        int len = Math.min(pixels.length(), total);\n        for (int i = 0; i < len; i++) {\n            try {\n                frame[i] = toHardwareBrightness(pixels.getInt(i));\n            } catch (Throwable ignored) {\n                frame[i] = 0;\n            }\n        }\n        boolean rendered = invokeSetFrame(frame);\n        JSObject ret = new JSObject();\n        ret.put(\"rendered\", rendered);\n        call.resolve(ret);\n    }\n\n    @PluginMethod\n    public void clear(PluginCall call) {\n        if (serviceConnected && managerInstance != null) {\n            try {\n                managerInstance.getClass().getMethod(\"turnOff\").invoke(managerInstance);\n            } catch (Throwable ignored) {\n                invokeSetFrame(new int[matrixSize * matrixSize]);\n            }\n        }\n        JSObject ret = new JSObject();\n        ret.put(\"cleared\", true);\n        call.resolve(ret);\n    }\n\n    @PluginMethod\n    public void openToysManager(PluginCall call) {\n        boolean opened = false;\n        try {\n            Context ctx = getContext();\n            if (ctx != null) {\n                Intent intent = new Intent();\n                intent.setComponent(new ComponentName(\n                    \"com.nothing.thirdparty\",\n                    \"com.nothing.thirdparty.matrix.toys.manager.ToysManagerActivity\"\n                ));\n                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);\n                ctx.startActivity(intent);\n                opened = true;\n            }\n        } catch (Throwable ignored) {\n            opened = false;\n        }\n        JSObject ret = new JSObject();\n        ret.put(\"opened\", opened);\n        call.resolve(ret);\n    }\n\n    private boolean invokeSetFrame(int[] frame) {\n        if (!serviceConnected || managerInstance == null) return false;\n        try {\n            Class<?> managerCls = managerInstance.getClass();\n            try {\n                managerCls.getMethod(\"setAppMatrixFrame\", int[].class).invoke(managerInstance, new Object[]{frame});\n                return true;\n            } catch (NoSuchMethodException ignored) {\n                managerCls.getMethod(\"setMatrixFrame\", int[].class).invoke(managerInstance, new Object[]{frame});\n                return true;\n            }\n        } catch (Throwable t) {\n            return false;\n        }\n    }\n}\n", 'utf8');
fs.writeFileSync(path.join(JAVA_DIR, 'DFWWidgetPlugin.java'), "package be.dualsfwshield.dfwmaps;\n\nimport android.appwidget.AppWidgetManager;\nimport android.content.ComponentName;\nimport android.content.Context;\nimport android.os.Build;\nimport android.util.Base64;\nimport com.getcapacitor.JSObject;\nimport com.getcapacitor.Plugin;\nimport com.getcapacitor.PluginCall;\nimport com.getcapacitor.PluginMethod;\nimport com.getcapacitor.annotation.CapacitorPlugin;\nimport java.io.File;\nimport java.io.FileOutputStream;\nimport org.json.JSONObject;\n\n@CapacitorPlugin(name = \"DFWWidget\")\npublic class DFWWidgetPlugin extends Plugin {\n\n    @PluginMethod\n    public void updateWidget(PluginCall call) {\n        Context ctx = getContext();\n        JSObject data = call.getData();\n        String jsonStr = data != null ? data.toString() : \"{}\";\n\n        try {\n            String qrB64 = call.getString(\"qrPngBase64\", \"\");\n            if (qrB64 != null && !qrB64.isEmpty()) {\n                int commaIdx = qrB64.indexOf(',');\n                if (qrB64.startsWith(\"data:\") && commaIdx != -1) {\n                    qrB64 = qrB64.substring(commaIdx + 1);\n                }\n                byte[] bytes = Base64.decode(qrB64, Base64.DEFAULT);\n                File out = new File(ctx.getFilesDir(), \"pinned_qr.png\");\n                try (FileOutputStream fos = new FileOutputStream(out)) {\n                    fos.write(bytes);\n                }\n                JSONObject clean = new JSONObject(jsonStr);\n                clean.remove(\"qrPngBase64\");\n                jsonStr = clean.toString();\n            }\n        } catch (Throwable ignored) {}\n\n        ctx.getSharedPreferences(\"dfw_widget\", Context.MODE_PRIVATE)\n            .edit()\n            .putString(\"widget_data_json\", jsonStr)\n            .apply();\n\n        DFWMapsWidgetProvider.updateAllWidgets(ctx);\n        DFWMapsGlyphWidgetProvider.updateAllWidgets(ctx);\n\n        JSObject ret = new JSObject();\n        ret.put(\"updated\", true);\n        call.resolve(ret);\n    }\n\n    @PluginMethod\n    public void requestPinWidget(PluginCall call) {\n        Context ctx = getContext();\n        String kind = call.getString(\"kind\", \"card\");\n        boolean supported = false;\n        boolean requested = false;\n        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {\n            AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);\n            if (mgr != null && mgr.isRequestPinAppWidgetSupported()) {\n                supported = true;\n                Class<?> cls = \"glyph\".equalsIgnoreCase(kind) ? DFWMapsGlyphWidgetProvider.class : DFWMapsWidgetProvider.class;\n                requested = mgr.requestPinAppWidget(new ComponentName(ctx, cls), null, null);\n            }\n        }\n        JSObject ret = new JSObject();\n        ret.put(\"supported\", supported);\n        ret.put(\"requested\", requested);\n        call.resolve(ret);\n    }\n}\n", 'utf8');
fs.writeFileSync(path.join(JAVA_DIR, 'DFWMapsWidgetProvider.java'), "package be.dualsfwshield.dfwmaps;\n\nimport android.app.PendingIntent;\nimport android.appwidget.AppWidgetManager;\nimport android.appwidget.AppWidgetProvider;\nimport android.content.ComponentName;\nimport android.content.Context;\nimport android.content.Intent;\nimport android.content.SharedPreferences;\nimport android.graphics.Bitmap;\nimport android.graphics.Canvas;\nimport android.graphics.Color;\nimport android.graphics.LinearGradient;\nimport android.graphics.Paint;\nimport android.graphics.RectF;\nimport android.graphics.Shader;\nimport android.graphics.Typeface;\nimport android.graphics.drawable.Icon;\nimport android.os.Build;\nimport android.os.Bundle;\nimport android.widget.RemoteViews;\nimport java.io.ByteArrayOutputStream;\nimport org.json.JSONObject;\n\npublic class DFWMapsWidgetProvider extends AppWidgetProvider {\n\n    public static void updateAllWidgets(Context context) {\n        AppWidgetManager mgr = AppWidgetManager.getInstance(context);\n        if (mgr == null) return;\n        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, DFWMapsWidgetProvider.class));\n        if (ids != null && ids.length > 0) {\n            Intent intent = new Intent(context, DFWMapsWidgetProvider.class);\n            intent.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);\n            intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);\n            context.sendBroadcast(intent);\n        }\n    }\n\n    @Override\n    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {\n        for (int appWidgetId : appWidgetIds) {\n            updateWidget(context, appWidgetManager, appWidgetId, null);\n        }\n    }\n\n    @Override\n    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {\n        updateWidget(context, appWidgetManager, appWidgetId, newOptions);\n    }\n\n    private void updateWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle optionsOverride) {\n        try {\n            SharedPreferences prefs = context.getSharedPreferences(\"dfw_widget\", Context.MODE_PRIVATE);\n            JSONObject json = null;\n            String raw = prefs.getString(\"widget_data_json\", \"\");\n            if (raw != null && !raw.isEmpty()) {\n                try { json = new JSONObject(raw); } catch (Throwable ignored) {}\n            }\n\n            Bundle options = optionsOverride != null ? optionsOverride : appWidgetManager.getAppWidgetOptions(appWidgetId);\n            float density = context.getResources().getDisplayMetrics().density;\n            int minW = Math.max(200, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 280));\n            int minH = Math.max(100, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 120));\n            int wPx = Math.max(640, Math.min(1080, Math.round(minW * density)));\n            int hPx = Math.max(300, Math.min(680, Math.round(minH * density)));\n\n            Bitmap bmp = Bitmap.createBitmap(wPx, hPx, Bitmap.Config.ARGB_8888);\n            Canvas canvas = new Canvas(bmp);\n\n            Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);\n            bgPaint.setShader(new LinearGradient(\n                0f, 0f, wPx, hPx,\n                Color.parseColor(\"#141923\"),\n                Color.parseColor(\"#0B0E14\"),\n                Shader.TileMode.CLAMP\n            ));\n            RectF cardRect = new RectF(2f, 2f, wPx - 2f, hPx - 2f);\n            float r = Math.min(wPx, hPx) * 0.14f;\n            canvas.drawRoundRect(cardRect, r, r, bgPaint);\n\n            Paint strokePaint = new Paint(Paint.ANTI_ALIAS_FLAG);\n            strokePaint.setStyle(Paint.Style.STROKE);\n            strokePaint.setStrokeWidth(Math.max(2f, wPx * 0.004f));\n            strokePaint.setColor(Color.argb(48, 255, 255, 255));\n            canvas.drawRoundRect(cardRect, r, r, strokePaint);\n\n            int accentColor = Color.parseColor(\"#3B82F6\");\n            Paint headerPaint = new Paint(Paint.ANTI_ALIAS_FLAG);\n            headerPaint.setColor(accentColor);\n            headerPaint.setTextSize(hPx * 0.095f);\n            headerPaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));\n            canvas.drawText(\"DFWMaps\", wPx * 0.065f, hPx * 0.18f, headerPaint);\n\n            renderCardBody(context, canvas, wPx, hPx, accentColor, json);\n\n            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_dfwmaps_card);\n            setHighResBitmap(views, R.id.card_widget_canvas, bmp);\n\n            Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());\n            if (launchIntent != null) {\n                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);\n                PendingIntent pi = PendingIntent.getActivity(\n                    context,\n                    4100 + (appWidgetId &amp; 0x0FFF),\n                    launchIntent,\n                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE\n                );\n                views.setOnClickPendingIntent(R.id.card_widget_canvas, pi);\n            }\n\n            appWidgetManager.updateAppWidget(appWidgetId, views);\n        } catch (Throwable ignored) {}\n    }\n\n    \n    private void renderCardBody(Context ctx, Canvas c, int w, int h, int accent, JSONObject json) {\n        String dest = json != null ? json.optString(\"destination\", \"Navigation 3D pr\\u00eate\") : \"Navigation 3D pr\\u00eate\";\n        String eta = json != null ? json.optString(\"etaLabel\", \"-- min\") : \"-- min\";\n        String dist = json != null ? json.optString(\"distanceLabel\", \"-- km\") : \"-- km\";\n        String speed = json != null ? json.optString(\"speedLabel\", \"0 km/h\") : \"0 km/h\";\n\n        Paint big = new Paint(Paint.ANTI_ALIAS_FLAG);\n        big.setColor(Color.WHITE);\n        big.setTextSize(h * 0.20f);\n        big.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));\n        if (dest.length() > 26) dest = dest.substring(0, 23) + \"...\";\n        c.drawText(dest, w * 0.065f, h * 0.48f, big);\n\n        Paint sub = new Paint(Paint.ANTI_ALIAS_FLAG);\n        sub.setColor(Color.parseColor(\"#93C5FD\"));\n        sub.setTextSize(h * 0.11f);\n        c.drawText(\"ETA \" + eta + \"  \\u00b7  \" + dist + \"  \\u00b7  \" + speed, w * 0.065f, h * 0.69f, sub);\n\n        Paint foot = new Paint(Paint.ANTI_ALIAS_FLAG);\n        foot.setColor(Color.parseColor(\"#94A3B8\"));\n        foot.setTextSize(h * 0.095f);\n        c.drawText(\"Cockpit 3D \\u00b7 Touchez pour lancer le guidage\", w * 0.065f, h * 0.86f, foot);\n    }\n\n    private void setHighResBitmap(RemoteViews views, int viewId, Bitmap bitmap) {\n        try {\n            ByteArrayOutputStream png = new ByteArrayOutputStream();\n            bitmap.compress(Bitmap.CompressFormat.PNG, 100, png);\n            byte[] bytes = png.toByteArray();\n            if (bytes.length > 160_000) {\n                ByteArrayOutputStream webp = new ByteArrayOutputStream();\n                Bitmap.CompressFormat fmt = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R\n                    ? Bitmap.CompressFormat.WEBP_LOSSY\n                    : Bitmap.CompressFormat.WEBP;\n                bitmap.compress(fmt, 88, webp);\n                bytes = webp.toByteArray();\n            }\n            views.setImageViewIcon(viewId, Icon.createWithData(bytes, 0, bytes.length));\n        } finally {\n            bitmap.recycle();\n        }\n    }\n}\n", 'utf8');
fs.writeFileSync(path.join(JAVA_DIR, 'DFWMapsGlyphWidgetProvider.java'), "package be.dualsfwshield.dfwmaps;\n\nimport android.app.PendingIntent;\nimport android.appwidget.AppWidgetManager;\nimport android.appwidget.AppWidgetProvider;\nimport android.content.ComponentName;\nimport android.content.Context;\nimport android.content.Intent;\nimport android.content.SharedPreferences;\nimport android.graphics.Bitmap;\nimport android.graphics.Canvas;\nimport android.graphics.Color;\nimport android.graphics.Paint;\nimport android.graphics.RadialGradient;\nimport android.graphics.Shader;\nimport android.graphics.drawable.Icon;\nimport android.os.Build;\nimport android.os.Bundle;\nimport android.os.VibrationEffect;\nimport android.os.Vibrator;\nimport android.os.VibratorManager;\nimport android.widget.RemoteViews;\nimport java.io.ByteArrayOutputStream;\nimport java.util.ArrayList;\nimport java.util.Arrays;\nimport java.util.List;\nimport java.util.Locale;\nimport org.json.JSONArray;\nimport org.json.JSONObject;\n\npublic class DFWMapsGlyphWidgetProvider extends AppWidgetProvider {\n\n    private static final String PREFS_NAME = \"dfw_widget\";\n    private static final String PREF_MODE_PREFIX = \"glyph_widget_mode_\";\n    private static final String ACTION_GLYPH_CYCLE = \"be.dualsfwshield.dfwmaps.ACTION_GLYPH_CYCLE\";\n    private static final int MATRIX_SIZE = 25;\n    private static final List<String> DEFAULT_MODES = Arrays.asList(\"speed\", \"eta\", \"compass\");\n\n    public static void updateAllWidgets(Context context) {\n        AppWidgetManager mgr = AppWidgetManager.getInstance(context);\n        if (mgr == null) return;\n        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, DFWMapsGlyphWidgetProvider.class));\n        if (ids != null && ids.length > 0) {\n            Intent intent = new Intent(context, DFWMapsGlyphWidgetProvider.class);\n            intent.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);\n            intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);\n            context.sendBroadcast(intent);\n        }\n    }\n\n    @Override\n    public void onReceive(Context context, Intent intent) {\n        super.onReceive(context, intent);\n        if (intent != null && ACTION_GLYPH_CYCLE.equals(intent.getAction())) {\n            int appWidgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);\n            if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {\n                SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);\n                List<String> modes = parseGlyphModes(readJson(prefs));\n                int cur = prefs.getInt(PREF_MODE_PREFIX + appWidgetId, 0);\n                int next = ((cur + 1) % modes.size() + modes.size()) % modes.size();\n                prefs.edit().putInt(PREF_MODE_PREFIX + appWidgetId, next).apply();\n                triggerTapHaptic(context);\n                updateWidget(context, AppWidgetManager.getInstance(context), appWidgetId, null);\n            }\n        }\n    }\n\n    @Override\n    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {\n        for (int appWidgetId : appWidgetIds) {\n            updateWidget(context, appWidgetManager, appWidgetId, null);\n        }\n    }\n\n    @Override\n    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {\n        updateWidget(context, appWidgetManager, appWidgetId, newOptions);\n    }\n\n    @Override\n    public void onDeleted(Context context, int[] appWidgetIds) {\n        SharedPreferences.Editor ed = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit();\n        for (int id : appWidgetIds) ed.remove(PREF_MODE_PREFIX + id);\n        ed.apply();\n    }\n\n    private void updateWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle optionsOverride) {\n        try {\n            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);\n            Bundle options = optionsOverride != null ? optionsOverride : appWidgetManager.getAppWidgetOptions(appWidgetId);\n            float density = context.getResources().getDisplayMetrics().density;\n            int minW = Math.max(110, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 180));\n            int minH = Math.max(110, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 180));\n            int maxW = Math.max(minW, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minW));\n            int maxH = Math.max(minH, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minH));\n            int dialDp = Math.max(Math.min(minW, maxH), Math.min(maxW, minH));\n            int sizePx = Math.max(560, Math.min(840, Math.round(dialDp * density)));\n\n            JSONObject json = readJson(prefs);\n            List<String> modes = parseGlyphModes(json);\n            int rawIdx = prefs.getInt(PREF_MODE_PREFIX + appWidgetId, 0);\n            int modeIdx = ((rawIdx % modes.size()) + modes.size()) % modes.size();\n            String activeMode = modes.get(modeIdx);\n\n            int[] pixels = new int[MATRIX_SIZE * MATRIX_SIZE];\n            boolean[] accentMask = new boolean[MATRIX_SIZE * MATRIX_SIZE];\n            renderModeFrame(pixels, MATRIX_SIZE, activeMode, json, prefs);\n            applyCircularMask(pixels, accentMask, MATRIX_SIZE);\n\n            Bitmap dialBitmap = renderDialBitmap(pixels, accentMask, modeIdx, modes.size(), sizePx);\n            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_dfwmaps_glyph);\n            setHighResBitmap(views, R.id.glyph_widget_canvas, dialBitmap);\n\n            Intent cycleIntent = new Intent(context, DFWMapsGlyphWidgetProvider.class);\n            cycleIntent.setAction(ACTION_GLYPH_CYCLE);\n            cycleIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);\n            PendingIntent cyclePi = PendingIntent.getBroadcast(\n                context,\n                4400 + (appWidgetId &amp; 0x0FFF),\n                cycleIntent,\n                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE\n            );\n            views.setOnClickPendingIntent(R.id.glyph_widget_canvas, cyclePi);\n\n            Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());\n            if (launchIntent != null) {\n                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);\n                PendingIntent openPi = PendingIntent.getActivity(\n                    context,\n                    4302,\n                    launchIntent,\n                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE\n                );\n                views.setOnClickPendingIntent(R.id.glyph_widget_open_btn, openPi);\n            }\n\n            try {\n                appWidgetManager.updateAppWidget(appWidgetId, views);\n            } catch (Throwable t) {\n                RemoteViews fallback = new RemoteViews(context.getPackageName(), R.layout.widget_dfwmaps_glyph);\n                fallback.setImageViewResource(R.id.glyph_widget_canvas, R.drawable.ic_glyph_toy_dfwmaps);\n                fallback.setOnClickPendingIntent(R.id.glyph_widget_canvas, cyclePi);\n                appWidgetManager.updateAppWidget(appWidgetId, fallback);\n            }\n        } catch (Throwable ignored) {}\n    }\n\n    private Bitmap renderDialBitmap(int[] pixels, boolean[] accentMask, int modeIndex, int modeCount, int sizePx) {\n        Bitmap bmp = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888);\n        Canvas canvas = new Canvas(bmp);\n        float s = sizePx / 420f;\n        float cx = sizePx / 2f;\n        float cy = sizePx / 2f;\n        float outerR = sizePx / 2f - 4f * s;\n\n        Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);\n        bgPaint.setShader(new RadialGradient(\n            cx, cy - outerR * 0.12f, outerR,\n            new int[]{Color.parseColor(\"#1D2129\"), Color.parseColor(\"#0D0F13\")},\n            new float[]{0f, 1f},\n            Shader.TileMode.CLAMP\n        ));\n        canvas.drawCircle(cx, cy, outerR, bgPaint);\n\n        Paint rimPaint = new Paint(Paint.ANTI_ALIAS_FLAG);\n        rimPaint.setStyle(Paint.Style.STROKE);\n        rimPaint.setStrokeWidth(2.2f * s);\n        rimPaint.setColor(Color.argb(64, 255, 255, 255));\n        canvas.drawCircle(cx, cy, outerR - 1.5f * s, rimPaint);\n\n        float gridSpan = sizePx * 0.78f;\n        float cell = gridSpan / MATRIX_SIZE;\n        float startX = (sizePx - gridSpan) / 2f;\n        float startY = (sizePx - gridSpan) / 2f;\n        float dotR = cell * 0.36f;\n\n        Paint dotPaint = new Paint(Paint.ANTI_ALIAS_FLAG);\n        int accentColor = Color.parseColor(\"#3B82F6\");\n\n        double center = (MATRIX_SIZE - 1) / 2.0;\n        double maxR = center + 0.5;\n        for (int y = 0; y < MATRIX_SIZE; y++) {\n            for (int x = 0; x < MATRIX_SIZE; x++) {\n                double dx = x - center;\n                double dy = y - center;\n                if (Math.sqrt(dx * dx + dy * dy) > maxR) continue;\n                int br = Math.max(0, Math.min(255, pixels[y * MATRIX_SIZE + x]));\n                float px = startX + (x + 0.5f) * cell;\n                float py = startY + (y + 0.5f) * cell;\n                if (br > 18) {\n                    dotPaint.setColor(accentMask[y * MATRIX_SIZE + x] ? accentColor : Color.argb(br, 245, 248, 255));\n                } else {\n                    dotPaint.setColor(Color.argb(26, 255, 255, 255));\n                }\n                canvas.drawCircle(px, py, dotR, dotPaint);\n            }\n        }\n\n        if (modeCount > 1) {\n            Paint indPaint = new Paint(Paint.ANTI_ALIAS_FLAG);\n            float halfSpan = (modeCount - 1) / 2f;\n            for (int m = 0; m < modeCount; m++) {\n                float mx = cx + (m - halfSpan) * (12f * s);\n                float my = sizePx - (18f * s);\n                boolean active = (m == modeIndex);\n                indPaint.setColor(active ? Color.parseColor(\"#FF3030\") : Color.argb(75, 255, 255, 255));\n                canvas.drawCircle(mx, my, active ? 3.2f * s : 1.8f * s, indPaint);\n            }\n        }\n        return bmp;\n    }\n\n    private void setHighResBitmap(RemoteViews views, int viewId, Bitmap bitmap) {\n        try {\n            ByteArrayOutputStream png = new ByteArrayOutputStream();\n            bitmap.compress(Bitmap.CompressFormat.PNG, 100, png);\n            byte[] bytes = png.toByteArray();\n            if (bytes.length > 160_000) {\n                ByteArrayOutputStream webp = new ByteArrayOutputStream();\n                Bitmap.CompressFormat fmt = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R\n                    ? Bitmap.CompressFormat.WEBP_LOSSY\n                    : Bitmap.CompressFormat.WEBP;\n                bitmap.compress(fmt, 88, webp);\n                bytes = webp.toByteArray();\n            }\n            views.setImageViewIcon(viewId, Icon.createWithData(bytes, 0, bytes.length));\n        } finally {\n            bitmap.recycle();\n        }\n    }\n\n    private void triggerTapHaptic(Context context) {\n        try {\n            Vibrator vibrator = null;\n            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {\n                VibratorManager vm = (VibratorManager) context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);\n                if (vm != null) vibrator = vm.getDefaultVibrator();\n            } else {\n                vibrator = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);\n            }\n            if (vibrator != null && vibrator.hasVibrator() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {\n                vibrator.vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK));\n            }\n        } catch (Throwable ignored) {}\n    }\n\n    private JSONObject readJson(SharedPreferences prefs) {\n        String jsonStr = prefs.getString(\"widget_data_json\", \"\");\n        if (jsonStr == null || jsonStr.isEmpty()) return null;\n        try { return new JSONObject(jsonStr); } catch (Throwable ignored) { return null; }\n    }\n\n    private List<String> parseGlyphModes(JSONObject json) {\n        if (json == null) return DEFAULT_MODES;\n        JSONArray arr = json.optJSONArray(\"glyph_modes\");\n        if (arr == null || arr.length() == 0) return DEFAULT_MODES;\n        List<String> modes = new ArrayList<>();\n        for (int i = 0; i < arr.length(); i++) {\n            String m = arr.optString(i, \"\");\n            if ((\"speed\".equals(m) || \"eta\".equals(m) || \"compass\".equals(m)) && !modes.contains(m)) modes.add(m);\n        }\n        return modes.isEmpty() ? DEFAULT_MODES : modes;\n    }\n\n    \n    private void renderModeFrame(int[] frame, int size, String mode, JSONObject json, SharedPreferences prefs) {\n        int speed = json != null ? json.optInt(\"speedKmh\", 0) : 0;\n        String eta = json != null ? json.optString(\"etaShort\", \"--\") : \"--\";\n        if (\"eta\".equals(mode)) {\n            drawTextCentered(frame, size, \"ETA\", 4, 180);\n            String e = eta.replaceAll(\"[^0-9MmHh:]\", \"\");\n            if (e.length() > 5) e = e.substring(0, 5);\n            drawTextCentered(frame, size, e.isEmpty() ? \"--\" : e, 12, 255);\n        } else if (\"compass\".equals(mode)) {\n            int mid = size / 2;\n            for (int y = 5; y <= 18; y++) setPixel(frame, size, mid, y, 255);\n            setPixel(frame, size, mid - 1, 6, 255); setPixel(frame, size, mid + 1, 6, 255);\n            setPixel(frame, size, mid - 2, 7, 255); setPixel(frame, size, mid + 2, 7, 255);\n            drawTextCentered(frame, size, \"N\", 19, 170);\n        } else {\n            drawTextCentered(frame, size, String.valueOf(speed), 6, 255);\n            drawTextCentered(frame, size, \"KMH\", 13, 170);\n            drawBar(frame, size, 19, Math.min(1.0, speed / 130.0));\n        }\n    }\n\n    private void drawBar(int[] frame, int size, int y, double ratio) {\n        int x0 = 5;\n        int x1 = size - 6;\n        int w = x1 - x0 + 1;\n        int filled = (int) Math.round(Math.max(0.0, Math.min(1.0, ratio)) * w);\n        for (int i = 0; i < w; i++) {\n            int br = i < filled ? 255 : 48;\n            setPixel(frame, size, x0 + i, y, br);\n            setPixel(frame, size, x0 + i, y + 1, br);\n        }\n    }\n\n    private void drawTextCentered(int[] frame, int size, String rawText, int startY, int brightness) {\n        if (rawText == null) return;\n        String text = rawText.toUpperCase(Locale.US);\n        int totalW = 0;\n        for (int i = 0; i < text.length(); i++) {\n            totalW += getGlyphWidth(text.charAt(i)) + (i < text.length() - 1 ? 1 : 0);\n        }\n        int curX = (size - totalW) / 2;\n        for (int i = 0; i < text.length(); i++) {\n            char c = text.charAt(i);\n            int[] glyph = getGlyph3x5(c);\n            int gw = getGlyphWidth(c);\n            for (int row = 0; row < 5; row++) {\n                int bits = glyph[row];\n                for (int col = 0; col < gw; col++) {\n                    if (((bits >> (gw - 1 - col)) &amp; 1) == 1) {\n                        setPixel(frame, size, curX + col, startY + row, brightness);\n                    }\n                }\n            }\n            curX += gw + 1;\n        }\n    }\n\n    private int getGlyphWidth(char c) {\n        return (c == '.' || c == ':' || c == '!' || c == 'I') ? 1 : (c == ' ' ? 2 : 3);\n    }\n\n    private int[] getGlyph3x5(char c) {\n        switch (c) {\n            case '0': return new int[]{7, 5, 5, 5, 7};\n            case '1': return new int[]{2, 6, 2, 2, 7};\n            case '2': return new int[]{7, 1, 7, 4, 7};\n            case '3': return new int[]{7, 1, 7, 1, 7};\n            case '4': return new int[]{5, 5, 7, 1, 1};\n            case '5': return new int[]{7, 4, 7, 1, 7};\n            case '6': return new int[]{7, 4, 7, 5, 7};\n            case '7': return new int[]{7, 1, 1, 2, 2};\n            case '8': return new int[]{7, 5, 7, 5, 7};\n            case '9': return new int[]{7, 5, 7, 1, 7};\n            case 'A': return new int[]{2, 5, 7, 5, 5};\n            case 'B': return new int[]{6, 5, 6, 5, 6};\n            case 'C': return new int[]{7, 4, 4, 4, 7};\n            case 'D': return new int[]{6, 5, 5, 5, 6};\n            case 'E': return new int[]{7, 4, 6, 4, 7};\n            case 'F': return new int[]{7, 4, 6, 4, 4};\n            case 'G': return new int[]{7, 4, 5, 5, 7};\n            case 'H': return new int[]{5, 5, 7, 5, 5};\n            case 'I': return new int[]{1, 1, 1, 1, 1};\n            case 'J': return new int[]{1, 1, 1, 5, 7};\n            case 'K': return new int[]{5, 5, 6, 5, 5};\n            case 'L': return new int[]{4, 4, 4, 4, 7};\n            case 'M': return new int[]{5, 7, 7, 5, 5};\n            case 'N': return new int[]{5, 7, 7, 7, 5};\n            case 'O': return new int[]{7, 5, 5, 5, 7};\n            case 'P': return new int[]{7, 5, 7, 4, 4};\n            case 'Q': return new int[]{7, 5, 5, 7, 1};\n            case 'R': return new int[]{7, 5, 6, 5, 5};\n            case 'S': return new int[]{7, 4, 7, 1, 7};\n            case 'T': return new int[]{7, 2, 2, 2, 2};\n            case 'U': return new int[]{5, 5, 5, 5, 7};\n            case 'V': return new int[]{5, 5, 5, 2, 2};\n            case 'W': return new int[]{5, 5, 7, 7, 5};\n            case 'X': return new int[]{5, 5, 2, 5, 5};\n            case 'Y': return new int[]{5, 5, 2, 2, 2};\n            case 'Z': return new int[]{7, 1, 2, 4, 7};\n            case '.': return new int[]{0, 0, 0, 0, 1};\n            case ':': return new int[]{0, 1, 0, 1, 0};\n            case '+': return new int[]{0, 2, 7, 2, 0};\n            case '-': return new int[]{0, 0, 7, 0, 0};\n            case '%': return new int[]{5, 1, 2, 4, 5};\n            case '/': return new int[]{1, 1, 2, 4, 4};\n            case '!': return new int[]{1, 1, 1, 0, 1};\n            case '?': return new int[]{7, 1, 2, 0, 2};\n            default:  return new int[]{0, 0, 0, 0, 0};\n        }\n    }\n\n    private void setPixel(int[] frame, int size, int x, int y, int brightness) {\n        if (x >= 0 && x < size && y >= 0 && y < size) {\n            frame[y * size + x] = Math.max(0, Math.min(255, brightness));\n        }\n    }\n\n    private void applyCircularMask(int[] frame, boolean[] accentMask, int size) {\n        double center = (size - 1) / 2.0;\n        double maxR = center + 0.5;\n        for (int y = 0; y < size; y++) {\n            for (int x = 0; x < size; x++) {\n                double dx = x - center;\n                double dy = y - center;\n                if (Math.sqrt(dx * dx + dy * dy) > maxR) {\n                    frame[y * size + x] = 0;\n                    accentMask[y * size + x] = false;\n                }\n            }\n        }\n    }\n}\n", 'utf8');
fs.writeFileSync(path.join(JAVA_DIR, 'DFWMapsGlyphToyService.java'), "package be.dualsfwshield.dfwmaps;\n\nimport android.app.Service;\nimport android.content.Context;\nimport android.content.Intent;\nimport android.content.SharedPreferences;\nimport android.os.Build;\nimport android.os.Bundle;\nimport android.os.Handler;\nimport android.os.IBinder;\nimport android.os.Looper;\nimport android.os.Message;\nimport android.os.Messenger;\nimport android.os.VibrationEffect;\nimport android.os.Vibrator;\nimport android.os.VibratorManager;\nimport android.util.Log;\nimport java.lang.reflect.Field;\nimport java.lang.reflect.Method;\nimport java.lang.reflect.Proxy;\nimport java.util.ArrayList;\nimport java.util.Arrays;\nimport java.util.List;\nimport java.util.Locale;\nimport org.json.JSONArray;\nimport org.json.JSONObject;\n\npublic class DFWMapsGlyphToyService extends Service {\n\n    private static final String TAG = \"DFWMapsGlyphToyService\";\n    private static final String PREFS_NAME = \"dfw_widget\";\n    private static final String CLASS_MANAGER = \"com.nothing.ketchum.GlyphMatrixManager\";\n    private static final String CLASS_CALLBACK = \"com.nothing.ketchum.GlyphMatrixManager$Callback\";\n    private static final String CLASS_GLYPH = \"com.nothing.ketchum.Glyph\";\n    private static final String CLASS_COMMON = \"com.nothing.ketchum.Common\";\n    private static final String CLASS_TOY = \"com.nothing.ketchum.GlyphToy\";\n    private static final int MAX_HARDWARE_BRIGHTNESS = 4095;\n    private static final List<String> DEFAULT_MODES = Arrays.asList(\"speed\", \"eta\", \"compass\");\n\n    private Object managerInstance = null;\n    private Object callbackProxy = null;\n    private volatile boolean serviceConnected = false;\n    private volatile int matrixSize = 25;\n    private int currentModeIndex = 0;\n\n    private final int msgGlyphToy = readToyInt(\"MSG_GLYPH_TOY\", 1);\n    private final String keyToyData = readToyString(\"MSG_GLYPH_TOY_DATA\", \"data\");\n    private final String eventChange = readToyString(\"EVENT_CHANGE\", \"change\");\n    private final String eventAod = readToyString(\"EVENT_AOD\", \"aod\");\n    private final String eventActionDown = readToyString(\"EVENT_ACTION_DOWN\", \"action_down\");\n\n    private final Handler serviceHandler = new Handler(Looper.getMainLooper()) {\n        @Override\n        public void handleMessage(Message msg) {\n            if (msg.what == msgGlyphToy) {\n                Bundle bundle = msg.getData();\n                String event = bundle != null ? bundle.getString(keyToyData, \"\") : \"\";\n                if (eventChange.equals(event)) {\n                    triggerHaptic(VibrationEffect.EFFECT_HEAVY_CLICK, 35L);\n                    SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);\n                    List<String> modes = parseGlyphModes(readJson(prefs));\n                    currentModeIndex = (currentModeIndex + 1) % modes.size();\n                    renderCurrentMode();\n                } else if (eventActionDown.equals(event)) {\n                    triggerHaptic(VibrationEffect.EFFECT_TICK, 15L);\n                } else if (eventAod.equals(event)) {\n                    renderCurrentMode();\n                }\n            } else {\n                super.handleMessage(msg);\n            }\n        }\n    };\n\n    private final Messenger serviceMessenger = new Messenger(serviceHandler);\n\n    @Override\n    public IBinder onBind(Intent intent) {\n        initGlyphManager();\n        return serviceMessenger.getBinder();\n    }\n\n    @Override\n    public boolean onUnbind(Intent intent) {\n        shutdownGlyphManager();\n        return false;\n    }\n\n    @Override\n    public void onDestroy() {\n        shutdownGlyphManager();\n        super.onDestroy();\n    }\n\n    private void initGlyphManager() {\n        if (Build.VERSION.SDK_INT < 33) return;\n        try {\n            int detected = readCommonMatrixLength();\n            if (detected >= 5 && detected <= 64) matrixSize = detected;\n            Class<?> managerCls = Class.forName(CLASS_MANAGER);\n            Class<?> callbackCls = Class.forName(CLASS_CALLBACK);\n            managerInstance = managerCls.getMethod(\"getInstance\", Context.class).invoke(null, getApplicationContext());\n            if (managerInstance == null) return;\n            callbackProxy = Proxy.newProxyInstance(\n                callbackCls.getClassLoader(),\n                new Class<?>[]{callbackCls},\n                (proxy, method, args) -> {\n                    String name = method.getName();\n                    if (\"onServiceConnected\".equals(name)) {\n                        serviceConnected = true;\n                        try {\n                            managerCls.getMethod(\"register\", String.class).invoke(managerInstance, resolveDeviceTarget());\n                        } catch (Throwable t) {\n                            Log.e(TAG, \"register failed\", t);\n                        }\n                        renderCurrentMode();\n                        triggerHaptic(VibrationEffect.EFFECT_TICK, 12L);\n                        return null;\n                    } else if (\"onServiceDisconnected\".equals(name)) {\n                        serviceConnected = false;\n                        return null;\n                    } else if (\"equals\".equals(name)) {\n                        return args != null && args.length > 0 && proxy == args[0];\n                    } else if (\"hashCode\".equals(name)) {\n                        return System.identityHashCode(proxy);\n                    } else if (\"toString\".equals(name)) {\n                        return TAG + \"Callback\";\n                    }\n                    return null;\n                }\n            );\n            managerCls.getMethod(\"init\", callbackCls).invoke(managerInstance, callbackProxy);\n        } catch (Throwable t) {\n            Log.e(TAG, \"initGlyphManager failed\", t);\n        }\n    }\n\n    private void shutdownGlyphManager() {\n        if (managerInstance != null) {\n            try { managerInstance.getClass().getMethod(\"turnOff\").invoke(managerInstance); } catch (Throwable ignored) {}\n            try { managerInstance.getClass().getMethod(\"unInit\").invoke(managerInstance); } catch (Throwable ignored) {}\n        }\n        serviceConnected = false;\n        managerInstance = null;\n        callbackProxy = null;\n    }\n\n    private void triggerHaptic(int predefinedEffect, long fallbackMs) {\n        try {\n            Vibrator vibrator = null;\n            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {\n                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);\n                if (vm != null) vibrator = vm.getDefaultVibrator();\n            } else {\n                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);\n            }\n            if (vibrator == null || !vibrator.hasVibrator()) return;\n            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {\n                vibrator.vibrate(VibrationEffect.createPredefined(predefinedEffect));\n            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {\n                vibrator.vibrate(VibrationEffect.createOneShot(fallbackMs, VibrationEffect.DEFAULT_AMPLITUDE));\n            }\n        } catch (Throwable ignored) {}\n    }\n\n    private JSONObject readJson(SharedPreferences prefs) {\n        String jsonStr = prefs.getString(\"widget_data_json\", \"\");\n        if (jsonStr == null || jsonStr.isEmpty()) return null;\n        try { return new JSONObject(jsonStr); } catch (Throwable ignored) { return null; }\n    }\n\n    private List<String> parseGlyphModes(JSONObject json) {\n        if (json == null) return DEFAULT_MODES;\n        JSONArray arr = json.optJSONArray(\"glyph_modes\");\n        if (arr == null || arr.length() == 0) return DEFAULT_MODES;\n        List<String> modes = new ArrayList<>();\n        for (int i = 0; i < arr.length(); i++) {\n            String m = arr.optString(i, \"\");\n            if ((\"speed\".equals(m) || \"eta\".equals(m) || \"compass\".equals(m)) && !modes.contains(m)) modes.add(m);\n        }\n        return modes.isEmpty() ? DEFAULT_MODES : modes;\n    }\n\n    private void renderCurrentMode() {\n        if (!serviceConnected || managerInstance == null) return;\n        int size = matrixSize;\n        int[] frame = new int[size * size];\n        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);\n        JSONObject json = readJson(prefs);\n        List<String> modes = parseGlyphModes(json);\n        int safeIdx = ((currentModeIndex % modes.size()) + modes.size()) % modes.size();\n        currentModeIndex = safeIdx;\n        String activeMode = modes.get(safeIdx);\n\n        renderModeFrame(frame, size, activeMode, json, prefs);\n        applyCircularMask(frame, size);\n        pushFrame(frame);\n    }\n\n    \n    private void renderModeFrame(int[] frame, int size, String mode, JSONObject json, SharedPreferences prefs) {\n        int speed = json != null ? json.optInt(\"speedKmh\", 0) : 0;\n        String eta = json != null ? json.optString(\"etaShort\", \"--\") : \"--\";\n        if (\"eta\".equals(mode)) {\n            drawTextCentered(frame, size, \"ETA\", 4, 180);\n            String e = eta.replaceAll(\"[^0-9MmHh:]\", \"\");\n            if (e.length() > 5) e = e.substring(0, 5);\n            drawTextCentered(frame, size, e.isEmpty() ? \"--\" : e, 12, 255);\n        } else if (\"compass\".equals(mode)) {\n            int mid = size / 2;\n            for (int y = 5; y <= 18; y++) setPixel(frame, size, mid, y, 255);\n            setPixel(frame, size, mid - 1, 6, 255); setPixel(frame, size, mid + 1, 6, 255);\n            setPixel(frame, size, mid - 2, 7, 255); setPixel(frame, size, mid + 2, 7, 255);\n            drawTextCentered(frame, size, \"N\", 19, 170);\n        } else {\n            drawTextCentered(frame, size, String.valueOf(speed), 6, 255);\n            drawTextCentered(frame, size, \"KMH\", 13, 170);\n            drawBar(frame, size, 19, Math.min(1.0, speed / 130.0));\n        }\n    }\n\n    private void drawBar(int[] frame, int size, int y, double ratio) {\n        int x0 = 5;\n        int x1 = size - 6;\n        int w = x1 - x0 + 1;\n        int filled = (int) Math.round(Math.max(0.0, Math.min(1.0, ratio)) * w);\n        for (int i = 0; i < w; i++) {\n            int br = i < filled ? 255 : 48;\n            setPixel(frame, size, x0 + i, y, br);\n            setPixel(frame, size, x0 + i, y + 1, br);\n        }\n    }\n\n    private void drawTextCentered(int[] frame, int size, String rawText, int startY, int brightness) {\n        if (rawText == null) return;\n        String text = rawText.toUpperCase(Locale.US);\n        int totalW = 0;\n        for (int i = 0; i < text.length(); i++) {\n            totalW += getGlyphWidth(text.charAt(i)) + (i < text.length() - 1 ? 1 : 0);\n        }\n        int curX = (size - totalW) / 2;\n        for (int i = 0; i < text.length(); i++) {\n            char c = text.charAt(i);\n            int[] glyph = getGlyph3x5(c);\n            int gw = getGlyphWidth(c);\n            for (int row = 0; row < 5; row++) {\n                int bits = glyph[row];\n                for (int col = 0; col < gw; col++) {\n                    if (((bits >> (gw - 1 - col)) &amp; 1) == 1) {\n                        setPixel(frame, size, curX + col, startY + row, brightness);\n                    }\n                }\n            }\n            curX += gw + 1;\n        }\n    }\n\n    private int getGlyphWidth(char c) {\n        return (c == '.' || c == ':' || c == '!' || c == 'I') ? 1 : (c == ' ' ? 2 : 3);\n    }\n\n    private int[] getGlyph3x5(char c) {\n        switch (c) {\n            case '0': return new int[]{7, 5, 5, 5, 7};\n            case '1': return new int[]{2, 6, 2, 2, 7};\n            case '2': return new int[]{7, 1, 7, 4, 7};\n            case '3': return new int[]{7, 1, 7, 1, 7};\n            case '4': return new int[]{5, 5, 7, 1, 1};\n            case '5': return new int[]{7, 4, 7, 1, 7};\n            case '6': return new int[]{7, 4, 7, 5, 7};\n            case '7': return new int[]{7, 1, 1, 2, 2};\n            case '8': return new int[]{7, 5, 7, 5, 7};\n            case '9': return new int[]{7, 5, 7, 1, 7};\n            case 'A': return new int[]{2, 5, 7, 5, 5};\n            case 'B': return new int[]{6, 5, 6, 5, 6};\n            case 'C': return new int[]{7, 4, 4, 4, 7};\n            case 'D': return new int[]{6, 5, 5, 5, 6};\n            case 'E': return new int[]{7, 4, 6, 4, 7};\n            case 'F': return new int[]{7, 4, 6, 4, 4};\n            case 'G': return new int[]{7, 4, 5, 5, 7};\n            case 'H': return new int[]{5, 5, 7, 5, 5};\n            case 'I': return new int[]{1, 1, 1, 1, 1};\n            case 'J': return new int[]{1, 1, 1, 5, 7};\n            case 'K': return new int[]{5, 5, 6, 5, 5};\n            case 'L': return new int[]{4, 4, 4, 4, 7};\n            case 'M': return new int[]{5, 7, 7, 5, 5};\n            case 'N': return new int[]{5, 7, 7, 7, 5};\n            case 'O': return new int[]{7, 5, 5, 5, 7};\n            case 'P': return new int[]{7, 5, 7, 4, 4};\n            case 'Q': return new int[]{7, 5, 5, 7, 1};\n            case 'R': return new int[]{7, 5, 6, 5, 5};\n            case 'S': return new int[]{7, 4, 7, 1, 7};\n            case 'T': return new int[]{7, 2, 2, 2, 2};\n            case 'U': return new int[]{5, 5, 5, 5, 7};\n            case 'V': return new int[]{5, 5, 5, 2, 2};\n            case 'W': return new int[]{5, 5, 7, 7, 5};\n            case 'X': return new int[]{5, 5, 2, 5, 5};\n            case 'Y': return new int[]{5, 5, 2, 2, 2};\n            case 'Z': return new int[]{7, 1, 2, 4, 7};\n            case '.': return new int[]{0, 0, 0, 0, 1};\n            case ':': return new int[]{0, 1, 0, 1, 0};\n            case '+': return new int[]{0, 2, 7, 2, 0};\n            case '-': return new int[]{0, 0, 7, 0, 0};\n            case '%': return new int[]{5, 1, 2, 4, 5};\n            case '/': return new int[]{1, 1, 2, 4, 4};\n            case '!': return new int[]{1, 1, 1, 0, 1};\n            case '?': return new int[]{7, 1, 2, 0, 2};\n            default:  return new int[]{0, 0, 0, 0, 0};\n        }\n    }\n\n    private void setPixel(int[] frame, int size, int x, int y, int brightness) {\n        if (x >= 0 && x < size && y >= 0 && y < size) {\n            int clamped = Math.max(0, Math.min(255, brightness));\n            frame[y * size + x] = (clamped * MAX_HARDWARE_BRIGHTNESS) / 255;\n        }\n    }\n\n    private void applyCircularMask(int[] frame, int size) {\n        double center = (size - 1) / 2.0;\n        double maxR = center + 0.5;\n        for (int y = 0; y < size; y++) {\n            for (int x = 0; x < size; x++) {\n                double dx = x - center;\n                double dy = y - center;\n                if (Math.sqrt(dx * dx + dy * dy) > maxR) frame[y * size + x] = 0;\n            }\n        }\n    }\n\n    private void pushFrame(int[] frame) {\n        if (!serviceConnected || managerInstance == null) return;\n        try {\n            Class<?> cls = managerInstance.getClass();\n            try {\n                cls.getMethod(\"setMatrixFrame\", int[].class).invoke(managerInstance, new Object[]{frame});\n            } catch (NoSuchMethodException ignored) {\n                cls.getMethod(\"setAppMatrixFrame\", int[].class).invoke(managerInstance, new Object[]{frame});\n            }\n        } catch (Throwable t) {\n            Log.e(TAG, \"pushFrame failed\", t);\n        }\n    }\n\n    private String resolveDeviceTarget() {\n        boolean is25111p = invokeCommonBoolean(\"is25111p\");\n        String fieldName = is25111p ? \"DEVICE_25111p\" : \"DEVICE_23112\";\n        String fallback = is25111p ? \"A069P\" : \"A024\";\n        try {\n            Object val = Class.forName(CLASS_GLYPH).getField(fieldName).get(null);\n            if (val instanceof String && !((String) val).isEmpty()) return (String) val;\n        } catch (Throwable ignored) {}\n        return fallback;\n    }\n\n    private int readCommonMatrixLength() {\n        try {\n            Object res = Class.forName(CLASS_COMMON).getMethod(\"getDeviceMatrixLength\").invoke(null);\n            if (res instanceof Number) return ((Number) res).intValue();\n        } catch (Throwable ignored) {}\n        return -1;\n    }\n\n    private boolean invokeCommonBoolean(String methodName) {\n        try {\n            return Boolean.TRUE.equals(Class.forName(CLASS_COMMON).getMethod(methodName).invoke(null));\n        } catch (Throwable ignored) {\n            return false;\n        }\n    }\n\n    private static int readToyInt(String fieldName, int fallback) {\n        try {\n            Object val = Class.forName(CLASS_TOY).getField(fieldName).get(null);\n            if (val instanceof Number) return ((Number) val).intValue();\n        } catch (Throwable ignored) {}\n        return fallback;\n    }\n\n    private static String readToyString(String fieldName, String fallback) {\n        try {\n            Object val = Class.forName(CLASS_TOY).getField(fieldName).get(null);\n            if (val instanceof String && !((String) val).isEmpty()) return (String) val;\n        } catch (Throwable ignored) {}\n        return fallback;\n    }\n}\n", 'utf8');

fs.writeFileSync(path.join(RES_DIR, 'layout', 'widget_dfwmaps_card.xml'), "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<FrameLayout xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    android:layout_width=\"match_parent\"\n    android:layout_height=\"match_parent\">\n\n    <ImageView\n        android:id=\"@+id/card_widget_canvas\"\n        android:layout_width=\"match_parent\"\n        android:layout_height=\"match_parent\"\n        android:scaleType=\"fitXY\"\n        android:contentDescription=\"@string/dfw_card_widget_name\" />\n</FrameLayout>\n", 'utf8');
fs.writeFileSync(path.join(RES_DIR, 'layout', 'widget_dfwmaps_glyph.xml'), "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<FrameLayout xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    android:layout_width=\"match_parent\"\n    android:layout_height=\"match_parent\">\n\n    <ImageView\n        android:id=\"@+id/glyph_widget_canvas\"\n        android:layout_width=\"match_parent\"\n        android:layout_height=\"match_parent\"\n        android:scaleType=\"fitCenter\"\n        android:contentDescription=\"@string/glyph_toy_name\" />\n\n    <TextView\n        android:id=\"@+id/glyph_widget_open_btn\"\n        android:layout_width=\"42dp\"\n        android:layout_height=\"42dp\"\n        android:layout_gravity=\"top|end\"\n        android:background=\"@android:color/transparent\"\n        android:text=\"\" />\n</FrameLayout>\n", 'utf8');
fs.writeFileSync(path.join(RES_DIR, 'xml', 'dfwmaps_widget_info.xml'), "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<appwidget-provider xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    android:minWidth=\"250dp\"\n    android:minHeight=\"110dp\"\n    android:targetCellWidth=\"4\"\n    android:targetCellHeight=\"2\"\n    android:resizeMode=\"horizontal|vertical\"\n    android:updatePeriodMillis=\"1800000\"\n    android:initialLayout=\"@layout/widget_dfwmaps_card\"\n    android:widgetCategory=\"home_screen\" />\n", 'utf8');
fs.writeFileSync(path.join(RES_DIR, 'xml', 'dfwmaps_glyph_widget_info.xml'), "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<appwidget-provider xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    android:minWidth=\"110dp\"\n    android:minHeight=\"110dp\"\n    android:targetCellWidth=\"2\"\n    android:targetCellHeight=\"2\"\n    android:resizeMode=\"horizontal|vertical\"\n    android:updatePeriodMillis=\"1800000\"\n    android:initialLayout=\"@layout/widget_dfwmaps_glyph\"\n    android:widgetCategory=\"home_screen\" />\n", 'utf8');
fs.writeFileSync(path.join(RES_DIR, 'drawable', 'ic_glyph_toy_dfwmaps.xml'), "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<vector xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    android:width=\"48dp\"\n    android:height=\"48dp\"\n    android:viewportWidth=\"24\"\n    android:viewportHeight=\"24\">\n    <path\n        android:fillColor=\"#FFFFFF\"\n        android:pathData=\"M12,2A10,10 0 1,0 22,12A10,10 0 0,0 12,2ZM12,20A8,8 0 1,1 20,12A8,8 0 0,1 12,20Z\" />\n    <path\n        android:fillColor=\"#FF3030\"\n        android:pathData=\"M12,7.5A4.5,4.5 0 1,0 16.5,12A4.5,4.5 0 0,0 12,7.5Z\" />\n</vector>\n", 'utf8');
fs.writeFileSync(path.join(RES_DIR, 'values', 'dfw_widget_strings.xml'), "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n    <string name=\"dfw_card_widget_name\">DFWMaps - Navigation &amp; ETA</string>\n    <string name=\"glyph_toy_name\">DFWMaps Glyph</string>\n    <string name=\"glyph_toy_summary\">Speed telemetry, ETA &amp; compass</string>\n</resources>\n", 'utf8');

if (fs.existsSync(MANIFEST_PATH)) {
  let m = fs.readFileSync(MANIFEST_PATH, 'utf8');
  if (!m.includes('xmlns:tools=')) {
    m = m.replace('<manifest ', '<manifest xmlns:tools="http://schemas.android.com/tools" ');
  }
  if (!m.includes('tools:overrideLibrary="com.nothing.thirdparty"')) {
    m = m.replace('<application', '<uses-sdk tools:overrideLibrary="com.nothing.thirdparty" />\n    <uses-permission android:name="com.nothing.ketchum.permission.ENABLE" />\n    <uses-permission android:name="android.permission.VIBRATE" />\n    <application');
  }
  if (m.includes('<queries>') && !m.includes('<package android:name="com.nothing.thirdparty"')) {
    m = m.replace('<queries>', '<queries>\n        <package android:name="com.nothing.thirdparty" />');
  }
  if (!m.includes('NothingKey')) {
    m = m.replace('</application>', '        <meta-data android:name="NothingKey" android:value="test" />\n    </application>');
  }
  if (!m.includes('DFWMapsGlyphToyService')) {
    m = m.replace('</application>', `        <service
            android:name=".DFWMapsGlyphToyService"
            android:exported="true">
            <intent-filter>
                <action android:name="com.nothing.glyph.TOY" />
            </intent-filter>
            <meta-data android:name="com.nothing.glyph.toy.name" android:resource="@string/glyph_toy_name" />
            <meta-data android:name="com.nothing.glyph.toy.image" android:resource="@drawable/ic_glyph_toy_dfwmaps" />
            <meta-data android:name="com.nothing.glyph.toy.summary" android:resource="@string/glyph_toy_summary" />
            <meta-data android:name="com.nothing.glyph.toy.aod_support" android:value="1" />
        </service>
        <receiver
            android:name=".DFWMapsWidgetProvider"
            android:exported="true"
            android:label="DFWMaps - Navigation &amp; ETA">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/dfwmaps_widget_info" />
        </receiver>
        <receiver
            android:name=".DFWMapsGlyphWidgetProvider"
            android:exported="true"
            android:label="DFWMaps Glyph">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="be.dualsfwshield.dfwmaps.ACTION_GLYPH_CYCLE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/dfwmaps_glyph_widget_info" />
        </receiver>
    </application>`);
  }
  fs.writeFileSync(MANIFEST_PATH, m, 'utf8');
}

if (fs.existsSync(GRADLE_PATH)) {
  let g = fs.readFileSync(GRADLE_PATH, 'utf8');
  if (!g.includes('GlyphMatrixSDK.aar')) {
    g = g.replace(/dependencies\s*\{/, "dependencies {\n    implementation files('libs/GlyphMatrixSDK.aar')");
    fs.writeFileSync(GRADLE_PATH, g, 'utf8');
  }
}
const PROGUARD_PATH = path.join(ROOT, 'android', 'app', 'proguard-rules.pro');
const pgRules = "\n-keep class com.nothing.ketchum.** { *; }\n-dontwarn com.nothing.ketchum.**\n-keep class com.nothing.thirdparty.** { *; }\n-dontwarn com.nothing.thirdparty.**\n-keepclassmembers class * extends com.getcapacitor.Plugin {\n    @com.getcapacitor.PluginMethod <methods>;\n}\n";
if (fs.existsSync(PROGUARD_PATH)) {
  let pg = fs.readFileSync(PROGUARD_PATH, 'utf8');
  if (!pg.includes('com.nothing.ketchum')) fs.writeFileSync(PROGUARD_PATH, pg + pgRules, 'utf8');
} else {
  fs.writeFileSync(PROGUARD_PATH, pgRules, 'utf8');
}
const ROOT_GRADLE = path.join(ROOT, 'android', 'build.gradle');
if (fs.existsSync(ROOT_GRADLE)) {
  let rg = fs.readFileSync(ROOT_GRADLE, 'utf8');
  if (!rg.includes('maven-central.storage-download.googleapis.com')) {
    rg = rg.replace(/mavenCentral\(\)/g, "maven { url 'https://maven-central.storage-download.googleapis.com/maven2' }\n        mavenCentral()");
    fs.writeFileSync(ROOT_GRADLE, rg, 'utf8');
  }
}
console.log('[DFWMaps] Widget + Nothing Glyph Toy configured.');
