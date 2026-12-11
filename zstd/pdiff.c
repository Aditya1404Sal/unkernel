// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Aditya Salunkhe
//
// pdiff: the pages of a snapshot set as batches of zstd frames, the body of
// a kwpset file (js/core/kwpset.ts; .agents/js.md, "Snapshot sets").
//
//   pdiff OLD.raw|- NEW.raw OUT [-T threads]
//
// NEW.raw is the set's pages (4 KiB each), OLD.raw the pages of the set a
// switch diff starts from, `-` none (a full set). The new pages are cut
// into batches of 1024; each is one zstd frame (level 19, content checksum
// on) whose raw-content prefix is its reference pages: for each new page,
// the page that shares the most content-defined anchors with it (a 16-byte
// rolling hash kept at 1 offset in 32; an anchor in more than 64 pages
// says nothing), among the old pages and the new pages of earlier batches.
// So a decoder needs one batch, its refs and random page reads.
//
// OUT: "PDIF0\0\0\0", u32 pageSize, batchPages, oldPages, newPages,
// nBatches, flags (bit 0: self refs), little-endian; then per batch: varint
// nrefs, varint gaps of the ascending ref ids (the first absolute; id r <
// oldPages is old page r, else new page r - oldPages), varint frameSize,
// the frame. The bytes do not depend on -T (default 6). A stats line (JSON)
// goes to stdout.
#define _GNU_SOURCE
#include <fcntl.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
#define ZSTD_STATIC_LINKING_ONLY
#include "zstd.h"

#define PAGE 4096
#define BATCH 1024 /* pages per batch (B) */
#define WIN 16     /* anchor window (W) */
#define MBITS 5    /* an anchor every 2^MBITS offsets on average */
#define CAP 64     /* anchors in more pages than this are skipped */
#define LEVEL 19
#define MAXA 256 /* anchors per page at most */
#define MAX_THREADS 64

typedef struct { uint64_t h; uint32_t id; } Ent;

static const uint8_t *g_old, *g_new;
static uint32_t g_no, g_nn, g_nb, g_threads = 6;
static Ent *g_ent;
static size_t g_nent;
static uint32_t *g_ref; /* one ref per new page, UINT32_MAX = none */

static const uint8_t *page_of(uint32_t id) { return id < g_no ? g_old + (size_t)id * PAGE : g_new + (size_t)(id - g_no) * PAGE; }

static void *xmalloc(size_t n) {
	void *p = malloc(n ? n : 1);
	if (!p) { fprintf(stderr, "pdiff: out of memory (%zu bytes)\n", n); exit(1); }
	return p;
}

static int u64_cmp(const void *a, const void *b) { uint64_t x = *(const uint64_t *)a, y = *(const uint64_t *)b; return x < y ? -1 : x > y; }

/* A page's sketch: a W-byte polynomial hash rolled over every offset, kept
 * where its mixed value has the top MBITS bits zero (so shifted content
 * gives the same anchors), constant windows skipped; sorted, deduplicated. */
static int sketch(const uint8_t *p, uint64_t *out) {
	const uint64_t P = 0x100000001B3ull;
	uint64_t PW = 1, h = 0;
	int n = 0, run = 0;
	for (int i = 0; i < WIN; i++) PW *= P;
	for (int i = 0; i < PAGE; i++) {
		h = h * P + (uint64_t)p[i] + 1;
		if (i >= WIN) h -= ((uint64_t)p[i - WIN] + 1) * PW;
		run = (i && p[i] == p[i - 1]) ? run + 1 : 0;
		if (i < WIN - 1 || run >= WIN - 1) continue;
		uint64_t m = h * 0x9E3779B97F4A7C15ull;
		if ((m >> (64 - MBITS)) == 0) {
			out[n++] = m ^ (m >> 29);
			if (n == MAXA) break;
		}
	}
	qsort(out, n, sizeof(uint64_t), u64_cmp);
	int m = 0;
	for (int i = 0; i < n; i++) if (!m || out[m - 1] != out[i]) out[m++] = out[i];
	return m;
}

static int ent_cmp(const void *a, const void *b) {
	const Ent *x = a, *y = b;
	if (x->h != y->h) return x->h < y->h ? -1 : 1;
	return x->id < y->id ? -1 : x->id > y->id;
}

static size_t lower_bound(uint64_t h) {
	size_t lo = 0, hi = g_nent;
	while (lo < hi) { size_t m = (lo + hi) / 2; if (g_ent[m].h < h) lo = m + 1; else hi = m; }
	return lo;
}

/* Work is handed out by batch: a batch's refs and frame depend only on
 * the batch, so the output is the same for any thread count. */
static uint32_t g_next;
static pthread_mutex_t g_mu = PTHREAD_MUTEX_INITIALIZER;

static uint32_t next_batch(void) {
	pthread_mutex_lock(&g_mu);
	uint32_t b = g_next++;
	pthread_mutex_unlock(&g_mu);
	return b;
}

/* ---- per new page, the page sharing the most anchors (one vote each) ---- */
typedef struct { uint32_t id, votes; } Vote;
static int vote_cmp_id(const void *a, const void *b) { const Vote *x = a, *y = b; return x->id < y->id ? -1 : x->id > y->id; }

static void *select_worker(void *arg) {
	(void)arg;
	Vote *v = xmalloc(sizeof(Vote) * MAXA * (CAP + 1));
	uint64_t hs[MAXA];
	for (uint32_t bi; (bi = next_batch()) < g_nb;) {
		uint32_t first = bi * BATCH, end = g_nn - first < BATCH ? g_nn : first + BATCH;
		uint32_t prev = UINT32_MAX; /* the previous page's ref: ties go to the page after it */
		for (uint32_t i = first; i < end; i++) {
			size_t nv = 0;
			int ns = sketch(g_new + (size_t)i * PAGE, hs);
			for (int b = 0; b < ns; b++) {
				size_t s = lower_bound(hs[b]), e = s;
				uint32_t distinct = 0, last = UINT32_MAX;
				while (e < g_nent && g_ent[e].h == hs[b]) { if (g_ent[e].id != last) { distinct++; last = g_ent[e].id; } e++; }
				if (distinct == 0 || distinct > CAP) continue;
				last = UINT32_MAX;
				for (size_t k = s; k < e; k++) {
					uint32_t id = g_ent[k].id;
					if (id == last) continue;
					last = id;
					if (id >= g_no && (id - g_no) / BATCH >= bi) continue; /* self refs: earlier batches only */
					v[nv].id = id; v[nv].votes = 1; nv++;
				}
			}
			qsort(v, nv, sizeof(Vote), vote_cmp_id);
			size_t m = 0;
			for (size_t k = 0; k < nv; k++) {
				if (m && v[m - 1].id == v[k].id) v[m - 1].votes++;
				else v[m++] = v[k];
			}
			size_t best = SIZE_MAX;
			for (size_t c = 0; c < m; c++)
				if (best == SIZE_MAX || v[c].votes > v[best].votes ||
				    (v[c].votes == v[best].votes && prev != UINT32_MAX && v[c].id == prev + 1)) best = c;
			g_ref[i] = best == SIZE_MAX ? UINT32_MAX : v[best].id;
			prev = g_ref[i];
		}
	}
	free(v);
	return NULL;
}

/* ---- per batch: its refs as the prefix, one frame, checked by a decode ---- */
typedef struct { uint8_t *rec; size_t recSize, frameSize; uint32_t nrefs; } Batch;
static Batch *g_batch;

static int u32_cmp(const void *a, const void *b) { uint32_t x = *(const uint32_t *)a, y = *(const uint32_t *)b; return x < y ? -1 : x > y; }

static size_t put_varint(uint8_t *o, uint64_t v) { size_t n = 0; while (v >= 0x80) { o[n++] = (uint8_t)(v | 0x80); v >>= 7; } o[n++] = (uint8_t)v; return n; }

static unsigned ceil_log2(size_t v) { unsigned l = 0; while (((size_t)1 << l) < v) l++; return l; }

static void zcheck(size_t r, uint32_t bi, const char *what) {
	if (ZSTD_isError(r)) { fprintf(stderr, "pdiff: batch %u: %s: %s\n", bi, what, ZSTD_getErrorName(r)); exit(1); }
}

static void *compress_worker(void *arg) {
	(void)arg;
	ZSTD_CCtx *cc = ZSTD_createCCtx();
	ZSTD_DCtx *dc = ZSTD_createDCtx();
	if (!cc || !dc) { fprintf(stderr, "pdiff: out of memory\n"); exit(1); }
	uint32_t *refs = xmalloc(sizeof(uint32_t) * BATCH);
	uint8_t *prefix = xmalloc((size_t)BATCH * PAGE);
	uint8_t *check = xmalloc((size_t)BATCH * PAGE);
	size_t cap = ZSTD_compressBound((size_t)BATCH * PAGE);
	uint8_t *frame = xmalloc(cap);
	for (uint32_t bi; (bi = next_batch()) < g_nb;) {
		uint32_t first = bi * BATCH, n = g_nn - first < BATCH ? g_nn - first : BATCH;
		size_t nr = 0;
		for (uint32_t i = first; i < first + n; i++) if (g_ref[i] != UINT32_MAX) refs[nr++] = g_ref[i];
		qsort(refs, nr, sizeof(uint32_t), u32_cmp);
		size_t m = 0;
		for (size_t k = 0; k < nr; k++) if (!m || refs[m - 1] != refs[k]) refs[m++] = refs[k];
		nr = m;
		for (size_t k = 0; k < nr; k++) memcpy(prefix + k * PAGE, page_of(refs[k]), PAGE);
		const uint8_t *src = g_new + (size_t)first * PAGE;
		size_t srcSize = (size_t)n * PAGE, pSize = nr * PAGE;
		unsigned wl = ceil_log2(pSize + srcSize);
		if (wl < 10) wl = 10;
		zcheck(ZSTD_CCtx_reset(cc, ZSTD_reset_session_and_parameters), bi, "reset");
		zcheck(ZSTD_CCtx_setParameter(cc, ZSTD_c_compressionLevel, LEVEL), bi, "level");
		zcheck(ZSTD_CCtx_setParameter(cc, ZSTD_c_checksumFlag, 1), bi, "checksum");
		zcheck(ZSTD_CCtx_setParameter(cc, ZSTD_c_windowLog, (int)wl), bi, "windowLog");
		if (pSize) zcheck(ZSTD_CCtx_refPrefix(cc, prefix, pSize), bi, "prefix");
		size_t fs = ZSTD_compress2(cc, frame, cap, src, srcSize);
		zcheck(fs, bi, "compress");
		zcheck(ZSTD_DCtx_reset(dc, ZSTD_reset_session_and_parameters), bi, "reset");
		if (pSize) zcheck(ZSTD_DCtx_refPrefix(dc, prefix, pSize), bi, "prefix");
		size_t ds = ZSTD_decompressDCtx(dc, check, (size_t)BATCH * PAGE, frame, fs);
		if (ZSTD_isError(ds) || ds != srcSize || memcmp(check, src, srcSize)) { fprintf(stderr, "pdiff: batch %u: the round trip failed\n", bi); exit(1); }
		uint8_t *rec = xmalloc(10 + nr * 5 + 10 + fs);
		size_t o = put_varint(rec, nr);
		for (size_t k = 0; k < nr; k++) o += put_varint(rec + o, k ? refs[k] - refs[k - 1] : refs[k]);
		o += put_varint(rec + o, fs);
		memcpy(rec + o, frame, fs);
		g_batch[bi] = (Batch){ rec, o + fs, fs, (uint32_t)nr };
	}
	ZSTD_freeCCtx(cc); ZSTD_freeDCtx(dc); free(refs); free(prefix); free(check); free(frame);
	return NULL;
}

/* A file of whole pages, mapped (NULL when empty); `-` is none. */
static const uint8_t *map_pages(const char *path, uint32_t *pages) {
	*pages = 0;
	if (!strcmp(path, "-")) return NULL;
	int fd = open(path, O_RDONLY);
	struct stat st;
	if (fd < 0 || fstat(fd, &st)) { perror(path); exit(1); }
	if (st.st_size % PAGE || (uint64_t)st.st_size / PAGE >= UINT32_MAX / 2) { fprintf(stderr, "pdiff: %s: %lld bytes, not whole 4 KiB pages (or too many)\n", path, (long long)st.st_size); exit(1); }
	*pages = (uint32_t)(st.st_size / PAGE);
	void *p = NULL;
	if (st.st_size) {
		p = mmap(NULL, st.st_size, PROT_READ, MAP_PRIVATE, fd, 0);
		if (p == MAP_FAILED) { perror(path); exit(1); }
	}
	close(fd);
	return p;
}

static void run(uint32_t threads, void *(*fn)(void *)) {
	pthread_t th[MAX_THREADS];
	g_next = 0;
	for (uint32_t t = 0; t < threads; t++)
		if (pthread_create(&th[t], NULL, fn, NULL)) { fprintf(stderr, "pdiff: no thread\n"); exit(1); }
	for (uint32_t t = 0; t < threads; t++) pthread_join(th[t], NULL);
}

int main(int argc, char **argv) {
	if (argc != 4 && !(argc == 6 && !strcmp(argv[4], "-T"))) { fprintf(stderr, "usage: pdiff OLD.raw|- NEW.raw OUT [-T threads]\n"); return 2; }
	if (argc == 6) {
		char *end;
		long t = strtol(argv[5], &end, 10);
		if (*end || t < 1 || t > MAX_THREADS) { fprintf(stderr, "pdiff: -T takes 1 to %d\n", MAX_THREADS); return 2; }
		g_threads = (uint32_t)t;
	}
	g_old = map_pages(argv[1], &g_no);
	g_new = map_pages(argv[2], &g_nn);
	g_nb = (g_nn + BATCH - 1) / BATCH;

	/* The anchor index: every old page and every new page (self refs). */
	uint32_t nidx = g_no + g_nn;
	g_ent = xmalloc(sizeof(Ent) * (size_t)nidx * MAXA);
	for (uint32_t id = 0; id < nidx; id++) {
		uint64_t hs[MAXA];
		int ns = sketch(page_of(id), hs);
		for (int b = 0; b < ns; b++) g_ent[g_nent++] = (Ent){ hs[b], id };
	}
	qsort(g_ent, g_nent, sizeof(Ent), ent_cmp);

	g_ref = xmalloc(sizeof(uint32_t) * (size_t)g_nn);
	run(g_threads, select_worker);
	free(g_ent);
	g_batch = calloc(g_nb ? g_nb : 1, sizeof(Batch));
	if (!g_batch) { fprintf(stderr, "pdiff: out of memory\n"); return 1; }
	run(g_threads, compress_worker);

	FILE *f = fopen(argv[3], "wb");
	if (!f) { perror(argv[3]); return 1; }
	uint8_t hdr[32] = "PDIF0\0\0\0";
	uint32_t v[6] = { PAGE, BATCH, g_no, g_nn, g_nb, 1 /* self refs */ };
	for (int i = 0; i < 6; i++)
		for (int k = 0; k < 4; k++) hdr[8 + 4 * i + k] = (uint8_t)(v[i] >> (8 * k));
	int bad = fwrite(hdr, 1, sizeof hdr, f) != sizeof hdr;
	size_t total = sizeof hdr, frames = 0, refs = 0, withRef = 0, refOld = 0;
	for (uint32_t b = 0; b < g_nb; b++) {
		bad |= fwrite(g_batch[b].rec, 1, g_batch[b].recSize, f) != g_batch[b].recSize;
		total += g_batch[b].recSize; frames += g_batch[b].frameSize; refs += g_batch[b].nrefs;
	}
	if (fclose(f) || bad) { perror(argv[3]); return 1; }
	for (uint32_t i = 0; i < g_nn; i++) if (g_ref[i] != UINT32_MAX) { withRef++; refOld += g_ref[i] < g_no; }
	printf("{\"oldPages\":%u,\"newPages\":%u,\"batches\":%u,\"bytes\":%zu,\"frameBytes\":%zu,\"refs\":%zu,\"pagesWithRef\":%zu,\"refsOld\":%zu,\"threads\":%u}\n",
	       g_no, g_nn, g_nb, total, frames, refs, withRef, refOld, g_threads);
	return 0;
}
