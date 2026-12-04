// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's top bar (#android-bar), in the manner of the desktop's (style.css .tb-btn, --tb-h), solid: the
// mark and "unkernel · Android" at the left (the mark alone below 640 px); at the right, while Android starts or a
// restore runs, the boot ring turning and the phase with its seconds (stageView, once a second), else the state as a
// pill (pillView: Running with the CPU count, Stopped, Not started, or the session a Save ended; its title says more
// where there is more). A screen reader is told the phase, not each second.
import { stageView, pillView } from "../../android-view.ts";
import { useAndroidUi } from "../../android-ui.ts";
import { useTick } from "../../hooks.ts";
import { Mark } from "../icons.tsx";
import { Ring } from "../Ring.tsx";

export function TopBar() {
	const status = useAndroidUi((s) => s.status);
	const cpus = useAndroidUi((s) => s.cpus);
	const ended = useAndroidUi((s) => s.ended);
	const stage = stageView(status, performance.now() / 1000);
	const busy = stage.busy && !ended;
	useTick(1000, busy);
	const pill = pillView(status, cpus ?? undefined, ended);
	return (
		<header id="android-bar">
			<span className="tb-btn tb-app pointer-events-none">
				<Mark size={16} />
				<span className="android-bar-name truncate"><span className="font-semibold">unkernel</span><span className="tb-detail"> · </span>Android</span>
			</span>
			<span role="status" className="android-bar-state">
				{busy ? (
					<span className="tb-btn android-stage pointer-events-none"><Ring p={stage.p} /><span className="truncate">{stage.phase}<span aria-hidden="true">{stage.text.slice(stage.phase.length)}</span></span></span>
				) : (
					<span className="android-pill" data-tone={pill.tone} title={pill.title ?? pill.text}><span className="truncate">{pill.text}</span></span>
				)}
			</span>
		</header>
	);
}
