// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The wordmark: the mascot at the word's size, then "wasm" and "droid" in Jersey 10 (bench.css .wm): 28 px in the top
// bar, 84 px where it is large, 20 px in the phone layout.
import MASCOT_URL from "../../assets/wasmdroid-mascot.svg?url";

export function Wordmark({ size }: { size: 20 | 28 | 84 }) {
	return (
		<span className="wm" data-size={size}>
			<img src={MASCOT_URL} width={size} height={size} alt="" />
			<span className="wm-wasm">wasm</span><span className="wm-droid">droid</span>
		</span>
	);
}
