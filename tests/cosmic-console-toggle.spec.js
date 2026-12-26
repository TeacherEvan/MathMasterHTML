import { test, expect } from '@playwright/test';

test.describe('Cosmic Console - URL override and settings toggle', () => {
  test('default state has cosmic-console off', async ({ page }) => {
    await page.goto('/src/pages/index.html');
    await expect(page.locator('body')).not.toHaveClass(/cosmic-console/);
  });

  test('URL override ?cosmic=on enables cosmic-console', async ({ page }) => {
    await page.goto('/src/pages/index.html?cosmic=on');
    await expect(page.locator('body')).toHaveClass(/cosmic-console/);
    const signalColor = await page.evaluate(() =>
      getComputedStyle(document.body).getPropertyValue("--cosmic-signal")
    );
    // The Star Wars skin layer owns the token value; assert against its source
    // instead of a hardcoded hex that drifts on every theme pass.
    const tokenSource = await page.evaluate(async () => {
      const response = await fetch("/src/styles/css/star-wars.theme.tokens.css");
      return response.text();
    });
    const tokenMatch = /--cosmic-signal:\s*([^;]+);/.exec(tokenSource);
    expect(tokenMatch).not.toBeNull();
    const normalise = (value) => value.trim().replace(/\s+/g, " ").toLowerCase();
    expect(normalise(signalColor)).toBe(normalise(tokenMatch[1]));
  });

  test('URL override ?cosmic=off disables cosmic-console', async ({ page }) => {
    await page.goto('/src/pages/index.html?cosmic=off');
    await expect(page.locator('body')).not.toHaveClass(/cosmic-console/);
  });

  test('Settings dialog toggle enables cosmic-console', async ({ page }) => {
    await page.goto('/src/pages/index.html');
    await page.click('#welcome-settings-button');
    await expect(page.locator('#welcome-settings-cosmic-console')).toBeVisible();
    await page.click('#welcome-settings-cosmic-console');
    await expect(page.locator('body')).toHaveClass(/cosmic-console/);
  });

  test('Settings dialog toggle disables cosmic-console', async ({ page }) => {
    await page.goto('/src/pages/index.html?cosmic=on');
    await page.click('#welcome-settings-button');
    await page.uncheck('#welcome-settings-cosmic-console');
    await expect(page.locator('body')).not.toHaveClass(/cosmic-console/);
  });

  test('answer feedback overlay renders above cosmic-console aurora layer', async ({ page }) => {
    await page.goto('/src/pages/game.html?level=beginner&cosmic=on&preload=off');
    await expect(page.locator('body')).toHaveClass(/cosmic-console/);

    await page.evaluate(() => {
      document.body.classList.add('feedback-glow');
    });
    await expect
      .poll(() =>
        page.evaluate(() => {
          const overlay = document.getElementById('answer-feedback-overlay');
          const cs = overlay ? getComputedStyle(overlay) : null;
          const bodyAfter = getComputedStyle(document.body, '::after');
          return {
            opacity: cs?.opacity,
            zIndex: cs?.zIndex,
            backgroundImage: cs?.backgroundImage,
            bodyAfterZIndex: bodyAfter.zIndex,
          };
        }),
      )
      .toEqual({
        opacity: '1',
        zIndex: '9998',
        backgroundImage: expect.stringContaining('0, 255, 160'),
        bodyAfterZIndex: '1',
      });

    await page.evaluate(() => {
      document.body.classList.remove('feedback-glow');
      document.body.classList.add('incorrect-flash');
    });
    await expect
      .poll(() =>
        page.evaluate(() => {
          const overlay = document.getElementById('answer-feedback-overlay');
          const cs = overlay ? getComputedStyle(overlay) : null;
          return {
            opacity: cs?.opacity,
            zIndex: cs?.zIndex,
            backgroundImage: cs?.backgroundImage,
          };
        }),
      )
      .toEqual({
        opacity: '1',
        zIndex: '9998',
        backgroundImage: expect.stringContaining('255, 68, 68'),
      });
  });
});