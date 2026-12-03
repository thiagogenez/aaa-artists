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

async function openTime(row) {
  const button = row.locator("[data-action='edit-time']");
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  return row.locator(".set-editor");
}

async function moveTo(row, label) {
  await row.locator("[data-move-set]").selectOption({ label });
}

async function addToStage(page, stage, artist) {
  await stageCard(page, stage).locator("[data-add-artist]").selectOption({ label: artist });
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
    .getByRole("checkbox", { name: "Ask AAA for a recommendation", exact: true });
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
  const request = page.getByRole("region", { name: "Artist recommendation", exact: true });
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
  await request.getByLabel("What sound do you have in mind?").fill("Melodic opening set");
  await page.waitForFunction(() => {
    const note = document.activeElement;
    const rect = note.getBoundingClientRect();
    return (
      note.matches("textarea") &&
      rect.top >= document.querySelector(".site-header").getBoundingClientRect().bottom &&
      rect.bottom <= document.querySelector(".quote-continue").getBoundingClientRect().top
    );
  });
  assert.equal(await page.getByRole("slider").count(), 0);
  await page.screenshot({ path: `.impeccable/review/${capture.name}-chosen.png` });
  await request.getByText("Set preferences", { exact: true }).focus();
  await page.keyboard.press("Enter");
  await request.getByLabel("Lineup role").selectOption("Opening");
  assert.doesNotMatch(await request.innerText(), /\boptional\b/i);
  assert.equal(await request.locator(":required").count(), 0);
  for (const element of await request
    .locator(".editor-fields select, textarea")
    .all()) {
    const box = await element.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= capture.width);
  }
  await page.screenshot({ path: `.impeccable/review/${capture.name}-edit.png`, fullPage: true });
  await request.locator(".request-preferences > summary").click();
  assert.equal(await request.locator(".preference-value").innerText(), "Opening");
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
  assert.equal(
    await request.getByLabel("What sound do you have in mind?").inputValue(),
    "Melodic opening set"
  );
  assert.equal(await request.locator(".preference-value").innerText(), "Opening");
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
  const recommendation = eventPage.getByRole("checkbox", { name: "Ask AAA for a recommendation" });
  const soundNote = eventPage.getByLabel("What sound do you have in mind?");
  if (capture.width <= 980) {
    await recommendation.tap();
    await soundNote.tap();
  } else {
    await recommendation.check();
    await soundNote.focus();
  }
  await eventPage.keyboard.type("Deep opening for a club night");
  const visibleWhileTyping = await soundNote.evaluate(async (note) => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const rect = note.getBoundingClientRect();
    return (
      document.activeElement === note &&
      rect.top >= document.querySelector(".site-header").getBoundingClientRect().bottom &&
      rect.bottom <= document.querySelector(".quote-continue").getBoundingClientRect().top
    );
  });
  assert.ok(visibleWhileTyping, `${capture.name}: note hidden after typing`);
  await eventPage.getByRole("button", { name: "Continue to event" }).click();
  await eventPage.getByRole("heading", { name: "Tell us about the event" }).waitFor();
  assert.equal(await eventPage.locator(".event-panel").count(), 4);
  assert.equal(await eventPage.locator(".event-panel > .panel-header").count(), 4);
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
  assert.ok(
    eventPanelBoxes[0].height < 220,
    "Unconfirmed date and time should occupy two compact rows"
  );
  assert.equal(
    await eventPage.getByLabel("Country", { exact: true }).getAttribute("placeholder"),
    "e.g. Germany"
  );
  await eventPage.getByRole("heading", { name: "Date & time" }).waitFor();
  await eventPage.getByRole("heading", { name: "Event identity" }).waitFor();
  await eventPage.getByRole("heading", { name: "Location" }).waitFor();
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
  await csTime.getByLabel("Estimated start").fill("22:12");
  await csTime.getByLabel("Estimated finish").fill("23:16");
  assert.match(await csMain.innerText(), /22:12–23:16/);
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
  assert.match(await csMain.innerText(), /22:12–23:16/);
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
  assert.equal(await csMain.locator("[data-move-set]").count(), 0, "No stage left to move to");
  await nameStage(eventPage, 1, "Psy room", "350");
  const csPsy = stageArtist(eventPage, "Stage 2", "C-Systems");
  const second = await openTime(csPsy);
  const secondStart = second.getByLabel("Estimated start"),
    secondEnd = second.getByLabel("Estimated finish");
  await secondStart.fill("22:13");
  await secondEnd.fill("23:14");
  const warning = eventPage.locator("#timing-1 [data-timing-kind]");
  assert.match(
    await warning.innerText(),
    /C-Systems.*Main stage and Psy room overlap by 61 minutes/
  );
  assert.equal(await secondEnd.evaluate((input) => document.activeElement === input), true);
  await eventPage
    .locator("#stage-details")
    .screenshot({ path: `.impeccable/review/${capture.name}-overlap.png` });
  await secondEnd.fill("");
  assert.match(await warning.innerText(), /overlap\./);
  await secondStart.fill("23:16");
  assert.match(await warning.innerText(), /just as/);
  await secondStart.fill("23:31");
  assert.match(await warning.innerText(), /15 minutes between Main stage and Psy room/);
  await eventPage
    .locator("#stage-details")
    .screenshot({ path: `.impeccable/review/${capture.name}-short-gap.png` });
  await secondStart.fill("23:32");
  assert.equal(await warning.count(), 0);
  const firstTime = await openTime(csMain);
  await firstTime.getByLabel("Estimated finish").fill("23:55");
  await openTime(csPsy);
  await secondStart.fill("00:05");
  assert.match(await warning.innerText(), /10 minutes between Main stage and Psy room/);
  await openTime(csMain);
  await firstTime.getByLabel("Estimated finish").fill("00:20");
  await openTime(csPsy);
  await secondEnd.fill("01:00");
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
  await openTime(csPsy);
  await eventPage.getByRole("button", { name: "Next: budget" }).click();
  await eventPage.getByRole("button", { name: "Back", exact: true }).click();
  await eventPage.waitForFunction(() => document.activeElement?.id === "set-1-2-time");
  assert.equal(await secondEnd.inputValue(), "01:00");
  await eventPage.getByRole("button", { name: "Back", exact: true }).click();
  await eventPage.getByRole("checkbox", { name: "C-Systems" }).uncheck();
  await eventPage.getByRole("button", { name: "Undo", exact: true }).click();
  await eventPage.getByRole("button", { name: "Continue to event" }).click();
  assert.match(await csPsy.innerText(), /00:05–01:00/);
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
  assert.deepEqual(await thiagoTent.locator("[data-move-set] option").allTextContents(), [
    "Move to…",
    "Main room",
  ]);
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
  assert.equal(await stageNameInput("Stage 2").inputValue(), "Club");
  assert.match(
    await stageArtist(eventPage, "Stage 2", "Thiago Genez").innerText(),
    /23:00–00:00/
  );
  await eventPage.locator('[data-action="undo-stage-removal"]').click();
  assert.equal(await stageNameInput("Stage 2").inputValue(), "Psy");
  assert.equal(await stageNameInput("Stage 3").inputValue(), "Club");
  await removeStageCard(eventPage, "Stage 3");
  assert.deepEqual(await stageArtists(eventPage, "Stage 1"), ["C-Systems", "Thiago Genez"]);
  assert.match(
    await stageArtist(eventPage, "Stage 1", "Thiago Genez").innerText(),
    /23:00–00:00/,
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
  assert.equal(await demo.getByRole("combobox").count(), 0);
  assert.equal(await demo.getByRole("button", { name: "Remove stage" }).count(), 0);
  assert.equal(await eventPage.locator("#add-stage-hint").count(), 0);
  await demo.screenshot({ path: `.impeccable/review/${capture.name}-shared-default.png` });
  const thiagoMain = stageArtist(eventPage, "Stage 1", "Thiago Genez");
  await (await openTime(thiagoMain)).getByLabel("Estimated start").fill("23:00");
  await add.press("Enter");
  assert.equal(await title.innerText(), "Where will each artist play?");
  await moveTo(thiagoMain, "Stage 2");
  const thiagoSecond = stageArtist(eventPage, "Stage 2", "Thiago Genez");
  assert.match(await thiagoSecond.innerText(), /23:00/);
  assert.equal(await eventPage.evaluate(() => document.activeElement.id), "set-2-2-time");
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
  await addToStage(eventPage, "Stage 3", "Thiago Genez");
  const thiagoThird = stageArtist(eventPage, "Stage 3", "Thiago Genez");
  assert.equal(await thiagoThird.locator("[data-action='edit-time']").innerText(), "Estimated time");
  await eventPage.getByRole("button", { name: "Back", exact: true }).click();
  await eventPage.getByRole("checkbox", { name: "Mr B", exact: true }).check();
  await eventPage.getByRole("button", { name: "Continue to event" }).click();
  assert.deepEqual(await stageArtists(eventPage, "Stage 1"), ["C-Systems", "Mr B"]);
  const firstPicker = await stageArtist(eventPage, "Stage 1", "C-Systems")
    .locator("[data-move-set]")
    .boundingBox();
  const secondPicker = await stageArtist(eventPage, "Stage 1", "Mr B")
    .locator("[data-move-set]")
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
    /Stages\s+Stage 1 \(200–300 people\) · Stage 2 · Stage 3/
  );
  const reviewed = eventPage.locator(".review-lineup li");
  assert.match(await reviewed.filter({ hasText: "C-Systems" }).innerText(), /Stage 1/);
  assert.match(
    await reviewed.filter({ hasText: "Thiago Genez" }).innerText(),
    /Stage 2 · Est\. 23:00/
  );
  await eventPage.getByRole("button", { name: "Edit stages and set times" }).click();
  await eventPage.waitForFunction(() => document.activeElement.id === "stage-layout-title");
  await (await openTime(thiagoSecond)).getByLabel("Estimated start").fill("23:15");
  await eventPage.getByRole("button", { name: "Review, step 5 of 5" }).click();
  assert.match(
    await reviewed.filter({ hasText: "Thiago Genez" }).innerText(),
    /Stage 2 · Est\. 23:15/
  );
  await eventContext.close();
}

const { context, page } = await openPrototype({ width: 1280, height: 900 }, "dark");

const recommendOnly = page.getByRole("checkbox", { name: "Ask AAA for a recommendation" });
await recommendOnly.check();
await page.getByRole("button", { name: "Continue to event" }).click();
assert.equal(new URL(page.url()).hash, "#event");
await page.goto(`${baseUrl}/?artist=C-Systems`);
const known = page
  .locator(".roster-row")
  .filter({ has: page.getByRole("checkbox", { name: "C-Systems" }) });
assert.equal(await known.getByRole("checkbox").isChecked(), true);
await known.locator(".request-preferences > summary").click();
assert.doesNotMatch(await known.innerText(), /\boptional\b/i);
await known.locator('[data-slot-bind="role"]').selectOption("Headline");
await known.locator('[data-slot-bind="energy"]').selectOption("Driving");
await known.locator(".request-preferences > summary").click();
await recommendOnly.check();
const help = page.getByRole("region", { name: "Artist recommendation", exact: true });
await help.locator(".request-preferences > summary").click();
await help.getByLabel("What sound do you have in mind?").fill("Melodic trance for the opening set");
// BPM uses two native selects; "Any" leaves that end open and a reversed range is swapped.
const bpmMin = help.locator('[data-slot-bind="bpmMin"]');
const bpmMax = help.locator('[data-slot-bind="bpmMax"]');
assert.equal(await page.getByRole("slider").count(), 0);
assert.equal(await bpmMin.inputValue(), "");
await bpmMin.selectOption("150");
assert.equal(await help.locator(".preference-value").innerText(), "From 150 BPM");
await bpmMax.selectOption("140");
assert.deepEqual([await bpmMin.inputValue(), await bpmMax.inputValue()], ["140", "150"]);
assert.equal(await help.locator(".preference-value").innerText(), "140–150 BPM");
await help.locator(".request-preferences > summary").click();
await page.getByRole("checkbox", { name: "FROGR" }).check();
const frog = page
  .locator(".roster-row")
  .filter({ has: page.getByRole("checkbox", { name: "FROGR" }) });
await known.locator(".request-preferences > summary").click();
await frog.locator(".request-preferences > summary").click();
assert.equal(
  await known.locator(".request-preferences").evaluate((details) => details.open),
  false,
  "Opening one artist's preferences closes the others"
);
assert.equal(await page.locator(".request-preferences[open]").count(), 1);
assert.equal(await frog.getByText("Change artist", { exact: true }).count(), 0);
assert.match(await known.locator(".preference-value").innerText(), /Headline · Driving/);
await page.getByRole("checkbox", { name: "FROGR" }).uncheck();
await page.getByRole("checkbox", { name: "Krevix" }).check();
const third = page
  .locator(".roster-row")
  .filter({ has: page.getByRole("checkbox", { name: "Krevix" }) });
await third.locator(".request-preferences > summary").click();
await third.locator('[data-slot-bind="role"]').selectOption("Support");
await third.locator('[data-slot-bind="energy"]').selectOption("Driving");
await page.getByRole("button", { name: "Continue to event" }).click();
assert.equal(await page.getByText("Event so far", { exact: true }).count(), 0);
const timeMode = page.getByRole("combobox", { name: "Time", exact: true });
const dateMode = page.getByRole("combobox", { name: "Date", exact: true });
assert.equal(await timeMode.inputValue(), "tbc");
assert.equal(await page.locator('input[data-bind="event.start"]').count(), 0);

await dateMode.selectOption("confirmed");
await page.getByRole("button", { name: "Next: budget" }).click();
await page.waitForFunction(() => document.activeElement.id === "event-date");
assert.match(await page.locator("#event-date-error").innerText(), /enter the date/i);
await page.locator('input[data-bind="event.date"]').fill("2026-12-01");
assert.equal(await page.locator("#event-date-error").count(), 0);
await dateMode.selectOption("tbc");
await dateMode.selectOption("confirmed");
assert.equal(await page.locator('input[data-bind="event.date"]').inputValue(), "2026-12-01");
await page.locator('input[data-bind="event.name"]').fill("AAA Winter Session");
await page.locator('input[data-bind="event.country"]').fill("Netherlands");
await page.locator('input[data-bind="event.city"]').fill("Amsterdam");

await page.getByRole("button", { name: "Add stage", exact: true }).click();
await nameStage(page, 0, "Main stage", "2,000");
await nameStage(page, 1, "Psy", "300");
const csStages = stageArtist(page, "Stage 1", "C-Systems");
await (await openTime(csStages)).getByLabel("Estimated start").fill("22:00");
await moveTo(stageArtist(page, "Stage 1", "Krevix"), "Psy");
const krevixTime = await openTime(stageArtist(page, "Stage 2", "Krevix"));
await krevixTime.getByLabel("Estimated start").fill("22:00");
assert.equal(
  await page.locator("[data-timing-kind]").count(),
  0,
  "Different artists can play concurrently"
);
await krevixTime.getByLabel("Estimated start").fill("23:30");
await krevixTime.getByLabel("Estimated finish").fill("01:00");
const helpSet = await openTime(stageArtist(page, "Stage 1", "Artist recommendation"));
await helpSet.getByLabel("Estimated start").fill("19:45");
await timeMode.selectOption("confirmed");
await page.locator('input[data-bind="event.start"]').fill("21:00");
await page.locator('input[data-bind="event.end"]').fill("02:00");
await timeMode.selectOption("tbc");
assert.equal(await page.locator('input[data-bind="event.start"]').count(), 0);
await timeMode.selectOption("confirmed");
assert.equal(await page.locator('input[data-bind="event.start"]').inputValue(), "21:00");
assert.equal(await page.locator('input[data-bind="event.end"]').inputValue(), "02:00");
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
await page.locator('select[data-bind="contact.whatsappMode"]').selectOption("different");
await page.locator('input[data-bind="contact.whatsapp"]').fill("+31612345678");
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
  /Main stage · Est\. 22:00/i
);
assert.match(
  await reviewArtists.filter({ hasText: "Krevix" }).innerText(),
  /Psy · Est\. 23:30–01:00 \(\+1 day\)/i
);
assert.match(
  await reviewArtists.filter({ hasText: "Artist recommendation" }).innerText(),
  /Main stage · Est\. 19:45/i
);
assert.match(reviewText, /Stages\s+Main stage \(2,000 people\) · Psy \(300 people\)/);
assert.match(await page.locator(".step-header p").innerText(), /Check everything before you send it/);
assert.match(reviewText, /21:00–02:00/);
assert.match(reviewText, /Headline · Driving/i);
assert.match(reviewText, /140–150 BPM/);
assert.doesNotMatch(reviewText, /min preferred/);
assert.match(reviewText, /Melodic trance for the opening set/);
assert.match(reviewText, /ACME Events/);
assert.match(reviewText, /\+31 612345678/);
assert.doesNotMatch(reviewText, /running order|agenda/i);
assert.equal(await page.getByRole("heading", { name: "Set times", exact: true }).count(), 0);
assert.deepEqual(await page.locator(".review-header h2").allTextContents(), [
  "Artist lineup",
  "Event",
  "Total budget",
  "Contact",
]);
assert.match(reviewText, /WhatsApp\s+\+31612345678/i);

await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
await page.screenshot({ path: ".impeccable/review/prototype-review-dark.png", fullPage: true });
await page.getByRole("button", { name: "Event, step 2 of 5" }).click();
await dateMode.selectOption("tbc");
await timeMode.selectOption("tbc");

await addToStage(page, "Stage 2", "C-Systems");
await (await openTime(stageArtist(page, "Stage 2", "C-Systems")))
  .getByLabel("Estimated finish")
  .fill("21:50");
await page.getByRole("button", { name: "Review, step 5 of 5" }).click();
assert.match(
  await page.locator("[data-timing-kind]").innerText(),
  /C-Systems has 10 minutes between Psy and Main stage/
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
const another = page.getByRole("button", { name: "Add another recommendation" });
for (let i = 0; i < 4; i++) await another.click();
assert.equal(await another.isDisabled(), true);
assert.equal(await page.getByRole("checkbox", { name: "Recommendation 5" }).isChecked(), true);
const secondNote = page.getByRole("region", { name: "Recommendation 2" }).getByRole("textbox");
await secondNote.fill("Opening set");
const secondChoice = page.getByRole("checkbox", { name: "Recommendation 2", exact: true });
const secondId = await secondChoice.getAttribute("id");
await secondChoice.press("Space");
assert.equal(await page.locator(`#${secondId}`).count(), 0);
assert.equal(await page.getByRole("checkbox", { checked: true }).count(), 11);
await page.getByRole("button", { name: "Undo", exact: true }).click();
assert.equal(await secondNote.inputValue(), "Opening set");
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
assert.equal(await page.locator("#stage-plan-body").getByRole("checkbox").count(), 0);
await page.getByRole("button", { name: "Next: budget" }).click();
await page.getByRole("button", { name: "Back", exact: true }).click();
assert.equal(await page.locator("#stage-layout-title").innerText(), "Your artists share one stage");
assert.equal(
  await page.locator("[data-venue-stage]").getByLabel("Stage name").inputValue(),
  "Main"
);
await context.close();

await browser.close();

console.log("Booking Concierge prototype verification passed.");
