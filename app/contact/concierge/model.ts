// Booking Concierge state and rules (#107, #212), kept free of React so every step, the draft
// and the submitted payload share one definition. An enquiry plans one or more stages; each
// requested artist (a slot) has one or more sets, on any stages, and a B2B joins sets on one
// stage. An artist may play solo and B2B on the same stage; clashes are flagged once both sets
// have a time.
import {
  BOOKING_LIMITS,
  E164_PATTERN,
  EMAIL_PATTERN,
  TIME_PATTERN,
  finishAfter,
  tempoLabel,
} from "@/config/booking";

export type SetDetails = {
  start: string;
  length: string;
  role: string;
  style: string;
  tempoBand: string;
  bpmMin: string;
  bpmMax: string;
};

/** One set on one stage, with an id that never changes. Sets sharing a `b2b` group are one act. */
export type StageSet = SetDetails & { id: number; stage: number; b2b: number | null };

export type Slot = {
  id: number;
  kind: "artist" | "recommendation";
  artist: string;
  note: string;
  sets: StageSet[];
};

/** Stage ids never change and labels never repeat, so removing one never renames another. */
export type Stage = { id: number; label: string; name: string; capacity: string };

export type EventInfo = {
  date: string;
  start: string;
  end: string;
  country: string;
  city: string;
  venue: string;
  name: string;
  type: string;
  ticketing: string;
  lineup: string;
};

export type ContactInfo = {
  name: string;
  email: string;
  company: string;
  phone: string;
  whatsappSame: boolean;
  whatsappOtherOpen: boolean;
  whatsappOther: string;
  hearAbout: string;
  message: string;
};

export type Concierge = {
  slots: Slot[];
  nextId: number;
  nextB2b: number;
  nextSet: number;
  stages: Stage[];
  nextStage: number;
  event: EventInfo;
  budget: { currency: string; range: string };
  contact: ContactInfo;
};

export const EMPTY_SET: SetDetails = {
  start: "",
  length: "",
  role: "",
  style: "",
  tempoBand: "",
  bpmMin: "",
  bpmMax: "",
};

export const MAX_STAGES = BOOKING_LIMITS.stages;

const newStage = (id: number): Stage => ({ id, label: `Stage ${id}`, name: "", capacity: "" });

export function emptyConcierge(): Concierge {
  return {
    slots: [],
    nextId: 1,
    nextB2b: 1,
    nextSet: 1,
    stages: [newStage(1)],
    nextStage: 2,
    event: {
      date: "",
      start: "",
      end: "",
      country: "",
      city: "",
      venue: "",
      name: "",
      type: "",
      ticketing: "",
      lineup: "",
    },
    budget: { currency: "EUR", range: "" },
    contact: {
      name: "",
      email: "",
      company: "",
      phone: "",
      whatsappSame: false,
      whatsappOtherOpen: false,
      whatsappOther: "",
      hearAbout: "",
      message: "",
    },
  };
}

type LegacySet = Omit<StageSet, "id"> & { id?: number };
type LegacySlot = Omit<Slot, "sets"> & {
  sets?: LegacySet[];
  set?: SetDetails;
  b2b?: number | null;
};

/** Drafts saved before #212 had one set per slot and the capacity on the event; drafts from the
 *  first #212 release had sets without ids. */
export function migrateDraft(
  draft: Partial<Concierge> & { event?: Partial<EventInfo> & { capacity?: string } }
): Concierge {
  const base = emptyConcierge();
  const stages = draft.stages?.length
    ? draft.stages
    : [{ ...newStage(1), capacity: draft.event?.capacity ?? "" }];
  const first = stages[0].id;
  let nextSet = draft.nextSet ?? 1;
  const slots = ((draft.slots ?? []) as LegacySlot[]).map(
    ({ set, b2b, sets, ...slot }): Slot => ({
      ...slot,
      sets: (sets?.length ? sets : [{ ...EMPTY_SET, ...set, stage: first, b2b: b2b ?? null }]).map(
        (item) => ({ ...item, id: item.id ?? nextSet++ })
      ),
    })
  );
  const { capacity: _capacity, ...event } = draft.event ?? {};
  return {
    ...base,
    ...draft,
    slots,
    nextSet,
    stages,
    nextStage: draft.nextStage ?? Math.max(...stages.map((stage) => stage.id)) + 1,
    event: { ...base.event, ...event },
    budget: { ...base.budget, ...draft.budget },
    contact: { ...base.contact, ...draft.contact },
  };
}

export const MAX_REQUESTS = BOOKING_LIMITS.artists;

// The budget currency follows the event's country until the organiser picks one.
const EURO_COUNTRIES = new Set([
  "Austria",
  "Belgium",
  "Croatia",
  "Cyprus",
  "Estonia",
  "Finland",
  "France",
  "Germany",
  "Greece",
  "Ireland",
  "Italy",
  "Latvia",
  "Lithuania",
  "Luxembourg",
  "Malta",
  "Netherlands",
  "Portugal",
  "Slovakia",
  "Slovenia",
  "Spain",
]);

export function currencyForCountry(country: string): string | null {
  if (country === "United Kingdom") return "GBP";
  if (country === "United States") return "USD";
  if (EURO_COUNTRIES.has(country)) return "EUR";
  return null;
}

export function recommendations(state: Concierge): Slot[] {
  return state.slots.filter((slot) => slot.kind === "recommendation");
}

export function slotName(state: Concierge, slot: Slot): string {
  if (slot.kind === "artist") return slot.artist;
  const suggested = recommendations(state);
  return suggested.length > 1
    ? `Recommendation ${suggested.indexOf(slot) + 1}`
    : "Artist recommendation";
}

/** A new request plays the first stage until the organiser moves it. */
export function addSlot(state: Concierge, artist = ""): Concierge {
  if (state.slots.length >= MAX_REQUESTS) return state;
  const slot: Slot = {
    id: state.nextId,
    kind: artist ? "artist" : "recommendation",
    artist,
    note: "",
    sets: [{ ...EMPTY_SET, id: state.nextSet, stage: state.stages[0].id, b2b: null }],
  };
  return {
    ...state,
    slots: [...state.slots, slot],
    nextId: state.nextId + 1,
    nextSet: state.nextSet + 1,
  };
}

// ---- Stages ----

export function stageName(stage: Stage): string {
  return stage.name.trim() || stage.label;
}

export function stageById(state: Concierge, id: number): Stage | undefined {
  return state.stages.find((stage) => stage.id === id);
}

/** A stage plan appears once there is something to plan: several artists, stages or a festival. */
export function showStagePlan(state: Concierge): boolean {
  return state.slots.length > 1 || state.stages.length > 1 || state.event.type === "Festival";
}

export function unusedStages(state: Concierge): Stage[] {
  const used = new Set(state.slots.flatMap((slot) => slot.sets.map((set) => set.stage)));
  return state.stages.filter((stage) => !used.has(stage.id));
}

/** A new stage needs every existing stage to have an AAA artist first. */
export function canAddStage(state: Concierge): boolean {
  return state.stages.length < MAX_STAGES && unusedStages(state).length === 0;
}

export function addStage(state: Concierge): Concierge {
  if (!canAddStage(state)) return state;
  return {
    ...state,
    stages: [...state.stages, newStage(state.nextStage)],
    nextStage: state.nextStage + 1,
  };
}

export function updateStage(state: Concierge, id: number, change: Partial<Stage>): Concierge {
  return {
    ...state,
    stages: state.stages.map((stage) => (stage.id === id ? { ...stage, ...change } : stage)),
  };
}

/** Remove a stage; an artist left without a stage joins the first one with a removed set's details. */
export function removeStage(state: Concierge, id: number): Concierge {
  if (state.stages.length < 2) return state;
  const stages = state.stages.filter((stage) => stage.id !== id);
  const first = stages[0].id;
  return {
    ...state,
    stages,
    slots: state.slots.map((slot) => {
      const sets = slot.sets.filter((set) => set.stage !== id);
      const removed = slot.sets.find((set) => set.stage === id);
      if (!removed || sets.length) return { ...slot, sets };
      return { ...slot, sets: [{ ...removed, stage: first, b2b: null }] };
    }),
  };
}

export function setCount(state: Concierge): number {
  return state.slots.reduce((total, slot) => total + slot.sets.length, 0);
}

/** Every B2B formed on any stage, once each, so it can be added whole to a stage. Members stay
 *  listed one by one too: an artist can play B2B and solo, even on the same stage. */
export function b2bOptions(state: Concierge): Slot[][] {
  const seen = new Set<string>();
  const result: Slot[][] = [];
  for (const stage of state.stages)
    for (const act of acts(state, stage.id)) {
      const key = act
        .map((entry) => entry.slot.id)
        .sort((a, b) => a - b)
        .join();
      if (act.length < 2 || seen.has(key)) continue;
      seen.add(key);
      result.push(act.map((entry) => entry.slot));
    }
  return result;
}

/** Adds a new set for one artist, or for several as one new B2B, within the set limit. */
export function addToStage(state: Concierge, stageId: number, slotIds: number[]): Concierge {
  const ids = [...new Set(slotIds)].filter((id) => state.slots.some((slot) => slot.id === id));
  if (!ids.length || !stageById(state, stageId)) return state;
  if (setCount(state) + ids.length > BOOKING_LIMITS.sets) return state;
  const group = ids.length > 1 ? state.nextB2b : null;
  let nextSet = state.nextSet;
  return {
    ...state,
    nextB2b: group === null ? state.nextB2b : group + 1,
    slots: state.slots.map((slot) =>
      ids.includes(slot.id)
        ? {
            ...slot,
            sets: [...slot.sets, { ...EMPTY_SET, id: nextSet++, stage: stageId, b2b: group }],
          }
        : slot
    ),
    nextSet: state.nextSet + ids.length,
  };
}

// ---- Acts: one solo set, or the sets of artists playing B2B on a stage ----

export type Entry = { slot: Slot; set: StageSet };
export type Act = Entry[];

export function acts(state: Concierge, stageId: number): Act[] {
  const result: Act[] = [];
  const groups = new Map<number, Act>();
  for (const slot of state.slots)
    for (const set of slot.sets) {
      if (set.stage !== stageId) continue;
      const existing = set.b2b === null ? undefined : groups.get(set.b2b);
      if (existing) existing.push({ slot, set });
      else {
        const act = [{ slot, set }];
        result.push(act);
        if (set.b2b !== null) groups.set(set.b2b, act);
      }
    }
  return result;
}

function findSet(state: Concierge, setId: number): StageSet | undefined {
  for (const slot of state.slots) {
    const set = slot.sets.find((item) => item.id === setId);
    if (set) return set;
  }
  return undefined;
}

/** The act a set belongs to: the set alone, or every set of its B2B. */
export function actOf(state: Concierge, setId: number): Act {
  const set = findSet(state, setId);
  if (!set) return [];
  return acts(state, set.stage).find((act) => act.some((entry) => entry.set.id === setId)) ?? [];
}

export function actName(state: Concierge, act: Act): string {
  return act.map((entry) => slotName(state, entry.slot)).join(" b2b ");
}

const membersOf = (act: Act) => new Set(act.map((entry) => entry.slot.id));

/** Acts can join a B2B only when no artist would play with themselves. */
export function canPlayTogether(first: Act, second: Act): boolean {
  const members = membersOf(first);
  return second.every((entry) => !members.has(entry.slot.id));
}

/** An act leaves a stage only when every member still has another set: nobody is left without
 *  one. A B2B leaves whole. */
export function canRemoveFromStage(act: Act): boolean {
  return act.length > 0 && act.every((entry) => entry.slot.sets.length > 1);
}

export function removeFromStage(state: Concierge, setId: number): Concierge {
  const act = actOf(state, setId);
  if (!canRemoveFromStage(act)) return state;
  const ids = new Set(act.map((entry) => entry.set.id));
  return {
    ...state,
    slots: state.slots.map((slot) => ({
      ...slot,
      sets: slot.sets.filter((set) => !ids.has(set.id)),
    })),
  };
}

/** Every other stage: an artist may already play there, solo or in another B2B. */
export function moveTargets(state: Concierge, stageId: number): Stage[] {
  return state.stages.filter((stage) => stage.id !== stageId);
}

function mapSets(state: Concierge, ids: Set<number>, change: (set: StageSet) => StageSet): Slot[] {
  return state.slots.map((slot) => ({
    ...slot,
    sets: slot.sets.map((set) => (ids.has(set.id) ? change(set) : set)),
  }));
}

const setIds = (act: Act) => new Set(act.map((entry) => entry.set.id));

/** Move an act to another stage as one, with its set details and B2B. */
export function moveAct(state: Concierge, setId: number, to: number): Concierge {
  if (!stageById(state, to)) return state;
  return {
    ...state,
    slots: mapSets(state, setIds(actOf(state, setId)), (set) => ({ ...set, stage: to })),
  };
}

function details({
  start,
  length,
  role,
  style,
  tempoBand,
  bpmMin,
  bpmMax,
}: SetDetails): SetDetails {
  return { start, length, role, style, tempoBand, bpmMin, bpmMax };
}

function hasDetails(set: SetDetails): boolean {
  return Object.values(details(set)).some(Boolean);
}

/** Join the acts led by these sets on one stage; the first act with details gives the B2B its
 *  details. Nothing changes if an artist would play with themselves. */
export function joinActs(state: Concierge, leadSetIds: number[]): Concierge {
  const lead = findSet(state, leadSetIds[0]);
  if (!lead) return state;
  const chosen = acts(state, lead.stage).filter((act) => leadSetIds.includes(act[0].set.id));
  if (chosen.length < 2) return state;
  const members = chosen.flat().map((entry) => entry.slot.id);
  if (new Set(members).size !== members.length) return state;
  const source = chosen.find((act) => hasDetails(act[0].set))?.[0].set ?? EMPTY_SET;
  const group = state.nextB2b;
  return {
    ...state,
    nextB2b: group + 1,
    slots: mapSets(state, setIds(chosen.flat()), (set) => ({
      ...set,
      ...details(source),
      b2b: group,
    })),
  };
}

/** Split a B2B back into solo acts; each keeps a copy of the shared details. */
export function splitAct(state: Concierge, setId: number): Concierge {
  return {
    ...state,
    slots: mapSets(state, setIds(actOf(state, setId)), (set) => ({ ...set, b2b: null })),
  };
}

/** Update one act's set details; every B2B member carries the same details. */
export function updateSet(state: Concierge, setId: number, change: Partial<SetDetails>): Concierge {
  const act = actOf(state, setId);
  if (!act.length) return state;
  const next = { ...details(act[0].set), ...change };
  // A lower bound above the upper one clears the upper bound instead of swapping.
  if (change.bpmMin !== undefined && next.bpmMax && Number(next.bpmMax) < Number(next.bpmMin))
    next.bpmMax = "";
  if (change.tempoBand !== undefined && next.tempoBand !== "custom") {
    next.bpmMin = "";
    next.bpmMax = "";
  }
  return { ...state, slots: mapSets(state, setIds(act), (set) => ({ ...set, ...next })) };
}

// ---- Summaries ----

export function setFinish(set: SetDetails): string {
  return set.start && set.length ? finishAfter(set.start, set.length) : "";
}

export function lengthLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

export function timeSummary(set: SetDetails): string {
  const finish = setFinish(set);
  if (set.start && finish) return `${set.start}–${finish}${finish < set.start ? " (+1 day)" : ""}`;
  if (set.start) return `from ${set.start}`;
  if (set.length) return `${lengthLabel(Number(set.length))} set`;
  return "";
}

export function tempoSummary(set: SetDetails): string {
  // Named bands read "Driving · 128–134" as in the prototype; custom ranges keep their BPM unit.
  const label = tempoLabel(set.tempoBand, set.bpmMin, set.bpmMax);
  return set.tempoBand === "custom" ? label : label.replace(/ BPM$/, "");
}

/** The one-line summary under each row: time, role, style, tempo and a recommendation's note. */
export function summaryParts(act: Act): string[] {
  const set = act[0].set;
  const notes = act
    .filter((entry) => entry.slot.kind === "recommendation" && entry.slot.note.trim())
    .map((entry) => `“${entry.slot.note.trim()}”`);
  return [timeSummary(set), set.role, set.style, tempoSummary(set), ...notes].filter(Boolean);
}

/** Review and email name the stage only when there is more than one, or it has a name. */
export function stagesNamed(state: Concierge): boolean {
  return state.stages.length > 1 || Boolean(state.stages[0]?.name.trim());
}

export function stagesSummary(state: Concierge): string {
  if (!stagesNamed(state) && !state.stages[0]?.capacity) return "";
  return state.stages
    .map(
      (stage) =>
        `${stageName(stage)}${stage.capacity ? ` (${stage.capacity.replace("-", "–")} people)` : ""}`
    )
    .join(" · ");
}

// ---- Timing advisories (never blocking) ----

const DAY = 24 * 60;
const SHORT_GAP = 15;

function minutes(value: string): number | null {
  if (!TIME_PATTERN.test(value)) return null;
  const [hours, mins] = value.split(":").map(Number);
  return hours * 60 + mins;
}

function interval(set: SetDetails): { start: number | null; end: number | null } {
  const start = minutes(set.start);
  const finish = setFinish(set);
  let end = finish ? minutes(finish) : null;
  if (start !== null && end !== null && end <= start) end += DAY;
  return { start, end };
}

function overlap(
  first: ReturnType<typeof interval>,
  second: ReturnType<typeof interval>
): number | null {
  if (first.start === null || second.start === null) return null;
  if (first.end === null || second.end === null) return first.start === second.start ? 0 : null;
  let longest = 0;
  for (const shift of [-DAY, 0, DAY]) {
    const length =
      Math.min(first.end, second.end + shift) - Math.max(first.start, second.start + shift);
    longest = Math.max(longest, length);
  }
  return longest > 0 ? longest : null;
}

/** Minutes from the end of one set to the start of the next, when 15 or fewer. */
function changeover(
  from: ReturnType<typeof interval>,
  to: ReturnType<typeof interval>
): number | null {
  if (from.end === null || to.start === null) return null;
  const gap = (to.start - (from.end % DAY) + DAY) % DAY;
  return gap <= SHORT_GAP ? gap : null;
}

const minutesText = (value: number) => `${value} minute${value === 1 ? "" : "s"}`;

export type Advisory = {
  kind: "overlap" | "event-hours" | "artist-overlap" | "changeover";
  text: string;
  /** Same-stage overlaps offer "Make it a B2B": both acts' lead sets. */
  join?: { leads: [number, number] };
  /** Clashes between one artist's own sets belong to that artist, or to every member of a B2B
   *  that plays together on both stages (#212). */
  slots?: number[];
};

export function advisories(state: Concierge): Advisory[] {
  const result: Advisory[] = [];
  const named = stagesNamed(state);
  for (const stage of state.stages) {
    const where = named ? ` on ${stageName(stage)}` : "";
    const timed = acts(state, stage.id).filter((act) => act[0].set.start);
    timed.forEach((first, index) => {
      for (const second of timed.slice(index + 1)) {
        // Acts that share an artist are that artist's own clash, told below.
        if (!canPlayTogether(first, second)) continue;
        const shared = overlap(interval(first[0].set), interval(second[0].set));
        if (shared === null) continue;
        const by = shared ? ` by ${minutesText(shared)}` : "";
        result.push({
          kind: "overlap",
          text: `${actName(state, first)} and ${actName(state, second)} overlap${where}${by}.`,
          join: { leads: [first[0].set.id, second[0].set.id] },
        });
      }
    });
    const open = minutes(state.event.start);
    let close = minutes(state.event.end);
    if (open !== null && close !== null) {
      if (close <= open) close += DAY;
      // Times before the opening belong to the early hours after midnight.
      const after = (value: number | null) =>
        value === null ? null : value < open ? value + DAY : value;
      for (const act of timed) {
        const start = after(minutes(act[0].set.start));
        let end = after(minutes(setFinish(act[0].set)));
        if (start !== null && end !== null && end <= start) end += DAY;
        if ([start, end].some((point) => point !== null && point > (close as number)))
          result.push({
            kind: "event-hours",
            text: `${actName(state, act)}${where} plays outside the event hours (${state.event.start}–${state.event.end}).`,
          });
      }
    }
  }
  // One artist with several sets: their own sets must not clash, or leave no time to move
  // between stages. Artists who play both sets together (a B2B twice) share one notice.
  const told = new Set<string>();
  for (const slot of state.slots) {
    const sets = slot.sets.filter((set) => set.start);
    sets.forEach((first, index) => {
      for (const second of sets.slice(index + 1)) {
        const [actA, actB] = [first, second].map((set) => actOf(state, set.id));
        const inB = membersOf(actB);
        const together = actA.filter((entry) => inB.has(entry.slot.id)).map((entry) => entry.slot);
        const leads = [actA, actB].map((act) => act[0].set.id).sort((x, y) => x - y);
        const key = `${together.map((other) => other.id).join()}|${leads.join()}`;
        if (told.has(key)) continue;
        told.add(key);
        const slots = together.map((other) => other.id);
        const name = together.map((other) => slotName(state, other)).join(" b2b ");
        const [a, b] = [first, second].map((set) =>
          stageName(stageById(state, set.stage) ?? newStage(set.stage))
        );
        const sameStage = first.stage === second.stage;
        const shared = overlap(interval(first), interval(second));
        if (shared !== null) {
          const by = shared ? ` by ${minutesText(shared)}` : "";
          result.push({
            kind: "artist-overlap",
            text: sameStage
              ? `${name}’s two sets on ${a} overlap${by}.`
              : `${name}’s sets on ${a} and ${b} overlap${by}.`,
            slots,
          });
          continue;
        }
        // Back to back on the same stage needs no changeover.
        if (sameStage) continue;
        const gaps = [
          { gap: changeover(interval(first), interval(second)), from: a, to: b },
          { gap: changeover(interval(second), interval(first)), from: b, to: a },
        ].filter((item) => item.gap !== null);
        const shortest = gaps.sort((x, y) => (x.gap as number) - (y.gap as number))[0];
        if (!shortest) continue;
        result.push({
          kind: "changeover",
          slots,
          text: shortest.gap
            ? `${name} has ${minutesText(shortest.gap as number)} between ${shortest.from} and ${shortest.to}.`
            : `${name} finishes on ${shortest.from} just as the set on ${shortest.to} starts.`,
        });
      }
    });
  }
  // An artist with two sets on a stage can repeat a notice word for word: tell it once.
  return result.filter(
    (notice, index) => result.findIndex((other) => other.text === notice.text) === index
  );
}

export const ADVISORY_TITLES: Record<Advisory["kind"], string> = {
  overlap: "Overlapping sets",
  "event-hours": "Outside event hours",
  "artist-overlap": "Overlapping sets",
  changeover: "Short gap between sets",
};

// ---- Validation and payload ----

/** The only blocking problem on the Event step: a stage with no AAA artist. */
export function eventProblem(state: Concierge): { stage: number; message: string } | null {
  if (state.stages.length < 2) return null;
  const empty = unusedStages(state)[0];
  return empty
    ? { stage: empty.id, message: "No AAA artist on this stage. Add one, or remove the stage." }
    : null;
}

export type ContactProblems = Partial<Record<"name" | "email" | "whatsappOther", string>>;

export function contactProblems(contact: ContactInfo): ContactProblems {
  const problems: ContactProblems = {};
  if (!contact.name.trim()) problems.name = "Add your name.";
  if (!contact.email.trim()) problems.email = "Add an email address.";
  else if (!EMAIL_PATTERN.test(contact.email.trim()))
    problems.email = "Enter a complete email address, such as jane@example.com.";
  const other = contact.whatsappOtherOpen ? contact.whatsappOther.trim() : "";
  if (other && !/^@[^@\s]{1,64}$/.test(other) && !E164_PATTERN.test(other.replace(/[\s-]/g, "")))
    problems.whatsappOther =
      "Use a number with its country code, such as +31612345678, or an @username.";
  return problems;
}

export function enquiryPayload(
  state: Concierge,
  extras: { submissionId: string; turnstileToken: string; website: string }
) {
  const { event, contact, budget } = state;
  const other = contact.whatsappOtherOpen ? contact.whatsappOther.trim() : "";
  const otherNumber = other && !other.startsWith("@") ? other.replace(/[\s-]/g, "") : "";
  // Stages travel as a list; each set names its stage by position, 1-based.
  const stageNumber = new Map(state.stages.map((stage, index) => [stage.id, index + 1]));
  // The Worker accepts B2B group ids 1–12; renumber in order of appearance.
  const groupIds = new Map<number, number>();
  const bookings = state.stages.flatMap((stage) =>
    acts(state, stage.id)
      .flat()
      .map(({ slot, set }) => {
        if (set.b2b !== null && !groupIds.has(set.b2b)) groupIds.set(set.b2b, groupIds.size + 1);
        return {
          ...(slot.kind === "artist"
            ? { artist: slot.artist }
            : {
                artist: "",
                recommendation: true,
                request: recommendations(state).indexOf(slot) + 1,
                note: slot.note.trim(),
              }),
          stage: stageNumber.get(set.stage),
          startTime: set.start,
          durationMinutes: set.length,
          role: set.role,
          style: set.style,
          tempoBand: set.tempoBand,
          bpmMin: set.bpmMin,
          bpmMax: set.bpmMax,
          ...(set.b2b !== null && { b2b: groupIds.get(set.b2b) }),
        };
      })
  );
  return {
    name: contact.name.trim(),
    email: contact.email.trim(),
    company: contact.company,
    phone: contact.phone,
    whatsappNumber: otherNumber || (contact.whatsappSame ? contact.phone : ""),
    whatsappUsername: other.startsWith("@") ? other : "",
    submissionId: extras.submissionId,
    bookings,
    stages: state.stages.map((stage) => ({ name: stage.name.trim(), capacity: stage.capacity })),
    eventName: event.name,
    eventType: event.type,
    eventDate: event.date || "TBC",
    eventStart: event.start,
    eventEnd: event.end,
    venue: event.venue,
    city: event.city,
    country: event.country,
    ticketing: event.ticketing,
    // Kept for the single-stage email row and older Worker versions.
    capacity: state.stages.length === 1 ? state.stages[0].capacity : "",
    currency: budget.currency,
    budgetRange: budget.range,
    lineup: event.lineup,
    hearAbout: contact.hearAbout,
    message: contact.message,
    turnstileToken: extras.turnstileToken,
    website: extras.website,
  };
}
