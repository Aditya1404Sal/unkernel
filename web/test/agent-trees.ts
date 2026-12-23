// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A test helper, not a test: element trees in the ui helper's line format (one JSON line), shaped after real phones'
// screens (78 to 174 nodes, the active window first, off-screen nodes included). Every text is made up.

/** The helper's flag bits. */
export const F = { click: 1, enabled: 2, focused: 4, checkable: 8, checked: 16, selected: 32, scroll: 64, password: 128, visible: 256, editable: 512, longClick: 1024 } as const;
/** On screen and enabled; the same with a tap. */
export const ON = F.visible | F.enabled;
export const TAP = ON | F.click;

export type Box = [number, number, number, number];
/** o: the node's window place, 0 for the window drawn on top (0 when left out). */
export interface LineNode { d: number; o?: number; c: string; t?: string; e?: string; i?: string; n?: string; b: Box; f: number }

/** One tree line as the helper writes it: every string field present, nodes in document order. */
export function treeLine(nodes: LineNode[], o: { gen?: number; w?: number; h?: number; pkg?: string } = {}): string {
	return JSON.stringify({
		gen: o.gen ?? 7, w: o.w ?? 1080, h: o.h ?? 1920, pkg: o.pkg ?? "com.example.app",
		nodes: nodes.map((n) => ({ d: n.d, o: n.o ?? 0, c: n.c, t: n.t ?? "", e: n.e ?? "", i: n.i ?? "", n: n.n ?? "", b: n.b, f: n.f })),
	});
}

interface El extends Omit<LineNode, "d" | "o"> { kids: El[] }
type Words = Pick<LineNode, "t" | "e" | "i" | "n">;
const el = (c: string, b: Box, f: number, s: Words = {}, kids: El[] = []): El => ({ c, b, f, ...s, kids });

/** The windows' nodes in document order; each window's place is its place in roots, 0 for the first. */
function flat(roots: El[]): LineNode[] {
	const out: LineNode[] = [];
	const walk = (x: El, d: number, o: number) => {
		const { kids, ...n } = x;
		out.push({ d, o, ...n });
		for (const k of kids) walk(k, d + 1, o);
	};
	roots.forEach((r, o) => walk(r, 0, o));
	return out;
}

const W = "android.widget.";
const FL = W + "FrameLayout", LL = W + "LinearLayout", RL = W + "RelativeLayout", TV = W + "TextView", IV = W + "ImageView";
const IB = W + "ImageButton", BT = W + "Button", ET = W + "EditText", CB = W + "CheckBox", RB = W + "RadioButton";
const SW = W + "Switch", SP = W + "Spinner", SV = W + "ScrollView", VG = "android.view.ViewGroup", VW = "android.view.View";
const RV = "androidx.recyclerview.widget.RecyclerView", TAB = "androidx.appcompat.app.ActionBar$Tab", WV = "android.webkit.WebView";
/** Off screen: laid out but not visible to the user. */
const OFF = F.enabled;

/** An app window's outer frames, as every activity has them. */
const frame = (content: El[]): El => el(FL, [0, 0, 1080, 1920], ON, {}, [el(LL, [0, 0, 1080, 1920], ON, {}, [el(FL, [0, 0, 1080, 1920], ON, { i: "android:id/content" }, content)])]);

// Settings, Network & internet: a list of rows, two with a switch, three below the screen.
function settingsRow(y: number, title: string, summary: string | null, sw: boolean | null): El {
	const f = y < 1920 ? ON : OFF;
	const kids = [
		el(LL, [0, y, 189, y + 189], f, { i: "android:id/icon_frame" }, [el(IV, [63, y + 63, 126, y + 126], f, { i: "android:id/icon" })]),
		el(RL, [189, y + 32, 880, y + 157], f, {}, [
			el(TV, [189, y + 32, 880, y + 94], f, { i: "android:id/title", t: title }),
			...(summary === null ? [] : [el(TV, [189, y + 94, 880, y + 157], f, { i: "android:id/summary", t: summary })]),
		]),
	];
	if (sw !== null) {
		const s = el(SW, [912, y + 63, 1048, y + 126], f | F.checkable | (sw ? F.checked : 0), { i: "android:id/switch_widget" });
		kids.push(el(LL, [880, y, 1080, y + 189], f, { i: "android:id/widget_frame" }, [s]));
	}
	return el(LL, [0, y, 1080, y + 189], f | F.click, {}, kids);
}

const S = "com.android.settings:id/";
const SETTINGS_ROWS: Array<[string, string | null, boolean | null]> = [
	["Internet", "Lantern-Guest", null], ["Calls & SMS", "Default SIM", null], ["SIMs", "Two SIMs", null],
	["Airplane mode", null, false], ["Hotspot & tethering", "Off", null], ["Data Saver", "Off", null], ["VPN", "None", null],
	["Private DNS", "Automatic", null], ["Adaptive connectivity", "Picks the better network for you", true],
	["Wi-Fi calling", "Calls over Wi-Fi when there is no signal", false], ["Network reset", "Wi-Fi, mobile and Bluetooth", null],
];

/** Settings' Network & internet page: 83 nodes. */
export const SETTINGS_TREE = treeLine(flat([frame([
	el(VG, [0, 0, 1080, 1920], ON, { i: S + "content_parent" }, [
		el(LL, [0, 63, 1080, 431], ON, { i: S + "app_bar" }, [
			el(FL, [0, 63, 1080, 431], ON, { i: S + "collapsing_toolbar" }, [
				el(TV, [63, 284, 800, 389], ON, { t: "Network & internet" }),
				el(VG, [0, 63, 1080, 210], ON, { i: S + "action_bar" }, [
					el(IB, [0, 63, 147, 210], TAP, { e: "Navigate up" }),
					el(IB, [933, 63, 1080, 210], TAP, { e: "Search settings", i: S + "search" }),
				]),
			]),
		]),
		el(FL, [0, 431, 1080, 1920], ON, { i: S + "main_content" }, [
			el(RV, [0, 431, 1080, 1920], ON | F.scroll, { i: S + "recycler_view" }, SETTINGS_ROWS.map(([t, s, sw], k) => settingsRow(431 + 189 * k, t, s, sw))),
		]),
	]),
])]), { pkg: "com.android.settings" });

// A web form in Fennec: the browser's bar, then the page, whose lower half is below the screen.
const P = "org.mozilla.fennec_fdroid:id/";
const webText = (y: number, t: string, f = ON) => el(VW, [63, y, 1017, y + 63], f, { t });
function field(y: number, label: string): El[] {
	return [webText(y, label), el(ET, [63, y + 63, 1017, y + 189], TAP | F.editable, { n: label })];
}
const meetings = ["7 January", "4 February", "4 March", "1 April", "6 May", "3 June", "1 July", "5 August", "2 September", "7 October"];

/** A sign-up form on a web page in Fennec: 93 nodes. */
export const FENNEC_FORM_TREE = treeLine(flat([frame([
	el(VG, [0, 0, 1080, 1920], ON, { i: P + "rootContainer" }, [
		el(VG, [0, 63, 1080, 210], ON, { i: P + "toolbar" }, [
			el(IB, [21, 84, 147, 189], TAP, { e: "Site information" }),
			el(VW, [158, 84, 770, 189], TAP, { i: "ADDRESSBAR_URL", t: "riverbend.example/join" }),
			el(FL, [791, 84, 917, 189], TAP, { e: "1 open tab. Tap to switch tabs." }),
			el(IB, [938, 84, 1059, 189], TAP, { e: "Menu" }),
		]),
		el(FL, [0, 210, 1080, 1920], ON, { i: P + "engineView" }, [
			el(WV, [0, 210, 1080, 1920], ON | F.scroll, { t: "Join the Riverbend book club" }, [
				el(VW, [0, 210, 1080, 1920], ON, {}, [
					el(VW, [0, 210, 1080, 420], ON, {}, [
						webText(231, "Riverbend Book Club"),
						el(VW, [63, 315, 1017, 399], ON, {}, ["Home", "Events", "Join", "About"].map((t, k) => el(VW, [63 + 231 * k, 315, 273 + 231 * k, 399], TAP, { t }))),
					]),
					el(VW, [63, 441, 1017, 546], ON, { t: "Join the club" }),
					webText(567, "We meet on the first Thursday of each month. Fill in the form to get a seat."),
					el(VW, [0, 651, 1080, 2400], ON, {}, [
						...field(651, "Full name"), ...field(840, "Email"), ...field(1029, "Phone (optional)"),
						webText(1218, "Favourite kind of book"),
						el(SP, [63, 1281, 1017, 1386], TAP, { t: "Choose one", n: "Favourite kind of book" }),
						webText(1407, "How often do you read?"),
						el(VW, [63, 1470, 1017, 1659], ON, {}, [
							el(RB, [63, 1470, 1017, 1533], TAP | F.checkable, { t: "Every day" }),
							el(RB, [63, 1533, 1017, 1596], TAP | F.checkable | F.checked, { t: "Every week" }),
							el(RB, [63, 1596, 1017, 1659], TAP | F.checkable, { t: "Now and then" }),
						]),
						el(CB, [63, 1680, 1017, 1743], TAP | F.checkable, { t: "Send me the monthly letter" }),
						el(CB, [63, 1743, 1017, 1806], TAP | F.checkable, { t: "I agree to the club rules" }),
						el(BT, [63, 1827, 1017, 1953], TAP, { t: "Join the club" }),
						webText(1974, "We answer within two days.", OFF),
						el(ET, [63, 2037, 1017, 2289], OFF | F.click | F.editable, { n: "Anything we should know?" }),
					]),
					el(VW, [0, 2310, 1080, 4500], OFF, {}, [
						el(VW, [63, 2310, 1017, 2394], OFF, { t: "Next meetings" }),
						...meetings.map((day, k) => {
							const y = 2415 + 210 * k;
							return el(VW, [63, y, 1017, y + 189], OFF, {}, [webText(y, `Thursday ${day}`, OFF), webText(y + 63, `Book ${k + 1} of the season`, OFF), el(VW, [63, y + 126, 400, y + 189], OFF | F.click, { t: "Reserve a seat" })]);
						}),
					]),
					el(VW, [0, 4520, 1080, 4900], OFF, {}, [
						el(VW, [63, 4520, 1017, 4604], OFF, { t: "Where we meet" }),
						webText(4625, "The reading room, Riverbend Library", OFF),
						webText(4688, "12 Mill Street", OFF),
						el(IV, [63, 4751, 1017, 4877], OFF, { e: "Map of the library" }),
						el(VW, [63, 4877, 400, 4940], OFF | F.click, { t: "Directions" }),
					]),
					el(VW, [0, 4961, 1080, 5200], OFF, {}, [
						// The visible bit with bounds below the screen: still off screen.
						el(VW, [63, 4982, 400, 5045], ON | F.click, { t: "Contact us" }),
						el(VW, [421, 4982, 700, 5045], OFF | F.click, { t: "Privacy" }),
						el(VW, [721, 4982, 1017, 5045], OFF | F.click, { t: "Club rules" }),
						webText(5066, "Made by the members, 2026", OFF),
					]),
				]),
			]),
		]),
	]),
])]), { pkg: "org.mozilla.fennec_fdroid" });

// A permission dialog over a camera app: the dialog's window first, then the app's.
const G = "com.android.permissioncontroller:id/";
const X = "com.example.shutter:id/";
const tab = (x: number, t: string, f: number): El => el(TAB, [x, 210, x + 360, 336], f, {}, [el(IV, [x + 150, 220, x + 210, 280], ON), el(TV, [x, 280, x + 360, 330], ON, { t })]);
const photos = Array.from({ length: 24 }, (_, k) => {
	const x = 270 * (k % 4), y = 336 + 270 * Math.floor(k / 4);
	return el(FL, [x, y, x + 270, y + 270], TAP | F.longClick, {}, [el(IV, [x + 6, y + 6, x + 264, y + 264], ON, { e: `Photo taken on ${k + 1} May` })]);
});

/** Android's camera permission dialog over the app that asks: 79 nodes. */
export const PERMISSION_TREE = treeLine(flat([
	el(FL, [72, 640, 1008, 1440], ON, {}, [el(FL, [72, 640, 1008, 1440], ON, { i: "android:id/content" }, [
		el(LL, [72, 640, 1008, 1440], ON, { i: G + "grant_dialog" }, [
			el(LL, [72, 640, 1008, 1000], ON, { i: G + "permission_header" }, [
				el(IV, [480, 682, 600, 802], ON, { i: G + "permission_icon" }),
				el(TV, [135, 844, 945, 970], ON, { i: G + "permission_message", t: "Allow Shutter to take pictures and record video?" }),
			]),
			el(LL, [72, 1021, 1008, 1419], ON, { i: G + "button_group" }, [
				el(BT, [114, 1021, 966, 1147], TAP, { i: G + "permission_allow_foreground_only_button", t: "While using the app" }),
				el(BT, [114, 1157, 966, 1283], TAP, { i: G + "permission_allow_one_time_button", t: "Only this time" }),
				el(BT, [114, 1293, 966, 1419], TAP, { i: G + "permission_deny_button", t: "Don't allow" }),
			]),
		]),
	])]),
	frame([
		el(VG, [0, 0, 1080, 1920], ON, { i: X + "root" }, [
			el(VG, [0, 63, 1080, 210], ON, { i: X + "toolbar" }, [
				el(TV, [63, 100, 600, 173], ON, { t: "Shutter" }),
				el(IB, [807, 63, 933, 210], TAP, { e: "Search photos" }),
				el(IB, [954, 63, 1080, 210], TAP, { e: "More options" }),
			]),
			el(W + "HorizontalScrollView", [0, 210, 1080, 336], ON, { i: X + "tabs" }, [
				el(LL, [0, 210, 1080, 336], ON, {}, [tab(0, "Photos", TAP | F.selected), tab(360, "Albums", TAP), tab(720, "Shared", TAP)]),
			]),
			el(RV, [0, 336, 1080, 1920], ON | F.scroll, { i: X + "grid" }, photos),
			el(IB, [870, 1680, 1038, 1848], TAP, { i: X + "fab", e: "Take a photo" }),
		]),
	]),
]), { pkg: "com.android.permissioncontroller" });

// A mail app's sign-in screen: its email field has the focus, the password field's text is never sent.
const L = "com.example.lumen:id/";
/** A text field's caption area, empty: the field has no helper text. */
const caption = (y: number) => el(LL, [63, y, 1017, y + 21], ON, {}, [el(FL, [63, y, 1017, y + 21], ON)]);
const other = (y: number, t: string) => {
	const f = y < 1920 ? ON : OFF;
	return el(LL, [63, y, 1017, y + 126], f | F.click, {}, [el(IV, [105, y + 32, 168, y + 95], f), el(TV, [189, y + 32, 975, y + 95], f, { t })]);
};
const faq = (y: number, t: string) => el(LL, [63, y, 1017, y + 105], OFF | F.click, {}, [el(TV, [63, y, 900, y + 105], OFF, { t }), el(IV, [920, y + 20, 1000, y + 85], OFF)]);

/** The sign-in screen of a made-up mail app: 80 nodes. */
export const LOGIN_TREE = treeLine(flat([frame([
	el(VG, [0, 0, 1080, 1920], ON, { i: L + "root" }, [
		el(LL, [0, 63, 1080, 210], ON, { i: L + "app_bar" }, [
			el(VG, [0, 63, 1080, 210], ON, { i: L + "toolbar" }, [
				el(IB, [0, 63, 147, 210], TAP, { e: "Navigate up" }),
				el(TV, [189, 100, 700, 173], ON, { t: "Lumen Mail" }),
				el(LL, [933, 63, 1080, 210], ON, {}, [el(IB, [933, 63, 1080, 210], TAP, { i: L + "help", e: "Help" })]),
			]),
		]),
		el(SV, [0, 210, 1080, 1920], ON | F.scroll, { i: L + "scroll" }, [
			el(LL, [0, 210, 1080, 3480], ON, { i: L + "form" }, [
				el(FL, [440, 252, 640, 420], ON, {}, [el(IV, [440, 252, 640, 420], ON, { i: L + "logo", e: "Lumen Mail logo" })]),
				el(TV, [63, 441, 1017, 525], ON, { i: L + "title", t: "Sign in to Lumen Mail" }),
				el(LL, [63, 840, 1017, 1008], ON, { i: L + "email_layout" }, [
					el(FL, [63, 861, 1017, 987], ON, {}, [
						el(ET, [63, 861, 1017, 987], TAP | F.editable | F.focused, { i: L + "email", n: "Email" }),
						el(LL, [1017, 861, 1017, 987], ON),
					]),
					caption(987),
				]),
				el(LL, [63, 1071, 1017, 1239], ON, { i: L + "password_layout" }, [
					el(FL, [63, 1092, 1017, 1218], ON, {}, [
						el(ET, [63, 1092, 1017, 1218], TAP | F.editable | F.password, { i: L + "password", n: "Password" }),
						el(LL, [891, 1092, 1017, 1218], ON, {}, [el(FL, [891, 1092, 1017, 1218], ON, {}, [el(IB, [912, 1113, 1038, 1197], TAP | F.checkable, { i: L + "text_input_end_icon", e: "Show password" })])]),
					]),
					caption(1218),
				]),
				el(TV, [700, 1302, 1017, 1365], TAP, { i: L + "forgot", t: "Forgot password?" }),
				el(CB, [63, 1386, 1017, 1470], TAP | F.checkable, { i: L + "remember", t: "Keep me signed in" }),
				el(BT, [63, 1491, 1017, 1617], TAP, { i: L + "sign_in", t: "Sign in" }),
				el(BT, [63, 1638, 1017, 1764], TAP, { i: L + "passkey", t: "Sign in with a passkey" }),
				el(LL, [63, 1785, 1017, 1848], ON, {}, [el(VW, [63, 1814, 480, 1818], ON), el(TV, [500, 1785, 580, 1848], ON, { t: "or" }), el(VW, [600, 1814, 1017, 1818], ON)]),
				other(1869, "Continue with a security key"), other(2016, "Continue with a code by text message"), other(2163, "Email me a one-time link"),
				el(LL, [63, 2310, 1017, 2373], OFF, {}, [el(TV, [63, 2310, 500, 2373], OFF, { t: "New to Lumen?" }), el(TV, [520, 2310, 1017, 2373], OFF | F.click, { i: L + "create", t: "Create an account" })]),
				el(LL, [63, 2394, 1017, 3003], OFF, { i: L + "faq" }, [
					el(TV, [63, 2394, 1017, 2457], OFF, { t: "Questions" }),
					faq(2478, "Why do I need a passkey?"), faq(2583, "I cannot reach my phone"), faq(2688, "Is my mail encrypted?"),
					faq(2793, "How do I change my password?"), faq(2898, "Can I use two accounts?"),
				]),
				el(LL, [63, 3024, 1017, 3255], OFF, { i: L + "recent" }, [
					el(TV, [63, 3024, 1017, 3087], OFF, { t: "Used on this phone before" }),
					el(LL, [63, 3087, 1017, 3255], OFF | F.click, {}, [
						el(IV, [84, 3108, 210, 3234], OFF),
						el(LL, [231, 3108, 900, 3234], OFF, {}, [el(TV, [231, 3108, 900, 3171], OFF, { t: "Mira Holt" }), el(TV, [231, 3171, 900, 3234], OFF, { t: "mira.holt@lumen.example" })]),
						el(IV, [920, 3139, 990, 3203], OFF),
					]),
				]),
				el(LL, [63, 3276, 1017, 3460], OFF, { i: L + "footer" }, [
					el(TV, [63, 3276, 300, 3339], OFF | F.click, { i: L + "privacy", t: "Privacy" }),
					el(TV, [320, 3276, 560, 3339], OFF | F.click, { i: L + "terms", t: "Terms" }),
					el(TV, [580, 3276, 760, 3339], OFF | F.click, { i: L + "help_link", t: "Help" }),
					el(SP, [63, 3360, 600, 3444], OFF | F.click, { i: L + "language", t: "English (US)" }),
					el(TV, [620, 3360, 1017, 3444], OFF, { i: L + "version", t: "Version 4.2.1" }),
				]),
			]),
		]),
	]),
])]), { pkg: "com.example.lumen" });
