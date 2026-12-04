import { test, expect, type Page } from "@playwright/test";
import { getTravelData, yearBounds } from "../lib/content/travel";

const { countries } = getTravelData();
const [, LAST_YEAR] = yearBounds(countries);

const REEL = "#travel .travel-reel";
// One mouse-wheel notch in Chrome. The final year has to survive more than one
// of these on a pinned stage, or a wheel user scrolls straight past it.
const WHEEL_NOTCH = 100;
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
];

interface ReelSample {
  scrollY: number;
  year: number;
  pinned: boolean;
  yearVisible: boolean;
}

const sample = (page: Page) =>
  page.evaluate((): ReelSample => {
    const stage = document.querySelector("#travel .travel-reel-stage")!;
    const yearEl = document.querySelector("#travel .scrub-year")!;
    const box = yearEl.getBoundingClientRect();
    return {
      scrollY: window.scrollY,
      year: Number(yearEl.textContent),
      pinned: Math.abs(stage.getBoundingClientRect().top) < 2,
      yearVisible: box.bottom > 0 && box.top < window.innerHeight,
    };
  });

/** scrollY once it has held still for a few frames, so a smooth-scroll animation has landed. */
const settledScrollY = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((done) => {
        let last = window.scrollY;
        let still = 0;
        const tick = () => {
          still = window.scrollY === last ? still + 1 : 0;
          last = window.scrollY;
          if (still >= 3) done(last);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );

/** One wheel notch, then wait for the scroll to land and React to paint the year. */
async function wheelNotch(page: Page, before: number) {
  await page.mouse.wheel(0, WHEEL_NOTCH);
  await expect.poll(() => settledScrollY(page)).toBeGreaterThan(before);
}

for (const viewport of VIEWPORTS) {
  test.describe(`Travel reel end at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test("holds the final year on the pinned stage for more than one wheel notch", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto("/");
      const start = await page
        .locator(REEL)
        .evaluate((el) => window.scrollY + el.getBoundingClientRect().top);
      await page.evaluate((y) => window.scrollTo(0, y), start);
      await page.mouse.move(viewport.width / 2, viewport.height / 2);

      const finalYearNotches: ReelSample[] = [];
      let current = await sample(page);
      while (current.pinned) {
        await wheelNotch(page, current.scrollY);
        current = await sample(page);
        if (current.pinned && current.year === LAST_YEAR) finalYearNotches.push(current);
      }

      expect(finalYearNotches.length).toBeGreaterThanOrEqual(2);
      expect(finalYearNotches.every((s) => s.yearVisible)).toBe(true);
    });
  });
}
