# NetDue

Can a contractor get at least 250 native USDC on Base using USDT on BNB Smart Chain, within a private spending cap? NetDue checks the quoted minimum, spending limit and exchange minimum. No wallet, recipient address or money is needed.

**[Get a live quote](https://crackdevs.github.io/NetDue/)** · [Confidential preview](https://crackdevs.github.io/NetDue/#confidential) · [Recorded example](https://crackdevs.github.io/NetDue/#recorded) · [Watch the product demo](https://crackdevs.github.io/NetDue/NetDue-Pitch.mp4)

## Check a confidential quote

1. Open **[Confidential](https://crackdevs.github.io/NetDue/#confidential)**, enter a 250 USDC target and a 256 USDT spending limit, and confirm the deposit minimum. No sign-in or wallet is needed.
2. Choose **Get confidential quote** and open **View quote breakdown**. Compare the initial minimum with the revised and rechecked amounts.
3. Lower the budget below the quoted input and raise it again. The result updates in the browser. In the Network panel, the only quote request should be one `POST /api/preview` with the body `{"goal":"250"}`. Your budget and deposit minimum stay in the tab.

The NetDue server checks Kraken’s USDC service on Base and requests [NEAR 1Click dry quotes](https://docs.near-intents.org/api-reference/oneclick/request-a-swap-quote) with `EXACT_INPUT`, `confidentiality: "basic"` and random preview addresses. The official SDK verifies signed amounts and timestamps. The confidentiality flag is outside the SDK’s signed fields, so the server separately checks the echoed request over HTTPS. No transfer is initiated and no settlement is proven.

NetDue’s server sees the target and network metadata. 1Click sees trial amounts and can infer the target. [Confidential settlement](https://docs.near-intents.org/integration/distribution-channels/1click-api/quickstart/confidential-swaps) would keep the swap off the public NEAR ledger. Operators can still see details. The deposit on BNB Smart Chain and payout on Base would be public and potentially linkable by amount and timing.

## Compare the public route

**Live quote** uses a public [LI.FI route](https://docs.li.fi/introduction/user-flows-and-examples/requesting-route-fetching-quote) restricted to NEAR Intents. Choose **Get live quote** to contact LI.FI and Kraken directly. Both receive network metadata. The first trial amount sent to LI.FI equals your numerical target.

Both web modes use 0.5% slippage. NetDue revises the input from the first quoted minimum, rounds up to cents and adds one cent. At that input, the lower of two fresh minimums must cover both the target and the deposit minimum. The quoted input must fit the budget. **BNB gas is separate.** Estimates clear within 60 seconds. If a provider is unavailable, NetDue shows the failure and leaves the choice of another mode to you.

## Test an expired withdrawal quote

Choose **Test a recorded route** in the website footer or open the [recorded example](https://crackdevs.github.io/NetDue/#recorded) and expand **View quote breakdown** → **Test the confidential route**. Change the final contract on a copy to `intents.near`. The check returns `CHECK_DESTINATION` at identical prices. Restore `intents.far` to see all three match. Run `node replay.mjs` to reproduce this check offline.

Only the recorded examples and optional CLI service check three `intents.far` withdrawals around a separate conversion quote. The web previews compare cross-chain estimates. The prices can differ and no preview confirms exchange credit.

## Try the offline app

Open **NetDue.html** directly in a current browser with JavaScript enabled. No installation is required. An HTML preview pane that disables scripts will not run the checker.

1. In **Recorded quotes**, keep the 250 USDC example and choose **Try 255 USDT**. The cap falls below the maximum. Choose **Try 256 USDT** to pass both checks.
2. Select **View quote breakdown** to compare all three withdrawals and the exact conversion maximum. Change **Deposit minimum** to 250.009849. The rechecked minimum now falls short by exactly 0.000001 USDC. No new quote is requested.
3. In **Why the quoted minimum matters**, expand all seven examples. At 2.53 USDC the expected amount was 2.525200, but the minimum was 2.499948. Three of the seven selected cases had this pattern. This is a teaching sample and cannot measure the probability of loss.
4. In **Check my numbers**, choose native USDC on Base and enter the target, cap, current deposit minimum, expected amount, minimum output and maximum input. Confirm that the quotes and route match. Missing limits remain unknown. This mode cannot authenticate quotes or detect their expiry.

The recorded examples are from 28 December 2026. They use the original observation time for historical comparisons only. No recorded quote is valid for a payment. Trial caps are illustrative. Both offline modes make zero background HTTP requests. Following external reference links opens the linked websites.

Switching modes retains drafts in this tab and clears the confirmation checkbox. **Reset** restores the selected example or clears a manual entry. Reloading starts over. The moon button switches themes. Motion follows the browser’s reduced motion setting. **Copy quote** copies quote figures, excluding the private cap and deposit minimum.

The folded N, custom lettering, token illustration and image prompt are in `assets/`. Both builds embed the assets. All text uses the system font.

## Optional CLI preview

### GitHub Codespaces for source users

[Create or resume a Codespace](https://codespaces.new/Crackdevs/NetDue?quickstart=1). If NetDue does not open automatically, open **Ports** → **4197** in your browser. Keep the port [private](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace) and choose **Request fresh preview**. GitHub hosts the checker and temporary profile and processes your target. Stop and delete the Codespace when finished to limit [compute and storage costs](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces).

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

The GitHub Pages frontend uses `docs/`. The confidential endpoint is a separate Node function in `netlify/functions/preview.mjs` backed by `netlify/preview.mjs` and the official 1Click SDK 0.1.26. Set `NETDUE_NEAR_1CLICK` as a production Functions secret in Netlify. Keep it out of source, HTML and browser settings. The function accepts the origin `https://crackdevs.github.io` only. Set `PREVIEW_ORIGIN` in `build.py` to the function host before building.

```sh
npm ci --prefix netlify --ignore-scripts
npm run test:service
python build.py --site-dir docs
node --test public-route.test.mjs confidential-route.test.mjs
python check_website.py
```

The browser test simulates provider failures by default. To test a configured site, use `--live` for LI.FI, `--confidential-live` for 1Click, or both. The confidential test requires the allowed Pages origin.

```sh
python check_website.py --url https://crackdevs.github.io/NetDue/ --live --confidential-live --expiry
```

## Package the offline demo

Run `python release.py --out ../release --pitch docs/NetDue-Pitch.mp4` with a local pitch video. This builds `NetDue-Website.zip` with the recorded and manual checker, a source download and the video. Keep the Windows runtime private. Its build instructions are in [windows/BUILD.md](windows/BUILD.md).

## References

- [Official near.com CLI](https://www.npmjs.com/package/@defuse-protocol/nearcom-cli)
- [NEAR Intents and FAR visibility](https://docs.near-intents.org/api-reference/executions/transfer-an-asset-to-another-near-intents-account)
- [Kraken deposit minimums](https://support.kraken.com/articles/360000292886-cryptocurrency-deposit-fees-and-minimums) and [public component status](https://status.kraken.com/api/v2/components.json)
- [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon)

NetDue is independent of NEAR and Kraken.
