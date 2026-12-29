// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// CPUs, 4 | 8, segmented (New phone's and Settings'): a view of #cpus (hidden in Settings), which a pick sets and fires
// (pickCpus); off where #cpus offers one count or not this one.
import { pickCpus, useAndroidUi } from "../../android-ui.ts";

export function CpuSeg() {
	const cpus = useAndroidUi((s) => s.cpus);
	const offered = useAndroidUi((s) => s.cpusOffered);
	return (
		<div role="radiogroup" aria-label="CPUs" className="b-seg">
			{([4, 8] as const).map((n) => (
				<button key={n} type="button" role="radio" aria-checked={cpus === n} disabled={offered.length < 2 || !offered.includes(n)} onClick={() => pickCpus(n)}>{n}</button>
			))}
		</div>
	);
}
