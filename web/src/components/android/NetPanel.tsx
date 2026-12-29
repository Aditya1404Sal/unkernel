// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Internet panel (#net-panel's body): the back link to the part that opened the relay guide (#net-back, shown while
// relayBackShown), the route line (#net-route: the phone, Wisp, the relay in use or the AI's computer while its link
// carries the internet, the internet), the relay's cards (RelayRow.tsx, Your relay's steps the guide's), the guide's
// other parts folded (RelaySheet.tsx) and at the foot the local network (#net-lan): this phone and the phones of the
// browser's other tabs, read from their locks while the panel shows. A local build has no cards and no folds; the
// relay guide asked for shows Your relay's steps there too.
import { useEffect, useState, type ReactNode } from "react";
import { agentOf, lanShown, panelShown, relayBackShown, relayUseOf, useAndroidUi } from "../../android-ui.ts";
import { heldNames, lanAddress, lanPhones, runningPhones } from "../../phone-locks.ts";
import { LOCAL_RUN } from "../../wasmdroid.ts";
import { LAN_NONE, LAN_OTHER, LAN_THIS, NET_BACK, ROUTE_INTERNET, ROUTE_LABEL, ROUTE_PHONE, ROUTE_WISP, lanTitle, routeOf, type RouteRelay } from "../../wasmdroid-text.ts";
import { BackIcon, BotIcon, GlobeIcon, LaptopIcon, PhoneIcon, ServerIcon, UnlinkIcon } from "../icons.tsx";
import { RelayRow } from "./RelayRow.tsx";
import { RelayMore } from "./RelaySheet.tsx";
import { backFromGuide } from "./sheet-focus.ts";

/** How often the open panel reads the other tabs' phones again. */
const LAN_READ_MS = 5000;

const RELAY_ICON: Record<RouteRelay["kind"], ReactNode> = {
	ours: <ServerIcon size={17} stroke={1.7} />, relay: <LaptopIcon size={17} stroke={1.7} />, server: <ServerIcon size={17} stroke={1.7} />,
	ai: <BotIcon size={17} stroke={1.7} />, none: <UnlinkIcon size={17} stroke={1.7} />,
};

/** `local`: a local build's panel. */
export function NetPanel({ local = LOCAL_RUN }: { local?: boolean }) {
	const back = useAndroidUi(relayBackShown);
	return (
		<div className="net-pane">
			<button id="net-back" type="button" className="net-back" hidden={!back} onClick={backFromGuide}><BackIcon size={13} />{back ? NET_BACK[back] : ""}</button>
			<Route />
			<RelayRow local={local} />
			{!local && <RelayMore />}
			<Lan />
		</div>
	);
}

/** A stop on the route: its icon, its name, and a line in mono under it. */
function Node({ icon, name, meta, relay }: { icon: ReactNode; name: string; meta: string; relay?: RouteRelay["kind"] }) {
	const on = relay !== undefined && relay !== "ai" && relay !== "none";
	return (
		<li className={relay ? "net-node net-node-relay" : "net-node"} data-on={on || undefined} data-ai={relay === "ai" || undefined}>
			<i aria-hidden="true">{icon}</i><b>{name}</b><small>{meta}</small>
		</li>
	);
}

/** Where the phone's internet goes now: the relay in use (a choice still to restart does not move it), or the AI's computer. */
function Route() {
	const use = useAndroidUi(relayUseOf);
	const ai = useAndroidUi((s) => agentOf(s).net === "program");
	const phone = useAndroidUi((s) => s.debug.phone);
	const r = routeOf(use, ai);
	return (
		<ol id="net-route" className="net-route" aria-label={ROUTE_LABEL}>
			<Node icon={<PhoneIcon size={17} stroke={1.7} />} name={ROUTE_PHONE} meta={lanAddress(phone)} />
			<li className="net-wire"><span>{ROUTE_WISP}</span></li>
			<Node icon={RELAY_ICON[r.kind]} name={r.name} meta={r.where} relay={r.kind} />
			<li className="net-wire" aria-hidden="true" />
			<Node icon={<GlobeIcon size={17} stroke={1.7} />} name={ROUTE_INTERNET} meta={r.cap} />
		</ol>
	);
}

/** The phone numbers whose machine runs in this browser, read from the tabs' locks while Internet shows. */
function useRunningPhones(): number[] {
	const shown = useAndroidUi((s) => panelShown(s) === "net");
	// A string, so a read that finds the same phones renders nothing.
	const [held, setHeld] = useState("");
	useEffect(() => {
		const locks = navigator.locks;
		if (!shown || !locks) return;
		let live = true;
		const read = () => void heldNames(locks).then((h) => { if (live) setHeld(runningPhones(h).join(",")); }, () => {});
		read();
		const t = setInterval(read, LAN_READ_MS);
		document.addEventListener("visibilitychange", read);
		return () => {
			live = false;
			clearInterval(t);
			document.removeEventListener("visibilitychange", read);
		};
	}, [shown]);
	return held ? held.split(",").map(Number) : [];
}

/** The tabs' local network: each phone's address, this one's and the other tabs'. */
export function Lan() {
	const phone = useAndroidUi((s) => (s.numbered ? s.debug.phone : null));
	const onLan = useAndroidUi((s) => lanShown(s) !== null);
	const rows = lanPhones(phone, onLan, useRunningPhones());
	return (
		<section id="net-lan" className="net-lan" aria-labelledby="net-lan-title">
			<h3 id="net-lan-title" className="b-label">{lanTitle(rows.length)}</h3>
			{rows.length > 0 ? (
				<ul>{rows.map((r) => <li key={r.address}><span className="b-mono">{r.address}</span><span>{r.here ? LAN_THIS : LAN_OTHER}</span></li>)}</ul>
			) : <p className="b-note">{LAN_NONE}</p>}
		</section>
	);
}
