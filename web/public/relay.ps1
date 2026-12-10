# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Aditya Salunkhe
# wasmdroid's local relay, for Windows. It installs wisp-server-python, an open-source Wisp server (AGPL-3.0), in a
# folder of its own and runs it on this computer only (127.0.0.1), so the phone on wasmdroid.dev reaches the internet
# through your own connection. The relay serves wasmdroid's page only, refuses connections to this computer, to the
# private addresses of your network and to other special ranges (the shared address space 100.64.0.0/10, multicast,
# reserved), carries UDP (the phone's DNS and QUIC), writes no log, and stops on Ctrl+C.
#
#   irm https://wasmdroid.dev/relay.ps1 | iex
#
# Needs Python 3.9 or newer; no administrator rights, nothing installed outside its folder (delete the folder to remove
# it). Its only network use is the first run's install: pip fetches the files listed below from pypi.org and checks
# each one's SHA-256. WASMDROID_RELAY_DIR: its folder (default ~\.wasmdroid-relay). WASMDROID_RELAY_PORT: its port
# (default 6001). WASMDROID_RELAY_ORIGIN: the one page origin it serves (default https://wasmdroid.dev).

# One script block, so that nothing it sets stays in your PowerShell session.
& {
	# Native commands report through exit codes: a Stop error preference in your session must not cut them short.
	$ErrorActionPreference = 'Continue'
	$Server = 'wisp-server-python'
	$Version = '0.11.0'
	$Port = if ($env:WASMDROID_RELAY_PORT) { $env:WASMDROID_RELAY_PORT } else { '6001' }
	$WispPath = '/'
	$SayRuns = 'Your relay runs on this computer.'
	$SayLink = "Open this link to use it: https://wasmdroid.dev/?wisp=ws://127.0.0.1:$Port$WispPath"
	$SayAllow = 'Chrome may ask to let wasmdroid reach devices on your local network: allow it. Press Ctrl+C to stop the relay.'

	# The server (PyPI's wisp-python) and what it imports, each file's SHA-256 as pypi.org lists it; psutil's are its
	# wheels for macOS, Linux (glibc and musl) and Windows.
	$Requirements = @'
wisp-python==0.11.0 --hash=sha256:081f6d04252ce7c083eef962220aa7a9bf8bd6d1b89a93c012f94c0b66b1ecf7
websockets==15.0.1 --hash=sha256:f7a866fbc1e97b5c617ee4116daaa09b722101d4a3c170c787450ba409f9736f
asyncudp==0.11.0 --hash=sha256:96d859d86471e3ed30cf9f05cb38e96920156e3a9fe70ee916096ba758ea316e
python-socks==3.2.2 --hash=sha256:e0d464617bc24fb9511cf668ce67ea87efdcfec19d60ac149ad301065058f443
async-timeout==5.0.1 --hash=sha256:39e3809566ff85354557ec2398b55e096c8364bacac9405a7a1fa429e77fe76c
psutil==7.2.2 --hash=sha256:ed0cace939114f62738d808fdcecd4c869222507e266e574799e9c0faa17d486 --hash=sha256:1a7b04c10f32cc88ab39cbf606e117fd74721c831c98a27dc04578deb0c16979 --hash=sha256:076a2d2f923fd4821644f5ba89f059523da90dc9014e85f8e45a5774ca5bc6f9 --hash=sha256:b0726cecd84f9474419d67252add4ac0cd9811b04d61123054b9fb6f57df6e9e --hash=sha256:fd04ef36b4a6d599bbdb225dd1d3f51e00105f6d48a28f006da7f9822f2606d8 --hash=sha256:b58fabe35e80b264a4e3bb23e6b96f9e45a3df7fb7eed419ac0e5947c61e47cc --hash=sha256:eb7e81434c8d223ec4a219b5fc1c47d0417b12be7ea866e24fb5ad6e84b3d988 --hash=sha256:8c233660f575a5a89e6d4cb65d9f938126312bca76d8fe087b947b3a1aaac9ee
'@

	# The launcher, written into the relay's folder at each start (relay.sh writes the same file): the server's own
	# command line with the relay's rules (the page it serves, the addresses it refuses).
	$Launch = @'
# The local relay for wasmdroid: the Wisp server in one process (its several-process mode fails on Python 3.14 and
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
cli.main()
'@

	if ($Port -notmatch '^[1-9][0-9]{0,4}$' -or [int]$Port -gt 65535) {
		Write-Host "WASMDROID_RELAY_PORT=${Port}: give a port number from 1 to 65535."
		return
	}

	# The Python launcher (py -3), else the first python that is 3.9 or newer (-I: no environment, user site or
	# current folder on its path). Windows' own python.exe stand-in only offers the Store, so it fails this check.
	$Python = $null
	$PythonPre = @()
	foreach ($name in 'py', 'python', 'python3') {
		if (-not (Get-Command $name -CommandType Application -ErrorAction SilentlyContinue)) { continue }
		$pre = @()
		if ($name -eq 'py') { $pre = @('-3') }
		& $name @pre -I -c 'import sys; sys.exit(sys.version_info < (3, 9))' 2>$null | Out-Null
		if ($LASTEXITCODE -eq 0) { $Python = $name; $PythonPre = $pre; break }
	}
	if (-not $Python) {
		Write-Host 'The relay needs Python 3.9 or newer. Install it from https://www.python.org/downloads/ (or run: winget install Python.Python.3.13), then open a new PowerShell window and run this again.'
		return
	}

	$Dir = if ($env:WASMDROID_RELAY_DIR) { $env:WASMDROID_RELAY_DIR } else { Join-Path $HOME '.wasmdroid-relay' }
	$Dir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Dir)
	$Venv = Join-Path $Dir "$Server-$Version"
	$Relay = Join-Path $Venv 'Scripts\python.exe'
	if (-not (Test-Path -LiteralPath (Join-Path $Venv 'installed'))) {
		Write-Host "Installing $Server $Version in $Venv (first run only)..."
		New-Item -ItemType Directory -Force -Path $Dir | Out-Null
		if (Test-Path -LiteralPath $Venv) { Remove-Item -LiteralPath $Venv -Recurse -Force }
		& $Python @PythonPre -I -m venv $Venv
		if ($LASTEXITCODE -ne 0) { Write-Host "Python could not make the relay's folder $Venv."; return }
		$Req = Join-Path $Venv 'requirements.txt'
		[IO.File]::WriteAllText($Req, $Requirements)
		& $Relay -I -m pip install --isolated --no-cache-dir --disable-pip-version-check --no-input --quiet `
			--no-deps --only-binary ':all:' --require-hashes -r $Req
		if ($LASTEXITCODE -ne 0) {
			Write-Host "The install of $Server $Version failed (see above). Check your internet connection, then run this again."
			return
		}
		[IO.File]::WriteAllText((Join-Path $Venv 'installed'), '')
	}

	try {
		$probe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, [int]$Port)
		$probe.Start()
		$probe.Stop()
	} catch {
		Write-Host ("Port $Port on this computer is in use: is the relay already running in another window? Stop what uses the port, or choose another one: " +
			'$env:WASMDROID_RELAY_PORT = ''6002''; irm https://wasmdroid.dev/relay.ps1 | iex')
		return
	}

	$LaunchFile = Join-Path $Venv 'launch.py'
	try {
		[IO.File]::WriteAllText($LaunchFile, $Launch)
	} catch {
		Write-Host "Could not write the relay's launcher into $Venv."
		return
	}
	$proc = Start-Process -FilePath $Relay -ArgumentList "-I `"$LaunchFile`" --host 127.0.0.1 --port $Port --log-level critical" -NoNewWindow -PassThru
	$up = $false
	try {
		# Up to 15 s for the server to answer as itself (its Server header), never through a proxy.
		for ($i = 0; $i -lt 150 -and -not $proc.HasExited; $i++) {
			try {
				$req = [System.Net.HttpWebRequest]::Create("http://127.0.0.1:$Port/")
				$req.Proxy = $null
				$req.Timeout = 1000
				$res = $req.GetResponse()
				$said = $res.Headers['Server']
				$res.Close()
				if ($said -eq "$Server v$Version") { $up = $true; break }
			} catch { }
			Start-Sleep -Milliseconds 100
		}
		if (-not $up) { Write-Host 'The relay did not start (see above).'; return }
		Write-Host $SayRuns
		Write-Host $SayLink
		Write-Host $SayAllow
		while (-not $proc.HasExited) { Start-Sleep -Milliseconds 200 }
	} finally {
		if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
		if ($up) { Write-Host 'The relay stopped.' }
	}
}
