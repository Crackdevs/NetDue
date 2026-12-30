"""Produce portable, self-contained HTML pages from original dated snapshots."""
import argparse
import base64
import json
from pathlib import Path

root = Path(__file__).resolve().parent
# Replace only after the host is provisioned and the production key is installed.
# Never send amounts to a guessed or unclaimed hostname.
PREVIEW_ORIGIN = 'https://netdue-quotes.invalid'


def read(name):
    return (root / name).read_text(encoding="utf-8")


def load(name):
    return json.loads(read(name))


def embed(data):
    return json.dumps(data, separators=(",", ":")).replace("<", "\\u003c")


def asset(name, mime):
    raw = (root / "assets" / name).read_bytes()
    return f"data:{mime};base64," + base64.b64encode(raw).decode("ascii")


def linework():
    # Fine curved lines echo the engraving on a banknote.
    return "".join(
        f'<path d="M-120 {126+i*9} C330 {382+i*7}, 740 {-50+i*8}, '
        f'1120 {164+i*3} S1610 {-10+i*11}, 1840 {100-i*5}"/>'
        for i in range(22)
    )


def bundle(name):
    return "\n".join(
        line.removeprefix("export ") for line in read(name).splitlines()
        if not line.startswith("import ")
    )


def build(review_dir=None, site_dir=None):
    adaptive = load("captures/adaptive.json")
    repeat = load("evidence/repeat.json")
    status = load("captures/status.json")
    component, = [c for c in status["components"] if c["name"] == "USDC (USDC) - Base"]
    prior = dict(availability=component["status"], readAt=status["checkedUTC"])
    samples = []
    for i, (goal, cap) in enumerate([("2.50", "2.60"), ("100", "103"), ("250", "256")]):
        run = adaptive["previews"][4*i:4*i+4] if i < 2 else repeat["previews"]
        selection = prior if i < 2 else repeat["selection"]
        samples.append(dict(goal=goal, cap=cap, selection={
            "goalUSDC": goal, "availability": selection["availability"], "readAt": selection["readAt"]
        }, rows=run))

    comparison = load("evidence/comparison.json")
    assert comparison["optimistic"] == 3 and len(comparison["rows"]) == 7
    scripts = "\n".join(bundle(name) for name in ("candidate.mjs", "policy.mjs", "app.mjs"))
    page = (read("template.html.in")
            .replace("%%CSS%%", read("styles.css"))
            .replace("%%MARK%%", asset("mark.svg", "image/svg+xml"))
            .replace("%%WORDMARK%%", read("assets/wordmark.svg").replace('#0C2928', 'currentColor'))
            .replace("%%ROUTE%%", asset("route.webp", "image/webp"))
            .replace("%%LINES%%", linework())
            .replace("%%JS%%", scripts)
            .replace("%%SAMPLES%%", embed(samples))
            .replace("%%CASES%%", embed(comparison["rows"])))
    assert "%%" not in page
    for name, local in [("NetDue.html", False), ("index.html", True)]:
        html = page.replace("LOCAL_BUILD", "true" if local else "false").replace("WEB_BUILD", "false")
        if local:
            html = html.replace("default-src 'none'", "default-src 'none'; connect-src 'self'")
        (root / name).write_bytes(html.encode("utf-8"))

    if site_dir:
        # A separate, HTTPS-only browser build. Never publish the local CLI server.
        site_dir = Path(site_dir)
        if site_dir.resolve() == root.resolve():
            raise ValueError("Use a separate website directory")
        site_dir.mkdir(exist_ok=True, parents=True)
        public = (page.replace("LOCAL_BUILD", "false").replace("WEB_BUILD", "true")
                  .replace("default-src 'none'", "default-src 'none'; connect-src https://li.quest https://status.kraken.com " + PREVIEW_ORIGIN)
                  .replace("'use strict';", "'use strict';\n" + "\n".join(bundle(f) for f in
                           ("public-route.mjs", "confidential-route.mjs", "website.mjs")))
                  .replace('NETDUE_PREVIEW_ORIGIN', PREVIEW_ORIGIN)
                  .replace('<button id="localHelp"', '<a href="https://github.com/Crackdevs/NetDue" rel="noopener noreferrer" target="_blank">Source code</a>'
                           '<a href="./NetDue-Pitch.mp4">Pitch video</a><button id="localHelp"'))
        (site_dir / "index.html").write_bytes(public.encode("utf-8"))

    if review_dir:
        # Review only. The links are relative so no remote host is contacted.
        review_dir.mkdir(exist_ok=True, parents=True)
        standalone = read("NetDue.html")
        links = ('<a href="NetDue-Source.zip" download>Source code</a>'
                 '<a href="NetDue-Pitch.mp4">Pitch video</a>')
        review = standalone.replace('<button id="localHelp"', links + '<button id="localHelp"')
        (review_dir / "NetDue.html").write_bytes(review.encode("utf-8"))
        mark = read("assets/mark.svg").split(">",1)[1].split("</svg>")[0]
        letters = read("assets/wordmark.svg").split(">",1)[1].split("</svg>")[0]
        logo = ('<svg xmlns="http://www.w3.org/2000/svg" width="448" height="96" '
                'viewBox="0 0 224 48" role="img" aria-label="NetDue">\n'
                '<title>NetDue</title><g fill="none">' + mark + '</g>\n'
                '<g transform="translate(64 2)" fill="#0C2928">' + letters + '</g>\n</svg>\n')
        (review_dir / "NetDue-Logo.svg").write_bytes(logo.encode("utf-8"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--review-dir", type=Path, help="Also write a review page beside the source ZIP and video")
    parser.add_argument("--site-dir", type=Path, help="Build the live, address-free website in a separate directory")
    args = parser.parse_args()
    build(args.review_dir, args.site_dir)
