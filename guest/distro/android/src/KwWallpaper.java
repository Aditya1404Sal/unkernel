// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Aditya Salunkhe
// The looks' wallpaper setter (rootfs/usr/lib/kw-android/kw-wallpaper.dex, look.sh): FILE as the home and lock
// screen wallpaper through the wallpaper service's setWallpaper, as WallpaperManager.setStream calls it, so the service
// crops it and reads its colours. Run by app_process as uid 1000, the "android" package's (zz-kw-android.rc):
//   CLASSPATH=kw-wallpaper.dex app_process /system/bin KwWallpaper FILE
// The service's interface is hidden API, found by reflection. The build host may have no JDK, so the dex is in the
// tree; rebuilt here with javac (JDK 21) and D8 9.2.4 (build-tools 37.0.0) against android-36's android.jar:
//   javac --release 17 -cp android.jar -d out KwWallpaper.java
//   d8 --release --min-api 36 --lib android.jar --output out out/KwWallpaper.class
// out/classes.dex is kw-wallpaper.dex, sha256 3c051791527138efc54dd9197c0d310367059c91e5d070077495805ccb487f5f
// (build.sh checks it).

import android.os.Bundle;
import android.os.IBinder;
import android.os.ParcelFileDescriptor;
import java.io.FileInputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;

public class KwWallpaper {
    public static void main(String[] args) throws Exception {
        if (args.length != 1) {
            System.err.println("usage: KwWallpaper FILE");
            System.exit(2);
        }
        IBinder b = (IBinder) Class.forName("android.os.ServiceManager").getMethod("getService", String.class)
                .invoke(null, "wallpaper");
        Object wm = Class.forName("android.app.IWallpaperManager$Stub").getMethod("asInterface", IBinder.class)
                .invoke(null, b);
        Method set = null;
        for (Method m : wm.getClass().getMethods()) {
            if (m.getName().equals("setWallpaper")) set = m;
        }
        // setWallpaper(name, callingPackage, description, allowBackup, extras, which, completion, userId)
        Class<?>[] types = set.getParameterTypes();
        Object[] a = new Object[types.length];
        int strings = 0, ints = 0;
        for (int i = 0; i < types.length; i++) {
            Class<?> t = types[i];
            if (t == String.class) a[i] = strings++ == 0 ? "kw" : "android";
            else if (t == boolean.class) a[i] = true;
            else if (t == int.class) a[i] = ints++ == 0 ? 3 : 0;     // FLAG_SYSTEM | FLAG_LOCK, then user 0
            else if (t == Bundle.class) a[i] = new Bundle();
            else if (t.getName().equals("android.app.wallpaper.WallpaperDescription")) {
                Object builder = Class.forName(t.getName() + "$Builder").getConstructor().newInstance();
                a[i] = builder.getClass().getMethod("build").invoke(builder);
            }
        }
        ParcelFileDescriptor fd = (ParcelFileDescriptor) set.invoke(wm, a);
        if (fd == null) {
            System.err.println("KwWallpaper: the wallpaper service refused " + args[0]);
            System.exit(1);
        }
        try (FileInputStream in = new FileInputStream(args[0]);
                OutputStream out = new ParcelFileDescriptor.AutoCloseOutputStream(fd)) {
            in.transferTo(out);
        }
    }
}
