// SPDX-License-Identifier: MIT
// CI probe: keeps libuv's thread pool busy for a few seconds.
import { pbkdf2 } from "node:crypto";
for (let i = 0; i < 8; i++) pbkdf2("x", "y", 20000000, 32, "sha256", () => {});
