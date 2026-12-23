// SPDX-License-Identifier: MIT
// CI probe: times each WebCrypto call (call to settle) and idle event-loop turns; one summary line at exit.
const s = globalThis.crypto.subtle;
const calls = [];
for (const k of ["sign", "verify", "digest", "deriveBits", "deriveKey", "importKey", "exportKey", "generateKey", "encrypt", "decrypt"]) {
	const f = s[k]?.bind(s);
	if (!f) continue;
	Object.defineProperty(s, k, { configurable: true, value: async (...a) => { const t = performance.now(); try { return await f(...a); } finally { calls.push([k, performance.now() - t]); } } });
}
const turns = [];
let last = performance.now(), n = 0;
const tick = () => { const now = performance.now(); turns.push(now - last); last = now; if (++n < 20000) setImmediate(tick).unref?.(); };
setImmediate(tick).unref?.();
const q = (a, p) => (a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(3) : "-");
process.on("exit", () => {
	const d = calls.map((c) => c[1]).sort((x, y) => x - y), t = turns.slice(1).sort((x, y) => x - y);
	const by = {};
	for (const [k, ms] of calls) (by[k] ??= []).push(ms);
	const ks = Object.entries(by).map(([k, a]) => { a.sort((x, y) => x - y); return `${k} n=${a.length} p50=${q(a, 0.5)} max=${q(a, 1)}`; }).join("; ");
	console.log(`PROBE pid=${process.pid} subtle n=${d.length} p50=${q(d, 0.5)} p90=${q(d, 0.9)} p99=${q(d, 0.99)} max=${q(d, 1)} ms | turn p50=${q(t, 0.5)} p99=${q(t, 0.99)} ms | ${ks}`);
});
