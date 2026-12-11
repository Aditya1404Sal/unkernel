# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# Pinned inputs of zstd/build.sh, sourced: the zstd release whose decoder
# the page runs as wasm (js/core/zstd.ts) and whose library the snapshot
# set encoder links. guest/tools/pins.sh pins the same release for
# erofs-utils.
ZSTD_VERSION=1.5.7
ZSTD_URL=https://github.com/facebook/zstd/releases/download/v1.5.7/zstd-1.5.7.tar.gz
ZSTD_SHA256=eb33e51f49a15e023950cd7825ca74a4a2b43db8354825ac24fc1b7ee09e6fa3
