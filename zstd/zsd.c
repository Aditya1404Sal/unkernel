// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Aditya Salunkhe
//
// The exports of the wasm zstd decoder (zstd/build.sh wasm) for
// js/core/zstd.ts: one-shot frames, each with an optional raw-content
// prefix. No libc is linked, so the module imports nothing: the DCtx is a
// static workspace, malloc serves one arena that zs_decompress empties on
// entry (the only allocation is the prefix's DDict, which lives for one
// frame), and the caller's buffers come from zs_alloc above __heap_base.
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#define ZSTD_STATIC_LINKING_ONLY
#include "zstd.h"
#include "decompress/zstd_decompress_internal.h"

#define EXPORT(name) __attribute__((export_name(#name)))

static unsigned char arena[64 << 10] __attribute__((aligned(16)));
static size_t arenaUsed;

static void *arenaAlloc(size_t n) {
	size_t at = (arenaUsed + 15) & ~(size_t)15;
	if (at > sizeof arena || n > sizeof arena - at) return NULL;
	arenaUsed = at + n;
	return arena + at;
}

void *malloc(size_t n) { return arenaAlloc(n); }

void *calloc(size_t count, size_t size) {
	if (size && count > SIZE_MAX / size) return NULL;
	void *p = arenaAlloc(count * size);
	if (p) memset(p, 0, count * size);
	return p;
}

void free(void *p) { (void)p; }

static unsigned char dctxSpace[sizeof(ZSTD_DCtx)] __attribute__((aligned(16)));
static ZSTD_DCtx *dctx;

extern unsigned char __heap_base;
static uintptr_t top;

// Empties the bump allocator: what zs_alloc gave before may be given again.
EXPORT(zs_reset) void zs_reset(void) { top = (uintptr_t)&__heap_base; }

// n bytes, 16-aligned, growing memory as needed; 0 when memory cannot grow.
EXPORT(zs_alloc) void *zs_alloc(size_t n) {
	if (!top) zs_reset();
	if (top > UINTPTR_MAX - 15) return NULL;
	uintptr_t at = (top + 15) & ~(uintptr_t)15;
	if (n > UINTPTR_MAX - at) return NULL;
	uintptr_t end = at + n;
	size_t pages = end / 65536 + (end % 65536 != 0), have = __builtin_wasm_memory_size(0);
	if (pages > have && __builtin_wasm_memory_grow(0, pages - have) == (size_t)-1) return NULL;
	top = end;
	return (void *)at;
}

// ZSTD_decompressDCtx with src's frames into dst, the bytes written or an error code.
EXPORT(zs_decompress) size_t zs_decompress(void *dst, size_t dstCapacity, const void *src, size_t srcSize,
                                           const void *prefix, size_t prefixSize) {
	if (!dctx && !(dctx = ZSTD_initStaticDCtx(dctxSpace, sizeof dctxSpace))) return ERROR(memory_allocation);
	// Drop the last call's prefix, whose DDict is in the arena, before the arena is reused.
	size_t r = ZSTD_DCtx_reset(dctx, ZSTD_reset_session_and_parameters);
	if (ZSTD_isError(r)) return r;
	arenaUsed = 0;
	if (prefixSize) {
		r = ZSTD_DCtx_refPrefix(dctx, prefix, prefixSize);
		if (ZSTD_isError(r)) return r;
	}
	return ZSTD_decompressDCtx(dctx, dst, dstCapacity, src, srcSize);
}

EXPORT(zs_is_error) unsigned zs_is_error(size_t code) { return ZSTD_isError(code); }
EXPORT(zs_error_name) const char *zs_error_name(size_t code) { return ZSTD_getErrorName(code); }
