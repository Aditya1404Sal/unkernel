// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Debug panel's Device tab: the Network row (Fast, 4G, 3G, Slow, Offline) with its note, and the line that says what a
// saved phone keeps. The pick goes through the page's network session (netApi).
import { netApi, phoneDebugOf, useAndroidUi, type NetPreset } from "../../android-ui.ts";
import { DEVICE_KEPT, NET_LABEL, NET_NAMES, NET_NOTES, NET_SPEED_LABEL } from "../../wasmdroid-text.ts";

const PRESETS: readonly NetPreset[] = ["fast", "4g", "3g", "slow", "offline"];

export function DevicePane() {
	const net = useAndroidUi((s) => phoneDebugOf(s).device.net);
	const note = useAndroidUi((s) => phoneDebugOf(s).device.note);
	return <>
		<div className="dbg-dev-a">
			<div className="cc-card">
				<div className="cc-card-row">
					<span>{NET_LABEL}</span>
					<div className="android-res">
						<div role="radiogroup" aria-label={NET_SPEED_LABEL} className="android-seg" data-dev="net">
							{PRESETS.map((p) => (
								<button key={p} type="button" role="radio" aria-checked={p === net} className="android-seg-item" data-v={p} onClick={() => void netApi()?.set(p)}>
									{NET_NAMES[p]}
								</button>
							))}
						</div>
					</div>
				</div>
				<div className="dbg-sub" data-sub="net"><span className="dbg-net">{NET_NOTES[net]}</span></div>
			</div>
			{note && <p className="android-pop-note" role="status">{note}</p>}
		</div>
		<div className="dbg-dev-b">
			<p className="android-pop-note">{DEVICE_KEPT}</p>
		</div>
	</>;
}
