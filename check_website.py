"""Exercise the hosted checker. The public and confidential live checks are opt-in."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent
opts = argparse.ArgumentParser(description=__doc__)
opts.add_argument('--url', help='Deployed HTTPS site. By default serve docs/ from a temporary loopback port.')
opts.add_argument('--live', action='store_true', help='Make real, address-free route and status requests.')
opts.add_argument('--confidential-live',action='store_true',help='Use the deployed NetDue 1Click preview endpoint.')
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
    failures, requests, previews = [], [], []
    page.on('pageerror',lambda exc:failures.append(str(exc)[:150]))
    page.on('requestfailed',lambda r:print('failure',r.url.split('?')[0][:90],r.failure))
    page.on('console',lambda msg:print(msg.text[:220]) if msg.type=='error' else None)
    page.on('response',lambda r:print(r.status,r.url.split('?')[0][:90]) if r.status>=400 else None)
    def collect(req):
        if req.url.startswith(('https://status.kraken.com/','https://li.quest/')):
            requests.append(req)
        if urlsplit(req.url).path == '/api/preview' and req.method != 'OPTIONS':
            previews.append(req)
    page.on('request',collect)
    if not args.live:
        page.route('https://status.kraken.com/**', lambda r:r.fulfill(status=503,body='{}',
                   headers={'Access-Control-Allow-Origin':'*'}))
        page.route('https://li.quest/**',lambda r:r.abort())
    if not args.confidential_live:
        page.route('**/api/preview', lambda r:r.fulfill(status=503, json={'error':'CONFIDENTIAL_UNAVAILABLE'},
                   headers={'Access-Control-Allow-Origin':'*'}))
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
        assert not requests and not previews and not failures,failures
        fit()
        snap('start')
        el('privatePreview').click()
        expect(el('privatePreview')).to_have_attribute('aria-pressed','true')
        expect(el('new')).to_have_attribute('aria-pressed','false')
        expect(el('scope')).to_have_text('NEAR 1Click · Confidential')
        expect(el('go')).to_have_text('Get confidential quote')
        expect(el('guide')).to_be_hidden()
        expect(page.locator('a[href*="codespaces.new"]')).to_have_count(0)
        fit()
        snap('private')
        el('new').click()
        page.goto(url.split('#')[0]+'#confidential')
        expect(el('privatePreview')).to_have_attribute('aria-pressed','true')
        page.reload(wait_until='domcontentloaded')
        expect(el('privatePreview')).to_have_attribute('aria-pressed','true')
        assert not previews and not requests and not failures, failures
        el('go').click()
        expect(el('go')).to_be_enabled(timeout=44000)
        print(width, 'confidential:',el('verdict').inner_text(),el('headline').inner_text(),flush=True)
        assert len(previews)==1 and not requests, (len(previews),len(requests))
        req=previews[0]
        assert req.method=='POST' and req.post_data_json=={'goal':'250'} and not urlsplit(req.url).query
        assert not {'authorization','cookie','x-api-key'}.intersection(req.all_headers())
        snap('private-result')
        fit()
        if args.confidential_live:
            expect(el('breakdown')).to_be_visible()
            expect(el('caption')).to_contain_text('NEAR 1Click')
            el('breakdown').click()
            expect(el('compTitle')).to_have_text('Confidential quotes')
            expect(page.locator('#routeRows tr')).to_have_count(3)
            expect(el('routeTrial')).to_have_count(0)
            expect(el('repeatNote')).to_contain_text('public')
            fit()
            snap('private-details')
            el('cap').fill('1')
            assert el('verdict').inner_text() in ('Both limits missed','Budget exceeded')
            el('cap').fill('600')
            el('floor').fill('999')
            expect(el('verdict')).to_have_text('Minimum too low')
            el('floor').fill('2.50')
            if args.expiry and width==args.widths[0]:
                expect(el('verdict')).to_have_text('Refresh needed',timeout=68000)
                expect(el('breakdown')).to_be_hidden()
                assert not el('routeRows').inner_text() and not el('fullPrice').inner_text()
        else:
            expect(el('verdict')).to_have_text('Confidential quote unavailable')
            expect(el('breakdown')).to_be_hidden()
            el('fallback').click()
            expect(el('demo')).to_have_attribute('aria-pressed','true')
        el('new').click()
        expect(el('verdict')).to_have_text('Ready to check')
        expect(el('breakdown')).to_be_hidden()
        assert not el('routeRows').inner_text() and not el('fullPrice').inner_text()
        el('privatePreview').click()
        expect(el('verdict')).to_have_text('Ready to check')
        assert len(previews)==1 and not requests
        el('localHelp').click()
        expect(el('demo')).to_have_attribute('aria-pressed','true')
        expect(el('target')).to_have_value('250')
        expect(el('verdict')).to_have_text('Target and budget met')
        expect(el('changeContract')).to_be_visible()
        expect(page.locator('#routeTrial summary')).to_be_focused()
        expect(page.locator('#routeTrial summary')).to_be_in_viewport(ratio=1)
        expect(el('changeContract')).to_be_in_viewport(ratio=1)
        expect(el('trialResult')).to_be_in_viewport(ratio=1)
        el('new').click()
        expect(el('routeTrial')).to_have_count(0)
        assert not requests and not failures, failures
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
        el('privatePreview').click()
        expect(el('verdict')).to_have_text('Ready to check')
        expect(el('breakdown')).to_be_hidden()
        assert not el('routeRows').inner_text() and not el('fullPrice').inner_text()
        el('demo').click()
        expect(el('verdict')).to_have_text('Target and budget met')
        el('breakdown').click()
        expect(el('compTitle')).to_have_text('Withdrawal quotes')
        trial_requests=[]
        page.on('request',lambda req:trial_requests.append(req.method) if req.url.startswith('http') else None)
        summary = page.locator('#routeTrial summary')
        contracts = page.locator('#routeTrial code')
        for sample in (2,0,1):
            page.locator(f'[data-n="{sample}"]').click()
            if not el('comparison').is_visible():
                el('breakdown').click()
            expect(el('changeContract')).to_be_hidden()
            summary.focus()
            page.keyboard.press('Enter')
            expect(el('changeContract')).not_to_be_checked()
            expect(contracts).to_have_text(['intents.far']*3)
            expect(el('trialResult')).to_contain_text('Contract check passed')
            before = [el(i).text_content() for i in ('routeRows','fullPrice','verdict','repeatNote')]
            el('changeContract').focus()
            page.keyboard.press('Space')
            expect(contracts).to_have_text(['intents.far','intents.far','intents.near'])
            expect(el('trialResult')).to_contain_text('CHECK_DESTINATION')
            assert before == [el(i).text_content() for i in ('routeRows','fullPrice','verdict','repeatNote')]
            fit()
            if sample==2:
                snap('trial')
                page.keyboard.press('Space')
                expect(contracts).to_have_text(['intents.far']*3)
                expect(el('trialResult')).to_contain_text('Contract check passed')
                el('cap').fill('1')
                expect(el('verdict')).to_have_text('Budget exceeded')
                expect(el('trialResult')).to_contain_text('Contract check passed')
                el('floor').fill('')
                expect(el('routeTrial')).to_be_hidden()
        assert not trial_requests,trial_requests
        el('own').click()
        expect(el('routeTrial')).to_have_count(0)
        el('new').click()
        expect(el('verdict')).to_have_text('Ready to check')
        assert len(requests)==count and len(previews)==1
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
