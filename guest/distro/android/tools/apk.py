#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
"""The APKs the android image ships changed, and their new signatures
(guest/distro/android/build.sh, apk-edits):

    apk.py edit IN OUT TOKEN...     IN changed by the TOKENs, unsigned:
        PREFIX         its entries under PREFIX out
        +GLOB          its deflated entries that GLOB names (fnmatch) stored
                       (inflated, CRC and size checked), 4-byte aligned
        arsc:EDIT      resources.arsc changed by arsc.py's EDIT
      Every other entry's bytes as they are, in the same order; a stored
      entry's alignment kept (its zipalign extra field, 0xD935, padded
      again; without one, a field for 4 bytes added where it is needed); the
      signing block left out. Each token must match, and a v1 signature's
      files must be among the ones taken out (the new signature is the only
      one).
    apk.py keep IN OUT TOKEN...     IN changed by the TOKENs (as edit, but its
                                    v1 signature's files stay: a token that
                                    takes one out is refused), then IN's APK
                                    Signing Block put back as it is, right
                                    after the entries and before the new
                                    central directory; its digests no longer
                                    match. Prints the edit's SHA-256 (a keep
                                    line's EDITED)
    apk.py sign KEY.p12 SCHEMES IN OUT
                                    IN (unsigned) signed with the key and
                                    certificate of KEY.p12 by the APK
                                    Signature Schemes SCHEMES (v2, v3 or
                                    v2,v3), as apksigner signs with
                                    --alignment-preserved: zero padding to a
                                    4096-byte boundary, then the APK Signing
                                    Block (padded to a multiple of 4096)
    apk.py verify APK...            each scheme's signatures checked and its
                                    digests compared; prints the signer
                                    certificate's SHA-256 and the schemes
                                    whose digests are stale (exit 1 then)
    apk.py apply STAGE SPEC KEY.p12 PACKAGES.json OUT.json
                                    each line of SPEC (but # lines),
                                    PATH ORIG EDITED SCHEMES TOKEN...:
                                    STAGE/PATH checked against ORIG
                                    (SHA-256), edited (checked against
                                    EDITED), signed, verified and
                                    written in place (its mode, owner and
                                    SELinux label stay); SCHEMES keep: kept
                                    as `keep` does, never signed again, and
                                    checked to name the original's schemes
                                    and certificate; a when:PACKAGE token
                                    skips the line unless trim.py's
                                    PACKAGES.json lists PACKAGE as removed,
                                    and a PATH it removed is skipped.
                                    OUT.json: what was changed

The key: an RSA key (signatures by RSASSA-PKCS1-v1_5, which, unlike ECDSA,
gives the same bytes for the same input), SHA-256 up to 3072 bits, else
SHA-512, as apksigner picks; KW_ANDROID_KEY_PASS is its password (none when
unset). openssl does the RSA operations. Handles what these APKs are: no
zip64, no archive comment, one disk, no data descriptor on an entry it
changes, no v1 (JAR) signature in what it signs.
"""
import base64
import fnmatch
import hashlib
import json
import os
import re
import struct
import subprocess
import sys
import tempfile
import zlib

sys.dont_write_bytecode = True                  # no __pycache__ in the source tree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arsc  # noqa: E402

ALIGN_ID = 0xD935                               # zipalign's extra field: u16 alignment, then zero padding
MAGIC = b"APK Sig Block 42"
V2, V3, PADDING = 0x7109871A, 0xF05368C0, 0x42726577
STRIPPING_PROTECTION = 0xBEEFF00D
PAGE = 4096
CHUNK = 1 << 20
RSA_OID = bytes.fromhex("2a864886f70d010101")
V1_FILES = (".SF", ".RSA", ".DSA", ".EC")


def die(msg):
    sys.exit(f"apk.py: {msg}")


def sha(b):
    return hashlib.sha256(b).hexdigest()


# ---- the zip ----

def sections(d):
    """(end of the entries, central directory offset, central directory, entry count); a signing block, if any,
    lies between the first two."""
    if len(d) < 22 or d[-22:-18] != b"PK\x05\x06":
        die("no end of central directory record (with no comment) at the end")
    disk, cdisk, n_disk, n, cd_size, cd_off, clen = struct.unpack_from("<HHHHIIH", d, len(d) - 18)
    if disk or cdisk or n_disk != n or clen or n == 0xFFFF or cd_off == 0xFFFFFFFF:
        die("a multi-disk, zip64 or commented archive")
    if cd_off + cd_size != len(d) - 22:
        die("the central directory does not end at the end record")
    end = cd_off
    if d[cd_off - 16:cd_off] == MAGIC:
        size = struct.unpack_from("<Q", d, cd_off - 24)[0]
        end = cd_off - size - 8
        if end < 0 or struct.unpack_from("<Q", d, end)[0] != size:
            die("a signing block whose two sizes differ")
    return end, cd_off, d[cd_off:cd_off + cd_size], n


def records(cd, n):
    """(name, local header offset, record bytes) of each central directory record, in order."""
    out, p = [], 0
    for _ in range(n):
        if cd[p:p + 4] != b"PK\x01\x02":
            die(f"no central directory record at {p}")
        nl, el, cl = struct.unpack_from("<HHH", cd, p + 28)
        size = 46 + nl + el + cl
        out.append((cd[p + 46:p + 46 + nl].decode("utf-8"), struct.unpack_from("<I", cd, p + 42)[0], cd[p:p + size]))
        p += size
    if p != len(cd):
        die("the central directory holds more than its records")
    return out


def realign(extra, start, name):
    """A stored entry's extra field such that its data (start + the field) keeps its alignment: a 0xD935 field padded
    again; with none, one added for 4 bytes where the data would not be 4-byte aligned (a .so with none fails: its
    page alignment is unknown); an extra of 1-3 zero bytes (an older zipalign's padding, no field) padded again to 4."""
    if 0 < len(extra) < 4 and not any(extra):
        if name.endswith(".so"):
            die(f"{name}: a stored library with zero padding, no alignment field (its page alignment is unknown)")
        return b"\0" * (-start % 4)
    fields, p = [], 0
    while p < len(extra):
        if p + 4 > len(extra):
            die(f"{name}: a cut extra field")
        fid, size = struct.unpack_from("<HH", extra, p)
        fields.append((fid, extra[p + 4:p + 4 + size]))
        p += 4 + size
    if p != len(extra):
        die(f"{name}: a cut extra field")
    at = [i for i, (fid, _) in enumerate(fields) if fid == ALIGN_ID]
    if not at:
        if (start + len(extra)) % 4 == 0:
            return extra
        if name.endswith(".so"):
            die(f"{name}: a stored library with no alignment field (its page alignment is unknown)")
        fields.append((ALIGN_ID, struct.pack("<H", 4)))
        at = [len(fields) - 1]
    if len(at) > 1 or len(fields[at[0]][1]) < 2:
        die(f"{name}: a bad alignment field")
    align = struct.unpack_from("<H", fields[at[0]][1])[0]
    if align == 0:
        die(f"{name}: an alignment field of 0")
    others = sum(4 + len(v) for i, (_, v) in enumerate(fields) if i != at[0])
    pad = -(start + others + 6) % align
    fields[at[0]] = (ALIGN_ID, struct.pack("<H", align) + b"\0" * pad)
    return b"".join(struct.pack("<HH", fid, len(v)) + v for fid, v in fields)


def entry_data(span, name):
    """A local entry's uncompressed data (stored or deflated, CRC and size checked)."""
    flags, method, _, _, crc, csize, usize, nl, el = struct.unpack_from("<HHHHIIIHH", span, 6)
    if flags & 0x08:
        die(f"{name}: a data descriptor")
    raw = span[30 + nl + el:30 + nl + el + csize]
    if method == 0:
        data = raw
    elif method == 8:
        z = zlib.decompressobj(-15)
        data = z.decompress(raw) + z.flush()
        if not z.eof or z.unused_data:
            die(f"{name}: its deflated data does not end where its size says")
    else:
        die(f"{name}: method {method}, neither stored nor deflated")
    if len(raw) != csize or len(data) != usize or zlib.crc32(data) != crc:
        die(f"{name}: its data does not match its size and CRC")
    return data


def as_stored(span, data, align_field):
    """A local entry's header and name, extra and data, storing data: method 0, CRC and sizes set; align_field: a
    4-byte zipalign field added to the extra (an entry that was deflated)."""
    nl, el = struct.unpack_from("<HH", span, 26)
    head = bytearray(span[:30])
    struct.pack_into("<H", head, 8, 0)
    struct.pack_into("<III", head, 14, zlib.crc32(data), len(data), len(data))
    extra = span[30 + nl:30 + nl + el] + (struct.pack("<HHH", ALIGN_ID, 2, 4) if align_field else b"")
    return bytes(head) + span[30:30 + nl], extra, data


def is_v1(name):
    return name.startswith("META-INF/") and (name == "META-INF/MANIFEST.MF" or name.endswith(V1_FILES))


def edit(d, tokens, keep=False):
    """d changed by tokens (see the top), unsigned; returns (bytes, what changed). keep: the v1 files stay."""
    prefixes = tuple(t for t in tokens if not t.startswith(("+", "arsc:")))
    stores = [t[1:] for t in tokens if t.startswith("+")]
    arsc_edits = [t[5:] for t in tokens if t.startswith("arsc:")]
    end, _, cd, n = sections(d)
    recs = records(cd, n)
    offs = sorted(off for _, off, _ in recs)
    if offs[0] != 0 or len(set(offs)) != len(offs):
        die("entries that do not start the archive or share a local header")
    after = dict(zip(offs, offs[1:] + [end]))
    body, moved, changed, used = bytearray(), {}, {}, set()
    for name, off, _ in sorted(recs, key=lambda r: r[1]):
        span = d[off:after[off]]
        hit = [p for p in prefixes if name.startswith(p)]
        if hit and keep and is_v1(name):
            die(f"{name}: a v1 signature file {' '.join(hit)} takes out (keep leaves the signature as it is)")
        if hit:
            used.update(hit)
            continue
        if is_v1(name) and not keep:
            die(f"{name}: a v1 signature file the tokens leave in (name it, so the new signature is the only one)")
        if span[:4] != b"PK\x03\x04":
            die(f"{name}: no local header at {off}")
        method = struct.unpack_from("<H", span, 8)[0]
        nl, el = struct.unpack_from("<HH", span, 26)
        hit = [p for p in stores if fnmatch.fnmatchcase(name, p)]
        used.update("+" + p for p in hit)
        new, add_field = None, False
        if name == "resources.arsc" and arsc_edits:
            new = arsc.edit(entry_data(span, name), arsc_edits)
            used.update("arsc:" + e for e in arsc_edits)
        elif hit and method == 8:
            new, add_field = entry_data(span, name), True
        elif hit and method != 0:
            die(f"{name}: method {method}, neither stored nor deflated")
        if new is not None:
            head, extra, data = as_stored(span, new, add_field)
            changed[off] = (len(data), zlib.crc32(data))
            span = head[:28] + struct.pack("<H", len(extra)) + head[30:] + extra + data
            el, method = len(extra), 0
        extra = span[30 + nl:30 + nl + el]
        if method == 0:
            extra = realign(extra, len(body) + 30 + nl, name)
        moved[off] = len(body)
        body += span[:28] + struct.pack("<H", len(extra)) + span[30:30 + nl] + extra + span[30 + nl + el:]
    unmatched = [t for t in tokens if t not in used]
    if unmatched:
        die(f"no entry for {' '.join(unmatched)}")
    cd_new = bytearray()
    for name, off, rec in recs:
        if off in moved:
            rec = bytearray(rec)
            struct.pack_into("<I", rec, 42, moved[off])
            if off in changed:
                size, crc = changed[off]
                struct.pack_into("<H", rec, 10, 0)
                struct.pack_into("<III", rec, 16, crc, size, size)
            cd_new += rec
    kept = len(moved)
    eocd = b"PK\x05\x06" + struct.pack("<HHHHIIH", 0, 0, kept, kept, len(cd_new), len(body), 0)
    return bytes(body + cd_new + eocd), (n - kept, len(changed))


# ---- the key ----

def der(b, p):
    """(tag, content start, end) of the DER element at p."""
    tag, n = b[p], b[p + 1]
    p += 2
    if n & 0x80:
        k = n & 0x7F
        n = int.from_bytes(b[p:p + k], "big")
        p += k
    return tag, p, p + n


def spki(cert):
    """The SubjectPublicKeyInfo (DER) of a certificate (DER)."""
    _, p, _ = der(cert, 0)                      # Certificate
    _, p, _ = der(cert, p)                      # tbsCertificate
    if cert[p] == 0xA0:                         # [0] version
        p = der(cert, p)[2]
    for _ in range(5):                          # serial, signature, issuer, validity, subject
        p = der(cert, p)[2]
    return cert[p:der(cert, p)[2]]


def rsa_bits(key):
    """The modulus size of an RSA SubjectPublicKeyInfo; fails for another key type."""
    _, p, _ = der(key, 0)
    _, a, aend = der(key, p)                    # AlgorithmIdentifier
    _, o, oend = der(key, a)
    if key[o:oend] != RSA_OID:
        die("the key is not an RSA key (ECDSA signatures differ at every build)")
    _, b, _ = der(key, aend)                    # BIT STRING: a leading unused-bits byte
    _, s, _ = der(key, b + 1)                   # RSAPublicKey
    _, m, mend = der(key, s)                    # modulus
    return int.from_bytes(key[m:mend], "big").bit_length()


class Signer:
    def __init__(self, p12):
        self.p12 = p12
        self.passin = "env:KW_ANDROID_KEY_PASS" if "KW_ANDROID_KEY_PASS" in os.environ else "pass:"
        pem = self.openssl(["pkcs12", "-in", p12, "-passin", self.passin, "-nokeys", "-clcerts"], b"").decode()
        certs = [base64.b64decode("".join(c.split()))
                 for c in re.findall(r"-----BEGIN CERTIFICATE-----(.*?)-----END CERTIFICATE-----", pem, re.S)]
        if len(certs) != 1:
            die(f"{p12}: {len(certs)} certificates for the key (one expected)")
        self.cert = certs[0]
        self.key = spki(self.cert)
        bits = rsa_bits(self.key)
        # apksigner's choice: RSASSA-PKCS1-v1_5 with SHA2-256 up to 3072 bits, else with SHA2-512 (the content digest
        # by the same hash); both from Android 7.0 (SDK 24)
        self.alg, self.hash = (0x0103, "sha256") if bits <= 3072 else (0x0104, "sha512")
        self.min_sdk = 24

    @staticmethod
    def openssl(args, data):
        r = subprocess.run(["openssl", *args], input=data, capture_output=True)
        if r.returncode:
            die(f"openssl {args[0]}: {r.stderr.decode(errors='replace').strip()}")
        return r.stdout

    def sign(self, data):
        return self.openssl(["dgst", f"-{self.hash}", "-sign", self.p12, "-keyform", "P12", "-passin", self.passin], data)


# ---- APK Signature Scheme v2 and v3 ----

def lp(b):
    return struct.pack("<I", len(b)) + b


def u32(n):
    return struct.pack("<I", n)


def content_digest(hash_name, parts):
    """The chunked digest of the APK's three sections (entries and padding, central directory, end record)."""
    out = []
    for s in parts:
        for i in range(0, len(s), CHUNK):
            c = s[i:i + CHUNK]
            out.append(hashlib.new(hash_name, b"\xa5" + u32(len(c)) + c).digest())
    return hashlib.new(hash_name, b"\x5a" + u32(len(out)) + b"".join(out)).digest()


def signer_block(signer, scheme, digest, v3_too):
    digests = lp(lp(u32(signer.alg) + lp(digest)))
    certs = lp(lp(signer.cert))
    if scheme == V2:
        attrs = lp(u32(STRIPPING_PROTECTION) + u32(3)) if v3_too else b""
        signed = digests + certs + lp(attrs) + lp(b"")
    else:
        signed = digests + certs + u32(signer.min_sdk) + u32(0x7FFFFFFF) + lp(b"")
    sigs = lp(lp(u32(signer.alg) + lp(signer.sign(signed))))
    if scheme == V2:
        return lp(signed) + sigs + lp(signer.key)
    return lp(signed) + u32(signer.min_sdk) + u32(0x7FFFFFFF) + sigs + lp(signer.key)


def signing_block(pairs):
    size = 8 + sum(12 + len(v) for _, v in pairs) + 8 + 16
    out = b"".join(struct.pack("<QI", len(v) + 4, i) + v for i, v in pairs)
    if size % PAGE:
        pad = PAGE - size % PAGE
        if pad < 12:
            pad += PAGE
        out += struct.pack("<QI", pad - 8, PADDING) + bytes(pad - 12)
        size += pad
    return struct.pack("<Q", size - 8) + out + struct.pack("<Q", size - 8) + MAGIC


def sign(d, schemes, signer):
    end, cd_off, cd, _ = sections(d)
    if end != cd_off:
        die("already signed")
    entries = d[:cd_off] + bytes(-cd_off % PAGE)
    eocd = bytearray(d[-22:])
    struct.pack_into("<I", eocd, 16, len(entries))
    digest = content_digest(signer.hash, [entries, cd, bytes(eocd)])
    pairs = []
    for s in schemes:
        block = signer_block(signer, s, digest, V3 in schemes)
        pairs.append((s, lp(lp(block))))
    blk = signing_block(pairs)
    struct.pack_into("<I", eocd, 16, len(entries) + len(blk))
    return entries + blk + cd + bytes(eocd)


def keep_block(orig, e):
    """e (an unsigned edit of orig) with orig's APK Signing Block back in, as it is: e's entries, the block, e's central
    directory, its end record's offset moved."""
    end, cd_off, _, _ = sections(orig)
    if end == cd_off:
        die("keep: the original has no signing block")
    e_end, e_cd, cd, _ = sections(e)
    if e_end != e_cd:
        die("keep: the edit is signed already")
    eocd = bytearray(e[-22:])
    struct.pack_into("<I", eocd, 16, e_cd + cd_off - end)
    return e[:e_cd] + orig[end:cd_off] + cd + bytes(eocd)


def parse_schemes(text):
    names = {"v2": V2, "v3": V3}
    out = [names.get(s) for s in text.split(",")]
    if not out or None in out or len(set(out)) != len(out):
        die(f"schemes {text!r}: v2, v3 or v2,v3")
    return sorted(out, key=[V2, V3].index)


# ---- verification ----

def lp_items(b):
    out, p = [], 0
    while p < len(b):
        n = struct.unpack_from("<I", b, p)[0]
        if p + 4 + n > len(b):
            die("a length past its sequence")
        out.append(b[p + 4:p + 4 + n])
        p += 4 + n
    return out


def lp_read(b, p):
    n = struct.unpack_from("<I", b, p)[0]
    return b[p + 4:p + 4 + n], p + 4 + n


def verify(d, stale_ok=False):
    """Checks each v2 and v3 signer; returns ([scheme names], the certificate's SHA-256, [schemes whose content digest
    does not match]). A digest that does not match stops it unless stale_ok (a keep, whose entries changed)."""
    end, cd_off, cd, _ = sections(d)
    if end == cd_off:
        die("not signed")
    blk = d[end:cd_off]
    pairs, p = {}, 8
    while p < len(blk) - 24:
        n, i = struct.unpack_from("<QI", blk, p)
        pairs[i] = blk[p + 12:p + 8 + n]
        p += 8 + n
    eocd = bytearray(d[-22:])
    struct.pack_into("<I", eocd, 16, end)
    found, certs, stale = [], set(), []
    for scheme, name in ((V2, "v2"), (V3, "v3")):
        if scheme not in pairs:
            continue
        found.append(name)
        for signer in lp_items(lp_read(pairs[scheme], 0)[0]):
            signed, q = lp_read(signer, 0)
            if scheme == V3:
                q += 8
            sigs, q = lp_read(signer, q)
            key, q = lp_read(signer, q)
            digests, r = lp_read(signed, 0)
            cert_list, r = lp_read(signed, r)
            if scheme == V3:
                r += 8
            attrs, _ = lp_read(signed, r)
            cert = lp_items(cert_list)[0]
            if spki(cert) != key:
                die(f"{name}: the signer's key is not its certificate's")
            if scheme == V2 and V3 in pairs and u32(STRIPPING_PROTECTION) + u32(3) not in lp_items(attrs):
                die("v2: no stripping protection for v3")
            for s in lp_items(sigs):
                alg = struct.unpack_from("<I", s)[0]
                hash_name = {0x0103: "sha256", 0x0104: "sha512"}.get(alg)
                if not hash_name:
                    die(f"{name}: signature algorithm {alg:#x}")
                with tempfile.TemporaryDirectory() as t:
                    for fname, data in (("key", key), ("sig", lp_read(s, 4)[0])):
                        with open(os.path.join(t, fname), "wb") as h:
                            h.write(data)
                    r2 = subprocess.run(["openssl", "dgst", f"-{hash_name}", "-verify", os.path.join(t, "key"),
                                         "-keyform", "DER", "-signature", os.path.join(t, "sig")],
                                        input=signed, capture_output=True)
                if r2.returncode:
                    die(f"{name}: the signature does not verify")
            for dg in lp_items(digests):
                alg = struct.unpack_from("<I", dg)[0]
                hash_name = {0x0103: "sha256", 0x0104: "sha512"}[alg]
                if lp_read(dg, 4)[0] != content_digest(hash_name, [d[:end], cd, bytes(eocd)]):
                    if not stale_ok:
                        die(f"{name}: the content digest does not match")
                    if name not in stale:
                        stale.append(name)
            certs.add(sha(cert))
    if not found or len(certs) != 1:
        die("no v2 or v3 signer, or more than one certificate")
    return found, certs.pop(), stale


# ---- the spec ----

def apply(stage, spec, key, packages, out):
    tc = json.load(open(packages))
    removed = {p for ps in tc["packages"].values() for p in ps}
    signer = Signer(key)
    done = []
    for line in open(spec):
        f = line.split()
        if not f or f[0].startswith("#"):                       # a comment line (a token may hold a #)
            continue
        if len(f) < 5:
            die(f"{spec}: a short line: {line.strip()}")
        rel, orig, edited, keep, tokens = f[0], f[1], f[2], f[3] == "keep", f[4:]
        schemes = None if keep else parse_schemes(f[3])
        when = [t[5:] for t in tokens if t.startswith("when:")]
        tokens = [t for t in tokens if not t.startswith("when:")]
        if when and not set(when) <= removed:
            print(f"kept /{rel} as it is (not every package of {' '.join(when)} is removed)")
            continue
        if f"/{rel}" in tc["removed"]:
            print(f"skipped /{rel}: trim.py removed it")
            continue
        p = os.path.join(stage, rel)
        d = open(p, "rb").read()
        if sha(d) != orig:
            die(f"/{rel}: sha256 {sha(d)}, not the original {orig}")
        e, (dropped, stored) = edit(d, tokens, keep)
        if sha(e) != edited:
            die(f"/{rel} edited: sha256 {sha(e)}, not {edited}")
        record = {}
        if keep:
            names0, cert0, _ = verify(d)
            s = keep_block(d, e)
            names, cert, stale = verify(s, stale_ok=True)
            if (names, cert) != (names0, cert0):
                die(f"/{rel} kept: {','.join(names)} by {cert}, not the original's {','.join(names0)} by {cert0}")
            how = (f"its signing block kept ({','.join(names)}, certificate {cert}; "
                   f"stale digests: {','.join(stale) or 'none'})")
            record = {"kept": True, "certificate": cert, "staleDigests": stale}
        else:
            s = sign(e, schemes, signer)
            names, _, _ = verify(s)
            how = f"signed {','.join(names)}"
        with open(p, "r+b") as h:
            h.write(s)
            h.truncate()
        print(f"/{rel}: {len(d)} B -> {len(s)} B ({dropped} entries out, {stored} changed; {' '.join(tokens)}), {how}")
        done.append({"path": f"/{rel}", "original": orig, "edited": edited, "signed": sha(s), "schemes": names,
                     "edits": tokens, **record})
    with open(out, "w") as h:
        json.dump({"certificate": sha(signer.cert), "apks": done}, h, indent=1)


def main():
    a = sys.argv[1:]
    if a[:1] == ["edit"] and len(a) >= 4:
        out, (dropped, changed) = edit(open(a[1], "rb").read(), a[3:])
        open(a[2], "wb").write(out)
        print(f"{a[2]}: {len(out)} B, {dropped} entries out, {changed} changed, sha256 {sha(out)}")
    elif a[:1] == ["keep"] and len(a) >= 4:
        d = open(a[1], "rb").read()
        e, (dropped, changed) = edit(d, a[3:], keep=True)
        out = keep_block(d, e)
        names, cert, stale = verify(out, stale_ok=True)
        open(a[2], "wb").write(out)
        print(f"{a[2]}: {len(out)} B, {dropped} entries out, {changed} changed, the edit's sha256 {sha(e)}; "
              f"its signing block kept: {','.join(names)}, certificate sha256 {cert}, "
              f"stale digests: {','.join(stale) or 'none'}")
    elif a[:1] == ["sign"] and len(a) == 5:
        out = sign(open(a[3], "rb").read(), parse_schemes(a[2]), Signer(a[1]))
        open(a[4], "wb").write(out)
        print(f"{a[4]}: {len(out)} B, sha256 {sha(out)}")
    elif a[:1] == ["verify"] and len(a) >= 2:
        bad = False
        for f in a[1:]:
            names, cert, stale = verify(open(f, "rb").read(), stale_ok=True)
            bad |= bool(stale)
            why = f"; the content digests of {','.join(stale)} are stale (its entries changed after signing)"
            print(f"{f}: {','.join(names)}, certificate sha256 {cert}{why if stale else ''}")
        if bad:
            sys.exit(1)
    elif a[:1] == ["apply"] and len(a) == 6:
        apply(a[1].rstrip("/"), a[2], a[3], a[4], a[5])
    else:
        die("usage: apk.py edit IN OUT TOKEN... | keep IN OUT TOKEN... | sign KEY.p12 SCHEMES IN OUT | verify APK... | "
            "apply STAGE SPEC KEY.p12 PACKAGES.json OUT.json")


if __name__ == "__main__":
    main()
