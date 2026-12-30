NetDue for Windows

Start
1. Keep this folder together. If using a ZIP, extract the entire ZIP first.
2. Double-click Start-NetDue.cmd. Leave the window open while you use NetDue.
3. At http://127.0.0.1:4197/#fresh, choose a USDC target and select Request fresh preview. Allow a minute or more for a check.
4. Change the spending limit or exchange minimum locally. A different target needs a new quote. Check your receiving account’s current terms.

Stop
Wait for the check to finish. Double-click Stop-NetDue.cmd or press Ctrl+C in the launcher window. Closing the browser alone leaves the runtime running. No service starts at Windows sign-in.

What this does
NetDue checks whether the lower withdrawal quote covers your deposit requirement and whether the maximum conversion input fits your budget. It never connects to your wallet, accepts funds, signs a payment or sends funds. A preview cannot establish settlement, final cost or exchange credit. No transfer fee is collected.

The runtime uses the computer’s existing Windows Hypervisor Platform and Python 3.11 or later. QEMU runs Linux in memory using two virtual CPUs and 1 GB of guest RAM. There is no persistent guest disk, host folder share or public web address. The service is local to this computer. The 127.0.0.1 address will not work on another device. Windows Subsystem for Linux and Docker are not needed. The Linux guest keeps the official CLI’s file permission checks intact.

The app creates a fresh, empty test profile and random destination for each request. Only the target is sent to the local service. The provider receives trial amounts, the temporary profile, destination and network data. The service checks public Kraken status. Your cap and deposit minimum stay in the browser. The dated example exchange minimum may differ from your account. Never fund a test profile.

Troubleshooting
If the page is unavailable, check that the launcher window is still open and the laptop is online. After sleep or a network change, stop and restart the launcher if a quote fails. A busy port can indicate another NetDue copy is active. Only open the local address above. A Windows native Node service by itself cannot run live previews. The separate NetDue.html file is for recorded quotes and manual checks. Its setup dialog links to the local app.

This package was assembled for local use on this machine. It contains QEMU for Windows 11.2.0, Alpine Linux 3.23.7, Node.js 24.24.0 and the pinned @defuse-protocol/nearcom-cli 0.6.0 release. QEMU license texts are in runtime/COPYING and runtime/COPYING.LIB. The source archive contains the NetDue app and the Windows build recipe. Third-party software retains its own licenses. Do not publish the Windows runtime as a website.
