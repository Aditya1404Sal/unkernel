// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The drop targets over the stage (Stage.tsx, bench.css .b-drops) while a file drag is over the page (the store's
// `drop`, set by android-apk.ts's drag through uiDrop): "Install the app" and "Add to Download" for one app file, else
// "Add to Download" alone (android-drop.ts dropTargetsOf, dragTargets); the one under the pointer is drawn solid. Each is
// named by its data-drop, which android.ts reads at a drag and a drop (targetAt); android-apk.ts handles both on the
// document, so no target has a handler of its own. A drop between them gets today's default (routeDrop).
import { useAndroidUi } from "../../android-ui.ts";
import { DROP_TARGETS } from "../../wasmdroid-text.ts";
import { DownloadIcon, PlusIcon } from "../icons.tsx";

export function DropTargets() {
	const drop = useAndroidUi((s) => s.drop);
	if (!drop) return null;
	return (
		<div className="b-drops" aria-hidden="true">
			{drop.targets.map((t) => (
				<div key={t} className="b-drop" data-drop={t} data-at={drop.at === t || undefined}>
					{t === "install" ? <PlusIcon size={26} stroke={1.6} /> : <DownloadIcon size={26} stroke={1.6} />}
					<b>{DROP_TARGETS[t]}</b>
				</div>
			))}
		</div>
	);
}
