// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Sets the system locales as Settings does (LocalePicker.updateLocales), with no restart; every Android version takes it.
// Run as root: CLASSPATH=wd-locale.dex app_process /system/bin LocaleSet de-DE
public class LocaleSet {
	public static void main(String[] a) throws Exception {
		android.os.LocaleList l = android.os.LocaleList.forLanguageTags(a[0]);
		Class.forName("com.android.internal.app.LocalePicker").getMethod("updateLocales", android.os.LocaleList.class).invoke(null, l);
		System.out.println("locales " + l.toLanguageTags());
	}
}
