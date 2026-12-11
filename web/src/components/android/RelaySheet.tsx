// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The relay guide (#relay-guide, a sheet as About's; opened by openRelayGuide from the Internet row's #relay-cautious
// and #relay-howto, and from About's #about-relay): running one's own relay in four numbered steps, for macOS or Linux
// or for Windows (#relay-os-*, starting at the visitor's system), each command and address with a Copy button; then
// keeping the relay for later visits, a phone or a server, and what the relay sees, each closed until pressed. The commands name this page's host
// on the test site (its own copies of relay.sh and relay.ps1), else wasmdroid.dev. Close goes back to About when About
// opened it (closeRelayGuide), else gives the focus to More.
import { useEffect, useRef, useState } from "react";
import { closeRelayGuide, useAndroidUi } from "../../android-ui.ts";
import { TEST_SITE, copyLink } from "../../wasmdroid.ts";
import {
	RELAY_CHECK, RELAY_COPIED, RELAY_COPY, RELAY_GUIDE_LEAD, RELAY_HOWTO_TITLE, RELAY_KEEP, RELAY_KEEP_TITLE, RELAY_LOCAL, RELAY_OPEN_NOTE,
	RELAY_OS_LABEL, RELAY_RUN_NOTE, RELAY_SEES, RELAY_SEES_TITLE, RELAY_SERVER, RELAY_SERVER_EXAMPLE, RELAY_SERVER_TITLE, RELAY_STEP_CHECK,
	RELAY_STEP_OPEN, RELAY_STEP_RUN, RELAY_STEP_TERMINAL, RELAY_STOP, RELAY_TERMINAL, relayCommand, relayLink, relayScriptUrl, type RelayOs,
} from "../../wasmdroid-text.ts";
import { AlertButton, AlertContent, Dialog } from "../Dialog.tsx";

const HOST = TEST_SITE ? location.host : "wasmdroid.dev";
const OS: RelayOs[] = ["unix", "windows"];
const startOs = (): RelayOs => (/Windows/i.test(navigator.userAgent) ? "windows" : "unix");

/** A command or an address on its own line, with Copy; where the clipboard refuses, Copy selects it to copy by hand. */
function Cmd({ id, text }: { id: string; text: string }) {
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
							<p className="relay-small">{RELAY_RUN_NOTE} <a href={script} target="_blank" rel="noopener">{script.replace("https://", "")}</a>.</p>
						</li>
						<li>
							<h3>{RELAY_STEP_OPEN}</h3>
							<Cmd id="relay-link" text={relayLink(HOST)} />
							<p className="relay-small">{RELAY_OPEN_NOTE}</p>
						</li>
						<li>
							<h3>{RELAY_STEP_CHECK}</h3>
							<p>{RELAY_CHECK}</p>
						</li>
					</ol>
					<p className="relay-stop">{RELAY_STOP}</p>
					<div className="relay-more">
						<details>
							<summary>{RELAY_KEEP_TITLE}</summary>
							<ol className="relay-keep">
								<li>{RELAY_KEEP[0]}</li>
								<li>{RELAY_KEEP[1]}<Cmd id="relay-local" text={RELAY_LOCAL} /></li>
								<li>{RELAY_KEEP[2]}</li>
							</ol>
						</details>
						<details>
							<summary>{RELAY_SERVER_TITLE}</summary>
							<p>{RELAY_SERVER} <code>{RELAY_SERVER_EXAMPLE}</code>.</p>
						</details>
						<details>
							<summary>{RELAY_SEES_TITLE}</summary>
							<ul>
								{RELAY_SEES.map((l) => <li key={l}>{l}</li>)}
							</ul>
						</details>
					</div>
				</div>
			</AlertContent>
		</Dialog>
	);
}
