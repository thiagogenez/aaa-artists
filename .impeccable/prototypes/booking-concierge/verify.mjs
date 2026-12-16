import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
const baseUrl = "http://127.0.0.1:3101";

async function openPrototype(viewport, theme) {
  const mobile = viewport.width <= 980;
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  await page.addInitScript((selectedTheme) => {
    window.localStorage.setItem("aaa-booking-prototype-theme", selectedTheme);
  }, theme);
  await page.goto(baseUrl);
  await page.addStyleTag({
    content: `*, *::before, *::after {
      animation: none !important;
      transition: none !important;
      caret-color: transparent !important;
    }`,
  });
  return { context, page };
}

function stageCard(page, stage) {
  return page.getByRole("group", { name: stage, exact: true });
}

function stageArtist(page, stage, artist) {
  return stageCard(page, stage)
    .locator(".stage-artist")
    .filter({ has: page.getByRole("heading", { name: artist, exact: true }) });
}

function stageArtists(page, stage) {
  return stageCard(page, stage).locator(".stage-artist h4").allTextContents();
}

// Set details (S1) open under one row at a time; these handles reopen it before each use.
async function openTime(row) {
  const ensure = async () => {
    const button = row.locator("[data-action='open-details']");
    if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  };
  await ensure();
  const handle = (locator) =>
    new Proxy(locator, {
      get(target, property) {
        const value = target[property];
        if (typeof value !== "function") return value;
        return async (...args) => {
          await ensure();
          return value.apply(target, args);
        };
      },
    });
  return {
    getByLabel: (label) => handle(row.getByLabel(label)),
    locator: (selector) => handle(row.locator(selector)),
  };
}

function minutesBetween(start, end) {
  const toMinutes = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  return (toMinutes(end) - toMinutes(start) + 24 * 60) % (24 * 60) || 24 * 60;
}

// The move icon moves at once when there is one other stage; otherwise it opens a stage menu.
async function moveTo(row, label) {
  const button = row.locator("[data-action='open-move']");
  if (await button.getAttribute("data-move-to")) {
    assert.equal(await button.getAttribute("aria-label"), `Move to ${label}`);
    await button.click();
  } else {
    await button.click();
    await row.getByRole("button", { name: `Move to ${label}`, exact: true }).click();
  }
}

async function addToStage(page, stage, artist) {
  const card = stageCard(page, stage);
  await card.locator("[data-add-artist]").selectOption({ label: artist });
  await card.locator("[data-action='add-artist']").click();
}

// Open the optional B2B selection, tick each artist's line, then use Make B2B.
async function makeB2b(page, stage, artists) {
  // P2: the first artist's merge icon opens selection with that artist already ticked.
  await stageArtist(page, stage, artists[0]).locator("[data-action='start-b2b']").click();
  for (const artist of artists.slice(1))
    await stageArtist(page, stage, artist).locator("[data-b2b-pick]").check();
  await stageCard(page, stage).getByRole("button", { name: "Make B2B", exact: true }).click();
}

async function removeStageCard(page, stage) {
  await stageCard(page, stage).getByRole("button", { name: "Remove stage", exact: true }).click();
}

async function nameStage(page, index, name, audience) {
  const stage = page.locator("[data-venue-stage]").nth(index);
  await stage.getByLabel("Stage name").fill(name);
  await stage.getByLabel("People expected").fill(audience);
}

for (const capture of [
  { name: "prototype-compact-dark", width: 320, height: 640, theme: "dark" },
  { name: "prototype-tablet-light", width: 721, height: 900, theme: "light" },
  { name: "prototype-desktop-dark", width: 1536, height: 1024, theme: "dark" },
  { name: "prototype-desktop-light", width: 1536, height: 1024, theme: "light" },
  { name: "prototype-mobile-dark", width: 390, height: 844, theme: "dark" },
  { name: "prototype-mobile-light", width: 390, height: 844, theme: "light" },
]) {
  const { context, page } = await openPrototype(
    { width: capture.width, height: capture.height },
    capture.theme
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `.impeccable/review/${capture.name}.png`,
    fullPage: true,
  });
  if (capture.name === "prototype-desktop-dark") {
    await page.screenshot({ path: ".impeccable/review/hero-repro.png" });
  }
  assert.deepEqual(
    await page
      .locator("#progress button")
      .allTextContents()
      .then((labels) => labels.map((label) => label.replace(/^\s*\d+/, "").trim())),
    ["Artists", "Event", "Budget", "Contact", "Review"]
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 0, `${capture.name} overflows horizontally by ${overflow}px`);
  const title = "Which artists would you like to book?";
  assert.equal(await page.getByRole("heading", { name: title, exact: true }).count(), 1);
  assert.equal(await page.getByText("Our artists", { exact: true }).count(), 0);
  const roster = page.getByRole("list", { name: title, exact: true });
  const first = roster.getByRole("checkbox", { name: "C-Systems" });
  const rows = roster.getByRole("listitem");
  assert.equal(await rows.count(), 8);
  const recommend = rows
    .last()
    .getByRole("checkbox", { name: "Ask AAA for recommendations", exact: true });
  const next = page.getByRole("button", { name: "Continue to event" });
  assert.equal(await roster.getByRole("checkbox").count(), 8);
  assert.equal(await rows.first().getByRole("checkbox", { name: "C-Systems" }).count(), 1);
  const portraits = await roster
    .locator("img")
    .evaluateAll((images) => images.map((img) => img.naturalWidth));
  assert.deepEqual(portraits, Array(7).fill(144));
  for (const [name, file] of [
    ["Mr B", "mr-b"],
    ["Thiago Genez", "thiago-genez"],
  ]) {
    const row = roster
      .getByRole("listitem")
      .filter({ has: page.getByRole("checkbox", { name, exact: true }) });
    assert.equal(await row.locator("img").getAttribute("src"), `portraits/${file}.webp`);
  }
  const recommendationRow = rows.last().locator("label.roster-choice");
  const mark = recommendationRow.locator(".recommendation-art");
  assert.equal(await mark.innerText(), "?");
  const markBox = await mark.boundingBox();
  const portraitBox = await roster.locator("img").first().boundingBox();
  assert.ok(
    markBox &&
      portraitBox &&
      markBox.x === portraitBox.x &&
      markBox.width === portraitBox.width &&
      markBox.height === portraitBox.height
  );
  const copyFits = await recommendationRow.evaluate((card) => {
    const label = document.createRange();
    label.selectNodeContents(card.querySelector("span:nth-child(2)"));
    return (
      label.getBoundingClientRect().right <=
      card.querySelector("input").getBoundingClientRect().left
    );
  });
  assert.ok(copyFits, `${capture.name}: recommendation label collides with checkbox`);
  assert.equal(await recommendationRow.locator("svg").count(), 0);
  const firstBox = await first.boundingBox();
  assert.ok(firstBox && firstBox.y >= 0 && firstBox.y + firstBox.height <= capture.height);
  await roster.getByRole("checkbox", { name: "Xijaro & Pitch" }).focus();
  await page.keyboard.press("Tab");
  assert.equal(await recommend.evaluate((input) => input === document.activeElement), true);
  await first.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Tab");
  assert.equal(await roster.getByRole("checkbox", { checked: true }).count(), 0);
  assert.equal(await next.isVisible(), false);
  await first.focus();
  await page.keyboard.press("Space");
  assert.equal(await first.isChecked(), true);
  await roster.getByRole("checkbox", { name: "FROGR" }).check();
  assert.equal(await roster.getByRole("checkbox", { checked: true }).count(), 2);
  if (capture.width === 320) await recommend.press("Space");
  else if (capture.width === 390) await mark.tap();
  else await mark.click();
  assert.equal(await recommend.isChecked(), true);
  assert.equal(await recommend.evaluate((input) => input === document.activeElement), true);
  const [choiceBox, headerBox, dockBox] = await Promise.all([
    recommend.boundingBox(),
    page.locator(".site-header").boundingBox(),
    page.locator(".quote-continue").boundingBox(),
  ]);
  assert.ok(
    choiceBox &&
      headerBox &&
      dockBox &&
      choiceBox.y >= headerBox.y + headerBox.height &&
      choiceBox.y + choiceBox.height <= dockBox.y,
    `${capture.name}: focused recommendation is obscured`
  );
  // Step 01 only chooses: no preference fields, notes or sliders.
  assert.equal(await page.locator("#workArea select, #workArea textarea").count(), 0);
  assert.equal(await page.getByRole("slider").count(), 0);
  await page.screenshot({ path: `.impeccable/review/${capture.name}-chosen.png` });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  const nextBox = await next.boundingBox();
  assert.ok(
    nextBox && nextBox.y >= 0 && nextBox.y + nextBox.height <= capture.height,
    `${capture.name}: continue must be reachable in the first viewport`
  );
  await next.click();
  await page.getByRole("heading", { name: "Tell us about the event" }).waitFor();
  await page.goBack();
  assert.equal(await first.isChecked(), true);
  await page.goForward();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await recommend.uncheck();
  assert.equal(await recommend.isChecked(), false);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal(await recommend.isChecked(), true);
  await context.close();
}

for (const capture of [
  { name: "prototype-event-desktop-dark", width: 1536, height: 1024 },
  { name: "prototype-event-tablet-dark", width: 820, height: 1180 },
  { name: "prototype-event-mobile-dark", width: 390, height: 844 },
]) {
  const { context: eventContext, page: eventPage } = await openPrototype(
    { width: capture.width, height: capture.height },
    "dark"
  );
  await eventPage.getByRole("checkbox", { name: "C-Systems" }).check();
  const recommendation = eventPage.getByRole("checkbox", { name: "Ask AAA for recommendations" });
  if (capture.width <= 980) await recommendation.tap();
  else await recommendation.check();
  await eventPage.getByRole("button", { name: "Continue to event" }).click();
  await eventPage.getByRole("heading", { name: "Tell us about the event" }).waitFor();
  assert.equal(await eventPage.locator(".event-panel").count(), 3);
  assert.equal(await eventPage.locator(".event-panel > .panel-header").count(), 3);
  assert.equal(await eventPage.locator(".event-column").count(), 0);
  const eventPanelBoxes = await eventPage.locator(".event-panel").evaluateAll((panels) =>
    panels.map((panel) => {
      const { x, y, width, height } = panel.getBoundingClientRect();
      return { x, y, width, height };
    })
  );
  for (let index = 1; index < eventPanelBoxes.length; index += 1) {
    assert.ok(Math.abs(eventPanelBoxes[index].x - eventPanelBoxes[0].x) < 1);
    assert.ok(Math.abs(eventPanelBoxes[index].width - eventPanelBoxes[0].width) < 1);
    assert.ok(
      eventPanelBoxes[index].y > eventPanelBoxes[index - 1].y + eventPanelBoxes[index - 1].height
    );
  }
  // D3: three empty native fields, no switches; their labels line up with the other panels'.
  assert.equal(await eventPage.locator(".schedule-fields input").count(), 3);
  const [dateLabel, nameLabel] = await Promise.all([
    eventPage.locator(".schedule-date .field-label").boundingBox(),
    eventPage.locator(".event-fields .field-label").first().boundingBox(),
  ]);
  assert.equal(Math.round(dateLabel.x), Math.round(nameLabel.x), "Date lines up with Event name");
  assert.equal(
    await eventPage.getByLabel("Country", { exact: true }).getAttribute("placeholder"),
    "e.g. Germany"
  );
  await eventPage.getByRole("heading", { name: "Date & time" }).waitFor();
  await eventPage.getByRole("heading", { name: "About the event", exact: true }).waitFor();
  // L2: Country comes before City because the city list depends on the country.
  const aboutLabels = await eventPage.locator(".event-fields .field-label").allTextContents();
  assert.ok(aboutLabels.indexOf("Country") < aboutLabels.indexOf("City"));
  assert.match(await eventPage.locator(".about-lead").innerText(), /Share what you know and leave the rest blank/);
  assert.equal(
    await eventPage.locator("#stage-layout-title").innerText(),
    "Your artists share one stage"
  );
  assert.deepEqual(await stageArtists(eventPage, "Stage 1"), [
    "C-Systems",
    "Artist recommendation",
  ]);
  assert.equal(await eventPage.getByRole("checkbox").count(), 0);
  await eventPage.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await eventPage.screenshot({
    path: `.impeccable/review/${capture.name}.png`,
    fullPage: true,
  });
  await eventPage.getByRole("button", { name: "Next: budget" }).click();
  await eventPage.getByRole("heading", { name: "Set the total budget" }).waitFor();
  await eventPage.getByRole("button", { name: "Back", exact: true }).click();

  const add = eventPage.getByRole("button", { name: "Add stage", exact: true });
  const title = eventPage.locator("#stage-layout-title");
  const csMain = stageArtist(eventPage, "Stage 1", "C-Systems");
  const csTime = await openTime(csMain);
  await csTime.getByLabel("Estimated start").fill("22:00");
  await csTime.getByLabel("Set length").selectOption("60");
  assert.match(await csMain.innerText(), /–23:00/);
  await add.click();
  assert.equal(await title.innerText(), "Where will each artist play?");
  assert.ok(
    await stageCard(eventPage, "Stage 2")
      .getByLabel("Stage name")
      .evaluate((input) => input === document.activeElement)
  );
  assert.deepEqual(await stageArtists(eventPage, "Stage 1"), [
    "C-Systems",
    "Artist recommendation",
  ]);
  assert.deepEqual(await stageArtists(eventPage, "Stage 2"), []);
  assert.match(await stageCard(eventPage, "Stage 2").innerText(), /No AAA artist on this stage/);
  assert.ok(await add.isDisabled());
  assert.match(await csMain.innerText(), /–23:00/);
  await nameStage(eventPage, 0, "Main stage", "2,000");
  await nameStage(eventPage, 1, "Psy", "300");
  await addToStage(eventPage, "Stage 2", "C-Systems");
  assert.ok(await add.isEnabled());
  await moveTo(stageArtist(eventPage, "Stage 1", "Artist recommendation"), "Psy");
  assert.deepEqual(await stageArtists(eventPage, "Stage 1"), ["C-Systems"]);
  assert.deepEqual(await stageArtists(eventPage, "Stage 2"), [
    "C-Systems",
    "Artist recommendation",
  ]);
  assert.equal(await csMain.locator("[data-action='open-move']").count(), 0, "No stage left to move to");
  await nameStage(eventPage, 1, "Psy room", "350");
  const csPsy = stageArtist(eventPage, "Stage 2", "C-Systems");
  const second = await openTime(csPsy);
  const secondStart = second.getByLabel("Estimated start"),
    secondEnd = second.getByLabel("Set length");
  await secondEnd.selectOption("60");
  await secondStart.fill("22:15");
  const warning = eventPage.locator("#timing-1 [data-timing-kind]");
  assert.match(
    await warning.innerText(),
    /C-Systems.*Main stage and Psy room overlap by 45 minutes/
  );
  assert.equal(await secondStart.evaluate((input) => document.activeElement === input), true);
  await eventPage
    .locator("#stage-details")
    .screenshot({ path: `.impeccable/review/${capture.name}-overlap.png` });
  await secondEnd.selectOption("");
  assert.match(await warning.innerText(), /overlap\./);
  await secondStart.fill("23:00");
  assert.match(await warning.innerText(), /just as/);
  await secondStart.fill("23:15");
  assert.match(await warning.innerText(), /15 minutes between Main stage and Psy room/);
  await eventPage
    .locator("#stage-details")
    .screenshot({ path: `.impeccable/review/${capture.name}-short-gap.png` });
  await secondStart.fill("23:30");
  assert.equal(await warning.count(), 0);
  const firstTime = await openTime(csMain);
  await firstTime.getByLabel("Set length").selectOption("105");
  await secondStart.fill("00:00");
  assert.match(await warning.innerText(), /15 minutes between Main stage and Psy room/);
  await firstTime.getByLabel("Set length").selectOption("135");
  await secondEnd.selectOption("60");
  assert.match(await warning.innerText(), /overlap by 15 minutes/);
  await csPsy.getByRole("button", { name: "Remove C-Systems from this stage" }).click();
  assert.equal(await warning.count(), 0);
  assert.deepEqual(await stageArtists(eventPage, "Stage 2"), ["Artist recommendation"]);
  assert.equal(
    await csMain.getByRole("button", { name: "Remove C-Systems from this stage" }).count(),
    0,
    "An artist's only stage cannot be removed"
  );
  await addToStage(eventPage, "Stage 2", "C-Systems");
  assert.match(await warning.innerText(), /overlap by 15 minutes/);
  await removeStageCard(eventPage, "Stage 2");
  assert.equal(await warning.count(), 0);
  assert.equal(await title.innerText(), "Your artists share one stage");
  assert.deepEqual(await stageArtists(eventPage, "Stage 1"), [
    "C-Systems",
    "Artist recommendation",
  ]);
  await eventPage.locator('[data-action="undo-stage-removal"]').click();
  assert.deepEqual(await stageArtists(eventPage, "Stage 2"), [
    "C-Systems",
    "Artist recommendation",
  ]);
  assert.match(await warning.innerText(), /overlap by 15 minutes/);
  await secondEnd.focus();
  await eventPage.getByRole("button", { name: "Next: budget" }).click();
  await eventPage.getByRole("button", { name: "Back", exact: true }).click();
  await eventPage.waitForFunction(() => document.activeElement?.id === "set-1-2-length");
  assert.equal(await secondEnd.inputValue(), "60");
  await eventPage.getByRole("button", { name: "Back", exact: true }).click();
  await eventPage.getByRole("checkbox", { name: "C-Systems" }).uncheck();
  await eventPage.getByRole("button", { name: "Undo", exact: true }).click();
  await eventPage.getByRole("button", { name: "Continue to event" }).click();
  assert.match(await csPsy.innerText(), /–01:00/);
  assert.ok(await eventPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  const demo = eventPage.locator("#stage-details");
  await eventPage.goto(`${baseUrl}/?stages=shared#event`);
  assert.deepEqual(await stageArtists(eventPage, "Stage 1"), ["C-Systems", "Thiago Genez"]);
  assert.match(await stageCard(eventPage, "Stage 2").innerText(), /No AAA artist on this stage/);
  assert.ok(await add.isDisabled());
  assert.equal(
    await eventPage.locator("#add-stage-hint").innerText(),
    "Give every stage an AAA artist to add another."
  );
  await demo.screenshot({ path: `.impeccable/review/${capture.name}-unused-stage.png` });
  assert.ok(await eventPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await nameStage(eventPage, 1, "Psy tent", "");
  await moveTo(stageArtist(eventPage, "Stage 1", "Thiago Genez"), "Psy tent");
  assert.deepEqual(await stageArtists(eventPage, "Stage 2"), ["Thiago Genez"]);
  assert.ok(await add.isEnabled());
  await nameStage(eventPage, 0, "Main room", "");
  const thiagoTent = stageArtist(eventPage, "Stage 2", "Thiago Genez");
  // Renaming a stage updates the move button's name and tooltip straight away.
  assert.equal(
    await thiagoTent.locator("[data-action='open-move']").getAttribute("aria-label"),
    "Move to Main room"
  );
  await moveTo(thiagoTent, "Main room");
  assert.ok(await add.isDisabled());
  await add.dispatchEvent("click");
  assert.equal(await eventPage.locator("[data-venue-stage]").count(), 2);
  // An empty stage is a form error: Next stays on Event and focuses that stage's Add artist.
  await eventPage.getByRole("button", { name: "Next: budget" }).click();
  assert.equal(new URL(eventPage.url()).hash, "#event");
  const tentAdd = stageCard(eventPage, "Stage 2").locator("[data-add-artist]");
  await eventPage.waitForFunction(() =>
    document.activeElement?.matches('[data-venue-stage="2"] [data-add-artist]')
  );
  assert.equal(await tentAdd.getAttribute("aria-invalid"), "true");
  assert.equal(
    await stageCard(eventPage, "Stage 2").locator(".field-error").evaluate(
      (note) => getComputedStyle(note).color
    ),
    await eventPage.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--error").trim()
    ).then((hex) => `rgb(${hex.slice(1).match(/../g).map((part) => parseInt(part, 16)).join(", ")})`)
  );
  await removeStageCard(eventPage, "Stage 2");
  await eventPage.getByRole("button", { name: "Next: budget" }).click();
  await eventPage.getByRole("heading", { name: "Set the total budget" }).waitFor();

  await eventPage.goto(`${baseUrl}/?stages=three#event`);
  assert.equal(await title.innerText(), "Where will each artist play?");
  assert.deepEqual(await stageArtists(eventPage, "Stage 1"), ["C-Systems"]);
  assert.deepEqual(await stageArtists(eventPage, "Stage 2"), ["C-Systems"]);
  assert.deepEqual(await stageArtists(eventPage, "Stage 3"), ["Thiago Genez"]);
  assert.equal(await demo.locator("[data-timing-kind]").count(), 0);
  assert.equal(await demo.locator(".stage-card-header").getByRole("textbox").count(), 6);
  assert.equal(await demo.locator("summary, :required").count(), 0);
  assert.equal(
    await demo.getByRole("textbox", { name: "People expected Stage 3", exact: true }).inputValue(),
    "500"
  );
  assert.ok(await eventPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await demo.screenshot({ path: `.impeccable/review/${capture.name}-three-stages.png` });
  await removeStageCard(eventPage, "Stage 2");
  const stageNameInput = (stage) =>
    demo.getByRole("textbox", { name: `Stage name ${stage}`, exact: true });
  // Unnamed stages keep their creation label, so removing Stage 2 leaves Stage 3 as Stage 3.
  assert.equal(await stageNameInput("Stage 3").inputValue(), "Club");
  assert.equal(await stageCard(eventPage, "Stage 2").count(), 0);
  assert.match(
    await stageArtist(eventPage, "Stage 3", "Thiago Genez").innerText(),
    /–00:00/
  );
  await eventPage.locator('[data-action="undo-stage-removal"]').click();
  assert.equal(await stageNameInput("Stage 2").inputValue(), "Psy");
  assert.equal(await stageNameInput("Stage 3").inputValue(), "Club");
  await removeStageCard(eventPage, "Stage 3");
  assert.deepEqual(await stageArtists(eventPage, "Stage 1"), ["C-Systems", "Thiago Genez"]);
  assert.match(
    await stageArtist(eventPage, "Stage 1", "Thiago Genez").innerText(),
    /–00:00/,
    "An artist whose only stage is removed joins the first stage with the same time"
  );

  await eventPage.goto(`${baseUrl}/?stages=plan#event`);
  assert.equal(await title.innerText(), "Your artists share one stage");
  const audienceOnly = demo.getByRole("textbox", { name: "People expected Stage 1", exact: true });
  await audienceOnly.fill("200–300");
  assert.equal(await stageNameInput("Stage 1").inputValue(), "");
  await eventPage.getByRole("button", { name: "Next: budget" }).click();
  await eventPage.getByRole("button", { name: "Back", exact: true }).click();
  assert.equal(await audienceOnly.inputValue(), "200–300");
  assert.equal(await demo.locator("[data-action='open-move'], [data-add-artist]").count(), 0);
  // On one shared stage the only picker left is B2B, one per artist.
  assert.equal(await demo.locator("[data-b2b-pick]").count(), 0, "B2B selection is opt-in");
  assert.equal(await demo.locator("[data-action='start-b2b']").count(), 2, "One merge icon per artist");
  assert.equal(await demo.getByRole("button", { name: "Remove stage" }).count(), 0);
  assert.equal(await eventPage.locator("#add-stage-hint").count(), 0);
  await demo.screenshot({ path: `.impeccable/review/${capture.name}-shared-default.png` });
  const thiagoMain = stageArtist(eventPage, "Stage 1", "Thiago Genez");
  await (await openTime(thiagoMain)).getByLabel("Estimated start").fill("23:00");
  await add.press("Enter");
  assert.equal(await title.innerText(), "Where will each artist play?");
  await moveTo(thiagoMain, "Stage 2");
  const thiagoSecond = stageArtist(eventPage, "Stage 2", "Thiago Genez");
  assert.match(await thiagoSecond.locator("[data-set-summary]").innerText(), /from 23:00/);
  assert.equal(await eventPage.evaluate(() => document.activeElement.id), "");
  assert.deepEqual(await stageArtists(eventPage, "Stage 1"), ["C-Systems"]);
  await demo.screenshot({ path: `.impeccable/review/${capture.name}-direct-stages.png` });
  await moveTo(stageArtist(eventPage, "Stage 1", "C-Systems"), "Stage 2");
  assert.match(
    await stageCard(eventPage, "Stage 1").locator(".field-error").innerText(),
    /No AAA artist on this stage\. Add one, or remove the stage\./
  );
  await eventPage.waitForFunction(() =>
    document.querySelector("#liveRegion").textContent.endsWith("Stage 1 now has no AAA artist.")
  );
  await demo.screenshot({ path: `.impeccable/review/${capture.name}-emptied-stage.png` });
  await moveTo(stageArtist(eventPage, "Stage 2", "C-Systems"), "Stage 1");
  await add.click();
  await removeStageCard(eventPage, "Stage 3");
  assert.equal(await eventPage.locator("[data-venue-stage]").count(), 2);
  await add.click();
  // A stage added after a removal takes a new label instead of reusing the removed one.
  await addToStage(eventPage, "Stage 4", "Thiago Genez");
  const thiagoThird = stageArtist(eventPage, "Stage 4", "Thiago Genez");
  assert.equal(await thiagoThird.locator("[data-set-summary]").innerText(), "No set details yet");
  await eventPage.getByRole("button", { name: "Back", exact: true }).click();
  await eventPage.getByRole("checkbox", { name: "Mr B", exact: true }).check();
  await eventPage.getByRole("button", { name: "Continue to event" }).click();
  assert.deepEqual(await stageArtists(eventPage, "Stage 1"), ["C-Systems", "Mr B"]);
  const firstPicker = await stageArtist(eventPage, "Stage 1", "C-Systems")
    .locator("[data-action='open-move']")
    .boundingBox();
  const secondPicker = await stageArtist(eventPage, "Stage 1", "Mr B")
    .locator("[data-action='open-move']")
    .boundingBox();
  assert.ok(
    Math.abs(firstPicker.x - secondPicker.x) < 1 &&
      Math.abs(firstPicker.width - secondPicker.width) < 1
  );
  await demo.screenshot({ path: `.impeccable/review/${capture.name}-split-stages.png` });
  assert.ok(await eventPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await eventPage.getByRole("button", { name: "Next: budget" }).click();
  await eventPage.getByRole("heading", { name: "Set the total budget" }).waitFor();
  await eventPage.getByRole("button", { name: "Next: contact" }).click();
  await eventPage.locator('[data-bind="contact.name"]').fill("Test Promoter");
  await eventPage.locator('[data-bind="contact.email"]').fill("promoter@example.org");
  await eventPage.getByRole("button", { name: "Review enquiry" }).click();
  assert.match(
    await eventPage.locator(".review-stack").innerText(),
    /Stages\s+Stage 1 \(200–300 people\) · Stage 2 · Stage 4/
  );
  const reviewed = eventPage.locator(".review-lineup li");
  assert.match(await reviewed.filter({ hasText: "C-Systems" }).innerText(), /Stage 1/);
  assert.match(
    await reviewed.filter({ hasText: "Thiago Genez" }).innerText(),
    /Stage 2 · Est\. from 23:00/
  );
  await eventPage.getByRole("button", { name: "Edit stages and set times" }).click();
  await eventPage.waitForFunction(() => document.activeElement.id === "stage-layout-title");
  await (await openTime(thiagoSecond)).getByLabel("Estimated start").fill("23:15");
  await eventPage.getByRole("button", { name: "Review, step 5 of 5" }).click();
  assert.match(
    await reviewed.filter({ hasText: "Thiago Genez" }).innerText(),
    /Stage 2 · Est\. from 23:15/
  );
  await eventContext.close();
}

const { context, page } = await openPrototype({ width: 1280, height: 900 }, "dark");

const recommendOnly = page.getByRole("checkbox", { name: "Ask AAA for recommendations" });
await recommendOnly.check();
await page.getByRole("button", { name: "Continue to event" }).click();
assert.equal(new URL(page.url()).hash, "#event");
await page.goto(`${baseUrl}/?artist=C-Systems`);
const known = page
  .locator(".roster-row")
  .filter({ has: page.getByRole("checkbox", { name: "C-Systems" }) });
assert.equal(await known.getByRole("checkbox").isChecked(), true);
await recommendOnly.check();
await page.getByRole("checkbox", { name: "FROGR" }).check();
await page.getByRole("checkbox", { name: "FROGR" }).uncheck();
await page.getByRole("checkbox", { name: "Krevix" }).check();
await page.getByRole("button", { name: "Continue to event" }).click();
assert.equal(await page.getByText("Event so far", { exact: true }).count(), 0);
// D3: Date, Starts and Ends are always there; empty means not confirmed yet.
const eventDate = page.locator('input[data-bind="event.date"]');
const eventStart = page.locator('input[data-bind="event.start"]');
const eventEnd = page.locator('input[data-bind="event.end"]');
assert.equal(await page.getByRole("combobox", { name: "Time", exact: true }).count(), 0);
assert.equal(await eventDate.inputValue(), "");

await eventDate.fill("2026-12-01");
await page.locator('input[data-bind="event.name"]').fill("AAA Winter Session");
await page.locator('input[data-bind="event.country"]').fill("Netherlands");
await page.locator('input[data-bind="event.city"]').fill("Amsterdam");

await page.getByRole("button", { name: "Add stage", exact: true }).click();
await nameStage(page, 0, "Main stage", "2,000");
await nameStage(page, 1, "Psy", "300");
const csStages = stageArtist(page, "Stage 1", "C-Systems");
const csDetails = await openTime(csStages);
await csDetails.getByLabel("Estimated start").fill("22:00");
await csDetails.locator('[data-set-field="role"]').selectOption("Headline");
await csDetails.locator('[data-set-field="energy"]').selectOption("Driving");
assert.match(await csStages.locator("[data-set-summary]").innerText(), /from 22:00 · Headline · Driving/);
// B3 tempo: a named band, or a custom range whose upper list starts at the lower bound.
const helpRow = stageArtist(page, "Stage 1", "Artist recommendation");
const helpDetails = await openTime(helpRow);
assert.equal(await csStages.locator(".set-details").count(), 0, "One Set details open at a time");
await helpDetails.getByLabel("What sound do you have in mind?").fill("Melodic trance for the opening set");
await helpDetails.locator('[data-set-field="band"]').selectOption("custom");
await helpDetails.locator('[data-set-field="bpmMin"]').selectOption("150");
assert.ok(
  !(await helpDetails.locator('[data-set-field="bpmMax"] option').allTextContents()).includes("145"),
  "BPM to never offers a value below BPM from"
);
await helpDetails.locator('[data-set-field="bpmMax"]').selectOption("160");
await helpDetails.locator('[data-set-field="bpmMin"]').selectOption("165");
assert.equal(await helpDetails.locator('[data-set-field="bpmMax"]').inputValue(), "", "A higher lower bound clears the upper bound");
await helpDetails.locator('[data-set-field="bpmMin"]').selectOption("140");
await helpDetails.locator('[data-set-field="bpmMax"]').selectOption("150");
assert.match(await helpRow.locator("[data-set-summary]").innerText(), /140–150 BPM · “Melodic trance for the opening set”/);
await stageArtist(page, "Stage 1", "Krevix").locator("[data-action='open-details']").click();
await stageArtist(page, "Stage 1", "Krevix").locator('[data-set-field="role"]').selectOption("Support");
await stageArtist(page, "Stage 1", "Krevix").locator('[data-set-field="band"]').selectOption("driving");
await moveTo(stageArtist(page, "Stage 1", "Krevix"), "Psy");
const krevixTime = await openTime(stageArtist(page, "Stage 2", "Krevix"));
await krevixTime.getByLabel("Estimated start").fill("22:00");
assert.equal(
  await page.locator("[data-timing-kind]").count(),
  0,
  "Different artists can play concurrently"
);
await krevixTime.getByLabel("Estimated start").fill("23:30");
await krevixTime.getByLabel("Set length").selectOption("90");
await helpDetails.getByLabel("Estimated start").fill("19:45");
await eventStart.fill("21:00");
await eventEnd.fill("02:00");
await page.locator('[data-action="next"]').click();
await page.getByRole("heading", { name: "Set the total budget" }).waitFor();
assert.equal(new URL(page.url()).hash, "#budget");
await page.getByRole("button", { name: "Back", exact: true }).click();
assert.equal(new URL(page.url()).hash, "#event");
await page.getByRole("button", { name: "Next: budget" }).click();

await page.locator('select[data-bind="budget.range"]').selectOption("5,000–10,000");
await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
await page.screenshot({
  path: ".impeccable/review/prototype-budget-desktop-dark.png",
  fullPage: true,
});
await page.locator('[data-action="next"]').click();
await page.getByRole("heading", { name: "Who should we contact?" }).waitFor();

await page.getByRole("button", { name: "Review enquiry" }).click();
assert.equal(new URL(page.url()).hash, "#contact");
// Contact errors use the same inline pattern as Event: red field, message below, focus on it.
await page.waitForFunction(() => document.activeElement?.id === "contact-name");
assert.equal(await page.locator(".form-error").count(), 0);
assert.deepEqual(await page.locator(".field-error").allTextContents(), [
  "Add your name.",
  "Add an email address.",
]);
assert.equal(await page.locator("#contact-email").getAttribute("aria-describedby"), "contact-email-error");
await page.locator('input[data-bind="contact.company"]').fill("ACME Events");
await page.locator('input[data-bind="contact.name"]').fill("Jane Booker");
await page.locator('input[data-bind="contact.email"]').fill("jane@example.com");
await page.getByLabel("Phone country code").selectOption("+31");
await page.locator('input[data-bind="contact.phone"]').fill("612345678");
// Contact groups: WhatsApp is a tick for the same number, or a revealed field for another one.
await page.locator('input[data-bind="contact.whatsappSame"]').check();
await page.getByRole("button", { name: "Other WhatsApp number" }).click();
await page.waitForFunction(() => document.activeElement?.id === "contact-whatsapp");
await page.locator('input[data-bind="contact.whatsapp"]').fill("@janebooker");
await page.locator('select[data-bind="contact.hearAbout"]').selectOption("Instagram");
await page.locator('[data-action="next"]').click();

await page.getByRole("heading", { name: "Review your enquiry" }).waitFor();
await page.getByText("C-Systems", { exact: true }).first().waitFor();
await page.getByText("Artist recommendation", { exact: true }).waitFor();
await page.getByText("Krevix", { exact: true }).first().waitFor();
const reviewText = await page.locator(".review-stack").innerText();
assert.match(reviewText, /EUR 5,000–10,000/);
assert.match(reviewText, /01 Dec 2026/);
const reviewArtists = page.locator(".review-lineup li");
assert.match(
  await reviewArtists.filter({ hasText: "C-Systems" }).innerText(),
  /Main stage · Est\. from 22:00/i
);
assert.match(
  await reviewArtists.filter({ hasText: "Krevix" }).innerText(),
  /Psy · Est\. 23:30–01:00 \(\+1 day\)/i
);
assert.match(
  await reviewArtists.filter({ hasText: "Artist recommendation" }).innerText(),
  /Main stage · Est\. from 19:45/i
);
assert.match(reviewText, /Stages\s+Main stage \(2,000 people\) · Psy \(300 people\)/);
assert.match(await page.locator(".step-header p").innerText(), /Check everything before you send it/);
assert.match(reviewText, /21:00–02:00/);
assert.match(reviewText, /Headline · Driving/i);
assert.match(reviewText, /Support · Driving · 128–134/i);
assert.match(reviewText, /140–150 BPM/);
assert.doesNotMatch(reviewText, /min preferred/);
assert.match(reviewText, /Melodic trance for the opening set/);
assert.match(reviewText, /ACME Events/);
assert.match(reviewText, /Same as phone · @janebooker/);
assert.match(reviewText, /How you heard about AAA\s+Instagram/);
assert.match(reviewText, /\+31 612345678/);
assert.doesNotMatch(reviewText, /running order|agenda/i);
assert.equal(await page.getByRole("heading", { name: "Set times", exact: true }).count(), 0);
assert.deepEqual(await page.locator(".review-header h2").allTextContents(), [
  "Artist lineup",
  "Event",
  "Total budget",
  "Contact",
]);
assert.match(reviewText, /WhatsApp\s+Same as phone · @janebooker/i);

await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
await page.screenshot({ path: ".impeccable/review/prototype-review-dark.png", fullPage: true });
await page.getByRole("button", { name: "Event, step 2 of 5" }).click();
await eventDate.fill("");
await eventStart.fill("");
await eventEnd.fill("");

await addToStage(page, "Stage 2", "C-Systems");
const csPsyLate = await openTime(stageArtist(page, "Stage 2", "C-Systems"));
await csPsyLate.getByLabel("Estimated start").fill("20:45");
await csPsyLate.getByLabel("Set length").selectOption("60");
await page.getByRole("button", { name: "Review, step 5 of 5" }).click();
assert.match(
  await page.locator("[data-timing-kind]").innerText(),
  /C-Systems has 15 minutes between Psy and Main stage/
);
const unconfirmedEvent = await page
  .locator(".review-section")
  .filter({
    has: page.getByRole("heading", { name: "Event", exact: true }),
  })
  .innerText();
assert.match(unconfirmedEvent, /Date\s+TBC/i);
assert.match(unconfirmedEvent, /Event hours\s+TBC/i);
assert.doesNotMatch(unconfirmedEvent, /01 Dec 2026|21:00–02:00/);
for (const [section, hash] of [
  ["Total budget", "#budget"],
  ["Contact", "#contact"],
]) {
  await page
    .locator(".review-section")
    .filter({ has: page.getByRole("heading", { name: section }) })
    .getByRole("button", { name: "Edit" })
    .click();
  assert.equal(new URL(page.url()).hash, hash);
  await page
    .locator("#progress")
    .getByRole("button", { name: /Review/ })
    .click();
}
await page.locator('[data-action="submit-demo"]').click();
await page.getByRole("heading", { name: "Prototype complete" }).waitFor();
assert.match(await page.locator(".success-state").innerText(), /No enquiry was sent/);

await page.goto(`${baseUrl}/?artist=Unknown#review`);
await page.getByRole("heading", { name: "Which artists would you like to book?" }).waitFor();
assert.equal(new URL(page.url()).hash, "#artists");
assert.equal(await page.getByRole("checkbox", { checked: true }).count(), 0);
for (const artist of await page.getByRole("checkbox").all()) await artist.check();
// R2: one recommendation row with a counter, up to the 12-request limit.
const another = page.getByRole("button", { name: "One more recommendation" });
const fewer = page.getByRole("button", { name: "One fewer recommendation" });
const count = page.locator(".stepper output");
assert.equal(await fewer.isDisabled(), true, "The counter never goes below one; untick to remove");
for (let i = 0; i < 4; i++) await another.click();
assert.equal(await count.textContent(), "5");
assert.equal(await another.isDisabled(), true);
await fewer.click();
assert.equal(await count.textContent(), "4");
await page.getByRole("button", { name: "Undo", exact: true }).click();
assert.equal(await count.textContent(), "5");
const recommendations = page.getByRole("checkbox", { name: "Ask AAA for recommendations" });
await recommendations.uncheck();
assert.equal(await count.count(), 0);
await page.getByRole("button", { name: "Undo", exact: true }).click();
assert.equal(await count.textContent(), "5", "Undo restores every recommendation");
await page.getByRole("checkbox", { name: "C-Systems" }).uncheck();
assert.equal(await another.isDisabled(), false);
await page.getByRole("button", { name: "Undo", exact: true }).click();
assert.equal(await another.isDisabled(), true);
await page.goto(baseUrl);
for (const box of await page.locator('input[data-artist]:not([data-artist=""])').all()) {
  await box.check();
}
await page.getByRole("button", { name: "Continue to event" }).click();

await nameStage(page, 0, "Main", "");
assert.equal((await stageArtists(page, "Stage 1")).length, 7);
assert.equal(await page.locator("#stage-plan-body [data-artist]").count(), 0);
assert.equal(await page.locator("#stage-plan-body [data-b2b-pick]").count(), 0);
await page.getByRole("button", { name: "Next: budget" }).click();
await page.getByRole("button", { name: "Back", exact: true }).click();
assert.equal(await page.locator("#stage-layout-title").innerText(), "Your artists share one stage");
assert.equal(
  await page.locator("[data-venue-stage]").getByLabel("Stage name").inputValue(),
  "Main"
);
await context.close();

{
  // 2026-12-14 review round: single-artist set time, select-then-commit, error clearing, Review gaps.
  const { context, page } = await openPrototype({ width: 1440, height: 1000 }, "dark");
  await page.goto(`${baseUrl}/?artist=SAGO#event`);
  assert.equal(await page.locator("#stage-panel-title").textContent(), "Set time");
  assert.equal(await page.getByRole("button", { name: "Add stage" }).count(), 0);
  assert.equal(await page.getByLabel("Stage name").count(), 0);
  await page.locator('[data-bind="event.type"]').selectOption("Festival");
  assert.equal(await page.locator("#stage-panel-title").textContent(), "Stages");
  assert.equal(await page.getByRole("button", { name: "Add stage" }).count(), 1);
  await page.locator('[data-bind="event.type"]').selectOption("Club Night");
  assert.equal(await page.locator("#stage-panel-title").textContent(), "Set time");

  await page.goto(`${baseUrl}/?stages=shared#event`);
  const thiago = stageArtist(page, "Stage 1", "Thiago Genez");
  await moveTo(thiago, "Stage 2");
  assert.deepEqual(await stageArtists(page, "Stage 2"), ["Thiago Genez"]);

  await page.getByRole("button", { name: "Next: budget" }).click();
  await page.getByRole("button", { name: "Next: contact" }).click();
  assert.equal(await page.locator(".required-legend").innerText(), "* Required");
  assert.doesNotMatch(await page.locator("#workArea").innerText(), /\(optional\)/);
  // Keyboard submit: focus then moves to the first invalid field and must show a ring.
  // Wait for the step's own heading focus first, or it can steal focus after Enter.
  await page.waitForFunction(() => document.activeElement?.matches(".step-header h1"));
  await page.getByRole("button", { name: "Review enquiry" }).focus();
  await page.keyboard.press("Enter");
  const name = page.locator('[data-bind="contact.name"]');
  await page.waitForFunction(() => document.activeElement?.id === "contact-name");
  const email = page.locator('[data-bind="contact.email"]');
  assert.equal(await name.getAttribute("aria-invalid"), "true");
  assert.equal(await email.getAttribute("aria-invalid"), "true");
  assert.equal(
    await name.evaluate((input) => getComputedStyle(input).outlineStyle),
    "solid",
    "Keyboard focus on an invalid field stays visible"
  );
  await name.fill("Test Promoter");
  assert.equal(await name.getAttribute("aria-invalid"), null);
  assert.equal(await page.locator("#contact-name-error").count(), 0);
  assert.equal(await email.getAttribute("aria-invalid"), "true");
  await email.fill("promoter@example.org");
  assert.equal(await page.locator("#contact-email-error").count(), 0);

  await page.getByRole("button", { name: "Review enquiry" }).click();
  const review = page.locator(".review-stack");
  assert.match(await review.innerText(), /Not added yet\s+Event · Type · Venue · Location · Ticketing · Other artists/);
  assert.doesNotMatch(await review.innerText(), /(Event|Venue|Location)\nNot added/);
  await page.getByRole("button", { name: "Add event details" }).click();
  await page.getByRole("heading", { name: "Tell us about the event" }).waitFor();
  await context.close();

  const single = await openPrototype({ width: 1440, height: 1000 }, "dark");
  await single.page.goto(`${baseUrl}/?artist=SAGO#event`);
  await single.page.getByRole("button", { name: "Next: budget" }).click();
  await single.page.getByRole("button", { name: "Next: contact" }).click();
  await single.page.locator('[data-bind="contact.name"]').fill("Test Promoter");
  await single.page.locator('[data-bind="contact.email"]').fill("promoter@example.org");
  await single.page.getByRole("button", { name: "Review enquiry" }).click();
  assert.doesNotMatch(
    await single.page.locator(".review-lineup").innerText(),
    /Stage 1/,
    "A single unnamed stage is not labelled in Review"
  );
  await single.context.close();
}

{
  // B2B: artists playing together are one act with one time, merged, split and moved as one.
  const { context, page } = await openPrototype({ width: 1440, height: 1000 }, "dark");
  const setTime = async (row, start, end) => {
    const details = await openTime(row);
    await details.getByLabel("Estimated start").fill(start);
    await details.getByLabel("Set length").selectOption(String(minutesBetween(start, end)));
  };
  const warnings = page.locator("#timing-stages [data-timing-kind]");
  await page.goto(`${baseUrl}/?stages=plan#event`);
  // A B2B needs no set time: the merge icon opens selection with that artist ticked.
  assert.equal(await page.locator("[data-b2b-pick]").count(), 0);
  await stageArtist(page, "Stage 1", "C-Systems").locator("[data-action='start-b2b']").click();
  const make = page.getByRole("button", { name: "Make B2B", exact: true });
  assert.ok(await stageArtist(page, "Stage 1", "C-Systems").locator("[data-b2b-pick]").isChecked());
  assert.ok(await make.isDisabled(), "Needs two");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal(await page.locator("[data-b2b-pick]").count(), 0, "Cancel closes selection");
  await makeB2b(page, "Stage 1", ["C-Systems", "Thiago Genez"]);
  assert.deepEqual(await stageArtists(page, "Stage 1"), ["C-Systems b2b Thiago Genez"]);
  await page.getByRole("button", { name: /^Split/ }).click();
  assert.deepEqual(await stageArtists(page, "Stage 1"), ["C-Systems", "Thiago Genez"]);
  await setTime(stageArtist(page, "Stage 1", "C-Systems"), "22:00", "23:00");
  await setTime(stageArtist(page, "Stage 1", "Thiago Genez"), "23:00", "00:00");
  assert.equal(await warnings.count(), 0, "Back-to-back sets on one stage are not a clash");
  await setTime(stageArtist(page, "Stage 1", "Thiago Genez"), "22:30", "00:00");
  assert.match(
    await warnings.innerText(),
    /C-Systems and Thiago Genez overlap by 30 minutes\.\s*Make it a B2B/
  );
  await page.getByRole("button", { name: "Make it a B2B" }).click();
  assert.deepEqual(await stageArtists(page, "Stage 1"), ["C-Systems b2b Thiago Genez"]);
  const act = stageArtist(page, "Stage 1", "C-Systems b2b Thiago Genez");
  assert.match(await act.innerText(), /–23:00/);
  assert.equal(await warnings.count(), 0);
  assert.equal(await page.locator("[data-action='start-b2b']").count(), 0, "Nobody to join");
  // The B2B name stays on one line wherever the row has room for it (maintainer requirement).
  for (const width of [600, 820, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    const lines = await act
      .locator("h4")
      .evaluate((h) => h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight));
    assert.equal(Math.round(lines), 1, `B2B name wraps at ${width}px`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await setTime(act, "22:00", "00:30");
  assert.match(await act.innerText(), /–00:30/);

  // b2b2b and beyond by ticking more lines.
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("checkbox", { name: "Mr B", exact: true }).check();
  await page.getByRole("checkbox", { name: "SAGO", exact: true }).check();
  await page.getByRole("checkbox", { name: "FROGR", exact: true }).check();
  await page.getByRole("checkbox", { name: "Ask AAA for recommendations", exact: true }).check();
  await page.getByRole("button", { name: "Continue to event" }).click();
  await makeB2b(page, "Stage 1", ["C-Systems b2b Thiago Genez", "Mr B"]);
  const trio = stageArtist(page, "Stage 1", "C-Systems b2b Thiago Genez b2b Mr B");
  assert.match(await trio.innerText(), /–00:30/);
  await trio.locator("[data-action='start-b2b']").click();
  // Q41: a recommendation can join a B2B as well.
  assert.equal(
    await stageArtist(page, "Stage 1", "Artist recommendation").locator("[data-b2b-pick]").count(),
    1
  );
  assert.ok(await trio.locator("[data-b2b-pick]").isChecked());
  await stageArtist(page, "Stage 1", "SAGO").locator("[data-b2b-pick]").check();
  await page.getByRole("button", { name: "Make B2B", exact: true }).click();
  const four = stageArtist(page, "Stage 1", "C-Systems b2b Thiago Genez b2b Mr B b2b SAGO");
  assert.equal(await four.count(), 1);

  // Split keeps each artist's time; Undo restores the act.
  await four.getByRole("button", { name: /^Split/ }).click();
  assert.deepEqual((await stageArtists(page, "Stage 1")).slice(0, 4), [
    "C-Systems",
    "Thiago Genez",
    "Mr B",
    "SAGO",
  ]);
  assert.match(await stageArtist(page, "Stage 1", "SAGO").innerText(), /–00:30/);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal(await four.count(), 1);
  await four.getByRole("button", { name: /^Split/ }).click();
  await makeB2b(page, "Stage 1", ["C-Systems", "Thiago Genez"]);

  // The act moves as one, with its time; a member can still play solo elsewhere.
  await page.getByRole("button", { name: "Add stage" }).click();
  await addToStage(page, "Stage 2", "FROGR");
  const duo = stageArtist(page, "Stage 1", "C-Systems b2b Thiago Genez");
  await moveTo(duo, "Stage 2");
  assert.ok((await stageArtists(page, "Stage 2")).includes("C-Systems b2b Thiago Genez"));
  assert.match(
    await stageArtist(page, "Stage 2", "C-Systems b2b Thiago Genez").innerText(),
    /–00:30/
  );
  await addToStage(page, "Stage 1", "C-Systems");
  await setTime(stageArtist(page, "Stage 1", "C-Systems"), "23:00", "00:00");
  assert.match(
    await page.locator("#timing-1").innerText(),
    /C-Systems’s sets on Stage 1 and Stage 2 overlap by 60 minutes/
  );

  // Event hours: a set past closing or before opening is flagged; after midnight is fine.
  await page.goto("about:blank");
  await page.goto(`${baseUrl}/?stages=plan#event`);
  await page.locator('input[data-bind="event.start"]').fill("22:00");
  await page.locator('input[data-bind="event.end"]').fill("02:00");
  await setTime(stageArtist(page, "Stage 1", "C-Systems"), "23:00", "01:00");
  assert.equal(await warnings.count(), 0);
  await setTime(stageArtist(page, "Stage 1", "Thiago Genez"), "01:30", "03:00");
  assert.match(
    await warnings.innerText(),
    /Thiago Genez plays outside the event hours \(22:00–02:00\)/
  );
  await setTime(stageArtist(page, "Stage 1", "Thiago Genez"), "21:00", "22:00");
  assert.equal(await warnings.filter({ hasText: "Outside event hours" }).count(), 1);
  await context.close();
}

{
  // Q41: two recommendations can play B2B with each other, and the act keeps both notes' slots.
  const { context, page } = await openPrototype({ width: 1440, height: 1000 }, "dark");
  await page.goto(baseUrl);
  await page.getByRole("checkbox", { name: "Ask AAA for recommendations", exact: true }).check();
  await page.getByRole("button", { name: "One more recommendation" }).click();
  await page.getByRole("button", { name: "Continue to event" }).click();
  await makeB2b(page, "Stage 1", ["Recommendation 1", "Recommendation 2"]);
  assert.deepEqual(await stageArtists(page, "Stage 1"), ["Recommendation 1 b2b Recommendation 2"]);
  await context.close();
}

{
  // Width sweep: every 10 px from 320 to 1920 on every step, not a handful of device sizes.
  // Fails on page overflow, controls spilling out of their panel, button labels wrapping,
  // and a B2B or artist name wrapping when its row has room for it.
  const { context, page } = await openPrototype({ width: 1440, height: 1000 }, "dark");
  await page.goto(baseUrl);
  for (const artist of ["C-Systems", "Thiago Genez", "Xijaro & Pitch", "SAGO"])
    await page.getByRole("checkbox", { name: artist, exact: true }).check();
  await page.getByRole("checkbox", { name: "Ask AAA for recommendations", exact: true }).check();
  const steps = {};
  steps.artists = page.url();
  await page.getByRole("button", { name: "Continue to event" }).click();
  await makeB2b(page, "Stage 1", ["C-Systems", "Thiago Genez", "Xijaro & Pitch"]);
  await page.getByRole("button", { name: "Add stage" }).click();
  await addToStage(page, "Stage 2", "SAGO");
  const problems = [];
  const sweep = async (label) => {
    for (let width = 320; width <= 1920; width += 10) {
      await page.setViewportSize({ width, height: 900 });
      const found = await page.evaluate(() => {
        const issues = [];
        if (document.documentElement.scrollWidth > innerWidth) issues.push("page scrolls sideways");
        // Count text lines only (icons sit at a different top), merging tops within 6 px.
        const lines = (element) => {
          const tops = [];
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
          while (walker.nextNode()) {
            if (!walker.currentNode.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(walker.currentNode);
            for (const rect of range.getClientRects()) if (rect.width) tops.push(rect.top);
          }
          tops.sort((a, b) => a - b);
          return tops.filter((top, index) => index === 0 || top - tops[index - 1] > 6).length;
        };
        for (const button of document.querySelectorAll("#workArea button, .step-navigation a")) {
          if (button.offsetParent && lines(button) > 1) issues.push(`button wraps: "${button.textContent.trim()}"`);
        }
        for (const control of document.querySelectorAll("#workArea :is(button, select, input)")) {
          const panel = control.closest(".panel, .stage-card, .review-section");
          if (!panel || !control.offsetParent) continue;
          const a = control.getBoundingClientRect();
          const b = panel.getBoundingClientRect();
          if (a.left < b.left - 1 || a.right > b.right + 1) issues.push(`spills out: ${control.outerHTML.slice(0, 60)}`);
        }
        // Alignment: same-kind time fields line up across rows, labels sit over their fields,
        // and each row's start and length share a top edge.
        const left = (element) => Math.round(element.getBoundingClientRect().left);
        const top = (element) => Math.round(element.getBoundingClientRect().top);
        for (const card of document.querySelectorAll(".stage-card")) {
          for (const kind of ["start", "length"]) {
            const fields = [...card.querySelectorAll(`[data-set-time="${kind}"]`)];
            if (new Set(fields.map(left)).size > 1) issues.push(`${kind} fields not aligned across rows`);
          }
          for (const label of card.querySelectorAll(".time-input")) {
            const field = label.querySelector("input, select");
            if (left(label.querySelector("span")) !== left(field)) issues.push("time label not aligned with its field");
          }
          // Above the phone layout, the summary text and any open Set details start under the name.
          const textLeft = (element) => {
            const range = document.createRange();
            range.selectNodeContents(element);
            return Math.round(range.getClientRects()[0]?.left ?? -1);
          };
          if (innerWidth > 600)
            for (const row of card.querySelectorAll(".stage-artist")) {
              const name = left(row.querySelector("h4"));
              if (Math.abs(name - textLeft(row.querySelector("[data-set-summary]"))) > 1)
                issues.push("summary not under the name");
              const start = row.querySelector('[data-set-time="start"]');
              if (start && Math.abs(name - left(start)) > 1) issues.push("Set details not under the name");
            }
          for (const times of card.querySelectorAll(".set-times")) {
            const start = times.querySelector('[data-set-time="start"]');
            const length = times.querySelector('[data-set-time="length"]');
            if (top(start) !== top(length)) issues.push("start and length on different lines");
          }
        }
        for (const part of document.querySelectorAll(".name-part, .summary-part"))
          if (lines(part) > 1) issues.push(`text split mid-name: "${part.textContent}"`);
        for (const controls of document.querySelectorAll(".set-controls")) {
          const tops = [...controls.children].map((child) => Math.round(child.getBoundingClientRect().top));
          if (new Set(tops).size > 1) issues.push(`row buttons split across lines: ${controls.getAttribute("aria-label")}`);
        }
        for (const name of document.querySelectorAll(".stage-artist h4")) {
          const heading = name.closest(".set-artist-heading");
          const row = name.closest(".stage-artist");
          // Room = row width minus portraits and gaps; if the name fits there it must not wrap.
          const controls = row.querySelector(".set-controls");
          const sameLine = controls && Math.abs(controls.getBoundingClientRect().top - row.getBoundingClientRect().top) < 20;
          const room =
            row.clientWidth -
            (name.getBoundingClientRect().left - row.getBoundingClientRect().left) -
            16 -
            (sameLine ? controls.getBoundingClientRect().width + 12 : 0);
          const natural = (() => {
            const probe = name.cloneNode(true);
            probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;width:auto";
            heading.append(probe);
            const width = probe.getBoundingClientRect().width;
            probe.remove();
            return width;
          })();
          if (natural <= room && lines(name) > 1) issues.push(`name wraps with room: "${name.textContent}"`);
        }
        return issues;
      });
      for (const issue of found) problems.push(`${label} @ ${width}px: ${issue}`);
    }
  };
  await stageArtist(page, "Stage 1", "SAGO").locator("[data-action='open-details']").click();
  await stageArtist(page, "Stage 1", "SAGO").locator('[data-set-field="band"]').selectOption("custom");
  await sweep("Event");
  await page.setViewportSize({ width: 1440, height: 900 });
  await stageArtist(page, "Stage 1", "SAGO").locator("[data-action='start-b2b']").click().catch(() => {});
  await sweep("Event while selecting a B2B");
  await page.getByRole("button", { name: "Cancel", exact: true }).click().catch(() => {});
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Next: budget" }).click();
  await sweep("Budget");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Next: contact" }).click();
  await page.getByRole("button", { name: "Review enquiry" }).click();
  await sweep("Contact with errors");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('[data-bind="contact.name"]').fill("Test Promoter");
  await page.locator('[data-bind="contact.email"]').fill("promoter@example.org");
  await page.getByRole("button", { name: "Review enquiry" }).click();
  await sweep("Review");
  await page.goto(steps.artists);
  await sweep("Artists");
  const unique = [...new Set(problems.map((problem) => problem.replace(/ @ \d+px/, "")))];
  assert.equal(problems.length, 0, `Width sweep found ${problems.length} problems:\n${unique
    .map((problem) => {
      const widths = problems.filter((item) => item.replace(/ @ \d+px/, "") === problem).map((item) => item.match(/@ (\d+)px/)[1]);
      return `${problem} (${widths[0]}–${widths.at(-1)}px, ${widths.length} widths)`;
    })
    .join("\n")}`);
  await context.close();
}

await browser.close();

console.log("Booking Concierge prototype verification passed.");
