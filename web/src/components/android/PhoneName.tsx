// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The phone's name label (#phone-name), centred in the stage's top edge while a phone is on the page (android.css gives
// the stage's top padding its room), or left of the AI's badge when the badge stands beside it (AgentBadge.tsx): the
// tab's phone's name with a chevron, which opens or closes the saved-phones drawer (PhonesDrawer.tsx); Esc on it closes
// the drawer. Full screen hides it.
import type { KeyboardEvent } from "react";
import { phonesShown, uiPhonesOpen, useAndroidUi } from "../../android-ui.ts";
import { PHONE_NAME_TIP } from "../../wasmdroid-text.ts";
import { ChevronIcon } from "../icons.tsx";

export function PhoneName() {
	const name = useAndroidUi((s) => (s.phase === "phone" ? s.tab?.name ?? null : null));
	const open = useAndroidUi(phonesShown);
	if (name === null) return null;
	const key = (e: KeyboardEvent) => {
		if (e.key !== "Escape" || !open) return;
		e.preventDefault();
		uiPhonesOpen(false);
	};
	return (
		<button id="phone-name" type="button" data-help={PHONE_NAME_TIP} aria-expanded={open} aria-controls="phones-drawer" onKeyDown={key} onClick={() => uiPhonesOpen(!open)}>
			<span className="phone-name-text">{name}</span><ChevronIcon size={14} />
		</button>
	);
}
