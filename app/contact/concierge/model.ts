// Booking Concierge state and rules (#107), kept free of React so every step, the draft
// and the submitted payload share one definition. PR 1 plans a single stage: each slot has
// exactly one set. Several stages and sets per artist arrive with #212.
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

export type Slot = {
  id: number;
  kind: "artist" | "recommendation";
  artist: string;
  note: string;
  b2b: number | null;
  set: SetDetails;
};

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
  capacity: string;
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

export function emptyConcierge(): Concierge {
  return {
    slots: [],
    nextId: 1,
    nextB2b: 1,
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
      capacity: "",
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

export function addSlot(state: Concierge, artist = ""): Concierge {
  if (state.slots.length >= MAX_REQUESTS) return state;
  const slot: Slot = {
    id: state.nextId,
    kind: artist ? "artist" : "recommendation",
    artist,
    note: "",
    b2b: null,
    set: { ...EMPTY_SET },
  };
  return { ...state, slots: [...state.slots, slot], nextId: state.nextId + 1 };
}

// ---- B2B: slots sharing a group id are one act with one set of details ----

export type Act = Slot[];

export function acts(slots: Slot[]): Act[] {
  const result: Act[] = [];
  const groups = new Map<number, Act>();
  for (const slot of slots) {
    const existing = slot.b2b === null ? undefined : groups.get(slot.b2b);
    if (existing) existing.push(slot);
    else {
      const act = [slot];
      result.push(act);
      if (slot.b2b !== null) groups.set(slot.b2b, act);
    }
  }
  return result;
}

export function actOf(state: Concierge, slotId: number): Act {
  return acts(state.slots).find((act) => act.some((slot) => slot.id === slotId)) ?? [];
}

export function actName(state: Concierge, act: Act): string {
  return act.map((slot) => slotName(state, slot)).join(" b2b ");
}

function hasDetails(set: SetDetails): boolean {
  return Object.values(set).some(Boolean);
}

/** Join the acts led by `leadIds` into one B2B; the first act with details gives the B2B its details. */
export function joinActs(state: Concierge, leadIds: number[]): Concierge {
  const chosen = acts(state.slots).filter((act) => leadIds.includes(act[0].id));
  if (chosen.length < 2) return state;
  const members = new Set(chosen.flat().map((slot) => slot.id));
  const source = chosen.find((act) => hasDetails(act[0].set))?.[0].set ?? EMPTY_SET;
  const group = state.nextB2b;
  return {
    ...state,
    nextB2b: group + 1,
    slots: state.slots.map((slot) =>
      members.has(slot.id) ? { ...slot, b2b: group, set: { ...source } } : slot
    ),
  };
}

/** Split a B2B back into solo acts; each keeps a copy of the shared details. */
export function splitAct(state: Concierge, slotId: number): Concierge {
  const members = new Set(actOf(state, slotId).map((slot) => slot.id));
  return {
    ...state,
    slots: state.slots.map((slot) => (members.has(slot.id) ? { ...slot, b2b: null } : slot)),
  };
}

/** Update one act's set details; every B2B member carries the same details. */
export function updateSet(
  state: Concierge,
  slotId: number,
  change: Partial<SetDetails>
): Concierge {
  const members = new Set(actOf(state, slotId).map((slot) => slot.id));
  const lead = state.slots.find((slot) => slot.id === slotId);
  if (!lead) return state;
  const next = { ...lead.set, ...change };
  // A lower bound above the upper one clears the upper bound instead of swapping.
  if (change.bpmMin !== undefined && next.bpmMax && Number(next.bpmMax) < Number(next.bpmMin))
    next.bpmMax = "";
  if (change.tempoBand !== undefined && next.tempoBand !== "custom") {
    next.bpmMin = "";
    next.bpmMax = "";
  }
  return {
    ...state,
    slots: state.slots.map((slot) => (members.has(slot.id) ? { ...slot, set: { ...next } } : slot)),
  };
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
  const [lead] = act;
  const set = lead.set;
  const notes = act
    .filter((slot) => slot.kind === "recommendation" && slot.note.trim())
    .map((slot) => `“${slot.note.trim()}”`);
  return [timeSummary(set), set.role, set.style, tempoSummary(set), ...notes].filter(Boolean);
}

// ---- Timing advisories (never blocking) ----

const DAY = 24 * 60;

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

export type Advisory = {
  kind: "overlap" | "event-hours";
  text: string;
  join?: [number, number];
};

export function advisories(state: Concierge): Advisory[] {
  const result: Advisory[] = [];
  const timed = acts(state.slots).filter((act) => act[0].set.start);
  timed.forEach((first, index) => {
    for (const second of timed.slice(index + 1)) {
      const shared = overlap(interval(first[0].set), interval(second[0].set));
      if (shared === null) continue;
      const by = shared ? ` by ${shared} minute${shared === 1 ? "" : "s"}` : "";
      result.push({
        kind: "overlap",
        text: `${actName(state, first)} and ${actName(state, second)} overlap${by}.`,
        join: [first[0].id, second[0].id],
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
          text: `${actName(state, act)} plays outside the event hours (${state.event.start}–${state.event.end}).`,
        });
    }
  }
  return result;
}

// ---- Validation and payload ----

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
  // The Worker accepts B2B group ids 1–12; renumber in order of appearance.
  const groupIds = new Map<number, number>();
  for (const slot of state.slots)
    if (slot.b2b !== null && !groupIds.has(slot.b2b)) groupIds.set(slot.b2b, groupIds.size + 1);
  return {
    name: contact.name.trim(),
    email: contact.email.trim(),
    company: contact.company,
    phone: contact.phone,
    whatsappNumber: otherNumber || (contact.whatsappSame ? contact.phone : ""),
    whatsappUsername: other.startsWith("@") ? other : "",
    submissionId: extras.submissionId,
    bookings: state.slots.map((slot) => ({
      ...(slot.kind === "artist"
        ? { artist: slot.artist }
        : { artist: "", recommendation: true, note: slot.note.trim() }),
      startTime: slot.set.start,
      durationMinutes: slot.set.length,
      role: slot.set.role,
      style: slot.set.style,
      tempoBand: slot.set.tempoBand,
      bpmMin: slot.set.bpmMin,
      bpmMax: slot.set.bpmMax,
      ...(slot.b2b !== null && { b2b: groupIds.get(slot.b2b) }),
    })),
    eventName: event.name,
    eventType: event.type,
    eventDate: event.date || "TBC",
    eventStart: event.start,
    eventEnd: event.end,
    venue: event.venue,
    city: event.city,
    country: event.country,
    ticketing: event.ticketing,
    capacity: event.capacity,
    currency: budget.currency,
    budgetRange: budget.range,
    lineup: event.lineup,
    hearAbout: contact.hearAbout,
    message: contact.message,
    turnstileToken: extras.turnstileToken,
    website: extras.website,
  };
}
