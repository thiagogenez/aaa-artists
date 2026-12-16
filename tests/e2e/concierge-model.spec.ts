// Random walks over the booking stage plan (#212, #226), seeded so any failure replays.
// 1. Model: thousands of sequences of every action the Event step offers (add and remove stages,
//    add an artist or a whole B2B, remove, move, join and split acts, set times), with the plan's
//    rules checked after each one. Needs no browser, so it runs on one project.
// 2. Browser: random clicks on every enabled control of the stage plan, checking the same rules
//    on the saved draft after each click, and that the page throws no error.
// In both, the Worker must accept every plan the form lets through.
import { expect, type Page, test } from "playwright/test";
import {
  type Concierge,
  addSlot,
  addStage,
  addToStage,
  advisories,
  b2bOptions,
  emptyConcierge,
  enquiryPayload,
  eventProblem,
  joinActs,
  MAX_STAGES,
  moveAct,
  removeFromStage,
  removeStage,
  splitAct,
  updateSet,
} from "../../app/contact/concierge/model";
import { BOOKING_LIMITS } from "../../config/booking.js";
import { validatePayload } from "../../worker/index.js";

const WALKS = 3000;
const CLICK_WALKS = 4;
const CLICKS = 50;
const DRAFT_KEY = "aaa-booking-draft-v2";
const STEPS = 60;
const ARTISTS = ["C-Systems", "DIM3NSION", "SAGO", "Steve Dekay", "Thiago Genez", "Mr B"];
const TIMES = ["", "21:00", "22:00", "22:30", "23:00", "00:00", "01:45"];
const LENGTHS = ["", "60", "90", "120"];

/** mulberry32: small, seeded and good enough to make every failure reproducible. */
function random(seed: number) {
  let value = seed;
  return () => {
    value = (value + 0x6d2b79f5) | 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const allSets = (state: Concierge) =>
  state.slots.flatMap((slot) => slot.sets.map((set) => ({ slot, set })));

/** Rules every reachable plan keeps; returns the first one broken. */
function brokenRule(state: Concierge): string | null {
  const stageIds = state.stages.map((stage) => stage.id);
  if (!stageIds.length || stageIds.length > MAX_STAGES) return "stage count out of range";
  if (new Set(stageIds).size !== stageIds.length) return "duplicate stage id";
  if (state.slots.some((slot) => !slot.sets.length)) return "an artist has no set";
  const sets = allSets(state);
  if (sets.length > BOOKING_LIMITS.sets) return "more sets than the limit";
  const ids = sets.map(({ set }) => set.id);
  if (new Set(ids).size !== ids.length) return "duplicate set id";
  if (ids.some((id) => id >= state.nextSet)) return "set id not below nextSet";
  if (sets.some(({ set }) => !stageIds.includes(set.stage))) return "set on a missing stage";
  const groups = new Map<number, typeof sets>();
  for (const entry of sets)
    if (entry.set.b2b !== null)
      groups.set(entry.set.b2b, [...(groups.get(entry.set.b2b) ?? []), entry]);
  for (const members of groups.values()) {
    if (members.length < 2) return "B2B with one member";
    if (new Set(members.map(({ set }) => set.stage)).size > 1) return "B2B across stages";
    if (new Set(members.map(({ slot }) => slot.id)).size !== members.length)
      return "artist in B2B with themselves";
    const [first, ...rest] = members.map(({ set }) => `${set.start}|${set.length}`);
    if (rest.some((other) => other !== first)) return "B2B members with different times";
  }
  return null;
}

function pick<T>(next: () => number, items: T[]): T | undefined {
  return items[Math.floor(next() * items.length)];
}

function walk(seed: number) {
  const next = random(seed);
  const log: string[] = [];
  let state = emptyConcierge();
  state = { ...state, event: { ...state.event, date: "2027-06-01" } };
  const requests = 1 + Math.floor(next() * 5);
  for (let index = 0; index < requests; index += 1)
    state = addSlot(state, next() < 0.75 ? ARTISTS[index] : "");
  for (let step = 0; step < STEPS; step += 1) {
    const stage = pick(next, state.stages)?.id ?? 0;
    const set = pick(next, allSets(state))?.set.id ?? 0;
    const actions: Record<string, () => Concierge> = {
      addStage: () => addStage(state),
      removeStage: () => removeStage(state, stage),
      addArtist: () => addToStage(state, stage, [pick(next, state.slots)?.id ?? 0]),
      addB2b: () =>
        addToStage(
          state,
          stage,
          (pick(next, b2bOptions(state)) ?? []).map((slot) => slot.id)
        ),
      remove: () => removeFromStage(state, set),
      move: () => moveAct(state, set, stage),
      join: () => {
        const sameStage = allSets(state).filter(
          (entry) => entry.set.stage === allSets(state).find((e) => e.set.id === set)?.set.stage
        );
        const others = [pick(next, sameStage)?.set.id ?? 0, pick(next, sameStage)?.set.id ?? 0];
        return joinActs(state, [set, ...others]);
      },
      split: () => splitAct(state, set),
      time: () =>
        updateSet(state, set, {
          start: pick(next, TIMES) ?? "",
          length: pick(next, LENGTHS) ?? "",
        }),
    };
    const name = pick(next, Object.keys(actions)) as string;
    log.push(`${name}(stage ${stage}, set ${set})`);
    state = actions[name]();
    const broken = brokenRule(state);
    if (broken) return { seed, broken, log };
    // Notices never break, and the same notice is never told twice.
    const texts = advisories(state).map((notice) => notice.text);
    const repeated = texts.find((text, index) => texts.indexOf(text) !== index);
    if (repeated) return { seed, broken: `repeated notice: ${repeated}`, log };
  }
  const broken = workerVerdict(state);
  return broken ? { seed, broken, log } : null;
}

/** The form sends only a plan without an empty stage, and the Worker must accept that plan. */
function workerVerdict(state: Concierge): string | null {
  const payload = {
    ...enquiryPayload(state, {
      submissionId: "00000000-0000-4000-8000-000000000000",
      turnstileToken: "token",
      website: "",
    }),
    name: "Test Organiser",
    email: "organiser@example.com",
  };
  const accepted = validatePayload(payload);
  if (eventProblem(state) ? accepted : !accepted)
    return eventProblem(state) ? "Worker accepted an empty stage" : "Worker rejected the plan";
  if (accepted && accepted.bookings.length !== allSets(state).length) return "payload lost a set";
  return null;
}

test("every random sequence of stage actions keeps the plan valid (#226)", ({
  browserName: _browser,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop-chromium",
    "Pure model check; one project is enough."
  );
  const failures = [];
  for (let seed = 1; seed <= WALKS && failures.length < 3; seed += 1) {
    const failure = walk(seed);
    if (failure) failures.push(failure);
  }
  expect(failures, JSON.stringify(failures[0], null, 2)).toEqual([]);
});

const CONTROLS =
  '.stage-plan :is(button:not([disabled]), select, input[type="checkbox"]:not([disabled]), input[type="time"])';

/** Clicks, picks or types into one random enabled control and names what it did. */
async function randomAction(page: Page, next: () => number): Promise<string> {
  // Only what a finger can reach: a control under an open menu is not tappable, so draw again.
  const all = page.locator(CONTROLS);
  const count = await all.count();
  let control = all.first();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    control = all.nth(Math.floor(next() * count));
    const reachable = await control.evaluate((element) => {
      if (!element.getClientRects().length) return false;
      element.scrollIntoView({ block: "center" });
      const box = element.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return Boolean(top && (top === element || element.contains(top)));
    });
    if (reachable) break;
  }
  const { tag, label } = await control.evaluate((element) => ({
    tag: `${element.tagName}${element.getAttribute("type") ? `:${element.getAttribute("type")}` : ""}`,
    label: element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "",
  }));
  if (tag === "SELECT") {
    const values = await control
      .locator("option")
      .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
    const value = pick(next, values) ?? "";
    await control.selectOption(value, { timeout: 5_000 });
    return `select "${label}" = "${value}"`;
  }
  if (tag === "INPUT:time") {
    const time = pick(next, TIMES.filter(Boolean)) ?? "22:00";
    await control.fill(time, { timeout: 5_000 });
    return `time "${label}" = ${time}`;
  }
  await control.click({ timeout: 5_000 });
  return `click "${label}"`;
}

test("random clicks through the stage plan keep the plan valid (#226)", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name === "tablet-webkit",
    "Desktop and phone layouts cover the controls."
  );
  test.setTimeout(240_000);
  const errors: string[] = [];
  // WebKit reports the route prefetches a reload cancels; they are not errors of the form.
  const record = (text: string) => {
    if (!/access control checks/.test(text)) errors.push(text);
  };
  page.on("pageerror", (error) => record(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") record(message.text());
  });
  for (let seed = 1; seed <= CLICK_WALKS; seed += 1) {
    const next = random(seed * 7919);
    await page.goto("/contact");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.locator("form.work-area")).toBeVisible({ timeout: 15_000 });
    const chosen = ARTISTS.filter(() => next() < 0.6).slice(0, 4);
    for (const name of chosen.length ? chosen : ARTISTS.slice(0, 2))
      await page
        .getByRole("list", { name: "Artists" })
        .getByRole("checkbox", { name, exact: true })
        .check();
    if (next() < 0.5) {
      await page.getByRole("checkbox", { name: "Ask AAA for recommendations" }).check();
      await page.getByRole("button", { name: "One more recommendation" }).click();
    }
    await page.getByRole("button", { name: "Continue to event" }).click();
    const log: string[] = [];
    for (let step = 0; step < CLICKS; step += 1) {
      log.push(await randomAction(page, next));
      // The draft is saved after React commits the change.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      );
      const draft = JSON.parse(
        (await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)) ?? "null"
      ) as Concierge;
      const broken = brokenRule(draft);
      expect(broken, `seed ${seed}:\n${log.join("\n")}`).toBeNull();
    }
    const draft = JSON.parse(
      (await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)) ?? "null"
    ) as Concierge;
    expect(workerVerdict(draft), `seed ${seed}:\n${log.join("\n")}`).toBeNull();
  }
  expect(errors).toEqual([]);
});
