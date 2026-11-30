import { NextResponse } from 'next/server';
import { getAdminDb } from '@/firebase/admin';
import { getCinetPayConfig, checkCinetPayPaymentStatus } from '@/lib/cinetpay';
import { verifyCinetPayWebhook } from '@/lib/webhook-auth';
import type { Order } from '@/lib/types';

/**
 * Webhook CinetPay (`notify_url`). Appelé par CinetPay — pas par notre
 * app — à chaque changement de statut d'une transaction. Peut être
 * appelé plusieurs fois pour la même transaction (le traitement doit
 * être idempotent).
 *
 * Règle de sécurité non négociable : on ne fait JAMAIS confiance au
 * contenu du webhook lui-même (un tiers pourrait forger une requête
 * similaire). On extrait uniquement l'identifiant de transaction, puis
 * on interroge CinetPay via `/v2/payment/check` avec notre clé API pour
 * obtenir le VRAI statut avant de toucher à Firestore.
 *
 * CinetPay poste classiquement en `application/x-www-form-urlencoded`
 * avec un champ `cpm_trans_id`. On tente aussi le JSON par prudence.
 */
export async function POST(request: Request) {
  const guard = verifyCinetPayWebhook(request);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status ?? 401 });
  }

  const cinetpayConfig = getCinetPayConfig();
  if (!cinetpayConfig) {
    console.error('cinetpay webhook: reçu alors que CINETPAY_API_KEY/SITE_ID ne sont pas configurés');
    return NextResponse.json({ error: 'Non configuré' }, { status: 500 });
  }

  let transactionId: string | null = null;
  try {
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = await request.json();
      transactionId = body.cpm_trans_id || body.transaction_id || null;
    } else {
      const form = await request.formData();
      transactionId = (form.get('cpm_trans_id') || form.get('transaction_id'))?.toString() ?? null;
    }
  } catch (error) {
    console.error('cinetpay webhook: corps de requête illisible', error);
    return NextResponse.json({ error: 'Corps de requête invalide' }, { status: 400 });
  }

  if (!transactionId) {
    return NextResponse.json({ error: 'cpm_trans_id manquant' }, { status: 400 });
  }

  const verification = await checkCinetPayPaymentStatus(cinetpayConfig, transactionId);
  if (!verification.success) {
    console.error('cinetpay webhook: échec de vérification', transactionId, verification.error);
    // 500 pour que CinetPay retente plus tard.
    return NextResponse.json({ error: verification.error }, { status: 500 });
  }

  const adminDb = getAdminDb();

  // Résolution par la table dédiée `payment_transactions` (indexée par
  // transactionId, jamais écrasée) plutôt que par une requête sur
  // `paiement.transactionId` : ce champ sur la commande peut avoir été
  // remplacé par une tentative de paiement plus récente, ce qui rendrait
  // une commande introuvable alors que CinetPay confirme bien ce paiement.
  const mappingSnap = await adminDb.collection('payment_transactions').doc(transactionId).get();
  let orderRef = mappingSnap.exists && mappingSnap.data()?.collection === 'commandes'
    ? adminDb.collection('commandes').doc(mappingSnap.data()!.docId as string)
    : null;

  if (!orderRef) {
    // Filet de sécurité pour une transaction initiée avant la mise en place
    // de la table de correspondance.
    const querySnap = await adminDb
      .collection('commandes')
      .where('paiement.transactionId', '==', transactionId)
      .limit(1)
      .get();
    orderRef = querySnap.empty ? null : querySnap.docs[0].ref;
  }

  if (!orderRef) {
    console.error('cinetpay webhook: aucune commande pour transaction_id', transactionId);
    // 200 : ce n'est pas une erreur transitoire, retenter ne changera rien.
    return NextResponse.json({ received: true, matched: false });
  }

  // Transaction : la lecture du statut et la mise à jour forment une seule
  // opération atomique. Deux notifications concurrentes pour la même
  // transaction ne peuvent donc pas créditer deux fois.
  const resolvedOrderRef = orderRef;
  const { status, amount } = verification.data;

  const outcome = await adminDb.runTransaction(async (transaction) => {
    const orderSnap = await transaction.get(resolvedOrderRef);
    if (!orderSnap.exists) return { kind: 'missing' as const };
    const order = orderSnap.data() as Order;

    // Idempotence : un statut déjà final n'est plus modifié.
    if (order.paiement.statut === 'paye' || order.paiement.statut === 'echoue') {
      return { kind: 'already' as const };
    }

    // Garde-fou supplémentaire : le montant confirmé par CinetPay doit
    // correspondre à ce que la commande attend. Un écart signale une
    // incohérence à investiguer plutôt qu'à créditer aveuglément.
    if (status === 'ACCEPTED' && amount !== undefined && amount !== order.paiement.montant) {
      return { kind: 'incoherent' as const };
    }

    if (status === 'ACCEPTED') {
      transaction.update(resolvedOrderRef, {
        'paiement.statut': 'paye',
        'paiement.dateConfirmation': new Date().toISOString(),
      });
      return { kind: 'updated' as const };
    }
    if (status === 'REFUSED' || status === 'EXPIRED') {
      transaction.update(resolvedOrderRef, {
        'paiement.statut': 'echoue',
        'paiement.dateConfirmation': new Date().toISOString(),
      });
      return { kind: 'updated' as const };
    }
    // PENDING / INITIATED / UNKNOWN : on ne touche à rien, on attend le
    // prochain appel du webhook.
    return { kind: 'pending' as const };
  });

  if (outcome.kind === 'missing') {
    console.error('cinetpay webhook: commande référencée introuvable', transactionId);
    return NextResponse.json({ received: true, matched: false });
  }
  if (outcome.kind === 'incoherent') {
    console.error('cinetpay webhook: montant confirmé différent du montant attendu', transactionId);
    return NextResponse.json({ error: 'Montant incohérent' }, { status: 500 });
  }
  if (outcome.kind === 'already') {
    return NextResponse.json({ received: true, alreadyProcessed: true });
  }

  return NextResponse.json({ received: true, status });
}
