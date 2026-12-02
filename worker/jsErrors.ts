// Uncaught browser errors: storage, rollup, and GitHub issue filing.
//
// The browser (web/js/errorGuard.js) sends one scrubbed report the first time
// it sees a given break. POST /api/telemetry/js-error validates it and folds
// it into one row per fingerprint here. A cron run then files one GitHub issue
// per new fingerprint, and adds a comment to that issue when the count spikes,
// so one bad deploy produces a handful of issues rather than hundreds.
//
// The browser never holds a GitHub credential. Filing uses a GitHub App
// installation token minted here from secrets set with `wrangler secret put`.

import { base64UrlEncode } from './crypto';
import type { Env } from './types';
import type { JsErrorPayload } from './validation';

/** Hourly, offset from the top of the hour. Must match wrangler.jsonc. */
export const JS_ERROR_CRON = '17 * * * *';

/** Rows untouched for this long are deleted, issue or not. */
export const JS_ERROR_RETENTION_DAYS = 90;
/** Distinct breaks kept at once; a new fingerprint past this is dropped. */
export const MAX_JS_ERROR_FINGERPRINTS = 500;
/** New issues opened per cron run. The rest wait for the next run. */
export const MAX_NEW_ISSUES_PER_RUN = 5;
/** Comments added to existing issues per cron run. */
export const MAX_ISSUE_COMMENTS_PER_RUN = 10;
/**
 * A filed break gets a comment once it has at least this many new reports
 * and at least as many new reports as it had when last filed, so comments
 * come at roughly 10, 20, 40, 80... and never once per report.
 */
export const JS_ERROR_SPIKE_MIN = 10;

const GITHUB_API = 'https://api.github.com';
const USER_AGENT = 'pyria-error-reporter';

function nowIso(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Same break, same fingerprint: name, message and the top frame. */
export async function jsErrorFingerprint(payload: JsErrorPayload): Promise<string> {
  const key = [payload.name, payload.message, payload.frames[0] || ''].join('\n');
  return toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
}

export type RecordOutcome = 'new' | 'counted' | 'dropped';

/**
 * Counts one report. A known fingerprint gets its count and last-seen bumped.
 * A new one is stored with this payload as its sample, unless the table is
 * already holding MAX_JS_ERROR_FINGERPRINTS breaks.
 */
export async function recordJsError(
  db: D1Database,
  payload: JsErrorPayload,
  now = Date.now()
): Promise<{ fingerprint: string; outcome: RecordOutcome }> {
  const fingerprint = await jsErrorFingerprint(payload);
  const at = nowIso(now);

  const bumped = await db
    .prepare('UPDATE js_error_reports SET count = count + 1, last_seen = ? WHERE fingerprint = ?')
    .bind(at, fingerprint)
    .run();
  if ((bumped.meta?.changes ?? 0) > 0) return { fingerprint, outcome: 'counted' };

  const inserted = await db
    .prepare(
      `INSERT INTO js_error_reports
         (fingerprint, name, message, top_frame, sample, first_seen, last_seen, count)
       SELECT ?, ?, ?, ?, ?, ?, ?, 1
       WHERE (SELECT COUNT(*) FROM js_error_reports) < ?
       ON CONFLICT(fingerprint) DO UPDATE SET
         count = count + 1,
         last_seen = excluded.last_seen`
    )
    .bind(
      fingerprint,
      payload.name,
      payload.message,
      payload.frames[0] || '',
      JSON.stringify(payload),
      at,
      at,
      MAX_JS_ERROR_FINGERPRINTS
    )
    .run();
  return { fingerprint, outcome: (inserted.meta?.changes ?? 0) > 0 ? 'new' : 'dropped' };
}

// ---- GitHub App authentication ------------------------------------------

export interface GitHubConfig {
  appId: string;
  installationId: string;
  privateKeyPem: string;
  owner: string;
  repo: string;
  labels: string[];
}

/** Null until every piece the owner has to set up is present. */
export function readGitHubConfig(env: Env): GitHubConfig | null {
  const appId = (env.GITHUB_APP_ID || '').trim();
  const installationId = (env.GITHUB_APP_INSTALLATION_ID || '').trim();
  const privateKeyPem = (env.GITHUB_APP_PRIVATE_KEY || '').trim();
  const repoFull = (env.GITHUB_ISSUE_REPO || '').trim();
  const repoMatch = repoFull.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (!/^\d+$/.test(appId) || !/^\d+$/.test(installationId) || !privateKeyPem || !repoMatch) {
    return null;
  }
  const labels = (env.GITHUB_ISSUE_LABELS || '')
    .split(',')
    .map((l) => l.trim())
    .filter(Boolean);
  return { appId, installationId, privateKeyPem, owner: repoMatch[1], repo: repoMatch[2], labels };
}

function derLength(len: number): number[] {
  if (len < 0x80) return [len];
  const bytes: number[] = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return [0x80 | bytes.length, ...bytes];
}

/**
 * GitHub hands out App keys as PKCS#1 (`BEGIN RSA PRIVATE KEY`), but Web
 * Crypto only imports PKCS#8. Wrapping is mechanical: PKCS#8 is the PKCS#1
 * bytes inside a fixed rsaEncryption header.
 */
export function wrapPkcs1InPkcs8(pkcs1: Uint8Array): Uint8Array {
  const version = [0x02, 0x01, 0x00];
  const algorithm = [
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
  ];
  const octet = [0x04, ...derLength(pkcs1.length)];
  const innerLen = version.length + algorithm.length + octet.length + pkcs1.length;
  const head = [0x30, ...derLength(innerLen), ...version, ...algorithm, ...octet];
  const out = new Uint8Array(head.length + pkcs1.length);
  out.set(head, 0);
  out.set(pkcs1, head.length);
  return out;
}

export async function importGitHubAppKey(pem: string): Promise<CryptoKey> {
  // A secret pasted on one line often carries literal "\n" sequences.
  const text = pem.replace(/\\n/g, '\n');
  const isPkcs1 = /BEGIN RSA PRIVATE KEY/.test(text);
  const b64 = text.replace(/-----(BEGIN|END)[^-]+-----/g, '').replace(/\s+/g, '');
  const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const der = isPkcs1 ? wrapPkcs1InPkcs8(raw) : raw;
  return crypto.subtle.importKey(
    'pkcs8',
    der,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

/** The short-lived JWT a GitHub App signs to ask for an installation token. */
export async function createGitHubAppJwt(
  appId: string,
  privateKeyPem: string,
  now = Date.now()
): Promise<string> {
  const enc = new TextEncoder();
  const iat = Math.floor(now / 1000) - 60; // allow for clock drift
  const header = base64UrlEncode(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const body = base64UrlEncode(enc.encode(JSON.stringify({ iat, exp: iat + 540, iss: appId })));
  const key = await importGitHubAppKey(privateKeyPem);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${header}.${body}`));
  return `${header}.${body}.${base64UrlEncode(new Uint8Array(sig))}`;
}

function githubHeaders(token: string, scheme: 'Bearer' | 'token' = 'Bearer'): HeadersInit {
  return {
    Authorization: `${scheme} ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': USER_AGENT,
    'Content-Type': 'application/json',
  };
}

/** An installation token limited to issues on the one configured repo. */
export async function fetchInstallationToken(config: GitHubConfig, now = Date.now()): Promise<string> {
  const jwt = await createGitHubAppJwt(config.appId, config.privateKeyPem, now);
  const res = await fetch(
    `${GITHUB_API}/app/installations/${config.installationId}/access_tokens`,
    {
      method: 'POST',
      headers: githubHeaders(jwt),
      body: JSON.stringify({ repositories: [config.repo], permissions: { issues: 'write' } }),
    }
  );
  if (!res.ok) throw new Error(`GitHub installation token request failed: ${res.status}`);
  const data = (await res.json()) as { token?: unknown };
  if (typeof data.token !== 'string' || !data.token) {
    throw new Error('GitHub installation token response had no token');
  }
  return data.token;
}

// ---- issue text -----------------------------------------------------------

interface JsErrorRow {
  fingerprint: string;
  name: string;
  message: string;
  top_frame: string;
  sample: string;
  first_seen: string;
  last_seen: string;
  count: number;
  filed_count: number;
  github_issue_number: number | null;
}

function parseSample(row: JsErrorRow): Partial<JsErrorPayload> {
  try {
    const parsed = JSON.parse(row.sample);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** Keeps report text from pinging people or breaking out of a code block. */
function neutralize(text: string): string {
  return text.replace(/@/g, '(at)').replace(/`/g, "'");
}

export function buildIssueTitle(row: JsErrorRow): string {
  const where = row.top_frame ? ` (${row.top_frame})` : '';
  const title = `JS error: ${row.name}: ${neutralize(row.message)}${where}`;
  return title.length > 200 ? `${title.slice(0, 197)}...` : title;
}

export function buildIssueBody(row: JsErrorRow): string {
  const sample = parseSample(row);
  const frames = Array.isArray(sample.frames) && sample.frames.length > 0 ? sample.frames : [];
  const cell = (v: unknown) => (typeof v === 'string' && v ? `\`${v}\`` : '-');
  return [
    'An uncaught error was reported from the browser game.',
    '',
    '| | |',
    '|---|---|',
    `| Fingerprint | \`${row.fingerprint.slice(0, 16)}\` |`,
    `| Reports so far | ${row.count} |`,
    `| First seen | ${row.first_seen} |`,
    `| Last seen | ${row.last_seen} |`,
    `| Where | ${cell(sample.where)} |`,
    `| Build | ${cell(sample.build)} |`,
    `| Era | ${cell(sample.era)} |`,
    `| Realm | ${cell(sample.realm)} |`,
    '',
    '**Message**',
    '',
    '```text',
    `${row.name}: ${neutralize(row.message)}`,
    '```',
    '',
    '**Top frames**',
    '',
    frames.length > 0 ? frames.map((f) => `- \`${f}\``).join('\n') : '- none reported',
    '',
    '---',
    'Filed automatically by the worker (`worker/jsErrors.ts`). Reports are anonymous and',
    'scrubbed in the browser before they are sent. More reports of the same break add a',
    'comment here instead of opening a new issue.',
  ].join('\n');
}

export function buildSpikeComment(row: JsErrorRow): string {
  const added = row.count - row.filed_count;
  return [
    `Still happening: ${added} more report${added === 1 ? '' : 's'} since the last update,`,
    `${row.count} in all. Last seen ${row.last_seen}.`,
  ].join(' ');
}

// ---- the cron job ---------------------------------------------------------

export interface JsErrorJobSummary {
  pruned: number;
  configured: boolean;
  issuesFiled: number;
  commentsAdded: number;
  failures: number;
}

/**
 * Prunes old rows, then files issues for new breaks and comments on spiking
 * ones, within the per-run caps. Does nothing but prune until the GitHub App
 * secrets are set. A failed call leaves its row untouched for the next run.
 */
export async function runJsErrorFilingJob(
  env: Env,
  options: { now?: number } = {}
): Promise<JsErrorJobSummary> {
  const now = options.now ?? Date.now();
  const cutoff = nowIso(now - JS_ERROR_RETENTION_DAYS * 86400 * 1000);
  const pruneRes = await env.DB.prepare('DELETE FROM js_error_reports WHERE last_seen < ?')
    .bind(cutoff)
    .run();
  const summary: JsErrorJobSummary = {
    pruned: pruneRes.meta?.changes ?? 0,
    configured: false,
    issuesFiled: 0,
    commentsAdded: 0,
    failures: 0,
  };

  const config = readGitHubConfig(env);
  if (!config) return summary;
  summary.configured = true;

  const { results: fresh } = await env.DB.prepare(
    `SELECT * FROM js_error_reports
     WHERE github_issue_number IS NULL
     ORDER BY count DESC, first_seen ASC
     LIMIT ?`
  )
    .bind(MAX_NEW_ISSUES_PER_RUN)
    .all<JsErrorRow>();
  const { results: spiking } = await env.DB.prepare(
    `SELECT * FROM js_error_reports
     WHERE github_issue_number IS NOT NULL
       AND count - filed_count >= MAX(?, filed_count)
     ORDER BY count - filed_count DESC
     LIMIT ?`
  )
    .bind(JS_ERROR_SPIKE_MIN, MAX_ISSUE_COMMENTS_PER_RUN)
    .all<JsErrorRow>();
  if (fresh.length === 0 && spiking.length === 0) return summary;

  let token: string;
  try {
    token = await fetchInstallationToken(config, now);
  } catch (err) {
    console.error('JS error filing: could not get a GitHub token', err);
    summary.failures += 1;
    return summary;
  }

  const repoUrl = `${GITHUB_API}/repos/${config.owner}/${config.repo}`;
  const at = nowIso(now);

  for (const row of fresh) {
    try {
      const res = await fetch(`${repoUrl}/issues`, {
        method: 'POST',
        headers: githubHeaders(token, 'token'),
        body: JSON.stringify({
          title: buildIssueTitle(row),
          body: buildIssueBody(row),
          ...(config.labels.length > 0 ? { labels: config.labels } : {}),
        }),
      });
      if (!res.ok) throw new Error(`create issue failed: ${res.status}`);
      const data = (await res.json()) as { number?: unknown };
      if (typeof data.number !== 'number') throw new Error('create issue returned no number');
      await env.DB.prepare(
        `UPDATE js_error_reports
         SET github_issue_number = ?, filed_count = ?, last_filed_at = ?
         WHERE fingerprint = ?`
      )
        .bind(data.number, row.count, at, row.fingerprint)
        .run();
      summary.issuesFiled += 1;
    } catch (err) {
      console.error('JS error filing: issue not created', err);
      summary.failures += 1;
    }
  }

  for (const row of spiking) {
    try {
      const res = await fetch(`${repoUrl}/issues/${row.github_issue_number}/comments`, {
        method: 'POST',
        headers: githubHeaders(token, 'token'),
        body: JSON.stringify({ body: buildSpikeComment(row) }),
      });
      if (!res.ok) throw new Error(`comment failed: ${res.status}`);
      await env.DB.prepare(
        'UPDATE js_error_reports SET filed_count = ?, last_filed_at = ? WHERE fingerprint = ?'
      )
        .bind(row.count, at, row.fingerprint)
        .run();
      summary.commentsAdded += 1;
    } catch (err) {
      console.error('JS error filing: comment not added', err);
      summary.failures += 1;
    }
  }

  return summary;
}
