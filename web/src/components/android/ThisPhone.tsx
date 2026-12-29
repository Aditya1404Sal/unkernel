// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// This phone (the Phones panel while Android runs): its card (name, facts, save state, Save, Download, Share), the cards
// those open, Full screen, Restart, then Advanced; every id android.ts takes stays. NewTabFoot: the panel's foot.
import type { ReactNode } from "react";
import { androidUi, reloadWith, saveLabel, useAndroidUi } from "../../android-ui.ts";
import { uptimeText } from "../../android-view.ts";
import { tabSavedAt } from "../../phones-drawer.ts";
import { newTabHref } from "../../tab-phone.ts";
import { LOCAL_RUN, MEMORY_OVERRIDE } from "../../wasmdroid.ts";
import {
	CANCEL_LABEL, DELETE_DOWNLOAD_LABEL, DELETE_LABEL, DOWNLOAD_LABEL, DOWNLOAD_TIP, FULL_SCREEN_LABEL, NEW_TAB_NOTE, NEW_TAB_PHONE, NO_STORAGE, RESTART_LABEL, RUNNING_ENDED,
	RUNNING_STARTING, SAVE_LABEL, SAVE_PHONE_LABEL, SAVE_PHONE_TIP, SHARE_BETA_HINT, SHARE_BETA_LABEL, SHARE_LABEL, SHARE_TIP, THIS_FACTS, THIS_PHONE, TURN_OFF_LABEL, TURN_OFF_NOTE, canDelete,
	deleteAsk, deleteDownloadNote, restartNote, savedAgo, thisAndroid, thisSetup,
} from "../../wasmdroid-text.ts";
import { CameraIcon, ChevronIcon, DiskIcon, DownloadIcon, FullscreenIcon, PowerIcon, RebootIcon, ShareIcon, SlidersIcon, StopIcon, TrashIcon } from "../icons.tsx";
import { PhoneName } from "./PhoneName.tsx";
import { SaveCard, SaveNameCard } from "./SaveCards.tsx";
import { ShareCard } from "./ShareCards.tsx";
import { StarLabel, Starfield } from "./Starfield.tsx";
import { useEachSecond } from "./StatusBar.tsx";

/** What a Save waits for (the status line save's "waits: <what> (...)"), else null. */
const saveWaits = (line: string | undefined) => /^waits: (.*?) \(the status line /.exec(line ?? "")?.[1] ?? null;
const full = () => void (document.fullscreenElement ? document.exitFullscreen() : document.getElementById("left")?.requestFullscreen())?.catch(() => {});

export function ThisPhone() {
	const canSave = useAndroidUi((s) => s.canSave);
	const saving = useAndroidUi((s) => s.saving);
	const naming = useAndroidUi((s) => s.saveName !== null);
	const saveProgress = useAndroidUi((s) => s.saveProgress);
	const save = saveLabel(saving, saveProgress);
	const ended = useAndroidUi((s) => s.ended);
	const note = useAndroidUi((s) => restartNote(!!s.savedPhone || !!s.unreadableSave));
	const noStorage = useAndroidUi((s) => s.noStorage);
	const confirm = useAndroidUi((s) => s.confirmDelete === "settings");
	return (
		<>
			<section className="b-card b-this" aria-label={THIS_PHONE}>
				<PhoneName />
				<Facts />
				<div className="b-row3" hidden={!canSave}>
					<button id="row-save" type="button" className="b-btn primary" aria-label={SAVE_PHONE_LABEL} data-help={SAVE_PHONE_TIP}
						disabled={ended} aria-disabled={saving || undefined} aria-busy={saving || undefined} aria-expanded={naming}>
						{saving && <Starfield value={saveProgress} />}<DiskIcon size={14} />{save ? <StarLabel label={save} /> : SAVE_LABEL}</button>
					<button id="row-download" type="button" className="b-btn" data-help={DOWNLOAD_TIP} disabled={ended} aria-busy={saving || undefined}><DownloadIcon size={14} />{DOWNLOAD_LABEL}</button>
					{!LOCAL_RUN && (
						<button id="row-share" type="button" className="b-btn" data-help={`${SHARE_BETA_HINT} ${SHARE_TIP}`} aria-description={SHARE_BETA_HINT}
							disabled={ended}><ShareIcon size={14} /><span className="cc-tile-name">{SHARE_LABEL}<span className="cc-beta" aria-hidden="true">{SHARE_BETA_LABEL}</span></span></button>
					)}
				</div>
			</section>
			<SaveNameCard />
			<ShareCard />
			<SaveCard />
			<div className="b-links">
				<button id="row-full" type="button" className="b-link" onClick={full}><FullscreenIcon on={!!document.fullscreenElement} size={14} />{FULL_SCREEN_LABEL}</button>
				<button id="restart" type="button" className="b-link" title={note} onClick={() => androidUi.set({ restartAsk: {} })}><RebootIcon size={14} />{RESTART_LABEL}</button>
				<p className="b-note">{note}</p>
			</div>
			<p className="b-note cc-nostore" role="status" hidden={!noStorage || confirm}>{NO_STORAGE}</p>
			<Advanced />
		</>
	);
}

/** The card's facts (each second: the uptime, the save's age), then the save state with its LED. */
function Facts() {
	const phone = useAndroidUi((s) => s.phase === "phone");
	const android = useAndroidUi((s) => s.android);
	const kind = useAndroidUi((s) => s.kind);
	const cpus = useAndroidUi((s) => s.cpus);
	const ran = useAndroidUi((s) => s.ran);
	const res = useAndroidUi((s) => s.res);
	const theme = useAndroidUi((s) => s.theme);
	const ended = useAndroidUi((s) => s.ended);
	const since = useAndroidUi((s) => s.runningSince);
	const savedAt = useAndroidUi(tabSavedAt);
	useEachSecond(phone);
	const running = ended ? RUNNING_ENDED : since === null ? RUNNING_STARTING : uptimeText(performance.now() - since);
	return (
		<>
			<dl className="b-kv">
				<dt>{THIS_FACTS.android}</dt><dd>{thisAndroid(android, kind)}</dd>
				<dt>{THIS_FACTS.setup}</dt><dd>{thisSetup(cpus, ran ?? res, theme)}</dd>
				<dt>{THIS_FACTS.running}</dt><dd>{running}</dd>
			</dl>
			<p className="b-saved b-mono"><i className={`b-led${savedAt === null ? "" : " ok"}`} aria-hidden="true" />{savedAgo(Date.now(), savedAt)}</p>
		</>
	);
}

/** The panel's foot while Android runs: a phone of this tab's chosen version, size and kind in a new tab. */
export function NewTabFoot({ hidden }: { hidden: boolean }) {
	const android = useAndroidUi((s) => s.android);
	const res = useAndroidUi((s) => s.res);
	const kind = useAndroidUi((s) => s.kind);
	return (
		<div className="b-panel-foot" hidden={hidden}>
			<a id="new-tab-phone" className="b-btn small" href={newTabHref(location.pathname, android, { res, variant: kind, memoryMiB: MEMORY_OVERRIDE })} target="_blank" rel="noopener">{NEW_TAB_PHONE}</a>
			<p className="b-note">{NEW_TAB_NOTE}</p>
		</div>
	);
}

/** Advanced: its toggle, then its rows (hidden while closed, never unmounted: android.ts wires them at the machine's start). */
function Advanced() {
	const advanced = useAndroidUi((s) => s.advanced);
	const kept = useAndroidUi((s) => s.kept);
	const confirm = useAndroidUi((s) => s.confirmDelete === "settings");
	const noStorage = useAndroidUi((s) => s.noStorage);
	const waits = useAndroidUi((s) => saveWaits(s.status.save));
	return (
		<>
			<button id="advanced" type="button" className="cc-link-tile" aria-expanded={advanced} aria-controls="android-advanced"
				onClick={() => androidUi.set((s) => ({ advanced: !s.advanced }))}>
				<SlidersIcon size={16} /><span>Advanced</span><ChevronIcon size={11} className="cc-link-chev" />
			</button>
			<div id="android-advanced" hidden={!advanced} className="cc-advanced">
				<AdvancedRow id="save" icon={<CameraIcon size={16} />} name="Save snapshot" hidden
					note={waits ? `Waits until Android's look is in place: ${waits}` : "Downloads the machine as three files (about 300 MB) and ends this session"} />
				<AdvancedRow id="sync" icon={<DiskIcon size={16} />} name="Sync disk" note="Writes what Android changed to its disk in this browser now" />
				<AdvancedRow id="stop" icon={<StopIcon size={16} />} name="Stop" note="Stops Android at once; reload the page to start it again" />
				{canDelete(kept) && (confirm ? (
					<div className="cc-adv-ask">
						<p className="android-pop-note" role="status">{noStorage ? NO_STORAGE : deleteAsk(kept!.bytes)}</p>
						<span className="flex gap-2">
							{!noStorage && <button id="delete-download-yes" type="button" className="btn btn-sm" onClick={() => reloadWith("delete-download")}>{DELETE_LABEL}</button>}
							<button id="delete-download-no" type="button" className="btn btn-sm" onClick={() => androidUi.set({ confirmDelete: null, noStorage: false })}>{CANCEL_LABEL}</button>
						</span>
					</div>
				) : (
					<AdvancedRow id="delete-download" icon={<TrashIcon size={16} />} name={DELETE_DOWNLOAD_LABEL} note={deleteDownloadNote(kept!.bytes)} danger
						onClick={() => androidUi.set({ confirmDelete: "settings", noStorage: false })} />
				))}
				<AdvancedRow id="row-off" icon={<PowerIcon size={16} />} name={TURN_OFF_LABEL} note={TURN_OFF_NOTE} />
			</div>
		</>
	);
}

/** One of Advanced's actions: the button (its name `name`, what it does as its description) with its icon and note. */
function AdvancedRow({ id, icon, name, note, danger, hidden, onClick }: {
	id: string; icon: ReactNode; name: string; note: string; danger?: boolean; hidden?: boolean; onClick?: () => void;
}) {
	const noteId = id + "-note";
	return (
		<button id={id} type="button" className="cc-adv-row" data-danger={danger || undefined} hidden={hidden} aria-label={name} aria-describedby={noteId} onClick={onClick}>
			<span className="cc-adv-icon">{icon}</span>
			<span className="cc-adv-text"><span className="cc-adv-name">{name}</span><span id={noteId} className="cc-adv-note">{note}</span></span>
		</button>
	);
}
