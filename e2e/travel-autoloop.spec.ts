import { test, expect, type Page } from "@playwright/test";
import { getTravelData, yearBounds } from "../lib/content/travel";

const { countries } = getTravelData();
const [FIRST_YEAR, LAST_YEAR] = yearBounds(countries);

const MAP_WRAP = "#travel .travel-map-wrap";
const SCRUB = "#travel .scrub";
const YEAR = "#travel .scrub-year";

const year = (page: Page) =>
  page.locator(YEAR).textContent().then((text) => Number(text));

// Every year the loop lands on is only on screen for ~260ms, so sampling it
// with a poll can step right over one. Record each change as it happens.
const recordYears = (page: Page) =>
  page.evaluate((selector) => {
    const el = document.querySelector(selector)!;
    const seen = [Number(el.textContent)];
    (window as unknown as { __years: number[] }).__years = seen;
    new MutationObserver(() => seen.push(Number(el.textContent))).observe(el, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }, YEAR);

const slider = (page: Page) =>
  page.getByRole("slider", { name: /countries first visited/i });

const seenYears = (page: Page) =>
  page.evaluate(() => (window as unknown as { __years: number[] }).__years);

// Resolves once the year has held still for longer than one loop tick, so a
// tick already in flight when the loop was paused cannot be mistaken for it.
const settledYear = async (page: Page) => {
  await expect
    .poll(async () => {
      const before = await year(page);
      await page.waitForTimeout(400);
      return before === (await year(page));
    })
    .toBe(true);
  return year(page);
};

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

    await recordYears(page);
    await page.locator(MAP_WRAP).scrollIntoViewIfNeeded();
    await expect.poll(async () => (await seenYears(page)).length).toBeGreaterThan(2);

    // Wrapped to the first year, then kept running rather than stopping there.
    expect((await seenYears(page)).slice(0, 3)).toEqual([
      LAST_YEAR,
      FIRST_YEAR,
      FIRST_YEAR + 1,
    ]);
  });

  test("pauses once scrolled off screen and resumes once back in view", async ({
    page,
  }) => {
    await page.locator(MAP_WRAP).scrollIntoViewIfNeeded();
    await expect
      .poll(() => year(page), { timeout: 5000 })
      .not.toBe(LAST_YEAR);

    await page.evaluate(() => window.scrollTo(0, 0));
    const paused = await settledYear(page);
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

    const chosen = FIRST_YEAR + 5;
    await slider(page).fill(String(chosen));
    await expect(page.locator(YEAR)).toHaveText(String(chosen));
    await expect(page.getByRole("button", { name: /play/i })).toBeVisible();

    await page.waitForTimeout(600);
    expect(await year(page)).toBe(chosen);
  });

  test("Stop takes control and stays stopped when the map leaves and returns", async ({
    page,
  }) => {
    await page.locator(MAP_WRAP).scrollIntoViewIfNeeded();
    const stop = page.getByRole("button", { name: /stop/i });
    await expect(stop).toBeVisible();
    // dispatchEvent: a real click could scroll the map out of view first.
    await stop.dispatchEvent("click");
    await expect(page.getByRole("button", { name: /play/i })).toBeVisible();
    const stopped = await settledYear(page);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator(MAP_WRAP).scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    expect(await year(page)).toBe(stopped);
  });
});

test.describe("Travel map, controls on screen but map below the fold", () => {
  test.use({ viewport: { width: 390, height: 700 } });

  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    // Single column on a phone: the scrub panel sits just above the map. Size
    // the viewport to end right below the panel so only the controls fit.
    const scrubBottom = await page.locator(SCRUB).evaluate((el) => {
      el.scrollIntoView({ block: "start" });
      return el.getBoundingClientRect().bottom;
    });
    await page.setViewportSize({ width: 390, height: Math.ceil(scrubBottom) + 1 });
    await page
      .locator(SCRUB)
      .evaluate((el) => el.scrollIntoView({ block: "start" }));
    // Precondition: the scrub panel is on screen and the map wrap is not.
    expect(
      await page
        .locator(MAP_WRAP)
        .evaluate((el) => el.getBoundingClientRect().top >= window.innerHeight),
    ).toBe(true);
  });

  test("Play re-arms the loop, which still waits for the map to be in view", async ({
    page,
  }) => {
    const chosen = FIRST_YEAR + 5;
    await slider(page).fill(String(chosen));
    await expect(page.locator(YEAR)).toHaveText(String(chosen));
    await page.getByRole("button", { name: /play/i }).click();

    // The map is still below the fold, so the loop holds its place...
    await page.waitForTimeout(600);
    expect(await year(page)).toBe(chosen);

    // ...and picks up from there once the map scrolls into view.
    await recordYears(page);
    await page.locator(MAP_WRAP).scrollIntoViewIfNeeded();
    await expect.poll(async () => (await seenYears(page)).length).toBeGreaterThan(1);
    expect((await seenYears(page)).slice(0, 2)).toEqual([chosen, chosen + 1]);
    await expect(page.getByRole("button", { name: /stop/i })).toBeVisible();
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

  test("Play makes a single pass and stops at the last year", async ({
    page,
  }) => {
    // Retried: a fill that lands before hydration is reverted by React.
    await expect(async () => {
      await slider(page).fill(String(LAST_YEAR - 2));
      await expect(page.locator(YEAR)).toHaveText(String(LAST_YEAR - 2), {
        timeout: 500,
      });
    }).toPass();

    await recordYears(page);
    await page.getByRole("button", { name: /play/i }).click();
    await expect.poll(async () => (await seenYears(page)).length).toBeGreaterThan(2);
    await page.waitForTimeout(600);

    // No wrap back to the first year: the pass ends where the data does.
    expect(await seenYears(page)).toEqual([
      LAST_YEAR - 2,
      LAST_YEAR - 1,
      LAST_YEAR,
    ]);
    await expect(page.getByRole("button", { name: /play/i })).toBeVisible();
  });
});
