import { defineConfig } from '@playwright/test';

/**
 * Configuration Playwright E2E pour Yakro-Fê.
 *
 * Les tests couvrent le parcours client en viewport mobile (390×844), celui
 * de la très grande majorité des utilisateurs de l'application. Un seul
 * worker est utilisé, y compris en local : le serveur `next dev` est partagé
 * et compile les routes à la demande, donc paralléliser les premiers
 * chargements sur un même serveur de développement rend les timeouts
 * instables (et n'apporte pas grand-chose : la suite est courte).
 *
 * Aucun secret n'est requis : les tests ne dépendent ni d'un compte ni de
 * données Firestore. En CI, une clé API Firebase factice (publique par
 * nature) suffit à démarrer l'application sans projet Firebase réel.
 */

const PORT = Number(process.env.E2E_PORT ?? 9005);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;
const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './e2e',
  // Le premier chargement compile la page en mode dev (jusqu'à ~2 min) et
  // plusieurs tests attendent des sections chargées depuis Firestore.
  timeout: 180_000,
  expect: {
    timeout: 20_000,
  },
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: 1,
  reporter: isCI
    ? [['list'], ['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    actionTimeout: 15_000,
    // `next dev` compile à la première visite : on laisse de la marge.
    navigationTimeout: 120_000,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'Mobile Chrome 390x844',
    },
  ],

  // Serveur de développement démarré automatiquement, en local comme en CI.
  // `reuseExistingServer` réutilise un serveur déjà présent sur le port 9005
  // (pratique en local) ; on ne démarre rien si une baseURL externe est
  // fournie via E2E_BASE_URL.
  ...(process.env.E2E_BASE_URL
    ? {}
    : {
        webServer: {
          command: 'npm run dev',
          url: baseURL,
          reuseExistingServer: true,
          timeout: 240_000,
        },
      }),
});
