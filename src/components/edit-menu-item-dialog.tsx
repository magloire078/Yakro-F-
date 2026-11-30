'use client';

import * as React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useToast } from '@/hooks/use-toast';
import type { MenuItem } from '@/lib/types';
import { MenuItemForm, type MenuItemFormValues, menuItemFormSchema } from './menu-item-form';
import { useFirebase } from '@/contexts/firebase-provider';
import { doc, updateDoc } from 'firebase/firestore';
import { FirestorePermissionError } from '@/firebase/errors';
import { errorEmitter } from '@/firebase/error-emitter';
import { logAdminAction } from '@/lib/audit-logs';
import { useAuth } from '@/contexts/auth-context';
import { ImageUploadError, uploadImage } from '@/lib/cloudinary';
import { Loader, BookOpenCheck } from 'lucide-react';
import { deleteEntityImages } from '@/contexts/data-context';



interface EditMenuItemDialogProps {
  isOpen: boolean;
  onClose: () => void;
  menuItem: MenuItem;
}

export function EditMenuItemDialog({ isOpen, onClose, menuItem }: EditMenuItemDialogProps) {
  const { db } = useFirebase();
  const { user } = useAuth();
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const form = useForm<MenuItemFormValues>({
    resolver: zodResolver(menuItemFormSchema),
    defaultValues: {
      nom: menuItem.nom,
      description: menuItem.description,
      prix: menuItem.prix,
      categorie: menuItem.categorie,
      image: menuItem.image,
      accompagnementsDisponibles: menuItem.accompagnementsDisponibles || [],
      boissonsDisponibles: menuItem.boissonsDisponibles || [],
      ingredients: menuItem.ingredients || [],
    },
  });

  React.useEffect(() => {
    if (isOpen) {
      form.reset({
        nom: menuItem.nom,
        description: menuItem.description,
        prix: menuItem.prix,
        categorie: menuItem.categorie,
        image: menuItem.image,
        accompagnementsDisponibles: menuItem.accompagnementsDisponibles || [],
        boissonsDisponibles: menuItem.boissonsDisponibles || [],
        ingredients: menuItem.ingredients || [],
      });
    }
  }, [isOpen, menuItem, form]);

  const onSubmit = async (data: MenuItemFormValues, imageFile: File | null) => {
    setIsSubmitting(true);
    const itemDocRef = doc(db, 'plats', menuItem.id);
    const updateData: Partial<MenuItem> = { ...data };

    try {
      if (imageFile) {
        const imageUrl = await uploadImage(imageFile, `plats/${menuItem.id}`);
        updateData.image = imageUrl;
      }

      await updateDoc(itemDocRef, updateData).catch(e => {
        const permissionError = new FirestorePermissionError({
          path: itemDocRef.path,
          operation: 'update',
          requestResourceData: updateData,
        });
        errorEmitter.emit('permission-error', permissionError);
        throw e;
      });

      // Nouvelle photo enregistrée : on efface les versions précédentes.
      if (updateData.image && imageFile) void deleteEntityImages(db, 'plat', menuItem.id, updateData.image);

      toast({
        title: 'Plat mis à jour',
        description: 'Les modifications ont été enregistrées.',
      });

      if (user) {
        await logAdminAction(db, {
          adminId: user.uid,
          adminEmail: user.email || 'unknown',
          action: 'UPDATE_MENU_ITEM',
          targetId: menuItem.id,
          details: `Mise à jour du plat "${menuItem.nom}"`
        });
      }

      onClose();
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Erreur',
        description: error instanceof ImageUploadError ? error.message : 'Impossible de mettre à jour le plat.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl bg-background border border-border rounded-2xl p-0 overflow-hidden shadow-2xl">
        {/* Header Section */}
        <div className="relative p-8 border-b border-border bg-card">
          <div className="absolute top-0 left-0 w-1 h-full bg-primary" />
          <DialogHeader>
            <div className="inline-flex items-center gap-2 mb-4">
              <BookOpenCheck className="h-4 w-4 text-primary" />
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">Raffinement Culinaire</span>
            </div>
            <DialogTitle className="text-3xl md:text-4xl font-black italic uppercase tracking-tighter text-foreground leading-none">
              Actualiser <span className="text-primary">&ldquo;{menuItem.nom}&rdquo;</span>
            </DialogTitle>
            <DialogDescription className="text-muted-foreground font-medium text-sm mt-2">
              Mise à jour des informations de votre carte.
            </DialogDescription>
          </DialogHeader>
        </div>

        {/* Form Section */}
        <div className="p-8">
          <MenuItemForm
            form={form}
            onSubmit={onSubmit}
            isLoading={isSubmitting}
          >
            <DialogFooter className="mt-8 pt-8 border-t border-border gap-3">
              <Button 
                type="button" 
                variant="ghost" 
                onClick={onClose}
                className="h-14 px-8 bg-muted hover:bg-muted/80 text-foreground rounded-none font-bold uppercase tracking-widest text-[10px] transition-all"
              >
                Annuler
              </Button>
              <Button 
                type="submit" 
                disabled={isSubmitting}
                className="h-14 px-8 bg-primary hover:bg-primary/90 text-primary-foreground rounded-none font-black italic uppercase tracking-tighter transition-all duration-500 hover:scale-105 shadow-[0_0_20px_rgba(249,115,22,0.2)]"
              >
                {isSubmitting ? (
                  <Loader className="h-5 w-5 animate-spin mr-2" />
                ) : (
                  <BookOpenCheck className="h-5 w-5 mr-2" />
                )}
                Enregistrer les modifications
              </Button>
            </DialogFooter>
          </MenuItemForm>
        </div>
      </DialogContent>
    </Dialog>
  );
}
