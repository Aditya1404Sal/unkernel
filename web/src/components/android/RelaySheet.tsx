// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The relay guide (#relay-guide, a sheet as About's; opened by openRelayGuide from the Internet group's Set up button
// #relay-cautious, and from About's #about-relay): running a private relay in four numbered steps, for macOS or Linux
// or for Windows (#relay-os-*, starting at the visitor's system), the command with a Copy button; step 3's button
// (#relay-use-mine) chooses the script's relay and restarts Android with it (reloadWith "restart"). Then doing that by
// hand, a phone or a server, and what the relay sees, each closed until pressed. The commands name this page's host
// on the test site (its own copies of relay.sh and relay.ps1), else wasmdroid.dev. Close goes back to About when About
// opened it (closeRelayGuide), else gives the focus to More.
import { useEffect, useRef, useState } from "react";
import { closeRelayGuide, reloadWith, relayUseOf, uiRelayChosen, useAndroidUi } from "../../android-ui.ts";
import { chooseOwnRelay } from "../../wasmdroid-relay.ts";
import { SITE, TEST_SITE, copyLink } from "../../wasmdroid.ts";
import {
	RELAY_CHECK, RELAY_COPIED, RELAY_COPY, RELAY_GUIDE_LEAD, RELAY_HAND, RELAY_HAND_TITLE, RELAY_HOWTO_TITLE, RELAY_IN_USE, RELAY_LOCAL,
	RELAY_NOT_KEPT, RELAY_OS_LABEL, RELAY_RUN_NOTE, RELAY_AI, RELAY_AI_TITLE, RELAY_SEES, RELAY_SEES_TITLE, RELAY_SOURCE_LINK, RELAY_SERVER, RELAY_SERVER_EXAMPLE, RELAY_SERVER_TITLE,
	RELAY_STEP_CHECK, RELAY_STEP_RUN, RELAY_STEP_TERMINAL, RELAY_STEP_USE, RELAY_STOP, RELAY_TERMINAL, RELAY_USE_MINE, RELAY_USE_NOTE,
	relayCommand, relayLink, relayScriptUrl, restartNote, type RelayOs,
} from "../../wasmdroid-text.ts";
import { AlertButton, AlertContent, Dialog } from "../Dialog.tsx";

const HOST = TEST_SITE ? location.host : "wasmdroid.dev";
const OS: RelayOs[] = ["unix", "windows"];
/** The visitor's system, where the guides start (also the AI panel's set-up). */
export const startOs = (): RelayOs => (/Windows/i.test(navigator.userAgent) ? "windows" : "unix");

/** A command or an address on its own line, with Copy; where the clipboard refuses, Copy selects it to copy by hand (also the adb pane's). */
export function Cmd({ id, text }: { id: string; text: string }) {
	const code = useRef<HTMLElement>(null);
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		if (!copied) return;
		const t = setTimeout(() => setCopied(false), 1500);
		return () => clearTimeout(t);
	}, [copied]);
	const copy = () => void copyLink(text, navigator.clipboard).then((ok) => {
		if (ok) return setCopied(true);
		const r = document.createRange();
		r.selectNodeContents(code.current!);
		getSelection()?.removeAllRanges();
		getSelection()?.addRange(r);
	});
	return (
		<div className="relay-cmd">
			<code id={id} ref={code}>{text}</code>
			<button type="button" className="btn btn-sm" aria-describedby={id} onClick={copy}>{copied ? RELAY_COPIED : RELAY_COPY}</button>
		</div>
	);
}

export function RelaySheet() {
	const open = useAndroidUi((s) => s.sheet === "relay");
	const [os, setOs] = useState<RelayOs>(startOs);
	const use = useAndroidUi(relayUseOf);
	const running = useAndroidUi((s) => s.phase === "phone");
	const hasSave = useAndroidUi((s) => !!s.savedPhone || !!s.unreadableSave);
	const [refusal, setRefusal] = useState<string | null>(null);
	const inUse = use.kind === "own" && use.url === RELAY_LOCAL;
	// Step 3: the script's relay becomes the stored choice, then Android restarts with it (a save or a share running
	// holds the reload, and says so; the row then shows the restart that is still needed).
	const useMine = () => {
		let r: ReturnType<typeof chooseOwnRelay>;
		try {
			r = chooseOwnRelay(RELAY_LOCAL, localStorage);
		} catch {
			r = { refused: RELAY_NOT_KEPT };
		}
		if ("refused" in r) return setRefusal(r.refused);
		setRefusal(null);
		uiRelayChosen(r.choice);
		reloadWith("restart");
	};
	const was = useRef(open);
	// After the dialog's own effect: an opened guide starts at its top; closed to nothing, the focus goes back to More.
	useEffect(() => {
		if (open) document.getElementById("relay-guide")!.scrollTop = 0;
		if (was.current && !open && !document.querySelector("dialog[open]")) document.getElementById("settings")?.focus();
		was.current = open;
	}, [open]);
	const script = relayScriptUrl(os, HOST);
	return (
		<Dialog id="relay-guide" open={open} onCancel={closeRelayGuide} size="sheet" labelledBy="relay-guide-title" className="android-sheet">
			<AlertContent id="relay-guide" title={RELAY_HOWTO_TITLE} msg={RELAY_GUIDE_LEAD}
				actions={<AlertButton kind="primary" onClick={closeRelayGuide}>Close</AlertButton>}>
				<div className="android-sheet-body relay-guide">
					<div className="relay-os" role="group" aria-label="Your computer">
						{OS.map((o) => (
							<button key={o} id={`relay-os-${o}`} type="button" aria-pressed={os === o} onClick={() => setOs(o)}>{RELAY_OS_LABEL[o]}</button>
						))}
					</div>
					<ol className="relay-steps">
						<li>
							<h3>{RELAY_STEP_TERMINAL}</h3>
							<p>{RELAY_TERMINAL[os]}</p>
						</li>
						<li>
							<h3>{RELAY_STEP_RUN}</h3>
							<Cmd key={os} id="relay-run" text={relayCommand(os, HOST)} />
							<p className="relay-small">{RELAY_RUN_NOTE} <a href={script} target="_blank" rel="noopener">{script.replace("https://", "")}</a>. <a href={SITE.relaySource} target="_blank" rel="noopener">{RELAY_SOURCE_LINK}</a>.</p>
						</li>
						<li>
							<h3>{RELAY_STEP_USE}</h3>
							{inUse ? <p className="relay-done">{RELAY_IN_USE}</p> : (
								<>
									<button id="relay-use-mine" type="button" className="btn btn-primary relay-use-mine" onClick={useMine}>{RELAY_USE_MINE}</button>
									<p className="relay-small">{RELAY_USE_NOTE}{running ? ` ${restartNote(hasSave)}` : ""}</p>
									{refusal && <p role="alert" className="relay-small">{refusal}</p>}
								</>
							)}
						</li>
						<li>
							<h3>{RELAY_STEP_CHECK}</h3>
							<p>{RELAY_CHECK}</p>
						</li>
					</ol>
					<p className="relay-stop">{RELAY_STOP}</p>
					<div className="relay-more">
						<details>
							<summary>{RELAY_HAND_TITLE}</summary>
							<p>{RELAY_HAND[0]}</p>
							<p>{RELAY_HAND[1]}</p>
							<Cmd id="relay-link" text={relayLink(HOST)} />
						</details>
						<details>
							<summary>{RELAY_SERVER_TITLE}</summary>
							<p>{RELAY_SERVER} <code>{RELAY_SERVER_EXAMPLE}</code>.</p>
						</details>
						<details>
							<summary>{RELAY_AI_TITLE}</summary>
							{RELAY_AI.map((l) => <p key={l}>{l}</p>)}
						</details>
						<details>
							<summary>{RELAY_SEES_TITLE}</summary>
							<ul>
								{RELAY_SEES.map((l) => <li key={l}>{l}</li>)}
							</ul>
							<p><a href={SITE.relaySource} target="_blank" rel="noopener">{RELAY_SOURCE_LINK}</a>.</p>
						</details>
					</div>
				</div>
			</AlertContent>
		</Dialog>
	);
}
