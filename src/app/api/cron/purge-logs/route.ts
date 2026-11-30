import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { Timestamp, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { getAdminDb } from '@/firebase/admin';

export const dynamic = 'force-dynamic';

/**
 * Cron route for automatic purge of audit logs older than 30 days.
 *
 * Uses the Admin SDK (bypasses Firestore rules) since /audit_logs is restricted
 * to SuperAdmin and a cron invocation has no auth context.
 *
 * Protection : en-tête `Authorization: Bearer <CRON_SECRET>` (c'est ce
 * qu'envoie Vercel Cron quand `CRON_SECRET` est configuré sur le projet) ou
 * en-tête `x-cron-secret`. Comparaison en temps constant. Le secret n'est
 * JAMAIS accepté en query string : il finirait dans les logs d'accès/proxy.
 */
function readCronSecret(request: Request): string {
    const authorization = request.headers.get('authorization') ?? '';
    if (authorization.toLowerCase().startsWith('bearer ')) {
        return authorization.slice(7).trim();
    }
    return request.headers.get('x-cron-secret')?.trim() ?? '';
}

function safeEqual(a: string, b: string): boolean {
    const left = Buffer.from(a, 'utf8');
    const right = Buffer.from(b, 'utf8');
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
}

export async function GET(request: Request) {
    const expectedSecret = process.env.CRON_SECRET;
    if (!expectedSecret) {
        return NextResponse.json({ error: 'CRON_SECRET non configuré' }, { status: 500 });
    }

    const providedSecret = readCronSecret(request);
    if (!providedSecret || !safeEqual(providedSecret, expectedSecret)) {
        return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    try {
        const adminDb = getAdminDb();
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        const cutoff = Timestamp.fromDate(thirtyDaysAgo);

        const snapshot = await adminDb
            .collection('audit_logs')
            .where('timestamp', '<', cutoff)
            .get();

        if (snapshot.empty) {
            return NextResponse.json({
                success: true,
                message: 'Aucun log à purger.',
            });
        }

        const docs = snapshot.docs;
        const batchSize = 500;
        let deletedCount = 0;

        for (let i = 0; i < docs.length; i += batchSize) {
            const batch = adminDb.batch();
            const chunk = docs.slice(i, i + batchSize);
            chunk.forEach((doc: QueryDocumentSnapshot) => batch.delete(doc.ref));
            await batch.commit();
            deletedCount += chunk.length;
        }

        return NextResponse.json({
            success: true,
            deletedCount,
            message: `Purge effectuée avec succès : ${deletedCount} entrées supprimées.`,
        });
    } catch (error) {
        console.error('Erreur Cron Purge:', error);
        return NextResponse.json({
            error: 'Erreur interne',
            details: error instanceof Error ? error.message : 'Une erreur inconnue est survenue',
        }, { status: 500 });
    }
}
