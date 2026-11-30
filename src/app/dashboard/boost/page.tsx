'use client';

import * as React from 'react';
import { useAuth } from '@/contexts/auth-context';
import { useData, updateRestaurant } from '@/contexts/data-context';
import { useFirebase } from '@/contexts/firebase-provider';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Loader, Rocket, PartyPopper, Zap, Star, ShieldCheck } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { Restaurant } from '@/lib/types';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { DashboardPage } from '@/components/dashboard/dashboard-page';
import { DashboardStats } from '@/components/dashboard/dashboard-stats';

export default function BoostPage() {
    const { user, activeRole } = useAuth();
    const { restaurants } = useData();
    const { db } = useFirebase();
    const { toast } = useToast();
    const [updatingId, setUpdatingId] = React.useState<string | null>(null);
    const router = useRouter();

    const myRestaurants = React.useMemo(() => {
        if (!user || activeRole !== 'restaurateur') return [];
        return restaurants.filter(r => r.proprietaireId === user.uid);
    }, [restaurants, user, activeRole]);

    React.useEffect(() => {
        if (user && activeRole !== 'restaurateur') {
            toast({
                variant: 'destructive',
                title: 'Accès non autorisé',
                description: 'Veuillez sélectionner le profil "Restaurateur" pour accéder à cette page.',
            });
            router.push('/');
        }
    }, [user, activeRole, router, toast]);
    
    const handleBoostToggle = async (restaurant: Restaurant) => {
        setUpdatingId(restaurant.id);
        const newStatus = !restaurant.enVedette;
        try {
            await updateRestaurant(db, restaurant.id, { enVedette: newStatus }, null);

            toast({
                title: 'Propulsion Activée',
                description: `${restaurant.nom} est désormais en tête de liste.`,
            });
        } catch {
            toast({
                variant: 'destructive',
                title: 'Erreur Critique',
                description: 'Impossible d\'activer la propulsion.',
            });
        } finally {
            setUpdatingId(null);
        }
    };
    
    if (!user || activeRole !== 'restaurateur') return null;

    return (
        <DashboardPage
            containerClassName="max-w-4xl"
            heroProps={{
                backgroundImage: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?q=80&w=2070&auto=format&fit=crop",
                badgeIcon: <Rocket className="h-4 w-4" />,
                badgeText: "Algorithme Elite",
                title: <>Propulser <span className="text-primary italic">le Restaurant</span></>,
                subtitle: "Dominez le classement et maximisez votre visibilité",
                children: (
                    <DashboardStats 
                        items={[
                            { label: "Portée", value: "+40%", color: "orange" },
                            { label: "Vitesse", value: "MAX", color: "emerald" }
                        ]}
                    />
                )
            }}
        >

                {myRestaurants.length > 0 ? (
                    <div className="grid gap-6">
                        {myRestaurants.map((restaurant, idx) => (
                            <motion.div
                                key={restaurant.id}
                                initial={{ opacity: 0, y: 30 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.3 + (idx * 0.1) }}
                                className="bg-card/40 backdrop-blur-xl border border-border relative group overflow-hidden shadow-lg rounded-2xl sm:rounded-3xl transition-all duration-300 hover:border-primary/30"
                            >
                                <div className={`absolute top-0 left-0 w-[2px] h-full transition-all duration-500 ${restaurant.enVedette ? 'bg-primary shadow-[0_0_15px_rgba(249,115,22,0.6)]' : 'bg-muted'}`} />
                                
                                <div className="p-3.5 sm:p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-3.5 md:gap-6">
                                    <div className="flex items-center gap-3 sm:gap-4">
                                        <div className={`h-11 w-11 sm:h-12 sm:w-12 shrink-0 flex items-center justify-center border transition-all duration-500 rounded-xl ${restaurant.enVedette ? 'bg-primary/10 border-primary/20 shadow-sm' : 'bg-muted border-border'}`}>
                                            <Rocket className={`h-5 w-5 sm:h-6 sm:w-6 transition-all duration-500 ${restaurant.enVedette ? 'text-primary scale-105' : 'text-muted-foreground'}`} />
                                        </div>
                                        <div>
                                            <h3 className="text-base sm:text-lg md:text-xl font-black uppercase tracking-tight italic text-foreground group-hover:text-primary transition-colors line-clamp-1">{restaurant.nom}</h3>
                                            <div className="flex items-center gap-1.5 mt-0.5">
                                                <Zap className={`h-2.5 w-2.5 ${restaurant.enVedette ? 'text-primary' : 'text-muted-foreground'}`} />
                                                <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-muted-foreground">{restaurant.cuisine}</p>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between md:justify-end gap-4 sm:gap-6 bg-muted/30 md:bg-transparent p-3 md:p-0 border border-border md:border-none relative overflow-hidden rounded-xl">
                                        {restaurant.enVedette && (
                                            <div className="absolute inset-0 bg-primary/5 md:hidden animate-pulse" />
                                        )}
                                        <div className="flex flex-col gap-1 relative z-10">
                                            <Label htmlFor={`boost-${restaurant.id}`} className="text-[11px] font-black uppercase tracking-[0.2em] italic text-foreground cursor-pointer group-hover:text-primary transition-colors">
                                                Propulsion Vedette
                                            </Label>
                                            <span className="text-[9px] font-black text-muted-foreground uppercase tracking-tight">Impact Algorithmique Max</span>
                                        </div>
                                        <div className="flex items-center gap-6 relative z-10">
                                            <AnimatePresence mode="wait">
                                                {updatingId === restaurant.id && (
                                                    <motion.div
                                                        initial={{ opacity: 0, scale: 0.5 }}
                                                        animate={{ opacity: 1, scale: 1 }}
                                                        exit={{ opacity: 0, scale: 0.5 }}
                                                    >
                                                        <Loader className="h-5 w-5 animate-spin text-primary" />
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                            <Switch
                                                id={`boost-${restaurant.id}`}
                                                checked={restaurant.enVedette || false}
                                                onCheckedChange={() => handleBoostToggle(restaurant)}
                                                disabled={updatingId === restaurant.id}
                                                className="data-[state=checked]:bg-primary scale-125 border-border"
                                            />
                                        </div>
                                    </div>
                                </div>
                                
                                <div className="absolute bottom-0 right-0 p-2 opacity-5 group-hover:opacity-10 transition-opacity">
                                    <Rocket className="h-24 w-24 -rotate-12 translate-x-8 translate-y-8 text-foreground" />
                                </div>

                                {restaurant.enVedette && (
                                    <motion.div 
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        className="absolute top-0 right-0 p-6"
                                    >
                                        <Star className="h-6 w-6 text-primary fill-primary animate-float" />
                                    </motion.div>
                                )}
                            </motion.div>
                        ))}

                    </div>
                ) : (
                    <div className="max-w-2xl mx-auto bg-card/40 backdrop-blur-xl border border-border p-6 sm:p-10 md:p-16 text-center shadow-2xl relative overflow-hidden rounded-[2rem] sm:rounded-[3rem]">
                        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-primary to-transparent" />
                        <Rocket className="h-20 w-20 text-primary/20 mx-auto mb-8" />
                        <h2 className="text-4xl font-black italic uppercase tracking-tighter text-foreground mb-4">Escouade Vide</h2>
                        <p className="text-muted-foreground font-medium mb-10 text-lg italic uppercase tracking-wider">
                            Enrôlez un établissement pour activer la propulsion.
                        </p>
                        <Button asChild className="h-14 sm:h-16 px-6 sm:px-12 bg-primary hover:bg-primary/90 text-primary-foreground rounded-2xl font-black italic uppercase tracking-tighter text-base sm:text-lg shadow-[0_20px_40px_rgba(249,115,22,0.2)] transition-all hover:scale-105">
                            <Link href="/dashboard/new-restaurant">Créer mon premier Restaurant</Link>
                        </Button>
                    </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-12">
                    <motion.div 
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.6 }}
                        className="bg-card/40 backdrop-blur-xl border border-border p-8 flex items-start gap-6 group hover:border-primary/30 transition-all duration-500 rounded-[2rem] shadow-2xl"
                    >
                        <div className="h-12 w-12 bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform rounded-2xl">
                            <PartyPopper className="h-6 w-6 text-primary" />
                        </div>
                        <div>
                            <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-primary mb-3">Impact Algorithmique</h4>
                            <p className="text-[11px] text-muted-foreground leading-relaxed italic uppercase tracking-tight">
                                Les restaurants Vedettes bénéficient d&apos;un placement préférentiel, augmentant la conversion de 40% en moyenne grâce à une exposition ciblée.
                            </p>
                        </div>
                    </motion.div>

                    <motion.div 
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.7 }}
                        className="bg-card/40 backdrop-blur-xl border border-border p-8 flex items-start gap-6 group hover:border-primary/30 transition-all duration-500 rounded-[2rem] shadow-2xl"
                    >
                        <div className="h-12 w-12 bg-muted border border-border flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform rounded-2xl">
                            <ShieldCheck className="h-6 w-6 text-muted-foreground" />
                        </div>
                        <div>
                            <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-foreground mb-3">Gestion Stratégique</h4>
                            <p className="text-[11px] text-muted-foreground leading-relaxed italic uppercase tracking-tight">
                                Activez ou désactivez la propulsion à tout moment. Vous gardez un contrôle total sur votre stratégie de visibilité et de croissance.
                            </p>
                        </div>
                    </motion.div>
                </div>

                {/* Branding Footer removed - now integrated in DashboardPage */}
        </DashboardPage>
    );
}
