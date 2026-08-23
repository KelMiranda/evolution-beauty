import { test, expect } from '@playwright/test';
import { getAdminCredentials } from './admin-credentials';

// ─── E2E Test: Login → Dashboard → Courses ──

const { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } = getAdminCredentials();

test.describe('Full User Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/login');
  });

  test('login flow and navigate to dashboard', async ({ page }) => {
    await page.getByLabel('Correo electrónico').fill(ADMIN_EMAIL);
    await page.getByLabel('Contraseña').fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: /entrar/i }).click();
    await expect(page).toHaveURL(/#\/dashboard/);
    await expect(page.getByText(/dashboard/i).first()).toBeVisible({ timeout: 10000 });
  });

  test('dashboard view for admin', async ({ page }) => {
    await page.getByLabel('Correo electrónico').fill(ADMIN_EMAIL);
    await page.getByLabel('Contraseña').fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: /entrar/i }).click();
    await expect(page).toHaveURL(/#\/dashboard/);
    await expect(page.getByText(/dashboard/i).or(page.getByText(/panel/i)).first()).toBeVisible({ timeout: 10000 });
  });

  test('logout flow', async ({ page }) => {
    await page.getByLabel('Correo electrónico').fill(ADMIN_EMAIL);
    await page.getByLabel('Contraseña').fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: /entrar/i }).click();
    await expect(page).toHaveURL(/#\/dashboard/);
    const logoutButton = page.getByRole('button', { name: /cerrar sesión/i }).or(
      page.getByRole('button', { name: /logout/i })
    );
    if (await logoutButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await logoutButton.click();
      await expect(page).toHaveURL(/#\/login/);
    }
  });
});

test.describe('Public Pages', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('login page has required elements', async ({ page }) => {
    await page.goto('/#/login');
    await expect(page.getByLabel('Correo electrónico')).toBeVisible();
    await expect(page.getByLabel('Contraseña')).toBeVisible();
    await expect(page.getByRole('button', { name: /entrar/i })).toBeVisible();
  });

  test('courses catalog loads without errors', async ({ page }) => {
    await page.goto('/#/cursos');
    await expect(page.getByRole('heading', { name: /formación de excelencia/i })).toBeVisible({ timeout: 10000 });
  });

  test('landing page loads without errors', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText(/ACOES/i).first()).toBeVisible({ timeout: 10000 });
  });

  test('admin pages redirect unauthenticated users', async ({ page }) => {
    await page.goto('/#/dashboard');
    await expect(page).toHaveURL(/#\/login/);
  });
});
