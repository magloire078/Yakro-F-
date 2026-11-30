'use client';

import * as React from 'react';
import { useAuth } from '@/contexts/auth-context';
import { useRouter } from 'next/navigation';
import { Loader, ShieldCheck, Edit, UserPlus, Users, Home, Store, TrendingUp, Bell, FileText, Activity, ShieldAlert, Cpu, Navigation2, Trash2, Bike, MessageCircle } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { UserProfile, SystemRole } from '@/lib/types';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { EditUserDialog } from '@/components/edit-user-dialog';
import Link from 'next/link';
import { collection, onSnapshot, query, Timestamp, orderBy, limit } from 'firebase/firestore';
import { deleteUserAction } from '@/app/actions/admin-user-actions';
import { useFirebase } from '@/contexts/firebase-provider';
import { AddUserDialog } from '@/components/add-user-dialog';
import { useData } from '@/contexts/data-context';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { 
    AlertDialog, 
    AlertDialogAction, 
    AlertDialogCancel, 
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle
} from '@/components/ui/alert-dialog';

import { SupervisionModule, type OrderFocusRequest } from '@/components/supervision-module';
import { RestaurantManager } from '@/components/restaurant-manager';
import { FinancialAnalytics } from '@/components/financial-analytics';
import { AdminAlerts } from '@/components/admin-alerts';
import { ReportCenter } from '@/components/report-center';
import { LivreurManager } from '@/components/livreur-manager';
import { MobileBackButton } from '@/components/mobile-back-button';

import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetDescription } from '@/components/ui/sheet';
import { ScrollArea } from '@/components/ui/scroll-area';
import { logAdminAction, type AuditLogEntry } from '@/lib/audit-logs';
import { motion } from 'framer-motion';
import Image from 'next/image';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';

// Numéro WhatsApp du support technique, au format international sans « + »
// (ex. 2250701020304). Les espaces ou symboles saisis dans l'env sont ignorés.
const SUPPORT_WHATSAPP = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? '').replace(/\D/g, '');
const SUPPORT_WHATSAPP_URL = SUPPORT_WHATSAPP
    ? `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent("Bonjour, je suis administrateur Yakro Fê et j'ai besoin d'une assistance technique.")}`
    : null;

export default function AdminPage() {
    const { user, userProfile, loading: authLoading, updateOtherUserProfile, activeRole } = useAuth();
    const { db } = useFirebase();
    const exitHref = activeRole === 'restaurateur' ? '/restaurateur' : activeRole === 'livreur' ? '/livreur' : '/';
    const { restaurants, orders, isLoading: isPublicDataLoading } = useData();
    // Sur un réseau mobile faible, l'image de fond hotlinkée (Unsplash) peut
    // échouer à charger et son texte alternatif s'affiche alors comme du
    // texte visible qui déborde du conteneur, faisant paraître toute la
    // page "trop large" — on arrête de la rendre en cas d'échec.
    const [bgImageFailed, setBgImageFailed] = React.useState(false);
    const [allUsers, setAllUsers] = React.useState<UserProfile[]>([]);
    const [dataLoading, setDataLoading] = React.useState(true);
    const router = useRouter();
    const { toast } = useToast();

    const [editingUser, setEditingUser] = React.useState<UserProfile | null>(null);
    const [isAddUserDialogOpen, setIsAddUserDialogOpen] = React.useState(false);
    const [userToDelete, setUserToDelete] = React.useState<UserProfile | null>(null);
    const [isDeleting, setIsDeleting] = React.useState(false);


    const [auditLogs, setAuditLogs] = React.useState<AuditLogEntry[]>([]);
    const [logSearchQuery, setLogSearchQuery] = React.useState('');
    const [logDisplayLimit, setLogDisplayLimit] = React.useState(50);
    const [activeTab, setActiveTab] = React.useState('live');
    const [isPending, startTransition] = React.useTransition();
    const [userDisplayLimit, setUserDisplayLimit] = React.useState(20);
    const [userSearchQuery, setUserSearchQuery] = React.useState('');

    // Persist tab state
    React.useEffect(() => {
        const savedTab = localStorage.getItem('yakro-admin-active-tab');
        if (savedTab) {
            setActiveTab(savedTab);
        }
    }, []);

    const [isAlertsSheetOpen, setIsAlertsSheetOpen] = React.useState(false);
    const [orderFocus, setOrderFocus] = React.useState<OrderFocusRequest | null>(null);
    const tabsRef = React.useRef<HTMLDivElement>(null);

    const handleTabChange = (value: string) => {
        startTransition(() => {
            setActiveTab(value);
        });
        localStorage.setItem('yakro-admin-active-tab', value);
    };

    // "Intervenir" sur une alerte : ouvre la supervision filtrée sur la commande.
    const handleInspectOrder = (orderId: string) => {
        setIsAlertsSheetOpen(false);
        handleTabChange('live');
        setOrderFocus({ orderId, requestedAt: Date.now() });
        tabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    React.useEffect(() => {
        if (authLoading) return;
        if (!user) {
            router.push('/login');
            return;
        }
        if (userProfile && userProfile.roleSysteme !== 'SuperAdmin') {
            toast({ variant: 'destructive', title: 'Accès non autorisé', description: "Cette page est réservée aux Super Administrateurs." });
            router.push('/');
            return;
        }
        if (userProfile?.roleSysteme === 'SuperAdmin') {
            setDataLoading(true);
            const usersCollectionRef = query(collection(db, 'utilisateurs'));
            const unsubscribeUsers = onSnapshot(usersCollectionRef,
                (snapshot) => {
                    const users = snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() } as UserProfile));
                    setAllUsers(users);
                    setDataLoading(false);
                },
                () => {
                    setDataLoading(false);
                }
            );

            const auditLogsRef = query(
                collection(db, 'audit_logs'), 
                orderBy('timestamp', 'desc'),
                limit(logDisplayLimit)
            );
            const unsubscribeLogs = onSnapshot(auditLogsRef, 
                (snapshot) => {
                    const logs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as AuditLogEntry));
                    setAuditLogs(logs);
                },
                () => {
                    const permissionError = new FirestorePermissionError({
                        path: 'audit_logs',
                        operation: 'list',
                    } satisfies SecurityRuleContext);
                    errorEmitter.emit('permission-error', permissionError);
                }
            );

            return () => {
                unsubscribeUsers();
                unsubscribeLogs();
            };
        } else {
            setDataLoading(!userProfile);
        }
    }, [user, userProfile, authLoading, router, toast, db, logDisplayLimit]);

    const handleSystemRoleChange = async (userId: string, newRole: SystemRole) => {
        if (!user || !userProfile) return;

        // Empêche un SuperAdmin de se retirer lui-même son propre accès :
        // sans autre SuperAdmin, ce serait un verrouillage immédiat et
        // irréversible depuis l'interface (il faudrait alors corriger le
        // document directement dans la console Firebase).
        if (userId === user.uid) {
            toast({
                variant: "destructive",
                title: "Action bloquée",
                description: "Vous ne pouvez pas modifier votre propre rôle système.",
            });
            return;
        }

        try {
            await updateOtherUserProfile(userId, { roleSysteme: newRole });
            
            await logAdminAction(db, {
                adminId: user.uid,
                adminEmail: user.email || 'unknown',
                action: 'CHANGE_USER_ROLE',
                targetId: userId,
                details: `Changement du rôle système vers ${newRole}`
            });
            
            toast({ title: "Rôle mis à jour", description: `L'utilisateur est désormais ${newRole}.` });
        } catch {
            toast({ variant: "destructive", title: "Erreur", description: "Impossible de mettre à jour le rôle." });
        }
    };
    
    const handleDeleteUser = async (userId: string) => {
        if (!user || !userProfile) return;

        // Même garde-fou que pour le changement de rôle : on ne se supprime
        // jamais soi-même depuis cette interface.
        if (userId === user.uid) {
            toast({
                variant: "destructive",
                title: "Action bloquée",
                description: "Vous ne pouvez pas supprimer votre propre compte.",
            });
            setUserToDelete(null);
            return;
        }

        setIsDeleting(true);
        try {
            const userEmail = userToDelete?.email || 'inconnu';
            const idToken = await user.getIdToken();
            const result = await deleteUserAction({ idToken, targetUid: userId });

            if (!result.success) {
                toast({ variant: "destructive", title: "Erreur", description: result.error });
                return;
            }

            await logAdminAction(db, {
                adminId: user.uid,
                adminEmail: user.email || 'unknown',
                action: 'DELETE_USER',
                targetId: userId,
                details: `Suppression définitive du compte ${userEmail} (profil et authentification)`
            });

            toast({ title: "Utilisateur supprimé", description: "Le compte a été retiré du système." });
            setUserToDelete(null);
        } catch {
            toast({ variant: "destructive", title: "Erreur", description: "Impossible de supprimer l'utilisateur." });
        } finally {
            setIsDeleting(false);
        }
    };

    const getInitials = (name: string | undefined) => {
        if (!name) return '?';
        const parts = name.split(' ');
        if (parts.length > 1 && parts[0] && parts[1]) return (parts[0][0] + parts[1][0]).toUpperCase();
        return name.substring(0, 2).toUpperCase();
    }

    const filteredLogs = React.useMemo(() => {
        return auditLogs.filter(log => {
            const searchStr = `${log.adminEmail} ${log.action} ${log.details}`.toLowerCase();
            return searchStr.includes(logSearchQuery.toLowerCase());
        });
    }, [auditLogs, logSearchQuery]);

    const displayedLogs = React.useMemo(() => {
        return filteredLogs.slice(0, logDisplayLimit);
    }, [filteredLogs, logDisplayLimit]);

    const latestUsers = React.useMemo(() => {
        if (!allUsers || allUsers.length === 0) return [];
        // Only sort a copy of the array
        return [...allUsers]
            .sort((a, b) => {
                const dateA = (a.dateCreation && 'toDate' in a.dateCreation) ? a.dateCreation.toDate() : new Date(0);
                const dateB = (b.dateCreation && 'toDate' in b.dateCreation) ? b.dateCreation.toDate() : new Date(0);
                return dateB.getTime() - dateA.getTime();
            })
            .slice(0, 5);
    }, [allUsers]);

    const filteredUsers = React.useMemo(() => {
        if (!userSearchQuery) return allUsers;
        const query = userSearchQuery.toLowerCase();
        return allUsers.filter(u => 
            (u.nom?.toLowerCase().includes(query)) || 
            (u.email?.toLowerCase().includes(query)) ||
            (u.roleSysteme?.toLowerCase().includes(query))
        );
    }, [allUsers, userSearchQuery]);

    const displayedUsers = React.useMemo(() => {
        return filteredUsers.slice(0, userDisplayLimit);
    }, [filteredUsers, userDisplayLimit]);

    if (dataLoading || isPublicDataLoading || !userProfile || userProfile.roleSysteme !== 'SuperAdmin') {
        return (
            <div className="flex h-dvh w-full items-center justify-center bg-background">
                <div className="relative">
                    <div className="absolute inset-0 bg-primary/20 blur-3xl rounded-full scale-150 animate-pulse" />
                    <Loader className="h-16 w-16 animate-spin text-primary relative" />
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background text-foreground overflow-x-hidden font-body">
            {/* Cinematic Hero Header */}
            <div className="relative py-8 sm:py-12 md:py-16 min-h-[220px] md:min-h-[320px] w-full overflow-hidden flex items-center justify-center">
                {/* Bouton retour mobile vers le tableau de bord actif */}
                <MobileBackButton href={exitHref} label="Retour" className="md:hidden absolute top-3 left-3 z-50 mb-0 bg-card/80 border border-border shadow-sm backdrop-blur-md" />

                <div className="absolute inset-0 z-0">
                    {!bgImageFailed && (
                        <Image
                            src="/assets/marketing/hero-basilica.webp"
                            alt=""
                            fill
                            unoptimized
                            className="object-cover opacity-10 dark:opacity-20 scale-110 animate-slow-zoom"
                            onError={() => setBgImageFailed(true)}
                        />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-background/60 z-10" />
                </div>

                <div className="relative z-30 text-center space-y-4 md:space-y-6 px-4 md:px-6 max-w-5xl pt-4 md:pt-0">
                    <motion.div 
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="inline-flex items-center gap-2 sm:gap-3 px-3 py-1.5 sm:px-4 sm:py-2 rounded-full bg-primary/10 border border-primary/20 backdrop-blur-2xl shadow-xl"
                    >
                        <ShieldCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary" />
                        <span className="text-[10px] sm:text-[11px] font-body font-bold tracking-widest text-primary">Autorité Suprême Yakro</span>
                    </motion.div>
                    
                    <div className="space-y-2 md:space-y-3">
                        <motion.h1 
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.1 }}
                            className="text-2xl sm:text-4xl md:text-5xl font-headline font-bold tracking-tight text-foreground leading-tight"
                        >
                            Centre de <span className="text-primary italic">Contrôle</span>
                        </motion.h1>
                        <motion.p 
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.2 }}
                            className="text-muted-foreground font-body text-[10px] sm:text-xs tracking-wider max-w-md mx-auto"
                        >
                            Supervision intégrale et commandement de l&apos;écosystème
                        </motion.p>
                    </div>

                    <motion.div 
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.3 }}
                        className="flex flex-wrap items-center justify-center gap-2 md:gap-3 mt-3 md:mt-6"
                    >
                        <Sheet open={isAlertsSheetOpen} onOpenChange={setIsAlertsSheetOpen}>
                            <SheetTrigger asChild>
                                <Button variant="outline" aria-label="Voir les alertes système" className="h-9 sm:h-10 px-3.5 sm:px-5 bg-card/50 border-border rounded-xl font-body font-bold tracking-tight hover:bg-primary/10 transition-all group text-xs">
                                    <Bell className="mr-1.5 sm:mr-2 h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary group-hover:scale-110 transition-transform" />
                                    Alertes <span className="ml-1.5 sm:ml-2 px-1.5 sm:px-2 py-0.5 bg-red-500 text-[8px] sm:text-[9px] font-body text-white rounded-full animate-pulse">Live</span>
                                </Button>
                            </SheetTrigger>
                            <SheetContent className="w-full sm:max-w-md bg-background/95 backdrop-blur-3xl border-border text-foreground shadow-2xl">
                                <SheetHeader className="pb-8 border-b border-border dark:border-white/5">
                                    <SheetTitle className="text-2xl font-headline font-bold tracking-tight flex items-center gap-3">
                                        <Bell className="h-7 w-7 text-primary" />
                                        Alertes <span className="text-primary italic">Système</span>
                                    </SheetTitle>
                                    <SheetDescription className="text-muted-foreground font-body text-[11px] tracking-widest opacity-80">ANOMALIES ET ÉVÉNEMENTS CRITIQUES</SheetDescription>
                                </SheetHeader>
                                <ScrollArea className="h-[calc(100vh-150px)] mt-6 pr-4">
                                    <AdminAlerts onInspectOrder={handleInspectOrder} />
                                </ScrollArea>
                            </SheetContent>
                        </Sheet>
                        
                        <Button asChild className="h-9 sm:h-10 px-3.5 sm:px-5 bg-card/50 border border-border text-foreground rounded-xl font-body font-bold tracking-tight hover:bg-card transition-all text-xs">
                            <Link href={exitHref}>
                                <Home className="mr-1.5 sm:mr-2 h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-500" />
                                Quitter
                            </Link>
                        </Button>
                        
                        <Button onClick={() => setIsAddUserDialogOpen(true)} className="h-9 sm:h-10 px-3.5 sm:px-5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl font-body font-bold tracking-tight shadow-[0_15px_30px_rgba(249,115,22,0.2)] transition-all hover:scale-105 text-xs">
                            <UserPlus className="mr-1.5 sm:mr-2 h-3.5 w-3.5 sm:h-4 sm:w-4" />
                            Enrôler Citoyen
                        </Button>
                    </motion.div>
                </div>
            </div>

            <div className="container mx-auto px-3 sm:px-4 md:px-6 -mt-6 sm:-mt-8 md:-mt-12 relative z-40 pb-24 md:pb-32">
                {/* Metrics Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 md:gap-6 mb-6 md:mb-12">
                    {[
                        { title: 'Citoyens', value: allUsers.length, icon: Users, color: 'orange' },
                        { title: 'Bastions', value: restaurants.length, icon: Store, color: 'white' },
                        { title: 'Flux', value: orders.length, icon: Activity, color: 'white' },
                        { title: 'Opérations', value: 'Active', icon: Cpu, color: 'white' }
                    ].map((stat, idx) => (
                        <motion.div
                            key={idx}
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ delay: 0.4 + (idx * 0.1), duration: 0.5, ease: "easeOut" }}
                            whileHover={{ y: -5, transition: { duration: 0.2 } }}
                            className="bg-card/70 dark:bg-white/5 backdrop-blur-3xl border border-border dark:border-white/5 p-3.5 sm:p-5 md:p-6 relative group overflow-hidden rounded-xl sm:rounded-2xl md:rounded-3xl shadow-lg dark:shadow-2xl transition-colors duration-500 hover:border-primary/50 hover:shadow-primary/10"
                        >
                            <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                            <div className="absolute top-0 left-0 w-1 h-full bg-primary opacity-0 group-hover:opacity-100 transition-opacity shadow-[0_0_20px_rgba(249,115,22,0.6)]" />
                            <div className="flex justify-between items-start mb-2 sm:mb-4 md:mb-6 relative z-10">
                                <span className="text-[10px] sm:text-[11px] font-body font-semibold tracking-wider text-muted-foreground group-hover:text-primary transition-colors">{stat.title}</span>
                                <div className={`p-1.5 sm:p-2 rounded-lg sm:rounded-xl ${stat.color === 'orange' ? 'bg-primary/10' : 'bg-muted dark:bg-white/5'}`}>
                                    <stat.icon className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${stat.color === 'orange' ? 'text-primary' : 'text-muted-foreground'}`} />
                                </div>
                            </div>
                            <div className="text-xl sm:text-2xl md:text-5xl font-headline font-bold tracking-tight text-foreground group-hover:scale-105 transition-transform duration-500 relative z-10">
                                {stat.value}
                            </div>
                        </motion.div>
                    ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 lg:gap-10 animate-in fade-in slide-in-from-bottom-8 duration-1000 delay-500 fill-mode-both">
                    <div ref={tabsRef} className="lg:col-span-3 min-w-0 space-y-6 sm:space-y-10 scroll-mt-6">
                        <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6 sm:space-y-8">
                            <TabsList className="h-auto w-full bg-card/70 dark:bg-white/5 border border-border dark:border-white/5 p-1 rounded-xl sm:rounded-2xl flex-nowrap md:flex-wrap justify-start gap-1 backdrop-blur-3xl overflow-x-auto scrollbar-hide">
                                {[
                                    { id: 'live', icon: Navigation2, label: 'Supervision' },
                                    { id: 'restaurants', icon: Store, label: 'Établissements' },
                                    { id: 'livreurs', icon: Bike, label: 'Livreurs' },
                                    { id: 'users', icon: Users, label: 'Utilisateurs' },
                                    { id: 'finances', icon: TrendingUp, label: 'Flux Financiers' },
                                    { id: 'security', icon: ShieldAlert, label: 'Sécurité' },
                                    { id: 'reports', icon: FileText, label: 'Archives' }
                                ].map(tab => (
                                    <TabsTrigger 
                                        key={tab.id}
                                        value={tab.id} 
                                        className="h-8 sm:h-10 px-2.5 sm:px-4 md:px-5 shrink-0 rounded-lg sm:rounded-xl data-[state=active]:bg-primary data-[state=active]:text-primary-foreground font-body font-bold text-[10px] sm:text-[11px] transition-all data-[state=active]:shadow-[0_10px_20px_rgba(249,115,22,0.3)] hover:bg-card/50 dark:hover:bg-white/5"
                                    >
                                        <tab.icon className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                                        {tab.label}
                                    </TabsTrigger>
                                ))}
                            </TabsList>

                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: isPending ? 0.6 : 1 }}
                                transition={{ duration: 0.3 }}
                                className={isPending ? "pointer-events-none" : ""}
                            >
                                <TabsContent value="live" className="m-0 outline-none animate-in fade-in duration-700"><SupervisionModule focusRequest={orderFocus} /></TabsContent>
                                <TabsContent value="restaurants" className="m-0 outline-none animate-in fade-in duration-700"><RestaurantManager /></TabsContent>
                                <TabsContent value="livreurs" className="m-0 outline-none animate-in fade-in duration-700"><LivreurManager users={allUsers} orders={orders} /></TabsContent>
                                <TabsContent value="finances" className="m-0 outline-none animate-in fade-in duration-700"><FinancialAnalytics /></TabsContent>
                                <TabsContent value="security" className="m-0 outline-none animate-in fade-in duration-700">
                                    <div className="bg-card/50 dark:bg-white/5 backdrop-blur-3xl border border-border dark:border-white/5 p-6 rounded-3xl shadow-2xl relative overflow-hidden group">
                                        <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 blur-[100px] rounded-full -mr-32 -mt-32" />
                                        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 mb-8 md:mb-12 relative z-10">
                                            <div className="space-y-2">
                                                <h2 className="text-2xl md:text-4xl font-headline font-black italic uppercase tracking-tighter text-foreground leading-none">Journal d&apos;Audit <span className="text-primary">Sécurisé</span></h2>
                                                <p className="text-[11px] font-body font-medium text-muted-foreground uppercase tracking-widest">TRAÇABILITÉ TOTALE DES OPÉRATIONS DE COMMANDEMENT</p>
                                                <p className="text-[11px] font-body text-muted-foreground/80 normal-case tracking-normal max-w-md">
                                                    Journal immuable — même un Super Administrateur ne peut pas modifier ou supprimer une entrée. Les entrées de plus de 30 jours sont purgées automatiquement.
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-4 w-full md:w-auto">
                                                <Input 
                                                    value={logSearchQuery}
                                                    onChange={(e) => setLogSearchQuery(e.target.value)}
                                                    placeholder="Filtrer les actions..."
                                                    className="h-12 bg-card/50 dark:bg-white/5 border-border dark:border-white/5 rounded-2xl text-[10px] font-body font-medium tracking-wide w-full md:w-auto md:min-w-[250px] focus:ring-primary/50"
                                                />
                                                <div className="hidden lg:flex items-center gap-2 px-4 py-2 bg-primary/10 border border-primary/20 rounded-full">
                                                    <div className="w-1.5 h-1.5 bg-primary rounded-full animate-pulse" />
                                                    <span className="text-[10px] font-body font-bold tracking-widest text-primary">PROTOCOLE ACTIF</span>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="overflow-x-auto">
                                            <Table>
                                                <TableHeader className="border-border dark:border-white/5">
                                                    <TableRow className="hover:bg-transparent border-border dark:border-white/5">
                                                        <TableHead className="text-[11px] font-body font-medium tracking-widest text-muted-foreground py-4 md:py-6">Horodatage</TableHead>
                                                        <TableHead className="text-[11px] font-body font-medium tracking-widest text-muted-foreground py-4 md:py-6">Administrateur</TableHead>
                                                        <TableHead className="text-[11px] font-body font-medium tracking-widest text-muted-foreground py-4 md:py-6">Action</TableHead>
                                                        <TableHead className="text-[11px] font-body font-medium tracking-widest text-muted-foreground py-4 md:py-6">Cible</TableHead>
                                                        <TableHead className="text-[11px] font-body font-medium tracking-widest text-muted-foreground py-4 md:py-6">Détails</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {displayedLogs.map((log) => (
                                                        <TableRow key={log.id} className="border-border dark:border-white/5 hover:bg-card/80 dark:hover:bg-white/5 transition-colors group">
                                                            <TableCell className="py-4 md:py-6 text-[11px] font-mono text-muted-foreground whitespace-nowrap">
                                                                {(log.timestamp as Timestamp)?.toDate ? (log.timestamp as Timestamp).toDate().toLocaleString() : 'En cours…'}
                                                            </TableCell>
                                                            <TableCell className="py-4 md:py-6">
                                                                <div className="flex flex-col">
                                                                    <span className="font-body font-bold text-xs text-foreground">{log.adminEmail}</span>
                                                                    <span className="text-[10px] font-body font-medium text-muted-foreground tracking-wider">ID: {log.adminId.substring(0, 8)}...</span>
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="py-4 md:py-6">
                                                                <Badge variant="outline" className="rounded-xl border-primary/50 text-primary bg-primary/10 text-[10px] font-body font-bold tracking-widest py-1.5 px-3">
                                                                    {log.action}
                                                                </Badge>
                                                            </TableCell>
                                                            <TableCell className="py-4 md:py-6 text-[11px] font-bold text-muted-foreground">
                                                                {log.targetId}
                                                            </TableCell>
                                                            <TableCell className="py-4 md:py-6 text-[11px] text-muted-foreground min-w-[200px]">
                                                                {log.details}
                                                            </TableCell>
                                                        </TableRow>
                                                    ))}
                                                </TableBody>
                                            </Table>
                                        </div>
                                        
                                        {filteredLogs.length > logDisplayLimit && (
                                            <div className="mt-8 flex justify-center">
                                                <Button 
                                                    onClick={() => setLogDisplayLimit(prev => prev + 50)}
                                                    variant="outline"
                                                    className="rounded-2xl border-border dark:border-white/10 hover:bg-primary hover:text-primary-foreground font-body font-bold text-[10px] h-12 px-8 transition-all hover:scale-105"
                                                >
                                                    Charger plus de journaux
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                </TabsContent>
                                <TabsContent value="reports" className="m-0 outline-none animate-in fade-in duration-700"><ReportCenter /></TabsContent>
                                
                                <TabsContent value="users" className="m-0 outline-none animate-in fade-in duration-700">
                                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-10">
                                        <div className="lg:col-span-2 bg-card/50 dark:bg-white/5 backdrop-blur-3xl border border-border dark:border-white/5 p-4 sm:p-6 rounded-2xl md:rounded-3xl shadow-2xl relative overflow-hidden">
                                            <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 blur-[100px] rounded-full -mr-32 -mt-32" />
                                            <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-6 sm:mb-8 md:mb-12 relative z-10 gap-4 sm:gap-6">
                                                <div className="space-y-1 sm:space-y-2">
                                                    <h2 className="text-xl sm:text-2xl md:text-4xl font-headline font-black italic uppercase tracking-tighter text-foreground leading-none">Registre des <span className="text-primary">Comptes</span></h2>
                                                    <p className="text-[10px] sm:text-[11px] font-body font-medium text-muted-foreground tracking-widest">GESTION DES ACCÈS ET PRIVILÈGES SYSTÈME</p>
                                                </div>
                                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-4 w-full md:w-auto">
                                                    <Input 
                                                        value={userSearchQuery}
                                                        onChange={(e) => setUserSearchQuery(e.target.value)}
                                                        placeholder="Rechercher un citoyen..."
                                                        className="h-10 sm:h-12 bg-card/50 dark:bg-white/5 border-border dark:border-white/5 rounded-xl sm:rounded-2xl text-[10px] sm:text-xs font-body font-medium tracking-wide flex-1 min-w-0 md:min-w-[200px] focus:ring-primary/50"
                                                    />
                                                    <Button onClick={() => setIsAddUserDialogOpen(true)} className="h-10 sm:h-12 px-4 sm:px-6 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl sm:rounded-2xl font-body font-bold text-xs tracking-tight transition-all hover:scale-105 shadow-xl whitespace-nowrap">
                                                        <UserPlus className="mr-1.5 sm:mr-2 h-3.5 w-3.5 sm:h-4 sm:w-4" />
                                                        NOUVEAU
                                                    </Button>
                                                </div>
                                            </div>
                                            <div className="overflow-x-auto">
                                                <Table>
                                                    <TableHeader className="border-border dark:border-white/5">
                                                        <TableRow className="hover:bg-transparent border-border dark:border-white/5">
                                                            <TableHead className="text-[10px] font-body font-bold tracking-widest text-muted-foreground py-3 sm:py-4 md:py-6">Identité</TableHead>
                                                            <TableHead className="text-[10px] font-body font-bold tracking-widest text-muted-foreground py-3 sm:py-4 md:py-6">Privilèges</TableHead>
                                                            <TableHead className="text-right text-[10px] font-body font-bold tracking-widest text-muted-foreground py-3 sm:py-4 md:py-6">Actions</TableHead>
                                                        </TableRow>
                                                    </TableHeader>
                                                    <TableBody>
                                                        {displayedUsers.map((u) => (
                                                            <TableRow key={u.uid} className="border-border dark:border-white/5 hover:bg-card/80 dark:hover:bg-white/5 transition-colors group">
                                                                <TableCell className="py-3 sm:py-4 md:py-6">
                                                                    <div className="flex items-center gap-3 sm:gap-4">
                                                                        <Avatar className="h-9 w-9 sm:h-10 sm:w-10 md:h-12 md:w-12 shrink-0 rounded-xl sm:rounded-2xl border border-border dark:border-white/10 group-hover:border-primary/30 transition-all group-hover:scale-110 shadow-lg">
                                                                            <AvatarFallback className="bg-card dark:bg-white/10 text-xs font-body font-bold text-primary">{getInitials(u.nom || u.email)}</AvatarFallback>
                                                                        </Avatar>
                                                                        <div className="flex flex-col min-w-0">
                                                                            <span className="font-body font-bold text-xs sm:text-sm text-foreground truncate">{u.nom || 'UTILISATEUR ANONYME'}</span>
                                                                            <span className="text-[10px] sm:text-[11px] font-body font-medium text-muted-foreground tracking-wide truncate">{u.email}</span>
                                                                        </div>
                                                                    </div>
                                                                </TableCell>
                                                                <TableCell className="py-3 sm:py-4 md:py-6">
                                                                    <Select
                                                                        value={u.roleSysteme || 'User'}
                                                                        onValueChange={(val: SystemRole) => handleSystemRoleChange(u.uid, val)}
                                                                        disabled={u.uid === user?.uid}
                                                                    >
                                                                        <SelectTrigger aria-label="Changer le rôle système" className="w-[110px] sm:w-[140px] h-9 sm:h-12 bg-card/50 dark:bg-white/5 border-border dark:border-white/10 rounded-xl sm:rounded-2xl text-[9px] sm:text-[10px] font-body font-bold tracking-widest focus:ring-primary/50 transition-all hover:bg-card dark:hover:bg-white/10 disabled:opacity-50 disabled:cursor-not-allowed">
                                                                            <SelectValue />
                                                                        </SelectTrigger>
                                                                        <SelectContent className="bg-popover/95 backdrop-blur-3xl border-border text-foreground rounded-xl sm:rounded-2xl overflow-hidden shadow-2xl">
                                                                            <SelectItem value="SuperAdmin" className="focus:bg-primary focus:text-primary-foreground text-[10px] font-body font-bold tracking-widest py-2.5 sm:py-3 cursor-pointer">SUPERADMIN</SelectItem>
                                                                            <SelectItem value="Admin" className="focus:bg-primary focus:text-primary-foreground text-[10px] font-body font-bold tracking-widest py-2.5 sm:py-3 cursor-pointer">ADMIN</SelectItem>
                                                                            <SelectItem value="User" className="focus:bg-primary focus:text-primary-foreground text-[10px] font-body font-bold tracking-widest py-2.5 sm:py-3 cursor-pointer">USER</SelectItem>
                                                                        </SelectContent>
                                                                    </Select>
                                                                </TableCell>
                                                                <TableCell className="text-right py-3 sm:py-4 md:py-6">
                                                                    <div className="flex justify-end gap-1.5 sm:gap-2">
                                                                        <Button variant="ghost" size="icon" onClick={() => setEditingUser(u)} aria-label="Modifier l'utilisateur" className="h-9 w-9 sm:h-12 sm:w-12 hover:bg-primary/10 hover:text-primary rounded-xl sm:rounded-2xl border border-transparent hover:border-primary/20 transition-all hover:scale-110">
                                                                            <Edit className="h-4 w-4 sm:h-5 sm:w-5" />
                                                                        </Button>
                                                                        <Button
                                                                            variant="ghost"
                                                                            size="icon"
                                                                            onClick={() => setUserToDelete(u)}
                                                                            disabled={u.uid === user?.uid}
                                                                            aria-label="Supprimer l'utilisateur"
                                                                            className="h-9 w-9 sm:h-12 sm:w-12 hover:bg-red-500/10 hover:text-red-500 rounded-xl sm:rounded-2xl border border-transparent hover:border-red-500/20 transition-all hover:scale-110 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                                                                        >
                                                                            <Trash2 className="h-4 w-4 sm:h-5 sm:w-5" />
                                                                        </Button>
                                                                    </div>
                                                                </TableCell>
                                                            </TableRow>
                                                        ))}
                                                    </TableBody>
                                                </Table>
                                            </div>

                                            {filteredUsers.length > userDisplayLimit && (
                                                <div className="mt-6 sm:mt-8 flex justify-center">
                                                    <Button 
                                                        onClick={() => setUserDisplayLimit(prev => prev + 20)}
                                                        variant="outline"
                                                        className="rounded-xl sm:rounded-2xl border-border dark:border-white/10 hover:bg-primary hover:text-primary-foreground font-body font-bold text-[10px] h-10 sm:h-12 px-6 sm:px-8 transition-all hover:scale-105"
                                                    >
                                                        Charger plus d&apos;utilisateurs
                                                    </Button>
                                                </div>
                                            )}
                                        </div>
                                        <div className="lg:col-span-1 space-y-6 sm:space-y-8">
                                            <div className="bg-card/50 dark:bg-white/5 backdrop-blur-3xl border border-border dark:border-white/5 p-4 sm:p-6 rounded-2xl md:rounded-3xl shadow-2xl relative overflow-hidden group">
                                                <div className="absolute top-0 right-0 p-4 sm:p-6 opacity-10 group-hover:opacity-20 transition-opacity">
                                                    <UserPlus className="h-10 w-10 sm:h-12 sm:w-12 text-primary" />
                                                </div>
                                                <h3 className="text-[10px] sm:text-[11px] font-body font-semibold tracking-wider text-muted-foreground mb-6 sm:mb-8">FLUX D&apos;ENRÔLEMENT RÉCENT</h3>
                                                <div className="space-y-5 sm:space-y-8 relative z-10">
                                                    {latestUsers.map((u, i) => (
                                                        <motion.div 
                                                            key={u.uid} 
                                                            initial={{ opacity: 0, x: 20 }}
                                                            animate={{ opacity: 1, x: 0 }}
                                                            transition={{ delay: 0.1 * i }}
                                                            className="flex items-center gap-3 sm:gap-5 group/item"
                                                        >
                                                            <div className="h-10 w-10 sm:h-12 sm:w-12 bg-card/50 dark:bg-white/5 flex items-center justify-center rounded-xl sm:rounded-2xl border border-border dark:border-white/10 group-hover/item:border-primary/30 transition-all group-hover/item:bg-primary/5">
                                                                <span className="text-xs font-body font-bold text-primary">{getInitials(u.nom || u.email)}</span>
                                                            </div>
                                                            <div className="flex flex-col">
                                                                <span className="text-xs sm:text-sm font-body font-bold text-foreground tracking-tight group-hover/item:text-primary transition-colors">{u.nom || 'Citoyen Anonyme'}</span>
                                                                <span className="text-[9px] sm:text-[10px] font-body font-medium text-muted-foreground tracking-widest">IDENTIFIÉ RÉCEMMENT</span>
                                                            </div>
                                                        </motion.div>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </TabsContent>


                            </motion.div>
                        </Tabs>
                    </div>

                    <div className="lg:col-span-1 min-w-0 space-y-6 sm:space-y-10">
                        <AdminAlerts onInspectOrder={handleInspectOrder} />
                        
                        <div className="bg-primary p-5 sm:p-8 rounded-2xl sm:rounded-[2rem] relative overflow-hidden group shadow-[0_30px_60px_rgba(249,115,22,0.3)] animate-float [animation-delay:1000ms]">
                            <div className="absolute top-0 right-0 p-4 sm:p-8 opacity-20 rotate-12 transition-transform group-hover:rotate-0 group-hover:scale-110">
                                <ShieldAlert className="h-24 w-24 sm:h-32 sm:w-32 text-white" />
                            </div>
                            <h3 className="text-xl sm:text-2xl font-headline font-black italic uppercase tracking-tighter text-white mb-2 sm:mb-4 relative z-10">Support <span className="text-orange-200">Elite</span></h3>
                            <p className="text-[11px] sm:text-[12px] font-medium text-orange-100 mb-6 sm:mb-10 leading-relaxed relative z-10 max-w-full sm:max-w-[80%]">
                                Ligne directe avec l&apos;unité d&apos;intervention technique Yakro pour les opérations critiques.
                            </p>
                            {SUPPORT_WHATSAPP_URL ? (
                                <Button asChild variant="secondary" className="h-11 sm:h-14 w-full bg-white text-primary hover:bg-orange-50 rounded-xl sm:rounded-[1.5rem] font-body font-bold text-xs sm:text-sm tracking-tight transition-all hover:scale-105 shadow-2xl relative z-10">
                                    <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
                                        <MessageCircle className="mr-2 h-4 w-4 sm:h-5 sm:w-5" />
                                        SOLLICITER AIDE
                                    </a>
                                </Button>
                            ) : (
                                <Button
                                    variant="secondary"
                                    onClick={() => toast({ variant: 'destructive', title: 'Support non configuré', description: 'Définissez NEXT_PUBLIC_SUPPORT_WHATSAPP pour activer le contact WhatsApp.' })}
                                    className="h-11 sm:h-14 w-full bg-white text-primary hover:bg-orange-50 rounded-xl sm:rounded-[1.5rem] font-body font-bold text-xs sm:text-sm tracking-tight transition-all hover:scale-105 shadow-2xl relative z-10"
                                >
                                    <MessageCircle className="mr-2 h-4 w-4 sm:h-5 sm:w-5" />
                                    SOLLICITER AIDE
                                </Button>
                            )}
                        </div>
                        
                        <div className="text-center opacity-50 py-10">
                                <p className="text-[10px] font-body tracking-[0.3em] text-muted-foreground">
                                Protocol Zero v9.2 &bull; Yakro Supreme Authority
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            {editingUser && <EditUserDialog isOpen={!!editingUser} onClose={() => setEditingUser(null)} userProfile={editingUser} />}
            <AddUserDialog isOpen={isAddUserDialogOpen} onClose={() => setIsAddUserDialogOpen(false)} />

            {/* Non-blocking Deletion Confirmation */}
            <AlertDialog open={!!userToDelete} onOpenChange={(open) => !open && setUserToDelete(null)}>
                <AlertDialogContent className="bg-card/95 backdrop-blur-3xl border-border rounded-3xl shadow-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="text-2xl font-headline font-bold tracking-tight">Suppression <span className="text-red-500 italic">Définitive</span></AlertDialogTitle>
                        <AlertDialogDescription className="text-muted-foreground font-body text-xs tracking-wide py-4 leading-relaxed">
                            Êtes-vous absolument certain de vouloir révoquer tous les accès de <span className="font-bold text-foreground"> {userToDelete?.email}</span> ? 
                            <br /><br />
                            Cette action détruira définitivement le profil citoyen et est irréversible.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter className="gap-3 mt-4">
                        <AlertDialogCancel className="rounded-2xl h-12 border-border font-body font-bold text-[10px] tracking-widest px-8">ANNULER</AlertDialogCancel>
                        <AlertDialogAction 
                            onClick={() => userToDelete && handleDeleteUser(userToDelete.uid)}
                            disabled={isDeleting}
                            className="rounded-2xl h-12 bg-red-500 hover:bg-red-600 text-white font-body font-bold text-[10px] tracking-widest px-8 shadow-xl shadow-red-500/20"
                        >
                            {isDeleting ? <Loader className="h-4 w-4 animate-spin" /> : "CONFIRMER LA SUPPRESSION"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
