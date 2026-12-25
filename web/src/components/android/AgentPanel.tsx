// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The AI panel (#ai-panel) in the side column, the third beside Debug and the drawer: its head (the AI, Close), then on
// the person's phone the mode's switch (#ai-mode: off on every load, on only after the human check) and, by the link's
// layout (aiLayout), the four numbered steps (the AI sets itself up, copy the link with #ai-link and #ai-copy, paste it,
// press Accept), the link's state line, and the notes in folds; the whole link goes to the clipboard, never to the page.
// A phone the AI opened shows its card instead, then What the AI sees. Always rendered, inert while hidden; Close gives
// the focus back to the tile (#row-ai).
import { useEffect, useId, useState, type ReactNode } from "react";
import { checkAgentRelay, relayPort } from "../../android-adb.ts";
import {
	agentApi, agentCopy, agentOf, agentShown, agentSwitch, aiLayout, firstOpen, linkField, panelLink, relayUseOf, uiAgentPanel, uiToast, useAndroidUi, type AgentStep,
} from "../../android-ui.ts";
import { TEST_SITE } from "../../wasmdroid.ts";
import {
	ACCEPT_WORDS_SR, AI_ACCEPT_NOTE, AI_ASK_CHECK, AI_BROWSER, AI_BY_HAND, AI_COPY_REFUSED, AI_FIRST_TIME, AI_FOLD_ABOUT, AI_FOLD_LINK, AI_GO_ON, AI_GUIDE, AI_LABEL,
	AI_LINK_HIDDEN, AI_LINK_NOTE, AI_LINK_TIP, AI_LINK_WHO, AI_MAC_NET, AI_MODE, AI_MODE_NOTE, AI_NEEDS_COMPUTER, AI_NET, AI_NET_NOW, AI_NOW, AI_NO_STEPS, AI_ONCE_NOTE, AI_FOR_CLAUDE, AI_FOR_OTHERS, AI_OTHER_FETCH, AI_OTHER_RESTART,
	AI_OPENED, AI_OPENED_NOTE, AI_OS_LABEL, AI_OWN_NOTE, AI_OWN_PHONES, AI_PASTE_EXAMPLE, AI_SEES, AI_SEES_TEXT, AI_SETUP_NOTE, AI_SET_UP, AI_STEPS, AI_STEP_ACCEPT,
	AI_STEP_COPY, AI_STEP_PASTE, AI_STEP_SETUP, CLOSE_LABEL, COPIED_LABEL, COPY_LABEL, LINK_ROWS, RELAY_OS_LABEL, agentRelayLine, linkHint, linkPathNote, linkTitle, needsYou,
	otherLine, relayNote, setupLines, type HintPart, type RelayOs,
} from "../../wasmdroid-text.ts";
import type { LinkUi } from "../../agent-link.ts";
import {
	BotIcon, CheckIcon, ChevronIcon, ClockIcon, DownloadIcon, GlobeIcon, GridIcon, HandIcon, InfoIcon, KeyboardIcon, LinkIcon, ListIcon, PersonIcon, PhonesIcon, PointerIcon,
	SlidersIcon, StopFillIcon, SwipeIcon, UnlinkIcon,
} from "../icons.tsx";
import { RelayLine } from "./RelayLine.tsx";
import { Cmd, startOs } from "./RelaySheet.tsx";

/** The set-up's commands name the test site's own copies there, else wasmdroid.dev's. */
const ORIGIN = TEST_SITE ? location.origin : "https://wasmdroid.dev";
const OS: RelayOs[] = ["unix", "windows"];

/** The state line's box and dot tones per state (an off link has no line). */
const LINE_TONES: Record<Exclude<LinkUi["state"], "off">, readonly [string | undefined, string | undefined]> = {
	waiting: [undefined, "accent"], asking: ["none", "warn"], connecting: [undefined, "accent"], connected: ["ok", "ok"], lost: ["none", "warn"],
	no_path: ["err", "err"], old: ["none", "warn"], ended: [undefined, undefined],
};

/** Closes the panel; the focus goes back to the tile. */
const close = () => {
	uiAgentPanel(false);
	document.getElementById("row-ai")?.focus({ preventScroll: true });
};

export function AgentPanel() {
	const shown = useAndroidUi(agentShown);
	const by = useAndroidUi((s) => agentOf(s).by);
	return (
		<section id="ai-panel" className="dbg ai-panel" role="region" aria-label={AI_LABEL} data-on={shown || undefined} inert={!shown}>
			<div className="dbg-head">
				<h2><BotIcon size={15} />{AI_LABEL}</h2>
				<button type="button" className="cc-link dbg-close ai-close" onClick={close}>{CLOSE_LABEL}</button>
			</div>
			<div className="dbg-body">
				<div className="dbg-pane" data-pane="ai">
					<div className="ai-pane">
						{by === "agent" ? <><Opened /><Sees /><Steps always /></> : <Mode />}
					</div>
				</div>
			</div>
		</section>
	);
}

/** The person's phone: the switch, then what the link's layout shows. */
function Mode() {
	// The phone's state as the store keeps it (one object until it changes); the panel's view of the link is made here.
	const agent = useAndroidUi((s) => agentOf(s));
	const link = panelLink(agent);
	const layout = aiLayout(link);
	const human = useAndroidUi((s) => s.agent.human);
	const setUp = useAndroidUi((s) => s.agent.setUp);
	const first = firstOpen(link, setUp);
	const [os, setOs] = useState<RelayOs>(startOs);
	const on = link?.on ?? false;
	// A link that does not come on ends itself, and its state line says so.
	const toggle = () => void agentSwitch(!on).catch(() => {});
	return (
		<>
			<div className="cc-card">
				<div className="cc-card-row dbg-switch-row">
					<span id="ai-mode">{AI_MODE}</span>
					<button type="button" role="switch" aria-checked={on} aria-labelledby="ai-mode" aria-describedby={!on ? "ai-mode-note" : undefined}
						className="dbg-switch ai-switch" disabled={!on && !human} onClick={toggle} />
				</div>
			</div>
			{!on && <p className="android-pop-note" id="ai-mode-note">{AI_MODE_NOTE}</p>}
			{layout === "off" && link?.state === "ended" && <StateLine link={link} />}
			{layout === "steps" && link && (
				<>
					<Guide link={link} os={os} setOs={setOs} first={first} />
					<StateLine link={link} />
					<Fold icon={<InfoIcon size={15} />} title={AI_FOLD_ABOUT}>
						<p className="relay-small">{AI_LINK_WHO}</p>
						<p className="relay-small">{AI_LINK_NOTE}</p>
						<Net />
						<Sees />
					</Fold>
					<OwnPhones os={os} />
				</>
			)}
			{layout === "asking" && link && (
				<>
					<StateLine link={link} words={link.state === "asking" ? link.words : undefined} />
					<Fold icon={<ListIcon size={15} />} title={AI_GUIDE}><Guide link={link} os={os} setOs={setOs} first={first} /></Fold>
				</>
			)}
			{layout === "connected" && link && (
				<>
					<StateLine link={link} />
					<Steps always />
					<Fold icon={<LinkIcon size={15} />} title={AI_FOLD_LINK}>
						<LinkField link={link} />
						<p className="relay-small">{AI_LINK_NOTE}</p>
						<Sees />
						<Net />
						{linkPathNote(link) && <p className="relay-small">{linkPathNote(link)}</p>}
					</Fold>
				</>
			)}
			{layout !== "connected" && <Steps />}
			{layout === "off" && <OwnPhones os={os} />}
		</>
	);
}

/** A fold: a details with its title, open from the start when `open` (a key that changes with it restarts it). */
function Fold({ icon, title, open, children }: { icon: ReactNode; title: string; open?: boolean; children: ReactNode }) {
	return (
		<details className="ai-fold" open={open || undefined}>
			<summary>{icon}{title}<ChevronIcon size={14} className="ai-fold-chev" /></summary>
			<div className="ai-fold-body relay-guide">{children}</div>
		</details>
	);
}

/** The link's start with Copy (the secret stays hidden); the one place #ai-link and #ai-copy are written. */
function LinkField({ link }: { link: LinkUi }) {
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
		<div className="ai-link">
			<span className="field ai-link-field" id="ai-link" title={AI_LINK_TIP}>{field}<i aria-label={AI_LINK_HIDDEN}>…</i></span>
			<button id="ai-copy" type="button" className="btn btn-sm btn-primary" onClick={copy}>{copied ? COPIED_LABEL : COPY_LABEL}</button>
		</div>
	);
}

/** Where the phone's internet goes. */
function Net() {
	const program = useAndroidUi((s) => agentOf(s).net === "program");
	return program
		? <p className="ai-net" data-done><GlobeIcon size={14} /><span>{AI_NET_NOW}</span></p>
		: <p className="ai-net"><GlobeIcon size={14} /><span>{AI_NET}</span></p>;
}

function Sees() {
	return <section className="ai-sees"><h3 className="cc-group">{AI_SEES}</h3><p>{AI_SEES_TEXT}</p></section>;
}

/** The four steps. Step 1 is open with its by-hand fold while no AI has connected (or the AI's program is older), else one fold. */
function Guide({ link, os, setOs, first }: { link: LinkUi; os: RelayOs; setOs: (o: RelayOs) => void; first: boolean }) {
	const one = (
		<>
			<h3>{AI_STEP_SETUP}{" "}<span className="ai-tag">{AI_FIRST_TIME}</span></h3>
			<p className="relay-small">{AI_SETUP_NOTE}</p>
			<ByHand os={os} setOs={setOs} old={link.state === "old"} />
		</>
	);
	return (
		<div className="relay-guide">
			<ol className="relay-steps" aria-label={AI_GUIDE}>
				<li>{first ? one : <Fold icon={<CheckIcon size={15} />} title={AI_SET_UP}>{one}</Fold>}</li>
				<li><h3>{AI_STEP_COPY}</h3><LinkField link={link} /></li>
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

/** The link's state in words, with a second line where a next step helps, and the check words while it asks. */
function StateLine({ link, words }: { link: LinkUi; words?: LinkUi["words"] }) {
	const [box, dot] = link.state === "off" ? [undefined, undefined] : LINE_TONES[link.state];
	const hint = linkHint(link);
	return (
		<div className="dbg-status ai-line" data-state={box} role="status">
			<span className="cc-dot" data-tone={dot} aria-hidden="true" />
			<div className="dbg-status-text">
				<b>{parts(linkTitle(link))}</b>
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
			<p className="ai-net" data-done><GlobeIcon size={14} /><span>{relayNote(use)}</span></p>
		</>
	);
}

const two = (n: number) => String(n).padStart(2, "0");
/** A step's time of day, to the second. */
const clockOf = (at: number) => {
	const d = new Date(at);
	return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};
/** The link's rows of a connection that did not hold: a broken link. */
const UNLINKED: ReadonlySet<string> = new Set([LINK_ROWS.dropped, LINK_ROWS.noPath, LINK_ROWS.old]);
/** A step's icon: the person's, the link's (a broken one for a drop, no path or an older program), or the AI's by its verb. */
function stepIcon(s: AgentStep): ReactNode {
	if (s.by === "person") return <PersonIcon size={14} />;
	if (s.by === "link") return UNLINKED.has(s.text) ? <UnlinkIcon size={14} /> : <LinkIcon size={14} />;
	const t = s.text;
	if (t.startsWith(needsYou(""))) return <HandIcon size={14} />;
	if (/^(Tap|Long press) /.test(t)) return <PointerIcon size={14} />;
	if (/^(Type|Press) /.test(t)) return <KeyboardIcon size={14} />;
	if (/^(Swipe|Scroll) /.test(t)) return <SwipeIcon size={14} />;
	if (t.startsWith("Wait ")) return <ClockIcon size={14} />;
	if (t === "Install an app") return <DownloadIcon size={14} />;
	if (t === "Open a link") return <GlobeIcon size={14} />;
	if (t.startsWith("Open ")) return <GridIcon size={14} />;
	if (t.startsWith("Stop ")) return <StopFillIcon size={14} />;
	return <BotIcon size={14} />;
}

/** The Steps, newest first; while the AI drives, its newest step is marked now. Without `always`, none while it has no steps. */
function Steps({ always }: { always?: boolean }) {
	const steps = useAndroidUi((s) => agentOf(s).steps);
	const driving = useAndroidUi((s) => agentOf(s).state === "driving");
	const now = driving ? steps.findIndex((s) => s.by === "ai") : -1;
	if (!always && steps.length === 0) return null;
	return (
		<section className="ai-stepbox">
			<h3 className="cc-group">{AI_STEPS}{steps.length > 0 && <> <span>{steps.length}</span></>}</h3>
			{steps.length === 0 ? <p className="ai-none">{AI_NO_STEPS}</p> : (
				<ol className="ai-steps" reversed>
					{steps.map((s, i) => (
						<li key={s.id} data-by={s.by} data-now={i === now || undefined}>
							<time>{clockOf(s.at)}</time>{stepIcon(s)}<span>{s.text}</span>{i === now && <em>{AI_NOW}</em>}
						</li>
					))}
				</ol>
			)}
		</section>
	);
}
