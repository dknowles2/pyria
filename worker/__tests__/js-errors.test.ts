import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import workerDefault from '../index';
import {
  JS_ERROR_CRON,
  MAX_JS_ERROR_FINGERPRINTS,
  MAX_NEW_ISSUES_PER_RUN,
  buildIssueBody,
  buildIssueTitle,
  createGitHubAppJwt,
  importGitHubAppKey,
  jsErrorFingerprint,
  readGitHubConfig,
  recordJsError,
  runJsErrorFilingJob,
  wrapPkcs1InPkcs8,
} from '../jsErrors';
import type { Env } from '../types';
import { scrubJsErrorMessage, validateJsErrorPayload } from '../validation';

const BASE = 'https://pyria.test';
const ENDPOINT = '/api/telemetry/js-error';

const GOOD = {
  name: 'ReferenceError',
  message: 'tPlural is not defined',
  frames: ['world.js:812', 'world.js:640'],
  where: 'world.render',
  build: '20261130b',
  era: 'era-01-8bit',
  realm: 'realm-03-cinder',
};

let ipCounter = 0;
function freshIp(): string {
  ipCounter += 1;
  return `203.0.113.${ipCounter}`;
}

async function postReport(
  body: unknown,
  { ip = freshIp(), origin = BASE }: { ip?: string; origin?: string | null } = {}
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'CF-Connecting-IP': ip,
  };
  if (origin) headers.Origin = origin;
  return SELF.fetch(`${BASE}${ENDPOINT}`, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function rows(): Promise<any[]> {
  const { results } = await env.DB.prepare(
    'SELECT * FROM js_error_reports ORDER BY first_seen, fingerprint'
  ).all();
  return results;
}

function toPem(der: ArrayBuffer, label: string): string {
  const b64 = btoa(String.fromCharCode(...new Uint8Array(der)));
  return `-----BEGIN ${label}-----\n${b64.match(/.{1,64}/g)!.join('\n')}\n-----END ${label}-----\n`;
}

async function makeKeyPair() {
  const pair = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  )) as CryptoKeyPair;
  const pkcs8 = (await crypto.subtle.exportKey('pkcs8', pair.privateKey)) as ArrayBuffer;
  return { pair, pkcs8 };
}

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM js_error_reports'),
    env.DB.prepare('DELETE FROM rate_limits'),
  ]);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('POST /api/telemetry/js-error', () => {
  it('stores a valid report and answers 202', async () => {
    const res = await postReport(GOOD);
    expect(res.status).toBe(202);
    const stored = await rows();
    expect(stored).toHaveLength(1);
    expect(stored[0].name).toBe('ReferenceError');
    expect(stored[0].message).toBe('tPlural is not defined');
    expect(stored[0].top_frame).toBe('world.js:812');
    expect(stored[0].count).toBe(1);
    expect(stored[0].github_issue_number).toBeNull();
    expect(JSON.parse(stored[0].sample)).toEqual(GOOD);
  });

  it('rejects any field outside the allowlist without storing anything', async () => {
    for (const extra of [
      { heroName: 'Rowan' },
      { saveId: 'abc' },
      { heroCode: 'BRAVE-OTTER-123456' },
      { stack: 'at x (https://evil/a.js:1:1)' },
      { code: 'print("hi")' },
      { locale: 'fr' },
    ]) {
      const res = await postReport({ ...GOOD, ...extra });
      expect(res.status).toBe(400);
      const data = (await res.json()) as { error: string };
      expect(data.error).toMatch(/Disallowed telemetry field/);
    }
    expect(await rows()).toHaveLength(0);
  });

  it('rejects malformed values', async () => {
    const bad = [
      { ...GOOD, name: 'Not an ident' },
      { ...GOOD, name: 42 },
      { ...GOOD, message: 7 },
      { ...GOOD, message: 'x'.repeat(201) },
      { ...GOOD, message: 'line\nbreak' },
      { ...GOOD, frames: 'world.js:1' },
      { ...GOOD, frames: ['a.js:1', 'b.js:2', 'c.js:3'] },
      { ...GOOD, frames: ['https://play.pyria.dev/js/world.js:1'] },
      { ...GOOD, frames: [12] },
      { ...GOOD, where: 'has spaces' },
      { ...GOOD, build: 'x'.repeat(40) },
      { ...GOOD, realm: '<script>' },
      { ...GOOD, era: 5 },
    ];
    for (const body of bad) {
      const res = await postReport(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect((await postReport('not json')).status).toBe(400);
    expect(await rows()).toHaveLength(0);
  });

  it('rejects cross-origin posts', async () => {
    const res = await postReport(GOOD, { origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    expect(await rows()).toHaveLength(0);
  });

  it('rejects an oversized body', async () => {
    const res = await postReport(JSON.stringify({ ...GOOD, message: 'x'.repeat(4000) }));
    expect(res.status).toBe(413);
  });

  it('rate-limits one address after 30 reports in the window', async () => {
    const ip = freshIp();
    for (let i = 0; i < 30; i++) {
      const res = await postReport({ ...GOOD, message: `break ${i}` }, { ip });
      expect(res.status).toBe(202);
    }
    const limited = await postReport(GOOD, { ip });
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBeTruthy();
    // A different address is unaffected.
    expect((await postReport(GOOD)).status).toBe(202);
  });

  it('folds repeats of one break into one row and counts them', async () => {
    for (let i = 0; i < 3; i++) {
      expect((await postReport(GOOD)).status).toBe(202);
    }
    // Same name, message and top frame from another realm and build: same break.
    expect(
      (await postReport({ ...GOOD, realm: 'realm-01-meadow', build: 'other', frames: ['world.js:812'] }))
        .status
    ).toBe(202);
    // A different top frame is a different break.
    expect((await postReport({ ...GOOD, frames: ['main.js:99'] })).status).toBe(202);

    const stored = await rows();
    expect(stored).toHaveLength(2);
    const counts = stored.map((r) => [r.top_frame, r.count]).sort();
    expect(counts).toEqual([
      ['main.js:99', 1],
      ['world.js:812', 4],
    ]);
    const first = stored.find((r) => r.top_frame === 'world.js:812');
    expect(JSON.parse(first.sample).realm).toBe('realm-03-cinder');
  });

  it('scrubs addresses, emails, codes and long numbers on the server too', async () => {
    const res = await postReport({
      ...GOOD,
      message: 'failed https://x.test/play/abc?hero=Tom mom@example.com BRAVE-OTTER-123456 1234567',
    });
    expect(res.status).toBe(202);
    const [row] = await rows();
    expect(row.message).toBe('failed [url] [email] [code] [n]');
  });
});

describe('js error storage', () => {
  it('fingerprints on name, message and top frame only', async () => {
    const a = await jsErrorFingerprint(validateJsErrorPayload(GOOD));
    const b = await jsErrorFingerprint(
      validateJsErrorPayload({ ...GOOD, frames: ['world.js:812'], realm: 'x', where: 'y' })
    );
    const c = await jsErrorFingerprint(validateJsErrorPayload({ ...GOOD, message: 'other' }));
    const d = await jsErrorFingerprint(validateJsErrorPayload({ name: 'Error', message: 'm' }));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(d).toMatch(/^[0-9a-f]{64}$/);
  });

  it('accepts a minimal report with optional fields missing or null', () => {
    expect(validateJsErrorPayload({ name: 'Error', message: '', frames: null, where: null })).toEqual({
      name: 'Error',
      message: '',
      frames: [],
      where: '',
      build: '',
      era: '',
      realm: '',
    });
    expect(scrubJsErrorMessage('  a\tb  ')).toBe('a b');
  });

  it('drops new breaks once the table is full but keeps counting known ones', async () => {
    const stmts = [];
    for (let i = 0; i < MAX_JS_ERROR_FINGERPRINTS; i++) {
      stmts.push(
        env.DB.prepare(
          `INSERT INTO js_error_reports (fingerprint, name, message, sample, first_seen, last_seen, count)
           VALUES (?, 'Error', 'filler', '{}', '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z', 1)`
        ).bind(`filler-${i}`)
      );
    }
    await env.DB.batch(stmts);

    const dropped = await recordJsError(env.DB, validateJsErrorPayload(GOOD));
    expect(dropped.outcome).toBe('dropped');

    await env.DB.prepare('DELETE FROM js_error_reports WHERE fingerprint = ?').bind('filler-0').run();
    expect((await recordJsError(env.DB, validateJsErrorPayload(GOOD))).outcome).toBe('new');
    await env.DB.prepare(
      `INSERT INTO js_error_reports (fingerprint, name, message, sample, first_seen, last_seen, count)
       VALUES ('filler-0', 'Error', 'filler', '{}', '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z', 1)`
    ).run();
    expect((await recordJsError(env.DB, validateJsErrorPayload(GOOD))).outcome).toBe('counted');
  });
});

describe('GitHub App auth', () => {
  it('reads config only when every piece is present', () => {
    const base = {
      GITHUB_APP_ID: '123',
      GITHUB_APP_INSTALLATION_ID: '456',
      GITHUB_APP_PRIVATE_KEY: 'pem',
      GITHUB_ISSUE_REPO: 'owner/repo',
      GITHUB_ISSUE_LABELS: 'bug, js-error ,',
    } as unknown as Env;
    expect(readGitHubConfig(base)).toEqual({
      appId: '123',
      installationId: '456',
      privateKeyPem: 'pem',
      owner: 'owner',
      repo: 'repo',
      labels: ['bug', 'js-error'],
    });
    expect(readGitHubConfig({ ...base, GITHUB_APP_ID: '' } as Env)).toBeNull();
    expect(readGitHubConfig({ ...base, GITHUB_APP_INSTALLATION_ID: 'abc' } as Env)).toBeNull();
    expect(readGitHubConfig({ ...base, GITHUB_APP_PRIVATE_KEY: undefined } as Env)).toBeNull();
    expect(readGitHubConfig({ ...base, GITHUB_ISSUE_REPO: 'no-slash' } as Env)).toBeNull();
    expect(readGitHubConfig({ ...base, GITHUB_ISSUE_LABELS: undefined } as Env)?.labels).toEqual([]);
  });

  it('signs an RS256 JWT that verifies, from PKCS#8 or GitHub-style PKCS#1 keys', async () => {
    const { pair, pkcs8 } = await makeKeyPair();
    const pkcs8Pem = toPem(pkcs8, 'PRIVATE KEY');

    // PKCS#8 for RSA is a fixed header around the PKCS#1 bytes; strip it to get
    // what GitHub actually hands out, then check our wrapper puts it back.
    const der = new Uint8Array(pkcs8);
    const pkcs1 = der.slice(26);
    expect(wrapPkcs1InPkcs8(pkcs1)).toEqual(der);
    const pkcs1Pem = toPem(pkcs1.buffer as ArrayBuffer, 'RSA PRIVATE KEY');

    const now = Date.parse('2026-11-30T12:00:00Z');
    // However the secret was entered: from the file, pasted into a textarea
    // (Windows line endings), or pasted into a one-line field that dropped the
    // line breaks or turned them into spaces, or with literal "\n" escapes.
    const variants = [
      pkcs8Pem,
      pkcs1Pem,
      pkcs1Pem.replace(/\n/g, '\r\n'),
      pkcs1Pem.replace(/\n/g, ''),
      pkcs1Pem.replace(/\n/g, ' '),
      `  ${pkcs1Pem.trim()}  `,
      pkcs1Pem.replace(/\n/g, '\\n'),
    ];
    for (const pem of variants) {
      const jwt = await createGitHubAppJwt('123', pem, now);
      const [h, p, s] = jwt.split('.');
      const decode = (x: string) =>
        Uint8Array.from(atob(x.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      expect(JSON.parse(new TextDecoder().decode(decode(h)))).toEqual({ alg: 'RS256', typ: 'JWT' });
      const claims = JSON.parse(new TextDecoder().decode(decode(p)));
      expect(claims.iss).toBe('123');
      expect(claims.exp - claims.iat).toBe(540);
      expect(claims.iat).toBe(Math.floor(now / 1000) - 60);
      const ok = await crypto.subtle.verify(
        'RSASSA-PKCS1-v1_5',
        pair.publicKey,
        decode(s),
        new TextEncoder().encode(`${h}.${p}`)
      );
      expect(ok).toBe(true);
    }
    await expect(importGitHubAppKey('-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----')).rejects.toThrow();
  });

  it('wraps long and short PKCS#1 bodies with correct DER lengths', () => {
    const short = wrapPkcs1InPkcs8(new Uint8Array(10));
    expect([...short.slice(0, 2)]).toEqual([0x30, 3 + 15 + 2 + 10]);
    const long = wrapPkcs1InPkcs8(new Uint8Array(300));
    expect([...long.slice(0, 4)]).toEqual([0x30, 0x82, 0x01, 0x42]); // 3 + 15 + 4 + 300 = 322
  });
});

describe('issue text', () => {
  const row = {
    fingerprint: 'a'.repeat(64),
    name: 'TypeError',
    message: "x is `bad` for @someone (reading 'y')",
    top_frame: 'world.js:812',
    sample: JSON.stringify(GOOD),
    first_seen: '2026-11-30T00:00:00Z',
    last_seen: '2026-11-30T01:00:00Z',
    count: 3,
    filed_count: 0,
    github_issue_number: null,
  };

  it('never pings anyone or breaks out of the code block', () => {
    const title = buildIssueTitle(row);
    expect(title).toBe("JS error: TypeError: x is 'bad' for (at)someone (reading 'y') (world.js:812)");
    const body = buildIssueBody(row);
    expect(body).not.toContain('@');
    expect(body).toContain('| Realm | `realm-03-cinder` |');
    expect(body).toContain('- `world.js:812`');
    expect(body.match(/```/g)).toHaveLength(2);
  });

  it('copes with a long message, no frame and a broken sample', () => {
    const odd = { ...row, message: 'm'.repeat(300), top_frame: '', sample: 'not json' };
    expect(buildIssueTitle(odd)).toHaveLength(200);
    expect(buildIssueTitle(odd).endsWith('...')).toBe(true);
    const body = buildIssueBody(odd);
    expect(body).toContain('- none reported');
    expect(body).toContain('| Realm | - |');
    expect(buildIssueBody({ ...row, sample: 'null' })).toContain('| Build | - |');
  });
});

describe('scheduled issue filing', () => {
  let pkcs8Pem = '';
  beforeAll(async () => {
    pkcs8Pem = toPem((await makeKeyPair()).pkcs8, 'PRIVATE KEY');
  });

  function configuredEnv(): Env {
    return {
      ...env,
      GITHUB_APP_ID: '123',
      GITHUB_APP_INSTALLATION_ID: '456',
      GITHUB_APP_PRIVATE_KEY: pkcs8Pem,
      GITHUB_ISSUE_REPO: 'owner/repo',
      GITHUB_ISSUE_LABELS: 'js-error',
    } as Env;
  }

  function mockGitHub(
    options: { tokenStatus?: number; issueStatus?: number; commentStatus?: number } = {}
  ) {
    let nextIssue = 100;
    const calls: { url: string; body: any; auth: string | null }[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ url, body, auth: headers.get('Authorization') });
      if (url.endsWith('/access_tokens')) {
        return new Response(JSON.stringify({ token: 'ghs_test' }), {
          status: options.tokenStatus ?? 201,
        });
      }
      if (url.endsWith('/comments')) {
        return new Response('{}', { status: options.commentStatus ?? 201 });
      }
      if (url.endsWith('/issues')) {
        nextIssue += 1;
        return new Response(JSON.stringify({ number: nextIssue }), {
          status: options.issueStatus ?? 201,
        });
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    return calls;
  }

  async function seed(count: number, overrides: Record<string, unknown> = {}) {
    const payload = validateJsErrorPayload({ ...GOOD, ...overrides });
    let fp = '';
    for (let i = 0; i < count; i++) fp = (await recordJsError(env.DB, payload)).fingerprint;
    return fp;
  }

  it('only prunes when the GitHub App is not configured', async () => {
    const calls = mockGitHub();
    await seed(1);
    await env.DB.prepare(
      `INSERT INTO js_error_reports (fingerprint, name, message, sample, first_seen, last_seen, count)
       VALUES ('old', 'Error', 'old', '{}', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 1)`
    ).run();
    const summary = await runJsErrorFilingJob(env, { now: Date.parse('2026-11-30T12:00:00Z') });
    expect(summary).toEqual({
      pruned: 1,
      configured: false,
      issuesFiled: 0,
      commentsAdded: 0,
      failures: 0,
    });
    expect(calls).toHaveLength(0);
    expect(await rows()).toHaveLength(1);
  });

  it('does not ask GitHub for a token when there is nothing to file', async () => {
    const calls = mockGitHub();
    const summary = await runJsErrorFilingJob(configuredEnv());
    expect(summary.configured).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('files one issue per break, then comments on spikes instead of filing again', async () => {
    const calls = mockGitHub();
    const fp = await seed(3);

    const first = await runJsErrorFilingJob(configuredEnv());
    expect(first.issuesFiled).toBe(1);
    const tokenCall = calls.find((c) => c.url.endsWith('/access_tokens'))!;
    expect(tokenCall.url).toBe('https://api.github.com/app/installations/456/access_tokens');
    expect(tokenCall.auth).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    expect(tokenCall.body).toEqual({ repositories: ['repo'], permissions: { issues: 'write' } });
    const issueCall = calls.find((c) => c.url.endsWith('/issues'))!;
    expect(issueCall.url).toBe('https://api.github.com/repos/owner/repo/issues');
    expect(issueCall.auth).toBe('token ghs_test');
    expect(issueCall.body.title).toContain('ReferenceError: tPlural is not defined');
    expect(issueCall.body.labels).toEqual(['js-error']);
    let [row] = await rows();
    expect(row.github_issue_number).toBe(101);
    expect(row.filed_count).toBe(3);

    // A few more reports: not a spike yet, so nothing is sent at all.
    calls.length = 0;
    await seed(5);
    expect((await runJsErrorFilingJob(configuredEnv())).commentsAdded).toBe(0);
    expect(calls).toHaveLength(0);

    // Ten or more new reports, and at least as many as before: one comment.
    await seed(5);
    const third = await runJsErrorFilingJob(configuredEnv());
    expect(third).toMatchObject({ issuesFiled: 0, commentsAdded: 1 });
    const comment = calls.find((c) => c.url.endsWith('/comments'))!;
    expect(comment.url).toBe('https://api.github.com/repos/owner/repo/issues/101/comments');
    expect(comment.body.body).toContain('10 more reports');
    expect(comment.body.body).toContain('13 in all');
    [row] = await rows();
    expect(row.fingerprint).toBe(fp);
    expect(row.filed_count).toBe(13);
    expect(calls.filter((c) => c.url.endsWith('/issues'))).toHaveLength(0);
  });

  it('caps new issues per run and leaves the rest for the next run', async () => {
    mockGitHub();
    for (let i = 0; i < MAX_NEW_ISSUES_PER_RUN + 3; i++) {
      await seed(1, { message: `break number ${i}` });
    }
    expect((await runJsErrorFilingJob(configuredEnv())).issuesFiled).toBe(MAX_NEW_ISSUES_PER_RUN);
    expect((await runJsErrorFilingJob(configuredEnv())).issuesFiled).toBe(3);
    expect((await runJsErrorFilingJob(configuredEnv())).issuesFiled).toBe(0);
    const filed = (await rows()).map((r) => r.github_issue_number);
    expect(new Set(filed).size).toBe(MAX_NEW_ISSUES_PER_RUN + 3);
  });

  it('leaves rows unfiled when GitHub refuses, so the next run retries', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await seed(1);

    mockGitHub({ tokenStatus: 401 });
    expect(await runJsErrorFilingJob(configuredEnv())).toMatchObject({ failures: 1, issuesFiled: 0 });

    mockGitHub({ issueStatus: 422 });
    expect(await runJsErrorFilingJob(configuredEnv())).toMatchObject({ failures: 1, issuesFiled: 0 });
    expect((await rows())[0].github_issue_number).toBeNull();

    mockGitHub();
    expect((await runJsErrorFilingJob(configuredEnv())).issuesFiled).toBe(1);

    await seed(20);
    mockGitHub({ commentStatus: 500 });
    expect(await runJsErrorFilingJob(configuredEnv())).toMatchObject({ failures: 1, commentsAdded: 0 });
    expect((await rows())[0].filed_count).toBe(1);
  });

  it('treats a token response without a token, or an issue without a number, as a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await seed(1);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({}), { status: 201 }))
    );
    expect(await runJsErrorFilingJob(configuredEnv())).toMatchObject({ failures: 1 });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith('/access_tokens')
          ? new Response(JSON.stringify({ token: 't' }), { status: 201 })
          : new Response(JSON.stringify({}), { status: 201 })
      )
    );
    expect(await runJsErrorFilingJob(configuredEnv())).toMatchObject({ failures: 1, issuesFiled: 0 });
  });

  it('runs from the hourly cron trigger and leaves the digest cron alone', async () => {
    const calls = mockGitHub();
    await seed(1);
    const pending: Promise<unknown>[] = [];
    const ctx = {
      waitUntil(p: Promise<unknown>) {
        pending.push(p);
      },
      passThroughOnException() {},
      props: {},
    } as unknown as ExecutionContext;
    const controller = {
      cron: JS_ERROR_CRON,
      scheduledTime: Date.now(),
      noRetry() {},
    } as unknown as ScheduledController;

    await workerDefault.scheduled(controller, configuredEnv(), ctx);
    await Promise.all(pending);
    expect(calls.filter((c) => c.url.endsWith('/issues'))).toHaveLength(1);
    expect((await rows())[0].github_issue_number).toBe(101);
  });
});
