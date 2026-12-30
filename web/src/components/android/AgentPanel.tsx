// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The AI panel's body (#ai-panel, SidePanel.tsx): on the person's phone the mode's switch (#ai-mode: off on every load,
// on only after the human check), the link's start with Copy (#ai-link, #ai-copy; the whole link goes to the clipboard,
// never to the page), its state line, two folds (the set-up, what the AI sees) and where the internet goes. A phone the
// AI opened shows its card instead. The AI's steps are the bottom panel's (BottomPanel.tsx).
import { useEffect, useId, useState, type ReactNode } from "react";
import { checkAgentRelay, relayPort } from "../../android-adb.ts";
import {
	agentApi, agentCopy, agentDot, agentOf, agentSwitch, agentTile, agentWait, firstOpen, linkField, panelLink, relayUseOf, uiToast, useAndroidUi,
} from "../../android-ui.ts";
import { TEST_SITE } from "../../wasmdroid.ts";
import {
	ACCEPT_WORDS_SR, AI_ACCEPT_NOTE, AI_ASK_CHECK, AI_BROWSER, AI_BY_HAND, AI_COPY_REFUSED, AI_FIRST_TIME, AI_FOLD_SEES, AI_FOLD_SETUP, AI_GO_ON, AI_GUIDE,
	AI_LINK_HIDDEN, AI_LINK_NOTE, AI_LINK_OFF_TIP, AI_LINK_TIP, AI_LINK_WHO, AI_MAC_NET, AI_MODE, AI_MODE_NOTE, AI_NEEDS_COMPUTER, AI_NET, AI_NET_NOW, AI_ONCE_NOTE, AI_FOR_CLAUDE, AI_FOR_OTHERS, AI_OTHER_FETCH, AI_OTHER_RESTART,
	AI_OPENED, AI_OPENED_NOTE, AI_OS_LABEL, AI_OWN_NOTE, AI_OWN_PHONES, AI_PASTE_EXAMPLE, AI_SEES, AI_SEES_TEXT, AI_SETUP_NOTE, AI_SET_UP, AI_STEP_ACCEPT,
	AI_STEP_COPY, AI_STEP_PASTE, AI_STEP_SETUP, COPIED_LABEL, COPY_LABEL, RELAY_OS_LABEL, agentRelayLine, linkHint, linkPathNote, linkTitle,
	otherLine, relayNote, setupLines, type HintPart, type LinkWait, type RelayOs,
} from "../../wasmdroid-text.ts";
import type { LinkUi } from "../../agent-link.ts";
import { BotIcon, CheckIcon, ChevronIcon, CopyIcon, GlobeIcon, PhonesIcon, SlidersIcon } from "../icons.tsx";
import { RelayLine } from "./RelayLine.tsx";
import { Cmd, startOs } from "./RelaySheet.tsx";

/** The set-up's commands name the test site's own copies there, else wasmdroid.dev's. */
const ORIGIN = TEST_SITE ? location.origin : "https://wasmdroid.dev";
const OS: RelayOs[] = ["unix", "windows"];

export function AgentPanel() {
	const by = useAndroidUi((s) => agentOf(s).by);
	return <div className="ai-pane">{by === "agent" ? <><Opened /><Sees /></> : <Mode />}</div>;
}

/** The person's phone: the switch, the link, its state, the two folds and where the internet goes. */
function Mode() {
	// The phone's state as the store keeps it (one object until it changes); the panel's view of the link is made here.
	const agent = useAndroidUi((s) => agentOf(s));
	const link = panelLink(agent);
	const human = useAndroidUi((s) => s.agent.human);
	const setUp = useAndroidUi((s) => s.agent.setUp);
	const [os, setOs] = useState<RelayOs>(startOs);
	const on = link?.on ?? false;
	// A link that does not come on ends itself, and its state line says so.
	const toggle = () => void agentSwitch(!on).catch(() => {});
	// The AI's dot in the rail: blue while it acts, amber while it needs the person or lost the link.
	const dot = agentDot(agentTile(agent));
	// An older program's hint sends the person to the set-up, so it starts open.
	const old = link?.state === "old";
	return (
		<>
			<div className="ai-switch-row">
				<span id="ai-mode">{AI_MODE}</span>
				<button type="button" role="switch" aria-checked={on} aria-labelledby="ai-mode" aria-describedby={!on ? "ai-mode-note" : undefined}
					className="dbg-switch ai-switch" disabled={!on && !human} onClick={toggle} />
			</div>
			{!on && <p className="android-pop-note" id="ai-mode-note">{AI_MODE_NOTE}</p>}
			{link && <LinkField link={link} />}
			{link && link.state !== "off" && <StateLine link={link} dot={dot} wait={agentWait(agent)} words={link.state === "asking" ? link.words : undefined} />}
			<div className="ai-folds">
				<Fold key={old ? "old" : "new"} top title={AI_FOLD_SETUP} open={old}>
					<p className="relay-small">{AI_LINK_WHO}</p>
					<Guide link={link} os={os} setOs={setOs} first={firstOpen(link, setUp)} />
					<OwnPhones os={os} />
				</Fold>
				<Fold top title={AI_FOLD_SEES}>
					<p className="relay-small">{AI_SEES_TEXT}</p>
					{link && linkPathNote(link) && <p className="relay-small">{linkPathNote(link)}</p>}
				</Fold>
			</div>
			<Net />
		</>
	);
}

/** A fold: a details with its title, open from the start when `open` (a key that changes with it restarts it); `top` is one of the panel's two. */
function Fold({ icon, title, open, top, children }: { icon?: ReactNode; title: string; open?: boolean; top?: boolean; children: ReactNode }) {
	return (
		<details className={top ? "ai-fold ai-fold-top" : "ai-fold"} open={open || undefined}>
			<summary>{icon}{title}<ChevronIcon size={14} className="ai-fold-chev" /></summary>
			<div className="ai-fold-body relay-guide">{children}</div>
		</details>
	);
}

/** The link's start with Copy (the secret stays hidden); the one place #ai-link and #ai-copy are written. */
export function LinkField({ link }: { link: LinkUi }) {
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		if (!copied) return;
		const t = setTimeout(() => setCopied(false), 1500);
		return () => clearTimeout(t);
	}, [copied]);
	const field = linkField(link);
	const copy = () => void agentCopy().then((ok) => (ok ? setCopied(true) : uiToast({ msg: AI_COPY_REFUSED })));
	if (!field) return null;
	return (
		<>
			<div className="ai-link">
				<span className="ai-link-field" id="ai-link" title={AI_LINK_TIP}>{field.replace(/^https?:\/\//, "")}<i aria-label={AI_LINK_HIDDEN}>••••••••</i></span>
				<button id="ai-copy" type="button" className="b-btn small" onClick={copy}>{copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}{copied ? COPIED_LABEL : COPY_LABEL}</button>
			</div>
			<p className="b-note">{AI_LINK_NOTE}</p>
		</>
	);
}

/** Where the phone's internet goes, at the panel's foot, after the globe (the line's subject). */
function Net() {
	const program = useAndroidUi((s) => agentOf(s).net === "program");
	return <p className="b-note ai-net"><GlobeIcon size={14} />{program ? AI_NET_NOW : AI_NET}</p>;
}

function Sees() {
	return <section className="ai-sees"><h3 className="b-label">{AI_SEES}</h3><p>{AI_SEES_TEXT}</p></section>;
}

/** The four steps. Step 1 is open with its by-hand fold while no AI has connected (or the AI's program is older), else one fold. */
function Guide({ link, os, setOs, first }: { link: LinkUi | null; os: RelayOs; setOs: (o: RelayOs) => void; first: boolean }) {
	const one = (
		<>
			<h3>{AI_STEP_SETUP}{" "}<span className="ai-tag">{AI_FIRST_TIME}</span></h3>
			<p className="relay-small">{AI_SETUP_NOTE}</p>
			<ByHand os={os} setOs={setOs} old={link?.state === "old"} />
		</>
	);
	return (
		<div className="relay-guide">
			<ol className="relay-steps" aria-label={AI_GUIDE}>
				<li>{first ? one : <Fold icon={<CheckIcon size={15} />} title={AI_SET_UP}>{one}</Fold>}</li>
				<li><h3>{AI_STEP_COPY}</h3><p className="relay-small">{link?.on ? AI_LINK_TIP : AI_LINK_OFF_TIP}</p></li>
				<li><h3>{AI_STEP_PASTE}</h3><p className="relay-small">{AI_PASTE_EXAMPLE}</p></li>
				<li><h3>{AI_STEP_ACCEPT}</h3><p className="relay-small">{AI_ACCEPT_NOTE}</p></li>
			</ol>
		</div>
	);
}

/** Set it up by hand: the system switch, the agent's program and the other client's command. */
function ByHand({ os, setOs, old }: { os: RelayOs; setOs: (o: RelayOs) => void; old: boolean }) {
	const use = useAndroidUi(relayUseOf);
	const agentId = useId(), otherId = useId();
	const c = setupLines(os, { origin: ORIGIN, port: relayPort(use) });
	const other = otherLine(c.args);
	return (
		<Fold key={old ? "old" : "new"} icon={<SlidersIcon size={15} />} title={AI_BY_HAND} open={old}>
			<div className="relay-os" role="group" aria-label={AI_OS_LABEL}>
				{OS.map((o) => <button key={o} type="button" aria-pressed={os === o} onClick={() => setOs(o)}>{RELAY_OS_LABEL[o]}</button>)}
			</div>
			<h4 className="ai-client">{AI_FOR_CLAUDE}</h4>
			<Cmd id={agentId} text={c.agent} />
			<p className="relay-small">{AI_ONCE_NOTE}</p>
			<h4 className="ai-client">{AI_FOR_OTHERS}</h4>
			<ol className="ai-sub">
				<li>{AI_OTHER_FETCH}</li>
				<li>{other[0]}<code>{other[1]}</code>{other[2]}<Cmd id={otherId} text={c.other} /></li>
			</ol>
			<p className="relay-small">{AI_OTHER_RESTART}</p>
			{os === "unix" && <p className="relay-small">{AI_MAC_NET}</p>}
			<p className="relay-small">{AI_NEEDS_COMPUTER}</p>
		</Fold>
	);
}

/** Let your AI open its own phones: the relay's command and its line. */
function OwnPhones({ os }: { os: RelayOs }) {
	const use = useAndroidUi(relayUseOf);
	const relay = useAndroidUi((s) => s.agent.relay);
	const relayId = useId();
	const c = setupLines(os, { origin: ORIGIN, port: relayPort(use) });
	return (
		<Fold icon={<PhonesIcon size={15} />} title={AI_OWN_PHONES}>
			<p className="relay-small">{AI_OWN_NOTE}</p>
			<Cmd id={relayId} text={c.relay} />
			<RelayLine className="ai-relay" line={agentRelayLine(relay)} onAgain={() => void checkAgentRelay(use)} />
			<p className="relay-small">{AI_BROWSER[0]}<code>{AI_BROWSER[1]}</code>{AI_BROWSER[2]}</p>
		</Fold>
	);
}

/** A line's parts as nodes: the AI's name, as its client gives it, isolated (<bdi>) from the words around it. */
const parts = (ps: readonly HintPart[]) => ps.map((p, i) => (typeof p === "string" ? p : <bdi key={i}>{p.who}</bdi>));

/**
 * The link's state in words (what a connected AI waits for, `wait`), with a second line where a next step helps, and the
 * check words while it asks. Its LED is the link's own error (no path) or warning (an older program), else the rail's dot.
 */
function StateLine({ link, dot, wait, words }: { link: LinkUi; dot: "ai" | "warn" | null; wait: LinkWait; words?: LinkUi["words"] }) {
	const tone = link.state === "no_path" ? "err" : link.state === "old" ? "warn" : dot;
	// While it waits, the link's own note above already says what the hint would.
	const hint = link.state === "waiting" ? null : linkHint(link, wait);
	return (
		<div className="ai-line" role="status">
			<span className={tone ? `b-led ${tone}` : "b-led"} aria-hidden="true" />
			<div className="ai-line-text">
				<b>{parts(linkTitle(link, wait))}</b>
				{hint && <small>{parts(hint)}</small>}
				{words && (
					<>
						<p className="ai-words"><span className="sr-only">{ACCEPT_WORDS_SR}</span><span>{words[0]}</span><i aria-hidden="true">·</i><span>{words[1]}</span></p>
						<small>{AI_ASK_CHECK}</small>
					</>
				)}
			</div>
		</div>
	);
}

/** A phone the AI opened: its card (Let the AI go on after Stop), its note, and the relay its internet goes through. */
function Opened() {
	const stopped = useAndroidUi((s) => agentOf(s).state === "stopped");
	const use = useAndroidUi(relayUseOf);
	return (
		<>
			<div className="cc-card ai-opened">
				<span className="ai-ico"><BotIcon size={16} /></span>
				<div><b>{AI_OPENED}</b>{stopped && <button type="button" className="btn btn-sm" onClick={() => agentApi()?.goOn()}>{AI_GO_ON}</button>}</div>
			</div>
			<p className="android-pop-note">{AI_OPENED_NOTE}</p>
			<p className="b-note ai-net"><GlobeIcon size={14} />{relayNote(use)}</p>
		</>
	);
}
