import android.app.Application;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Looper;

import java.io.*;
import java.lang.reflect.*;
import java.net.*;
import java.util.*;

public class ApiFetch {
    static void log(String s) { System.err.println(s); System.err.flush(); }
    static final String UA = "com.zhiliaoapp.musically/2024800040 (Linux; U; Android 15; en_US; I2213; Build/AP3A.240905.015.A2; Cronet/TTNetVersion:61c46069 2026-11-11 QuicVersion:11b0c8c6 2026-10-27)";

    static final String PKG = "com.zhiliaoapp.musically";
    static String envPath(String name, String fallback) {
        String v = System.getenv(name);
        return (v == null || v.length() == 0) ? fallback : v;
    }
    static final String APK_PATH = envPath("TT_APK", "/root/tiktok.apk");
    static final String LIB_DIR = envPath("TT_LIB_DIR", "/tmp/opencode/fakeapp/lib");
    static final String WORK_DIR = envPath("TT_WORK_DIR", "/tmp/opencode/fakeapp");
    static final String CERT_PATH = envPath("TT_CERT", "/tmp/opencode/ttsig/cert.der");
    static final String DEXOPT_DIR = envPath("TT_DEXOPT_DIR", "/tmp/opencode/fakeapp/dexopt");
    static byte[] CERT;
    static PackageManager PM;

    static PackageInfo pkgInfo(String pkg, byte[] cert) {
        PackageInfo pi = new PackageInfo();
        pi.packageName = pkg;
        pi.versionCode = 2024800040;
        pi.versionName = "48.0.4";
        pi.signatures = new Signature[]{ new Signature(cert) };
        pi.applicationInfo = appInfo(pkg);
        pi.firstInstallTime = 1700000000000L;
        pi.lastUpdateTime = 1700000000000L;
        pi.requestedPermissions = new String[0];
        return pi;
    }
    static ApplicationInfo appInfo(String pkg) {
        ApplicationInfo ai = new ApplicationInfo();
        ai.packageName = pkg;
        ai.sourceDir = APK_PATH;
        ai.publicSourceDir = APK_PATH;
        ai.nativeLibraryDir = LIB_DIR;
        ai.dataDir = WORK_DIR;
        ai.splitSourceDirs = new String[0];
        ai.splitPublicSourceDirs = new String[0];
        ai.flags = ApplicationInfo.FLAG_INSTALLED;
        return ai;
    }

    static PackageManager makePM(Object sysImpl, Object realIpm, final byte[] cert) throws Exception {
        Class<?> ipmC = Class.forName("android.content.pm.IPackageManager");
        Object proxy = java.lang.reflect.Proxy.newProxyInstance(ipmC.getClassLoader(), new Class<?>[]{ ipmC }, new InvocationHandler() {
            @Override public Object invoke(Object p, Method m, Object[] a) throws Throwable {
                String name = m.getName();
                if (a != null && a.length >= 1) {
                    String pkg = null;
                    if (a[0] instanceof String) pkg = (String) a[0];
                    else if (a[0] != null && a[0].getClass().getName().equals("android.content.pm.VersionedPackage"))
                        pkg = (String) a[0].getClass().getMethod("getPackageName").invoke(a[0]);
                    if (pkg != null && (PKG.equals(pkg) || "android".equals(pkg))) {
                        if (name.equals("getPackageInfo")) { log("PM_PROXY " + name + " " + pkg); return pkgInfo(pkg, cert); }
                        if (name.equals("getApplicationInfo")) { log("PM_PROXY " + name + " " + pkg); return appInfo(pkg); }
                    }
                    if (pkg != null && name.startsWith("get")) log("PM_PASS " + name + " " + pkg);
                }
                try { return m.invoke(realIpm, a); }
                catch (InvocationTargetException e) { throw e.getCause(); }
            }
        });
        Class<?> apm = Class.forName("android.app.ApplicationPackageManager");
        Constructor<?> ctor = apm.getDeclaredConstructor(Class.forName("android.app.ContextImpl"), ipmC);
        ctor.setAccessible(true);
        Object pm = ctor.newInstance(sysImpl, proxy);
        log("FAKEPM_READY " + pm);
        return (PackageManager) pm;
    }

    public static class FakeApp extends Application {
        @Override public Context getApplicationContext() { return this; }
        @Override public PackageManager getPackageManager() { return PM; }
        @Override public String getPackageName() { return PKG; }
        @Override public String getPackageCodePath() { return APK_PATH; }
        @Override public String getPackageResourcePath() { return APK_PATH; }
        @Override public Context createPackageContext(String pkg, int flags) { return this; }
        @Override public ApplicationInfo getApplicationInfo() { return appInfo(getPackageName()); }
        @Override public File getDir(String name, int mode) { File f = new File(WORK_DIR + "/" + name); f.mkdirs(); return f; }
        @Override public File getFilesDir() { File f = new File(WORK_DIR + "/files"); f.mkdirs(); return f; }
        @Override public File getCacheDir() { File f = new File(WORK_DIR + "/cache"); f.mkdirs(); return f; }
        @Override public File getNoBackupFilesDir() { File f = new File(WORK_DIR + "/nobackup"); f.mkdirs(); return f; }
        @Override public File getExternalFilesDir(String t) { File f = new File(WORK_DIR + "/ext"); f.mkdirs(); return f; }
        @Override public File getObbDir() { File f = new File(WORK_DIR + "/obb"); f.mkdirs(); return f; }
    }

    static void setField(Object o, String name, Object v) throws Exception {
        Field f = null;
        for (Class<?> c = o.getClass(); c != null && f == null; c = c.getSuperclass()) {
            try { f = c.getDeclaredField(name); } catch (NoSuchFieldException ignored) {}
        }
        if (f == null) throw new NoSuchFieldException(name);
        f.setAccessible(true); f.set(o, v);
    }
    static Object getField(Object o, String name) throws Exception {
        Field f = null;
        for (Class<?> c = o.getClass(); c != null && f == null; c = c.getSuperclass()) {
            try { f = c.getDeclaredField(name); } catch (NoSuchFieldException ignored) {}
        }
        if (f == null) throw new NoSuchFieldException(name);
        f.setAccessible(true); return f.get(o);
    }

    static Object callback = null;
    static Method onAdd = null;
    static String ticket = String.valueOf(System.currentTimeMillis());
    static String bodyStub = null;
    static String bodyContentType = null;

    static Map<String, String> extraHeaders() {
        Map<String, String> out = new LinkedHashMap<String, String>();
        String extra = System.getenv("TT_EXTRA_HEADERS");
        if (extra != null && extra.length() > 0) {
            for (String kv : extra.split("\\|")) {
                int i = kv.indexOf('=');
                if (i > 0) out.put(kv.substring(0, i), kv.substring(i + 1));
            }
        }
        return out;
    }

    static Map<String, String> sign(String url) throws Exception {
        Map<String, List<String>> hdrs = new LinkedHashMap<String, List<String>>();
        hdrs.put("user-agent", Collections.singletonList(UA));
        String cookie = System.getenv("TT_COOKIE");
        if (cookie != null && cookie.length() > 0) hdrs.put("cookie", Collections.singletonList(cookie));
        hdrs.put("x-ss-req-ticket", Collections.singletonList(ticket));
        String region = System.getenv("TT_REGION");
        if (region != null && region.length() > 0) {
            hdrs.put("x-tt-store-region", Collections.singletonList(region));
            hdrs.put("x-tt-store-region-src", Collections.singletonList("did"));
        }
        for (Map.Entry<String, String> e : extraHeaders().entrySet()) {
            hdrs.put(e.getKey(), Collections.singletonList(e.getValue()));
        }
        if (bodyContentType != null) hdrs.put("content-type", Collections.singletonList(bodyContentType));
        if (bodyStub != null) hdrs.put("x-ss-stub", Collections.singletonList(bodyStub));
        Object hm = onAdd.invoke(callback, url, hdrs);
        Map<String, String> out = new LinkedHashMap<String, String>();
        if (hm != null) {
            for (Map.Entry<?, ?> e : ((Map<?, ?>) hm).entrySet()) out.put(String.valueOf(e.getKey()), String.valueOf(e.getValue()));
        }
        return out;
    }

    static ClassLoader APK_LOADER;
    static Method TT_ENC;

    static void initTtEncrypt(ClassLoader loader, Object app) throws Exception {
        Class<?> libCls = Class.forName("com.bytedance.librarian.Librarian", true, loader);
        Class<?> monCls = Class.forName("com.bytedance.librarian.LibrarianMonitor", true, loader);
        Method init = libCls.getDeclaredMethod("LJ", android.content.Context.class, String.class, boolean.class, boolean.class, monCls);
        init.setAccessible(true);
        init.invoke(null, app, "1.0.0", false, false, null);
        log("LIBRARIAN_INIT_OK");
        Class<?> implCls = Class.forName("com.bytedance.librarian.LibrarianImpl", true, loader);
        Object impl = implCls.getDeclaredField("instance").get(null);
        Field wd = implCls.getDeclaredField("mWorkDir");
        wd.setAccessible(true);
        wd.set(impl, new java.io.File(LIB_DIR));
        log("LIBRARIAN_WORKDIR_SET " + impl);
        Class<?> eu = Class.forName("com.bytedance.frameworks.encryptor.EncryptorUtil", true, loader);
        TT_ENC = eu.getMethod("LIZ", int.class, byte[].class);
        TT_ENC.setAccessible(true);
        log("TTENC_READY");
    }

    static byte[] ttEncrypt(byte[] data) throws Exception {
        return (byte[]) TT_ENC.invoke(null, data.length, data);
    }

    static byte[] gzip(byte[] data) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        java.util.zip.GZIPOutputStream gz = new java.util.zip.GZIPOutputStream(bos);
        gz.write(data);
        gz.close();
        return bos.toByteArray();
    }

    public static void main(String[] args) {
        if (args.length < 1) { log("usage: ApiFetch URL"); System.exit(2); }
        String url = args[args.length - 1];
        try {
            Class<?> vm = Class.forName("dalvik.system.VMRuntime");
            Object runtime = vm.getMethod("getRuntime").invoke(null);
            vm.getMethod("setHiddenApiExemptions", String[].class).invoke(runtime, (Object) new String[]{"L"});
            Looper.prepareMainLooper();
            Class<?> at = Class.forName("android.app.ActivityThread");
            Object thread = at.getMethod("systemMain").invoke(null);
            CERT = java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(CERT_PATH));
            Object sysImpl = at.getMethod("getSystemContext").invoke(thread);
            Object ipm = at.getMethod("getPackageManager").invoke(null);
            PM = makePM(sysImpl, ipm, CERT);
            log("FAKEPM_READY cert=" + CERT.length + " sys=" + sysImpl + " ipm=" + ipm);
            FakeApp app = new FakeApp();
            Field f = at.getDeclaredField("mInitialApplication");
            f.setAccessible(true); f.set(thread, app);

            Class<?> dcl = Class.forName("dalvik.system.DexClassLoader");
            ClassLoader loader = (ClassLoader) dcl.getConstructor(String.class, String.class, String.class, ClassLoader.class)
                    .newInstance(APK_PATH, DEXOPT_DIR,
                            LIB_DIR, ApiFetch.class.getClassLoader());
            if ("1".equals(System.getenv("TT_ENCRYPT_PROBE"))) {
                initTtEncrypt(loader, app);
                byte[] data = ("TESTDATA-" + System.currentTimeMillis()).getBytes("UTF-8");
                byte[] out = ttEncrypt(data);
                log("TTENC in=" + data.length + " out=" + (out == null ? -1 : out.length));
                if (out != null) {
                    StringBuilder hx = new StringBuilder();
                    for (int i = 0; i < Math.min(out.length, 64); i++) hx.append(String.format("%02x", out[i]));
                    log("TTENC_HEX " + hx);
                }
                System.out.flush();
                System.exit(0);
            }
            if (System.getenv("TT_ENC_TEXT") != null) {
                initTtEncrypt(loader, app);
                byte[] raw = System.getenv("TT_ENC_TEXT").getBytes("UTF-8");
                byte[] enc = ttEncrypt(raw);
                String b64 = android.util.Base64.encodeToString(enc,
                        android.util.Base64.NO_WRAP);
                String b64url = java.net.URLEncoder.encode(b64, "UTF-8");
                System.out.println(b64);
                System.out.println("URLENC:" + b64url);
                System.out.flush();
                System.exit(0);
            }
            if (System.getenv("TT_TTINFO_Q") != null) {
                initTtEncrypt(loader, app);
                byte[] gz = gzip(System.getenv("TT_TTINFO_Q").getBytes("UTF-8"));
                byte[] enc = ttEncrypt(gz);
                String b64 = android.util.Base64.encodeToString(enc,
                        android.util.Base64.URL_SAFE | android.util.Base64.NO_WRAP);
                System.out.println(b64);
                System.out.flush();
                System.exit(0);
            }
            if (System.getenv("TT_ENC_FILE") != null) {
                initTtEncrypt(loader, app);
                byte[] raw = java.nio.file.Files.readAllBytes(
                        java.nio.file.Paths.get(System.getenv("TT_ENC_FILE")));
                byte[] gz = gzip(raw);
                byte[] enc = ttEncrypt(gz);
                String out = System.getenv("TT_ENC_OUT");
                if (out == null) out = System.getenv("TT_ENC_FILE") + ".enc";
                java.nio.file.Files.write(java.nio.file.Paths.get(out), enc);
                log("TTENC_FILE raw=" + raw.length + " gz=" + gz.length + " enc=" + enc.length + " -> " + out);
                System.out.flush();
                System.exit(0);
            }
            Class<?> h2 = Class.forName("ms.bd.o.h2", true, loader);
            Method liziz = null;
            for (Method m : h2.getDeclaredMethods()) if (m.getName().equals("LIZIZ")) liziz = m;
            liziz.setAccessible(true);
            liziz.invoke(null, app, "metasec_ov");

            Class<?> rh = Class.forName("X.07rh", true, loader);
            Object c0 = rh.getConstructor(String.class).newInstance("1233");
            setField(c0, "LIZIZ", "googleplay");
            setField(c0, "LJIIIZ", 0);
            setField(c0, "LJIIJ", 1);
            Map map = (Map) getField(c0, "LJIILIIL");
            map.put("ms_settings_android", "{}");
            Method lizj = null;
            for (Method m : h2.getDeclaredMethods()) if (m.getName().equals("LIZJ")) lizj = m;
            lizj.setAccessible(true);
            lizj.invoke(null, app, c0);

            Method liz = null;
            for (Method m : h2.getDeclaredMethods()) if (m.getName().equals("LIZ")) liz = m;
            liz.setAccessible(true);
            Object g2 = liz.invoke(null, "1233");
            long handle = (Long) getField(g2, "LIZ");
            String deviceId = System.getenv("TT_DEVICE_ID");
            String installId = System.getenv("TT_INSTALL_ID");
            if (deviceId == null) deviceId = "7300000000000000001";
            if (installId == null) installId = "7300000000000000002";
            g2.getClass().getMethod("setDeviceID", String.class).invoke(g2, deviceId);
            g2.getClass().getMethod("setInstallID", String.class).invoke(g2, installId);
            log("IDS device=" + deviceId + " iid=" + installId);

            Class<?> n2 = Class.forName("ms.bd.o.n2", true, loader);
            Object n2o = n2.getConstructor().newInstance();
            Method lizj2 = null;
            for (Method m : n2.getDeclaredMethods()) if (m.getName().equals("LIZJ")) lizj2 = m;
            lizj2.setAccessible(true);
            lizj2.invoke(n2o, handle);

            Class<?> yw = Class.forName("X.03Yw", true, loader);
            Field cbField = yw.getDeclaredField("LJIILJJIL");
            cbField.setAccessible(true);
            callback = cbField.get(null);
            onAdd = callback.getClass().getMethod("onCallToAddSecurityFactor", String.class, Map.class);
            log("SIGNER_READY");

            String method = System.getenv("TT_METHOD");
            if (method == null || method.length() == 0) method = "GET";
            byte[] body = null;
            String bodyFile = System.getenv("TT_BODY_FILE");
            if ("POST".equals(method) && bodyFile != null && bodyFile.length() > 0) {
                body = java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(bodyFile));
                bodyContentType = System.getenv("TT_CONTENT_TYPE");
                if (bodyContentType == null || bodyContentType.length() == 0)
                    bodyContentType = "application/x-www-form-urlencoded";
                java.security.MessageDigest md = java.security.MessageDigest.getInstance("MD5");
                byte[] dig = md.digest(body);
                StringBuilder sb = new StringBuilder();
                for (byte b : dig) sb.append(String.format("%02x", b));
                bodyStub = sb.toString();
            }

            Map<String, String> sh = sign(url);
            log("SIGNED " + sh.keySet());
            if ("1".equals(System.getenv("TT_PRINT_ONLY"))) {
                System.out.println("X-SS-REQ-TICKET: " + ticket);
                for (Map.Entry<String, String> e : sh.entrySet()) System.out.println(e.getKey() + ": " + e.getValue());
                if (bodyStub != null) System.out.println("X-SS-STUB: " + bodyStub);
                System.out.flush();
                System.exit(0);
            }

            HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setRequestMethod(method);
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(30000);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("User-Agent", UA);
            conn.setRequestProperty("Accept-Encoding", "identity");
            String cookie = System.getenv("TT_COOKIE");
            if (cookie != null && cookie.length() > 0) conn.setRequestProperty("Cookie", cookie);
            conn.setRequestProperty("X-SS-REQ-TICKET", ticket);
            for (Map.Entry<String, String> e : extraHeaders().entrySet()) conn.setRequestProperty(e.getKey(), e.getValue());
            for (Map.Entry<String, String> e : sh.entrySet()) conn.setRequestProperty(e.getKey(), e.getValue());
            if (body != null) {
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", bodyContentType);
                conn.setFixedLengthStreamingMode(body.length);
                conn.setRequestProperty("X-SS-STUB", bodyStub);
                OutputStream os = conn.getOutputStream();
                os.write(body); os.flush(); os.close();
                log("POST " + body.length + " stub=" + bodyStub);
            }
            int code = conn.getResponseCode();
            log("HTTP " + code);
            if ("1".equals(System.getenv("TT_DUMP_HEADERS"))) {
                for (Map.Entry<String, List<String>> e : conn.getHeaderFields().entrySet()) {
                    if (e.getKey() == null) continue;
                    for (String v : e.getValue()) log("HDR " + e.getKey() + ": " + v);
                }
            }
            StringBuilder meta = new StringBuilder();
            for (Map.Entry<String, List<String>> e : conn.getHeaderFields().entrySet()) {
                if (e.getKey() == null) continue;
                if (e.getKey().equalsIgnoreCase("content-type") || e.getKey().equalsIgnoreCase("content-length")
                        || e.getKey().equalsIgnoreCase("x-tt-logid")) {
                    meta.append(e.getKey()).append(": ").append(e.getValue()).append("\n");
                }
            }
            System.err.print(meta);
            InputStream is = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            if (is != null) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) > 0) { bos.write(buf, 0, n); if (bos.size() > 5000000) break; }
                is.close();
            }
            String respBody = new String(bos.toByteArray(), "UTF-8");
            System.out.println(respBody);
            System.out.flush();
        } catch (Throwable t) {
            log("FAIL " + t);
            Throwable c = t; int n = 0;
            while (c != null && n < 6) { c.printStackTrace(System.err); c = c.getCause(); n++; }
            System.exit(1);
        }
        System.exit(0);
    }
}
