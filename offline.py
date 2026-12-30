"""Exercise both self-contained builds from disk with Chromium's network offline."""
import json
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parent
OBSERVATIONS = json.loads((ROOT / "evidence/comparison.json").read_text(encoding="utf-8"))["rows"]
PAGES = ("NetDue.html", "index.html")
WIDTHS = (320, 390, 1280)
PASS = "Target and budget met"
KRAKEN_HINT = "Kraken · Dec 2026"
MAXIMUM = "255.330999768089775327"


def usdc(units):
    whole, fraction = divmod(int(units), 1_000_000)
    return f"{whole}.{fraction:06d}"


def verify(page, expected):
    expect(page.locator("#verdict")).to_have_text(expected)
    page.wait_for_function(
        "text => document.querySelector('#announcement').textContent.includes(text)", arg=expected
    )
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
        "Horizontal overflow", page.viewport_size, page.locator("#result").inner_text()
    )


def layout(page):
    # Read both rects in a single frame while details may be scrolling into view.
    form, decision = page.evaluate("""() => ['inputs','result'].map(id =>
        document.getElementById(id).getBoundingClientRect().toJSON())""")
    width = page.viewport_size["width"]
    for box in (form, decision):
        assert box and box["width"] > 0 and 0 <= box["x"] <= width - box["width"] + 1, box
    if width == 1280:
        assert decision["x"] >= form["x"] + form["width"] - 1, (form, decision)
    else:
        assert decision["y"] >= form["y"] + form["height"] - 1, (form, decision)
    assert page.locator("input,select").evaluate_all(
        "fields => fields.every(field => field.labels.length > 0)"
    )
    assert page.locator('#announcement[role="status"][aria-live="polite"][aria-label]').count() == 1


def tab_to(page, selector):
    """Use the actual tab order. A field may delegate its focus ring to the input box."""
    for _ in range(55):
        page.keyboard.press("Tab")
        if page.locator(selector + ":focus-visible").count():
            break
    else:
        raise AssertionError(f"Tab did not reach {selector}")
    assert page.locator(selector).evaluate("""el => {
        const hasRing = node => {
            if (!node) return false;
            const css = getComputedStyle(node);
            return (css.outlineStyle !== 'none' && parseFloat(css.outlineWidth) > 0)
                || css.boxShadow !== 'none';
        };
        return hasRing(el) || hasRing(el.closest('.box')) || hasRing(el.parentElement);
    }"""), f"Missing keyboard focus indicator on {selector}"


def appearance(page):
    """Exercise color changes with motion reduced at each supported width."""
    page.emulate_media(reduced_motion="reduce")
    assert page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")
    tab_to(page, "#theme")
    expect(page.locator("#theme")).to_have_accessible_name(re.compile(r"\S"))
    for key, theme in (("Enter", "dark"), ("Space", "light")):
        page.keyboard.press(key)
        expect(page.locator("html")).to_have_attribute("data-theme", theme)
        expect(page.locator("#theme")).to_be_focused()
        verify(page, PASS)
        layout(page)
        assert page.evaluate("""() => {
            const moving = document.getAnimations().filter(a => a.playState === 'running');
            return moving.every(a => a.effect.getComputedTiming().activeDuration <= 20);
        }"""), "Reduced-motion mode left an animation playing"
    page.emulate_media(reduced_motion="no-preference")


def close_dialog(page, opener):
    expect(page.locator("#guide")).to_be_visible()
    assert page.locator("#guide").evaluate("d => d.contains(document.activeElement)")
    page.keyboard.press("Escape")
    expect(page.locator("#guide")).to_be_hidden()
    expect(page.locator(opener)).to_be_focused()


def keyboard_and_setup(page):
    assert not page.is_visible("#new") and not page.is_visible("#go")
    tab_to(page, "#privacyOpen")
    page.keyboard.press("Enter")
    expect(page.locator("#safety")).to_be_visible()
    expect(page.locator("#safety")).to_contain_text("intents.far")
    close_dialog(page, "#privacyOpen")
    tab_to(page, "#helpOpen")
    page.keyboard.press("Enter")
    assert page.is_visible("#guide") and page.is_visible("#how")
    close_dialog(page, "#helpOpen")
    tab_to(page, "#demo")
    tab_to(page, "#own")
    tab_to(page, "#setup")
    page.keyboard.press("Enter")
    assert page.is_visible("#guide") and page.is_visible("#install")
    assert "127.0.0.1:4197" in page.locator("#install").inner_text()
    expect(page.locator("#install")).to_contain_text("Start-NetDue.cmd")
    expect(page.locator('#install a[href="http://127.0.0.1:4197/#fresh"]')).to_be_visible()
    close_dialog(page, "#setup")
    assert page.locator("#demo").get_attribute("aria-pressed") == "true"
    tab_to(page, '[data-n="2"]')
    page.keyboard.press("Enter")
    verify(page, PASS)
    tab_to(page, "#tryCap")
    page.keyboard.press("Space")
    assert page.input_value("#cap") == "255"
    verify(page, "Budget exceeded")
    page.keyboard.press("Enter")
    assert page.input_value("#cap") == "256"
    verify(page, PASS)
    tab_to(page, "#cap")
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.insert_text("255")
    verify(page, "Budget exceeded")
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.insert_text("256")
    verify(page, PASS)
    tab_to(page, "#floorInfo")
    page.keyboard.press("Enter")
    expect(page.locator("#minimumInfo")).to_be_visible()
    expect(page.locator("#minimumInfo")).to_contain_text("2.50")
    close_dialog(page, "#floorInfo")
    tab_to(page, "#floor")
    verify(page, PASS)
    tab_to(page, "#privacy summary")
    page.keyboard.press("Enter")
    assert page.is_visible("#trace") and page.locator("#trace").inner_text().strip()
    text = page.locator("#privacy").inner_text()
    for item in ("cap", "exchange minimum", "random destination", "FAR", "public NEAR", "Base"):
        assert item in text, text
    page.keyboard.press("Space")
    assert not page.is_visible("#trace")
    tab_to(page, "#costHelp")
    page.keyboard.press("Enter")
    expect(page.locator("#precise")).to_be_visible()
    expect(page.locator("#precise")).to_contain_text("255.330999768089775327")
    close_dialog(page, "#costHelp")


def copy_quote(page, *, keyboard=False, revised="250.009848", lower="250.009848"):
    """Capture the public quote only. Never touch the operating system clipboard."""
    page.evaluate("""() => {
        window.copiedQuote = null;
        Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{
            writeText: async text => {window.copiedQuote = text}
        }});
    }""")
    if keyboard:
        tab_to(page, "#copy")
        page.keyboard.press("Enter")
    else:
        page.click("#copy")
    expect(page.locator("#copy")).to_contain_text("Quote copied")
    copied = page.evaluate("window.copiedQuote")
    for part in ("247.495248", f"Revised minimum {revised}", "Rechecked minimum 250.009848",
                 f"Lower minimum {lower}", f"Maximum up front {MAXIMUM}", "Preview only."):
        assert part in copied, (part, copied)
    assert not re.search(r"\b256(?:\.0+)? USDT|\b2\.50* USDC", copied), copied
    assert not re.search(r"\b(cap|budget|threshold)\b|spending limit|deposit minimum", copied, re.I), copied
    return copied


def copy_fallback(page, copied):
    """A denied clipboard must expose the same, fully selected, read-only quote."""
    page.evaluate("""() => {
        window.copiedQuote = null;
        Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{
            writeText: async () => {throw new DOMException('Denied', 'NotAllowedError')}
        }});
    }""")
    page.click("#copy")
    field = page.locator("textarea#quoteText")
    expect(field).to_be_visible()
    expect(field).to_have_value(copied)
    assert field.evaluate("""el => el.readOnly && el.selectionStart === 0 &&
        el.selectionEnd === el.value.length"""), "Manual copy must select the entire quote"
    assert page.evaluate("window.copiedQuote === null")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def copy_cleared(page):
    field = page.locator("#quoteText")
    expect(field).to_be_hidden()
    assert field.evaluate_all("els => els.every(el => !el.value && !el.textContent.trim())"), (
        "Hidden clipboard fallback still contains the previous quote"
    )


def evidence(page):
    expect(page.locator("#comparison")).to_be_hidden()
    tab_to(page, "#breakdown")
    page.keyboard.press("Enter")
    expect(page.locator("#comparison")).to_be_visible()
    expect(page.locator("#breakdown")).to_have_attribute("aria-expanded", "true")
    expect(page.locator("#repeatNote")).to_contain_text("intents.far")
    before_after = page.locator("#routeRows").text_content()
    for value in ("247.495248", "252.54", "250.009848"):
        assert value in before_after, before_after
    assert "255.330999768089775327" in page.locator("#result").text_content()
    expect(page.locator("#fullPrice")).to_have_text("255.330999768089775327 USDT")
    expect(page.locator("#figures")).to_contain_text("≈ 255.331")
    copied = copy_quote(page, keyboard=True)
    assert "Recorded" in copied
    copy_fallback(page, copied)
    page.click("#hideBreakdown")
    expect(page.locator("#comparison")).to_be_hidden()
    copy_cleared(page)
    page.click("#breakdown")
    copy_fallback(page, copied)
    page.click('[data-n="0"]')
    copy_cleared(page)
    page.click('[data-n="2"]')
    if not page.is_visible("#comparison"):
        page.click("#breakdown")
    for cap, expected in (("255", "Budget exceeded"), ("256", PASS)):
        page.fill("#cap", cap)
        verify(page, expected)
        expect(page.locator("#comparison")).to_be_visible()
        assert page.locator("#routeRows").text_content() == before_after
    assert not page.locator("#cases").evaluate("d => d.open")
    tab_to(page, "#cases > summary")
    page.keyboard.press("Enter")
    assert page.locator("#cases").evaluate("d => d.open")
    assert "0.000052" in page.locator("#cases").inner_text()
    rows = page.locator("#historyRows tr:visible")
    collapsed = rows.count()
    assert 0 < collapsed < 7
    for value in ("2.525200", "2.499948", "2.509848"):
        assert value in page.locator("#historyRows").inner_text()
    tab_to(page, "#more")
    page.keyboard.press("Enter")
    assert page.locator("#more").get_attribute("aria-expanded") == "true"
    assert rows.count() == len(OBSERVATIONS) == 7
    assert page.locator("#historyRows tr.warn").count() == 3
    for row, original in zip(rows.all(), OBSERVATIONS):
        values = row.text_content()
        for amount in (original["amount"], usdc(original["expected"]), usdc(original["minimum"])):
            assert amount in values, (original, values)
    verify(page, PASS)
    page.keyboard.press("Space")
    assert page.locator("#more").get_attribute("aria-expanded") == "false"
    assert rows.count() == collapsed
    tab_to(page, "#breakdown")
    page.keyboard.press("Space")
    expect(page.locator("#comparison")).to_be_hidden()
    expect(page.locator("#breakdown")).to_have_attribute("aria-expanded", "false")
    assert "250.009848" in page.locator("#routeRows").text_content()


def recorded(page):
    for i in range(3):
        page.click(f'[data-n="{i}"]')
        verify(page, PASS)
        expect(page.locator("#repeatNote")).to_contain_text("intents.far")
        expect(page.locator("#floorHint")).to_have_text(KRAKEN_HINT)
        page.fill("#cap", "1")
        verify(page, "Budget exceeded")
    page.fill("#cap", "255.330999768089775326")
    verify(page, "Budget exceeded")
    expect(page.locator("#explain")).to_contain_text("0.000000000000000001 USDT over budget")
    expect(page.locator("#figures")).not_to_contain_text("≈")
    page.fill("#cap", "255.330999768089775327")
    verify(page, PASS)
    page.fill("#floor", "250.009849")
    verify(page, "Minimum too low")
    expect(page.locator("#floorHint")).to_have_text("Your minimum")
    assert page.is_visible("#higher") and page.locator("#higher").inner_text().strip()
    page.fill("#cap", "255.330999768089775326")
    verify(page, "Both limits missed")
    for value in ("2.5", "2.50"):
        page.fill("#floor", value)
        verify(page, "Budget exceeded")
        expect(page.locator("#floorHint")).to_have_text(KRAKEN_HINT)
    page.fill("#cap", "255.3309997680897753271")
    verify(page, "Cannot verify")
    expect(page.locator("#cap")).to_have_attribute("aria-invalid", "true")
    tab_to(page, "#reset")
    page.keyboard.press("Enter")
    verify(page, PASS)
    expect(page.locator("#cap")).to_have_value("256")
    expect(page.locator("#cap")).not_to_have_attribute("aria-invalid", "true")


def manual(page):
    page.click("#own")
    assert page.locator("#own").get_attribute("aria-pressed") == "true"
    verify(page, "Enter your quote")
    layout(page)
    page.select_option("#asset", "other")
    verify(page, "Network mismatch")
    page.select_option("#asset", "base")
    fields = dict(target="2.50", cap="2.6", floor="2.50", est="2.5052", maxIn="2.57")
    for name, value in fields.items():
        page.fill("#" + name, value)
    expect(page.locator("#floorHint")).not_to_contain_text("Kraken")
    page.check("#verified")
    verify(page, "Cannot verify")
    page.fill("#minOut", "2.480148")
    verify(page, "Minimum too low")
    page.fill("#minOut", "2.499999")
    verify(page, "Minimum too low")
    page.fill("#cap", "2.569999999999999999")
    verify(page, "Both limits missed")
    page.fill("#cap", "2.6")
    page.fill("#minOut", "2.50")
    verify(page, PASS)
    page.fill("#cap", "2.569999999999999999")
    verify(page, "Budget exceeded")
    page.fill("#cap", "2.570000000000000000")
    verify(page, PASS)
    for field, value in (
        ("maxIn", ""), ("minOut", ""), ("minOut", "2.9"), ("minOut", "0"),
        ("minOut", "2.5000001"), ("maxIn", "2.5700000000000000001"),
    ):
        previous = page.input_value("#" + field)
        page.fill("#" + field, value)
        verify(page, "Cannot verify")
        page.fill("#" + field, previous)
        verify(page, PASS)
    amounts = {k: page.input_value("#" + k) for k in (*fields, "minOut", "asset")}
    page.click("#demo")
    verify(page, PASS)
    page.click("#own")
    for k, original in amounts.items():
        expect(page.locator("#" + k)).to_have_value(original)
    if not page.is_checked("#verified"):
        page.check("#verified")
    verify(page, PASS)
    page.uncheck("#verified")
    expect(page.locator("#verdict")).not_to_have_text(PASS)
    page.click("#reset")
    verify(page, "Enter your quote")
    for key in amounts:
        expect(page.locator("#" + key)).to_have_value("")
    expect(page.locator("#verified")).not_to_be_checked()
    page.click("#demo")
    verify(page, PASS)


def run(browser, filename, width):
    errors, requests = [], []
    context = browser.new_context(offline=True, viewport={"width": width, "height": 945})
    context.set_default_timeout(5000)
    context.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        page.goto((ROOT / filename).as_uri())
        assert not page.evaluate("navigator.onLine")
        assert page.locator("h1").inner_text() == "Will enough arrive?"
        verify(page, PASS)
        expect(page.locator("html")).to_have_attribute("data-theme", "light")
        layout(page)
        appearance(page)
        keyboard_and_setup(page)
        evidence(page)
        recorded(page)
        manual(page)
        page.goto("about:blank")
        page.goto((ROOT / filename).as_uri() + "#fresh")
        expect(page.locator("#demo")).to_have_attribute("aria-pressed", "true")
        expect(page.locator("#go")).to_be_hidden()
        expect(page.locator("#setup")).to_be_visible()
        verify(page, PASS)
        assert page.evaluate("localStorage.length === 0 && sessionStorage.length === 0")
        assert not errors and not requests, (errors, requests)
        print(f"PASS {filename} at {width}px, themes, reduced motion, keyboard, "
              "evidence, quote copying and fallback, manual reset and retention, exact limits, zero HTTP requests")
    except Exception:
        print(f"FAIL {filename} at {width}px", errors, requests)
        raise
    finally:
        context.close()


if __name__ == "__main__":
    executable = os.environ.get("NETDUE_CHROMIUM")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=executable, headless=True)
        try:
            for name in PAGES:
                for width in WIDTHS:
                    run(browser, name, width)
        finally:
            browser.close()
