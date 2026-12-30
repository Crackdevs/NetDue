// Preview only. No account connection, user destination, deposits or execution.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { checkPlan, gate, parseUnits, USDC, USDT } from './policy.mjs';
import { decimal, estimate } from './candidate.mjs';

const vendor = new URL('./node_modules/@defuse-protocol/nearcom-cli/', import.meta.url);
const binary = fileURLToPath(new URL('dist/nearcom.mjs', vendor));
const statusUrl = 'https://status.kraken.com/api/v2/components.json';
const execute = promisify(execFile);
const manifest = async () => JSON.parse(await readFile(new URL('package.json', vendor), 'utf8'));
class PreviewError extends Error {}

export function errorCode(error) {
  return error instanceof PreviewError ? error.message : 'PREVIEW_UNAVAILABLE';
}
function requireCheck(value, code = 'UNVERIFIED_QUOTE') {
  if (!value) throw new PreviewError(code);
}
export function targetUnits(value) {
  requireCheck(typeof value === 'string' && /^[1-9]\d{0,4}(?:\.\d{1,6})?$/.test(value), 'INVALID_REQUEST');
  const units = parseUnits(value, 6);
  requireCheck(units >= 2500000n, 'INVALID_REQUEST');
  return units;
}

async function publicStatus(request, now) {
  try {
    const start = now();
    const response = await request(statusUrl, {
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(16000)
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    const age = Number(response.headers.get('age') ?? 0);
    if (!Number.isSafeInteger(age) || age < 0) throw Error();
    // Age the observation from this read, including any time spent in an HTTP cache.
    // page.updated_at marks a status change, which may legitimately be days old.
    const read = start - age * 1000;
    if (now() - read >= 300000 || data.page.name !== 'Kraken') throw Error();
    const rows = data.components.filter(c => c.name === 'USDC (USDC) - Base');
    if (rows.length !== 1 || rows[0].status !== 'operational') throw Error();
    return { availability: rows[0].status, readAt: new Date(read).toISOString() };
  } catch {
    throw new PreviewError('STATUS_UNAVAILABLE');
  }
}

function isolatedClient(root, run) {
  const password = join(root, 'password');
  const profile = join(root, 'isolated');
  // Keep the CLI's home, configuration and cache local to this disposable profile.
  const env = {
    HOME: root, USERPROFILE: root, LOCALAPPDATA: root, APPDATA: root,
    XDG_CONFIG_HOME: root, XDG_CACHE_HOME: root, TMPDIR: root, TEMP: root, TMP: root,
    // Cache parsed CLI code only within this check, removed with the temporary profile.
    NODE_COMPILE_CACHE: join(root, 'compile-cache')
  };
  for (const key of ['SystemRoot', 'WINDIR', 'LANG', 'NODE_EXTRA_CA_CERTS', 'NODE_USE_SYSTEM_CA',
    'NODE_USE_ENV_PROXY', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY']) {
    if (process.env[key]) env[key] = process.env[key];
  }

  return async (verb, ...args) => {
    requireCheck(['init', 'login', 'balances', 'withdraw', 'swap', 'logout'].includes(verb));
    requireCheck(!args.some(x => x.startsWith('--yes') || x.startsWith('--api-url')));
    const { stdout } = await run(process.execPath, [
      binary, verb, ...args, '--data-dir', profile, '--password-file', password, '--json'
    ], {
      // Logout starts the same CLI and unlocks the same profile as the other commands.
      cwd: root, env, windowsHide: true, timeout: 65000,
      maxBuffer: 2000000
    });
    const result = JSON.parse(stdout);
    requireCheck(result.ok === true, 'PREVIEW_UNAVAILABLE');
    return result.data ?? result.result ?? result;
  };
}

function positive(value) {
  requireCheck(typeof value === 'string' && /^[1-9]\d{0,44}$/.test(value));
  return BigInt(value);
}

async function collect(cli, account, goalText, goal, now) {
  const destination = '0x' + randomBytes(20).toString('hex');
  const rows = [];
  async function quote(label, amount, conversion = false) {
    const q = conversion
      ? await cli('swap', '--from', 'USDT@bsc', '--to', 'USDC@base', '--amount-out', amount)
      : await cli('withdraw', '--asset', 'USDC@base', '--amount', amount, '--to', destination);
    const t = now();
    const quantity = parseUnits(amount, 6);
    requireCheck(q.status === 'preview' && q.address?.toLowerCase() === account);
    requireCheck(typeof q.deadline === 'string' && Date.parse(q.deadline) > t + 15000, 'STALE_QUOTE');
    requireCheck(q.minAmountOut != null && q.minAmountOut !== '' &&
      (!conversion || (q.maxAmountIn != null && q.maxAmountIn !== '')), 'MISSING_TERMS');
    const input = positive(q.amountIn);
    const output = positive(q.amountOut);
    const minimum = positive(q.minAmountOut);
    requireCheck(minimum <= output);

    // Whitelist only terms required for the comparison. Do not return the profile
    // address, random recipient, private CLI output or a provider-specific handle.
    const row = {
      label, kind: conversion ? 'swap' : 'withdraw', symbol: 'USDC', amount,
      status: q.status, at: new Date(t).toISOString(), deadline: q.deadline,
      amountIn: q.amountIn, amountOut: q.amountOut, minAmountOut: q.minAmountOut,
      sameProfile: true, validated: true
    };
    if (conversion) {
      requireCheck(q.swapType === 'EXACT_OUTPUT' && q.from === USDT && q.to === USDC &&
        output === quantity && minimum === quantity && positive(q.maxAmountIn) === input);
      Object.assign(row, { swapType: q.swapType, from: q.from, to: q.to, maxAmountIn: q.maxAmountIn });
    } else {
      requireCheck(q.recipient?.toLowerCase() === destination && q.asset === USDC &&
        q.destinationAsset === USDC && q.destinationChain === 'base' &&
        q.verifyingContract === 'intents.far' && input === quantity && output <= input);
      Object.assign(row, {
        asset: q.asset, destinationAsset: q.destinationAsset, destinationChain: q.destinationChain,
        verifyingContract: q.verifyingContract, sameRecipient: true
      });
      requireCheck(['AMOUNT_ONLY', 'MINIMUM_SHORT', 'EXPECTED_SHORT'].includes(gate(row, t, goal)));
    }
    rows.push(row);
    return row;
  }

  const initial = await quote('nominal', goalText);
  const revised = decimal(estimate(goal, goal, BigInt(initial.minAmountOut)), 6);
  await quote('revised', revised);
  await quote('private-conversion', revised, true);
  await quote('repeat', revised);
  return rows;
}

export async function preview(goalText, {
  request = fetch, run = execute, now = Date.now, readManifest = manifest, platform = process.platform
} = {}) {
  const goal = targetUnits(goalText);
  // CLI 0.6.0 checks POSIX file ownership and mode 0600 on password files.
  // Do not weaken or patch that check on native Windows.
  requireCheck(platform === 'linux' || platform === 'darwin', 'POSIX_REQUIRED');
  const pkg = await readManifest();
  requireCheck(pkg.name === '@defuse-protocol/nearcom-cli' && pkg.version === '0.6.0', 'PREVIEW_UNAVAILABLE');
  const selection = { goalUSDC: goalText, ...await publicStatus(request, now) };
  const parent = resolve(tmpdir());
  const root = await mkdtemp(join(parent, 'netdue-'));
  let rows;
  try {
    await writeFile(join(root, 'password'), randomBytes(36).toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
    const cli = isolatedClient(root, run);
    const profile = await cli('init');
    requireCheck(typeof profile.address === 'string' && /^0x[0-9a-f]{40}$/i.test(profile.address) &&
      profile.apiUrl === 'https://near.com');
    const account = profile.address.toLowerCase();
    const checkEmpty = async () => {
      const { address, balances } = await cli('balances');
      requireCheck(address?.toLowerCase() === account && Array.isArray(balances) && balances.length === 0);
    };
    try {
      const identity = await cli('login');
      requireCheck(identity.address?.toLowerCase() === account);
      await checkEmpty();
      rows = await collect(cli, account, goalText, goal, now);
      await checkEmpty();
    } finally {
      const closed = await cli('logout');
      requireCheck(closed.loggedOut === true && closed.address?.toLowerCase() === account);
    }
  } finally {
    requireCheck(dirname(root) === parent && /^netdue-[A-Za-z0-9]{6}$/.test(basename(root)));
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }

  // Cleanup can take time. Validate all four timestamps and the status again
  // immediately before returning. The user's private cap never enters this code.
  const result = checkPlan({
    rows, selection, goal, cap: BigInt(rows[2].maxAmountIn), floor: 0n, t: now()
  });
  if (result === 'STALE_OR_UNVERIFIED') throw new PreviewError('STALE_QUOTE');
  if (result === 'CHECK_VENUE') throw new PreviewError('STATUS_UNAVAILABLE');
  requireCheck(['PREVIEW_CANDIDATE_ONLY', 'MINIMUM_SHORT', 'EXPECTED_SHORT'].includes(result));
  return { rows, selection };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const [, , flag, value = '250'] = process.argv;
    requireCheck((flag == null || flag === '--plan') && process.argv.length <= 4, 'INVALID_REQUEST');
    console.log(JSON.stringify(await preview(value), null, 2));
  } catch (error) {
    console.error(errorCode(error));
    process.exitCode = 1;
  }
}
