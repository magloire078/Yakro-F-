import { test, expect, type Page } from '@playwright/test';

/**
 * Parcours client Yakro-Fê — E2E mobile (viewport 390×844).
 *
 * Règles de robustesse :
 *  - aucun test ne dépend du contenu réel de Firestore (restaurants, plats,
 *    commandes) : en CI, la base publique peut être vide ou inaccessible ;
 *  - en visiteur, le dock mobile et le panier ne sont pas rendus (ils
 *    exigent un profil connecté) : on teste le parcours réellement exposé ;
 *  - les attentes sur les éléments statiques utilisent des timeouts
 *    généreux car `next dev` compile les routes à la première visite.
 */

/** Le viewport de référence de la suite : mobile 390 × 844. */
const MOBILE_VIEWPORT = { width: 390, height: 844 };

/** Délai généreux pour la première peinture d'une route compilée à la volée. */
const FIRST_PAINT_TIMEOUT = 45_000;

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    scrollWidth,
    `débordement horizontal : scrollWidth=${scrollWidth} > clientWidth=${clientWidth} + 2`
  ).toBeLessThanOrEqual(clientWidth + 2);
}

test.describe('Parcours client Yakro-Fê (mobile)', () => {
  test('Accueil visiteur : marque, recherche et découverte sans héros marketing', async ({ page }) => {
    await page.goto('/');

    // Métadonnées + branding (le logo de l'en-tête mobile contient « Yakro »).
    await expect(page).toHaveTitle(/Yakro/i);
    const header = page.locator('header').first();
    await expect(header).toBeVisible({ timeout: FIRST_PAINT_TIMEOUT });
    await expect(header.getByRole('link', { name: /Yakro/i }).first()).toBeVisible({
      timeout: FIRST_PAINT_TIMEOUT,
    });

    // L'accueil est une page de découverte : la recherche et les deux
    // sections de contenu sont présentes (catégories + restaurants).
    await expect(page.getByPlaceholder(/Kedjenou, burger, pas cher/i)).toBeVisible({
      timeout: FIRST_PAINT_TIMEOUT,
    });
    await expect(page.getByRole('heading', { name: 'Explorer par catégories' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Ouverts près de toi/i })).toBeVisible();
    await expect(page.locator('#restaurants')).toBeVisible();

    // Les données Firestore peuvent être absentes (CI) : la section affiche
    // alors son état vide. Les deux cas prouvent que la structure de
    // découverte est rendue, sans jamais dépendre du contenu réel.
    const restaurantLinks = page
      .locator('#restaurants')
      .getByRole('link', { name: /Voir le restaurant/i });
    const emptyDiscoveryState = page
      .locator('#restaurants')
      .getByText(/Aucun restaurant ne correspond à votre recherche/i);
    await expect
      .poll(async () => (await restaurantLinks.count()) + (await emptyDiscoveryState.count()), {
        message:
          'la section de découverte doit afficher des restaurants publics ou son état vide',
        timeout: 30_000,
      })
      .toBeGreaterThan(0);

    // La présentation marketing a quitté « / » pour « /intro ».
    await expect(page.getByText(/L.Élite de Yakro/i)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /Savourez l.instant/i })).toHaveCount(0);

    // En visiteur, l'en-tête propose la connexion.
    await expect(page.getByRole('link', { name: 'Se connecter', exact: true })).toBeVisible();

    // Aucun débordement horizontal sur 390 px.
    await expectNoHorizontalOverflow(page);
  });

  test('Gate de connexion : le panier reste réservé aux comptes connectés', async ({ page }) => {
    await page.goto('/');

    const header = page.locator('header').first();
    const loginLink = header.getByRole('link', { name: 'Se connecter', exact: true });
    await expect(loginLink).toBeVisible({ timeout: FIRST_PAINT_TIMEOUT });
    await expect(loginLink).toHaveAttribute('href', '/login');

    // Dans cette version, le déclencheur de panier (en-tête et dock) n'est
    // rendu que pour un profil client connecté : en visiteur, aucun panier
    // n'est exposé, et donc aucune commande ne peut être tentée. Le CTA
    // « Se connecter pour commander » vit à l'intérieur du panier, réservé
    // aux comptes ; la porte réellement testable en E2E sans compte est ici.
    await expect(header.getByRole('button', { name: /Ouvrir le panier/i })).toHaveCount(0);
    await expect(page.getByText('Se connecter pour commander')).toHaveCount(0);

    // La connexion est bien la seule suite possible pour commander.
    // `next dev` compile /login à la première visite (parfois >45 s sur une
    // machine lente) : budget large pour la navigation puis pour le formulaire.
    await loginLink.click();
    await page.waitForURL(/\/login$/, { timeout: 120_000 });
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible({
      timeout: FIRST_PAINT_TIMEOUT,
    });
    await expect(page.getByLabel('Mot de passe', { exact: true })).toBeVisible();
  });

  test('Gate de connexion : /orders invite un visiteur à se connecter', async ({ page }) => {
    const response = await page.goto('/orders', { timeout: 180_000 });
    expect(response?.status()).toBe(200);

    const main = page.locator('main').first();
    await expect(
      main.getByText(/Veuillez vous connecter pour voir votre historique/i)
    ).toBeVisible({ timeout: FIRST_PAINT_TIMEOUT });

    const loginLink = main.getByRole('link', { name: 'Se connecter', exact: true });
    await expect(loginLink).toBeVisible();
    await expect(loginLink).toHaveAttribute('href', '/login');
  });

  test('Présentation marketing : /intro expose le hero « Savourez l’instant »', async ({ page }) => {
    const response = await page.goto('/intro', { timeout: 180_000 });
    expect(response?.status()).toBe(200);

    await expect(
      page.getByRole('heading', { level: 1, name: /Savourez\s*l.instant/i })
    ).toBeVisible({ timeout: FIRST_PAINT_TIMEOUT });
    await expect(page.getByRole('button', { name: /Démarrer l.aventure/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Une technologie/i })).toBeVisible();
  });

  test('Connexion : le formulaire email / mot de passe est accessible', async ({ page }) => {
    const response = await page.goto('/login', { timeout: 180_000 });
    expect(response?.status()).toBe(200);

    await expect(
      page.getByRole('heading', { level: 1, name: /Bienvenue dans/i })
    ).toBeVisible({ timeout: FIRST_PAINT_TIMEOUT });
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Mot de passe', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Se connecter', exact: true })
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('Page légale : /privacy répond 200 et affiche son titre', async ({ page }) => {
    const response = await page.goto('/privacy', { timeout: 180_000 });
    expect(response?.status()).toBe(200);

    await expect(page).toHaveTitle(/Yakro/i);
    await expect(
      page.getByRole('heading', { level: 1, name: /Politique de Confidentialité/i })
    ).toBeVisible({ timeout: FIRST_PAINT_TIMEOUT });
  });

  test('Page légale : /terms répond 200 et affiche son titre', async ({ page }) => {
    const response = await page.goto('/terms', { timeout: 180_000 });
    expect(response?.status()).toBe(200);

    await expect(page).toHaveTitle(/Yakro/i);
    await expect(
      page.getByRole('heading', { level: 1, name: /Conditions Générales d.Utilisation/i })
    ).toBeVisible({ timeout: FIRST_PAINT_TIMEOUT });
  });

  test('Navigation mobile : le menu latéral s’ouvre et se ferme depuis l’en-tête', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    await page.goto('/');

    const menuButton = page.getByRole('button', { name: 'Ouvrir le menu' });
    await expect(menuButton).toBeVisible({ timeout: FIRST_PAINT_TIMEOUT });
    await menuButton.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('link', { name: 'Accueil', exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Fermer le menu' })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
});
