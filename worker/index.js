import {
  BOOKING_LIMITS,
  BPM_VALUES,
  BUDGET_RANGES,
  CAPACITY_RANGES,
  CURRENCY_CODES,
  DATE_PATTERN,
  DURATION_VALUES,
  E164_PATTERN,
  EMAIL_PATTERN,
  EVENT_TYPES,
  HEAR_ABOUT_OPTIONS,
  SET_ROLES,
  SET_STYLES,
  TEMPO_BANDS,
  TICKETING_OPTIONS,
  TIME_PATTERN,
  UUID_PATTERN,
  durationBetween,
  finishAfter,
  formatDuration,
  tempoLabel,
} from "../config/booking.js";
import { BOOKING_EMAIL, BOOKING_EMAIL_DISPLAY, SITE_HOSTNAME, SITE_NAME } from "../config/site.js";

const JSON_HEADERS = {
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

const ALLOWED_DURATIONS = new Set(DURATION_VALUES);
const ALLOWED_EVENT_TYPES = new Set(EVENT_TYPES);
const ALLOWED_CAPACITIES = new Set(CAPACITY_RANGES);
const ALLOWED_TICKETING = new Set(TICKETING_OPTIONS);
const ALLOWED_CURRENCIES = new Set(CURRENCY_CODES);
const ALLOWED_BUDGETS = new Set(BUDGET_RANGES);
const ALLOWED_REFERRALS = new Set(HEAR_ABOUT_OPTIONS);
const ALLOWED_ROLES = new Set(SET_ROLES);
const ALLOWED_STYLES = new Set(SET_STYLES);
const ALLOWED_TEMPO_BANDS = new Set([...TEMPO_BANDS.map((band) => band.id), "custom"]);
const ALLOWED_BPM = new Set(BPM_VALUES);
const LOG_DETAIL_FIELDS = ["scope", "missing", "reason"];

/** Build the complete allowlisted payload for a retained booking log. Enquiry fields,
 *  email addresses and network identifiers are deliberately not accepted. */
function enquiryLogRecord(event, requestId, details = {}) {
  const record = { event, requestId };
  for (const field of LOG_DETAIL_FIELDS) {
    if (typeof details[field] === "string" && details[field]) record[field] = details[field];
  }
  return record;
}

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });
}

function text(value, maxLength, required = false) {
  if (typeof value !== "string") return required ? null : "";
  const clean = value.trim();
  if (
    (required && !clean) ||
    clean.length > maxLength ||
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(clean)
  )
    return null;
  return clean;
}

function singleLine(value, maxLength, required = false) {
  const clean = text(value, maxLength, required);
  return clean !== null && /[\r\n]/.test(clean) ? null : clean;
}

function optionalAllowed(value, allowed) {
  return value === "" || allowed.has(value) ? value : null;
}

function validDate(value) {
  if (value === "TBC") return true;
  if (!DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(value);
}

function optionalTime(value) {
  const time = text(value, 5);
  return time === null || (time && !TIME_PATTERN.test(time)) ? null : time;
}

// A booking is a named artist or an AAA recommendation slot. Legacy items carry
// timingMode "duration" or "times"; Booking Concierge items (#107) omit it and send an
// optional start time and an optional set length, plus optional sound preferences.
function validateBooking(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  if (item.recommendation !== undefined && typeof item.recommendation !== "boolean") return null;
  const recommendation = item.recommendation === true;
  const artist = singleLine(item.artist, BOOKING_LIMITS.artist, !recommendation);
  const note = text(item.note, BOOKING_LIMITS.recommendationNote);
  if (artist === null || note === null) return null;
  if (recommendation ? artist : note) return null;

  const startTime = optionalTime(item.startTime);
  const finishTime = optionalTime(item.finishTime);
  const durationMinutes = text(item.durationMinutes, 3);
  if (startTime === null || finishTime === null || durationMinutes === null) return null;
  const timingMode = item.timingMode === undefined ? "set" : item.timingMode;
  if (timingMode === "duration") {
    if (!ALLOWED_DURATIONS.has(durationMinutes)) return null;
    if (Boolean(startTime) !== Boolean(finishTime)) return null;
  } else if (timingMode === "times") {
    if (Boolean(startTime) !== Boolean(finishTime)) return null;
    if (startTime && !durationBetween(startTime, finishTime)) return null;
  } else if (timingMode === "set") {
    // Start and length are each optional; the finish is always derived, never sent.
    if (finishTime || (durationMinutes && !ALLOWED_DURATIONS.has(durationMinutes))) return null;
  } else return null;

  const role = optionalAllowed(singleLine(item.role, 20), ALLOWED_ROLES);
  const style = optionalAllowed(singleLine(item.style, 30), ALLOWED_STYLES);
  const tempoBand = optionalAllowed(singleLine(item.tempoBand, 20), ALLOWED_TEMPO_BANDS);
  const bpmMin = optionalAllowed(singleLine(item.bpmMin, 3), ALLOWED_BPM);
  const bpmMax = optionalAllowed(singleLine(item.bpmMax, 3), ALLOWED_BPM);
  if ([role, style, tempoBand, bpmMin, bpmMax].includes(null)) return null;
  if (tempoBand !== "custom" && (bpmMin || bpmMax)) return null;
  if (bpmMin && bpmMax && Number(bpmMax) < Number(bpmMin)) return null;

  const b2b = item.b2b === undefined || item.b2b === null ? null : item.b2b;
  if (b2b !== null && !(Number.isInteger(b2b) && b2b >= 1 && b2b <= BOOKING_LIMITS.sets))
    return null;
  // #212: the set's stage (1-based position in `stages`), and which AAA suggestion a
  // recommendation is, so one suggestion playing two stages is counted once.
  const stage = item.stage === undefined || item.stage === null ? null : item.stage;
  if (stage !== null && !(Number.isInteger(stage) && stage >= 1 && stage <= BOOKING_LIMITS.stages))
    return null;
  const request = item.request === undefined || item.request === null ? null : item.request;
  if (
    request !== null &&
    !(
      recommendation &&
      Number.isInteger(request) &&
      request >= 1 &&
      request <= BOOKING_LIMITS.artists
    )
  )
    return null;

  return {
    artist,
    recommendation,
    note,
    timingMode,
    durationMinutes,
    startTime,
    finishTime,
    role,
    style,
    tempoBand,
    bpmMin,
    bpmMax,
    b2b,
    stage,
    request,
  };
}

function validateStages(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length < 1 || value.length > BOOKING_LIMITS.stages)
    return null;
  const stages = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const name = singleLine(item.name, BOOKING_LIMITS.stageName);
    const capacity = optionalAllowed(
      singleLine(item.capacity, BOOKING_LIMITS.capacity),
      ALLOWED_CAPACITIES
    );
    if (name === null || capacity === null) return null;
    stages.push({ name, capacity });
  }
  return stages;
}

function validateBookings(value, stages) {
  if (!Array.isArray(value) || value.length < 1 || value.length > BOOKING_LIMITS.sets) return null;
  const seen = new Set();
  const named = new Set();
  const groups = new Map();
  const bookings = [];
  for (const item of value) {
    const booking = validateBooking(item);
    if (!booking) return null;
    // With stages, every set names one; without, none may.
    if (stages.length ? !booking.stage || booking.stage > stages.length : booking.stage)
      return null;
    if (booking.artist) named.add(booking.artist);
    // An artist can play several sets, even on one stage, but never B2B with themselves.
    if (booking.b2b !== null) {
      const who = booking.artist || (booking.request === null ? "" : `request ${booking.request}`);
      if (who && seen.has(`${booking.b2b}:${who}`)) return null;
      seen.add(`${booking.b2b}:${who}`);
      const group = groups.get(booking.b2b) ?? { size: 0, stage: booking.stage };
      // A B2B plays together, so its members share one stage.
      if (group.stage !== booking.stage) return null;
      groups.set(booking.b2b, { ...group, size: group.size + 1 });
    }
    bookings.push(booking);
  }
  if (named.size > BOOKING_LIMITS.artists) return null;
  // A B2B is two or more acts playing together; a group of one is malformed.
  if ([...groups.values()].some((group) => group.size < 2)) return null;
  // A planned stage with no AAA artist is not an enquiry for that stage.
  if (stages.some((_, index) => !bookings.some((booking) => booking.stage === index + 1)))
    return null;
  return bookings;
}

export function validatePayload(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  if (input.contactToDiscuss !== undefined && typeof input.contactToDiscuss !== "boolean")
    return null;
  const name = singleLine(input.name, BOOKING_LIMITS.name, true);
  const email = singleLine(input.email, BOOKING_LIMITS.email, true);
  const eventDate = singleLine(input.eventDate, 10, true);
  const contactToDiscuss = input.contactToDiscuss === true;
  const stages = contactToDiscuss ? [] : validateStages(input.stages);
  const bookings = contactToDiscuss
    ? Array.isArray(input.bookings) && input.bookings.length === 0
      ? []
      : null
    : stages && validateBookings(input.bookings, stages);
  const submissionId = singleLine(input.submissionId, BOOKING_LIMITS.submissionId, true);
  const website = text(input.website, 200);
  const turnstileToken = text(input.turnstileToken, 2048);
  if (
    !name ||
    !email ||
    !EMAIL_PATTERN.test(email) ||
    !eventDate ||
    !validDate(eventDate) ||
    !bookings
  )
    return null;
  if (!submissionId || !UUID_PATTERN.test(submissionId)) return null;
  if (website === null || website) return null;

  const phone = singleLine(input.phone, BOOKING_LIMITS.phone);
  const whatsappNumber = singleLine(input.whatsappNumber, BOOKING_LIMITS.phone);
  const whatsappUsername = singleLine(input.whatsappUsername, BOOKING_LIMITS.whatsappUsername);
  if (phone && !E164_PATTERN.test(phone)) return null;
  if (whatsappNumber && !E164_PATTERN.test(whatsappNumber)) return null;
  if (whatsappUsername && !/^@[^@\s]{1,64}$/.test(whatsappUsername)) return null;

  const eventStart = optionalTime(input.eventStart);
  const eventEnd = optionalTime(input.eventEnd);

  const fields = {
    name,
    email,
    submissionId,
    eventDate,
    eventStart,
    eventEnd,
    bookings,
    stages,
    contactToDiscuss,
    turnstileToken: turnstileToken ?? "",
    company: singleLine(input.company, BOOKING_LIMITS.company),
    phone,
    whatsappNumber,
    whatsappUsername,
    eventName: singleLine(input.eventName, BOOKING_LIMITS.eventName),
    eventType: optionalAllowed(
      singleLine(input.eventType, BOOKING_LIMITS.eventType),
      ALLOWED_EVENT_TYPES
    ),
    venue: singleLine(input.venue, BOOKING_LIMITS.venue),
    city: singleLine(input.city, BOOKING_LIMITS.city),
    country: singleLine(input.country, BOOKING_LIMITS.country),
    capacity: optionalAllowed(
      singleLine(input.capacity, BOOKING_LIMITS.capacity),
      ALLOWED_CAPACITIES
    ),
    ticketing: optionalAllowed(
      singleLine(input.ticketing, BOOKING_LIMITS.ticketing),
      ALLOWED_TICKETING
    ),
    currency: optionalAllowed(
      singleLine(input.currency, BOOKING_LIMITS.currency),
      ALLOWED_CURRENCIES
    ),
    budgetRange: optionalAllowed(
      singleLine(input.budgetRange, BOOKING_LIMITS.budgetRange),
      ALLOWED_BUDGETS
    ),
    lineup: text(input.lineup, BOOKING_LIMITS.lineup),
    hearAbout: optionalAllowed(
      singleLine(input.hearAbout, BOOKING_LIMITS.hearAbout),
      ALLOWED_REFERRALS
    ),
    message: text(input.message, BOOKING_LIMITS.message),
  };
  return Object.values(fields).some((value) => value === null) ? null : fields;
}

async function sha256(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function withinLimit(binding, key) {
  if (!binding?.limit) return true;
  const result = await binding.limit({ key });
  return result.success;
}

async function readLimitedText(request, maxBytes) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

async function verifyTurnstile(request, env, token) {
  if (!env.TURNSTILE_SECRET_KEY) return true;
  if (!token) return false;
  const body = new FormData();
  body.append("secret", env.TURNSTILE_SECRET_KEY);
  body.append("response", token);
  const remoteIp = request.headers.get("CF-Connecting-IP");
  if (remoteIp) body.append("remoteip", remoteIp);

  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body,
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) return false;
  const result = await response.json();
  if (!result.success) return false;
  // Cloudflare's always-pass test keys return no action and hostname "example.com",
  // flagged by metadata.result_with_testing_key. Accept them only outside production
  // so staging exercises the full siteverify path without the real widget secret.
  if (env.ENVIRONMENT !== "production" && result.metadata?.result_with_testing_key === true)
    return true;
  if (result.action !== "booking_enquiry") return false;
  return result.hostname === (env.TURNSTILE_HOSTNAME || SITE_HOSTNAME);
}

function productionConfigurationIssue(env) {
  if (env.ENVIRONMENT !== "production") return "";
  const missing = [
    !env.BREVO_API_KEY && "BREVO_API_KEY",
    !env.TURNSTILE_SECRET_KEY && "TURNSTILE_SECRET_KEY",
    !env.CONTACT_ACTOR_RATE_LIMIT && "CONTACT_ACTOR_RATE_LIMIT",
    !env.CONTACT_EMAIL_RATE_LIMIT && "CONTACT_EMAIL_RATE_LIMIT",
  ].filter(Boolean);
  return missing.join(",");
}

function enquirySubject(payload) {
  if (payload.contactToDiscuss) {
    return `Booking enquiry [${payload.submissionId.slice(0, 8).toUpperCase()}]: Artist to discuss`;
  }
  const artistNames = [
    ...new Set(payload.bookings.map((booking) => booking.artist).filter(Boolean)),
  ];
  const suggestions = payload.bookings.filter((booking) => booking.recommendation);
  // One AAA suggestion can play several stages; count it once.
  const suggested =
    suggestions.filter((booking) => booking.request === null).length +
    new Set(suggestions.map((booking) => booking.request).filter((id) => id !== null)).size;
  const namedArtists =
    artistNames.length > 2
      ? `${artistNames.slice(0, 2).join(", ")} +${artistNames.length - 2}`
      : artistNames.join(", ");
  const subjectArtists = [namedArtists, suggested ? `${suggested} suggested by AAA` : ""]
    .filter(Boolean)
    .join(", ");
  return `Booking enquiry [${payload.submissionId.slice(0, 8).toUpperCase()}]${subjectArtists ? `: ${subjectArtists}` : ""}`;
}

function legacySchedule(booking, index) {
  if (booking.timingMode === "duration") {
    return `${index + 1}. ${booking.artist} — ${formatDuration(booking.durationMinutes)} set · times TBC`;
  }
  const duration = booking.startTime ? durationBetween(booking.startTime, booking.finishTime) : "";
  return `${index + 1}. ${booking.artist}${booking.startTime ? ` — ${booking.startTime}–${booking.finishTime} — ${duration}` : " — Exact times TBC"}`;
}

function setTime({ startTime, durationMinutes }) {
  if (startTime && durationMinutes)
    return `${startTime}–${finishAfter(startTime, durationMinutes)} (${formatDuration(durationMinutes)})`;
  if (startTime) return `from ${startTime}`;
  if (durationMinutes) return `${formatDuration(durationMinutes)} set · time TBC`;
  return "time TBC";
}

function actName(members, numbered) {
  const name = members
    .map((booking) =>
      booking.recommendation
        ? `${numbered && booking.request ? `AAA suggestion ${booking.request}` : "an artist suggested by AAA"}${booking.note ? ` (“${booking.note}”)` : ""}`
        : booking.artist
    )
    .join(" b2b ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// One line per act: B2B members share a line, their set time and their sound.
function actLines(bookings, numbered) {
  const acts = [];
  const groups = new Map();
  for (const booking of bookings) {
    const group = typeof booking.b2b === "number" ? booking.b2b : null;
    if (group !== null && groups.has(group)) groups.get(group).push(booking);
    else {
      const act = [booking];
      acts.push(act);
      if (group !== null) groups.set(group, act);
    }
  }
  return acts.map((members, index) => {
    const [lead] = members;
    const sound = [lead.role, lead.style, tempoLabel(lead.tempoBand, lead.bpmMin, lead.bpmMax)]
      .filter(Boolean)
      .join(" · ");
    return `${index + 1}. ${actName(members, numbered)} — ${setTime(lead)}${sound ? ` · ${sound}` : ""}`;
  });
}

function stageHeading(stage, index) {
  const name = stage.name || `Stage ${index + 1}`;
  return `${name}${stage.capacity ? ` (${stage.capacity} people)` : ""}:`;
}

// #212: with several stages, or a named one, the schedule is grouped under each stage.
function conciergeSchedule(bookings, stages = []) {
  const requests = new Set(bookings.map((booking) => booking.request).filter(Boolean));
  const numbered = requests.size > 1;
  const grouped = stages.length > 1 || Boolean(stages[0]?.name);
  if (!grouped) return actLines(bookings, numbered).join("\n");
  return stages
    .map((stage, index) =>
      [
        stageHeading(stage, index),
        ...actLines(
          bookings.filter((booking) => booking.stage === index + 1),
          numbered
        ),
      ].join("\n")
    )
    .join("\n\n");
}

function eventHours({ eventStart, eventEnd }) {
  if (eventStart && eventEnd) return `${eventStart}–${eventEnd}`;
  if (eventStart) return `from ${eventStart}`;
  if (eventEnd) return `until ${eventEnd}`;
  return "";
}

function enquiryDetails(payload) {
  const legacy = (booking) => booking.timingMode === "duration" || booking.timingMode === "times";
  const schedule = payload.bookings.every(legacy)
    ? payload.bookings.map(legacySchedule).join("\n")
    : conciergeSchedule(payload.bookings, payload.stages ?? []);
  const hours = eventHours(payload);
  const location = [payload.venue, payload.city, payload.country].filter(Boolean).join(", ");
  const budget = payload.budgetRange
    ? payload.budgetRange === "Prefer to discuss"
      ? payload.budgetRange
      : `${payload.budgetRange} ${payload.currency}`
    : "";

  return {
    "Submission reference": payload.submissionId,
    Name: payload.name,
    Email: payload.email,
    ...(payload.company && { "Company / promoter": payload.company }),
    ...(payload.phone && { Phone: payload.phone }),
    ...(payload.whatsappNumber && { "WhatsApp number": payload.whatsappNumber }),
    ...(payload.whatsappUsername && { "WhatsApp username": payload.whatsappUsername }),
    ...(payload.contactToDiscuss
      ? { "Artist selection": "Contact me to discuss" }
      : { "Artist schedule": schedule }),
    ...(payload.eventName && { "Event name": payload.eventName }),
    ...(payload.eventType && { "Event type": payload.eventType }),
    "Event date": payload.eventDate,
    ...(hours && { "Event hours": hours }),
    ...(location && { Location: location }),
    ...(payload.capacity &&
      (payload.stages ?? []).length < 2 && { "Expected capacity": payload.capacity }),
    ...(payload.ticketing && { Ticketing: payload.ticketing }),
    ...(budget && { "Budget / fee offer": budget }),
    ...(payload.lineup && { "Non-AAA artists on the bill": payload.lineup }),
    ...(payload.hearAbout && { "How they heard about us": payload.hearAbout }),
    ...(payload.message && { Message: payload.message }),
  };
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/** Exported so `npm run preview:email` can render exactly what a customer receives,
 *  without a network call, an API key, or emailing a real person. */
export function enquiryEmail(
  payload,
  {
    recipientAddress = payload.email,
    bookingAddress = BOOKING_EMAIL,
    replyAddress = BOOKING_EMAIL,
  } = {}
) {
  const details = enquiryDetails(payload);
  const detailLines = Object.entries(details).map(([label, value]) => `${label}: ${value}`);
  const textBody = [
    `Hi ${payload.name},`,
    "",
    "We have received your booking enquiry. This acknowledgement is not confirmation that an artist or date is available.",
    "",
    ...detailLines,
    "",
    `Reply to this email to update your enquiry. We aim to respond within 48 hours.`,
    "",
    SITE_NAME,
  ].join("\n");
  const rows = Object.entries(details)
    .map(
      ([label, value]) => `
    <tr>
      <th align="left" valign="top" style="padding:8px 12px 8px 0;font-size:13px;color:#666;font-weight:600;white-space:nowrap">${escapeHtml(label)}</th>
      <td style="padding:8px 0;font-size:14px;color:#111;line-height:1.5">${escapeHtml(value).replaceAll("\n", "<br>")}</td>
    </tr>`
    )
    .join("");
  const htmlBody = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f5f5f5;color:#111;font-family:Arial,sans-serif">
    <div style="max-width:680px;margin:0 auto;padding:32px 16px">
      <div style="background:#fff;border:1px solid #ddd;padding:32px">
        <p style="margin:0 0 16px;font-size:16px">Hi ${escapeHtml(payload.name)},</p>
        <p style="margin:0 0 12px;font-size:15px;line-height:1.6">We have received your booking enquiry.</p>
        <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#555"><strong>This acknowledgement is not confirmation</strong> that an artist or date is available.</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #ddd;border-bottom:1px solid #ddd">${rows}
        </table>
        <p style="margin:24px 0 0;font-size:14px;line-height:1.6">Reply to this email to update your enquiry. We aim to respond within 48 hours.</p>
        <p style="margin:24px 0 0;font-size:14px;font-weight:700">${SITE_NAME}</p>
      </div>
    </div>
  </body>
</html>`;

  return {
    sender: { name: SITE_NAME, email: BOOKING_EMAIL },
    to: [{ email: recipientAddress, name: payload.name }],
    ...(bookingAddress && { bcc: [{ email: bookingAddress }] }),
    replyTo: { email: replyAddress },
    subject: enquirySubject(payload),
    textContent: textBody,
    htmlContent: htmlBody,
    tags: ["booking_enquiry"],
  };
}

async function handleEnquiry(request, env) {
  const requestId = crypto.randomUUID();
  try {
    const configurationIssue = productionConfigurationIssue(env);
    if (configurationIssue) {
      console.error(
        enquiryLogRecord("enquiry_security_unconfigured", requestId, {
          missing: configurationIssue,
        })
      );
      return json(503, {
        error: `Online delivery is temporarily unavailable. Please email ${BOOKING_EMAIL_DISPLAY}.`,
      });
    }
    const actorKey = await sha256(request.headers.get("CF-Connecting-IP") || "unknown-actor");
    if (!(await withinLimit(env.CONTACT_ACTOR_RATE_LIMIT, actorKey))) {
      console.warn(enquiryLogRecord("enquiry_rate_limited", requestId, { scope: "actor" }));
      return json(
        429,
        {
          error:
            "Too many enquiries were sent from this connection. Please wait a minute and try again.",
          requestId,
        },
        { "Retry-After": "60" }
      );
    }
    const contentLength = Number(request.headers.get("Content-Length") ?? 0);
    if (contentLength > BOOKING_LIMITS.bodyBytes)
      return json(413, { error: "This enquiry is too large to send." });
    if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
      return json(415, { error: "Unsupported request format." });
    }

    let rawBody;
    try {
      rawBody = await readLimitedText(request, BOOKING_LIMITS.bodyBytes);
    } catch {
      return json(400, { error: "The enquiry could not be read.", requestId });
    }
    if (rawBody === null)
      return json(413, { error: "This enquiry is too large to send.", requestId });
    let input;
    try {
      input = JSON.parse(rawBody);
    } catch {
      return json(400, { error: "The enquiry could not be read.", requestId });
    }
    const payload = validatePayload(input);
    if (!payload)
      return json(400, { error: "Please check the enquiry details and try again.", requestId });

    if (!(await verifyTurnstile(request, env, payload.turnstileToken))) {
      console.warn(enquiryLogRecord("enquiry_turnstile_failed", requestId));
      return json(400, {
        error: "The security check expired or failed. Please try again.",
        requestId,
      });
    }

    const stagingRecipient =
      env.ENVIRONMENT === "staging"
        ? singleLine(env.STAGING_ENQUIRY_RECIPIENT, BOOKING_LIMITS.email, true)
        : "";
    const deliveryConfigurationIssue = [
      !env.BREVO_API_KEY && "BREVO_API_KEY",
      env.ENVIRONMENT === "staging" &&
        (!stagingRecipient || !EMAIL_PATTERN.test(stagingRecipient)) &&
        "STAGING_ENQUIRY_RECIPIENT",
    ]
      .filter(Boolean)
      .join(",");
    if (deliveryConfigurationIssue) {
      console.error(
        enquiryLogRecord("enquiry_delivery_unconfigured", requestId, {
          missing: deliveryConfigurationIssue,
        })
      );
      return json(503, {
        error: `Online delivery is temporarily unavailable. Please email ${BOOKING_EMAIL_DISPLAY}.`,
      });
    }

    const emailKey = await sha256((stagingRecipient || payload.email).toLowerCase());
    if (!(await withinLimit(env.CONTACT_EMAIL_RATE_LIMIT, emailKey))) {
      console.warn(enquiryLogRecord("enquiry_rate_limited", requestId, { scope: "email" }));
      return json(
        429,
        {
          error: "Too many enquiries were sent for this email address. Please wait and try again.",
          requestId,
        },
        { "Retry-After": "60" }
      );
    }
    // Local testing seam: `npm run dev:mail` runs a catcher that receives this POST
    // and writes the email to disk, so the whole form can be exercised without an
    // API key and without emailing anyone. Ignored outside non-production so a
    // stray variable can never divert real booking mail.
    const brevoEndpoint =
      env.ENVIRONMENT !== "production" && env.BREVO_API_BASE
        ? `${env.BREVO_API_BASE}/v3/smtp/email`
        : "https://api.brevo.com/v3/smtp/email";
    const response = await fetch(brevoEndpoint, {
      method: "POST",
      headers: {
        "api-key": env.BREVO_API_KEY,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      // Outside production the booking copy can be redirected, so a local test
      // against a real Brevo key reaches only the tester and never the agency's
      // shared inbox. In production the override is ignored and the BCC is always
      // the real booking address.
      body: JSON.stringify(
        enquiryEmail(payload, {
          recipientAddress: stagingRecipient || payload.email,
          bookingAddress: stagingRecipient
            ? ""
            : env.ENVIRONMENT !== "production" && env.BOOKING_BCC_OVERRIDE
              ? env.BOOKING_BCC_OVERRIDE
              : BOOKING_EMAIL,
          replyAddress: stagingRecipient || BOOKING_EMAIL,
        })
      ),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 429) {
      console.warn(enquiryLogRecord("enquiry_delivery_rate_limited", requestId));
      return json(
        429,
        { error: "The booking service is temporarily busy. Please wait and try again.", requestId },
        {
          "Retry-After": response.headers.get("Retry-After") || "60",
        }
      );
    }
    if (!response.ok) throw new Error(`Email delivery returned ${response.status}`);
    console.log(enquiryLogRecord("enquiry_delivered", requestId));
    return json(200, { ok: true, requestId });
  } catch (error) {
    console.error(
      enquiryLogRecord("enquiry_delivery_failed", requestId, {
        reason: error instanceof Error ? error.name : "unknown",
      })
    );
    return json(502, {
      error: `Something went wrong sending your enquiry. Please email ${BOOKING_EMAIL_DISPLAY} directly.`,
      requestId,
    });
  }
}

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (
      (url.hostname === SITE_HOSTNAME && url.protocol === "http:") ||
      url.hostname === `www.${SITE_HOSTNAME}`
    ) {
      url.protocol = "https:";
      url.hostname = SITE_HOSTNAME;
      return Response.redirect(url, 308);
    }
    // /events was retired — dates now live on each artist page. The URL was
    // indexed and linked, so send it to the roster instead of a 404.
    if (url.pathname === "/events" || url.pathname === "/events/") {
      url.pathname = "/artists";
      return Response.redirect(url, 301);
    }
    if (url.pathname === "/api/enquiries") {
      if (request.method !== "POST") {
        return new Response(null, { status: 405, headers: { Allow: "POST", ...JSON_HEADERS } });
      }
      return handleEnquiry(request, env);
    }
    const assetResponse = await env.ASSETS.fetch(request);
    if (env.ENVIRONMENT === "production") return assetResponse;
    // Non-production deployments (staging on workers.dev) serve the same export with
    // production canonical URLs baked in; keep them out of search results.
    const headers = new Headers(assetResponse.headers);
    headers.set("X-Robots-Tag", "noindex");
    return new Response(assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers,
    });
  },
};

export default worker;
