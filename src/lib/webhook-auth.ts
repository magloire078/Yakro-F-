import { timingSafeEqual } from 'node:crypto';

/**
 * Garde-fous des webhooks CinetPay.
 *
 * CinetPay ne signe pas ses notifications de façon standard : la protection
 * principale reste la revérification serveur (`/v2/payment/check`, voir
 * `src/lib/cinetpay.ts`), qui rend une requête forgée inoffensive. On ajoute
 * deux barrières de défense en profondeur, configurables sans redéploiement
 * de code :
 *
 * - `CINETPAY_WEBHOOK_SECRET` : jeton partagé à ajouter à l'`notify_url`
 *   (`?secret=…`) ou à envoyer dans l'en-tête `x-cinetpay-secret`. Comparé en
 *   temps constant.
 * - `CINETPAY_WEBHOOK_IPS` : liste d'IP sources autorisées (séparées par des
 *   virgules), lue dans `x-forwarded-for` (Vercel) ou `x-real-ip`.
 *
 * Sans variable configurée, le webhook reste ouvert — la vérification par API
 * demeure la garantie fonctionnelle — mais on recommande de configurer au
 * moins le secret en production.
 */

export interface WebhookGuardResult {
  ok: boolean;
  status?: number;
  error?: string;
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function firstForwardedIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() ?? '';
  return request.headers.get('x-real-ip')?.trim() ?? '';
}

export function verifyCinetPayWebhook(request: Request): WebhookGuardResult {  const allowedIps = (process.env.CINETPAY_WEBHOOK_IPS ?? '')
    .split(',')
    .map((ip) => ip.trim())
    .filter(Boolean);

  if (allowedIps.length > 0) {
    const sourceIp = firstForwardedIp(request);
    if (!sourceIp || !allowedIps.includes(sourceIp)) {
      return { ok: false, status: 403, error: 'Origine non autorisée' };
    }
  }

  const expectedSecret = process.env.CINETPAY_WEBHOOK_SECRET;
  if (expectedSecret) {
    const provided =
      request.headers.get('x-cinetpay-secret') ??
      new URL(request.url).searchParams.get('secret') ??
      '';
    if (!safeEqual(provided, expectedSecret)) {
      return { ok: false, status: 401, error: 'Signature invalide' };
    }
  }

  return { ok: true };
}

/**
 * Ajoute le jeton partagé à l'`notify_url` transmis à CinetPay, si
 * `CINETPAY_WEBHOOK_SECRET` est configuré. CinetPay ne permet pas de définir
 * d'en-tête personnalisé : le secret voyage donc en paramètre de requête,
 * comparé en temps constant côté webhook.
 */
export function appendCinetPayWebhookSecret(url: string): string {
  const secret = process.env.CINETPAY_WEBHOOK_SECRET;
  if (!secret) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}secret=${encodeURIComponent(secret)}`;
}
