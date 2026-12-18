// Site-wide width sweep (#211): every exported page, 320 to 1920 px in 10 px steps, on one
// navigation per page. The booking form's steps and states have their own sweep in
// contact.spec.ts. Consent stays unanswered, so no third-party embed loads.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "playwright/test";
import { summarise, sweepPage } from "./widthSweep";

const artistPages = readdirSync(join("data", "artists"))
  .filter((file) => /^\d+-.+\.yml$/.test(file))
  .map((file) => file.replace(/^\d+-/, "").replace(/\.yml$/, ""));

const ROUTES = [
  "/",
  "/artists",
  "/about",
  "/privacy",
  "/contact",
  "/this-route-does-not-exist",
  ...artistPages.map((slug) => `/artist/${slug}`),
];

// Intentional horizontal scrollers: their cards run past the section edge on purpose and the
// visitor swipes or uses the controls to reach them.
const SCROLLERS = [
  // Artist page: upcoming gigs page sideways; the next flyer peeks in as the cue to swipe.
  '[data-testid="upcoming-slider"]',
];

test.use({ contextOptions: { reducedMotion: "reduce" } });

for (const route of ROUTES) {
  test(`${route} stays inside every width from 320 to 1920 px`, async ({ page }, info) => {
    // Chromium and phone WebKit (Safari's text metrics); the tablet project adds nothing, since
    // the sweep sets every width itself. 161 widths take longer than one test's default.
    test.skip(info.project.name === "tablet-webkit", "Covered by the other two projects.");
    test.setTimeout(180_000);
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    const problems = await sweepPage(page, route, SCROLLERS);
    expect(problems, `Width sweep found problems:\n${summarise(problems).join("\n")}`).toEqual([]);
  });
}
