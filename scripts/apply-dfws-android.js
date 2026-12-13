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

console.log('[DFWS] Android launcher, deep-link (' + SCHEME + ') & versionCode updated.');
