"""Build the public source and static website with an explicit list of files."""
import argparse
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

from build import build, root

# Keep the private build brief, Windows binaries, local tests' working files,
# package caches, profiles and machine settings out of all public artifacts.
PROJECT = """
.gitignore .gitattributes README.md package.json package-lock.json build.py release.py
index.html NetDue.html template.html.in styles.css app.mjs
benchmark.mjs replay.mjs policy.mjs candidate.mjs live.mjs server.mjs
policy.test.mjs server.test.mjs verify.py offline.py
public-route.mjs public-route.test.mjs website.mjs check_website.py
confidential-route.mjs confidential-route.test.mjs
netlify.toml netlify/package.json netlify/package-lock.json netlify/preview.mjs
netlify/preview.test.mjs netlify/functions/preview.mjs netlify/public/index.html
codespace.mjs codespace.test.mjs .devcontainer/devcontainer.json .devcontainer/start.sh
assets/README.md assets/mark.svg assets/route.webp assets/wordmark.svg
captures/adaptive.json captures/check.json captures/contracts.json
captures/final.json captures/results.json captures/status.json captures/tests.txt
evidence/boundary.json evidence/comparison.json evidence/repeat.json evidence/verification.txt
windows/BUILD.md windows/README.txt windows/Start-NetDue.cmd windows/Stop-NetDue.cmd
windows/build_guest.py windows/bundle.py windows/guest.mjs windows/init.sh
windows/inputs.json windows/launcher.py windows/loaded.txt
""".split()


def archive(path, files):
    with ZipFile(path, 'w', compression=ZIP_DEFLATED, compresslevel=7) as z:
        for name, source in files.items():
            if not source.is_file() or source.is_symlink():
                raise ValueError('Missing or linked release file: ' + name)
            z.write(source, name)
    with ZipFile(path) as z:
        if z.testzip() is not None or set(z.namelist()) != set(files):
            raise ValueError('Invalid release archive')
        for name, source in files.items():
            if z.read(name) != source.read_bytes():
                raise ValueError('Archive mismatch: ' + name)


def package(output, video):
    if not video.is_file() or video.suffix.lower() != '.mp4':
        raise ValueError('Supply a local MP4 pitch')
    if output.resolve() == root.resolve():
        raise ValueError('Choose a separate output directory')
    build(output)
    source = output / 'NetDue-Source.zip'
    archive(source, {'NetDue/' + n: root / n for n in PROJECT})
    # This page has the review links but does not include the loopback HTTP client.
    standalone = output / 'NetDue.html'
    text = standalone.read_text(encoding='utf-8')
    if 'const localBuild = false' not in text or "connect-src 'self'" in text:
        raise ValueError('Only the standalone page can go in the static website')
    website = output / 'NetDue-Website.zip'
    archive(website, {
        'index.html': standalone,
        'NetDue-Source.zip': source,
        'NetDue-Pitch.mp4': video
    })
    print(f'Verified {len(PROJECT)} source files and three static website files.')


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--out', type=Path, default=root / 'release')
    args.add_argument('--pitch', required=True, type=Path)
    opts = args.parse_args()
    package(opts.out, opts.pitch)
