'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { ShoppingBag, Users } from 'lucide-react';
import { MenuItemCard } from '@/components/menu-item-card';
import { RestaurantReviews } from '@/components/restaurant-reviews';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { MenuItem, Review } from '@/lib/types';

/**
 * Onglets « Menu » / « Avis » de la fiche restaurant.
 *
 * L'état des onglets vit ICI (et non dans la page) : un changement d'onglet ne
 * re-rend donc pas tout l'écran (héros, en-tête, images).
 *
 * Correction INP : le contenu de l'onglet Avis (fil d'avis + graphique
 * Recharts) est monté APRÈS la première peinture du clic (double
 * requestAnimationFrame) : le navigateur peint d'abord l'onglet actif et sa
 * coquille, puis React monte le contenu lourd dans une tâche séparée. Sans
 * cela, le montage synchrone bloquait l'interaction ~200 ms.
 */
function ReviewsTabSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 sm:gap-10" aria-hidden="true">
      <div className="space-y-6 lg:col-span-2">
        <div className="h-48 animate-pulse rounded-2xl bg-muted/50 sm:h-56" />
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-muted/40" />
          ))}
        </div>
      </div>
      <div className="space-y-4 lg:col-span-1">
        <div className="h-28 animate-pulse rounded-2xl bg-muted/40" />
        <div className="h-40 animate-pulse rounded-2xl bg-muted/40" />
      </div>
    </div>
  );
}

/**
 * Contenu de l'onglet Menu mémoïsé : il reste monté (forceMount) mais ne doit
 * pas être re-rendu quand seul l'onglet actif change — sinon les 8 cartes de
 * plats et leurs images repassent par React à chaque bascule.
 */
const MenuTabContent = React.memo(function MenuTabContent({
  restaurantMenu,
}: {
  restaurantMenu: MenuItem[];
}) {
  return (
    <section className="mx-auto max-w-3xl">
      <div className="mb-3 flex items-end justify-between gap-2 sm:mb-5">
        <h2 className="yk-display text-[22px] leading-tight sm:text-[26px]">Nos incontournables</h2>
        <span className="yk-label shrink-0">
          {restaurantMenu.length} plat{restaurantMenu.length > 1 ? 's' : ''}
        </span>
      </div>
      <div className="space-y-3">
        {restaurantMenu.length > 0 ? (
          restaurantMenu.map((item, index) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(index * 0.03, 0.3) }}
            >
              <MenuItemCard item={item} />
            </motion.div>
          ))
        ) : (
          <div className="rounded-[1.5rem] border border-dashed border-black/10 bg-white/60 py-12 text-center dark:border-white/10 dark:bg-white/[0.03]">
            <p className="text-[13px] font-medium text-[#8A8078] dark:text-white/45">
              Le menu arrive bientôt. Restez connectés !
            </p>
          </div>
        )}
      </div>
    </section>
  );
});

export interface RestaurantMenuTabsProps {
  restaurantMenu: MenuItem[];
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

export function RestaurantMenuTabs({
  restaurantMenu,
  userReviews,
  aiReviews,
  allReviews,
  ratingsDistribution,
  audioUrl,
  loadingAiReviews,
  isGeneratingAudio,
  onGenerateReviews,
  onGenerateAudio,
}: RestaurantMenuTabsProps) {
  const [activeTab, setActiveTab] = React.useState('menu');
  // Passe à true au premier affichage des avis : le contenu reste ensuite
  // monté (caché par Radix quand l'onglet Menu est actif), donc les allers-
  // retours suivants ne coûtent plus qu'un basculement d'attribut `hidden`.
  const [reviewsMounted, setReviewsMounted] = React.useState(false);
  // Le contenu lourd n'est monté qu'après la peinture de l'onglet + skeleton.
  const [showReviewsContent, setShowReviewsContent] = React.useState(false);

  const handleTabChange = (value: string) => {
    setActiveTab(value);
    if (value === 'reviews' && !reviewsMounted) {
      setReviewsMounted(true);
      // Le premier rendu (onglet actif + squelette) est peint, puis le contenu
      // lourd est monté dans une tâche ultérieure. Un `setTimeout` explicite
      // (plutôt que des rAF) garantit cette frontière de tâche, y compris sur
      // un appareil lent où les frames sont longues.
      if (typeof window !== 'undefined') {
        window.setTimeout(() => setShowReviewsContent(true), 120);
      } else {
        setShowReviewsContent(true);
      }
    }
  };

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
      <div className="mb-4 flex items-center justify-between overflow-x-auto border-b border-slate-200 pb-0 scrollbar-hide dark:border-slate-800 sm:mb-6">
        <TabsList className="h-auto flex-nowrap gap-6 bg-transparent p-0 sm:gap-8">
          <TabsTrigger
            value="menu"
            className="relative rounded-none border-b-[3px] border-transparent bg-transparent px-0 py-3 text-[13px] font-bold uppercase tracking-wider text-[#8A8078] transition-colors data-[state=active]:border-orange-500 data-[state=active]:bg-transparent data-[state=active]:text-[#16130F] dark:text-white/40 dark:data-[state=active]:text-white"
          >
            <ShoppingBag className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4" /> Menu
          </TabsTrigger>
          <TabsTrigger
            value="reviews"
            className="relative rounded-none border-b-[3px] border-transparent bg-transparent px-0 py-3 text-[13px] font-bold uppercase tracking-wider text-[#8A8078] transition-colors data-[state=active]:border-orange-500 data-[state=active]:bg-transparent data-[state=active]:text-[#16130F] dark:text-white/40 dark:data-[state=active]:text-white"
          >
            <Users className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4" /> Avis
          </TabsTrigger>
        </TabsList>
      </div>

      {/* forceMount : une fois affiché, le menu reste monté (caché hors onglet)
          pour que le retour vers « Menu » ne remonte pas les cartes de plats. */}
      <TabsContent
        value="menu"
        forceMount
        className="mt-0 outline-none data-[state=inactive]:hidden"
      >
        <MenuTabContent restaurantMenu={restaurantMenu} />
      </TabsContent>

      <TabsContent
        value="reviews"
        forceMount={reviewsMounted ? true : undefined}
        className="mt-0 outline-none data-[state=inactive]:hidden"
      >
        {showReviewsContent ? (
          <RestaurantReviews
            userReviews={userReviews}
            aiReviews={aiReviews}
            allReviews={allReviews}
            ratingsDistribution={ratingsDistribution}
            audioUrl={audioUrl}
            loadingAiReviews={loadingAiReviews}
            isGeneratingAudio={isGeneratingAudio}
            onGenerateReviews={onGenerateReviews}
            onGenerateAudio={onGenerateAudio}
          />
        ) : (
          <ReviewsTabSkeleton />
        )}
      </TabsContent>
    </Tabs>
  );
}
