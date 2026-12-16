// Booking Concierge (#107). Scenarios ported from the approved prototype's verify.mjs
// (.impeccable/prototypes/booking-concierge), stages included (#212).
import { expect, test, type Locator, type Page } from "playwright/test";
import { summarise, sweepWidths } from "./widthSweep";

// The site scrolls smoothly; on Linux WebKit a click could land while the page still moved and
// be lost. These tests are about the form, so they run with reduced motion.
test.use({ contextOptions: { reducedMotion: "reduce" } });

const DRAFT_KEY = "aaa-booking-draft-v2";

const FICTIONAL_NATIONAL_NUMBERS = [
  { country: "Guernsey", digits: "074740" },
  { country: "Jersey", digits: "015340" },
  { country: "Åland Islands", digits: "018012" },
  { country: "Germany", digits: "030012" },
  { country: "Australia", digits: "020123" },
] as const;

async function openContact(page: Page, path = "/contact") {
  const response = await page.goto(path, { waitUntil: "domcontentloaded" });
  expect(response?.status(), `${path} did not return 200`).toBe(200);
  // The form mounts after hydration because its draft lives in localStorage.
  await expect(page.locator("form.work-area")).toBeVisible({ timeout: 15_000 });
}

const rosterNames = (page: Page) =>
  page.locator(".roster-row:has(.artist-portrait) .artist-copy strong").allInnerTexts();

const artistBox = (page: Page, name: string) =>
  page.getByRole("list", { name: "Artists" }).getByRole("checkbox", { name, exact: true });

const planRows = (page: Page) => page.locator(".stage-artists > li h4").allInnerTexts();

const planRow = (page: Page, name: string) =>
  page.locator(".stage-artists > li").filter({ has: page.getByRole("heading", { name }) });

async function chooseArtists(page: Page, count: number) {
  const names = (await rosterNames(page)).slice(0, count);
  for (const name of names) await artistBox(page, name).check();
  return names;
}

async function toEvent(page: Page) {
  await page.getByRole("button", { name: "Continue to event" }).click();
  await expect(page.getByRole("heading", { name: "Tell us about the event" })).toBeVisible();
}

async function toContact(page: Page) {
  await page.getByRole("button", { name: "Next: budget" }).click();
  await page.getByRole("button", { name: "Next: contact" }).click();
  await expect(page.getByRole("heading", { name: "Who should we contact?" })).toBeVisible();
}

async function setDetails(page: Page, name: string) {
  await page.getByRole("button", { name: `Set details for ${name}`, exact: true }).click();
  return page.locator(".set-details");
}

const stageCard = (page: Page, id: number) => page.locator(`[data-venue-stage="${id}"]`);

const stageRows = (page: Page, id: number) =>
  stageCard(page, id).locator(".stage-artists > li h4").allInnerTexts();

const stageRow = (page: Page, id: number, name: string) =>
  stageCard(page, id)
    .locator(".stage-artists > li")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });

/** Opens Set details for one row on one stage and sets its start and length. */
async function setTimeOn(page: Page, id: number, name: string, start: string, length: string) {
  const row = stageRow(page, id, name);
  await row.getByRole("button", { name: `Set details for ${name}`, exact: true }).click();
  await row.getByLabel("Estimated start").fill(start);
  await row.getByLabel("Set length").selectOption(length);
  await row.getByRole("button", { name: `Done with ${name}` }).click();
}

async function addToStage(page: Page, id: number, name: string) {
  await stageCard(page, id).locator(".stage-add-artist").selectOption({ label: name });
  await stageCard(page, id)
    .getByRole("button", { name: /^Add the chosen artist/ })
    .click();
}

async function makeB2b(page: Page, names: string[]) {
  await page.getByRole("button", { name: `Make a B2B with ${names[0]}`, exact: true }).click();
  for (const name of names.slice(1))
    await page.getByRole("checkbox", { name: `Select ${name} for the B2B` }).check();
  await page.getByRole("button", { name: "Make B2B", exact: true }).click();
}

/** Waits for the Turnstile token only when the build renders a widget. Hermetic CI builds use
 *  the literal test-site-key, which renders none; the marker is fixed at build time. */
async function waitForTurnstileToken(page: Page) {
  if (await page.locator('form[data-turnstile="widget"]').count()) {
    await expect(page.locator('input[name="cf-turnstile-response"]')).not.toHaveValue("", {
      timeout: 15_000,
    });
  }
}

async function selectPhoneCountry(page: Page, field: Locator, country: string) {
  const selector = field.locator(".iti__selected-country");
  await selector.click();
  await page.locator(".iti__search-input:visible").fill(country);
  const filteredCountries = page.locator(".iti__country:visible");
  await expect(filteredCountries).toHaveCount(1);
  await expect(filteredCountries.first()).toContainText(country);
  await filteredCountries.first().click();
  await expect(selector).toHaveAttribute("aria-expanded", "false");
}

async function expectEveryTypedDigitPreserved(input: Locator, digits: string) {
  await input.fill("");
  await input.focus();
  let typedDigits = "";
  for (const digit of digits) {
    typedDigits += digit;
    await input.press(digit);
    await expect.poll(async () => (await input.inputValue()).replace(/\D/g, "")).toBe(typedDigits);
  }
  for (let index = 0; index < 2; index += 1) {
    typedDigits = typedDigits.slice(0, -1);
    await input.press("Backspace");
    await expect.poll(async () => (await input.inputValue()).replace(/\D/g, "")).toBe(typedDigits);
  }
}

test.describe("booking concierge: artists", () => {
  test("starts from an artist link and follows the browser history", async ({ page }) => {
    await openContact(page);
    const [first] = await rosterNames(page);
    await openContact(page, `/contact?artist=${encodeURIComponent(first)}`);
    await expect(artistBox(page, first)).toBeChecked();
    // On a phone the first visit shows only "Artists · 1 of 5", so look past visibility.
    await expect(page.locator('button[aria-label="Budget, step 3 of 5"]')).toBeDisabled();

    await toEvent(page);
    expect(new URL(page.url()).hash).toBe("#event");
    await page.goBack();
    await expect(
      page.getByRole("heading", { name: "Which artists would you like to book?" })
    ).toBeVisible();
    await expect(artistBox(page, first)).toBeChecked();
    await page.goForward();
    await expect(page.getByRole("heading", { name: "Tell us about the event" })).toBeVisible();
  });

  test("shows Continue only with a choice and undoes a removal", async ({ page }) => {
    await openContact(page);
    const continueButton = page.getByRole("button", { name: "Continue to event" });
    await expect(continueButton).toHaveCount(0);
    const [first] = await chooseArtists(page, 1);
    await expect(continueButton).toBeVisible();
    // Step 01 only chooses: no preference fields yet.
    await expect(page.locator("form.work-area select, form.work-area textarea")).toHaveCount(0);

    await artistBox(page, first).uncheck();
    await expect(page.getByText(`${first} removed`)).toBeVisible();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(artistBox(page, first)).toBeChecked();
  });

  test("counts recommendations up to the 12-request limit", async ({ page }) => {
    await openContact(page);
    const names = await rosterNames(page);
    for (const name of names) await artistBox(page, name).check();
    await page.getByRole("checkbox", { name: "Ask AAA for recommendations" }).check();

    const more = page.getByRole("button", { name: "One more recommendation" });
    const fewer = page.getByRole("button", { name: "One fewer recommendation" });
    const count = page.locator(".recommend-count output");
    await expect(fewer).toBeDisabled();
    while (names.length + Number(await count.textContent()) < 12) await more.click();
    await expect(more).toBeDisabled();
    await expect(page.getByText("You can include up to 12 requests in one quote.")).toBeVisible();

    const full = await count.textContent();
    await fewer.click();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(count).toHaveText(full ?? "");
    await page.getByRole("checkbox", { name: "Ask AAA for recommendations" }).uncheck();
    await expect(count).toHaveCount(0);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(count).toHaveText(full ?? "", { timeout: 1_000 });
  });

  test("toggles roster rows from the keyboard and ignores unknown artist links", async ({
    page,
  }) => {
    await openContact(page, "/contact?artist=Unknown#review");
    await expect(
      page.getByRole("heading", { name: "Which artists would you like to book?" })
    ).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Artists" }).getByRole("checkbox", { checked: true })
    ).toHaveCount(0);
    const [first] = await rosterNames(page);
    await artistBox(page, first).focus();
    await page.keyboard.press("Space");
    await expect(artistBox(page, first)).toBeChecked();
    const recommend = page.getByRole("checkbox", { name: "Ask AAA for recommendations" });
    await recommend.focus();
    await page.keyboard.press("Space");
    await expect(recommend).toBeChecked();
    await expect(recommend).toBeFocused();
  });

  test("keeps Continue on screen and the focused row clear of the sticky bars", async ({
    page,
  }) => {
    await openContact(page);
    await chooseArtists(page, 2);
    const recommend = page.getByRole("checkbox", { name: "Ask AAA for recommendations" });
    // Reach the row with Tab, as a keyboard user does, so the browser scrolls it into view.
    const names = await rosterNames(page);
    await artistBox(page, names[names.length - 1]).focus();
    await page.keyboard.press("Tab");
    await expect(recommend).toBeFocused();
    await page.keyboard.press("Space");
    await expect(recommend).toBeChecked();
    const viewport = page.viewportSize() ?? { width: 0, height: 0 };
    // The site scrolls smoothly, so measure once the focus scroll has settled.
    const clearance = () =>
      page.evaluate(() => {
        const box = (element: Element | null) => element?.getBoundingClientRect();
        const choice = box(document.querySelector("#recommendation"));
        const banner = box(document.querySelector("header"));
        const dock = box(document.querySelector(".quote-continue"));
        if (!choice || !banner || !dock) return "missing";
        if (choice.top < Math.max(0, banner.bottom) - 1) return "under the site header";
        if (choice.bottom > dock.top + 1) return "under the Continue bar";
        return "clear";
      });
    await expect.poll(clearance).toBe("clear");

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    const next = await page.getByRole("button", { name: "Continue to event" }).boundingBox();
    expect(
      next !== null && next.y >= 0 && next.y + next.height <= viewport.height,
      "Continue off screen"
    ).toBe(true);
  });
});

test.describe("booking concierge: event", () => {
  test("lays out date, details and set time in aligned panels", async ({ page }) => {
    await openContact(page);
    await chooseArtists(page, 1);
    await toEvent(page);

    const panels = await page
      .locator(".event-panel")
      .evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().toJSON() as DOMRect)
      );
    expect(panels).toHaveLength(3);
    for (let index = 1; index < panels.length; index += 1) {
      expect(Math.abs(panels[index].x - panels[0].x)).toBeLessThan(1);
      expect(Math.abs(panels[index].width - panels[0].width)).toBeLessThan(1);
      expect(panels[index].y).toBeGreaterThan(panels[index - 1].y + panels[index - 1].height);
    }

    // D3: three empty native fields; empty means not confirmed yet.
    for (const id of ["event-date", "event-start", "event-end"])
      await expect(page.locator(`#${id}`)).toHaveValue("");
    // L2: Country comes before City because the city list depends on it.
    const labels = await page.locator(".event-fields .field-label").allInnerTexts();
    expect(labels.indexOf("Country")).toBeLessThan(labels.indexOf("City"));
    await expect(page.locator(".about-lead")).toHaveText(
      "Share what you know and leave the rest blank."
    );
    await expect(page.locator("#stage-panel-title")).toHaveText("Set time");
    await page
      .locator(".field", { hasText: "Event type" })
      .locator("select")
      .selectOption("Festival");
    await expect(page.locator("#stage-panel-title")).toHaveText("Stages");
    await expect(page.locator("#stage-layout-title")).toHaveText("One stage");
  });

  test("loads city suggestions for the chosen country and accepts free text", async ({ page }) => {
    await openContact(page);
    await chooseArtists(page, 1);
    await toEvent(page);
    const city = page.getByPlaceholder(/Start typing a city|Choose a country first/);
    await expect(city).toBeDisabled();
    const country = page.getByPlaceholder("Start typing a country…");
    await country.fill("Brazil");
    await country.press("Enter");
    await expect(city).toBeEnabled();
    await city.fill("Sao Paulo");
    await expect(
      page.getByRole("option", { name: "Sao Paulo", exact: true }).first()
    ).toBeVisible();
    await city.fill("My small town");
    await expect(city).toHaveValue("My small town");

    // A new country clears the city and sets the currency.
    await country.fill("United Kingdom");
    await country.press("Enter");
    await expect(city).toHaveValue("");
    await page.getByRole("button", { name: "Next: budget" }).click();
    await expect(page.getByRole("combobox", { name: "Currency" })).toHaveValue("GBP");
  });

  test("keeps Set details, tempo and summaries in step", async ({ page }) => {
    await openContact(page);
    const [first] = await chooseArtists(page, 1);
    await toEvent(page);

    const details = await setDetails(page, first);
    await details.getByLabel("Estimated start").fill("22:00");
    await details.getByLabel("Set length").selectOption("60");
    await expect(details.locator(".set-ends")).toHaveText("ends 23:00");
    await details.getByLabel("Role").selectOption("Headline");
    await details.getByLabel("Tempo").selectOption("custom");
    await details.getByLabel("BPM from").selectOption("130");
    await details.getByLabel("BPM to").selectOption("140");
    // B3: the upper list starts at the lower bound, and a higher lower bound clears it.
    const upper = await details.getByLabel("BPM to").locator("option").allInnerTexts();
    expect(Math.min(...upper.slice(1).map(Number))).toBe(130);
    await details.getByLabel("BPM from").selectOption("145");
    await expect(details.getByLabel("BPM to")).toHaveValue("");
    await details.getByLabel("BPM to").selectOption("150");
    await page.getByRole("button", { name: `Done with ${first}` }).click();
    await expect(page.locator(".set-details")).toHaveCount(0);
    await expect(planRow(page, first).locator("[data-set-summary]")).toHaveText(
      "22:00–23:00 · Headline · 145–150 BPM"
    );
  });

  test("makes, splits and suggests B2B acts", async ({ page }) => {
    await openContact(page);
    const [a, b] = await chooseArtists(page, 2);
    await toEvent(page);
    await expect(page.locator(".b2b-check")).toHaveCount(0);

    // P2: the merge icon opens selection with that artist ticked; Make B2B needs two.
    await page.getByRole("button", { name: `Make a B2B with ${a}`, exact: true }).click();
    await expect(page.getByRole("checkbox", { name: `Select ${a} for the B2B` })).toBeChecked();
    await expect(page.getByRole("button", { name: "Make B2B", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.locator(".b2b-check")).toHaveCount(0);

    await makeB2b(page, [a, b]);
    await expect.poll(() => planRows(page)).toEqual([`${a} b2b ${b}`]);
    await page.getByRole("button", { name: `Split ${a} b2b ${b} into separate sets` }).click();
    await expect.poll(() => planRows(page)).toEqual([a, b]);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(() => planRows(page)).toEqual([`${a} b2b ${b}`]);
    await page.getByRole("button", { name: `Split ${a} b2b ${b} into separate sets` }).click();

    // Back-to-back sets are fine; overlapping ones are flagged with a B2B shortcut.
    let details = await setDetails(page, a);
    await details.getByLabel("Estimated start").fill("22:00");
    await details.getByLabel("Set length").selectOption("60");
    details = await setDetails(page, b);
    await details.getByLabel("Set length").selectOption("60");
    await details.getByLabel("Estimated start").fill("23:00");
    const warnings = page.locator(".stage-warnings [data-timing-kind]");
    await expect(warnings).toHaveCount(0);
    await details.getByLabel("Estimated start").fill("22:30");
    await expect(warnings.first()).toContainText(`${a} and ${b} overlap by 30 minutes.`);
    await page.getByRole("button", { name: "Make it a B2B" }).click();
    await expect.poll(() => planRows(page)).toEqual([`${a} b2b ${b}`]);
    await expect(warnings).toHaveCount(0);
  });

  test("keeps a B2B name on one line wherever the row has room", async ({ page }) => {
    test.skip(test.info().project.name !== "desktop-chromium", "Resizes one browser");
    await openContact(page);
    const names = await chooseArtists(page, 2);
    await toEvent(page);
    await makeB2b(page, names);
    const heading = page.locator(".stage-artists > li h4").first();
    for (const width of [600, 820, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const lines = await heading.evaluate((element) => {
        const style = getComputedStyle(element);
        return element.getBoundingClientRect().height / Number.parseFloat(style.lineHeight);
      });
      expect(Math.round(lines), `B2B name wraps at ${width}px`).toBe(1);
    }
  });

  test("opens one Set details at a time and shows recommendation notes", async ({ page }) => {
    await openContact(page, "/contact?artist=C-Systems");
    await page.getByRole("checkbox", { name: "Ask AAA for recommendations" }).check();
    await toEvent(page);

    const cs = await setDetails(page, "C-Systems");
    await cs.getByLabel("Estimated start").fill("22:00");
    await cs.getByLabel("Role").selectOption("Headline");
    await cs.getByLabel("Tempo").selectOption("driving");
    await expect(planRow(page, "C-Systems").locator("[data-set-summary]")).toHaveText(
      "from 22:00 · Headline · Driving · 128–134"
    );
    const help = await setDetails(page, "Artist recommendation");
    await expect(page.locator(".set-details")).toHaveCount(1);
    await expect(planRow(page, "C-Systems").locator(".set-details")).toHaveCount(0);
    await help
      .getByLabel("What sound do you have in mind?")
      .fill("Melodic trance for the opening set");
    await help.getByLabel("Tempo").selectOption("custom");
    await help.getByLabel("BPM from").selectOption("150");
    expect(await help.getByLabel("BPM to").locator("option").allInnerTexts()).not.toContain("145");
    await help.getByLabel("BPM to").selectOption("160");
    await help.getByLabel("BPM from").selectOption("165");
    await expect(help.getByLabel("BPM to")).toHaveValue("");
    await help.getByLabel("BPM from").selectOption("140");
    await help.getByLabel("BPM to").selectOption("150");
    await expect(planRow(page, "Artist recommendation").locator("[data-set-summary]")).toHaveText(
      "140–150 BPM · “Melodic trance for the opening set”"
    );
  });

  test("grows a B2B, lets recommendations join, and splits with each time kept", async ({
    page,
  }) => {
    await openContact(page);
    for (const name of ["C-Systems", "Thiago Genez", "Mr B", "SAGO"])
      await artistBox(page, name).check();
    await page.getByRole("checkbox", { name: "Ask AAA for recommendations" }).check();
    await toEvent(page);

    await makeB2b(page, ["C-Systems", "Thiago Genez"]);
    const duo = "C-Systems b2b Thiago Genez";
    const details = await setDetails(page, duo);
    await details.getByLabel("Estimated start").fill("22:00");
    await details.getByLabel("Set length").selectOption("150");
    await expect(planRow(page, duo)).toContainText("–00:30");

    await makeB2b(page, [duo, "Mr B"]);
    const trio = `${duo} b2b Mr B`;
    await expect(planRow(page, trio)).toContainText("–00:30");
    // Q41: a recommendation can join a B2B as well.
    await page.getByRole("button", { name: `Make a B2B with ${trio}`, exact: true }).click();
    await expect(
      page.getByRole("checkbox", { name: "Select Artist recommendation for the B2B" })
    ).toHaveCount(1);
    await expect(page.getByRole("checkbox", { name: `Select ${trio} for the B2B` })).toBeChecked();
    await page.getByRole("checkbox", { name: "Select SAGO for the B2B" }).check();
    await page.getByRole("button", { name: "Make B2B", exact: true }).click();
    const four = `${trio} b2b SAGO`;
    await expect.poll(() => planRows(page)).toEqual([four, "Artist recommendation"]);

    await page.getByRole("button", { name: `Split ${four} into separate sets` }).click();
    await expect
      .poll(async () => (await planRows(page)).slice(0, 4))
      .toEqual(["C-Systems", "Thiago Genez", "Mr B", "SAGO"]);
    await expect(planRow(page, "SAGO")).toContainText("–00:30");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(() => planRows(page)).toEqual([four, "Artist recommendation"]);
  });

  test("pairs two recommendations and leaves nobody to join on a single act", async ({ page }) => {
    await openContact(page);
    await page.getByRole("checkbox", { name: "Ask AAA for recommendations" }).check();
    await page.getByRole("button", { name: "One more recommendation" }).click();
    await toEvent(page);
    await makeB2b(page, ["Recommendation 1", "Recommendation 2"]);
    await expect.poll(() => planRows(page)).toEqual(["Recommendation 1 b2b Recommendation 2"]);
    await expect(page.getByRole("button", { name: /^Make a B2B with/ })).toHaveCount(0);
  });

  test("flags sets outside the event hours, after midnight included", async ({ page }) => {
    await openContact(page);
    for (const name of ["C-Systems", "Thiago Genez"]) await artistBox(page, name).check();
    await toEvent(page);
    await page.locator("#event-start").fill("22:00");
    await page.locator("#event-end").fill("02:00");
    const setTime = async (name: string, start: string, length: string) => {
      const details = await setDetails(page, name);
      await details.getByLabel("Estimated start").fill(start);
      await details.getByLabel("Set length").selectOption(length);
      await page.getByRole("button", { name: `Done with ${name}` }).click();
    };
    const warnings = page.locator(".stage-warnings [data-timing-kind]");
    await setTime("C-Systems", "23:00", "120");
    await expect(warnings).toHaveCount(0);
    await setTime("Thiago Genez", "01:30", "90");
    await expect(warnings).toContainText(
      "Thiago Genez plays outside the event hours (22:00–02:00)."
    );
    await setTime("Thiago Genez", "21:00", "60");
    await expect(warnings.filter({ hasText: "Outside event hours" })).toHaveCount(1);
  });

  test("labels the rest of the bill as non-AAA artists", async ({ page }) => {
    await openContact(page);
    await chooseArtists(page, 1);
    await toEvent(page);
    await expect(page.getByLabel("Non-AAA artists on the bill")).toHaveAttribute(
      "placeholder",
      "Names of other acts playing, if known"
    );
  });

  test("gives every booking field one 44 px height (#215)", async ({ page }) => {
    await openContact(page);
    await chooseArtists(page, 1);
    await toEvent(page);
    await setDetails(page, (await planRows(page))[0]);
    const heights = async () =>
      page
        .locator(
          ".work-area :is(input:not([type=checkbox]):not([type=hidden]):not([name=website]), select)"
        )
        .evaluateAll((fields) =>
          fields
            .filter((field) => (field as HTMLElement).offsetParent)
            .map(
              (field) =>
                `${field.id || field.getAttribute("aria-label") || field.tagName}: ${Math.round(field.getBoundingClientRect().height)}`
            )
        );
    const eventFields = await heights();
    expect(eventFields.length).toBeGreaterThan(8);
    for (const field of eventFields) expect(field).toMatch(/: 44$/);
    await toContact(page);
    const contactFields = await heights();
    expect(contactFields.length).toBeGreaterThan(3);
    for (const field of contactFields) expect(field).toMatch(/: 44$/);
  });
});

// #212: several stages. Ported from the prototype's stage-plan scenarios in verify.mjs.
test.describe("booking concierge: stages", () => {
  test("adds stages only when every stage has an artist, and blocks an empty one", async ({
    page,
  }) => {
    await openContact(page, "/contact?artist=C-Systems");
    await page.getByRole("checkbox", { name: "Ask AAA for recommendations" }).check();
    await toEvent(page);
    const title = page.locator("#stage-layout-title");
    const add = page.getByRole("button", { name: "Add stage", exact: true });
    await expect(title).toHaveText("Your artists share one stage");
    await expect(page.locator("[data-venue-stage]")).toHaveCount(1);

    await add.click();
    await expect(title).toHaveText("Where will each artist play?");
    await expect(stageCard(page, 2).getByLabel(/Stage name/)).toBeFocused();
    expect(await stageRows(page, 2)).toEqual([]);
    await expect(stageCard(page, 2)).toContainText("No AAA artist on this stage");
    await expect(add).toBeDisabled();
    await expect(page.locator("#add-stage-hint")).toHaveText(
      "Give every stage an AAA artist to add another."
    );

    // An empty stage is the Event step's only blocking error.
    await page.getByRole("button", { name: "Next: budget" }).click();
    expect(new URL(page.url()).hash).toBe("#event");
    const picker = stageCard(page, 2).locator(".stage-add-artist");
    await expect(picker).toHaveAttribute("aria-invalid", "true");
    await expect(picker).toBeFocused();

    await addToStage(page, 2, "C-Systems");
    expect(await stageRows(page, 2)).toEqual(["C-Systems"]);
    await expect(add).toBeEnabled();
    await expect(page.locator("#add-stage-hint")).toHaveCount(0);
    await page.getByRole("button", { name: "Next: budget" }).click();
    await expect(page.getByRole("heading", { name: "Set the total budget" })).toBeVisible();
  });

  test("names stages, removes one with Undo, and keeps every artist on a stage", async ({
    page,
  }) => {
    await openContact(page);
    for (const name of ["C-Systems", "Thiago Genez"]) await artistBox(page, name).check();
    await toEvent(page);
    await setTimeOn(page, 1, "Thiago Genez", "23:00", "60");
    await page.getByRole("button", { name: "Add stage", exact: true }).click();
    await stageCard(page, 1)
      .getByLabel(/Stage name/)
      .fill("Main stage");
    await stageCard(page, 1)
      .getByLabel(/People expected/)
      .selectOption("1,000-3,000");
    await stageCard(page, 2)
      .getByLabel(/Stage name/)
      .fill("Psy tent");
    await stageRow(page, 1, "Thiago Genez")
      .getByRole("button", { name: "Move Thiago Genez to Psy tent" })
      .click();
    expect(await stageRows(page, 1)).toEqual(["C-Systems"]);
    expect(await stageRows(page, 2)).toEqual(["Thiago Genez"]);
    await expect(stageRow(page, 2, "Thiago Genez").locator("[data-set-summary]")).toContainText(
      "23:00–00:00"
    );

    // Removing a stage moves its artists to the first stage with their set details.
    await stageCard(page, 2).getByRole("button", { name: "Remove Psy tent" }).click();
    await expect(page.locator("[data-venue-stage]")).toHaveCount(1);
    expect(await stageRows(page, 1)).toEqual(["C-Systems", "Thiago Genez"]);
    await expect(stageRow(page, 1, "Thiago Genez").locator("[data-set-summary]")).toContainText(
      "23:00–00:00"
    );
    await expect(page.locator("#stage-layout-title")).toHaveText("Your artists share one stage");
    const undo = page.locator(".removed-stage").getByRole("button", { name: "Undo" });
    await expect(page.locator(".removed-stage")).toContainText("Psy tent removed.");
    await expect(undo).toBeFocused();
    await undo.click();
    expect(await stageRows(page, 2)).toEqual(["Thiago Genez"]);
    await expect(stageCard(page, 2).getByLabel(/Stage name/)).toHaveValue("Psy tent");

    // A stage added after a removal takes a new label instead of reusing an old one.
    await stageCard(page, 2).getByRole("button", { name: "Remove Psy tent" }).click();
    await page.getByRole("button", { name: "Add stage", exact: true }).click();
    await expect(page.locator('[data-venue-stage="3"] .stage-card-title')).toHaveText("Stage 3");
  });

  test("adds a formed B2B whole, and its members solo, to any stage", async ({ page }) => {
    await openContact(page);
    for (const name of ["C-Systems", "Thiago Genez", "Mr B"]) await artistBox(page, name).check();
    await toEvent(page);
    await makeB2b(page, ["C-Systems", "Thiago Genez"]);
    const duo = "C-Systems b2b Thiago Genez";
    await page.getByRole("button", { name: "Add stage", exact: true }).click();
    const select = stageCard(page, 2).locator(".stage-add-artist");
    await expect(select.locator('optgroup[label="B2Bs"] option')).toHaveText([duo]);
    await expect(select.locator('optgroup[label="Artists"] option')).toHaveText([
      "C-Systems",
      "Thiago Genez",
      "Mr B",
    ]);
    await addToStage(page, 2, duo);
    expect(await stageRows(page, 2)).toEqual([duo]);
    // A B2B that clashes with itself across stages gets one notice, not one per member.
    await setTimeOn(page, 1, duo, "22:00", "60");
    await setTimeOn(page, 2, duo, "22:00", "60");
    const clashes = page.locator('.stage-warnings [data-timing-kind="artist-overlap"]');
    await expect(clashes).toHaveText([
      `Overlapping sets ${duo}’s sets on Stage 1 and Stage 2 overlap by 60 minutes.`,
    ]);

    // C-Systems can also play solo on the stage where the duo plays; times decide clashes.
    await addToStage(page, 2, "C-Systems");
    expect(await stageRows(page, 2)).toEqual([duo, "C-Systems"]);
    await setTimeOn(page, 2, "C-Systems", "22:30", "60");
    await expect(clashes).toContainText([
      "Overlapping sets C-Systems’s two sets on Stage 2 overlap by 30 minutes.",
    ]);
    await setTimeOn(page, 2, "C-Systems", "23:00", "60");
    await expect(clashes.filter({ hasText: "two sets" })).toHaveCount(0);
    // An artist never plays B2B with themselves: the duo and C-Systems cannot join, so neither
    // row on Stage 2 offers a B2B.
    await expect(stageCard(page, 2).getByRole("button", { name: /^Make a B2B with/ })).toHaveCount(
      0
    );

    // Every member still plays elsewhere, so the B2B leaves Stage 2 whole without a Split.
    await stageRow(page, 2, duo)
      .getByRole("button", { name: `Remove ${duo} from this stage` })
      .click();
    expect(await stageRows(page, 2)).toEqual(["C-Systems"]);
    expect(await stageRows(page, 1)).toEqual([duo, "Mr B"]);
  });

  test("moves a B2B as one and opens a menu when there are several stages", async ({ page }) => {
    await openContact(page);
    for (const name of ["C-Systems", "Thiago Genez", "Mr B"]) await artistBox(page, name).check();
    await toEvent(page);
    await makeB2b(page, ["C-Systems", "Thiago Genez"]);
    const duo = "C-Systems b2b Thiago Genez";
    await setTimeOn(page, 1, duo, "22:00", "150");
    const add = page.getByRole("button", { name: "Add stage", exact: true });
    await add.click();
    await addToStage(page, 2, "Mr B");
    await add.click();
    await stageCard(page, 3)
      .getByLabel(/Stage name/)
      .fill("Terrace");

    // Three stages: the move icon opens a menu of the stages the act is not on.
    const move = stageRow(page, 1, duo).getByRole("button", {
      name: `Move ${duo} to another stage`,
    });
    await move.click();
    await expect(page.locator(".move-menu button")).toHaveText([
      "Move to Stage 2",
      "Move to Terrace",
    ]);
    // The open menu can cover rows below it: Escape or a tap elsewhere closes it.
    await page.keyboard.press("Escape");
    await expect(page.locator(".move-menu")).toHaveCount(0);
    await expect(move).toBeFocused();
    await move.click();
    await page.locator("#stage-layout-title").click();
    await expect(page.locator(".move-menu")).toHaveCount(0);
    await move.click();
    await page.locator(".move-menu").getByRole("button", { name: "Move to Terrace" }).click();
    expect(await stageRows(page, 3)).toEqual([duo]);
    await expect(stageRow(page, 3, duo).locator("[data-set-summary]")).toContainText("22:00–00:30");
    // Mr B stays on Stage 1, and still plays Stage 2 as well.
    expect(await stageRows(page, 1)).toEqual(["Mr B"]);
    expect(await stageRows(page, 2)).toEqual(["Mr B"]);
  });

  test("plays one artist on two stages and flags clashes between their sets", async ({ page }) => {
    await openContact(page, "/contact?artist=C-Systems");
    await page.getByRole("checkbox", { name: "Ask AAA for recommendations" }).check();
    await toEvent(page);
    await page.getByRole("button", { name: "Add stage", exact: true }).click();
    await stageCard(page, 1)
      .getByLabel(/Stage name/)
      .fill("Main stage");
    await stageCard(page, 2)
      .getByLabel(/Stage name/)
      .fill("Psy room");
    await addToStage(page, 2, "C-Systems");
    expect(await stageRows(page, 1)).toEqual(["C-Systems", "Artist recommendation"]);
    expect(await stageRows(page, 2)).toEqual(["C-Systems"]);

    const warnings = page.locator(".stage-warnings [data-timing-kind]");
    await setTimeOn(page, 1, "C-Systems", "22:00", "60");
    await setTimeOn(page, 2, "C-Systems", "22:15", "60");
    await expect(warnings).toHaveText([
      "Overlapping sets C-Systems’s sets on Main stage and Psy room overlap by 45 minutes.",
    ]);
    // One artist's own clash carries the same-night note, as in the prototype.
    await expect(page.locator(".stage-warnings small")).toHaveText(
      "Based on sets taking place on the same night."
    );
    await setTimeOn(page, 2, "C-Systems", "23:00", "60");
    await expect(warnings).toContainText([
      "C-Systems finishes on Main stage just as the set on Psy room starts.",
    ]);
    await setTimeOn(page, 2, "C-Systems", "23:15", "60");
    await expect(warnings).toContainText([
      "C-Systems has 15 minutes between Main stage and Psy room.",
    ]);
    await setTimeOn(page, 2, "C-Systems", "23:30", "60");
    await expect(warnings).toHaveCount(0);

    // An artist's only stage cannot be removed; an extra one can.
    await expect(
      stageRow(page, 1, "Artist recommendation").getByRole("button", {
        name: /^Remove .* from this stage/,
      })
    ).toHaveCount(0);
    await stageRow(page, 2, "C-Systems")
      .getByRole("button", { name: "Remove C-Systems from this stage" })
      .click();
    expect(await stageRows(page, 2)).toEqual([]);
    await expect(stageCard(page, 2).locator(".stage-add-artist")).toBeFocused();
  });

  test("reviews and sends the stage plan", async ({ page }) => {
    let body: Record<string, unknown> | undefined;
    await page.route("**/api/enquiries", async (route) => {
      body = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
    });
    await openContact(page, "/contact?artist=C-Systems");
    await artistBox(page, "Krevix").check();
    await toEvent(page);
    await page.getByRole("button", { name: "Add stage", exact: true }).click();
    await stageCard(page, 1)
      .getByLabel(/Stage name/)
      .fill("Main stage");
    await stageCard(page, 1)
      .getByLabel(/People expected/)
      .selectOption("1,000-3,000");
    await stageCard(page, 2)
      .getByLabel(/Stage name/)
      .fill("Psy");
    await stageCard(page, 2)
      .getByLabel(/People expected/)
      .selectOption("100-300");
    await stageRow(page, 1, "Krevix").getByRole("button", { name: "Move Krevix to Psy" }).click();
    await addToStage(page, 2, "C-Systems");
    await setTimeOn(page, 1, "C-Systems", "22:00", "60");
    await setTimeOn(page, 2, "Krevix", "23:30", "90");
    await toContact(page);
    await page.locator("#contact-name").fill("Jane Booker");
    await page.locator('input[name="email"]').fill("jane@example.com");
    await page.getByRole("button", { name: "Review enquiry" }).click();

    const review = page.locator(".review-stack");
    await expect(review).toContainText(
      /Stages\s*Main stage \(1,000–3,000 people\) · Psy \(100–300 people\)/
    );
    const lineup = page.locator(".review-lineup li");
    await expect(lineup.filter({ hasText: "C-Systems" })).toContainText("2 sets");
    await expect(lineup.filter({ hasText: "C-Systems" })).toContainText(
      "Main stage · Est. 22:00–23:00"
    );
    await expect(lineup.filter({ hasText: "C-Systems" })).toContainText("Psy · Time TBC");
    await expect(lineup.filter({ hasText: "Krevix" })).toContainText(
      "Psy · Est. 23:30–01:00 (+1 day)"
    );
    await expect(page.getByRole("button", { name: "Edit stages and set times" })).toBeVisible();

    await waitForTurnstileToken(page);
    await page.getByRole("button", { name: "Send enquiry", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Enquiry sent" })).toBeVisible({
      timeout: 15_000,
    });
    expect(body).toMatchObject({
      stages: [
        { name: "Main stage", capacity: "1,000-3,000" },
        { name: "Psy", capacity: "100-300" },
      ],
      bookings: [
        { artist: "C-Systems", stage: 1, startTime: "22:00", durationMinutes: "60" },
        { artist: "C-Systems", stage: 2, startTime: "" },
        { artist: "Krevix", stage: 2, startTime: "23:30", durationMinutes: "90" },
      ],
      capacity: "",
    });
  });

  test("opens a draft saved before stages existed", async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      const set = {
        start: "22:00",
        length: "60",
        role: "",
        style: "",
        tempoBand: "",
        bpmMin: "",
        bpmMax: "",
      };
      localStorage.setItem(
        "aaa-booking-draft-v2",
        JSON.stringify({
          slots: [
            { id: 1, kind: "artist", artist: "C-Systems", note: "", b2b: 1, set },
            { id: 2, kind: "artist", artist: "Krevix", note: "", b2b: 1, set },
          ],
          nextId: 3,
          nextB2b: 2,
          event: { date: "2026-12-01", capacity: "300-500" },
          budget: {},
          contact: {},
        })
      );
    });
    await openContact(page);
    await toEvent(page);
    await expect.poll(() => planRows(page)).toEqual(["C-Systems b2b Krevix"]);
    await expect(
      stageRow(page, 1, "C-Systems b2b Krevix").locator("[data-set-summary]")
    ).toContainText("22:00–23:00");
    await expect(stageCard(page, 1).getByLabel(/People expected/)).toHaveValue("300-500");
  });
});

test.describe("booking concierge: contact and review", () => {
  test("flags missing contact details inline and clears them as they are fixed", async ({
    page,
  }) => {
    await openContact(page);
    await chooseArtists(page, 1);
    await toEvent(page);
    await toContact(page);
    await expect(page.locator(".required-legend")).toHaveText("* Required");

    await page.getByRole("button", { name: "Review enquiry" }).click();
    expect(new URL(page.url()).hash).toBe("#contact");
    const name = page.locator("#contact-name");
    const email = page.locator('input[name="email"]');
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(name).toBeFocused();
    await expect(page.locator(".field-error")).toHaveText([
      "Add your name.",
      "Add an email address.",
    ]);

    await name.fill("Jane Booker");
    await expect(name).not.toHaveAttribute("aria-invalid", "true");
    await email.fill("jane@hotmail.");
    await email.blur();
    const ids = (await email.getAttribute("aria-describedby"))?.split(/\s+/).filter(Boolean) ?? [];
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) await expect(page.locator(`[id="${id}"]`)).toBeVisible();

    await email.fill("jane@example.com");
    await page.getByRole("button", { name: "Other WhatsApp number" }).click();
    const other = page.getByLabel("Other WhatsApp number or @username");
    await expect(other).toBeFocused();
    await other.fill("not a number");
    await page.getByRole("button", { name: "Review enquiry" }).click();
    await expect(other).toHaveAttribute("aria-invalid", "true");
    await other.fill("@janebooker");
    await page.getByRole("button", { name: "Review enquiry" }).click();
    await expect(page.getByRole("heading", { name: "Review your enquiry" })).toBeVisible();
  });

  test("offers regional email domains without assuming one after @", async ({ browser }) => {
    const context = await browser.newContext({
      locale: "en-GB",
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await openContact(page);
    await chooseArtists(page, 1);
    await toEvent(page);
    await toContact(page);

    const email = page.locator('input[name="email"]');
    const suggestions = page.locator('button[aria-label^="Complete email as"]');
    await email.fill("jane@");
    await expect(suggestions).toHaveCount(0);
    await email.fill("jane@hotmail.");
    await expect(suggestions).toHaveText(["@hotmail.co.uk", "@hotmail.com", "@hotmail.fr"]);
    await page.getByRole("button", { name: "+5 more", exact: true }).click();
    await expect(suggestions).toHaveCount(8);
    await page.locator('button[aria-label="Complete email as jane@hotmail.co.uk"]').click();
    await expect(email).toHaveValue("jane@hotmail.co.uk");
    await expect(suggestions).toHaveCount(0);
    await context.close();
  });

  test("never rewrites digits typed into the phone field", async ({ page }) => {
    await openContact(page);
    await chooseArtists(page, 1);
    await toEvent(page);
    await toContact(page);
    const phone = page.locator('input[name="phone"]');
    const field = page.locator(".aaa-phone-field").filter({ has: phone });
    for (const { country, digits } of FICTIONAL_NATIONAL_NUMBERS) {
      await phone.fill("");
      await selectPhoneCountry(page, field, country);
      await expectEveryTypedDigitPreserved(phone, digits);
      await expect(field.locator(".iti__selected-country")).toHaveAttribute(
        "aria-label",
        new RegExp(`currently selected ${country}`)
      );
    }
  });

  test("lists what is not added yet and edits each section", async ({ page }) => {
    await openContact(page);
    await chooseArtists(page, 1);
    await toEvent(page);
    await toContact(page);
    await page.locator("#contact-name").fill("Jane Booker");
    await page.locator('input[name="email"]').fill("jane@example.com");
    await page.getByRole("button", { name: "Review enquiry" }).click();

    const review = page.locator(".review-stack");
    await expect(review).toContainText(/Date\s*TBC/);
    await expect(review).toContainText(/Event hours\s*TBC/);
    await expect(review).toContainText(
      /Not added yet\s*Event · Type · Venue · Location · Ticketing · Non-AAA artists/
    );
    for (const [label, hash] of [
      ["Edit artists", "#artists"],
      ["Edit event", "#event"],
      ["Edit budget", "#budget"],
      ["Edit contact", "#contact"],
    ]) {
      await page.getByRole("button", { name: label, exact: true }).click();
      expect(new URL(page.url()).hash).toBe(hash);
      await page.getByRole("button", { name: "Review, step 5 of 5" }).click();
    }
    await page.getByRole("button", { name: "Add event details" }).click();
    expect(new URL(page.url()).hash).toBe("#event");
  });

  test("submits the concierge payload and clears the draft", async ({ page }) => {
    let body: Record<string, unknown> | undefined;
    await page.route("**/api/enquiries", async (route) => {
      body = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
    });
    await openContact(page);
    const [a, b] = await chooseArtists(page, 2);
    await page.getByRole("checkbox", { name: "Ask AAA for recommendations" }).check();
    await toEvent(page);
    await page.locator("#event-date").fill("2026-12-01");
    await makeB2b(page, [a, "Artist recommendation"]);
    const details = await setDetails(page, b);
    await details.getByLabel("Estimated start").fill("21:00");
    await details.getByLabel("Set length").selectOption("90");
    await details.getByLabel("Tempo").selectOption("driving");
    await toContact(page);
    await page.locator("#contact-name").fill("Jane Booker");
    await page.locator('input[name="email"]').fill("jane@example.com");
    await page.getByRole("button", { name: "Review enquiry" }).click();
    await expect
      .poll(() => page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY))
      .not.toBeNull();

    await waitForTurnstileToken(page);
    await page.getByRole("button", { name: "Send enquiry", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Enquiry sent" })).toBeVisible({
      timeout: 15_000,
    });
    expect(body).toMatchObject({
      name: "Jane Booker",
      email: "jane@example.com",
      eventDate: "2026-12-01",
      currency: "EUR",
      website: "",
      // #212: sets are sent stage by stage, B2B members next to each other.
      stages: [{ name: "", capacity: "" }],
      bookings: [
        { artist: a, b2b: 1, stage: 1 },
        { artist: "", recommendation: true, request: 1, b2b: 1, stage: 1 },
        { artist: b, startTime: "21:00", durationMinutes: "90", tempoBand: "driving", stage: 1 },
      ],
    });
    expect(body?.submissionId).toMatch(/^[0-9a-f-]{36}$/i);
    await expect
      .poll(() => page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY))
      .toBeNull();
  });

  test("restores the draft after leaving the page", async ({ page }) => {
    await openContact(page);
    const names = await chooseArtists(page, 2);
    await expect
      .poll(() => page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY))
      .not.toBeNull();
    await page.goto("/privacy", { waitUntil: "domcontentloaded" });
    await openContact(page);
    for (const name of names) await expect(artistBox(page, name)).toBeChecked();
  });

  test("reviews every detail of a full enquiry", async ({ page }) => {
    await openContact(page, "/contact?artist=C-Systems");
    await page.getByRole("checkbox", { name: "Ask AAA for recommendations" }).check();
    await artistBox(page, "FROGR").check();
    await artistBox(page, "FROGR").uncheck();
    await artistBox(page, "Krevix").check();
    await toEvent(page);

    await page.locator("#event-date").fill("2026-12-01");
    await page.locator("#event-start").fill("21:00");
    await page.locator("#event-end").fill("02:00");
    await page.getByPlaceholder("e.g. Saturday Sessions").fill("AAA Winter Session");
    const cs = await setDetails(page, "C-Systems");
    await cs.getByLabel("Estimated start").fill("22:00");
    await cs.getByLabel("Role").selectOption("Headline");
    await cs.getByLabel("Tempo").selectOption("driving");
    const krevix = await setDetails(page, "Krevix");
    await krevix.getByLabel("Role").selectOption("Support");
    await krevix.getByLabel("Tempo").selectOption("driving");
    await krevix.getByLabel("Estimated start").fill("23:30");
    await krevix.getByLabel("Set length").selectOption("90");
    const help = await setDetails(page, "Artist recommendation");
    await help
      .getByLabel("What sound do you have in mind?")
      .fill("Melodic trance for the opening set");
    await help.getByLabel("Tempo").selectOption("custom");
    await help.getByLabel("BPM from").selectOption("140");
    await help.getByLabel("BPM to").selectOption("150");
    await help.getByLabel("Estimated start").fill("21:15");

    await page.getByRole("button", { name: "Next: budget" }).click();
    expect(new URL(page.url()).hash).toBe("#budget");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    expect(new URL(page.url()).hash).toBe("#event");
    await page.getByRole("button", { name: "Next: budget" }).click();
    await page.getByRole("combobox", { name: "Budget range" }).selectOption("5,000-10,000");
    await page.getByRole("button", { name: "Next: contact" }).click();

    await page.getByPlaceholder("Your venue, brand or agency").fill("ACME Events");
    await page.locator("#contact-name").fill("Jane Booker");
    await page.locator('input[name="email"]').fill("jane@example.com");
    // A full international number selects the country by itself.
    await page.locator('input[name="phone"]').fill("+31 6 12345678");
    await page.getByLabel("This number is on WhatsApp").check();
    await page.getByRole("button", { name: "Other WhatsApp number" }).click();
    await page.getByLabel("Other WhatsApp number or @username").fill("@janebooker");
    await page.getByLabel("How did you hear about AAA?").selectOption("Instagram");
    await page.getByRole("button", { name: "Review enquiry" }).click();

    await expect(page.locator(".step-header p")).toContainText(
      "Check everything before you send it"
    );
    await expect(page.locator(".review-header h2")).toHaveText([
      "Artist lineup",
      "Event",
      "Total budget",
      "Contact",
    ]);
    const lineup = page.locator(".review-lineup li");
    await expect(lineup.filter({ hasText: "C-Systems" })).toContainText(
      "from 22:00 · Headline · Driving · 128–134"
    );
    await expect(lineup.filter({ hasText: "Krevix" })).toContainText(
      "23:30–01:00 (+1 day) · Support · Driving · 128–134"
    );
    const helpLine = lineup.filter({ hasText: "Artist recommendation" });
    await expect(helpLine).toContainText("Melodic trance for the opening set");
    await expect(helpLine).toContainText("Est. from 21:15 · 140–150 BPM");
    await expect(lineup.filter({ hasText: "C-Systems" })).toContainText("Est. from 22:00");
    const review = page.locator(".review-stack");
    const text = await review.innerText();
    expect(text).toMatch(/01 Dec 2026/);
    expect(text).toMatch(/21:00–02:00/);
    expect(text).toMatch(/AAA Winter Session/);
    expect(text).toMatch(/EUR 5,000–10,000/);
    expect(text).toMatch(/ACME Events/);
    expect(text).toMatch(/WhatsApp\s+Same as phone · @janebooker/);
    expect(text).toMatch(/How you heard about AAA\s+Instagram/);
    expect(text).toMatch(/\+31\s?6\s?1234\s?5678/);
    expect(text).not.toMatch(/running order|agenda/i);

    // Clearing the date and hours shows them as not confirmed.
    await page.getByRole("button", { name: "Event, step 2 of 5" }).click();
    for (const id of ["event-date", "event-start", "event-end"])
      await page.locator(`#${id}`).fill("");
    await page.getByRole("button", { name: "Review, step 5 of 5" }).click();
    const event = await page
      .locator(".review-section")
      .filter({ has: page.getByRole("heading", { name: "Event", exact: true }) })
      .innerText();
    expect(event).toMatch(/Date\s+TBC/);
    expect(event).toMatch(/Event hours\s+TBC/);
    expect(event).not.toMatch(/01 Dec 2026|21:00–02:00/);
  });
});

// The prototype's width sweep: every 10 px from 320 to 1920 on every step (shared with #211).
test("keeps every step inside the viewport and aligned from 320 to 1920 px", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop-chromium", "Resizes one browser");
  test.setTimeout(300_000);
  await openContact(page);
  for (const name of ["C-Systems", "Thiago Genez", "Xijaro & Pitch", "SAGO"])
    await artistBox(page, name).check();
  await page.getByRole("checkbox", { name: "Ask AAA for recommendations" }).check();
  const problems = await sweepWidths(page, "Artists");

  await toEvent(page);
  await makeB2b(page, ["C-Systems", "Thiago Genez", "Xijaro & Pitch"]);
  // #212: two named stages with an audience, SAGO on both, and a third empty stage.
  await page.getByRole("button", { name: "Add stage", exact: true }).click();
  await stageCard(page, 1)
    .getByLabel(/Stage name/)
    .fill("Main stage");
  await stageCard(page, 1)
    .getByLabel(/People expected/)
    .selectOption("1,000-3,000");
  await addToStage(page, 2, "SAGO");
  const sago = stageRow(page, 1, "SAGO");
  await sago.getByRole("button", { name: "Set details for SAGO", exact: true }).click();
  await sago.getByLabel("Tempo").selectOption("custom");
  problems.push(...(await sweepWidths(page, "Event")));
  await stageRow(page, 1, "SAGO")
    .getByRole("button", { name: "Make a B2B with SAGO", exact: true })
    .click();
  problems.push(...(await sweepWidths(page, "Event while selecting a B2B")));
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Add stage", exact: true }).click();
  await stageRow(page, 1, "C-Systems b2b Thiago Genez b2b Xijaro & Pitch")
    .getByRole("button", { name: /to another stage$/ })
    .click();
  problems.push(...(await sweepWidths(page, "Event with a move menu and an empty stage")));
  await page.locator(".move-menu").getByRole("button").first().click();
  await addToStage(page, 3, "SAGO");

  await page.getByRole("button", { name: "Next: budget" }).click();
  problems.push(...(await sweepWidths(page, "Budget")));
  await page.getByRole("button", { name: "Next: contact" }).click();
  await page.getByRole("button", { name: "Review enquiry" }).click();
  problems.push(...(await sweepWidths(page, "Contact with errors")));
  await page.locator("#contact-name").fill("Test Promoter");
  await page.locator('input[name="email"]').fill("promoter@example.org");
  await page.getByRole("button", { name: "Review enquiry" }).click();
  problems.push(...(await sweepWidths(page, "Review")));

  expect(problems, `Width sweep found problems:\n${summarise(problems).join("\n")}`).toEqual([]);
});
