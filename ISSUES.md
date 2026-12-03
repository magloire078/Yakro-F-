# Yakro-Fê Technical Debt & Issues Tracking

Ce document centralise les problèmes architecturaux, les bugs connus et les améliorations prioritaires pour stabiliser l'application Yakro-Fê.

## ✅ Résolu (17–30 nov. 2026)

- [x] **CI rouge depuis octobre** : les jobs échouaient en ~2 s sur `npm ci`.
    - *Cause* : `package-lock.json` généré par npm 11, qui ne matérialise pas les dépendances optionnelles par plateforme ; npm 10 (Node 22 en CI) refusait le lock (`Missing: @esbuild/win32-x64 from lock file`).
    - *Fix* : lock régénéré avec npm 10 (`17 nov.`), CI verte (lint, typecheck, 146 tests, règles Firestore, build Android).
- [x] **Build Android** : le job échouait au step « Setup Android SDK » et tournait sur Node 20 / Java 17.
    - *Fix* : Node 22, Java 21, `actions/setup-java@v5`, `android-actions/setup-android@v4`, `gradle/actions/setup-gradle@v4`.
- [x] **Tests des règles Firestore** : `npm run test:rules` exige Java 21+.
    - *Statut* : exécutés en CI sous Java 21 (12 tests `/restaurants` + suite existante) — verts.
- [x] **Design mobile** : langage « Yakro Elite · Nuit & Braise » intégré (dock, en-tête, cartes, restaurant, panier, accueil, suivi live). Documentation : `docs/design/mobile/`.
- [x] **Accessibilité** : zoom mobile réactivé (WCAG 1.4.4), contrastes AA (primaire `#C2410C`, texte encre sur orange en sombre), `prefers-reduced-motion`, héros marketing en WebP (2,3 Mo → 0,36 Mo).
- [x] **Accueil = découverte** : `/` affiche directement les restaurants et plats (y compris pour les visiteurs non connectés, lecture publique Firestore) ; la présentation marketing reste sur `/intro`.
- [x] **Webhooks CinetPay** : secret partagé (`CINETPAY_WEBHOOK_SECRET`) et allowlist IP optionnelle (`CINETPAY_WEBHOOK_IPS`) via `src/lib/webhook-auth.ts` ; idempotence rendue **transactionnelle** (commande et abonnement) pour éviter un double crédit en cas de notifications concurrentes.
- [x] **Cron purge-logs** : secret lu dans `Authorization: Bearer` (ou `x-cron-secret`), comparaison `timingSafeEqual`, plus jamais en query string.
- [x] **Règles Firestore** : création `/restaurants` limitée aux champs du formulaire (`note`/`suspendu` interdits) ; lecture de la liste `livreurs_public` réservée au SuperAdmin (la fiche d'un livreur reste lisible pour le suivi).
- [x] **Capacitor/Android** : `allowMixedContent: false`, sauvegarde applicative désactivée (`allowBackup=false` + `dataExtractionRules`).
- [x] **INP (Core Web Vitals)** :
    - Onglet « Avis » de la fiche restaurant : contenu lourd (fil d'avis + Recharts) monté après la peinture, état des onglets isolé, contenus mémoïsés → interaction ~200 ms → **64 ms** (CPU ×4).
    - Bouton « Commander » des recommandations : `window.confirm()` natif remplacé par un `AlertDialog` React non bloquant (le natif bloquait le thread jusqu'à **~9 s**) ; plus aucun dialogue natif bloquant dans le parcours.

## 🔴 Critiques (Bloquants)

- [x] **Erreurs de Mémoire (OOM)** : `npm run build` et `npm run lint` échouent souvent par manque de mémoire.
    - *Fix* : Ajout de `cross-env NODE_OPTIONS=--max-old-space-size=4096` dans `package.json`.
- [x] **Configuration ESLint Obsolète** : `eslint.config.mjs` mis à jour pour Next.js 15+ et ESLint 9.
    - *Statut* : Fonctionnel avec `FlatCompat`.
- [x] **Index Firestore Absents** : `firestore.indexes.json` est vide.
    - *Vérifié (12 oct. 2026)* : aucune requête ne combine plusieurs champs (un seul `where` ou un seul `orderBy` par requête). Firestore crée automatiquement les index mono-champ : aucun index composite n'est nécessaire.
    - *À surveiller* : toute nouvelle requête `where` + `orderBy` sur des champs différents exigera un index déclaré ici (l'erreur Firestore fournit le lien de création).

## 🟠 Prioritaires (Stabilité)

- [x] **Absence de Buffer Global** : Crash dans `buffer-equal-constant-time`.
    - *Fix* : Polyfill injecté dans `src/lib/server-polyfills.ts`.
- [x] **Gestion des Erreurs Firestore Silencieuse** : Les erreurs de requêtes étaient masquées.
    - *Fix* : Refactorisation de `setupSubscription` dans `data-context.tsx`.
- [ ] **Dépendances Next.js** : Vérifier la compatibilité des versions (`next`, `react`, `firebase`).

## 🟡 Améliorations (Qualité & UX)

- [x] **Audit des Prompts Genkit** : Améliorer le réalisme des images générées (éviter le look "trop IA").
    - *Résolu (13 oct. 2026)* : `generate-image-flow.ts` révisé avec des directives photographiques documentaires 35mm/50mm macro, textures culinaires ivoiriennes réelles (attiéké granuleux, piments, oignons, braisé au feu de bois, huiles naturelles) et contraintes négatives strictes (zéro CGI/plastique/3D). Prompts enrichis de la description et du type de cuisine.
- [x] **Respect strict de AGENTS.md** : Nettoyer les `console.log` restants et migrer les styles inline vers Tailwind.
    - *Vérifié (12 oct. 2026)* : aucun `console.log` ; les seuls `style={{…}}` restants (`ui/chart.tsx`, `ui/progress.tsx`) portent des valeurs dynamiques, autorisées par AGENTS.md.
- [ ] **Patch `buffer-equal-constant-time` perdu après `npm install`** : si le `postinstall` ne s'exécute pas, le build échoue sous Node 25 (`SlowBuffer` supprimé).
    - *Contournement* : `npx patch-package` pour réappliquer `patches/buffer-equal-constant-time+1.0.1.patch`.
- [ ] **Accès `Assistant` / `Pour Vous`** : sortis du dock (recentré sur découverte + panier), accessibles via l'icône IA de l'en-tête et le menu latéral. À confirmer côté produit.

---
*Dernière mise à jour : 30 novembre 2026*
