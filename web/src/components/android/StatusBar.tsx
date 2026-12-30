// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The status bar (bench.css .b-status), in mono: the phone's light and state, the AI's part (agent-badge.ts statusAi:
// "AI driving" on blue, "AI paused · your turn" in grey), its facts, the relay, the save's age (#status-save: Save my
// phone, as ⌘S, commands.ts), the bell (the notices' count; holds the open ones behind it) and "⌘K every action" (#status-keys:
// the command list; Ctrl+K off Apple devices).
import { useEffect, useReducer } from "react";
import { statusAi } from "../../agent-badge.ts";
import { relayUseOf, uiPalette, uiPanel, useAndroidUi } from "../../android-ui.ts";
import { stageDot, stateLine } from "../../android-view.ts";
import { modKey, runCommand } from "../../commands.ts";
import { heldOf, noticesOf, uiBell } from "../../notices.ts";
import { tabSavedAt } from "../../phones-drawer.ts";
import { EVERY_ACTION, NO_PHONE_YET, STATUS_AI_DRIVING, STATUS_AI_TURN, bellLabel, savedAgo, statusAndroid, statusRelay } from "../../wasmdroid-text.ts";
import { BellIcon } from "../icons.tsx";
import { useBadge } from "./AgentBadge.tsx";
import { openedBy } from "./sheet-focus.ts";

/** The save's age: Save my phone's command, as ⌘S (commands.ts: Phones opens first, then #row-save's own press). */
const saveFromStatus = () => runCommand("save");

/** Renders again each second while `on`. */
export function useEachSecond(on: boolean) {
	const [, tick] = useReducer((n: number) => n + 1, 0);
	useEffect(() => {
		if (!on) return;
		const t = setInterval(tick, 1000);
		return () => clearInterval(t);
	}, [on]);
}

export function StatusBar() {
	const phone = useAndroidUi((s) => s.phase === "phone");
	const android = useAndroidUi((s) => s.android);
	const ended = useAndroidUi((s) => s.ended);
	const runningSince = useAndroidUi((s) => s.runningSince);
	const circle = useAndroidUi((s) => s.circle);
	const downloadTotal = useAndroidUi((s) => s.downloadTotal);
	const pieces = useAndroidUi((s) => s.pieces);
	const cpus = useAndroidUi((s) => s.cpus);
	const ran = useAndroidUi((s) => s.ran);
	const net = useAndroidUi((s) => s.net);
	const use = useAndroidUi(relayUseOf);
	const canSave = useAndroidUi((s) => s.canSave);
	const saving = useAndroidUi((s) => s.saving);
	const savedAt = useAndroidUi(tabSavedAt);
	const bell = useAndroidUi((s) => heldOf(s).length > 0);
	const notices = useAndroidUi((s) => noticesOf(s).length);
	const ai = statusAi(useBadge().b);
	// The uptime and the save's age move on.
	useEachSecond(phone);
	const dot = stageDot({ ended, runningSince, circle, downloadTotal, pieces });
	const facts = phone ? stateLine({ cpus, ran, ended, net, runningSince }, performance.now()) : [];
	return (
		<footer className="b-status b-mono" aria-label="Status">
			<button id="status-box" type="button" className="b-status-box" data-help={phone ? dot.text : undefined} onClick={() => uiPanel("phones")}>
				<i className={`b-led ${phone ? dot.tone : ""}`} aria-hidden="true" />{phone ? statusAndroid(android) : NO_PHONE_YET}
			</button>
			{ai && <span className="b-status-ai" data-tone={ai}>{ai === "driving" ? STATUS_AI_DRIVING : STATUS_AI_TURN}</span>}
			{facts.length > 0 && <span className="b-status-facts">{facts.join(" · ")}</span>}
			<button id="status-relay" type="button" className="b-status-item" onClick={() => uiPanel("net")}>{statusRelay(use)}</button>
			<span className="b-status-end">
				<button id="status-save" type="button" className="b-status-item" hidden={!phone || !canSave} disabled={ended} aria-disabled={saving || undefined}
					onClick={saveFromStatus}><i className={`b-led${savedAt === null ? "" : " ok"}`} aria-hidden="true" />{savedAgo(Date.now(), savedAt)}</button>
				<button id="status-bell" type="button" className="b-status-item" aria-label={bellLabel(notices)} aria-pressed={!bell} onClick={uiBell}>
					<BellIcon size={13} stroke={1.8} />{notices > 0 && <span className="b-bell-n">{notices}</span>}
				</button>
				<button id="status-keys" type="button" className="b-status-item" onClick={(e) => { openedBy(e.currentTarget); uiPalette("commands"); }}><kbd className="b-kbd">{modKey("K")}</kbd> {EVERY_ACTION}</button>
			</span>
		</footer>
	);
}
