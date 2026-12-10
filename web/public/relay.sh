#!/bin/sh
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Aditya Salunkhe
# wasmdroid's local relay, for macOS and Linux. It installs wisp-server-python, an open-source Wisp server
# (AGPL-3.0), in a folder of its own and runs it on this computer only (127.0.0.1), so the phone on wasmdroid.dev
# reaches the internet through your own connection. The relay serves wasmdroid's page only, refuses connections to this
# computer, to the private addresses of your network and to other special ranges (the shared address space
# 100.64.0.0/10, multicast, reserved), carries UDP (the phone's DNS and QUIC), writes no log, and stops on Ctrl+C.
#
#   curl -fsSL https://wasmdroid.dev/relay.sh | sh
#
# Needs Python 3.9 or newer; no sudo, nothing installed outside its folder (delete the folder to remove it). Its only
# network use is the first run's install: pip fetches the files listed below from pypi.org and checks each one's
# SHA-256. WASMDROID_RELAY_DIR: its folder (default ~/.wasmdroid-relay). WASMDROID_RELAY_PORT: its port (default 6001).
# WASMDROID_RELAY_ORIGIN: the one page origin it serves (default https://wasmdroid.dev).

SERVER=wisp-server-python
VERSION=0.11.0
PORT=${WASMDROID_RELAY_PORT:-6001}
WISP_PATH=/
SAY_RUNS="Your relay runs on this computer."
SAY_LINK="Open this link to use it: https://wasmdroid.dev/?wisp=ws://127.0.0.1:$PORT$WISP_PATH"
SAY_ALLOW="Chrome may ask to let wasmdroid reach devices on your local network: allow it. Press Ctrl+C to stop the relay."

# The server (PyPI's wisp-python) and what it imports, each file's SHA-256 as pypi.org lists it; psutil's are its
# wheels for macOS, Linux (glibc and musl) and Windows.
REQUIREMENTS='
wisp-python==0.11.0 --hash=sha256:081f6d04252ce7c083eef962220aa7a9bf8bd6d1b89a93c012f94c0b66b1ecf7
websockets==15.0.1 --hash=sha256:f7a866fbc1e97b5c617ee4116daaa09b722101d4a3c170c787450ba409f9736f
asyncudp==0.11.0 --hash=sha256:96d859d86471e3ed30cf9f05cb38e96920156e3a9fe70ee916096ba758ea316e
python-socks==3.2.2 --hash=sha256:e0d464617bc24fb9511cf668ce67ea87efdcfec19d60ac149ad301065058f443
async-timeout==5.0.1 --hash=sha256:39e3809566ff85354557ec2398b55e096c8364bacac9405a7a1fa429e77fe76c
psutil==7.2.2 --hash=sha256:ed0cace939114f62738d808fdcecd4c869222507e266e574799e9c0faa17d486 --hash=sha256:1a7b04c10f32cc88ab39cbf606e117fd74721c831c98a27dc04578deb0c16979 --hash=sha256:076a2d2f923fd4821644f5ba89f059523da90dc9014e85f8e45a5774ca5bc6f9 --hash=sha256:b0726cecd84f9474419d67252add4ac0cd9811b04d61123054b9fb6f57df6e9e --hash=sha256:fd04ef36b4a6d599bbdb225dd1d3f51e00105f6d48a28f006da7f9822f2606d8 --hash=sha256:b58fabe35e80b264a4e3bb23e6b96f9e45a3df7fb7eed419ac0e5947c61e47cc --hash=sha256:eb7e81434c8d223ec4a219b5fc1c47d0417b12be7ea866e24fb5ad6e84b3d988 --hash=sha256:8c233660f575a5a89e6d4cb65d9f938126312bca76d8fe087b947b3a1aaac9ee
'

# The launcher, written into the relay's folder at each start (relay.ps1 writes the same file): the server's own command
# line with the relay's rules (the page it serves, the addresses it refuses).
LAUNCH='# The local relay for wasmdroid: the Wisp server in one process (its several-process mode fails on Python 3.14 and
# newer), for one page only, refusing REFUSED and the networks of this computer after any name lookup, TCP and UDP.
import functools
import ipaddress
import os
import socket

import psutil
from wisp.server import cli, http, net

# The page origin it serves, written as a browser sends it (lower case, no trailing /).
ORIGIN = (os.environ.get("WASMDROID_RELAY_ORIGIN") or "").strip().rstrip("/").lower() or "https://wasmdroid.dev"
# Written out: the table of private addresses in the standard library differs between Python versions.
REFUSED = [ipaddress.ip_network(n) for n in (
    "0.0.0.0/8", "240.0.0.0/4", "::/128",  # unspecified, reserved (broadcast too)
    "127.0.0.0/8", "::1/128",  # loopback
    "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16",  # private
    "169.254.0.0/16", "fe80::/10",  # link-local
    "fc00::/7",  # unique local
    "100.64.0.0/10",  # shared address space
    "224.0.0.0/4", "ff00::/8",  # multicast
    "198.18.0.0/15", "192.0.0.0/29",  # benchmarking, protocol assignments
    "192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24", "2001:db8::/32",  # documentation
    "2002::/16",  # 6to4
)]
# A NAT64 gateway connects to the IPv4 address in the last 32 bits: that address is checked.
NAT64 = ipaddress.ip_network("64:ff9b::/96")


def own_networks():
    # The addresses of this computer with their networks, read at each connect (a VPN or another Wi-Fi may come up).
    # An IPv4 address without a netmask is itself; an IPv6 one covers at least its /64.
    found = []
    for addrs in psutil.net_if_addrs().values():
        for a in addrs:
            if a.family in (socket.AF_INET, socket.AF_INET6):
                ip = ipaddress.ip_address(a.address.split("%")[0])
                try:
                    bits = bin(int(ipaddress.ip_address(a.netmask))).count("1")
                except ValueError:
                    bits = 0
                if ip.version == 4:
                    bits = bits or 32
                else:
                    bits = min(bits or 64, 64)
                found.append(ipaddress.ip_network(f"{ip}/{bits}", strict=False))
    return found


def validate_ip(addr):
    ip = net.parse_ip(addr)
    if ip in NAT64:
        ip = ipaddress.ip_address(int(ip) & 0xFFFFFFFF)
    if any(ip in n for n in REFUSED + own_networks()):
        raise TypeError("Connection to a refused ip address blocked.")


net.validate_ip = validate_ip
net.reuse_port_supported = lambda: False
http.serve = functools.partial(http.serve, origins=[ORIGIN])
cli.main()'

# Whether 127.0.0.1:port can be taken, as the server takes it (SO_REUSEADDR).
FREE='import socket, sys
s = socket.socket()
s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
try:
    s.bind(("127.0.0.1", int(sys.argv[1])))
except OSError:
    sys.exit(3)'

# Waits up to 15 s for the server at 127.0.0.1:port to answer as itself (its Server header).
ANSWERS='import http.client, os, sys, time
port, pid, want = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
try:
    for _ in range(150):
        try:
            os.kill(pid, 0)
        except OSError:
            sys.exit(2)
        try:
            c = http.client.HTTPConnection("127.0.0.1", port, timeout=1)
            c.request("GET", "/")
            if c.getresponse().getheader("Server", "") == want:
                sys.exit(0)
        except (OSError, http.client.HTTPException):
            pass
        time.sleep(0.1)
except KeyboardInterrupt:
    sys.exit(130)
sys.exit(1)'

say() { printf '%s\n' "$*"; }
fail() { printf '%s\n' "$*" >&2; exit 1; }

# The first python3 or python that is 3.9 or newer (-I: no environment, user site or current folder on its path).
find_python() {
	for p in python3 python; do
		command -v "$p" >/dev/null 2>&1 || continue
		if "$p" -I -c 'import sys; sys.exit(sys.version_info < (3, 9))' >/dev/null 2>&1; then
			command -v "$p"
			return 0
		fi
	done
	return 1
}

stop() {
	trap - INT QUIT TERM HUP
	if [ -n "${pid:-}" ]; then
		kill "$pid" 2>/dev/null
		wait "$pid" 2>/dev/null
	fi
	say "The relay stopped."
	exit "$1"
}

main() {
	case $PORT in
	'' | 0* | *[!0-9]* | ??????*) fail "WASMDROID_RELAY_PORT=$PORT: give a port number from 1 to 65535." ;;
	esac
	[ "$PORT" -le 65535 ] || fail "WASMDROID_RELAY_PORT=$PORT: give a port number from 1 to 65535."

	py=$(find_python) || fail "The relay needs Python 3.9 or newer. Install it from https://www.python.org/downloads/ (on macOS you can also run: xcode-select --install; on Debian or Ubuntu: sudo apt install python3 python3-venv), then run this script again."

	dir=${WASMDROID_RELAY_DIR:-$HOME/.wasmdroid-relay}
	venv=$dir/$SERVER-$VERSION
	if [ ! -f "$venv/installed" ]; then
		say "Installing $SERVER $VERSION in $venv (first run only)..."
		mkdir -p "$dir" || fail "Could not make the folder $dir."
		rm -rf "$venv"
		"$py" -I -m venv "$venv" || fail "Python could not make the relay's folder $venv. On Debian or Ubuntu, install python3-venv (sudo apt install python3-venv), then run this script again."
		printf '%s\n' "$REQUIREMENTS" >"$venv/requirements.txt"
		"$venv/bin/python" -I -m pip install --isolated --no-cache-dir --disable-pip-version-check --no-input --quiet \
			--no-deps --only-binary :all: --require-hashes -r "$venv/requirements.txt" ||
			fail "The install of $SERVER $VERSION failed (see above). Check your internet connection, then run this script again."
		: >"$venv/installed"
	fi
	relay=$venv/bin/python

	"$relay" -I -c "$FREE" "$PORT"
	case $? in
	0) ;;
	3) fail "Port $PORT on this computer is in use: is the relay already running in another window? Stop what uses the port, or choose another one: curl -fsSL https://wasmdroid.dev/relay.sh | WASMDROID_RELAY_PORT=6002 sh" ;;
	*) fail "The relay's Python in $venv does not run. Delete that folder, then run this script again." ;;
	esac

	printf '%s\n' "$LAUNCH" >"$venv/launch.py" || fail "Could not write the relay's launcher into $venv."
	trap 'stop 130' INT
	trap 'stop 131' QUIT
	trap 'stop 143' TERM
	trap 'stop 129' HUP
	"$relay" -I "$venv/launch.py" --host 127.0.0.1 --port "$PORT" --log-level critical </dev/null &
	pid=$!
	if ! "$relay" -I -c "$ANSWERS" "$PORT" "$pid" "$SERVER v$VERSION"; then
		kill "$pid" 2>/dev/null
		fail "The relay did not start (see above)."
	fi
	say "$SAY_RUNS"
	say "$SAY_LINK"
	say "$SAY_ALLOW"
	wait "$pid"
	code=$?
	pid=
	stop "$code"
}

main "$@"
