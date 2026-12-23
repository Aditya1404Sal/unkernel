// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Debug panel's Device tab: Screen, Language, Time zone, Location and Network rows, each with its line, the line that
// says what a saved phone keeps, and Reset to default. Picks go through the device session (deviceApi) and the network's (netApi).
import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { CITIES, DEFAULT_CITY, LANGUAGES, SCREENS, ZONES, phoneRes, placeCommit, typedPlace } from "../../android-device.ts";
import { debugShown, deviceApi, lanShown, netApi, phoneDebugOf, useAndroidUi, type LocationPick, type NetPreset, type ScreenPick } from "../../android-ui.ts";
import { RES } from "../../wasmdroid-visit.ts";
import {
	CITY_LABEL, DEVICE_KEPT, LANG_LABEL, LAT_LABEL, LOC_LABEL, LOC_NAMES, LOC_OFF_NOTE, LON_LABEL, NET_LABEL, NET_NAMES, NET_NOTES, NET_SPEED_LABEL, lanLine,
	RESET_LABEL, SCREEN_LABEL, SCREEN_NAMES, SCREEN_SIZE, SIZE_LABELS, ZONE_LABEL,
} from "../../wasmdroid-text.ts";

const PRESETS: readonly NetPreset[] = ["fast", "4g", "3g", "slow", "offline"];
const KINDS = ["off", "city", "custom"] as const;
const DEFAULT_CITY_AT = CITIES.find((c) => c.name === DEFAULT_CITY)!;
const ZONE_LIST = "dev-tz-list", CITY_LIST = "dev-city-list";
type Draft = readonly string[] | null;

/** Applies a typed draft when focus leaves its inputs or Enter is pressed. */
const commitOn = (commit: () => void) => ({
	onBlur: (e: FocusEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commit(); },
	onKeyDown: (e: KeyboardEvent<HTMLElement>) => { if (e.key === "Enter") commit(); },
});

/**
 * A search field over a datalist of `labels` that shows `current`: on focus it empties (current stays as the placeholder) so
 * the whole list opens; the pick is made on the input's change event, only for text that is exactly a label; other text
 * sends nothing and gives way to `current` again when focus leaves.
 */
function PlaceSearch(o: { id: string; list: string; labels: readonly string[]; current: string; label: string; dev: string; pick: (label: string) => void }) {
	const [text, setText] = useState<string | null>(null);
	const el = useRef<HTMLInputElement>(null);
	const live = useRef(o);
	live.current = o;
	useEffect(() => {
		const input = el.current!;
		const onChange = () => {
			const { labels, pick, current } = live.current;
			const hit = placeCommit(labels, current, input.value);
			if (hit !== null) pick(hit);
		};
		input.addEventListener("change", onChange);
		return () => input.removeEventListener("change", onChange);
	}, []);
	return <input ref={el} id={o.id} type="search" list={o.list} className="field h-7 px-2" data-dev={o.dev} aria-label={o.label} placeholder={o.current}
		autoComplete="off" value={text ?? o.current} onChange={(e) => setText(e.target.value)} onFocus={() => setText("")} onBlur={() => setText(null)} />;
}

export function DevicePane() {
	const dev = useAndroidUi((s) => phoneDebugOf(s).device);
	// This phone is the running phone's own size.
	const res = useAndroidUi(phoneRes);
	const lan = useAndroidUi(lanShown);
	const shown = useAndroidUi((s) => debugShown(s) && s.debug.tab === "device");
	const [size, setSize] = useState<Draft>(null);
	const [at, setAt] = useState<Draft>(null);
	const wasShown = useRef(false);
	// The phone is read each time the tab shows, and again for a new machine while it shows.
	useEffect(() => {
		const read = shown && (!wasShown.current || !dev.read);
		wasShown.current = shown;
		if (read) void deviceApi()?.read();
	}, [shown, dev.read]);
	const api = deviceApi();
	const { screen, loc } = dev;
	const sizeNow = screen.preset === "custom" ? [screen.w, screen.h, screen.dpi] : screen.preset === "this" ? [RES[res].width, RES[res].height, RES[res].dpi] : [SCREENS[screen.preset].w, SCREENS[screen.preset].h, SCREENS[screen.preset].dpi];
	const sizeDraft = size ?? (screen.preset === "custom" ? sizeNow.map(String) : null);
	const kind = at ? "custom" : loc.kind;
	const city = loc.kind === "city" ? CITIES.find((c) => c.name === loc.city) : undefined;
	const atNow = loc.kind === "custom" ? [loc.lat, loc.lon] : city ? [city.lat, city.lon] : [DEFAULT_CITY_AT.lat, DEFAULT_CITY_AT.lon];
	const atDraft = at ?? (loc.kind === "custom" ? atNow.map(String) : null);
	const pickScreen = (v: string) => {
		if (v === "custom") return setSize(sizeNow.map(String));
		setSize(null);
		void api?.set({ screen: { preset: v } as ScreenPick });
	};
	const pickKind = (k: (typeof KINDS)[number]) => {
		setAt(k === "custom" ? atNow.map(String) : null);
		if (k === "custom") return;
		void api?.set({ loc: k === "off" ? { kind: "off" } : { kind: "city", city: loc.kind === "city" ? loc.city : DEFAULT_CITY } as LocationPick });
	};
	// Enter, then focus leaving, commits once: a value the store already holds is not sent again.
	const commitSize = (d: NonNullable<Draft>) => {
		const [w, h, dpi] = d.map(Number) as [number, number, number];
		if (screen.preset === "custom" && screen.w === w && screen.h === h && screen.dpi === dpi) return;
		void api?.set({ screen: { preset: "custom", w, h, dpi } });
	};
	const commitAt = (d: NonNullable<Draft>) => {
		const p = typedPlace(d[0]!, d[1]!);
		if (loc.kind === "custom" && loc.lat === p.lat && loc.lon === p.lon) return;
		if (Number.isFinite(p.lat) && Number.isFinite(p.lon)) setAt([String(p.lat), String(p.lon)]);
		void api?.set({ loc: { kind: "custom", ...p } });
	};
	const inputs = (draft: NonNullable<Draft>, put: (d: Draft) => void, labels: readonly string[], mode: "numeric" | "decimal") =>
		draft.map((v, i) => (
			<input key={labels[i]} className="field h-7 px-2 dbg-num" value={v} inputMode={mode} aria-label={labels[i]}
				onChange={(e) => put(draft.map((x, j) => (j === i ? e.target.value : x)))} />
		));
	const sizeLabels = Object.values(SIZE_LABELS), locLabels = [LAT_LABEL, LON_LABEL];
	const unlisted = (list: readonly string[], v: string) => (list.includes(v) ? null : <option value={v}>{v}</option>);
	const cityNames = CITIES.map((c) => c.name), zoneLabels = ZONES.map((z) => z.label), zoneNow = ZONES.find((z) => z.id === dev.tz)?.label ?? dev.tz;
	return <>
		<div className="dbg-dev-a">
			<div className="cc-card">
				<div className="cc-card-row">
					<label>{SCREEN_LABEL}</label>
					<select className="field h-7 px-2" data-dev="screen" aria-label={SCREEN_LABEL} value={sizeDraft ? "custom" : screen.preset} onChange={(e) => pickScreen(e.target.value)}>
						{(["small", "this", "large", "tablet", "custom"] as const).map((p) => <option key={p} value={p}>{SCREEN_NAMES[p]}</option>)}
					</select>
				</div>
				<div className="dbg-sub" data-sub="screen">
					{sizeDraft
						? <span className="dbg-custom" {...commitOn(() => commitSize(sizeDraft))}>
							{inputs(sizeDraft, setSize, sizeLabels, "numeric").flatMap((el, i) => [i === 1 ? " × " : i === 2 ? " px " : null, el])} dpi
						</span>
						: <span className="dbg-size">{SCREEN_SIZE(sizeNow[0]!, sizeNow[1]!, sizeNow[2]!)}</span>}
				</div>
				<div className="cc-card-row">
					<label>{LANG_LABEL}</label>
					<select className="field h-7 px-2" data-dev="lang" aria-label={LANG_LABEL} value={dev.lang} onChange={(e) => void api?.set({ lang: e.target.value })}>
						{LANGUAGES.map((l) => <option key={l.tag} value={l.tag}>{l.label}</option>)}
						{unlisted(LANGUAGES.map((l) => l.tag), dev.lang)}
					</select>
				</div>
				<div className="cc-card-row">
					<label>{ZONE_LABEL}</label>
					<PlaceSearch id="dev-tz" list={ZONE_LIST} labels={zoneLabels} current={zoneNow} label={ZONE_LABEL} dev="tz"
						pick={(l) => void api?.set({ tz: ZONES.find((z) => z.label === l)!.id })} />
					<datalist id={ZONE_LIST}>
						{ZONES.map((z) => <option key={z.id} value={z.label} />)}
						{unlisted(zoneLabels, zoneNow)}
					</datalist>
				</div>
				<div className="cc-card-row">
					<span>{LOC_LABEL}</span>
					<div className="android-res">
						<div role="radiogroup" aria-label={LOC_LABEL} className="android-seg" data-dev="loc">
							{KINDS.map((k) => (
								<button key={k} type="button" role="radio" aria-checked={k === kind} className="android-seg-item" data-v={k} onClick={() => pickKind(k)}>{LOC_NAMES[k]}</button>
							))}
						</div>
					</div>
				</div>
				<div className="dbg-sub" data-sub="loc">
					{kind === "off" && <span className="dbg-loc-off">{LOC_OFF_NOTE}</span>}
					{kind === "city" && loc.kind === "city" && (
						<span className="dbg-loc-city">
							<PlaceSearch id="dev-city" list={CITY_LIST} labels={cityNames} current={loc.city} label={CITY_LABEL} dev="city"
								pick={(l) => void api?.set({ loc: { kind: "city", city: l } })} />
							<datalist id={CITY_LIST}>{CITIES.map((c) => <option key={c.name} value={c.name} />)}</datalist>
						</span>
					)}
					{atDraft && kind === "custom" && (
						<span className="dbg-loc-custom" {...commitOn(() => commitAt(atDraft))}>
							{inputs(atDraft, setAt, locLabels, "decimal").map((el, i) => <label key={locLabels[i]}>{locLabels[i]} {el}</label>)}
						</span>
					)}
				</div>
				<div className="cc-card-row">
					<span>{NET_LABEL}</span>
					<div className="android-res">
						<div role="radiogroup" aria-label={NET_SPEED_LABEL} className="android-seg" data-dev="net">
							{PRESETS.map((p) => (
								<button key={p} type="button" role="radio" aria-checked={p === dev.net} className="android-seg-item" data-v={p} onClick={() => void netApi()?.set(p)}>
									{NET_NAMES[p]}
								</button>
							))}
						</div>
					</div>
				</div>
				<div className="dbg-sub" data-sub="net"><span className="dbg-net">{NET_NOTES[dev.net]}</span></div>
				{lan && <div className="dbg-sub" data-sub="lan">{lanLine(lan)}</div>}
			</div>
			{dev.note && <p className="android-pop-note" role="status">{dev.note}</p>}
		</div>
		<div className="dbg-dev-b">
			<p className="android-pop-note">{DEVICE_KEPT}</p>
			<button type="button" className="btn btn-sm dbg-reset" onClick={() => { setSize(null); setAt(null); void api?.reset(); }}>{RESET_LABEL}</button>
		</div>
	</>;
}
