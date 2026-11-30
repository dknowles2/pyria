import { getSessionSecret } from './auth';
import { PyriaD1 } from './db';
import { createUnsubscribeToken, escapeHtml, getDigestBaseUrl } from './digest';
import { type EmailSender, createEmailSender, getEmailFrom } from './email';
import type { Env } from './types';
import { normalizeEmail } from './validation';

export interface RenderedWelcomeEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  consoleUrl: string;
  playUrl: string;
  preferencesUrl: string;
  unsubscribeUrl: string | null;
}

export function buildWelcomeEmailSubject(heroName: string): string {
  const cleanName = heroName.replace(/[\r\n]+/g, ' ').trim();
  if (!cleanName) {
    return 'Welcome to Pyria! Your hero is now linked';
  }
  return `Welcome to Pyria! ${cleanName}'s adventure is now linked`;
}

/**
 * Render a warm, parent-friendly, mobile-responsive HTML + plain-text welcome email
 * explaining how to recover/resume a child's existing session and helpful Parent Console tips.
 */
export function renderParentWelcomeEmail(params: {
  ownerEmail: string;
  heroName: string;
  baseUrl: string;
  unsubscribeToken?: string | null;
}): RenderedWelcomeEmail {
  const baseUrl = params.baseUrl.replace(/\/+$/, '');
  const consoleUrl = `${baseUrl}/console`;
  const playUrl = baseUrl;
  const preferencesUrl = `${baseUrl}/console/preferences`;
  const unsubscribeUrl = params.unsubscribeToken
    ? `${baseUrl}/api/email/unsubscribe?token=${encodeURIComponent(params.unsubscribeToken)}`
    : null;

  const heroName = params.heroName.replace(/[\r\n]+/g, ' ').trim() || 'Your Hero';
  const subject = buildWelcomeEmailSubject(heroName);
  const safeHero = escapeHtml(heroName);
  const safeEmail = escapeHtml(params.ownerEmail);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="max-width:600px;margin:0 auto;padding:24px 16px;">
    <div style="padding:22px 24px;border-radius:14px 14px 0 0;background:#1e1b4b;color:#ffffff;">
      <div style="font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#c7d2fe;font-weight:700;">Pyria Parent Console</div>
      <h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;color:#ffffff;">Welcome to Pyria!</h1>
      <div style="margin-top:6px;font-size:14px;color:#e0e7ff;">${safeHero}'s Python adventure is now safely linked to your parent account.</div>
    </div>

    <div style="padding:22px 24px;background:#f1f5f9;border-radius:0 0 14px 14px;">
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
        Thanks for linking <strong>${safeHero}</strong> to <strong>${safeEmail}</strong>! Their solved trials, rescued dragons, and Byte Shards are now backed up in the cloud under your Parent Console.
      </p>

      <div style="margin:0 0 16px;padding:18px;border-radius:12px;background:#ffffff;border:1px solid #e2e8f0;">
        <h2 style="margin:0 0 10px;font-size:16px;color:#0f172a;">How to Recover or Resume ${safeHero}'s Existing Session</h2>
        <p style="margin:0 0 10px;font-size:13.5px;line-height:1.6;color:#334155;">
          If your child ever gets signed out, clears browser data, or wants to play on a different tablet or computer, you can get them right back into their existing save in seconds:
        </p>
        <ol style="margin:0 0 12px;padding-left:20px;font-size:13.5px;line-height:1.65;color:#334155;">
          <li style="margin-bottom:6px;">Open the <a href="${escapeHtml(consoleUrl)}" style="color:#4f46e5;font-weight:600;text-decoration:underline;">Parent Console</a> and sign in with <strong>${safeEmail}</strong>.</li>
          <li style="margin-bottom:6px;">Find <strong>${safeHero}</strong>'s card and click <strong>Rotate Hero Code</strong> to generate a fresh Hero Code and Scan-to-Play QR code.</li>
          <li style="margin-bottom:6px;"><strong>Easiest option (Scan-to-Play):</strong> Point your child's tablet or phone camera at the QR code to launch directly back into their saved game.</li>
          <li><strong>Or type the Hero Code:</strong> Visit <a href="${escapeHtml(playUrl)}" style="color:#4f46e5;font-weight:600;text-decoration:underline;">${escapeHtml(playUrl)}</a>, choose <strong>I have a Hero Code</strong>, and enter the 3-part code shown on screen.</li>
        </ol>
        <div style="padding:10px 12px;border-radius:8px;background:#eef2ff;border:1px solid #c7d2fe;font-size:12.5px;line-height:1.55;color:#312e81;">
          <strong>Good to know:</strong> Rotating a Hero Code signs out older browser sessions for safety, while keeping all of ${safeHero}'s progress safely stored in the cloud. Want to play on two devices (like a laptop and an iPad)? Just scan the QR code or enter the same Hero Code on both devices right after generating it—both will stay signed in and synced.
        </div>
      </div>

      <div style="margin:0 0 18px;padding:18px;border-radius:12px;background:#ffffff;border:1px solid #e2e8f0;">
        <h2 style="margin:0 0 10px;font-size:16px;color:#0f172a;">Helpful Tips for Parents</h2>
        <ul style="margin:0;padding-left:20px;font-size:13.5px;line-height:1.65;color:#334155;">
          <li style="margin-bottom:8px;"><strong>Sharing one device?</strong> Use <strong>Switch to Hero-Only Mode</strong> (or sign out of the Parent Console) before handing a shared tablet or laptop back to your child so they stay in the game without parent controls open.</li>
          <li style="margin-bottom:8px;"><strong>Tune difficulty &amp; Pip's hints:</strong> In the Parent Console, open <strong>Settings</strong> on ${safeHero}'s card to pick <em>Explorer</em>, <em>Standard</em>, or <em>Challenge</em> mode, adjust how many hints Pip offers, or toggle raw Python error tracebacks.</li>
          <li style="margin-bottom:8px;"><strong>See where they're exploring &amp; help when stuck:</strong> Track ${safeHero}'s current realm, view attempt history, or mark a frustrating trial complete with a parent override to keep learning fun.</li>
          <li style="margin-bottom:8px;"><strong>Add siblings anytime:</strong> You can link or create up to 10 heroes under one parent account, each with their own progress and settings.</li>
          <li><strong>Zero-noise weekly updates:</strong> We'll send a short Sunday evening summary <em>only</em> in weeks when ${safeHero} solves a trial or reaches a new milestone. You can pause or re-enable these anytime.</li>
        </ul>
      </div>

      <div style="text-align:center;margin:22px 0 12px;">
        <a href="${escapeHtml(consoleUrl)}" style="display:inline-block;padding:12px 24px;border-radius:8px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;">
          Open Parent Console
        </a>
      </div>
      <p style="margin:0;text-align:center;font-size:12px;color:#64748b;">
        All Python code in Pyria runs safely inside your child's browser sandbox with zero ads or trackers.
      </p>
    </div>

    <div style="padding:16px 8px;text-align:center;font-size:12px;color:#64748b;line-height:1.6;">
      This is a one-time welcome email because ${safeHero} was linked to ${safeEmail}.<br />
      <a href="${escapeHtml(preferencesUrl)}" style="color:#4f46e5;text-decoration:underline;">Manage weekly email preferences</a>${
        unsubscribeUrl
          ? `&nbsp;&bull;&nbsp;<a href="${escapeHtml(unsubscribeUrl)}" style="color:#4f46e5;text-decoration:underline;">Pause weekly progress emails</a>`
          : ''
      }
    </div>
  </div>
</body>
</html>`;

  const textLines: string[] = [
    `Welcome to Pyria! ${heroName}'s adventure is now linked`,
    '',
    `Thanks for linking ${heroName} to ${params.ownerEmail}! Their solved trials, rescued dragons, and Byte Shards are now backed up in the cloud under your Parent Console.`,
    '',
    `HOW TO RECOVER OR RESUME ${heroName.toUpperCase()}'S EXISTING SESSION`,
    'If your child ever gets signed out, clears browser data, or switches to a new tablet or computer, you can restore their existing save in seconds:',
    `1. Open the Parent Console (${consoleUrl}) and sign in with ${params.ownerEmail}.`,
    `2. Find ${heroName}'s card and click "Rotate Hero Code" to generate a fresh Hero Code and Scan-to-Play QR code.`,
    '3. Easiest option (Scan-to-Play): Point your child\'s tablet or phone camera at the QR code to launch directly back into their saved game.',
    `4. Or type the Hero Code: Go to ${playUrl}, choose "I have a Hero Code", and enter the 3-part code shown on screen.`,
    `Good to know: Rotating a Hero Code signs out older browser sessions for safety, while keeping all of ${heroName}'s progress safe in the cloud. Want to play on two devices (like a laptop and an iPad)? Just scan the QR code or enter the same Hero Code on both devices right after generating it—both will stay signed in and synced.`,
    '',
    'HELPFUL TIPS FOR PARENTS',
    '- Sharing one device? Use "Switch to Hero-Only Mode" (or sign out of the Parent Console) before handing a shared tablet or laptop back to your child.',
    `- Tune difficulty & Pip's hints: Open Settings on ${heroName}'s card in the Parent Console to choose Explorer, Standard, or Challenge mode, adjust Pip's hint limit, or toggle raw Python tracebacks.`,
    `- Track progress & help when stuck: See ${heroName}'s current realm, review attempt history, or use a parent override if a trial ever gets too frustrating.`,
    '- Add siblings anytime: Link or create up to 10 heroes under one parent account, each with their own progress and settings.',
    `- Zero-noise weekly updates: You'll only receive a Sunday evening summary in weeks when ${heroName} solves a trial or reaches a new milestone.`,
    '',
    `Open Parent Console: ${consoleUrl}`,
    `Manage weekly email preferences: ${preferencesUrl}`,
  ];

  if (unsubscribeUrl) {
    textLines.push(`Pause weekly progress emails: ${unsubscribeUrl}`);
  }

  return {
    to: params.ownerEmail,
    subject,
    html,
    text: textLines.join('\n'),
    consoleUrl,
    playUrl,
    preferencesUrl,
    unsubscribeUrl,
  };
}

export interface SendWelcomeEmailResult {
  sent: boolean;
  reason?: 'no_transport' | 'invalid_email' | 'not_first_link' | 'already_sent' | 'send_failed';
  providerMessageId?: string | null;
}

/**
 * Send a one-time welcome email the very first time a parent links/creates a child's hero.
 * Never throws: failures are logged and the atomic slot is released so transient errors don't
 * break the parent's linking flow.
 */
export async function maybeSendParentWelcomeEmail(params: {
  env: Env;
  db: PyriaD1;
  ownerEmail: string;
  heroName: string;
  priorHeroCount: number;
  requestOrigin?: string;
  emailSender?: EmailSender | null;
}): Promise<SendWelcomeEmailResult> {
  const normEmail = normalizeEmail(params.ownerEmail);
  if (!normEmail) {
    return { sent: false, reason: 'invalid_email' };
  }

  // Only send when this parent had zero linked heroes before this link/create
  if (params.priorHeroCount > 0) {
    return { sent: false, reason: 'not_first_link' };
  }

  const sender = params.emailSender !== undefined ? params.emailSender : createEmailSender(params.env);
  if (!sender) {
    return { sent: false, reason: 'no_transport' };
  }

  // Atomically claim the one-time welcome email slot to prevent duplicate sends under concurrency
  const claimed = await params.db.claimWelcomeEmailSlot(normEmail);
  if (!claimed) {
    return { sent: false, reason: 'already_sent' };
  }

  try {
    const baseUrl = getDigestBaseUrl(params.env, params.requestOrigin);
    let unsubscribeToken: string | null = null;
    try {
      const secret = getSessionSecret(params.env);
      unsubscribeToken = await createUnsubscribeToken(normEmail, secret);
    } catch {
      // Optional; welcome email still renders cleanly without an unsubscribe token
    }

    const rendered = renderParentWelcomeEmail({
      ownerEmail: normEmail,
      heroName: params.heroName,
      baseUrl,
      unsubscribeToken,
    });

    const result = await sender.send({
      to: rendered.to,
      from: getEmailFrom(params.env),
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });

    return {
      sent: true,
      providerMessageId: result.providerMessageId,
    };
  } catch (err) {
    console.error(`[welcome-email] Failed to send welcome email to ${normEmail}:`, err);
    try {
      await params.db.releaseWelcomeEmailSlot(normEmail);
    } catch {
      // Best-effort rollback
    }
    return { sent: false, reason: 'send_failed' };
  }
}
