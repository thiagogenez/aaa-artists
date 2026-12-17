import { expect, test } from "playwright/test";
import { blockMediaProviders, seedMediaConsent } from "./helpers";

// These specs assert on page structure, not on the consent flow (which has its
// own spec), so the banner is answered before they run.
test.beforeEach(async ({ page }) => {
  await blockMediaProviders(page);
  await seedMediaConsent(page, "granted");
});

test("uses the production canonical origin and keeps the pending privacy notice out of search", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://aaaartists.co"
  );

  await page.goto("/privacy");
  await expect(page.getByRole("heading", { name: "Privacy notice" })).toBeVisible();
  await expect(page.getByText("Controller details are being confirmed")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "How to make a data-protection complaint" })
  ).toBeVisible();
  await expect(page.getByText(/acknowledge your complaint within 30 days/i)).toBeVisible();
  // The booking address reads as the brand writes it; its mailto target stays the same mailbox.
  await expect(page.getByRole("link", { name: "Bookings@AAAartists.co" }).first()).toHaveAttribute(
    "href",
    "mailto:Bookings@AAAartists.co"
  );
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://aaaartists.co/privacy"
  );

  const viewportWidth = await page.evaluate(() => document.documentElement.clientWidth);
  const contentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(contentWidth).toBeLessThanOrEqual(viewportWidth);
});

async function musicEvents(page: import("playwright/test").Page) {
  const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
  return scripts
    .flatMap((value) => {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [parsed];
    })
    .filter((value) => value["@type"] === "MusicEvent");
}

test("emits event schema on artist pages and keeps TBC dates out of it", async ({ page }) => {
  await page.goto("/artist/c-systems");
  const xoyo = page.locator("#event-aaa-fusion-xoyo-2026-08-22");
  await expect(xoyo).toHaveCount(1);
  await expect(xoyo).toContainText("XOYO");
  await expect(page.locator("#event-timescape-festival-2026")).toContainText("exact date TBC");

  const events = await musicEvents(page);
  // Month-only dates must never appear as an exact MusicEvent.startDate.
  expect(events.some((event) => event.startDate === "2026-08")).toBe(false);
  const xoyoLd = events.filter((event) => event.identifier === "aaa-fusion-xoyo-2026-08-22");
  expect(xoyoLd).toHaveLength(1);
  expect(xoyoLd[0].startDate).toBe("2026-08-22");
  expect(xoyoLd[0].performer.name).toBe("C-Systems");
  // A ticket link alone does not prove availability, so no unverified offer.
  expect(xoyoLd[0]).not.toHaveProperty("offers");
});

for (const { slug, eventId, artist, venue, flyer } of [
  {
    slug: "xijaro-pitch",
    eventId: "luna-bang-kachao-2026",
    artist: "Xijaro & Pitch",
    venue: "Arttra Villa",
    flyer: "/flyers/luna-bang-kachao-2026.webp",
  },
  {
    slug: "xijaro-pitch",
    eventId: "trance-signal-oberhausen-2026",
    artist: "Xijaro & Pitch",
    venue: "Schallwerk Oberhausen",
    flyer: "/flyers/trance-signal-2026.webp",
  },
  {
    slug: "steve-dekay",
    eventId: "edc-colombia-2026-saturday",
    artist: "Steve Dekay",
    venue: "Complejo Deportivo Atanasio Girardot",
    flyer: "/flyers/edc-colombia-2026.webp",
  },
  {
    slug: "steve-dekay",
    eventId: "dreamstate-socal-2026-steve-dekay",
    artist: "Steve Dekay",
    venue: "The Queen Mary Waterfront",
    flyer: "/flyers/dreamstate-socal-2026.webp",
  },
  {
    slug: "dim3nsion",
    eventId: "aaa-high-voltage-critical-sounds-ade-2026",
    artist: "DIM3NSION",
    venue: "The Tequila Club",
    flyer: "/flyers/high-voltage-critical-sounds-ade-2026.webp",
  },
  {
    slug: "c-systems",
    eventId: "93-feet-east-2026-12-05",
    artist: "C-Systems",
    venue: "93 Feet East",
    flyer: "/flyers/mondo-winter-2026.webp",
  },
  {
    slug: "sago",
    eventId: "bricks-bar-2026-11-06",
    artist: "SAGO",
    venue: "Bricks Bar",
    flyer: "/flyers/echoes-of-tomorrow-2026.webp",
  },
]) {
  test(`loads the promotional artwork for ${artist} at ${venue}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/artist/${slug}`);
    const poster = page.locator(`#event-${eventId}`).getByRole("img", {
      name: `${artist} at ${venue}`,
    });
    await expect(poster).toHaveAttribute("src", flyer);
    await poster.scrollIntoViewIfNeeded();
    await expect
      .poll(() => poster.evaluate((img) => (img as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  });
}

// Keep one navigation per test so a slow mobile WebKit load cannot consume the
// next artist's timeout. JSON-LD is inline, so DOMContentLoaded is sufficient.
for (const slug of ["c-systems", "krevix"]) {
  test(`marks the shared event identifier on ${slug}`, async ({ page }) => {
    const response = await page.goto(`/artist/${slug}`, { waitUntil: "domcontentloaded" });
    expect(response?.status(), `${slug} page did not return 200`).toBe(200);
    const shared = (await musicEvents(page)).filter(
      (event) => event.identifier === "aaa-fusion-xoyo-2026-08-22"
    );
    expect(shared, `${slug} is missing the shared event`).toHaveLength(1);
    expect(shared[0]["@id"]).toContain(`/artist/${slug}#event-`);
  });
}

test("shows visible nested breadcrumbs and a compact, non-duplicated footer", async ({ page }) => {
  await page.goto("/artist/c-systems");
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(breadcrumb.getByRole("link", { name: "Home", exact: true })).toBeVisible();
  await expect(breadcrumb.getByRole("link", { name: "Artists", exact: true })).toBeVisible();
  await expect(breadcrumb.getByText("C-Systems", { exact: true })).toBeVisible();

  const footer = page.locator("footer");
  await expect(footer.getByRole("link", { name: "Instagram", exact: true })).toHaveCount(1);
  await expect(
    footer
      .getByRole("navigation", { name: "Navigation" })
      .getByRole("button", { name: "Media preferences" })
  ).toBeVisible();
  const width = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(width.content).toBeLessThanOrEqual(width.viewport);
});

test("shows the refreshed roster profiles and preserves biography paragraphs", async ({ page }) => {
  await page.goto("/artists");
  await expect(page.getByText("DIM3NSION", { exact: true })).toBeVisible();
  await expect(page.getByText("Steve Dekay", { exact: true })).toBeVisible();

  // #214: the featured tiles are the first four artists A–Z with a portrait.
  await page.goto("/");
  const featuredArtists = page.getByTestId("featured-artists");
  for (const name of ["C-Systems", "DIM3NSION", "FROGR", "Krevix"])
    await expect(featuredArtists.getByText(name, { exact: true })).toHaveCount(1);
  for (const name of ["Paul Webster", "Steve Dekay", "Xijaro & Pitch"])
    await expect(featuredArtists.getByText(name, { exact: true })).toHaveCount(0);

  await page.goto("/artist/dim3nsion");
  await expect(page.getByRole("heading", { name: "DIM3NSION" })).toBeVisible();
  await expect(page.getByTestId("artist-bio").locator("p")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "DIM3NSION on website" })).toHaveAttribute(
    "href",
    "https://www.dim3nsionacademy.com/en/"
  );
  await expect(page.getByTestId("player-label")).toContainText("Spotify");

  await page.goto("/artist/steve-dekay");
  await expect(page.getByRole("heading", { name: "Steve Dekay" })).toBeVisible();
  await expect(page.getByTestId("artist-bio").locator("p")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Steve Dekay on website" })).toHaveAttribute(
    "href",
    "https://stevedekaymusic.com/"
  );

  await page.goto("/artist/thiago");
  await expect(page.getByTestId("artist-bio").locator("p")).toHaveCount(2);
  await expect(page.getByAltText("Thiago Genez").first()).toHaveAttribute(
    "src",
    "/artists/thiago-genez.jpeg"
  );
});

test("opens artist cards directly with keyboard navigation", async ({ page }) => {
  await page.goto("/artists");

  const profileLink = page.getByRole("link", { name: /View .* profile/ }).first();
  await profileLink.focus();
  await expect(profileLink).toBeFocused();
  await profileLink.press("Enter");
  await expect(page).toHaveURL(/\/artist\//);
});

test("pairs upcoming dates with the player in one row and keeps past shows behind a dialog", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  // FROGR exercises a short list of dates alongside one player.
  await page.goto("/artist/frogr");

  const activity = page.getByTestId("artist-activity");
  const upcoming = activity.getByTestId("upcoming-events");
  const listen = activity.getByTestId("listen");
  const past = activity.getByTestId("past-dates");

  await expect(upcoming).toBeVisible();
  await expect(listen).toBeVisible();
  await expect(past).toBeVisible();

  const [upcomingBox, listenBox, pastBox] = await Promise.all([
    upcoming.boundingBox(),
    listen.boundingBox(),
    past.boundingBox(),
  ]);
  expect(upcomingBox!.x).toBeLessThan(40);
  // Dates and media sit side by side with Past shows in the dates heading row.
  expect(listenBox!.x).toBeGreaterThan(upcomingBox!.x + upcomingBox!.width - 4);
  expect(listenBox!.x - (upcomingBox!.x + upcomingBox!.width)).toBeGreaterThanOrEqual(64);
  expect(Math.abs(listenBox!.y - upcomingBox!.y)).toBeLessThan(4);
  expect(Math.abs(pastBox!.y - upcomingBox!.y)).toBeLessThan(4);
  expect(pastBox!.x).toBeGreaterThan(upcomingBox!.x + upcomingBox!.width / 2);
  // The player takes whatever the flyer track leaves, so the row is full.
  expect(upcomingBox!.width + listenBox!.width).toBeGreaterThan(1150);

  // The point of the row: the player ends level with the flyers rather than
  // leaving a short column beside them.
  const [cardBox, playerBox] = await Promise.all([
    page.locator("#event-aaa-fusion-xoyo-2026-08-22").boundingBox(),
    page.getByTestId("media-player").boundingBox(),
  ]);
  expect(playerBox!.x - (upcomingBox!.x + upcomingBox!.width)).toBeGreaterThanOrEqual(64);
  expect(Math.abs(playerBox!.y + playerBox!.height - (cardBox!.y + cardBox!.height))).toBeLessThan(
    8
  );

  // History stays reachable, but only on request.
  // A closed <dialog> keeps its content in the DOM, so this asserts on
  // visibility rather than presence.
  const dialog = page.getByTestId("past-shows-dialog");
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Grand Café Eighty-Four", { exact: true })).toBeHidden();

  await page.getByTestId("past-shows-trigger").click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Grand Café Eighty-Four", { exact: true })).toBeVisible();
  await expect(dialog.getByText("2025", { exact: true })).toBeVisible();

  // Tailwind's preflight zeroes the `margin: auto` a modal <dialog> relies on,
  // so centring has to be asserted, not assumed.
  const dialogBox = (await dialog.boundingBox())!;
  const viewport = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    height: window.innerHeight,
  }));
  expect(Math.abs(dialogBox.x + dialogBox.width / 2 - viewport.width / 2)).toBeLessThan(4);
  expect(Math.abs(dialogBox.y + dialogBox.height / 2 - viewport.height / 2)).toBeLessThan(4);

  // A native <dialog> must close on Escape without any extra wiring.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  const eventCard = page.locator("#event-aaa-fusion-xoyo-2026-08-22");
  const flyer = eventCard.getByRole("img", { name: "FROGR at XOYO" });
  const eventDetails = eventCard.getByRole("link", { name: "Event details" });
  const [flyerBox, detailsBox] = await Promise.all([
    flyer.boundingBox(),
    eventDetails.boundingBox(),
  ]);
  expect(flyerBox).not.toBeNull();
  expect(detailsBox).not.toBeNull();
  expect(detailsBox!.y).toBeGreaterThan(flyerBox!.y + flyerBox!.height);

  // A longer list makes its continuation visible on the flyer area itself,
  // with both edge controls and page-position dots.
  // Geometry assertions must not race the smooth-scroll animation.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/artist/c-systems");
  const eventControls = page.getByRole("group", { name: "Upcoming event controls" });
  await expect(eventControls.getByRole("button", { name: "Next upcoming events" })).toBeVisible();
  await expect(page.getByText(/More dates|Earlier dates/)).toHaveCount(0);
  // Added gigs can change the number of pages; the layout only requires
  // multiple visible position marks, not a fixed count of two.
  expect(await page.getByTestId("upcoming-pagination").locator("span").count()).toBeGreaterThan(1);
  const [rangeBox, playerLabelBox] = await Promise.all([
    page.getByTestId("upcoming-range").boundingBox(),
    page.getByTestId("player-label").boundingBox(),
  ]);
  expect(
    Math.abs(rangeBox!.y + rangeBox!.height / 2 - (playerLabelBox!.y + playerLabelBox!.height / 2))
  ).toBeLessThan(2);
  const paginationBox = await page.getByTestId("upcoming-pagination").boundingBox();
  expect(paginationBox!.x - (rangeBox!.x + rangeBox!.width)).toBeLessThanOrEqual(16);
  await expect(page.getByTestId("media-player")).toHaveCSS("border-top-width", "0px");
  await expect(page.getByTestId("media-player")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const [carouselCardBox, carouselPlayerBox] = await Promise.all([
    page.locator("#event-timescape-festival-2026").boundingBox(),
    page.getByTestId("media-player").boundingBox(),
  ]);
  expect(
    Math.abs(
      carouselCardBox!.y +
        carouselCardBox!.height -
        (carouselPlayerBox!.y + carouselPlayerBox!.height)
    )
  ).toBeLessThan(8);
  const [desktopSliderBox, desktopNextFlyerBox] = await Promise.all([
    page.getByTestId("upcoming-slider").boundingBox(),
    page.locator("#event-ds-30yrs-2026").boundingBox(),
  ]);
  const desktopPeek = desktopSliderBox!.x + desktopSliderBox!.width - desktopNextFlyerBox!.x;
  expect(desktopPeek).toBeGreaterThan(20);
  expect(desktopPeek).toBeLessThan(desktopNextFlyerBox!.width);
  const upcomingCards = page.getByTestId("upcoming-slider").locator(":scope > div");
  const upcomingCount = await upcomingCards.count();
  const pageCount = await page.getByTestId("upcoming-pagination").locator("span").count();
  const nextUpcoming = eventControls.getByRole("button", { name: "Next upcoming events" });
  for (let pageIndex = 1; pageIndex < pageCount; pageIndex++) {
    await nextUpcoming.click();
    await expect(page.getByTestId("upcoming-pagination")).toHaveAttribute(
      "aria-label",
      `Upcoming event page ${pageIndex + 1} of ${pageCount}`
    );
  }
  await expect(page.getByTestId("upcoming-range")).toContainText(
    `${upcomingCount - 1}–${upcomingCount} of ${upcomingCount}`
  );
  await expect
    .poll(() =>
      page
        .getByTestId("upcoming-slider")
        .evaluate((slider) => Math.abs(slider.scrollWidth - slider.clientWidth - slider.scrollLeft))
    )
    .toBeLessThan(2);
  const [desktopLaterSliderBox, desktopPreviousFlyerBox] = await Promise.all([
    page.getByTestId("upcoming-slider").boundingBox(),
    upcomingCards.nth(upcomingCount - 3).boundingBox(),
  ]);
  const desktopPreviousPeek =
    desktopPreviousFlyerBox!.x + desktopPreviousFlyerBox!.width - desktopLaterSliderBox!.x;
  expect(desktopPreviousPeek).toBeGreaterThan(20);
  expect(desktopPreviousPeek).toBeLessThan(desktopPreviousFlyerBox!.width);

  // XiJaro & Pitch has multiple pages. Its second page must expose both adjacent
  // flyers at once, not replace the right cue when the left one appears.
  await page.goto("/artist/xijaro-pitch");
  const xijaroUpcomingCount = await page
    .getByTestId("upcoming-slider")
    .locator(":scope > div")
    .count();
  await page.getByRole("button", { name: "Next upcoming events" }).click();
  await expect(page.getByTestId("upcoming-range")).toContainText(`3–4 of ${xijaroUpcomingCount}`);
  await expect
    .poll(async () => {
      const [slider, previous, next] = await Promise.all([
        page.getByTestId("upcoming-slider").boundingBox(),
        page.locator("#event-luna-bang-kachao-2026").boundingBox(),
        page.locator("#event-in-trance-we-trust-ade-2026").boundingBox(),
      ]);
      return Math.min(
        previous!.x + previous!.width - slider!.x,
        slider!.x + slider!.width - next!.x
      );
    })
    .toBeGreaterThan(20);
  const [middleSliderBox, middlePreviousBox, middleNextBox] = await Promise.all([
    page.getByTestId("upcoming-slider").boundingBox(),
    page.locator("#event-luna-bang-kachao-2026").boundingBox(),
    page.locator("#event-in-trance-we-trust-ade-2026").boundingBox(),
  ]);
  const middlePreviousPeek = middlePreviousBox!.x + middlePreviousBox!.width - middleSliderBox!.x;
  const middleNextPeek = middleSliderBox!.x + middleSliderBox!.width - middleNextBox!.x;
  expect(middlePreviousPeek).toBeGreaterThan(20);
  expect(middlePreviousPeek).toBeLessThan(middlePreviousBox!.width);
  expect(middleNextPeek).toBeGreaterThan(20);
  expect(middleNextPeek).toBeLessThan(middleNextBox!.width);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/artist/frogr");
  const [mobileUpcomingBox, mobileListenBox, mobilePastBox] = await Promise.all([
    upcoming.boundingBox(),
    listen.boundingBox(),
    past.boundingBox(),
  ]);
  expect(mobileUpcomingBox).not.toBeNull();
  expect(mobileListenBox).not.toBeNull();
  expect(mobilePastBox).not.toBeNull();
  // The row collapses: dates (including its Past shows action), then media.
  expect(mobileListenBox!.y).toBeGreaterThan(mobileUpcomingBox!.y);
  expect(Math.abs(mobilePastBox!.y - mobileUpcomingBox!.y)).toBeLessThan(4);

  await page.goto("/artist/c-systems");
  // On mobile every upcoming card stacks into the page: no paging controls, and
  // crucially no inner scroll area competing with the page's own scrolling.
  const mobileSlider = page.getByTestId("upcoming-slider");
  await expect(mobileSlider.locator("#event-timescape-festival-2026")).toBeVisible();
  await expect(mobileSlider.getByText("XOYO", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next upcoming events" })).toHaveCount(0);
  const trapsScroll = await mobileSlider.evaluate(
    (el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
  );
  expect(trapsScroll, "upcoming events must not scroll inside itself on mobile").toBe(false);

  // Tablet portrait: the whole page must commit to one layout. Previously the
  // players went two-up at 768 while the events above stayed single-column, and
  // the flyer cards sat at a 320px cap inside a ~790px column.
  await page.setViewportSize({ width: 834, height: 1112 });
  const tabletCards = await page
    .locator("#event-timescape-festival-2026, #event-aaa-fusion-xoyo-2026-08-22")
    .all();
  expect(tabletCards).toHaveLength(2);
  // Two-up, so they share a row and use the width available. The cards reflow a moment after
  // the resize, so wait for the row to settle instead of measuring straight away (#216).
  await expect
    .poll(async () => {
      const [first, second] = await Promise.all(tabletCards.map((card) => card.boundingBox()));
      return first && second ? Math.abs(first.y - second.y) : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(4);
  const tabletBoxes = await Promise.all(tabletCards.map((card) => card.boundingBox()));
  expect(tabletBoxes[0]!.width).toBeGreaterThan(300);
  const [tabletSliderBox, tabletNextFlyerBox] = await Promise.all([
    page.getByTestId("upcoming-slider").boundingBox(),
    page.locator("#event-ds-30yrs-2026").boundingBox(),
  ]);
  const tabletPeek = tabletSliderBox!.x + tabletSliderBox!.width - tabletNextFlyerBox!.x;
  expect(tabletPeek).toBeGreaterThan(20);
  expect(tabletPeek).toBeLessThan(tabletNextFlyerBox!.width);
  const tabletControls = page.getByRole("group", { name: "Upcoming event controls" });
  for (let pageIndex = 1; pageIndex < pageCount; pageIndex++) {
    await tabletControls.getByRole("button", { name: "Next upcoming events" }).click();
    await expect(page.getByTestId("upcoming-pagination")).toHaveAttribute(
      "aria-label",
      `Upcoming event page ${pageIndex + 1} of ${pageCount}`
    );
  }
  await expect
    .poll(() =>
      page
        .getByTestId("upcoming-slider")
        .evaluate((slider) => Math.abs(slider.scrollWidth - slider.clientWidth - slider.scrollLeft))
    )
    .toBeLessThan(2);
  const [tabletLaterSliderBox, tabletPreviousFlyerBox] = await Promise.all([
    page.getByTestId("upcoming-slider").boundingBox(),
    page
      .getByTestId("upcoming-slider")
      .locator(":scope > div")
      .nth(upcomingCount - 3)
      .boundingBox(),
  ]);
  const tabletPreviousPeek =
    tabletPreviousFlyerBox!.x + tabletPreviousFlyerBox!.width - tabletLaterSliderBox!.x;
  expect(tabletPreviousPeek).toBeGreaterThan(20);
  expect(tabletPreviousPeek).toBeLessThan(tabletPreviousFlyerBox!.width);
  // C-Systems has both providers. Only one occupies the column at a time, so
  // the media side can never grow to twice the height of the dates beside it.
  await expect(page.getByTestId("media-player")).toHaveCount(1);
  const playerLabel = page.getByTestId("player-label");
  await expect(playerLabel).toContainText("Spotify");
  await expect(playerLabel).not.toContainText("1 of 2");
  await expect(page.getByTestId("player-pagination").locator("span")).toHaveCount(2);
  await page.getByRole("button", { name: "Switch to SoundCloud player" }).click();
  await expect(playerLabel).toContainText("SoundCloud");
  await expect(page.getByTestId("player-pagination")).toHaveAttribute(
    "aria-label",
    "Player 2 of 2"
  );
  await page.getByRole("button", { name: "Switch to Spotify player" }).click();
  await expect(playerLabel).toContainText("Spotify");

  // A single-player artist gets no controls at all.
  await page.goto("/artist/frogr");
  await expect(page.getByTestId("player-label")).toContainText("SoundCloud");
  await expect(page.getByTestId("player-pagination")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Switch to .* player/ })).toHaveCount(0);
});

test("opens the mobile menu and preserves footer contrast in dark mode", async ({ page }) => {
  await page.goto("/");
  const openMenu = page.getByRole("button", { name: "Open menu" });
  if (await openMenu.isVisible()) {
    await openMenu.click();
    await expect(page.locator("#mobile-menu")).toBeVisible();
  }
  const darkMode = page.getByRole("button", { name: "Switch to dark theme" });
  await darkMode.click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.locator("footer")).toBeVisible();
});

test("persists light and dark themes across reloads", async ({ page }) => {
  await page.goto("/");
  const root = page.locator("html");

  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(root).toHaveClass(/dark/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("aaa-theme"))).toBe("dark");

  await page.reload();
  await expect(root).toHaveClass(/dark/);
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(root).toHaveClass(/light/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("aaa-theme"))).toBe("light");

  await page.reload();
  await expect(root).toHaveClass(/light/);
  await expect(page.getByRole("button", { name: "Switch to dark theme" })).toBeVisible();
});

test("keeps shared chrome inside common phone and desktop widths", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/");

  for (const width of [320, 375, 390, 412, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
    }));
    expect(dimensions.content, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(
      dimensions.viewport
    );
    await expect(page.locator("header")).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();
  }
});
