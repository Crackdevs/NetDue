// One local user, one preview at a time. Only the desired net amount is accepted.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { preview, errorCode, targetUnits } from './live.mjs';

const host = '127.0.0.1';
const port = 4197;

function localRequest(req) {
  const address = host + ':' + req.socket.localPort;
  return req.headers.host === address &&
    (req.method === 'GET' || req.headers.origin === 'http://' + address);
}

// Only codespace.mjs supplies explicit adapter functions. The ordinary launcher
// always uses loopback, independent of process environment or forwarded headers.
export function createDemoServer(run = preview, { accept = localRequest, render = page => page } = {}) {
  const page = render(readFileSync(new URL('index.html', import.meta.url)));
  let busy = false;

  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
    function json(status, body) {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    }

    if (!accept(req)) return json(400, { error: 'INVALID_REQUEST' });
    if (req.url === '/' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' });
      res.end(page);
      return;
    }
    if (req.url !== '/check' || req.method !== 'POST' ||
        req.headers['content-type'] !== 'application/json') {
      return json(400, { error: 'INVALID_REQUEST' });
    }

    let goal;
    try {
      // One JSON string field. Reject duplicate keys as well as extra fields.
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 120) throw Error();
      }
      if (!/^\s*\{\s*"goal"\s*:\s*"[0-9.]+"\s*\}\s*$/.test(body)) throw Error();
      goal = JSON.parse(body).goal;
      targetUnits(goal);
    } catch {
      return json(422, { error: 'INVALID_REQUEST' });
    }
    if (busy) return json(429, { error: 'BUSY' });
    busy = true;
    try {
      const result = await run(goal);
      return json(200, result);
    } catch (error) {
      // Never return provider output, process arguments, paths or profile details.
      return json(503, { error: errorCode(error) });
    } finally {
      busy = false;
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createDemoServer();
  server.on('error', () => {
    console.error('Could not open the NetDue local server. Check that port 4197 is free.');
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log('Open http://' + host + ':' + port + ' in your browser. Ctrl+C stops the demo.');
  });
  // Let a pending request finish its temporary profile cleanup on normal shutdown.
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
}
