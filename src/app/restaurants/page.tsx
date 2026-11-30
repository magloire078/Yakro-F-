'use client'

import * as React from 'react';
import { RestaurantMenuTabs } from '@/components/restaurant-menu-tabs';
import { useData } from "@/contexts/data-context";
import { Clock, Star, Loader, Bike, MapPin, ChevronLeft, ShoppingBag } from "lucide-react";
import { useSearchParams, useRouter } from "next/navigation";
import { Skeleton } from '@/components/ui/skeleton';
import { collection, query, where, getDocs } from 'firebase/firestore';
import type { Review } from '@/lib/types';
import { generateReviewsAction, generateAudioReviewAction } from '@/app/actions/ai-actions';
import { useToast } from '@/hooks/use-toast';
import { useFirebase } from '@/contexts/firebase-provider';
import { Button } from '@/components/ui/button';
import { motion } from 'framer-motion';
import { cn, formatFcfa } from '@/lib/utils';
import { MetaRow } from '@/components/mobile-ui';
import { FoodImage } from '@/components/food-image';
import { currentIdToken } from '@/lib/auth-token';
import { isAiAccessMessage } from '@/lib/ai-quota';

function RestaurantPageContent() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const id = searchParams.get('id');
    const { getRestaurant, menuItems, isLoading } = useData();
    const restaurant = getRestaurant(id as string);
    const { db } = useFirebase();

    const [userReviews, setUserReviews] = React.useState<Review[]>([]);
    const [aiReviews, setAiReviews] = React.useState<Review[]>([]);
    const [loadingAiReviews, setLoadingAiReviews] = React.useState(false);
    const [audioUrl, setAudioUrl] = React.useState<string | null>(null);
    const [isGeneratingAudio, setIsGeneratingAudio] = React.useState(false);
    const { toast } = useToast();

    // Avis vérifiés : chargés depuis Firestore (un avis ne peut exister que
    // pour une commande livrée de ce restaurant — voir firestore.rules).
    React.useEffect(() => {
        if (!id) return;
        getDocs(query(collection(db, 'avis'), where('restaurantId', '==', id)))
            .then((snap) => {
                const reviews = snap.docs.map((d) => d.data() as Review)
                    .sort((a, b) => (a.date < b.date ? 1 : -1));
                setUserReviews(reviews);
            })
            .catch((error) => console.error('Échec du chargement des avis:', error));
    }, [db, id]);

    const allReviews = React.useMemo(() => [...userReviews, ...aiReviews], [userReviews, aiReviews]);

    const handleGenerateReviews = React.useCallback(async () => {
        if (!restaurant) return;
        setLoadingAiReviews(true);
        setAudioUrl(null);
        setAiReviews([]);
        toast({
            title: 'Génération en cours...',
            description: 'L\'IA analyse les saveurs pour vous.'
        });
        try {
            const result = await generateReviewsAction({
                restaurantName: restaurant.nom,
                cuisine: restaurant.cuisine,
                count: 3,
            }, await currentIdToken());

            if (!result.success) {
                throw new Error(result.error);
            }

            const newReviews: Review[] = result.data.reviews.map((review, index) => ({
                ...review,
                id: `${restaurant.id}-aireview-${index}-${Date.now()}`,
                restaurantId: restaurant.id,
                // Avis simulés par l'IA à titre de démonstration — jamais
                // persistés, donc pas de vraie commande/utilisateur associé.
                userId: 'ai-demo',
                orderId: `ai-demo-${index}-${Date.now()}`,
                date: new Date().toISOString(),
            }));
            setAiReviews(newReviews);
        } catch (error) {
            console.error('Failed to generate reviews:', error);
            toast({
                variant: 'destructive',
                title: 'Erreur',
                description: aiAccessMessage(error) ?? "Le chef IA est occupé. Réessayez bientôt !",
            });
        } finally {
            setLoadingAiReviews(false);
        }
    }, [restaurant, toast]);


    const handleGenerateAudio = React.useCallback(async () => {
        if (aiReviews.length === 0) return;
        setIsGeneratingAudio(true);
        try {
            const audioInput = {
                reviews: aiReviews.map(r => ({ nomUtilisateur: r.nomUtilisateur, note: r.note, commentaire: r.commentaire }))
            };
            const result = await generateAudioReviewAction(audioInput, await currentIdToken());
            
            if (!result.success) {
                throw new Error(result.error);
            }

            setAudioUrl(result.data.audioDataUri);
        } catch (error) {
            console.error('Failed to generate audio review:', error);
            toast({
                variant: 'destructive',
                title: 'Erreur Audio',
                description: aiAccessMessage(error) ?? "Impossible d'activer la narration."
            });
        } finally {
            setIsGeneratingAudio(false);
        }
    }, [aiReviews, toast]);

    const { averageRating, ratingsDistribution } = React.useMemo(() => {
        const reviewsToAnalyze = userReviews.length > 0 ? userReviews : allReviews;
        if (reviewsToAnalyze.length === 0) {
            return {
                averageRating: restaurant?.note?.toString() || '0.0',
                ratingsDistribution: [
                    { rating: 5, count: 0 }, { rating: 4, count: 0 }, { rating: 3, count: 0 }, { rating: 2, count: 0 }, { rating: 1, count: 0 },
                ]
            };
        }
        const total = reviewsToAnalyze.reduce((acc, review) => acc + review.note, 0);
        const average = (total / reviewsToAnalyze.length).toFixed(1);
        const distribution = [5, 4, 3, 2, 1].map(star => ({
            rating: star,
            count: reviewsToAnalyze.filter(r => r.note === star).length
        }));
        return { averageRating: average, ratingsDistribution: distribution };
    }, [userReviews, allReviews, restaurant]);

    // Mémoïsé : liste dérivée stable pour éviter de re-rendre les cartes de
    // plats à chaque rendu de la page (et pour l'onglet isolé).
    const restaurantMenu = React.useMemo(
        () => menuItems.filter((item) => item.restaurantId === id),
        [menuItems, id]
    );

    if (isLoading && !restaurant) {
        return (
            <div className="space-y-4 animate-pulse">
                <Skeleton className="-mx-3 -mt-3 h-[320px] rounded-b-[2rem] sm:-mx-4 sm:-mt-4 sm:h-[380px] md:-mx-8 md:-mt-8 md:h-[440px]" />
                <div className="mx-auto max-w-5xl px-2 pt-4 sm:px-6">
                  <Skeleton className="h-10 w-64" />
                  <Skeleton className="mt-3 h-5 w-full max-w-96" />
                </div>
            </div>
        )
    }

    if (!restaurant) {
        return (
            <div className="min-h-[60vh] flex flex-col items-center justify-center text-center space-y-4">
                <div className="p-6 bg-muted rounded-full">
                    <ShoppingBag className="h-12 w-12 text-slate-300" />
                </div>
                <h2 className="text-2xl font-headline">Restaurant introuvable</h2>
                <Button onClick={() => router.push('/')} variant="outline" className="rounded-2xl">
                    Retour à l&apos;accueil
                </Button>
            </div>
        )
    }

    return (
        <div className="pb-16 sm:pb-24">
            {/* Héros photo plein cadre */}
            <div className="relative -mx-3 -mt-3 h-[320px] overflow-hidden rounded-b-[2rem] shadow-xl sm:-mx-4 sm:-mt-4 sm:h-[380px] sm:rounded-b-[2.5rem] md:-mx-8 md:-mt-8 md:h-[440px]">
                <motion.div 
                    initial={{ scale: 1.15 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 2, ease: "easeOut" }}
                    className="absolute inset-0"
                >
                    <FoodImage
                        src={restaurant.image}
                        alt={restaurant.nom}
                        kind="restaurant"
                        sizes="100vw"
                        priority
                    />
                </motion.div>
                
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/10" aria-hidden="true" />
                
                {/* Back Button */}
                <Button 
                    variant="ghost" 
                    className="absolute left-4 top-4 z-30 h-10 w-10 rounded-full border border-white/50 bg-white/80 p-0 text-[#16130F] shadow-sm backdrop-blur-xl transition-transform hover:bg-white/90 hover:text-[#16130F] active:scale-90 dark:border-white/10 dark:bg-black/40 dark:text-white dark:hover:bg-black/55 dark:hover:text-white sm:left-5 sm:top-5"
                    onClick={() => router.back()}
                    aria-label="Retour"
                >
                    <ChevronLeft className="h-5 w-5 sm:h-6 sm:w-6" />
                </Button>

                <div className="absolute bottom-4 left-4 right-4 sm:bottom-8 sm:left-8 sm:right-8 md:left-12 z-20 space-y-1.5 sm:space-y-3">
                    <motion.div
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.3 }}
                        className="flex flex-wrap items-center gap-1.5 sm:gap-2.5"
                    >
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#C2410C] px-2.5 py-1 text-[11px] font-black uppercase tracking-wide text-white shadow-lg shadow-orange-500/40">
                            <Star className="h-3 w-3 fill-white" />
                            {averageRating}
                            {allReviews.length > 0 ? ` · ${allReviews.length} avis` : ''}
                        </span>
                        <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wide text-white', restaurant.suspendu ? 'bg-red-500/90' : 'bg-emerald-500/90')}>
                            {restaurant.suspendu ? 'Suspendu' : 'Ouvert'}
                        </span>
                    </motion.div>
                    
                    <motion.h1 
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.4, type: "spring", stiffness: 100 }}
                        className="yk-display mt-1 text-[30px] leading-tight text-white sm:text-[38px]"
                    >
                        {restaurant.nom}
                    </motion.h1>

                    <motion.div 
                        initial={{ opacity: 0, y: 15 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.5 }}
                        className="flex flex-wrap items-center gap-2 sm:gap-4 text-white/90 text-xs sm:text-sm"
                    >
                        <span className="flex items-center gap-1.5 text-[12px] font-medium text-white/80">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-orange-400" />
                            <span className="line-clamp-1">{restaurant.adresse || 'Yamoussoukro'}</span>
                        </span>
                        <MetaRow
                            className="text-[11.5px] text-white/85"
                            temps={`${restaurant.tempsDeLivraison} min`}
                            frais={restaurant.fraisDeLivraison > 0 ? formatFcfa(restaurant.fraisDeLivraison) : 'Offerte'}
                        />
                    </motion.div>
                </div>
            </div>

            {/* Bandeau infos */}
            <div className="scrollbar-hide mt-3 flex gap-2 overflow-x-auto px-2 pb-1 sm:px-6">
                <span className="yk-chip shrink-0">
                    <Clock className="h-3.5 w-3.5 text-primary" /> {restaurant.tempsDeLivraison} min
                </span>
                <span className="yk-chip shrink-0">
                    <Bike className="h-3.5 w-3.5 text-emerald-500" /> Livraison{' '}
                    {restaurant.fraisDeLivraison > 0 ? formatFcfa(restaurant.fraisDeLivraison) : 'offerte'}
                </span>
                <span className="yk-chip shrink-0">{restaurant.cuisine}</span>
            </div>

            <div className="mt-2 max-w-5xl mx-auto px-2 sm:px-6">
                <RestaurantMenuTabs
                    restaurantMenu={restaurantMenu}
                    userReviews={userReviews}
                    aiReviews={aiReviews}
                    allReviews={allReviews}
                    ratingsDistribution={ratingsDistribution}
                    audioUrl={audioUrl}
                    loadingAiReviews={loadingAiReviews}
                    isGeneratingAudio={isGeneratingAudio}
                    onGenerateReviews={handleGenerateReviews}
                    onGenerateAudio={handleGenerateAudio}
                />
            </div>
        </div>
    )
}

// Connexion requise ou limite quotidienne atteinte : on l'affiche tel quel
// plutôt qu'un message d'indisponibilité trompeur.
function aiAccessMessage(error: unknown): string | null {
    return error instanceof Error && isAiAccessMessage(error.message) ? error.message : null;
}

export default function RestaurantPage() {
    return (
        <React.Suspense fallback={
            <div className="flex h-[80vh] w-full items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                  <Loader className="h-12 w-12 animate-spin text-primary" />
                  <p className="text-sm font-bold uppercase tracking-widest text-slate-400">Chargement des saveurs...</p>
                </div>
            </div>
        }>
            <RestaurantPageContent />
        </React.Suspense>
    );
}
