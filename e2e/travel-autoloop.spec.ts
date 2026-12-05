import { test, expect, type Page } from "@playwright/test";
import { getTravelData, yearBounds } from "../lib/content/travel";

const { countries } = getTravelData();
const [FIRST_YEAR, LAST_YEAR] = yearBounds(countries);

const MAP_WRAP = "#travel .travel-map-wrap";
const YEAR = "#travel .scrub-year";

const year = (page: Page) =>
  page.locator(YEAR).textContent().then((text) => Number(text));

test.describe("Travel map, auto-looping", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
  });

  test("does not pin the section while scrolling past it", async ({
    page,
  }) => {
    await page.locator(MAP_WRAP).scrollIntoViewIfNeeded();
    await expect(page.locator(MAP_WRAP)).toHaveCSS("position", "static");

    const before = await page
      .locator(MAP_WRAP)
      .evaluate((el) => el.getBoundingClientRect().top);
    await page.evaluate(() => window.scrollBy(0, 400));
    await page.waitForTimeout(150);
    const after = await page
      .locator(MAP_WRAP)
      .evaluate((el) => el.getBoundingClientRect().top);

    // Ordinary scrolling: the wrap moves with the page instead of holding in place.
    expect(after).toBeLessThan(before - 300);
  });

  test("plays on its own once in view, and wraps past the last year", async ({
    page,
  }) => {
    // The default year is the last one, so the very first auto-play tick
    // has to wrap around to the first rather than stop.
    expect(await year(page)).toBe(LAST_YEAR);

    await page.locator(MAP_WRAP).scrollIntoViewIfNeeded();
    await expect.poll(() => year(page), { timeout: 5000 }).toBe(FIRST_YEAR);
    // And the loop keeps running rather than stopping at the wrap.
    await expect
      .poll(() => year(page), { timeout: 5000 })
      .toBeGreaterThan(FIRST_YEAR);
  });

  test("pauses once scrolled off screen and resumes once back in view", async ({
    page,
  }) => {
    await page.locator(MAP_WRAP).scrollIntoViewIfNeeded();
    await expect
      .poll(() => year(page), { timeout: 5000 })
      .not.toBe(LAST_YEAR);

    await page.evaluate(() => window.scrollTo(0, 0));
    const paused = await year(page);
    await page.waitForTimeout(600);
    // Off screen: the year the loop landed on holds still.
    expect(await year(page)).toBe(paused);

    await page.locator(MAP_WRAP).scrollIntoViewIfNeeded();
    await expect
      .poll(() => year(page), { timeout: 5000 })
      .not.toBe(paused);
  });

  test("touching the slider takes control and stops the loop", async ({
    page,
  }) => {
    await page.locator(MAP_WRAP).scrollIntoViewIfNeeded();
    await expect(page.getByRole("button", { name: /stop/i })).toBeVisible();

    const slider = page.getByRole("slider", {
      name: /countries first visited/i,
    });
    const chosen = FIRST_YEAR + 5;
    await slider.fill(String(chosen));
    await expect(page.locator(YEAR)).toHaveText(String(chosen));
    await expect(page.getByRole("button", { name: /play/i })).toBeVisible();

    await page.waitForTimeout(600);
    expect(await year(page)).toBe(chosen);
  });
});

test.describe("Travel map with reduced motion", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
  });

  test("does not auto-play", async ({ page }) => {
    await page.locator(MAP_WRAP).scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);

    expect(await year(page)).toBe(LAST_YEAR);
    await expect(page.getByRole("button", { name: /play/i })).toBeVisible();
  });
});
