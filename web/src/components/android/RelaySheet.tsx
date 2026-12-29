// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The relay guide's parts, in the Internet panel (RelayRow.tsx, NetPanel.tsx): under Your relay its steps (#relay-guide,
// hidden while another card shows): running a private relay in four numbered steps, for macOS or Linux or for Windows
// (#relay-os-*, starting at the visitor's system), the command with a Copy button; step 3's button (#relay-use-mine)
// chooses the script's relay and restarts Android with it, asking first while a phone runs (chooseMyRelay); then the
// relay's state line with Check again. At the panel's foot its other parts, each closed until pressed (RelayMore): doing
// it by hand, a phone or a server, an AI agent, what the relay sees. The commands name this page's host on the test site
// (its own copies of relay.sh and relay.ps1), else wasmdroid.dev.
import { useEffect, useRef, useState } from "react";
import { checkAgentRelay } from "../../android-adb.ts";
import { androidUi, reloadWith, relayUseOf, uiRelayChosen, useAndroidUi } from "../../android-ui.ts";
import { chooseOwnRelay } from "../../wasmdroid-relay.ts";
import { SITE, TEST_SITE, copyLink } from "../../wasmdroid.ts";
import {
	RELAY_CHECK, RELAY_COPIED, RELAY_COPY, RELAY_GUIDE_LEAD, RELAY_HAND, RELAY_HAND_TITLE, RELAY_HOWTO_TITLE, RELAY_IN_USE, RELAY_LOCAL,
	RELAY_NOT_KEPT, RELAY_OS_LABEL, RELAY_RUN_NOTE, RELAY_AI, RELAY_AI_TITLE, RELAY_SEES, RELAY_SEES_TITLE, RELAY_SOURCE_LINK, RELAY_SERVER, RELAY_SERVER_EXAMPLE, RELAY_SERVER_TITLE,
	RELAY_STEP_CHECK, RELAY_STEP_RUN, RELAY_STEP_TERMINAL, RELAY_STEP_USE, RELAY_STOP, RELAY_STOP_LOCAL, RELAY_TERMINAL, RELAY_USE_MINE, RELAY_USE_NOTE,
	agentRelayLine, ownRelayCard, relayCommand, relayLink, relayScriptUrl, type RelayOs,
} from "../../wasmdroid-text.ts";
import { RelayLine } from "./RelayLine.tsx";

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

/**
 * Step 3: the script's relay becomes the stored choice, then Restart's question while a phone runs; before one runs
 * nothing is lost, so the page reloads with it at once (a save or a share running holds the reload, and says so). A
 * browser that refuses to keep it: the refusal's words.
 */
export function chooseMyRelay(): string | null {
	let r: ReturnType<typeof chooseOwnRelay>;
	try {
		r = chooseOwnRelay(RELAY_LOCAL, localStorage);
	} catch {
		r = { refused: RELAY_NOT_KEPT };
	}
	if ("refused" in r) return r.refused;
	uiRelayChosen(r.choice);
	if (androidUi.get().phase === "phone") androidUi.set({ restartAsk: {} });
	else reloadWith("restart");
	return null;
}

/** Your relay's steps (`shown`: its card is the one chosen), then the relay's state line and how to stop it (`local`: a local build's words). */
export function RelayGuide({ shown, local }: { shown: boolean; local: boolean }) {
	const [os, setOs] = useState<RelayOs>(startOs);
	const use = useAndroidUi(relayUseOf);
	const look = useAndroidUi((s) => s.agent.relay);
	const [refusal, setRefusal] = useState<string | null>(null);
	const inUse = use.kind === "own" && ownRelayCard(use.url) === "relay";
	const script = relayScriptUrl(os, HOST);
	return (
		<div id="relay-guide" className="net-guide relay-guide" role="group" aria-label={RELAY_HOWTO_TITLE} hidden={!shown}>
			<p className="relay-small">{RELAY_GUIDE_LEAD}</p>
			<div className="relay-os" role="group" aria-label="Your computer">
				{OS.map((o) => (
					<button key={o} id={`relay-os-${o}`} type="button" aria-pressed={os === o} onClick={() => setOs(o)}>{RELAY_OS_LABEL[o]}</button>
				))}
			</div>
			<ol className="relay-steps">
				<li>
					<h3>{RELAY_STEP_TERMINAL}</h3>
					<p className="relay-small">{RELAY_TERMINAL[os]}</p>
				</li>
				<li>
					<h3>{RELAY_STEP_RUN}</h3>
					<Cmd key={os} id="relay-run" text={relayCommand(os, HOST)} />
					<p className="relay-small">{RELAY_RUN_NOTE} <a href={script} target="_blank" rel="noopener">{script.replace("https://", "")}</a>. <a href={SITE.relaySource} target="_blank" rel="noopener">{RELAY_SOURCE_LINK}</a>.</p>
				</li>
				<li>
					<h3>{RELAY_STEP_USE}</h3>
					<p className="relay-done" hidden={!inUse}>{RELAY_IN_USE}</p>
					<button id="relay-use-mine" type="button" className="b-btn primary small" hidden={inUse} onClick={() => setRefusal(chooseMyRelay())}>{RELAY_USE_MINE}</button>
					<p className="relay-small" hidden={inUse}>{RELAY_USE_NOTE}</p>
					{refusal && <p role="alert" className="relay-small">{refusal}</p>}
				</li>
				<li>
					<h3>{RELAY_STEP_CHECK}</h3>
					<p className="relay-small">{RELAY_CHECK}</p>
				</li>
			</ol>
			<RelayLine className="net-state" line={agentRelayLine(look)} onAgain={() => void checkAgentRelay(use)} />
			<p className="relay-stop">{local ? RELAY_STOP_LOCAL : RELAY_STOP}</p>
		</div>
	);
}

/** The guide's other parts, each closed until pressed. */
export function RelayMore() {
	return (
		<div className="relay-guide net-more">
			<div className="relay-more">
				<details>
					<summary>{RELAY_HAND_TITLE}</summary>
					<p>{RELAY_HAND[0]}</p>
					<Cmd id="relay-link" text={relayLink(HOST)} />
					<p>{RELAY_HAND[1]}</p>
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
	);
}
