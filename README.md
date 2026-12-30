# NetDue

Can a contractor get at least 250 native USDC on Base using USDT on BNB Smart Chain, within a private spending cap? NetDue checks the quoted minimum, spending limit and exchange minimum. No wallet, recipient address or money is needed.

**[Get a live quote](https://crackdevs.github.io/NetDue/)** · [Confidential preview](https://crackdevs.github.io/NetDue/#confidential) · [Recorded example](https://crackdevs.github.io/NetDue/#recorded) · [Watch the product demo](https://crackdevs.github.io/NetDue/NetDue-Pitch.mp4)

## Try the confidential preview in a browser

1. Open **[Confidential](https://crackdevs.github.io/NetDue/#confidential)** and choose **Open GitHub Codespaces**. Sign in and create or resume your own Codespace. The first setup installs the locked dependencies and starts the checker. No wallet, desktop app or project API key is needed.
2. If the preview does not open automatically, choose **Ports** in the bottom panel, find **4197** and click **Open in Browser**. Keep the port [private](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace).
3. Choose **Request fresh preview**. Allow a minute or more. In the breakdown, look for the initial, revised and repeated withdrawal minimums and the contract `intents.far`. Lower the budget below the quoted maximum and raise it again. In the browser’s Network panel, check that only the target went to `/check` and changing the budget made no new request.
4. Stop your Codespace at [github.com/codespaces](https://github.com/codespaces) when finished. Delete it if you do not need the storage. GitHub may bill [compute and storage](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces) beyond your allowance.

The public site links to a single-user checker running in your GitHub environment. It cannot run the Linux CLI on GitHub Pages. GitHub handles the target and hosts the temporary profile. Quote operators see trial amounts and can infer the target. The budget and deposit minimum stay in the browser. A payout on Base would be public. Keep any wallet or real account out of the Codespace. For a check on your own hardware, use the local instructions below.

**No GitHub account or provider unavailable?** [Try the dated example](https://crackdevs.github.io/NetDue/#recorded). Compare 255 and 256 USDT for a 250 USDC target. Open **View quote breakdown** and expand **Test the confidential route**. Change the last contract on a copy to `intents.near`. The contract check rejects it with `CHECK_DESTINATION` at exactly the same prices. Change it back to `intents.far` to see all three match. These prices have expired. No network quote is made.

### Why a payer would use this

The payment team can check a contractor’s net amount without disclosing its ceiling to a quote service. Keeping the budget in the browser works on every route. The confidential route adds a separate property. It keeps internal activity off the public NEAR ledger. NetDue checks that the quoted route still has that property after the amount has changed. A real payment could still be linked to public deposits and withdrawals by amount and timing.

The working scope is pre-payment checks. The public page never holds a shared provider profile. Directly embedding 1Click confidential quotes would require [provider registration and access](https://docs.near-intents.org/security-compliance/terms-of-service). No registration or production access is claimed here.

## Get a live quote on the website

Enter your USDC target, USDT spending limit and receiving exchange’s deposit minimum. Choose **Get live quote**, then **View quote breakdown**. Change the spending limit or deposit minimum to recalculate in the browser. Only the button requests new estimates.

The website checks Kraken’s public USDC service status on Base and requests an address-free [LI.FI route](https://docs.li.fi/introduction/user-flows-and-examples/requesting-route-fetching-quote) restricted to the NEAR Intents bridge. Your browser sends trial USDT amounts directly to LI.FI. The first equals your numerical target. LI.FI can infer the target, and both providers see network metadata. The spending limit and deposit minimum stay in the tab. No wallet or transaction data is requested.

NetDue estimates a revised input from the initial minimum, rounds up to cents and adds one cent. Two fresh requests at that fixed input use 0.5% slippage. The lower quoted output must meet the higher of the target and deposit minimum. The input must fit the USDT cap. **BNB gas is separate.** The website clears estimates within 60 seconds. Routes depend on amount, liquidity, provider availability and [request limits](https://docs.li.fi/api-reference/rate-limits). If a route is unavailable the website explains the failure. It never substitutes historical prices.

The web estimate is a public cross-chain route. The separate Codespaces and local previews and the recorded examples below use a confidential conversion and a withdrawal. Their quotes can differ. Neither flow signs a payment or confirms exchange credit.

## How to check the confidential route

Open **View quote breakdown** in the 250 USDC example. The initial, revised and repeated withdrawal quotes all name `intents.far`. NetDue requires this NEAR Intents contract for every withdrawal preview. A cheaper quote on a different route cannot pass the check. Run `node replay.mjs` with Node.js 24 to see the three contract names. In each example, the replay changes the final contract on a copy and gets `CHECK_DESTINATION` with identical prices.

This checks the provider’s quote fields. It does not prove that a confidential transfer happened. NetDue uses a random preview destination, never signs a payment and charges no fees. The user’s budget and exchange minimum stay in the browser. The privacy section below explains who can see the rest.

## Try the offline app

Open **NetDue.html** directly in a current browser with JavaScript enabled. No installation is required. An HTML preview pane that disables scripts will not run the checker.

1. In **Recorded quotes**, keep the 250 USDC example and choose **Try 255 USDT**. The cap falls below the maximum. Choose **Try 256 USDT** to pass both checks.
2. Select **View quote breakdown** to compare all three withdrawals and the exact conversion maximum. Change **Deposit minimum** to 250.009849. The rechecked minimum now falls short by exactly 0.000001 USDC. No new quote is requested.
3. In **Why the quoted minimum matters**, expand all seven examples. At 2.53 USDC the expected amount was 2.525200, but the minimum was 2.499948. Three of the seven selected cases had this pattern. This is a teaching sample and cannot measure the probability of loss.
4. In **Check my numbers**, choose native USDC on Base and enter the target, cap, current deposit minimum, expected amount, minimum output and maximum input. Confirm that the quotes and route match. Missing limits remain unknown. This mode cannot authenticate quotes or detect their expiry.

The recorded examples are from 28 December 2026. They use the original observation time for historical comparisons only. No recorded quote is valid for a payment. Trial caps are illustrative. Both offline modes make zero background HTTP requests. Following external reference links opens the linked websites.

Switching modes retains drafts in this tab and clears the confirmation checkbox. **Reset** restores the selected example or clears a manual entry. Reloading starts over. The moon button switches themes. Motion follows the browser’s reduced motion setting. **Copy quote** copies quote figures, excluding the private cap and deposit minimum.

The folded N, custom lettering, token illustration and image prompt are in `assets/`. Both builds embed the assets. All text uses the system font.

## Request a local confidential preview

### Windows launcher

Extract the separate Windows package. Keep **Start-NetDue.cmd** beside its runtime folder and double-click it. The launcher uses Python 3.11 or later and Windows Hypervisor Platform (WHPX) to run the quote service in a local Linux guest. The official near.com CLI 0.6.0 requires POSIX file ownership and mode checks and cannot run this flow on native Windows.

Once the launcher is ready, open [Fresh preview](http://127.0.0.1:4197/#fresh). Set your target and choose **Request fresh preview**. Opening the link only selects the tab. No quote request is sent until you press the button. Keep the launcher running until the check finishes.

### Linux or macOS from source

Use Node.js 24 and npm. For an existing Linux environment on Windows, keep project files in the Linux filesystem. WSL and macOS were not tested here.

Run from the extracted NetDue folder.

```sh
npm ci --ignore-scripts --no-fund --no-audit
node server.mjs
```

Open **http://127.0.0.1:4197/**, choose **Fresh preview**, enter a net target from 2.50 to 99999.999999 and choose **Request fresh preview**. Allow a minute or more. Finish the check before stopping the service with Ctrl+C. The file version shows setup instructions.

The browser posts only a decimal target string, for example `{"goal":"250"}`. Use Chrome’s Network panel to inspect the request. Change only the spend cap and observe the local result change without another request. A higher exchange minimum changes the comparison locally. To get a quote for that amount, deliberately copy it into the target and request again. That action discloses the new target.

The single-user service binds to 127.0.0.1. Do not publish it. It checks Kraken’s public USDC on Base status, verifies the pinned CLI, initializes and authenticates an isolated test profile and checks for an empty balance. It generates a random destination, previews the nominal withdrawal, estimates a revised amount rounded up to a cent, previews the revision, requests an exact-output conversion for that amount and repeats the withdrawal. It checks the empty balance again, logs out and removes the disposable files on completion or handled failure. Never fund this profile. No payment is signed or authorized.

If the network, provider, required terms or status check is unavailable, no fresh pass is shown. Use **Open recorded quotes** to switch explicitly. If a preview expires, the amounts are cleared. Each attempt uses a new temporary profile. The optional CLI command `node live.mjs --plan 250` makes a real preview request and prints the selected fields to the terminal.

## Compare the local preview terms

- USDC uses 6 decimals and the source USDT uses 18. The policy uses integer base units. Both the revised and repeated withdrawal minimums must meet the higher of the target and the stated exchange minimum. The displayed minimum is the lower of those two quotes.
- The full maximum input must fit the cap. It is a funding requirement. Final spend can differ. The revised amount may not be the cheapest one. The ≈ symbol indicates a compact, rounded display. Select **Maximum up front** for all 18 decimals. When the amounts are less than 0.001 USDT apart, both display at full precision with trailing zeros trimmed. Decisions always use the original integers.
- All four observations must be in order and less than 120 seconds old, with more than 15 seconds until each deadline. The status reading must be less than 5 minutes old. Token IDs, networks, temporary account, random destination, exact quantities, conversion type and the withdrawal contract are checked. Unexpected fields or missing limits cannot establish a valid comparison.
- The 250 case in `evidence/repeat.json` started at a 247.495248 minimum. A 252.540000 withdrawal quoted 250.009848 minimum, including on repeat. The maximum was 255.330999768089775327 USDT. The older text in `evidence/verification.txt` describes a **separate** prior Linux run. Never mix quotes from different runs.
- Terms can change between conversion and withdrawal. No preview proves settlement, savings, account eligibility or exchange credit.

## Local preview privacy

The browser compares the spending cap and exchange minimum in memory. The app writes no financial values to browser storage. The quote provider can see the disposable profile, trial amounts, random destination and network metadata. A target may be inferred. The public status request gives Kraken network metadata. FAR keeps internal activity off the public NEAR chain. Its operators and service providers can see details. A later Base withdrawal would be public and could be linked by amount and timing. Local budget checks are independent of FAR access controls.

## Build and test

Edit `template.html.in`, `styles.css`, `app.mjs`, `policy.mjs` or `candidate.mjs`, then regenerate both pages. Use Python 3.9 or later for the build. Install the locked dependencies with the npm command above before running the combined tests.

```sh
python build.py
node --test policy.test.mjs
node benchmark.mjs
node replay.mjs
npm test
```

The first Node test suite checks historical evidence and the decision policy. The benchmark uses the seven selected withdrawals in `evidence/boundary.json`. Replay uses the three four-quote plans. The combined suite adds local HTTP tests, simulated Codespaces forwarding and an injected CLI test double. Tests do not use the provider. Keep `captures/` and `evidence/` unchanged.

Browser checks require Python Playwright and Chromium. Use an isolated Python environment.

```sh
python -m pip install playwright
python -m playwright install chromium
python offline.py
python verify.py --isolated
```

Alternatively set `NETDUE_CHROMIUM` to a Chrome or Chromium executable. Both scripts use the browser headlessly at 320, 390 and 1280 CSS pixels. The first opens both HTML builds with internet access disabled. The second supplies the local service page and deterministic preview responses directly to the browser. It can run alongside the Windows launcher. To test through a real local HTTP server, free port 4197 and run `python verify.py` without the flag. Both versions intercept quote requests and cannot verify provider uptime.

## Build and test the website

Run the following from the Git checkout with Python and Playwright installed. The pitch video already lives in `docs/`. For a source-only archive, add your own `docs/NetDue-Pitch.mp4`.

```sh
python build.py --site-dir docs
node --test public-route.test.mjs
python check_website.py
python check_website.py --live --expiry
```

The browser test simulates an unavailable status feed by default. Only `--live` contacts the providers. Use `--url https://crackdevs.github.io/NetDue/` to check the published site. GitHub Pages serves only `main:/docs`. Rebuild that folder whenever you change the frontend. The local server is never deployed.

## Package the offline demo

Run `python release.py --out ../release --pitch docs/NetDue-Pitch.mp4` to regenerate the offline pages, check the source archive and build `NetDue-Website.zip`. This offline package contains the recorded and manual checker as `index.html`, a source download and the video. For the hosted version with live quotes and the Codespaces link, deploy `docs/`. Keep the Windows runtime private. Its build instructions are in [windows/BUILD.md](windows/BUILD.md).

## References

- [Official near.com CLI](https://www.npmjs.com/package/@defuse-protocol/nearcom-cli)
- [NEAR Intents and FAR visibility](https://docs.near-intents.org/api-reference/executions/transfer-an-asset-to-another-near-intents-account)
- [Kraken deposit minimums](https://support.kraken.com/articles/360000292886-cryptocurrency-deposit-fees-and-minimums) and [public component status](https://status.kraken.com/api/v2/components.json)
- [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon)

NetDue is independent of NEAR and Kraken.
