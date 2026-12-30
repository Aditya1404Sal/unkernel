// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The question a pick of another Android version asks while a phone runs (#android-ask, the store's androidAsk), in
// the page's dialog: Save and switch (#android-ask-save, android.ts's: Save my phone, then the switch once saved),
// Switch (#android-ask-switch: the switch at once) and Cancel (#android-ask-cancel) or Esc, which keep the phone.
// Then Save and switch's own dialog (#android-switching, the store's switchProgress): the save's row and the row of the
// picked version's early download, each with a fill bar, and Cancel or Esc (cancelSwitch); once the phone is saved
// while the download still runs, Switch now (#android-switching-now, switchNow) beside Cancel.
import { androidUi, cancelSwitch, switchAndroid, switchNow, switchView, useAndroidUi, type SwitchRow } from "../../android-ui.ts";
import { CANCEL_LABEL, SAVE_AND_SWITCH, SWITCH_LABEL, SWITCH_NOTE, SWITCH_NOW, switchAsk, switchingNote } from "../../wasmdroid-text.ts";
import { AlertButton, AlertContent, Dialog } from "../Dialog.tsx";
import { FillLine } from "./FillLine.tsx";

export function AndroidQuestion() {
	const ask = useAndroidUi((s) => s.androidAsk);
	const close = () => androidUi.set({ androidAsk: null });
	return (
		<>
			<Dialog id="android-ask" open={!!ask} onCancel={close} labelledBy="android-ask-title" describedBy="android-ask-msg">
				{ask && (
					<AlertContent id="android-ask" icon="caution" title={switchAsk(ask)} msg={SWITCH_NOTE}
						actions={<>
							<AlertButton id="android-ask-cancel" title="Cancel (Esc)" onClick={close}>{CANCEL_LABEL}</AlertButton>
							<AlertButton id="android-ask-switch" onClick={() => { close(); switchAndroid(ask); }}>{SWITCH_LABEL}</AlertButton>
							<AlertButton id="android-ask-save" kind="primary" autoFocus>{SAVE_AND_SWITCH}</AlertButton>
						</>} />
				)}
			</Dialog>
			<AndroidSwitching />
		</>
	);
}

/** Save and switch while it runs (mockup v10.1 item 3 A). */
function AndroidSwitching() {
	const p = useAndroidUi((s) => s.switchProgress);
	const view = p && switchView(p);
	return (
		<Dialog id="android-switching" size="wide" open={!!p} onCancel={cancelSwitch} labelledBy="android-switching-title" describedBy="android-switching-msg">
			{p && view && (
				<AlertContent id="android-switching" icon="mark" title={view.title} msg={switchingNote(p.to)}
					actions={<>
						<AlertButton id="android-switching-cancel" title="Cancel (Esc)" autoFocus onClick={cancelSwitch}>{CANCEL_LABEL}</AlertButton>
						{view.now && <AlertButton id="android-switching-now" kind="primary" onClick={switchNow}>{SWITCH_NOW}</AlertButton>}
					</>}>
					<div className="android-switch-rows">
						<Row id="android-switching-save" row={view.save} />
						<Row id="android-switching-get" row={view.get} />
					</div>
				</AlertContent>
			)}
		</Dialog>
	);
}

/** A row: its words and figure over its bar (a progressbar named by its words); a done row's bar is full green, one that did not run is empty. */
function Row({ id, row }: { id: string; row: SwitchRow }) {
	return (
		<div id={id} className="android-switch-row" data-done={row.bar?.done || undefined}>
			<div className="android-switch-line"><span>{row.name}</span><span className="android-switch-fig">{row.fig}</span></div>
			<div className="android-switch-bar">{row.bar && <FillLine pct={row.bar.value === null ? null : row.bar.value * 100} done={row.bar.done} label={row.name} />}</div>
		</div>
	);
}
