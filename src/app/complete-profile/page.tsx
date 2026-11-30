'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/auth-context';
import { useFirebase } from '@/contexts/firebase-provider';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader, UserCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { AppRole } from '@/lib/types';

const profileSchema = z.object({
  nom: z.string().min(2, { message: 'Le nom doit contenir au moins 2 caractères.' }),
  role: z.enum(['client', 'restaurateur', 'livreur']),
  codeParrainage: z.string().optional(),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

function CompleteProfileContent() {
  const { user, userProfile, loading: authLoading } = useAuth();
  const { db } = useFirebase();
  const router = useRouter();
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const referralFromLink = searchParams.get('ref') || '';
  const [isSaving, setIsSaving] = React.useState(false);

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      nom: user?.displayName || '',
      role: 'client',
      codeParrainage: referralFromLink,
    },
  });

  // Si le profil existe déjà, on redirige vers la sélection (qui traitera le rôle)
  React.useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    } else if (!authLoading && user && userProfile) {
      router.replace('/profile-selection');
    }
  }, [user, userProfile, authLoading, router]);

  const onSubmit = async (data: ProfileFormValues) => {
    if (!user) return;
    setIsSaving(true);

    try {
      const userDocRef = doc(db, 'utilisateurs', user.uid);

      // Dernier rempart : si un profil existe déjà pour ce compte (ex. une
      // lecture en erreur de permission avait empêché l'app de le charger,
      // amenant ici à tort un utilisateur existant), on refuse d'écraser un
      // document déjà présent plutôt que de risquer une perte de données
      // (rôle système, points de fidélité, etc.).
      const existingSnap = await getDoc(userDocRef);
      if (existingSnap.exists()) {
        toast({
          variant: 'destructive',
          title: 'Profil déjà existant',
          description: 'Un profil existe déjà pour ce compte. Rechargez la page pour y accéder.',
        });
        setIsSaving(false);
        return;
      }

      const parrainId = data.codeParrainage?.trim();
      await setDoc(userDocRef, {
        uid: user.uid,
        email: user.email,
        nom: data.nom,
        role: data.role,
        roleSysteme: 'User',
        dateCreation: serverTimestamp(),
        ...(parrainId && parrainId !== user.uid ? { parrainId } : {}),
      });

      toast({
        title: 'Profil créé !',
        description: 'Bienvenue sur Yakro Fê. Redirection en cours...',
      });

      // Rediriger vers la sélection du profil pour activer le rôle
      router.push('/profile-selection');
    } catch (error: unknown) {
      console.error("Error creating profile:", error);
      toast({
        variant: 'destructive',
        title: 'Erreur',
        description: "Impossible de créer votre profil. Veuillez réessayer.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (authLoading || (user && userProfile)) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-background">
        <Loader className="h-16 w-16 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center px-3.5 sm:px-4 py-6 sm:py-12 bg-background overflow-hidden">
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-primary/10 via-background to-background" />
      <div className="absolute -top-32 -right-32 h-96 w-96 rounded-full bg-primary/10 blur-[120px]" />
      <div className="absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-primary/5 blur-[120px]" />

      <div className="relative z-10 w-full max-w-md animate-in fade-in slide-in-from-bottom-4 duration-700">
        <div className="bg-card/60 backdrop-blur-xl border border-primary/20 rounded-2xl sm:rounded-[2rem] shadow-2xl shadow-primary/10 p-5 sm:p-10 space-y-5 sm:space-y-8">
          <div className="space-y-3 text-center">
            <div className="inline-flex p-3 sm:p-4 bg-primary/10 rounded-2xl border border-primary/20 shadow-lg shadow-primary/10">
              <UserCircle className="h-8 w-8 sm:h-10 sm:w-10 text-primary" />
            </div>
            <div className="space-y-1 sm:space-y-2">
              <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.2em] sm:tracking-[0.3em] text-primary/70">Dernière étape</p>
              <h1 className="text-2xl sm:text-3xl font-headline font-black italic uppercase tracking-tighter text-foreground leading-tight">
                Complétez votre <span className="text-primary">Profil</span>
              </h1>
              <p className="text-xs sm:text-sm font-medium text-muted-foreground/80 max-w-xs mx-auto">
                Identifiez-vous pour commencer l&apos;aventure à Yamoussoukro.
              </p>
            </div>
          </div>

          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 sm:space-y-6">
            <div className="space-y-2">
              <Label htmlFor="nom" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Nom complet</Label>
              <Input
                id="nom"
                placeholder="Ex: Kouamé Bakayoko"
                className="h-12 rounded-2xl border-border/50 bg-background/50 focus-visible:ring-primary/30 focus-visible:border-primary/50"
                {...form.register('nom')}
                disabled={isSaving}
              />
              {form.formState.errors.nom && (
                <p className="text-xs text-destructive">{form.formState.errors.nom.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="role" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Je suis un…</Label>
              <Select
                onValueChange={(value: AppRole) => form.setValue('role', value)}
                defaultValue={form.getValues('role')}
                disabled={isSaving}
              >
                <SelectTrigger id="role" className="h-12 w-full rounded-2xl border-border/50 bg-background/50 focus:ring-primary/30">
                  <SelectValue placeholder="Choisissez votre rôle" />
                </SelectTrigger>
                <SelectContent className="rounded-2xl">
                  <SelectItem value="client">Client (commander des plats)</SelectItem>
                  <SelectItem value="restaurateur">Restaurateur (gérer un établissement)</SelectItem>
                  <SelectItem value="livreur">Livreur (effectuer des livraisons)</SelectItem>
                </SelectContent>
              </Select>
              {form.formState.errors.role && (
                <p className="text-xs text-destructive">{form.formState.errors.role.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="codeParrainage" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Code de parrainage (optionnel)</Label>
              <Input
                id="codeParrainage"
                placeholder="Collé depuis un lien d'invitation"
                className="h-12 rounded-2xl border-border/50 bg-background/50 focus-visible:ring-primary/30 focus-visible:border-primary/50"
                {...form.register('codeParrainage')}
                disabled={isSaving}
              />
            </div>
            <Button
              type="submit"
              disabled={isSaving}
              className="w-full h-14 bg-primary hover:bg-primary/90 text-primary-foreground font-black italic uppercase tracking-widest rounded-2xl shadow-2xl shadow-primary/20 transition-all"
            >
              {isSaving ? (
                <>
                  <Loader className="mr-2 h-5 w-5 animate-spin" />
                  Création en cours…
                </>
              ) : (
                'Finaliser mon inscription'
              )}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function CompleteProfilePage() {
  return (
    <React.Suspense fallback={
      <div className="flex h-dvh w-full items-center justify-center">
        <Loader className="h-16 w-16 animate-spin text-primary" />
      </div>
    }>
      <CompleteProfileContent />
    </React.Suspense>
  );
}
