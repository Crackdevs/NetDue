"""Check the local HTML with intercepted previews. No quote provider is contacted."""
import argparse
from copy import deepcopy
import datetime as dt
import json
import os
from pathlib import Path
import subprocess

from playwright.sync_api import expect, sync_playwright

from offline import (
    KRAKEN_HINT, MAXIMUM, PASS, appearance, copy_cleared, copy_fallback,
    copy_quote, tab_to,
)


ROOT = Path(__file__).resolve().parent
ORIGIN = "http://127.0.0.1:4197"
SAMPLE = json.loads((ROOT / "evidence" / "repeat.json").read_text(encoding="utf-8"))
CASES = [
    ("ready", PASS),
    ("revised-lower", "Minimum too low"),
    ("missing-minimum", "Cannot verify"),
    ("missing-maximum", "Cannot verify"),
    ("service-missing-terms", "Cannot verify"),
    ("expired", "Refresh needed"),
    ("stale", "No usable route"),
    ("wrong-network", "No usable route"),
    ("wrong-profile", "No usable route"),
    ("wrong-recipient", "No usable route"),
    ("wrong-contract", "No usable route"),
    ("wrong-quantity", "No usable route"),
    ("out-of-order", "No usable route"),
    ("outage", "Live check unavailable"),
    ("expiry-after-load", PASS),
]


def fixture(case):
    """Retain historical amounts and rebase observation times for the test clock."""
    now = dt.datetime.now(dt.timezone.utc)

    def stamp(offset):
        return (now + dt.timedelta(seconds=offset)).isoformat(timespec="milliseconds")

    rows = deepcopy(SAMPLE["previews"])
    for index, row in enumerate(rows):
        row.update(at=stamp(index - 4), deadline=stamp(150))
    selection = dict(goalUSDC="250", availability="operational", readAt=stamp(-6))
    if case == "revised-lower":
        # The repeat meets 250, but the earlier revised quote is one base unit short.
        rows[1]["minAmountOut"] = "249999999"
    elif case == "expired":
        rows[0]["deadline"] = stamp(-3)
    elif case == "expiry-after-load":
        # Advance through the 15-second safety margin with the page clock.
        rows[0]["deadline"] = stamp(30)
    elif case == "stale":
        selection["readAt"] = stamp(-350)
    elif case == "wrong-network":
        rows[-1]["destinationChain"] = "bsc"
    elif case == "wrong-profile":
        rows[2]["sameProfile"] = False
    elif case == "wrong-recipient":
        rows[-1]["sameRecipient"] = False
    elif case == "wrong-contract":
        rows[1]["verifyingContract"] = "intents.near"
    elif case == "wrong-quantity":
        rows[-1]["amountIn"] = "252540001"
    elif case == "out-of-order":
        rows[2]["at"] = rows[1]["at"]
    elif case == "missing-minimum":
        del rows[-1]["minAmountOut"]
    elif case == "missing-maximum":
        del rows[2]["maxAmountIn"]
    return dict(rows=rows, selection=selection)


def check_layout(page, width):
    assert page.evaluate("document.documentElement.scrollWidth") <= width, width
    # Capture both relative positions before an animated scroll can move the viewport.
    form, result = page.evaluate("""() => ['inputs','result'].map(id =>
        document.getElementById(id).getBoundingClientRect().toJSON())""")
    if width >= 1000:
        assert form["x"] + form["width"] <= result["x"], "Cards overlap"
    else:
        assert form["bottom"] <= result["top"], ("Cards should stack", form, result)


def check_local_edits(page, requests):
    before = requests.copy()
    verdict = page.locator("#verdict")
    expect(page.locator("#comparison")).to_be_hidden()
    tab_to(page, "#breakdown")
    page.keyboard.press("Space")
    expect(page.locator("#comparison")).to_be_visible()
    expect(page.locator("#breakdown")).to_have_attribute("aria-expanded", "true")
    expect(page.locator("#repeatNote")).to_contain_text("intents.far")
    expect(page.locator("#floorHint")).to_have_text(KRAKEN_HINT)
    evidence = page.locator("#routeRows").text_content()
    # The conversion cap is in 18-decimal USDT, the minimum in 6-decimal USDC.
    for value, expected in [
        ("255", "Budget exceeded"),
        ("256", PASS),
        ("255.330999768089775326", "Budget exceeded"),
        ("255.330999768089775327", PASS),
        ("256", PASS),
    ]:
        page.fill("#cap", value)
        expect(verdict).to_have_text(expected)
        expect(page.locator("#comparison")).to_be_visible()
        assert page.locator("#routeRows").text_content() == evidence
        check_layout(page, page.viewport_size["width"])
    for value, expected in [
        ("250.009848", PASS),
        ("250.009849", "Minimum too low"),
        ("251", "Minimum too low"),
        ("2.5", PASS),
        ("2.50", PASS),
    ]:
        page.fill("#floor", value)
        expect(verdict).to_have_text(expected)
        hint = KRAKEN_HINT if value in ("2.5", "2.50") else "Your minimum"
        expect(page.locator("#floorHint")).to_have_text(hint)
        if value == "251":
            expect(page.locator("#higher")).to_be_visible()
            expect(page.locator("#higher")).to_contain_text("251")
            expect(page.locator("#target")).to_have_value("250")
            page.fill("#cap", "255")
            expect(verdict).to_have_text("Both limits missed")
            check_layout(page, page.viewport_size["width"])
            page.fill("#cap", "256")
            expect(verdict).to_have_text("Minimum too low")
    expect(page.locator("#higher")).to_be_hidden()
    page.fill("#cap", "255.3309997680897753271")
    expect(page.locator("#cap")).to_have_attribute("aria-invalid", "true")
    expect(verdict).to_have_text("Cannot verify")
    page.fill("#cap", "256")
    expect(page.locator("#cap")).not_to_have_attribute("aria-invalid", "true")
    expect(verdict).to_have_text(PASS)
    page.click("#theme")
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    expect(verdict).to_have_text(PASS)
    check_layout(page, page.viewport_size["width"])
    page.click("#theme")
    page.clock.fast_forward(1200)
    assert requests == before, "An edit triggered a network request"


def serve_root(route, isolated):
    if isolated:
        route.fulfill(path=ROOT / "index.html", content_type="text/html; charset=utf-8")
    else:
        route.continue_()


def launcher_link(browser, isolated=False):
    page = browser.new_page(service_workers="block", offline=isolated)
    requests = []

    def guard(route):
        request = route.request
        requests.append((request.method, request.url.split("#")[0]))
        if requests[-1] == ("GET", ORIGIN + "/"):
            serve_root(route, isolated)
        else:
            route.abort()

    page.route("**/*", guard)
    page.goto(ORIGIN + "/#fresh")
    expect(page.locator("#new")).to_have_attribute("aria-pressed", "true")
    expect(page.locator("#go")).to_be_visible()
    expect(page.locator("#go")).to_be_enabled()
    expect(page.locator("#target")).to_have_value("250")
    expect(page.locator("#verdict")).to_have_text("Ready to check")
    assert requests == [("GET", ORIGIN + "/")], requests
    page.close()


def exercise(browser, width, height, isolated=False):
    page = browser.new_page(viewport={"width": width, "height": height},
                            service_workers="block", offline=isolated)
    page.set_default_timeout(5000)
    page.clock.install()
    errors, requests, posts = [], [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda request: requests.append((request.method, request.url)))
    case = "initial"

    def intercept(route):
        request = route.request
        if request.url == ORIGIN + "/" and request.method == "GET":
            serve_root(route, isolated)
        elif request.url == ORIGIN + "/check" and request.method == "POST":
            posts.append((request.headers.get("content-type"), request.post_data))
            if case == "outage":
                route.fulfill(status=503, json={"error": "PREVIEW_UNAVAILABLE"})
            elif case == "service-missing-terms":
                route.fulfill(status=503, json={"error": "MISSING_TERMS"})
            else:
                route.fulfill(json=fixture(case))
        else:
            errors.append("Unexpected request " + request.url)
            route.abort()

    page.route("**/*", intercept)
    page.goto(ORIGIN + "/")
    expect(page.locator("#demo")).to_have_attribute("aria-pressed", "true")
    expect(page.locator("html")).to_have_attribute("data-theme", "light")
    appearance(page)
    tab_to(page, "#new")
    page.keyboard.press("Enter")
    expect(page.locator("#new")).to_have_attribute("aria-pressed", "true")
    expect(page.locator("#target")).to_have_value("250")
    tab_to(page, "#go")
    assert requests == [("GET", ORIGIN + "/")]
    verdict = page.locator("#verdict")
    for index, (case, expected) in enumerate(CASES, 1):
        with page.expect_request(ORIGIN + "/check"):
            if index == 1:
                page.keyboard.press("Enter")
            else:
                page.click("#go")
        expect(page.locator("#go")).to_be_enabled()
        expect(verdict, f"{width}px {case}").to_have_text(expected)
        assert len(posts) == index and posts[-1][0] == "application/json"
        assert json.loads(posts[-1][1]) == {"goal": "250"}
        check_layout(page, width)
        if case == "ready":
            expect(page.locator("#figures")).to_contain_text("255.330999768089775327")
            expect(page.locator("#routeRows")).to_contain_text("250.009848")
            check_local_edits(page, requests)
            if not page.is_visible("#comparison"):
                page.click("#breakdown")
            copy_fallback(page, copy_quote(page))
            page.fill("#target", "251")
            expect(page.locator("#comparison")).to_be_hidden()
            copy_cleared(page)
            expect(page.locator("#figures")).to_be_empty()
            expect(page.locator("#result")).not_to_contain_text("250.009848")
            page.fill("#target", "250")
            expect(verdict).not_to_have_text(PASS)
            assert len(posts) == index, "Changing the target must not submit the form"
        elif case == "revised-lower":
            expect(page.locator("#headline")).to_contain_text("249.999999")
            expect(page.locator("#explain")).to_contain_text("0.000001 USDC")
            page.fill("#cap", "258.123456789012345678")
            page.fill("#floor", "250.000001")
            expect(verdict).to_have_text("Minimum too low")
            if not page.is_visible("#comparison"):
                page.click("#breakdown")
            expect(page.locator("#repeatNote")).to_contain_text("intents.far")
            expect(page.locator("#routeRows")).to_contain_text("250.009848")
            copied = copy_quote(page, revised="249.999999", lower="249.999999")
            assert "258.123" not in copied and "250.000001" not in copied, copied
            copy_fallback(page, copied)
            page.click("#breakdown")
            copy_cleared(page)
            page.fill("#floor", "2.50")
            page.fill("#cap", "256")
            assert len(posts) == index, "Copying and editing must remain local"
        elif case == "outage":
            expect(page.locator("#fallback")).to_be_visible()
            tab_to(page, "#fallback")
            page.keyboard.press("Enter")
            expect(page.locator("#demo")).to_have_attribute("aria-pressed", "true")
            expect(verdict).to_have_text(PASS)
            page.click("#new")
        elif case == "expiry-after-load":
            expect(page.locator("#figures")).to_contain_text("255.330999768089775327")
            if not page.is_visible("#comparison"):
                page.click("#breakdown")
            expect(page.locator("#comparison")).to_be_visible()
            expect(page.locator("#repeatNote")).to_contain_text("intents.far")
            copy_fallback(page, copy_quote(page))
            page.clock.fast_forward(20000)
            expect(verdict).to_have_text("Refresh needed")
            expect(page.locator("#figures")).to_be_empty()
            expect(page.locator("#comparison")).to_be_hidden()
            expect(page.locator("#result")).not_to_contain_text("250.009848")
            expect(page.locator("#routeRows")).not_to_contain_text("250.009848")
            copy_cleared(page)
            for old_amount in ("247.495248", "250.009848", MAXIMUM):
                expect(page.locator("#comparison")).not_to_contain_text(old_amount)
                expect(page.locator("#announcement")).not_to_contain_text(old_amount)
                expect(page.locator("#precise")).not_to_contain_text(old_amount)
        else:
            expect(page.locator("#comparison")).to_be_hidden()
            expect(page.locator("#result")).not_to_contain_text("250.009848")
            copy_cleared(page)
        assert not errors, errors
    assert requests == [("GET", ORIGIN + "/")] + [("POST", ORIGIN + "/check")] * len(CASES)
    print(f"{width}x{height} passed {len(CASES)} intercepted previews, keyboard, layout, "
          "theme, reduced motion, local edits, both limits, lower minimum, copy, expiry and fallback")
    page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--isolated", action="store_true",
                        help="Use index.html from disk and mock all HTTP requests without starting a server")
    isolated = parser.parse_args().isolated
    process = None
    try:
        if not isolated:
            process = subprocess.Popen(
                ["node", "server.mjs"], cwd=ROOT, stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT, text=True, encoding="utf-8",
            )
            startup = process.stdout.readline()
            if ORIGIN not in startup:
                raise RuntimeError(startup or "Local server did not start")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv("NETDUE_CHROMIUM"))
            try:
                print("Chromium", browser.version, "isolated" if isolated else "local server")
                launcher_link(browser, isolated)
                for viewport in [(1280, 850), (390, 844), (320, 640)]:
                    exercise(browser, *viewport, isolated=isolated)
            finally:
                browser.close()
    finally:
        if process is not None:
            process.terminate()
            process.wait(timeout=10)


if __name__ == "__main__":
    main()
