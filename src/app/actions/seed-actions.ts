// Client-side helper to seed Firestore from /dev. Runs in the browser via the
// Firebase client SDK; the caller must be signed in and the writes are subject
// to security rules.

import { collection, getDocs, writeBatch, doc } from 'firebase/firestore';
import { db } from '@/firebase/client';
import { initialRestaurants, initialMenuItems } from '@/lib/data';
import type { Restaurant } from '@/lib/types';

export async function seedDatabaseAction(userId: string) {
    if (!userId) {
        throw new Error("User ID is required to seed the database.");
    }

    const restaurantsRef = collection(db!, 'restaurants');

    try {
        const restaurantsSnap = await getDocs(restaurantsRef);

        if (restaurantsSnap.empty) {
            const batch = writeBatch(db!);

            const restaurantDocs = initialRestaurants.map((resto) => {
                const docRef = doc(collection(db!, 'restaurants'));
                // `note` est retirée : firestore.rules interdit de fixer une
                // note à la création (elle doit se construire avec les avis).
                const restoWithoutRating: Partial<Restaurant> = { ...resto };
                delete restoWithoutRating.note;
                const newResto = {
                    ...restoWithoutRating,
                    proprietaireId: userId,
                    enVedette: false,
                };
                batch.set(docRef, newResto);
                return { id: docRef.id };
            });

            const itemsPerRestaurant = Math.ceil(initialMenuItems.length / restaurantDocs.length);

            initialMenuItems.forEach((item, index) => {
                const restaurantIndex = Math.floor(index / itemsPerRestaurant);
                const assignedRestaurant = restaurantDocs[restaurantIndex];

                if (assignedRestaurant) {
                    const itemDocRef = doc(collection(db!, 'plats'));
                    // Pas d'image de remplacement aléatoire : sans photo, l'app
                    // affiche son visuel de marque (FoodImage).
                    batch.set(itemDocRef, {
                        ...item,
                        restaurantId: assignedRestaurant.id,
                        image: '',
                    });
                }
            });

            await batch.commit();
            return { success: true, message: 'Database seeded successfully.' };

        } else {
            return { success: false, message: 'Database is not empty, seeding skipped.' };
        }
    } catch (e: unknown) {
        console.error("Error seeding database: ", e);
        throw e;
    }
}
