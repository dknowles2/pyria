import { handleAdminTrialMetrics } from './analytics';
import {
  handleCreateHeroLinkToken,
  handleGetMe,
  handleGoogleCallback,
  handleGoogleStart,
  handleHeroCodeCreate,
  handleHeroCodeRedeem,
  handleHeroPlayPreview,
  handleLogout,
  handleMagicLinkRequest,
  handleMagicLinkVerify,
  resolveAuthContext,
} from './auth';
import {
  handleAdminDigestPreview,
  handleConsolePreferencesPage,
  handleConsoleRequest,
  handleUnsubscribeRequest,
  serveConsoleDigestPrefsScript,
} from './console';
import { PyriaD1 } from './db';
import { runWeeklyDigestJob } from './digest';
import { JS_ERROR_CRON, recordJsError, runJsErrorFilingJob } from './jsErrors';
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from './rateLimit';
import {
  applySecurityHeaders,
  buildPySandboxCsp,
  cacheControlForPath,
  checkSameOrigin,
  jsonResponse,
  normalizePathname,
  safeDecodeSegment,
} from './security';
import type { AuthContext, Env, SavePreferences } from './types';
import {
  MAX_ATTEMPT_BODY_BYTES,
  MAX_JS_ERROR_BODY_BYTES,
  MAX_SAVE_BODY_BYTES,
  MAX_TELEMETRY_BODY_BYTES,
  QuotaError,
  ValidationError,
  normalizeEmail,
  readJsonBody,
  validateAttemptPayload,
  validateGuestTrialAttemptPayload,
  validateJsErrorPayload,
  validatePreferences,
  validateUsageEventPayload,
} from './validation';

const DEFAULT_SAVES_RATE_LIMIT = 20;
const DEFAULT_SAVES_RATE_WINDOW_SEC = 600;
const DEFAULT_TELEMETRY_RATE_LIMIT = 240;
const DEFAULT_TELEMETRY_RATE_WINDOW_SEC = 600;
// A browser sends each distinct break once per page load (and at most ten per
// session), so this only bites a loop or a hand-made flood.
const DEFAULT_JS_ERROR_RATE_LIMIT = 30;
const DEFAULT_JS_ERROR_RATE_WINDOW_SEC = 600;
const MUTATING_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH']);

let cachedSandboxCsp: string | null = null;

async function canAccessSave(
  db: PyriaD1,
  auth: AuthContext,
  saveId: string
): Promise<{ status: 200 | 403 | 404 }> {
  const row = await db.getSaveRow(saveId);
  if (!row) return { status: 404 };

  if (auth.isAdmin) return { status: 200 };
  if (auth.heroSaveId && auth.heroSaveId === saveId) return { status: 200 };
  if (auth.parentEmail) {
    const owner = normalizeEmail(row.owner_email);
    if (owner && owner === auth.parentEmail) return { status: 200 };
  }
  return { status: 403 };
}

async function handleApiConfig(
  request: Request,
  env: Env,
  auth: AuthContext
): Promise<Response> {
  const [gameRes, catalogRes] = await Promise.all([
    env.ASSETS.fetch(new Request(new URL('/content/game.json', request.url).toString())),
    env.ASSETS.fetch(new Request(new URL('/content/catalog.json', request.url).toString())),
  ]);
  if (!gameRes.ok || !catalogRes.ok) {
    return jsonResponse({ error: 'Content file missing' }, 404);
  }

  const game = (await gameRes.json()) as Record<string, unknown>;
  const catalog = (await catalogRes.json()) as Record<string, unknown>;

  // Merge active hero's per-hero preferences into game.globalDifficultyOverride
  if (auth.heroPreferences && Object.keys(auth.heroPreferences).length > 0) {
    const baseDiff =
      game.globalDifficultyOverride &&
      typeof game.globalDifficultyOverride === 'object' &&
      !Array.isArray(game.globalDifficultyOverride)
        ? { ...(game.globalDifficultyOverride as Record<string, unknown>) }
        : {};
    if (auth.heroPreferences.difficulty !== undefined) {
      baseDiff.mode = auth.heroPreferences.difficulty;
    }
    if (auth.heroPreferences.showRawTracebacks !== undefined) {
      baseDiff.showRawTracebacks = auth.heroPreferences.showRawTracebacks;
    }
    if (auth.heroPreferences.maxPipHints !== undefined) {
      baseDiff.maxHintsAllowed = auth.heroPreferences.maxPipHints;
    }
    game.globalDifficultyOverride = baseDiff;
  }

  return jsonResponse({
    game,
    catalog,
    heroPreferences: auth.heroPreferences ?? null,
  });
}

async function handleApi(
  request: Request,
  env: Env,
  url: URL,
  ctx?: ExecutionContext
): Promise<Response> {
  const method = request.method.toUpperCase();
  const pathname = url.pathname;
  const db = new PyriaD1(env);

  // Stateless RFC 8058 One-Click Unsubscribe (GET & cross-origin POST authenticated by HMAC token, no cookies)
  if ((method === 'GET' || method === 'POST') && pathname === '/api/email/unsubscribe') {
    return handleUnsubscribeRequest(request, env, db, url);
  }

  if (MUTATING_METHODS.has(method)) {
    const csrfError = checkSameOrigin(request);
    if (csrfError) return csrfError;
  }

  // Disable /api/builder/* in production
  if (pathname === '/api/builder' || pathname.startsWith('/api/builder/')) {
    return jsonResponse(
      {
        error:
          'Builder authoring is disabled in production. Use /console for Parent & Admin progress.',
      },
      403
    );
  }

  // Anonymous, aggregate-only Guest Mode telemetry (same-origin + rate-limited, no PII/code)
  if (method === 'POST' && pathname === '/api/telemetry/trial-attempt') {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(
      env.DB,
      `telemetry:${ip}`,
      DEFAULT_TELEMETRY_RATE_LIMIT,
      DEFAULT_TELEMETRY_RATE_WINDOW_SEC
    );
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl.retryAfterSeconds);
    }

    let body: Record<string, unknown>;
    try {
      body = await readJsonBody(request, MAX_TELEMETRY_BODY_BYTES);
    } catch (err) {
      if (err instanceof ValidationError) {
        return jsonResponse({ error: err.message }, err.status);
      }
      return jsonResponse({ error: 'Invalid request body' }, 400);
    }

    let payload: ReturnType<typeof validateGuestTrialAttemptPayload>;
    try {
      payload = validateGuestTrialAttemptPayload(body);
    } catch (err) {
      if (err instanceof ValidationError) {
        return jsonResponse({ error: err.message }, err.status);
      }
      return jsonResponse({ error: 'Invalid telemetry payload' }, 400);
    }

    await db.recordGuestTrialAttempt(payload);
    return jsonResponse({ ok: true }, 202);
  }

  if (method === 'POST' && pathname === '/api/telemetry/event') {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(
      env.DB,
      `telemetry:${ip}`,
      DEFAULT_TELEMETRY_RATE_LIMIT,
      DEFAULT_TELEMETRY_RATE_WINDOW_SEC
    );
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl.retryAfterSeconds);
    }

    let body: Record<string, unknown>;
    try {
      body = await readJsonBody(request, MAX_TELEMETRY_BODY_BYTES);
    } catch (err) {
      if (err instanceof ValidationError) {
        return jsonResponse({ error: err.message }, err.status);
      }
      return jsonResponse({ error: 'Invalid request body' }, 400);
    }

    let payload: ReturnType<typeof validateUsageEventPayload>;
    try {
      payload = validateUsageEventPayload(body);
    } catch (err) {
      if (err instanceof ValidationError) {
        return jsonResponse({ error: err.message }, err.status);
      }
      return jsonResponse({ error: 'Invalid telemetry event payload' }, 400);
    }

    await db.recordUsageEvent(payload.eventType, payload.dimension);
    return jsonResponse({ ok: true }, 202);
  }

  // Anonymous uncaught-JS-error reports (same-origin + rate-limited). Handled
  // before auth is resolved on purpose: a report is never tied to a hero,
  // a save or a parent, even when the request carries a session cookie.
  if (method === 'POST' && pathname === '/api/telemetry/js-error') {
    const ip = getClientIp(request);
    const limit =
      Number.parseInt(env.PYRIA_RATE_LIMIT_JS_ERROR || '', 10) || DEFAULT_JS_ERROR_RATE_LIMIT;
    const rl = await checkRateLimit(
      env.DB,
      `js-error:${ip}`,
      limit,
      DEFAULT_JS_ERROR_RATE_WINDOW_SEC
    );
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl.retryAfterSeconds);
    }

    let payload: ReturnType<typeof validateJsErrorPayload>;
    try {
      payload = validateJsErrorPayload(await readJsonBody(request, MAX_JS_ERROR_BODY_BYTES));
    } catch (err) {
      if (err instanceof ValidationError) {
        return jsonResponse({ error: err.message }, err.status);
      }
      return jsonResponse({ error: 'Invalid error report' }, 400);
    }

    await recordJsError(env.DB, payload);
    return jsonResponse({ ok: true }, 202);
  }

  // Auth endpoints that don't require pre-resolved session
  if (method === 'POST' && pathname === '/api/auth/hero-code/create') {
    return handleHeroCodeCreate(request, env, db);
  }
  if (method === 'POST' && pathname === '/api/auth/hero-code/redeem') {
    return handleHeroCodeRedeem(request, env, db);
  }
  if (method === 'POST' && pathname === '/api/auth/play-preview') {
    return handleHeroPlayPreview(request, env, db);
  }
  if (method === 'GET' && pathname === '/api/auth/google/start') {
    return handleGoogleStart(request, env);
  }
  if (method === 'GET' && pathname === '/api/auth/google/callback') {
    return handleGoogleCallback(request, env);
  }
  if (method === 'POST' && pathname === '/api/auth/magic-link/request') {
    return handleMagicLinkRequest(request, env);
  }
  if (method === 'GET' && pathname === '/api/auth/magic-link/verify') {
    return handleMagicLinkVerify(request, env);
  }
  if (method === 'POST' && pathname === '/api/auth/logout') {
    return handleLogout(request);
  }

  const auth = await resolveAuthContext(request, env, db);

  if (method === 'POST' && pathname === '/api/auth/hero-link-token') {
    return handleCreateHeroLinkToken(request, env, db, auth);
  }

  // GET /api/me
  if ((method === 'GET' || method === 'HEAD') && pathname === '/api/me') {
    return handleGetMe(auth);
  }

  // GET /api/health
  if ((method === 'GET' || method === 'HEAD') && pathname === '/api/health') {
    const payload: Record<string, unknown> = { ok: true, mode: 'cloudflare' };
    if (auth.isAdmin) {
      payload.saveCount = await db.countSaves();
    }
    return jsonResponse(payload);
  }

  // GET /api/config
  if ((method === 'GET' || method === 'HEAD') && pathname === '/api/config') {
    return handleApiConfig(request, env, auth);
  }

  // Admin-only Trial Calibration Metrics API
  if ((method === 'GET' || method === 'HEAD') && pathname === '/api/admin/trial-metrics') {
    return handleAdminTrialMetrics(request, env, auth, url);
  }

  // Parent & Admin Console API (/api/console/*)
  if (pathname.startsWith('/api/console/')) {
    return handleConsoleRequest(request, env, db, auth, url, ctx);
  }

  // Admin Digest Preview API (POST /api/admin/digest/preview)
  if (method === 'POST' && pathname === '/api/admin/digest/preview') {
    return handleAdminDigestPreview(request, env, db, auth, url);
  }

  // /api/saves
  if (pathname === '/api/saves') {
    if (method === 'GET' || method === 'HEAD') {
      if (auth.isAdmin) {
        const ownerParam = (url.searchParams.get('owner') || '').trim().toLowerCase();
        const saves =
          ownerParam === 'all' || (!ownerParam && !auth.parentEmail)
            ? await db.listSaves(null)
            : await db.listSaves(ownerParam || auth.parentEmail);
        return jsonResponse({ saves });
      }
      if (auth.parentEmail) {
        const saves = await db.listSaves(auth.parentEmail);
        return jsonResponse({ saves });
      }
      if (auth.heroSaveId) {
        const save = await db.getSave(auth.heroSaveId);
        return jsonResponse({ saves: save ? [save] : [] });
      }
      return jsonResponse({ saves: [] });
    }

    if (method === 'POST') {
      if (!auth.parentEmail && !auth.isAdmin) {
        return jsonResponse(
          { error: 'Authentication required. Use guest mode or create a Hero Code.' },
          401
        );
      }

      const limit =
        Number.parseInt(env.PYRIA_RATE_LIMIT_SAVES || '', 10) || DEFAULT_SAVES_RATE_LIMIT;
      const ip = getClientIp(request);
      const rl = await checkRateLimit(
        env.DB,
        `saves-create:${ip}`,
        limit,
        DEFAULT_SAVES_RATE_WINDOW_SEC
      );
      if (!rl.allowed) {
        return rateLimitExceededResponse(rl.retryAfterSeconds);
      }

      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(request, MAX_SAVE_BODY_BYTES);
      } catch (err) {
        if (err instanceof ValidationError) {
          return jsonResponse({ error: err.message }, err.status);
        }
        return jsonResponse({ error: 'Invalid request body' }, 400);
      }

      if (
        body.save &&
        typeof body.save === 'object' &&
        !Array.isArray(body.save) &&
        Object.keys(body).length === 1
      ) {
        body = body.save as Record<string, unknown>;
      }

      const requestedOwner = normalizeEmail(body.ownerEmail);
      const ownerEmail = auth.isAdmin && requestedOwner ? requestedOwner : auth.parentEmail;

      let preferences: SavePreferences = {};
      const saveBody: Record<string, unknown> = { ...body };
      if ('preferences' in saveBody) {
        const rawPrefs = saveBody.preferences;
        delete saveBody.preferences;
        if (rawPrefs !== null && rawPrefs !== undefined) {
          if (typeof rawPrefs !== 'object' || Array.isArray(rawPrefs)) {
            return jsonResponse({ error: 'preferences must be an object' }, 400);
          }
          try {
            preferences = validatePreferences(rawPrefs as Record<string, unknown>);
          } catch (err) {
            if (err instanceof ValidationError) {
              return jsonResponse({ error: err.message }, err.status);
            }
            return jsonResponse({ error: 'Invalid preferences' }, 400);
          }
        }
      }

      try {
        const save = await db.createSave(saveBody, { ownerEmail, preferences });
        return jsonResponse({ save }, 201);
      } catch (err) {
        if (err instanceof ValidationError || err instanceof QuotaError) {
          return jsonResponse({ error: err.message }, err.status);
        }
        throw err;
      }
    }
  }

  // /api/saves/:id and /api/saves/:id/attempts
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length === 3 && parts[0] === 'api' && parts[1] === 'saves') {
    const saveId = safeDecodeSegment(parts[2]);
    if (saveId === null) return jsonResponse({ error: 'Invalid URL encoding' }, 400);
    const access = await canAccessSave(db, auth, saveId);
    if (access.status === 404) return jsonResponse({ error: 'Save not found' }, 404);
    if (access.status === 403) return jsonResponse({ error: 'Forbidden' }, 403);

    if (method === 'GET' || method === 'HEAD') {
      const save = await db.getSave(saveId);
      if (!save) return jsonResponse({ error: 'Save not found' }, 404);
      return jsonResponse({ save });
    }

    if (method === 'PUT') {
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(request, MAX_SAVE_BODY_BYTES);
      } catch (err) {
        if (err instanceof ValidationError) {
          return jsonResponse({ error: err.message }, err.status);
        }
        return jsonResponse({ error: 'Invalid request body' }, 400);
      }

      if (
        body.save &&
        typeof body.save === 'object' &&
        !Array.isArray(body.save) &&
        Object.keys(body).length === 1
      ) {
        body = body.save as Record<string, unknown>;
      }

      try {
        const updated = await db.updateSave(saveId, body);
        if (!updated) return jsonResponse({ error: 'Save not found' }, 404);
        return jsonResponse({ save: updated });
      } catch (err) {
        if (err instanceof ValidationError) {
          return jsonResponse({ error: err.message }, err.status);
        }
        throw err;
      }
    }

    if (method === 'DELETE') {
      // Child hero sessions cannot delete saves directly; only parent owner or admin can delete
      if (!auth.isAdmin && !auth.parentEmail) {
        return jsonResponse({ error: 'Parent or admin authentication required to delete saves' }, 403);
      }
      const deleted = await db.deleteSave(saveId);
      if (!deleted) return jsonResponse({ error: 'Save not found' }, 404);
      return jsonResponse({ ok: true, deletedId: saveId });
    }
  }

  // PUT /api/saves/:id/locale: the one preference a hero may set for itself.
  // Difficulty and hints stay with a parent in the Parent Console, but the
  // language is the child's to pick. It has to be stored on the hero rather
  // than only on the device, because the hero's preference outranks the
  // device's when the game starts, so a choice saved only locally would be
  // undone on the next load.
  if (
    parts.length === 4 &&
    parts[0] === 'api' &&
    parts[1] === 'saves' &&
    parts[3] === 'locale'
  ) {
    const saveId = safeDecodeSegment(parts[2]);
    if (saveId === null) return jsonResponse({ error: 'Invalid URL encoding' }, 400);
    const access = await canAccessSave(db, auth, saveId);
    if (access.status === 404) return jsonResponse({ error: 'Save not found' }, 404);
    if (access.status === 403) return jsonResponse({ error: 'Forbidden' }, 403);
    if (method !== 'PUT') return jsonResponse({ error: 'Method not allowed' }, 405);

    let body: Record<string, unknown>;
    try {
      body = await readJsonBody(request, 1024);
    } catch (err) {
      if (err instanceof ValidationError) {
        return jsonResponse({ error: err.message }, err.status);
      }
      return jsonResponse({ error: 'Invalid request body' }, 400);
    }
    if (body.locale === undefined || body.locale === null) {
      return jsonResponse({ error: 'locale is required' }, 400);
    }

    // Only `locale` is read, so nothing else in the body can reach the
    // parent-controlled preferences.
    let prefs: SavePreferences;
    try {
      prefs = validatePreferences({ locale: body.locale });
    } catch (err) {
      if (err instanceof ValidationError) {
        return jsonResponse({ error: err.message }, err.status);
      }
      return jsonResponse({ error: 'Invalid locale' }, 400);
    }

    const updated = await db.updatePreferences(saveId, prefs);
    if (!updated) return jsonResponse({ error: 'Save not found' }, 404);
    return jsonResponse(updated);
  }

  if (
    parts.length === 4 &&
    parts[0] === 'api' &&
    parts[1] === 'saves' &&
    parts[3] === 'attempts'
  ) {
    const saveId = safeDecodeSegment(parts[2]);
    if (saveId === null) return jsonResponse({ error: 'Invalid URL encoding' }, 400);
    const access = await canAccessSave(db, auth, saveId);
    if (access.status === 404) return jsonResponse({ error: 'Save not found' }, 404);
    if (access.status === 403) return jsonResponse({ error: 'Forbidden' }, 403);

    if (method === 'GET' || method === 'HEAD') {
      const attempts = await db.listAttempts(saveId);
      if (!attempts) return jsonResponse({ error: 'Save not found' }, 404);
      return jsonResponse({ attempts });
    }

    if (method === 'POST') {
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(request, MAX_ATTEMPT_BODY_BYTES);
      } catch (err) {
        if (err instanceof ValidationError) {
          return jsonResponse({ error: err.message }, err.status);
        }
        return jsonResponse({ error: 'Invalid request body' }, 400);
      }

      let attempt: ReturnType<typeof validateAttemptPayload>;
      try {
        attempt = validateAttemptPayload(body);
      } catch (err) {
        if (err instanceof ValidationError) {
          return jsonResponse({ error: err.message }, err.status);
        }
        return jsonResponse({ error: 'Invalid attempt payload' }, 400);
      }

      const attemptId = await db.logAttempt({ saveId, ...attempt });
      if (attemptId === null) return jsonResponse({ error: 'Save not found' }, 404);
      return jsonResponse({ ok: true, attemptId }, 201);
    }
  }

  return jsonResponse({ error: 'Unknown API endpoint' }, 404);
}

async function serveStaticWithHeaders(
  request: Request,
  env: Env,
  normalizedPath: string
): Promise<Response> {
  const method = request.method.toUpperCase();
  const lowerPath = normalizedPath.toLowerCase();

  // Block any mutating requests to /builder/* in production
  if (
    MUTATING_METHODS.has(method) &&
    (lowerPath === '/builder' || lowerPath.startsWith('/builder/'))
  ) {
    return jsonResponse({ error: 'Builder writes are disabled in production' }, 403);
  }

  // Handle /py-sandbox.html (case-insensitive & percent-decoded) with strict opaque-origin hashed CSP.
  // Always fetch with GET when computing cachedSandboxCsp so HEAD on a cold isolate never caches an empty hash!
  if (lowerPath === '/py-sandbox.html') {
    const assetUrl = new URL('/py-sandbox.html', request.url);
    const assetRes = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' }));
    if (!assetRes.ok) {
      return jsonResponse({ error: 'Sandbox file not found' }, 404);
    }
    const htmlText = await assetRes.text();
    if (!cachedSandboxCsp) {
      const computed = await buildPySandboxCsp(htmlText);
      if (computed.includes("'sha256-")) {
        cachedSandboxCsp = computed;
      }
    }
    const headers = new Headers(assetRes.headers);
    headers.set('Content-Type', 'text/html; charset=utf-8');
    headers.set('Cache-Control', 'public, max-age=300');
    applySecurityHeaders(headers, {
      csp: cachedSandboxCsp ?? (await buildPySandboxCsp(htmlText)),
      frameOptions: 'SAMEORIGIN',
    });
    return new Response(method === 'HEAD' ? null : htmlText, {
      status: assetRes.status,
      headers,
    });
  }

  // Route SPA game screens (/new, /play/:saveId) cleanly to /index.html so page refreshes stay in-app
  if (
    lowerPath === '/new' ||
    lowerPath === '/new/' ||
    lowerPath === '/play' ||
    lowerPath.startsWith('/play/')
  ) {
    const indexRes = await env.ASSETS.fetch(
      new Request(new URL('/index.html', request.url).toString(), { method })
    );
    const headers = new Headers(indexRes.headers);
    headers.set('Cache-Control', 'no-cache');
    applySecurityHeaders(headers);
    return new Response(method === 'HEAD' ? null : indexRes.body, {
      status: indexRes.status,
      headers,
    });
  }

  // Parent Console email preferences page & toggle script
  if (
    (lowerPath === '/console/preferences' || lowerPath === '/console/email-preferences') &&
    (method === 'GET' || method === 'HEAD' || method === 'POST')
  ) {
    const db = new PyriaD1(env);
    const auth = await resolveAuthContext(request, env, db);
    return handleConsolePreferencesPage(request, db, auth);
  }

  if (lowerPath === '/console/digest-prefs.js' && (method === 'GET' || method === 'HEAD')) {
    return serveConsoleDigestPrefsScript();
  }

  // Route /console, /console/*, /admin, /admin/*, /builder, /builder/* cleanly to console/builder assets
  let assetReq = request;
  if (
    lowerPath === '/console' ||
    lowerPath === '/console/' ||
    lowerPath === '/admin' ||
    lowerPath === '/admin/' ||
    lowerPath === '/builder' ||
    lowerPath === '/builder/'
  ) {
    // Prefer /console/index.html if frontend added one, otherwise serve /builder/index.html
    let baseHtmlRes: Response | null = null;
    if (lowerPath.startsWith('/console')) {
      const consoleTry = await env.ASSETS.fetch(
        new Request(new URL('/console/index.html', request.url).toString(), { method: 'GET' })
      );
      if (consoleTry.ok) {
        baseHtmlRes = consoleTry;
      }
    }
    if (!baseHtmlRes && (lowerPath === '/console' || lowerPath === '/console/')) {
      const fallbackTry = await env.ASSETS.fetch(
        new Request(new URL('/builder/index.html', request.url).toString(), { method: 'GET' })
      );
      if (fallbackTry.ok) {
        baseHtmlRes = fallbackTry;
      }
    }
    if (baseHtmlRes) {
      const htmlText = await baseHtmlRes.text();
      const injected = htmlText.includes('digest-prefs.js')
        ? htmlText
        : htmlText.replace(
            /<\/body>/i,
            '  <script src="/console/digest-prefs.js" defer></script>\n</body>'
          );
      const headers = new Headers(baseHtmlRes.headers);
      headers.set('Content-Type', 'text/html; charset=utf-8');
      headers.set('Cache-Control', 'no-cache');
      applySecurityHeaders(headers);
      return new Response(method === 'HEAD' ? null : injected, {
        status: baseHtmlRes.status,
        headers,
      });
    }
    assetReq = new Request(new URL('/builder/index.html', request.url).toString(), { method });
  } else if (lowerPath.startsWith('/console/') || lowerPath.startsWith('/admin/')) {
    // First try direct asset; if 404, fallback to /builder/<subpath>
    const directRes = await env.ASSETS.fetch(request);
    if (directRes.ok) {
      const headers = new Headers(directRes.headers);
      headers.set('Cache-Control', cacheControlForPath(normalizedPath));
      applySecurityHeaders(headers);
      return new Response(method === 'HEAD' ? null : directRes.body, {
        status: directRes.status,
        headers,
      });
    }
    const sub = normalizedPath.replace(/^\/(console|admin)\//i, '');
    assetReq = new Request(new URL(`/builder/${sub}`, request.url).toString(), { method });
  }

  const assetRes = await env.ASSETS.fetch(assetReq);
  const headers = new Headers(assetRes.headers);
  headers.set('Cache-Control', cacheControlForPath(normalizedPath));
  applySecurityHeaders(headers);

  return new Response(method === 'HEAD' ? null : assetRes.body, {
    status: assetRes.status,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const normalizedPath = normalizePathname(url.pathname);
    if (normalizedPath === null) {
      return jsonResponse({ error: 'Invalid URL path' }, 400);
    }
    try {
      if (normalizedPath.startsWith('/api/')) {
        return await handleApi(request, env, url, ctx);
      }
      return await serveStaticWithHeaders(request, env, normalizedPath);
    } catch (err) {
      console.error('Unhandled worker error:', err);
      return jsonResponse({ error: 'Internal server error' }, 500);
    }
  },

  async scheduled(
    controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext
  ): Promise<void> {
    if (controller.cron === JS_ERROR_CRON) {
      ctx.waitUntil(runJsErrorFilingJob(env, { now: controller.scheduledTime }));
      return;
    }
    ctx.waitUntil(
      runWeeklyDigestJob(env, {
        scheduledTime: controller.scheduledTime,
      })
    );
  },
};
