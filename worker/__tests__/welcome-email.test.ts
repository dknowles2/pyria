import { applyD1Migrations, env } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PARENT_SESSION_COOKIE,
  PARENT_SESSION_TTL_SECONDS,
  signToken,
} from '../crypto';
import { PyriaD1 } from '../db';
import { createEmailSender, type EmailMessage, type EmailSender } from '../email';
import workerDefault from '../index';
import type { ParentSessionPayload } from '../types';
import {
  buildWelcomeEmailSubject,
  maybeSendParentWelcomeEmail,
  renderParentWelcomeEmail,
} from '../welcomeEmail';

const BASE = 'https://pyria.test';

async function makeParentCookie(email: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + PARENT_SESSION_TTL_SECONDS;
  const token = await signToken(
    { typ: 'parent', email, exp } satisfies ParentSessionPayload,
    env.PYRIA_SESSION_SECRET!
  );
  return `${PARENT_SESSION_COOKIE}=${token}`;
}

function makeExecCtx(): { ctx: ExecutionContext; pending: Promise<unknown>[] } {
  const pending: Promise<unknown>[] = [];
  const ctx = {
    waitUntil(p: Promise<unknown>) {
      pending.push(p);
    },
    passThroughOnException() {},
    props: {},
  } as unknown as ExecutionContext;
  return { ctx, pending };
}

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM digest_deliveries'),
    env.DB.prepare('DELETE FROM parent_preferences'),
    env.DB.prepare('DELETE FROM trial_attempts'),
    env.DB.prepare('DELETE FROM activity_events'),
    env.DB.prepare('DELETE FROM saves'),
    env.DB.prepare('DELETE FROM rate_limits'),
  ]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Parent Welcome Email — Template Rendering', () => {
  it('renders HTML and plain-text welcome email with session recovery steps, parent tips, and safe escaping', () => {
    const rendered = renderParentWelcomeEmail({
      ownerEmail: 'parent@example.com',
      heroName: 'Nova <Hero> & Co',
      baseUrl: 'https://play.pyria.dev/',
      unsubscribeToken: 'tok_unsub_123',
    });

    expect(rendered.to).toBe('parent@example.com');
    expect(rendered.subject).toBe("Welcome to Pyria! Nova <Hero> & Co's adventure is now linked");
    expect(rendered.consoleUrl).toBe('https://play.pyria.dev/console');
    expect(rendered.playUrl).toBe('https://play.pyria.dev');
    expect(rendered.preferencesUrl).toBe('https://play.pyria.dev/console/preferences');
    expect(rendered.unsubscribeUrl).toBe(
      'https://play.pyria.dev/api/email/unsubscribe?token=tok_unsub_123'
    );

    // HTML escapes hero name safely
    expect(rendered.html).toContain('Nova &lt;Hero&gt; &amp; Co');
    expect(rendered.html).not.toContain('Nova <Hero>');

    // Session recovery instructions & helpful tips present in both HTML and plain text
    for (const body of [rendered.html, rendered.text]) {
      expect(body).toContain('Rotate Hero Code');
      expect(body).toContain('Scan-to-Play');
      expect(body).toContain('I have a Hero Code');
      expect(body).not.toContain('EMBER-DRAGON-482103');
      expect(body).toContain('both will stay signed in and synced');
      expect(body).toContain('Switch to Hero-Only Mode');
      expect(body).toContain('Explorer');
      expect(body).toContain('Standard');
      expect(body).toContain('Challenge');
      expect(body).toContain('https://play.pyria.dev/console');
      expect(body).toContain('https://play.pyria.dev/console/preferences');
      expect(body).toContain('tok_unsub_123');
    }
  });

  it('handles blank hero name and omitted unsubscribe token gracefully', () => {
    expect(buildWelcomeEmailSubject('   ')).toBe('Welcome to Pyria! Your hero is now linked');
    const rendered = renderParentWelcomeEmail({
      ownerEmail: 'parent@example.com',
      heroName: '',
      baseUrl: 'https://play.pyria.dev',
    });
    expect(rendered.subject).toBe("Welcome to Pyria! Your Hero's adventure is now linked");
    expect(rendered.unsubscribeUrl).toBeNull();
    expect(rendered.html).not.toContain('/api/email/unsubscribe');
    expect(rendered.text).not.toContain('/api/email/unsubscribe');
  });
});

describe('Parent Welcome Email — Delivery Guardrails & Transport Fallback', () => {
  it('falls back to RESEND_API_KEY in createEmailSender when EMAIL_API_KEY is unset', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), init: init ?? {} });
      return new Response(JSON.stringify({ id: 're_fallback_1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const sender = createEmailSender(
      {
        ...env,
        EMAIL_API_KEY: '',
        RESEND_API_KEY: 're_magic_key',
        RESEND_API_URL: 'https://resend.test/emails',
      },
      mockFetch
    );
    expect(sender).not.toBeNull();

    const res = await sender!.send({
      to: 'parent@example.com',
      from: 'Pyria <updates@pyria.dev>',
      subject: 'Welcome',
      html: '<p>Hi</p>',
      text: 'Hi',
    });
    expect(res.providerMessageId).toBe('re_fallback_1');
    expect(calls[0].url).toBe('https://resend.test/emails');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe(
      'Bearer re_magic_key'
    );
  });

  it('enforces one-time atomic delivery, skips when priorHeroCount > 0, and releases slot on transient failure', async () => {
    const db = new PyriaD1(env);
    const sent: EmailMessage[] = [];
    const fakeSender: EmailSender = {
      async send(msg) {
        sent.push(msg);
        return { providerMessageId: `msg-${sent.length}` };
      },
    };

    // Invalid email skipped
    const invalidRes = await maybeSendParentWelcomeEmail({
      env,
      db,
      ownerEmail: '   ',
      heroName: 'Aria',
      priorHeroCount: 0,
      emailSender: fakeSender,
    });
    expect(invalidRes).toEqual({ sent: false, reason: 'invalid_email' });

    // Existing parent with prior heroes skipped
    const notFirstRes = await maybeSendParentWelcomeEmail({
      env,
      db,
      ownerEmail: 'veteran@example.com',
      heroName: 'Aria',
      priorHeroCount: 1,
      emailSender: fakeSender,
    });
    expect(notFirstRes).toEqual({ sent: false, reason: 'not_first_link' });

    // Missing transport skipped without recording sent_at
    const noTransportRes = await maybeSendParentWelcomeEmail({
      env,
      db,
      ownerEmail: 'notransport@example.com',
      heroName: 'Aria',
      priorHeroCount: 0,
      emailSender: null,
    });
    expect(noTransportRes).toEqual({ sent: false, reason: 'no_transport' });
    expect(await db.getWelcomeEmailSentAt('notransport@example.com')).toBeNull();

    // Transient failure releases the slot so a subsequent attempt can succeed
    const failingSender: EmailSender = {
      async send() {
        throw new Error('SMTP 503');
      },
    };
    const warnSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failRes = await maybeSendParentWelcomeEmail({
      env,
      db,
      ownerEmail: 'retry@example.com',
      heroName: 'Aria',
      priorHeroCount: 0,
      emailSender: failingSender,
    });
    expect(failRes).toEqual({ sent: false, reason: 'send_failed' });
    expect(warnSpy).toHaveBeenCalled();
    expect(await db.getWelcomeEmailSentAt('retry@example.com')).toBeNull();

    // Concurrent calls for the same parent send exactly once
    const [first, second] = await Promise.all([
      maybeSendParentWelcomeEmail({
        env,
        db,
        ownerEmail: 'retry@example.com',
        heroName: 'Aria',
        priorHeroCount: 0,
        emailSender: fakeSender,
      }),
      maybeSendParentWelcomeEmail({
        env,
        db,
        ownerEmail: 'RETRY@example.com',
        heroName: 'Aria',
        priorHeroCount: 0,
        emailSender: fakeSender,
      }),
    ]);
    expect([first.sent, second.sent].filter(Boolean)).toHaveLength(1);
    expect([first.reason, second.reason]).toContain('already_sent');
    expect(sent).toHaveLength(1);
    expect(await db.getWelcomeEmailSentAt('retry@example.com')).toBeTruthy();
  });
});

describe('Parent Welcome Email — End-to-End Linking & Hero Creation Flows', () => {
  it('sends welcome email once on first claim-hero (linkToken), not on second hero or re-claim', async () => {
    const sentPayloads: any[] = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const target =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (target === 'https://email.test/send') {
        sentPayloads.push(JSON.parse(String(init?.body || '{}')));
        return new Response(JSON.stringify({ id: `welcome_${sentPayloads.length}` }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(input as any, init);
    }) as typeof fetch;

    const testEnv = {
      ...env,
      EMAIL_API_KEY: 'test-welcome-key',
      EMAIL_API_URL: 'https://email.test/send',
      EMAIL_FROM: 'Pyria <updates@pyria.dev>',
      PYRIA_BASE_URL: 'https://play.pyria.dev',
    };

    try {
      const parentCookie = await makeParentCookie('firstparent@example.com');

      // Kid creates two unowned heroes
      const create1 = await workerDefault.fetch(
        new Request(`${BASE}/api/auth/hero-code/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: BASE },
          body: JSON.stringify({ heroName: 'Ember' }),
        }),
        testEnv
      );
      const hero1 = (await create1.json()) as any;

      const create2 = await workerDefault.fetch(
        new Request(`${BASE}/api/auth/hero-code/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: BASE },
          body: JSON.stringify({ heroName: 'Spark' }),
        }),
        testEnv
      );
      const hero2 = (await create2.json()) as any;

      // Parent links first hero via linkToken -> sends welcome email
      const { ctx: ctx1, pending: pending1 } = makeExecCtx();
      const claim1 = await workerDefault.fetch(
        new Request(`${BASE}/api/console/claim-hero`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: parentCookie },
          body: JSON.stringify({ linkToken: hero1.parentLinkToken }),
        }),
        testEnv,
        ctx1
      );
      expect(claim1.status).toBe(200);
      await Promise.all(pending1);

      expect(sentPayloads).toHaveLength(1);
      expect(sentPayloads[0].to).toEqual(['firstparent@example.com']);
      expect(sentPayloads[0].subject).toContain('Welcome to Pyria');
      expect(sentPayloads[0].subject).toContain('Ember');
      expect(sentPayloads[0].html).toContain('Rotate Hero Code');
      expect(sentPayloads[0].text).toContain('Scan-to-Play');

      // Re-claiming same hero does NOT send another welcome email
      const { ctx: ctxRe, pending: pendingRe } = makeExecCtx();
      const reclaim = await workerDefault.fetch(
        new Request(`${BASE}/api/console/claim-hero`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: parentCookie },
          body: JSON.stringify({ linkToken: hero1.parentLinkToken }),
        }),
        testEnv,
        ctxRe
      );
      expect(reclaim.status).toBe(200);
      await Promise.all(pendingRe);
      expect(sentPayloads).toHaveLength(1);

      // Linking a second hero via Hero Code does NOT send another welcome email
      const { ctx: ctx2, pending: pending2 } = makeExecCtx();
      const claim2 = await workerDefault.fetch(
        new Request(`${BASE}/api/console/claim-hero`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: parentCookie },
          body: JSON.stringify({ heroCode: hero2.heroCode }),
        }),
        testEnv,
        ctx2
      );
      expect(claim2.status).toBe(200);
      await Promise.all(pending2);
      expect(sentPayloads).toHaveLength(1);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('sends welcome email once on first POST /api/console/heroes and never fails request if email provider errors', async () => {
    let shouldFail = true;
    const sentPayloads: any[] = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const target =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (target === 'https://email.test/send') {
        if (shouldFail) {
          return new Response('Upstream error', { status: 500 });
        }
        sentPayloads.push(JSON.parse(String(init?.body || '{}')));
        return new Response(JSON.stringify({ id: 'welcome_hero_create' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(input as any, init);
    }) as typeof fetch;

    const testEnv = {
      ...env,
      EMAIL_API_KEY: 'test-welcome-key',
      EMAIL_API_URL: 'https://email.test/send',
      EMAIL_FROM: 'Pyria <updates@pyria.dev>',
      PYRIA_BASE_URL: 'https://play.pyria.dev',
    };

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      // Case 1: Email provider 500 does not fail hero creation
      const parentACookie = await makeParentCookie('providerfail@example.com');
      const { ctx: ctxFail, pending: pendingFail } = makeExecCtx();
      const resFail = await workerDefault.fetch(
        new Request(`${BASE}/api/console/heroes`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: parentACookie },
          body: JSON.stringify({ heroName: 'Resilient' }),
        }),
        testEnv,
        ctxFail
      );
      expect(resFail.status).toBe(201);
      await Promise.all(pendingFail);
      expect(errSpy).toHaveBeenCalled();

      // Case 2: Normal first hero creation via Parent Console sends welcome email once
      shouldFail = false;
      const parentBCookie = await makeParentCookie('newparent@example.com');
      const { ctx: ctx1, pending: pending1 } = makeExecCtx();
      const res1 = await workerDefault.fetch(
        new Request(`${BASE}/api/console/heroes`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: parentBCookie },
          body: JSON.stringify({ heroName: 'Luna' }),
        }),
        testEnv,
        ctx1
      );
      expect(res1.status).toBe(201);
      await Promise.all(pending1);
      expect(sentPayloads).toHaveLength(1);
      expect(sentPayloads[0].to).toEqual(['newparent@example.com']);
      expect(sentPayloads[0].subject).toContain('Luna');

      // Second hero creation does not send again
      const { ctx: ctx2, pending: pending2 } = makeExecCtx();
      const res2 = await workerDefault.fetch(
        new Request(`${BASE}/api/console/heroes`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: parentBCookie },
          body: JSON.stringify({ heroName: 'Orion' }),
        }),
        testEnv,
        ctx2
      );
      expect(res2.status).toBe(201);
      await Promise.all(pending2);
      expect(sentPayloads).toHaveLength(1);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
