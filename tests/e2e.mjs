import { chromium } from 'playwright-core';

const BASE_URL = 'http://127.0.0.1:4173';
const VIEWPORTS = [320, 360, 375, 390, 412, 768, 1024, 1280, 1440, 1920];

async function run() {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const errors = [];
  const context = await browser.newContext();
  const page = await context.newPage();

  page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`));

  // 1. Test Homepage & all 10 viewports for horizontal overflow & search visibility
  for (const width of VIEWPORTS) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    // Skip splash if visible
    const enterBtn = page.locator('button:has-text("Enter")');
    if (await enterBtn.isVisible().catch(() => false)) {
      await enterBtn.click();
      await page.waitForTimeout(700);
    }

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));

    if (overflow.scrollWidth > overflow.innerWidth) {
      throw new Error(`Horizontal overflow at ${width}px: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`);
    }

    const searchVisible = await page.locator('input[aria-label="Search bouquets and hampers"]').first().isVisible();
    if (!searchVisible) {
      throw new Error(`Search bar not visible at ${width}px`);
    }
    console.log(`PASS viewport ${width}px: no overflow (${overflow.scrollWidth}/${overflow.innerWidth}), search visible`);
  }

  // 2. Test Women's Hampers vs Men's Hampers route
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE_URL}/collection/womens-hampers`, { waitUntil: 'networkidle' });
  const womensHeading = await page.locator('h1').textContent();
  if (!womensHeading || !womensHeading.toLowerCase().includes('women')) {
    throw new Error(`Expected Women's Hampers heading, got: ${womensHeading}`);
  }
  console.log(`PASS /collection/womens-hampers heading: ${womensHeading.trim()}`);

  await page.goto(`${BASE_URL}/collection/mens-hampers`, { waitUntil: 'networkidle' });
  const mensHeading = await page.locator('h1').textContent();
  if (!mensHeading || mensHeading.toLowerCase().includes('women') || !mensHeading.toLowerCase().includes('men')) {
    throw new Error(`Expected Men's Hampers heading, got: ${mensHeading}`);
  }
  console.log(`PASS /collection/mens-hampers heading: ${mensHeading.trim()}`);

  // 3. Test Shop search & Load More / filters
  await page.goto(`${BASE_URL}/shop`, { waitUntil: 'networkidle' });
  const shopSearch = page.locator('input[aria-label="Search bouquets and hampers"]').first();
  await shopSearch.fill('Cadbury');
  await page.waitForTimeout(300);
  console.log('PASS /shop search input interactive');

  // 4. Test 404 NotFound route
  await page.goto(`${BASE_URL}/this-route-does-not-exist`, { waitUntil: 'networkidle' });
  const notFoundText = await page.locator('h1').textContent();
  if (!notFoundText?.includes('Page Not Found')) {
    throw new Error(`Expected 404 Page Not Found, got: ${notFoundText}`);
  }
  console.log('PASS 404 route renders NotFound page');

  if (errors.length > 0) {
    throw new Error(`Runtime page errors detected:\n${errors.join('\n')}`);
  }

  await browser.close();
  console.log('ALL PLAYWRIGHT E2E & VIEWPORT CHECKS PASSED');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

