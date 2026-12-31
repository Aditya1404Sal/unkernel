// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page (android.html, rendered by android-main.tsx before android.ts runs), laid out as a workbench: the
// top bar (TopBar.tsx), the rail (Rail.tsx), the side panel (SidePanel.tsx: the rail's panels), the stage
// (Stage.tsx: the phone, Phone.tsx, its keys and the legal line), the bottom panel (BottomPanel.tsx) and the status bar
// (StatusBar.tsx), in one DOM tree that bench.css lays out by #android's data-layout (setLayout, measured here: wide, the
// workbench; stack, the phone layout), data-panel (the side panel shown), data-side (how it meets the stage) and
// data-bottom (the bottom panel open); the side panel's width and the bottom panel's height a person set are its
// --panel-w and --bottom-h (data-bottom-h: a bottom height is set), else bench.css's defaults; data-ended dims the keys
// that need the machine once the session ended. In the
// phone layout the tab bar (TabBar.tsx) takes the rail's place and the panels are sheets; data-accept: the AI's accept
// card is the one sheet (AgentBadge.tsx); data-sheet: a sheet shows (the legal line under the phone gives way). The
// notices are the stage's (Notices.tsx). The toast and the drawer's; the questions of a CPU change, of Restart Android,
// of a switch of the Android version (AndroidQuestion.tsx), of the drawer's Open here (PhonesDrawer.tsx OpenQuestion)
// and of Delete save (SaveCards.tsx); the sheets, About (AboutSheet.tsx), What's new (WhatsNewSheet.tsx) and Details
// (DetailsSheet.tsx, which holds the console's log, #log: always mounted, as android.ts writes it from its load on);
// and the two lists over the page, the command list (CommandList.tsx, ⌘K) and the shortcuts list (Shortcuts.tsx, ⌘/).
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { acceptSheet } from "../../agent-badge.ts";
import { nativeSize } from "../../android-layout.ts";
import { panelShown, setLayout, sheetShows, useAndroidUi } from "../../android-ui.ts";
import { RES } from "../../wasmdroid-visit.ts";
import { ToastView } from "../ToastView.tsx";
import { AboutSheet } from "./AboutSheet.tsx";
import { AndroidQuestion } from "./AndroidQuestion.tsx";
import { BottomPanel } from "./BottomPanel.tsx";
import { CommandList } from "./CommandList.tsx";
import { WhatsNewSheet } from "./WhatsNewSheet.tsx";
import { CpuQuestion } from "./CpuQuestion.tsx";
import { DetailsSheet } from "./DetailsSheet.tsx";
import { HelpTip } from "./HelpTip.tsx";
import { OpenQuestion, PhonesToast } from "./PhonesDrawer.tsx";
import { Rail } from "./Rail.tsx";
import { RestartQuestion } from "./RestartQuestion.tsx";
import { DeleteSaveQuestion } from "./SaveCards.tsx";
import { ReceiveRunningQuestion, ShareQuestion } from "./ShareCards.tsx";
import { settleSheets } from "./Sheet.tsx";
import { useCrossingFocus } from "./sheet-focus.ts";
import { Shortcuts } from "./Shortcuts.tsx";
import { SidePanel } from "./SidePanel.tsx";
import { Stage } from "./Stage.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { TabBar } from "./TabBar.tsx";
import { TopBar } from "./TopBar.tsx";

export function Page() {
	const phase = useAndroidUi((s) => s.phase);
	const layout = useAndroidUi((s) => s.layout);
	const res = useAndroidUi((s) => s.ran ?? s.res);
	const panel = useAndroidUi(panelShown);
	const side = useAndroidUi((s) => s.bench.side);
	const bottomOpen = useAndroidUi((s) => s.bench.bottomOpen);
	const panelW = useAndroidUi((s) => s.bench.panelW);
	const bottomH = useAndroidUi((s) => s.bench.bottomH);
	const sizes = { ...(panelW === null ? {} : { "--panel-w": `${panelW}px` }), ...(bottomH === null ? {} : { "--bottom-h": `${bottomH}px` }) } as CSSProperties;
	const ended = useAndroidUi((s) => s.ended);
	const accept = useAndroidUi(acceptSheet);
	const sheet = useAndroidUi((s) => sheetShows(s, acceptSheet(s)));
	const page = useRef<HTMLDivElement>(null);
	useCrossingFocus(layout);
	useLayoutEffect(() => settleSheets(page.current!), [layout, panel, bottomOpen, accept]);
	// #android is fixed to the window: its border box is the window the layout rule takes, and the screen its native
	// size in CSS px (as Phone.tsx caps it; the ratio read again at each measure). Measured before the first paint,
	// then on each resize; a new screen size, a side panel or the bottom panel that opens or closes measure again.
	const open = panel !== null;
	useLayoutEffect(() => {
		const el = page.current!;
		const { width, height } = RES[res];
		// The status bar's, the bottom tabs' and the legal line's heights as drawn (bench.css --status-h, --tabs-h,
		// --legal-h: taller on a coarse pointer); the phone layout has none of them.
		const bar = (v: string) => parseFloat(getComputedStyle(el).getPropertyValue(v)) || undefined;
		const measure = () => setLayout({ w: el.offsetWidth, h: el.offsetHeight }, nativeSize({ w: width, h: height }, devicePixelRatio),
			{ statusH: bar("--status-h"), tabsH: bar("--tabs-h"), legalH: bar("--legal-h") });
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el, { box: "border-box" });
		return () => ro.disconnect();
	}, [res, open, bottomOpen]);
	return (
		<div id="android" ref={page} data-phase={phase} data-layout={layout} data-panel={panel ?? undefined} data-side={open ? side : undefined}
			data-bottom={bottomOpen ? "open" : undefined} data-bottom-h={bottomH ?? undefined} style={sizes} data-ended={ended || undefined}
			data-accept={accept || undefined} data-sheet={sheet || undefined}>
			<TopBar />
			<Rail />
			<SidePanel />
			<Stage />
			<BottomPanel />
			<StatusBar />
			<TabBar />
			<Toast />
			<PhonesToast />
			<CpuQuestion />
			<RestartQuestion />
			<AndroidQuestion />
			<OpenQuestion />
			<HelpTip />
			<ShareQuestion />
			<ReceiveRunningQuestion />
			<DeleteSaveQuestion />
			<AboutSheet />
			<WhatsNewSheet />
			<DetailsSheet />
			<CommandList />
			<Shortcuts />
		</div>
	);
}

/** The toast (android-ui.ts uiToast); the last message stays while it fades out. */
function Toast() {
	const t = useAndroidUi((s) => s.toast);
	const last = useRef("");
	if (t) last.current = t.msg;
	return <ToastView msg={last.current} show={!!t} />;
}
