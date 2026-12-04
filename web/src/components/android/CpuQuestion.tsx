// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The question a change of the CPUs selector asks (android-cpus.ts, through android-ui.ts askCpus), in unkernel.dev's
// alert (Dialog.tsx Alert, #cpu-ask: its text #cpu-ask-msg, its buttons #cpu-ask-ok and #cpu-ask-cancel): Restart
// reloads Android at that count, Cancel or Esc keeps the count it runs.
import { answerCpus, useAndroidUi } from "../../android-ui.ts";
import { Alert } from "../Dialog.tsx";

export function CpuQuestion() {
	const ask = useAndroidUi((s) => s.cpuAsk);
	return (
		<Alert id="cpu-ask" open={!!ask} title={`Restart Android with ${ask?.n ?? ""} CPUs?`} msg={ask?.text} ok="Restart" cancel="Cancel"
			onAnswer={answerCpus} />
	);
}
