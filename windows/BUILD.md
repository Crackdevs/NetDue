# NetDue on Windows

The ready-to-run private bundle is separate. It uses QEMU on a Windows x64 machine with Windows Hypervisor Platform already available. Run Start-NetDue.cmd using Python 3.11 or later. Use Stop-NetDue.cmd after a check finishes. The launcher's --no-browser option leaves the browser untouched. It checks the packaged files and the server HTML, opens the local app, and supervises its own guest.

### Design

Windows binds 127.0.0.1 on port 4197. QEMU user networking forwards that socket to port 44197 of the isolated network interface inside the guest. guest.mjs passes the raw connection to the unchanged NetDue server on guest loopback. The verified Host, Origin and target-only policy are unchanged. No guest disk, host drive, inbound LAN access, user wallet or payment confirmation is involved. The initial client needs 1 GiB of guest RAM, two virtual processors and internet access. Source and app builds keep recorded and manual modes offline.

The Linux service runs as nobody. NetDue uses the unmodified CLI 0.6.0, a new profile for each request, and a random destination. The guest installs only local packages with Alpine signature checking at startup. It checks balances, logs out and removes the profile in the normal preview flow. Wait for requests to complete before stopping the VM.

### Rebuild for this laptop

1. In the root of this NetDue source run `npm ci --cache ./npm-cache --ignore-scripts --no-fund --no-audit` and `python build.py`. On Windows use Python 3.11 or later and Windows tar. This build expects the npm cache populated by that install. Only cache objects matching package-lock.json checksums are packed.
2. In this windows directory download the inputs listed in inputs.json to the stated filenames. Verify the SHA-256 values before use. The matching Alpine root and netboot tarballs are pinned inside build_guest.py as well. The v3.23 package mirror may rotate out an older package, so use matching archives for the named builds.
3. Extract the verified QEMU installer into the subfolder qemu with 7-Zip. The runtime list in loaded.txt contains the actual QEMU DLLs loaded on the test laptop. Preserve the original directory layout and licenses. To reproduce the original extraction in PowerShell, use `7z.exe x qemu.exe -oqemu -y "*.dll" "qemu-system-x86_64.exe" "share\*" "COPYING*"`. No global QEMU install is required.
4. Run `python build_guest.py` and `python bundle.py all` from this directory. The bundle script fills the index checksum in launcher.py and writes to the adjacent NetDue-Windows directory outside the source. Keep the generated launcher and its runtime together. Do not replace a running bundle.
5. Click Start-NetDue.cmd and open http://127.0.0.1:4197/#fresh. Without a live provider request, the initial page should read Ready to check. A deliberate click on Request fresh preview sends a target. To run offline fixture tests, stop the guest first to release port 4197.

### Verification

The Windows package was stopped and restarted successfully on the original laptop. A live browser run for 250 USDC observed a minimum of 250.009848 USDC and maximum input of 255.381225801500152169 USDT. Changing only the cap from 256 to 255 and back changed the verdict with one total preview request. These historical figures are examples only. No payment was sent.

[Windows accelerator](https://www.qemu.org/docs/master/system/whpx.html) · [Windows QEMU builds](https://qemu.weilnetz.de/w64/) · [Alpine Linux](https://dl-cdn.alpinelinux.org/alpine/v3.23/)

This is a private runtime for the tested computer. Before distributing third-party binaries, review licenses and source redistribution requirements. The website needs only NetDue.html and its approved static assets.
