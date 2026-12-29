// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The phone's name (#phone-name) at the top of This phone (ThisPhone.tsx) while a phone is on the page: the tab's
// phone's name; the saved phones are listed under This phone (PhonesDrawer.tsx).
import { useAndroidUi } from "../../android-ui.ts";

export function PhoneName() {
	const name = useAndroidUi((s) => (s.phase === "phone" ? s.tab?.name ?? null : null));
	if (name === null) return null;
	return <p id="phone-name" className="b-phone-name"><span className="phone-name-text">{name}</span></p>;
}
