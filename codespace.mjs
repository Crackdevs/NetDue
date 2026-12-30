// One private forwarded port per GitHub Codespace. Keep the process on loopback.
import { fileURLToPath } from 'node:url';
import { createDemoServer } from './server.mjs';

const port = 4197;
const loopback = '127.0.0.1';

export function codespaceOrigin(env) {
  const { CODESPACES, CODESPACE_NAME: name, GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: domain } = env;
  if (CODESPACES !== 'true' || domain !== 'app.github.dev' ||
      typeof name !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,56}[a-z0-9])?$/.test(name)) {
    throw new Error('Open this project in GitHub Codespaces with the default private port domain.');
  }
  return 'https://' + name + '-' + port + '.' + domain;
}

export function createCodespaceServer({ env = process.env, run } = {}) {
  const expected = codespaceOrigin(env);
  const publicHost = new URL(expected).host;
  const localHosts = new Set(['localhost:' + port, loopback + ':' + port]);

  function accept(req) {
    if (req.socket.remoteAddress !== loopback) return false;
    const h = req.headers;
    const forwarded = h['x-forwarded-host'];
    if (forwarded !== undefined && forwarded !== publicHost) return false;
    if (h['x-forwarded-proto'] !== undefined && h['x-forwarded-proto'] !== 'https') return false;
    // Codespaces can preserve Host or translate it to the local forwarding target.
    const translated = localHosts.has(h.host) && forwarded === publicHost;
    if (h.host !== publicHost && !translated) return false;
    if (req.method === 'GET') return true;
    // The client itself checks location.origin before adding this non-simple
    // header. The server never grants a cross-origin preflight.
    if (h['x-netdue-origin'] !== expected || h['sec-fetch-site'] !== 'same-origin') return false;
    if (h.origin === expected) return true;
    // Some forwarded connections also rewrite the browser's original Origin.
    return translated && (h.origin === 'http://' + h.host || h.origin === 'https://' + h.host);
  }

  function render(page) {
    const html = page.toString('utf8');
    if (!html.includes('<head>')) throw new Error('Build the local NetDue page first.');
    return html.replace('<head>', '<head>\n<meta name="netdue-codespace" content="' + expected + '">');
  }
  return createDemoServer(run, { accept, render });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createCodespaceServer();
  server.on('error', () => {
    console.error('NetDue could not start. Check that port 4197 is free.');
    process.exitCode = 1;
  });
  server.listen(port, loopback, () => {
    console.log('NetDue is ready. Open private port 4197 in a browser and request a preview.');
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
}
