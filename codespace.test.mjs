// Local HTTP requests only. Injected quotes never initialize a CLI profile.
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { codespaceOrigin, createCodespaceServer } from './codespace.mjs';
import { createDemoServer } from './server.mjs';

const env = {
  CODESPACES: 'true', CODESPACE_NAME: 'netdue-sample-1234',
  GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: 'app.github.dev'
};
const host = 'netdue-sample-1234-4197.app.github.dev';
const origin = 'https://' + host;
const headers = {
  host: 'localhost:4197', 'x-forwarded-host': host, 'x-forwarded-proto': 'https',
  origin, 'x-netdue-origin': origin, 'sec-fetch-site': 'same-origin',
  'content-type': 'application/json'
};

async function withAdapter(t, local = false) {
  const seen = [];
  const run = async goal => { seen.push(goal); return { rows: [], selection: { goalUSDC: goal } }; };
  const server = local ? createDemoServer(run) : createCodespaceServer({env, run});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  const send = ({method='POST',path='/check',params={},body='{"goal":"250"}'} = {}) =>
    new Promise((resolve,reject) => {
      const h = { ...headers, ...params };
      for (const [key,value] of Object.entries(h)) if (value === null) delete h[key];
      const req = request({host:'127.0.0.1',port:server.address().port,method,path,headers:h},res => {
        let message = '';
        res.setEncoding('utf8');
        res.on('data',chunk => message+=chunk);
        res.on('error',reject);
        res.on('end',() => resolve({status:res.statusCode,headers:res.headers,body:message}));
      });
      req.on('error',reject);
      req.end(method === 'POST' ? body : undefined);
    });
  return { send, seen };
}

test('only GitHub-provided names on the default Codespaces domain form the origin', () => {
  assert.equal(codespaceOrigin(env),origin);
  for (const candidate of [
    {}, { ...env,CODESPACES:'false' }, { ...env,GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:'example.com' },
    ...[undefined,'','-x','x-','a.b','a>','x"','foo:1234','a'.repeat(59)].map(CODESPACE_NAME=>({...env,CODESPACE_NAME}))
  ]) assert.throws(()=>codespaceOrigin(candidate));
});

test('opening the forwarded page injects only its own origin and starts no profile', async t => {
  const {send,seen} = await withAdapter(t);
  const read = await send({method:'GET',path:'/',params:{origin:null,'x-netdue-origin':null,'sec-fetch-site':null}});
  assert.equal(read.status,200);
  assert.equal(read.headers['cache-control'],'no-store');
  assert.equal(read.headers['access-control-allow-origin'],undefined);
  assert.equal(read.body.includes('<meta name="netdue-codespace" content="' + origin + '">'),true);
  for (const [method,path] of [['GET','/check'],['GET','/index.html'],['OPTIONS','/check'],['POST','/'],['POST','/check?goal=1']]) {
    assert.equal((await send({method,path})).status,400);
  }
  assert.deepEqual(seen,[]);
});

test('preserved and translated private forwarder headers accept a target only', async t => {
  const {send,seen} = await withAdapter(t);
  for (const params of [
    {}, {host,'x-forwarded-host':null}, {origin:'http://localhost:4197'},
    {host:'127.0.0.1:4197',origin:'http://127.0.0.1:4197'}
  ]) {
    const response = await send({params});
    assert.equal(response.status,200);
    assert.equal(JSON.parse(response.body).selection.goalUSDC,'250');
  }
  assert.deepEqual(seen,Array(4).fill('250'));
  assert.equal((await send({body:'{"goal":"250","cap":"256"}'})).status,422);
  assert.equal((await send({body:'{"goal":"250","floor":"2.50"}'})).status,422);
  assert.equal(seen.length,4);
});

test('rejects foreign or ambiguous proxy contexts and cross-origin requests before invoking CLI', async t => {
  const {send,seen} = await withAdapter(t);
  const wrong = 'another-4197.app.github.dev';
  for (const params of [
    {host:wrong}, {host:'localhost:1234'}, {'x-forwarded-host':wrong}, {'x-forwarded-host':null},
    {'x-forwarded-host':host + ', ' + wrong}, {'x-forwarded-proto':'http'},
    {origin:'https://' + wrong}, {origin:null}, {origin:'null'}, {origin:'http://' + host},
    {'x-netdue-origin':null}, {'x-netdue-origin':origin + '/'}, {'x-netdue-origin':'https://' + wrong},
    {'sec-fetch-site':'cross-site'}, {'sec-fetch-site':null},
    {origin:'http://localhost:4197','sec-fetch-site':'cross-site'},
    {host,origin:'http://localhost:4197'}, {'content-type':'text/plain'}
  ]) assert.equal((await send({params})).status,400);
  assert.deepEqual(seen,[]);
});

test('ordinary launcher ignores Codespaces environment and rejects forwarded requests', async t => {
  const {send,seen} = await withAdapter(t,true);
  assert.equal((await send()).status,400);
  assert.equal((await send({method:'GET',path:'/',params:{host}})).status,400);
  assert.deepEqual(seen,[]);
});

test('container starts one HTTP service after installing locked dependencies', () => {
  const file = path => readFileSync(new URL('./.devcontainer/'+path,import.meta.url),'utf8');
  const config = JSON.parse(file('devcontainer.json'));
  assert.deepEqual(config.forwardPorts,[4197]);
  assert.equal(config.portsAttributes['4197'].protocol,'http');
  assert.deepEqual(config.postCreateCommand,['npm','ci','--ignore-scripts','--no-fund','--no-audit']);
  assert.deepEqual(config.postStartCommand,['bash','.devcontainer/start.sh']);
  assert.match(file('start.sh'),/node codespace\.mjs/);
  assert.doesNotMatch(file('start.sh'),/--plan|--yes|GITHUB_TOKEN/);
});
