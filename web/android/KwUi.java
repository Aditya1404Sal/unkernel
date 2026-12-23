// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The ui helper (src/agent-helper.ts): one UiAutomation kept while an agent drives; a request a line on stdin, a JSON
// line out; the end of stdin ends it. Built by build-kw-ui.sh into src/kw-ui-dex.ts:
//   javac --release 17 -cp android.jar -d out KwUi.java
//   d8 --release --min-api 35 --lib android.jar --output out out/*.class
// Run as root: CLASSPATH=ui.dex app_process / --nice-name=kw-ui KwUi
//   tree                      {"gen":N,"w":W,"h":H,"pkg":"…","nodes":[{"d":depth,"o":window,"c":class,"t","e","i","n","b":[l,t,r,b],"f":bits}]}
//                             (o: the node's window by z-order, 0 for the one drawn on top; the active window comes first)
//   settext GEN INDEX BASE64  {"ok":true} or {"ok":false,"why":"stale"|"refused"}
//   apps 0|1                  {"apps":[{"p":package,"l":label,"v":versionName}]} (1: apps the launcher lists)
// The hidden UiAutomation API is reached by reflection, as KwWallpaper.java reaches the wallpaper service.
import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.UiAutomation;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import java.io.BufferedReader;
import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.FutureTask;

public class KwUi {
	static final int MAX_NODES = 2000, MAX_TEXT = 1000;
	// A system window this thin along a whole edge is the status bar or the navigation bar (dp).
	static final int BAR_DP = 64;
	static final String STALE = "{\"ok\":false,\"why\":\"stale\"}", REFUSED = "{\"ok\":false,\"why\":\"refused\"}";
	static final PrintStream OUT = new PrintStream(new FileOutputStream(FileDescriptor.out), false, StandardCharsets.UTF_8);
	static UiAutomation ui;
	static Context context;
	static int gen;
	static final ArrayList<AccessibilityNodeInfo> last = new ArrayList<>();

	@SuppressWarnings("deprecation") // prepareMainLooper: app_process makes no main looper, and only this one makes it
	public static void main(String[] args) {
		// AccessibilityInteractionClient makes its Handler on the main looper; without it the process dies at once.
		Looper.prepareMainLooper();
		try {
			connect();
		} catch (Throwable e) {
			line("{\"ready\":false,\"error\":" + q(name(e)) + "}");
			System.exit(1);
		}
		line("{\"ready\":true}");
		new Thread(KwUi::serve, "kw-ui-in").start();
		Looper.loop();
	}

	static void serve() {
		BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
		try {
			for (String l; (l = in.readLine()) != null; ) line(answer(l));
		} catch (Throwable e) {
			// stdin is gone: end as at its end
		}
		try {
			Method d = UiAutomation.class.getDeclaredMethod("disconnect");
			d.setAccessible(true);
			d.invoke(ui);
		} catch (Throwable e) {
			// the process ends anyway, and its binder's death unregisters it
		}
		System.exit(0);
	}

	static String answer(String l) {
		String[] a = l.split(" ", -1);
		try {
			switch (a[0]) {
				case "tree": return tree();
				case "settext": return setText(a);
				case "apps": return apps(a.length > 1 && a[1].equals("1"));
				default: return "{\"error\":\"request\"}";
			}
		} catch (Throwable e) {
			return "{\"error\":" + q(name(e)) + "}";
		}
	}

	/** UiAutomation over a UiAutomationConnection, as uiautomator's shell side makes it. */
	static void connect() throws Exception {
		HandlerThread ht = new HandlerThread("kw-ui");
		ht.start();
		Object conn = Class.forName("android.app.UiAutomationConnection").getDeclaredConstructor().newInstance();
		Constructor<UiAutomation> c = UiAutomation.class.getDeclaredConstructor(Looper.class, Class.forName("android.app.IUiAutomationConnection"));
		c.setAccessible(true);
		ui = c.newInstance(ht.getLooper(), conn);
		Method m = UiAutomation.class.getDeclaredMethod("connect", int.class);
		m.setAccessible(true);
		m.invoke(ui, 1); // FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES: the person's own services stay on
		AccessibilityServiceInfo info = ui.getServiceInfo();
		info.flags |= AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS | AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS
			| AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;
		info.eventTypes = AccessibilityEvent.TYPE_VIEW_CLICKED;
		ui.setServiceInfo(info);
	}

	/** Every kept window's nodes, the active window first; the cache is cleared first, so a read after an action is fresh. */
	static String tree() throws Exception {
		ui.clearCache();
		gen++;
		last.clear();
		int[] d = display();
		List<AccessibilityWindowInfo> all = ui.getWindows();
		ArrayList<AccessibilityWindowInfo> keep = new ArrayList<>();
		for (AccessibilityWindowInfo w : all) {
			if (!kept(w, d)) continue;
			if (w.isActive()) keep.add(0, w);
			else keep.add(w);
		}
		ArrayList<AccessibilityWindowInfo> sent = new ArrayList<>();
		ArrayList<AccessibilityNodeInfo> roots = new ArrayList<>();
		for (AccessibilityWindowInfo w : keep) {
			AccessibilityNodeInfo root = w.getRoot();
			if (root == null) continue;
			sent.add(w);
			roots.add(root);
		}
		StringBuilder b = new StringBuilder(64 * 1024);
		String pkg = "";
		StringBuilder nodes = new StringBuilder(64 * 1024);
		for (int i = 0; i < sent.size() && last.size() < MAX_NODES; i++) {
			AccessibilityNodeInfo root = roots.get(i);
			if (pkg.isEmpty() && root.getPackageName() != null) pkg = root.getPackageName().toString();
			walk(root, place(sent, i), nodes);
		}
		b.append("{\"gen\":").append(gen).append(",\"w\":").append(d[0]).append(",\"h\":").append(d[1]).append(",\"pkg\":").append(q(cut(pkg)))
			.append(",\"nodes\":[").append(nodes).append("]}");
		return b.toString();
	}

	/** Window i's place by z-order among ws: how many are drawn above it (a higher layer, or the same one listed earlier). */
	static int place(List<AccessibilityWindowInfo> ws, int i) {
		int layer = ws.get(i).getLayer(), above = 0;
		for (int j = 0; j < ws.size(); j++) {
			int l = ws.get(j).getLayer();
			if (l > layer || (l == layer && j < i)) above++;
		}
		return above;
	}

	/** Application windows and dialogs; not the keyboard, and not a system window that is a bar along one whole edge. */
	static boolean kept(AccessibilityWindowInfo w, int[] d) {
		int type = w.getType();
		if (type == AccessibilityWindowInfo.TYPE_APPLICATION) return true;
		if (type != AccessibilityWindowInfo.TYPE_SYSTEM) return false;
		Rect r = new Rect();
		w.getBoundsInScreen(r);
		int bar = BAR_DP * d[2] / 160;
		boolean across = r.left <= 0 && r.right >= d[0] && (r.top <= 0 || r.bottom >= d[1]) && r.height() <= bar;
		boolean down = r.top <= 0 && r.bottom >= d[1] && (r.left <= 0 || r.right >= d[0]) && r.width() <= bar;
		return !across && !down;
	}

	/** The logical display's width, height and dpi (a `wm size` or `wm density` override included). */
	static int[] display() throws Exception {
		Class<?> g = Class.forName("android.hardware.display.DisplayManagerGlobal");
		Object dm = g.getMethod("getInstance").invoke(null);
		Object di = g.getMethod("getDisplayInfo", int.class).invoke(dm, 0);
		Class<?> c = di.getClass();
		return new int[] { c.getField("logicalWidth").getInt(di), c.getField("logicalHeight").getInt(di), c.getField("logicalDensityDpi").getInt(di) };
	}

	/** The nodes under root (of window o) in document order, each with its depth, until MAX_NODES. */
	static void walk(AccessibilityNodeInfo root, int o, StringBuilder b) {
		ArrayDeque<AccessibilityNodeInfo> nodes = new ArrayDeque<>();
		ArrayDeque<Integer> depths = new ArrayDeque<>();
		nodes.push(root);
		depths.push(0);
		while (!nodes.isEmpty() && last.size() < MAX_NODES) {
			AccessibilityNodeInfo n = nodes.pop();
			int depth = depths.pop();
			node(n, depth, o, b);
			for (int k = n.getChildCount() - 1; k >= 0; k--) {
				AccessibilityNodeInfo ch = n.getChild(k);
				if (ch == null) continue;
				nodes.push(ch);
				depths.push(depth + 1);
			}
		}
	}

	static void node(AccessibilityNodeInfo n, int depth, int o, StringBuilder b) {
		if (!last.isEmpty()) b.append(',');
		last.add(n);
		Rect r = new Rect();
		n.getBoundsInScreen(r);
		CharSequence cls = n.getClassName();
		b.append("{\"d\":").append(depth).append(",\"o\":").append(o).append(",\"c\":").append(q(cut(cls == null ? "" : cls.toString())));
		// A password field's text never leaves the phone.
		if (!n.isPassword()) field(b, "t", n.getText());
		field(b, "e", n.getContentDescription());
		field(b, "i", n.getViewIdResourceName());
		field(b, "n", n.getHintText());
		b.append(",\"b\":[").append(r.left).append(',').append(r.top).append(',').append(r.right).append(',').append(r.bottom)
			.append("],\"f\":").append(bits(n)).append('}');
	}

	@SuppressWarnings("deprecation") // isChecked: getChecked() is API 36, and Android 15 is 35
	static int bits(AccessibilityNodeInfo n) {
		return (n.isClickable() ? 1 : 0) | (n.isEnabled() ? 2 : 0) | (n.isFocused() ? 4 : 0) | (n.isCheckable() ? 8 : 0) | (n.isChecked() ? 16 : 0)
			| (n.isSelected() ? 32 : 0) | (n.isScrollable() ? 64 : 0) | (n.isPassword() ? 128 : 0) | (n.isVisibleToUser() ? 256 : 0)
			| (n.isEditable() ? 512 : 0) | (n.isLongClickable() ? 1024 : 0);
	}

	/** ACTION_SET_TEXT on node INDEX of tree GEN: stale when that tree is not the last one or the node is gone. */
	static String setText(String[] a) {
		int g, i;
		String text;
		try {
			g = Integer.parseInt(a[1]);
			i = Integer.parseInt(a[2]);
			text = a.length > 3 ? new String(Base64.getDecoder().decode(a[3]), StandardCharsets.UTF_8) : "";
		} catch (IllegalArgumentException | ArrayIndexOutOfBoundsException e) {
			return REFUSED;
		}
		if (g != gen) return STALE;
		if (i < 0 || i >= last.size()) return REFUSED;
		AccessibilityNodeInfo n = last.get(i);
		if (!n.refresh()) return STALE;
		Bundle args = new Bundle();
		args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
		return n.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args) ? "{\"ok\":true}" : REFUSED;
	}

	/** Installed packages with their labels and version names; launcher: only those the launcher lists. */
	@SuppressWarnings("deprecation") // the int-flag calls: their Flags forms read the same on 15, 16 and 17
	static String apps(boolean launcher) throws Exception {
		PackageManager pm = context().getPackageManager();
		Set<String> shown = null;
		if (launcher) {
			shown = new HashSet<>();
			for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) shown.add(r.activityInfo.packageName);
		}
		List<PackageInfo> ps = pm.getInstalledPackages(0);
		ps.sort((x, y) -> x.packageName.compareTo(y.packageName));
		StringBuilder b = new StringBuilder("{\"apps\":[");
		boolean first = true;
		for (PackageInfo p : ps) {
			if (shown != null && !shown.contains(p.packageName)) continue;
			String label = p.packageName;
			try {
				if (p.applicationInfo != null) label = p.applicationInfo.loadLabel(pm).toString();
			} catch (Throwable e) {
				// its resources do not load: the package name stands in
			}
			if (!first) b.append(',');
			first = false;
			b.append("{\"p\":").append(q(p.packageName)).append(",\"l\":").append(q(cut(label))).append(",\"v\":").append(q(cut(p.versionName == null ? "" : p.versionName))).append('}');
		}
		return b.append("]}").toString();
	}

	/** The system context of an ActivityThread of our own, made on the main thread (its Handler needs a looper), once. */
	static Context context() throws Exception {
		if (context != null) return context;
		FutureTask<Context> make = new FutureTask<>(() -> {
			Class<?> at = Class.forName("android.app.ActivityThread");
			Constructor<?> c = at.getDeclaredConstructor();
			c.setAccessible(true);
			Object t = c.newInstance();
			Field cur = at.getDeclaredField("sCurrentActivityThread");
			cur.setAccessible(true);
			cur.set(null, t);
			return (Context) at.getDeclaredMethod("getSystemContext").invoke(t);
		});
		new Handler(Looper.getMainLooper()).post(make);
		return context = make.get();
	}

	static void field(StringBuilder b, String k, CharSequence v) {
		if (v == null || v.length() == 0) return;
		b.append(",\"").append(k).append("\":").append(q(cut(v.toString())));
	}

	/** At most MAX_TEXT UTF-16 units, never half a surrogate pair. */
	static String cut(String s) {
		if (s.length() <= MAX_TEXT) return s;
		int end = Character.isHighSurrogate(s.charAt(MAX_TEXT - 1)) ? MAX_TEXT - 1 : MAX_TEXT;
		return s.substring(0, end);
	}

	static String name(Throwable e) {
		while (e.getCause() != null) e = e.getCause();
		return e.getClass().getSimpleName();
	}

	static synchronized void line(String s) {
		OUT.print(s);
		OUT.print('\n');
		OUT.flush();
	}

	/** A JSON string: control characters, line separators and lone surrogates escaped. */
	static String q(String s) {
		StringBuilder b = new StringBuilder(s.length() + 2).append('"');
		for (int i = 0; i < s.length(); i++) {
			char c = s.charAt(i);
			boolean pair = Character.isHighSurrogate(c) && i + 1 < s.length() && Character.isLowSurrogate(s.charAt(i + 1));
			if (pair) {
				b.append(c).append(s.charAt(++i));
			} else if (c == '"' || c == '\\') {
				b.append('\\').append(c);
			} else if (c < 0x20 || c == 0x2028 || c == 0x2029 || Character.isSurrogate(c)) {
				b.append(String.format("\\u%04x", (int) c));
			} else {
				b.append(c);
			}
		}
		return b.append('"').toString();
	}
}
