'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'framer-motion';
import { Ear, Loader, Sparkles, Wand2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ReviewCard } from '@/components/review-card';
import type { Review } from '@/lib/types';

/**
 * Onglet « Avis » de la fiche restaurant.
 *
 * Isolé dans son propre module (importé dynamiquement) pour deux raisons :
 * - le clic sur l'onglet ne bloque plus le rendu : la coquille légère est
 *   peinte immédiatement, le contenu lourd arrive ensuite ;
 * - le graphique Recharts est lui-même chargé à part, uniquement quand des
 *   avis existent (c'est le poste de montage le plus coûteux de cet écran).
 */
const RatingsChart = dynamic(
  () => import('@/components/ratings-chart').then((m) => m.RatingsChart),
  {
    ssr: false,
    loading: () => <div className="h-[200px] animate-pulse rounded-xl bg-muted/60" />,
  }
);

export interface RestaurantReviewsProps {
  userReviews: Review[];
  aiReviews: Review[];
  allReviews: Review[];
  ratingsDistribution: { rating: number; count: number }[];
  audioUrl: string | null;
  loadingAiReviews: boolean;
  isGeneratingAudio: boolean;
  onGenerateReviews: () => void;
  onGenerateAudio: () => void;
}

function RestaurantReviewsComponent({
  userReviews,
  aiReviews,
  allReviews,
  ratingsDistribution,
  audioUrl,
  loadingAiReviews,
  isGeneratingAudio,
  onGenerateReviews,
  onGenerateAudio,
}: RestaurantReviewsProps) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 sm:gap-10">
      <div className="space-y-6 lg:col-span-2 sm:space-y-10">
        {/* Générateur d'ambiance IA */}
        <section className="glass-dark relative overflow-hidden rounded-2xl p-4 text-foreground sm:rounded-3xl sm:p-8">
          <div className="absolute right-0 top-0 h-64 w-64 bg-primary/10 blur-[100px]" />
          <div className="relative z-10 flex flex-col items-center gap-4 sm:gap-8 md:flex-row">
            <div className="flex-1 space-y-3 text-center sm:space-y-4 md:text-left">
              <div className="glass-orange inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-wider text-primary">
                <Sparkles className="h-3 w-3" /> Yakro Intelligence
              </div>
              <h3 className="text-xl font-black uppercase tracking-tight sm:text-2xl md:text-3xl">
                Pas encore d&apos;idée ?
              </h3>
              <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted-foreground sm:text-sm md:mx-0">
                Laissez notre IA transcender votre choix. Simulez l&apos;ambiance et écoutez le récit
                sensoriel des saveurs.
              </p>
              <div className="flex flex-wrap justify-center gap-2.5 pt-2 sm:gap-4 md:justify-start">
                <Button
                  onClick={onGenerateReviews}
                  disabled={loadingAiReviews}
                  className="h-10 rounded-xl bg-primary px-5 text-xs font-bold uppercase tracking-wider text-primary-foreground shadow-md hover:bg-primary/90 sm:h-12 sm:rounded-2xl sm:px-6"
                >
                  {loadingAiReviews ? (
                    <Loader className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Simuler l&apos;ambiance
                </Button>
                <Button
                  onClick={onGenerateAudio}
                  disabled={isGeneratingAudio || aiReviews.length === 0}
                  variant="ghost"
                  className="glass h-10 rounded-xl border-border px-5 text-xs font-bold uppercase tracking-wider text-foreground hover:bg-muted dark:border-white/10 dark:hover:bg-white/10 sm:h-12 sm:rounded-2xl sm:px-6"
                >
                  {isGeneratingAudio ? (
                    <Loader className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Ear className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Narrateur Audio
                </Button>
              </div>
            </div>
            <div className="glass flex h-24 w-24 shrink-0 animate-float items-center justify-center rounded-full border-border shadow-lg dark:border-white/10 sm:h-32 sm:w-32">
              <Wand2
                className={`h-8 w-8 text-primary sm:h-10 sm:w-10 ${loadingAiReviews ? 'animate-pulse' : ''}`}
              />
            </div>
          </div>

          <AnimatePresence>
            {audioUrl && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-4 border-t border-border pt-4 dark:border-white/10 sm:mt-6 sm:pt-6"
              >
                <audio
                  controls
                  src={audioUrl}
                  className="w-full opacity-80 dark:brightness-0 dark:invert dark:opacity-60"
                >
                  Votre navigateur ne supporte pas l&apos;élément audio.
                </audio>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Fil d'avis */}
        <section className="space-y-4 sm:space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-lg sm:text-2xl">Expériences Partagées</h2>
            <Badge variant="secondary" className="rounded-full px-2.5 text-xs">
              {allReviews.length} avis
            </Badge>
          </div>

          <div className="space-y-3 sm:space-y-4">
            {userReviews.length > 0 ? (
              userReviews.map((review, idx) => (
                <motion.div
                  key={review.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: idx * 0.08 }}
                >
                  <ReviewCard review={review} />
                </motion.div>
              ))
            ) : aiReviews.length > 0 ? (
              aiReviews.map((review, idx) => (
                <motion.div
                  key={review.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: idx * 0.08 }}
                >
                  <ReviewCard review={review} />
                </motion.div>
              ))
            ) : (
              <div className="rounded-2xl bg-slate-50 py-8 text-center dark:bg-slate-900 sm:py-12">
                <p className="text-sm text-slate-400">
                  Aucun avis pour le moment. Partagez votre expérience !
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="space-y-4 lg:col-span-1 sm:space-y-6">
        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:rounded-3xl sm:p-6">
          <h3 className="font-headline mb-1 text-base sm:text-lg">Avis vérifiés</h3>
          <p className="text-xs text-slate-400 sm:text-sm">
            Seuls les clients livrés peuvent laisser un avis, depuis leur{' '}
            <a href="/orders" className="font-bold text-primary hover:underline">
              historique de commandes
            </a>
            .
          </p>
        </div>

        {allReviews.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900 sm:rounded-3xl sm:p-6">
            <h3 className="font-headline mb-1 text-base sm:text-lg">Analyse des Notes</h3>
            <p className="mb-4 text-[11px] italic text-slate-400 sm:text-xs">
              Visualisation en temps réel des avis clients.
            </p>
            <RatingsChart data={ratingsDistribution} />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Mémoïsé : une fois monté, il reste en DOM (caché hors onglet) et ne doit pas
 * être re-rendu à chaque bascule d'onglet — c'est le contenu le plus coûteux.
 */
export const RestaurantReviews = React.memo(RestaurantReviewsComponent);
