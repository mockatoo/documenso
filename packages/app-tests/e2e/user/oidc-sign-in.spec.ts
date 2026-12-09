import { prisma } from '@documenso/prisma';
import { expect, type Page, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const MOCKATOO_WELL_KNOWN_PREFIX = 'https://app.mockatoo.globalunderdog.com/';
const APP_ORIGIN = new URL(process.env.NEXT_PUBLIC_WEBAPP_URL || 'http://localhost:3000').origin;

const isMockatooConfigured = process.env.NEXT_PRIVATE_OIDC_WELL_KNOWN?.startsWith(MOCKATOO_WELL_KNOWN_PREFIX);

const getTaggedEmail = (tag: string): string => {
  const email = process.env.MOCKATOO_TEST_EMAIL;

  if (!email) {
    throw new Error('MOCKATOO_TEST_EMAIL is required');
  }

  const [localPart, domain] = email.split('@');

  if (!localPart || !domain) {
    throw new Error('MOCKATOO_TEST_EMAIL must be a valid email address');
  }

  return `${localPart}+${tag}@${domain}`;
};

const signInWithMockatoo = async (page: Page, email: string): Promise<void> => {
  await page.goto('/signin');
  await page.getByRole('button', { name: 'Mockatoo', exact: true }).click();
  await expect(page).toHaveURL(/https:\/\/app\.mockatoo\.globalunderdog\.com\/login(?:\?|$)/);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(process.env.MOCKATOO_TEST_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Log in with password', exact: true }).click();
  await page.getByRole('button', { name: 'Authorize', exact: true }).click();
};

test('[USER] OIDC sign-in reaches the Mockatoo login page', async ({ page }: { page: Page }) => {
  test.skip(!isMockatooConfigured, 'Mockatoo OIDC is not configured');

  await page.goto('/signin');
  await page.getByRole('button', { name: 'Mockatoo', exact: true }).click();

  await expect(page).toHaveURL(/https:\/\/app\.mockatoo\.globalunderdog\.com\/login(?:\?|$)/);
});

test('[USER] can sign in with OIDC (Mockatoo)', async ({ page }: { page: Page }) => {
  test.skip(!isMockatooConfigured, 'Mockatoo OIDC is not configured');
  test.skip(!process.env.MOCKATOO_TEST_EMAIL, 'MOCKATOO_TEST_EMAIL is not configured');
  test.skip(!process.env.MOCKATOO_TEST_PASSWORD, 'MOCKATOO_TEST_PASSWORD is not configured');

  const email = getTaggedEmail(`documenso-${Date.now()}`);

  await signInWithMockatoo(page, email);

  await page.waitForURL(
    (url) =>
      url.origin === APP_ORIGIN &&
      !url.pathname.startsWith('/api/auth/callback') &&
      !url.pathname.startsWith('/signin'),
  );

  const user = await prisma.user.findUnique({
    where: {
      email,
    },
    include: {
      accounts: {
        where: {
          provider: 'oidc',
        },
      },
    },
  });

  expect(user).toMatchObject({
    email,
    accounts: [
      {
        provider: 'oidc',
      },
    ],
  });
});

test('[USER] OIDC sign-in rejects an unverified email', async ({ page }: { page: Page }) => {
  test.skip(!isMockatooConfigured, 'Mockatoo OIDC is not configured');
  test.skip(!process.env.MOCKATOO_TEST_EMAIL, 'MOCKATOO_TEST_EMAIL is not configured');
  test.skip(!process.env.MOCKATOO_TEST_PASSWORD, 'MOCKATOO_TEST_PASSWORD is not configured');

  const email = getTaggedEmail(`documenso-${Date.now()}.unverified`);

  await signInWithMockatoo(page, email);

  await page.waitForURL((url) => url.origin === APP_ORIGIN && url.pathname === '/api/auth/callback/oidc');
  await expect(page.locator('body')).toContainText('UNVERIFIED_EMAIL');

  const user = await prisma.user.findUnique({
    where: {
      email,
    },
  });

  expect(user).toBeNull();
});
