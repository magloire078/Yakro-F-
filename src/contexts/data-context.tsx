'use client';

import * as React from 'react';
import type { Restaurant, MenuItem, Order, StockItem, AppNotification } from '@/lib/types';
import { create } from 'zustand';
import { collection, onSnapshot, query, Unsubscribe, DocumentData, where, Query, doc, deleteDoc, updateDoc, Firestore } from 'firebase/firestore';
import { useFirebase } from './firebase-provider';
import { useAuth } from './auth-context';
import { FirestorePermissionError } from '@/firebase/errors';
import { errorEmitter } from '@/firebase/error-emitter';
import { getAuth } from 'firebase/auth';
import { uploadImage } from '@/lib/cloudinary';
import type { ImageEntityKind } from '@/lib/cloudinary-ids';

interface DataState {
    restaurants: Restaurant[];
    menuItems: MenuItem[];
    orders: Order[];
    stocks: StockItem[];
    notifications: AppNotification[];
    isLoading: boolean;
    setRestaurants: (restaurants: Restaurant[]) => void;
    setMenuItems: (menuItems: MenuItem[]) => void;
    setOrders: (orders: Order[]) => void;
    setStocks: (stocks: StockItem[]) => void;
    setNotifications: (notifications: AppNotification[]) => void;
    setIsLoading: (isLoading: boolean) => void;
    getMenuItem: (id: string) => MenuItem | undefined;
    getRestaurant: (id: string) => Restaurant | undefined;
    getOrder: (id: string) => Order | undefined;
    getStockItem: (id: string) => StockItem | undefined;
}

export const useData = create<DataState>((set, get) => ({
    restaurants: [],
    menuItems: [],
    orders: [],
    stocks: [],
    notifications: [],
    isLoading: true,
    setRestaurants: (restaurants) => set({ restaurants }),
    setMenuItems: (menuItems) => set({ menuItems }),
    setOrders: (orders) => set({ orders }),
    setStocks: (stocks) => set({ stocks }),
    setNotifications: (notifications) => set({ notifications }),
    setIsLoading: (isLoading) => set({ isLoading }),
    getMenuItem: (id: string) => {
        return get().menuItems.find(i => i.id === id);
    },
    getRestaurant: (id: string) => {
        return get().restaurants.find(r => r.id === id);
    },
    getOrder: (id: string) => {
        return get().orders.find(o => o.id === id);
    },
    getStockItem: (id: string) => {
        return get().stocks.find(s => s.id === id);
    }
}));

function setupSubscription<T extends DocumentData>(
    q: Query<DocumentData, DocumentData>,
    callback: (data: T[]) => void,
    collectionPath: string
): Unsubscribe {
    return onSnapshot(
        q,
        (snapshot) => {
            const list = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })) as unknown as T[];
            callback(list);
        },
        (error) => {
            console.error(`Firestore error on ${collectionPath}:`, error);
            
            if (error.code === 'permission-denied') {
                const permissionError = new FirestorePermissionError({
                    path: collectionPath,
                    operation: 'list',
                });
                errorEmitter.emit('permission-error', permissionError);
            } else {
                errorEmitter.emit('firestore-error', error, {
                    path: collectionPath,
                    operation: 'list'
                });
            }
        }
    );
}

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { db } = useFirebase();
    const { user, userProfile, activeRole, loading: authLoading } = useAuth();
    const setRestaurants = useData(state => state.setRestaurants);
    const setMenuItems = useData(state => state.setMenuItems);
    const setOrders = useData(state => state.setOrders);
    const setStocks = useData(state => state.setStocks);
    const setNotifications = useData(state => state.setNotifications);
    const setIsLoading = useData(state => state.setIsLoading);

    React.useEffect(() => {
        if (!db || authLoading) return;

        // Restaurants et plats sont en lecture publique (voir firestore.rules) :
        // un visiteur non connecté peut parcourir la carte sans compte. Les
        // commandes, stocks et notifications restent réservés aux connectés
        // (deuxième effet ci-dessous).
        setIsLoading(true);
        const collectionRef = (path: string) => collection(db, path);

        const unsubRestaurants = setupSubscription<Restaurant>(query(collectionRef('restaurants')), setRestaurants, 'restaurants');
        const unsubMenuItems = setupSubscription<MenuItem>(query(collectionRef('plats')), setMenuItems, 'plats');

        const timer = setTimeout(() => setIsLoading(false), 2000);

        return () => {
            unsubRestaurants();
            unsubMenuItems();
            clearTimeout(timer);
        };
    }, [db, user, authLoading, setRestaurants, setMenuItems, setIsLoading]);

    React.useEffect(() => {
        // Don't start role-specific listeners if auth is still loading, 
        // if user is not logged in, or if profile isn't ready.
        if (authLoading || !db || !user || !userProfile) {
            return;
        }

        let unsubOrders: Unsubscribe | undefined;
        let unsubOrders2: Unsubscribe | undefined; // Used for livreur split query
        let unsubStocks: Unsubscribe | undefined;
        let unsubNotifications: Unsubscribe | undefined;
        const collectionRef = (path: string) => collection(db, path);

        if (user && userProfile) {
            let ordersQuery: Query | null = null;
            let stocksQuery: Query | null = null;

            if (userProfile.roleSysteme === 'SuperAdmin') {
                ordersQuery = query(collectionRef('commandes'));
                stocksQuery = query(collectionRef('stocks'));
            } else {
                switch (activeRole) {
                    case 'client':
                        ordersQuery = query(collectionRef('commandes'), where('userId', '==', user.uid));
                        break;
                    case 'restaurateur':
                        ordersQuery = query(collectionRef('commandes'), where('restaurateurId', '==', user.uid));

                        const myRestaurantIds = useData.getState().restaurants
                            .filter(r => r.proprietaireId === user.uid)
                            .map(r => r.id);

                        if (myRestaurantIds.length > 0) {
                            stocksQuery = query(collectionRef('stocks'), where('restaurateurId', '==', user.uid));
                        } else {
                            setStocks([]);
                        }
                        break;
                    case 'livreur':
                        // Split OR query into two separate simple queries to avoid Firestore
                        // permission evaluation issues with compound OR on realtime listeners.
                        // Query 1: orders available to pick up
                        ordersQuery = query(collectionRef('commandes'), where('statut', 'in', ['En Préparation', 'Placée', 'Prête']));
                        // Query 2 (livreur's own deliveries) is handled below via unsubOrders2
                        break;
                }
            }

            // Merge function for livreur's two separate queries
            const mergedOrdersRef = { current: [] as Order[] };
            const mergedAvailableRef = { current: [] as Order[] };

            if (ordersQuery) {
                if (activeRole === 'livreur') {
                    // Query 1: available orders
                    unsubOrders = setupSubscription<Order>(ordersQuery, (available) => {
                        mergedAvailableRef.current = available;
                        // Merge: available orders + livreur's own deliveries (deduplicated)
                        const myDeliveries = mergedOrdersRef.current;
                        const allIds = new Set(myDeliveries.map(o => o.id));
                        const merged = [...myDeliveries, ...available.filter(o => !allIds.has(o.id))];
                        setOrders(merged);
                        setIsLoading(false);
                    }, 'commandes');

                    // Query 2: livreur's own deliveries (En Route, Livrée)
                    const myDeliveriesQuery = query(collectionRef('commandes'), where('livreurId', '==', user.uid));
                    unsubOrders2 = setupSubscription<Order>(myDeliveriesQuery, (myDeliveries) => {
                        mergedOrdersRef.current = myDeliveries;
                        // Merge: available orders + livreur's own deliveries (deduplicated)
                        const available = mergedAvailableRef.current;
                        const allIds = new Set(myDeliveries.map(o => o.id));
                        const merged = [...myDeliveries, ...available.filter(o => !allIds.has(o.id))];
                        setOrders(merged);
                        setIsLoading(false);
                    }, 'commandes');
                } else {
                    unsubOrders = setupSubscription<Order>(ordersQuery, (fetchedOrders) => {
                        setOrders(fetchedOrders);
                        setIsLoading(false);
                    }, 'commandes');
                }
            } else {
                setOrders([]);
                setIsLoading(false);
            }

            if (stocksQuery) {
                unsubStocks = setupSubscription<StockItem>(stocksQuery, (fetchedStocks) => {
                    setStocks(fetchedStocks);
                }, 'stocks');
            } else {
                setStocks([]);
            }

            const notifQuery = query(collectionRef('notifications'), where('userId', '==', user.uid));
            unsubNotifications = setupSubscription<AppNotification>(notifQuery, (fetched) => {
                setNotifications(fetched);
            }, 'notifications');

        } else {
            // Not logged in or no profile - clear role-specific data
            setOrders([]);
            setStocks([]);
            setNotifications([]);
            setIsLoading(false);
        }

        return () => {
            if (unsubOrders) unsubOrders();
            if (unsubOrders2) unsubOrders2();
            if (unsubStocks) unsubStocks();
            if (unsubNotifications) unsubNotifications();
        };
    }, [db, user, userProfile, activeRole, authLoading, setOrders, setStocks, setNotifications, setIsLoading]);

    return <>{children}</>;
};

export const markNotificationRead = async (db: Firestore, notificationId: string) => {
    try {
        await updateDoc(doc(db, 'notifications', notificationId), { read: true });
    } catch (e) {
        const permissionError = new FirestorePermissionError({
            path: `notifications/${notificationId}`,
            operation: 'update',
        });
        errorEmitter.emit('permission-error', permissionError);
        throw e;
    }
};

/**
 * Supprime de Cloudinary les photos d'un plat ou d'un restaurant (toutes, ou
 * toutes sauf `keepImageUrl` après un changement de photo). À appeler AVANT
 * de supprimer le document : l'action vérifie la propriété sur celui-ci.
 * Un échec n'empêche jamais l'opération principale : l'image reste
 * simplement stockée.
 */
export const deleteEntityImages = async (db: Firestore, kind: ImageEntityKind, entityId: string, keepImageUrl?: string | null) => {
    try {
        const idToken = await getAuth(db.app).currentUser?.getIdToken();
        if (!idToken) return;
        const { deleteEntityImagesAction } = await import('@/app/actions/cloudinary-actions');
        const result = await deleteEntityImagesAction({ idToken, kind, entityId, keepImageUrl });
        if (!result.success) console.error(`Nettoyage des photos (${kind} ${entityId}) refusé:`, result.error);
    } catch (error) {
        console.error(`Nettoyage des photos (${kind} ${entityId}) impossible:`, error);
    }
};

export const deleteMenuItem = async (db: Firestore, itemId: string) => {
    const itemDocRef = doc(db, 'plats', itemId);

    try {
        await deleteEntityImages(db, 'plat', itemId);
        await deleteDoc(itemDocRef);
    } catch (e) {
        const permissionError = new FirestorePermissionError({
            path: itemDocRef.path,
            operation: 'delete',
        });
        errorEmitter.emit('permission-error', permissionError);
        throw e;
    }
};

export const updateRestaurant = async (db: Firestore, restaurantId: string, data: Partial<Restaurant>, imageFile: File | null = null) => {
    const restaurantDocRef = doc(db, 'restaurants', restaurantId);
    const updateData: Partial<Restaurant> = { ...data };

    // Un échec d'envoi remonte désormais à l'appelant au lieu d'être ignoré
    // en silence (la photo restait l'ancienne sans aucun message).
    if (imageFile) {
        updateData.image = await uploadImage(imageFile, `restaurants/${restaurantId}`);
    }

    try {
        await updateDoc(restaurantDocRef, updateData);
        if (updateData.image) void deleteEntityImages(db, 'restaurant', restaurantId, updateData.image);
    } catch (e) {
        const permissionError = new FirestorePermissionError({
            path: restaurantDocRef.path,
            operation: 'update',
            requestResourceData: updateData,
        });
        errorEmitter.emit('permission-error', permissionError);
        throw e;
    }
};

export const deleteRestaurant = async (db: Firestore, restaurantId: string) => {
    const restaurantDocRef = doc(db, 'restaurants', restaurantId);
    try {
        await deleteEntityImages(db, 'restaurant', restaurantId);
        await deleteDoc(restaurantDocRef);
    } catch (e) {
        const permissionError = new FirestorePermissionError({
            path: restaurantDocRef.path,
            operation: 'delete',
        });
        errorEmitter.emit('permission-error', permissionError);
        throw e;
    }
};

export const addStockItem = async (db: Firestore, stockData: Omit<StockItem, 'id'>) => {
    const stocksCollectionRef = collection(db, 'stocks');
    try {
        const docRef = doc(stocksCollectionRef);
        await updateDoc(docRef, { ...stockData, id: docRef.id });
        return docRef.id;
    } catch {
        // Fallback to setDoc since updateDoc might fail on non-existent auto-id doc in some restricted rules
        const docRef = doc(stocksCollectionRef);
        const { setDoc } = await import('firebase/firestore');
        await setDoc(docRef, { ...stockData, id: docRef.id });
        return docRef.id;
    }
};

export const updateStockItem = async (db: Firestore, stockId: string, data: Partial<StockItem>) => {
    const stockDocRef = doc(db, 'stocks', stockId);
    try {
        await updateDoc(stockDocRef, data);
    } catch (e) {
        const permissionError = new FirestorePermissionError({
            path: stockDocRef.path,
            operation: 'update',
            requestResourceData: data,
        });
        errorEmitter.emit('permission-error', permissionError);
        throw e;
    }
};

export const deleteStockItem = async (db: Firestore, stockId: string) => {
    const stockDocRef = doc(db, 'stocks', stockId);
    try {
        await deleteDoc(stockDocRef);
    } catch (e) {
        const permissionError = new FirestorePermissionError({
            path: stockDocRef.path,
            operation: 'delete',
        });
        errorEmitter.emit('permission-error', permissionError);
        throw e;
    }
};
