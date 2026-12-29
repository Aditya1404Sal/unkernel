// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Internet panel (SidePanel.tsx): the relay the phone's internet goes through (RelayRow.tsx), then the line that
// opens the relay guide (#net-guide, RelaySheet.tsx, whose Close gives the focus back to it); a local build has its
// relay's note only.
import { openRelayGuide, relayUseOf, useAndroidUi } from "../../android-ui.ts";
import { LOCAL_RUN } from "../../wasmdroid.ts";
import { RELAY_CAUTIOUS, RELAY_HOWTO_LINK } from "../../wasmdroid-text.ts";
import { openedBy } from "./sheet-focus.ts";
import { RelayRow } from "./RelayRow.tsx";

export function NetPanel() {
	const own = useAndroidUi((s) => relayUseOf(s).kind === "own");
	return (
		<div className="cc-settings">
			<RelayRow />
			{!LOCAL_RUN && (
				<p className="relay-small">
					<button id="net-guide" type="button" className="android-sheet-link" onClick={(e) => { openedBy(e.currentTarget); openRelayGuide(); }}>{own ? RELAY_HOWTO_LINK : RELAY_CAUTIOUS}</button>
				</p>
			)}
		</div>
	);
}
