"""Exercise the hosted checker in Chromium. Use --live to contact LI.FI and Kraken."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent
opts = argparse.ArgumentParser(description=__doc__)
opts.add_argument('--url', help='Deployed HTTPS site. By default serve docs/ from a temporary loopback port.')
opts.add_argument('--live', action='store_true', help='Make real, address-free route and status requests.')
opts.add_argument('--widths', type=int, nargs='+', default=[1280, 390, 320])
opts.add_argument('--screens',type=Path)
opts.add_argument('--expiry',action='store_true')
args = opts.parse_args()
if args.url and not args.url.startswith('https://'):
    opts.error('Use an HTTPS site')
if args.screens:
    args.screens.mkdir(parents=True,exist_ok=True)

def check(browser,url,width):
    page = browser.new_page(viewport={'width':width,'height':900 if width>800 else 844},
                            reduced_motion='reduce',service_workers='block')
    failures, requests = [], []
    page.on('pageerror',lambda exc:failures.append(str(exc)[:150]))
    page.on('requestfailed',lambda r:print('failure',r.url.split('?')[0][:90],r.failure))
    page.on('console',lambda msg:print(msg.text[:220]) if msg.type=='error' else None)
    page.on('response',lambda r:print(r.status,r.url.split('?')[0][:90]) if r.status>=400 else None)
    def collect(req):
        if req.url.startswith(('https://status.kraken.com/','https://li.quest/')):
            requests.append(req)
    page.on('request',collect)
    if not args.live:
        page.route('https://status.kraken.com/**', lambda r:r.fulfill(status=503,body='{}',
                   headers={'Access-Control-Allow-Origin':'*'}))
        page.route('https://li.quest/**',lambda r:r.abort())
    def fit():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
    def snap(name):
        if args.screens:
            page.screenshot(path=str(args.screens / (name+str(width)+'.png')),full_page=True)
    try:
        page.goto(url,wait_until='domcontentloaded',timeout=60000)
        def el(i):return page.locator('#'+i)
        expect(el('new')).to_have_attribute('aria-pressed','true')
        expect(el('go')).to_be_visible()
        expect(el('verdict')).to_have_text('Ready to check')
        assert not requests and not failures,failures
        fit()
        snap('start')
        el('go').click()
        expect(el('go')).to_be_enabled(timeout=44000)
        print(width,'result:',el('verdict').inner_text(),el('headline').inner_text(),el('caption').inner_text(),flush=True)
        snap('result')
        fit()
        if args.live:
            expect(el('breakdown')).to_be_visible(timeout=2500)
            assert len(requests)==4 and requests[0].method=='GET'
            for req in requests[1:]:
                assert req.method=='POST' and req.url=='https://li.quest/v1/advanced/routes'
                assert set(req.post_data_json)=={'fromChainId','fromTokenAddress','fromAmount','toChainId','toTokenAddress','options'}
                assert req.post_data_json['options']=={'bridges':{'allow':['near']},'slippage':0.005}
            el('breakdown').click()
            expect(page.locator('#routeRows tr')).to_have_count(3)
            print('Quoted input',el('fullPrice').inner_text(), 'requests',len(requests),flush=True)
            fit()
            snap('details')
            el('cap').fill('1')
            assert el('verdict').inner_text() in ('Both limits missed','Budget exceeded')
            el('cap').fill('600')
            el('floor').fill('999')
            expect(el('verdict')).to_have_text('Minimum too low')
            el('floor').fill('2.50')
            assert len(requests)==4
            if args.expiry and width==args.widths[0]:
                expect(el('verdict')).to_have_text('Refresh needed',timeout=68000)
                expect(el('breakdown')).to_be_hidden()
                assert not el('routeRows').inner_text() and not el('fullPrice').inner_text()
                print('Expired and cleared')
        else:
            expect(el('headline')).to_have_text('Base status unconfirmed')
            expect(el('breakdown')).to_be_hidden()
            assert len(requests)==1
            el('fallback').click()
        count=len(requests)
        el('demo').click()
        expect(el('verdict')).to_have_text('Target and budget met')
        el('breakdown').click()
        expect(el('compTitle')).to_have_text('Withdrawal quotes')
        el('own').click()
        el('new').click()
        expect(el('verdict')).to_have_text('Ready to check')
        assert len(requests)==count
        assert page.evaluate('localStorage.length===0 && sessionStorage.length===0')
        assert not failures,failures
        print('PASS',width,flush=True)
    finally:
        page.close()

if __name__=='__main__':
    server = None
    if not args.url:
        server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(ROOT/'docs')))
        Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.environ.get('NETDUE_CHROMIUM'))
            for width in args.widths:
                check(browser,args.url or 'http://127.0.0.1:%d/'%server.server_port,width)
            browser.close()
    finally:
        if server:
            server.shutdown()
            server.server_close()
