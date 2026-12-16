// Validation rules shared by the browser and first-party booking Worker.
export const BOOKING_LIMITS = Object.freeze({
  bodyBytes: 64 * 1024,
  artists: 12,
  // #212: stages per enquiry, and sets in total (an artist can play several stages).
  stages: 12,
  sets: 36,
  stageName: 80,
  name: 100,
  email: 254,
  company: 120,
  phone: 32,
  whatsappUsername: 65,
  submissionId: 36,
  artist: 80,
  eventName: 120,
  eventType: 80,
  venue: 120,
  city: 80,
  country: 80,
  capacity: 40,
  ticketing: 40,
  currency: 3,
  budgetRange: 40,
  lineup: 500,
  hearAbout: 80,
  message: 4000,
  recommendationNote: 1000,
});

export const DURATION_HOURS = Object.freeze([1, 2, 3, 4, 5, 6]);
export const DURATION_MINUTES = Object.freeze([0, 15, 30, 45]);
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const E164_PATTERN = /^\+[1-9]\d{6,14}$/;

// Electronic-music contexts only — the roster plays club, festival and rave
// bookings, so social-function types (weddings, corporate, bar/lounge) are not
// offered.
export const EVENT_TYPES = Object.freeze([
  "Club Night",
  "Festival",
  "Open Air / Day Party",
  "Other",
]);
export const TICKETING_OPTIONS = Object.freeze(["Ticketed", "Free entry", "Private / guestlist"]);
export const HEAR_ABOUT_OPTIONS = Object.freeze([
  "Instagram",
  "SoundCloud / YouTube",
  "Google search",
  "Personal referral",
  "Booked with us before",
  "Other",
]);
export const CAPACITY_RANGES = Object.freeze([
  "Under 100",
  "100-300",
  "300-500",
  "500-1,000",
  "1,000-3,000",
  "3,000-5,000",
  "5,000-10,000",
  "10,000+",
]);
export const CURRENCY_CODES = Object.freeze(["GBP", "EUR", "USD"]);
export const BUDGET_RANGES = Object.freeze([
  "Under 1,000",
  "1,000-2,500",
  "2,500-5,000",
  "5,000-10,000",
  "10,000-25,000",
  "25,000-50,000",
  "50,000+",
  "Prefer to discuss",
]);

// Per-set sound preferences from the Booking Concierge flow (#107). All optional.
export const SET_ROLES = Object.freeze(["Opening", "Support", "Headline", "Closing"]);
export const SET_STYLES = Object.freeze([
  "Warm-up",
  "Driving",
  "Uplifting",
  "Peak-time",
  "Deep / progressive",
]);
// Named tempo bands sized to the roster's sound. Provisional until the maintainer
// confirms the values (#107 definition of done); "custom" carries an explicit BPM range.
export const TEMPO_BANDS = Object.freeze([
  Object.freeze({ id: "warm", name: "Warm", min: 120, max: 128 }),
  Object.freeze({ id: "driving", name: "Driving", min: 128, max: 134 }),
  Object.freeze({ id: "uplifting", name: "Uplifting", min: 134, max: 140 }),
  Object.freeze({ id: "hard", name: "Hard", min: 140, max: 150 }),
  Object.freeze({ id: "fast", name: "Fast", min: 150, max: null }),
]);
export const BPM_VALUES = Object.freeze(
  Array.from({ length: 17 }, (_, index) => String(100 + index * 5))
);

export function tempoLabel(band, bpmMin = "", bpmMax = "") {
  const named = TEMPO_BANDS.find((item) => item.id === band);
  if (named) return `${named.name} · ${named.min}${named.max ? `–${named.max}` : "+"} BPM`;
  if (band !== "custom") return "";
  if (bpmMin && bpmMax) return bpmMin === bpmMax ? `${bpmMin} BPM` : `${bpmMin}–${bpmMax} BPM`;
  if (bpmMin) return `From ${bpmMin} BPM`;
  if (bpmMax) return `Up to ${bpmMax} BPM`;
  return "";
}

export const DURATION_VALUES = Object.freeze(
  DURATION_HOURS.flatMap((hours) => DURATION_MINUTES.map((minutes) => String(hours * 60 + minutes)))
);

export function formatDuration(total) {
  const minutes = Number(total);
  if (!Number.isInteger(minutes) || minutes <= 0) return "";
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return [
    hours ? `${hours} ${hours === 1 ? "hour" : "hours"}` : "",
    remainder ? `${remainder} ${remainder === 1 ? "minute" : "minutes"}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Finish time of a set that starts at `start` and lasts `minutes`, wrapping past midnight. */
export function finishAfter(start, minutes) {
  const length = Number(minutes);
  if (!TIME_PATTERN.test(start) || !Number.isInteger(length) || length <= 0) return "";
  const [hours, mins] = start.split(":").map(Number);
  const total = (hours * 60 + mins + length) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function durationBetween(start, finish) {
  if (!TIME_PATTERN.test(start) || !TIME_PATTERN.test(finish) || start === finish) return "";
  const [startHours, startMinutes] = start.split(":").map(Number);
  const [finishHours, finishMinutes] = finish.split(":").map(Number);
  const startTotal = startHours * 60 + startMinutes;
  const finishTotal = finishHours * 60 + finishMinutes;
  const crossesMidnight = finishTotal < startTotal;
  const duration = formatDuration(finishTotal - startTotal + (crossesMidnight ? 1440 : 0));
  return `${duration}${crossesMidnight ? " · finishes next day" : ""}`;
}
