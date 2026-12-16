// Names, styles and portraits follow the published artist profiles.
const ROSTER = [
  { name: "C-Systems", style: "Uplifting and progressive trance", portrait: "c-systems" },
  { name: "FROGR", style: "Trance / Hard house / Euro-rave", portrait: "frogr" },
  { name: "Krevix", style: "Trance / Experimental", portrait: "krevix" },
  { name: "Mr B", style: "Trance / Progressive", portrait: "mr-b" },
  { name: "SAGO", style: "Uplifting trance", portrait: "sago" },
  {
    name: "Thiago Genez",
    style: "Progressive trance / Melodic techno / Hard techno",
    portrait: "thiago-genez",
  },
  { name: "Xijaro & Pitch", style: "Uplifting trance", portrait: "xijaro-pitch" },
];
const MAX_REQUESTS = 12;

const STEPS = [
  { id: "artists", label: "Artists", render: renderArtistsStep },
  { id: "event", label: "Event", render: renderEventStep },
  { id: "budget", label: "Budget", render: renderBudgetStep },
  { id: "contact", label: "Contact", render: renderContactStep },
  { id: "review", label: "Review", render: renderReviewStep },
];

const BPM_MIN = 100;
const BPM_MAX = 180;
const BPM_STEP = 5;

// `b2b` groups sets on the same stage that the artists play together as one act.
const newSet = (stageId = null) => ({
  id: stageId ?? 0,
  stageId,
  selected: false,
  start: "",
  length: "",
  end: "",
  role: "",
  energy: "Any",
  band: "",
  bpmMin: "",
  bpmMax: "",
  b2b: null,
});

// Everything a set carries besides its stage: copied together when sets move, merge or split.
const DETAIL_KEYS = ["start", "length", "end", "role", "energy", "band", "bpmMin", "bpmMax"];
const EMPTY_DETAILS = { start: "", length: "", end: "", role: "", energy: "Any", band: "", bpmMin: "", bpmMax: "" };

function detailsOf(set) {
  return Object.fromEntries(DETAIL_KEYS.map((key) => [key, set[key]]));
}

function hasDetails(set) {
  return DETAIL_KEYS.some((key) => set[key] !== EMPTY_DETAILS[key]);
}

// Tempo bands sized to the roster's sound (provisional, pending the maintainer's review).
const TEMPO_BANDS = [
  ["warm", "Warm", 120, 128],
  ["driving", "Driving", 128, 134],
  ["uplifting", "Uplifting", 134, 140],
  ["hard", "Hard", 140, 150],
  ["fast", "Fast", 150, null],
];

function tempoLabel(set) {
  const band = TEMPO_BANDS.find(([id]) => id === set.band);
  if (band) return `${band[1]} · ${band[2]}${band[3] ? `–${band[3]}` : "+"}`;
  if (set.band !== "custom") return "";
  if (set.bpmMin && set.bpmMax)
    return set.bpmMin === set.bpmMax ? `${set.bpmMin} BPM` : `${set.bpmMin}–${set.bpmMax} BPM`;
  if (set.bpmMin) return `From ${set.bpmMin} BPM`;
  if (set.bpmMax) return `Up to ${set.bpmMax} BPM`;
  return "";
}

// Set lengths in minutes, matching the booking Worker's 15-minute duration steps.
const SET_LENGTHS = Array.from({ length: 21 }, (_, index) => 60 + index * 15);

function lengthLabel(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function endFrom(start, length) {
  if (!start || !length) return "";
  const [hours, minutes] = start.split(":").map(Number);
  const total = (hours * 60 + minutes + Number(length)) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

// Times are stored as start + length; the finish is always derived from them.
function setTime(set, start, length) {
  Object.assign(set, { start, length: String(length || ""), end: endFrom(start, length) });
  return set;
}

const newRequest = (id, artist = "") => ({
  id,
  mode: artist ? "known" : "help",
  artist,
  sound: "",
  sets: [newSet(), { ...newSet(1), selected: true }],
});

const initialState = (artist) => ({
  step: 0,
  furthestStep: 0,
  lastRemoval: null,
  removedStage: null,
  splitB2b: null,
  moveMenu: null,
  detailsOpen: null,
  b2bPick: { stageId: null, leads: [] },
  nextB2b: 1,
  setEditor: null,
  nextSlotId: artist ? 2 : 1,
  slots: artist ? [newRequest(1, artist)] : [],
  event: {
    date: "",
    name: "",
    type: "",
    venue: "",
    stages: [{ id: 1, label: "Stage 1", name: "", audience: "" }],
    stageCount: 1,
    stagesCreated: 1,
    country: "",
    city: "",
    ticketing: "",
    lineup: "",
    start: "",
    end: "",
  },
  budget: {
    currency: "EUR",
    range: "",
  },
  contact: {
    name: "",
    email: "",
    company: "",
    phoneCode: "",
    phone: "",
    whatsappSame: false,
    whatsappOtherOpen: false,
    whatsapp: "",
    hearAbout: "",
    message: "",
  },
  error: "",
  submitted: false,
});

const params = new URLSearchParams(location.search);
const requestedArtist = params.get("artist");
const stagePreview = params.get("stages");
let state = initialState(
  ROSTER.some(({ name }) => name === requestedArtist) ? requestedArtist : ""
);

// Keep the existing demo links usable alongside the artist-first preview.
const previewCount = /^[1-9]\d{0,2}$/.test(stagePreview) ? Number(stagePreview) : 0;
const stageDemo =
  previewCount > 0 ||
  ["plan", "move", "artists", "picker", "list", "three", "shared"].includes(stagePreview);
if (stageDemo) {
  state.slots = [newRequest(1, "C-Systems"), newRequest(2, "Thiago Genez")];
  state.nextSlotId = 3;
}
if (stagePreview === "move") {
  setTime(setForStage(state.slots[0], 1), "22:00", "");
  setTime(setForStage(state.slots[1], 1), "23:00", "");
} else if (stagePreview === "shared") {
  setStageCount(2);
  state.event.stages[0].name = "Main";
} else if (previewCount) {
  setStageCount(previewCount);
} else if (stageDemo && stagePreview !== "plan") {
  state.event.stages = [
    { id: 1, label: "Stage 1", name: "Main Stage", audience: "2,000" },
    { id: 2, label: "Stage 2", name: "Psy", audience: "300" },
  ];
  setTime(setForStage(state.slots[0], 1), "22:00", 60);
  setForStage(state.slots[1], 1).selected = false;
  if (stagePreview === "three") {
    state.event.stages.push({ id: 3, label: "Stage 3", name: "Club", audience: "500" });
    state.slots[0].sets.push(setTime({ ...newSet(2), selected: true }, "00:00", 60));
    state.slots[1].sets.push(setTime({ ...newSet(3), selected: true }, "23:00", 60));
  } else {
    state.slots[1].sets.push({ ...newSet(2), selected: true });
  }
  state.event.stageCount = state.event.stagesCreated = state.event.stages.length;
}

const progress = document.querySelector("#progress");
const workArea = document.querySelector("#workArea");
const liveRegion = document.querySelector("#liveRegion");
const themeToggle = document.querySelector("#themeToggle");

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function option(value, label, selectedValue) {
  return `<option value="${escapeHtml(value)}"${value === selectedValue ? " selected" : ""}>${escapeHtml(label)}</option>`;
}

function announce(message) {
  liveRegion.textContent = "";
  window.setTimeout(() => {
    liveRegion.textContent = message;
  }, 20);
}

function queueFocus(selector) {
  window.requestAnimationFrame(() => {
    document.querySelector(selector)?.focus({ preventScroll: true });
  });
}

function stableControlSelector(target) {
  const attributes = ["data-bind", "data-slot-bind", "data-slot-id", "name"];
  const selector = attributes
    .filter((attribute) => target.hasAttribute(attribute))
    .map((attribute) => `[${attribute}="${CSS.escape(target.getAttribute(attribute))}"]`)
    .join("");
  const value = target.getAttribute("value");
  return `${target.tagName.toLowerCase()}${selector}${value === null ? "" : `[value="${CSS.escape(value)}"]`}`;
}

function revealActiveProgress(behavior = "smooth") {
  const navigation = document.querySelector(".step-navigation");
  const active = navigation?.querySelector('[aria-current="step"]');
  if (!navigation || !active || navigation.scrollWidth <= navigation.clientWidth) return;
  navigation.scrollTo({
    left: active.offsetLeft - (navigation.clientWidth - active.offsetWidth) / 2,
    behavior,
  });
}

function setNested(path, value) {
  const keys = path.split(".");
  let target = state;
  for (const key of keys.slice(0, -1)) target = target[key];
  target[keys.at(-1)] = value;
}

function slotName(slot) {
  if (slot.mode === "known") return slot.artist;
  const suggestions = state.slots.filter((item) => item.mode === "help");
  return suggestions.length > 1
    ? `Recommendation ${suggestions.indexOf(slot) + 1}`
    : "Artist recommendation";
}
function renderProgress() {
  progress.classList.toggle("first-visit", state.step === 0 && state.furthestStep === 0);
  progress.innerHTML = STEPS.map(
    (step, index) => `
      <li>
        <button
          class="step-button"
          type="button"
          data-action="go-step"
          data-step="${index}"
          aria-label="${step.label}, step ${index + 1} of ${STEPS.length}"
          ${index > state.furthestStep ? "disabled" : ""}
          ${index === state.step ? 'tabindex="-1"' : ""}
          ${index === state.step ? 'aria-current="step"' : ""}
        >
          <span class="step-number">${String(index + 1).padStart(2, "0")}</span>${step.label}
        </button>
      </li>`
  ).join("");
}

function renderStepHeader(title, copy, prototypeNote = "") {
  return `
    <header class="step-header">
      <h1 id="step-title" tabindex="-1">${title}</h1>
      ${copy ? `<p>${copy}</p>` : ""}
      ${prototypeNote ? `<span class="prototype-flag">${prototypeNote}</span>` : ""}
    </header>`;
}

function renderError() {
  return state.error
    ? `<p class="form-error" role="alert" tabindex="-1">${escapeHtml(state.error)}</p>`
    : "";
}

function renderRosterArtist(artist, index) {
  const slot = state.slots.find((item) => item.artist === artist.name);
  const name = escapeHtml(artist.name);
  return `<li class="roster-row${slot ? " selected" : ""}">
    <label class="roster-choice" for="artist-${index}">
      <img class="artist-portrait" src="portraits/${artist.portrait}.webp" alt="" width="56" height="56" />
      <span class="artist-copy"><strong id="artist-name-${index}">${name}</strong><span id="genre-${index}">${escapeHtml(artist.style)}</span></span>
      <input type="checkbox" id="artist-${index}" data-artist="${name}" aria-labelledby="artist-name-${index}" aria-describedby="genre-${index}"
        ${slot ? `checked data-slot-id="${slot.id}"` : state.slots.length >= MAX_REQUESTS ? "disabled" : ""} />
    </label>
  </li>`;
}

// R2: one "Ask AAA" row; a counter sets how many artists AAA should suggest.
function renderRecommendationChoice() {
  const count = state.slots.filter((slot) => slot.mode === "help").length;
  const full = state.slots.length >= MAX_REQUESTS;
  const stepper = count
    ? `<div class="recommend-count" role="group" aria-labelledby="recommend-count-label">
        <span id="recommend-count-label">How many artists should we suggest?</span>
        <span class="stepper">${iconButton("recommend-fewer", "", ICON.minus, count === 1 ? " disabled" : "", "One fewer recommendation")}<output aria-live="polite">${count}</output>${iconButton("recommend", "", ICON.plus, full ? " disabled" : "", "One more recommendation")}</span>
      </div>`
    : "";
  return `<li class="roster-row${count ? " selected" : ""}">
    <label class="roster-choice" for="recommendation">
      <span class="recommendation-art" aria-hidden="true">?</span>
      <span class="artist-copy"><strong>Ask AAA for recommendations</strong></span>
      <input type="checkbox" id="recommendation" data-artist=""${count ? " checked" : full ? " disabled" : ""} />
    </label>
    ${stepper}
    ${full ? '<p class="selection-limit">You can include up to 12 requests in one quote.</p>' : ""}
  </li>`;
}

function refreshArtists(selector) {
  const expanded = [...workArea.querySelectorAll(".request-preferences[open]")].map(
    (item) => item.id
  );
  render();
  for (const id of expanded) {
    const details = document.getElementById(id);
    if (details) details.open = true;
  }
  const control = document.querySelector(selector);
  if (control) {
    control.focus({ preventScroll: true });
    control.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  }
}

function artistControl(slot) {
  return `input[data-artist="${CSS.escape(slot.artist)}"][data-slot-id="${slot.id}"]`;
}

function addRequest(artist) {
  if (state.slots.length >= MAX_REQUESTS) return;
  const slot = newRequest(state.nextSlotId++, artist);
  state.slots.push(slot);
  state.error = "";
  state.lastRemoval = null;
  refreshArtists(artist ? artistControl(slot) : document.activeElement?.matches('[data-action="recommend"]') ? '[data-action="recommend"]' : "#recommendation");
  announce(`${slotName(slot)} added to your quote.`);
}

function removeRequests(slots, name, focus) {
  const items = slots.map((slot) => ({ slot, index: state.slots.indexOf(slot) }));
  state.lastRemoval = { items, name, furthestStep: state.furthestStep };
  state.slots = state.slots.filter((slot) => !slots.includes(slot));
  if (!state.slots.length) state.furthestStep = 0;
  state.error = "";
  refreshArtists(focus);
  announce(`${name} removed. You can undo this change.`);
}

function removeRequest(slot) {
  removeRequests([slot], slotName(slot), `input[data-artist="${CSS.escape(slot.artist)}"]`);
}
function renderActionDock(nextLabel, { final = false } = {}) {
  return `
    <footer class="action-dock action-dock-simple">
      <div class="dock-actions">
        <button class="button" type="button" data-action="back"${state.step === 0 ? " disabled" : ""}>Back</button>
        <button class="button button-primary" type="button" data-action="${final ? "submit-demo" : "next"}">${nextLabel} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg></button>
      </div>
    </footer>`;
}

function renderArtistsStep() {
  const count = state.slots.length;
  return `
    <div class="quote-step">
      <div class="booking-intro">
        ${renderStepHeader("Which artists would you like to book?", "Select one or more for your quote.")}
        ${renderError()}
      </div>
      <ul class="artist-roster" aria-labelledby="step-title">
        ${ROSTER.map(renderRosterArtist).join("")}
        ${renderRecommendationChoice()}
      </ul>
      ${
        count || state.lastRemoval
          ? `<footer class="quote-continue">
        <div class="selection-status">${
          state.lastRemoval
            ? `<span>${escapeHtml(state.lastRemoval.name)} removed</span><button class="undo-button" type="button" data-action="undo-remove">Undo</button>`
            : `<span><strong>${count}</strong> selected</span>`
        }</div>
        ${count ? '<button class="button button-primary" type="button" data-action="next">Continue to event <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg></button>' : ""}
      </footer>`
          : ""
      }
    </div>`;
}
// D3: an empty field means "not confirmed yet".
function formatEventDate() {
  if (!state.event.date) return "TBC";
  const date = new Date(`${state.event.date}T00:00:00`);
  return Number.isNaN(date.valueOf())
    ? state.event.date
    : new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(
        date
      );
}

function formatEventHours() {
  if (state.event.start && state.event.end) return `${state.event.start}–${state.event.end}`;
  if (state.event.start) return `From ${state.event.start}`;
  if (state.event.end) return `Until ${state.event.end}`;
  return "TBC";
}

function eventProblem() {
  const empty = unusedStages()[0];
  if (empty)
    return {
      field: "stage",
      message: `${stageName(empty)} has no AAA artist. Add one or remove the stage.`,
    };
  return null;
}

function scheduleInput(field, label, type) {
  const id = `event-${field}`;
  return `<label class="field schedule-${field}" for="${id}"><span class="field-label">${label}</span>
    <input class="input" type="${type}" id="${id}" name="${field}" data-bind="event.${field}" value="${escapeHtml(state.event[field])}" /></label>`;
}

// Unnamed stages keep the label they were created with, so removing one never renames another.
function stageName(stage) {
  return stage.name.trim() || stage.label;
}

function plannedStages() {
  return state.event.stages.slice(0, state.event.stageCount);
}

function nameForSet(set) {
  const stage = state.event.stages[set.stageId - 1];
  return stage ? stageName(stage) : "";
}

function setForStage(slot, stageId) {
  let set = slot.sets.find((entry) => entry.stageId === stageId);
  if (!set) {
    set = newSet(stageId);
    slot.sets.push(set);
  }
  return set;
}

function activeSets(slot) {
  const count = state.event.stageCount;
  return slot.sets.filter((set) =>
    set.stageId === null ? Boolean(estimatedTime(set)) : set.stageId <= count && set.selected
  );
}

function estimatedTime(time) {
  if (time?.start && time.end) {
    const nextDay = time.end < time.start ? " (+1 day)" : "";
    return `${time.start}–${time.end}${nextDay}`;
  }
  if (time?.start) return `from ${time.start}`;
  if (time?.length) return `${lengthLabel(Number(time.length))} set`;
  return "";
}

const SHORT_GAP_MINUTES = 15;
const MINUTES_PER_DAY = 24 * 60;

function clockMinutes(value) {
  if (!value) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function minutesLabel(minutes) {
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

function stageTiming(set, index) {
  const start = clockMinutes(set.start);
  let end = clockMinutes(set.end);
  if (start !== null && end !== null && end < start) end += MINUTES_PER_DAY;
  return { name: nameForSet(set) || `Set ${index + 1}`, start, end };
}

function overlapMinutes(first, second) {
  const inside = (point, start, end) =>
    point !== null && start !== null && end !== null && start < point && point < end;
  let longest = null;
  // Shift the second set around midnight to compare both sides of the same event night.
  for (const shift of [-MINUTES_PER_DAY, 0, MINUTES_PER_DAY]) {
    const start = second.start === null ? null : second.start + shift;
    const end = second.end === null ? null : second.end + shift;
    if (first.start !== null && first.end !== null && start !== null && end !== null) {
      const minutes = Math.min(first.end, end) - Math.max(first.start, start);
      if (minutes > 0) longest = Math.max(longest ?? 0, minutes);
    } else if (
      inside(start, first.start, first.end) ||
      inside(end, first.start, first.end) ||
      inside(first.start, start, end) ||
      inside(first.end, start, end) ||
      (start !== null && first.start === start) ||
      (end !== null && first.end === end)
    ) {
      return { minutes: null }; // A known endpoint establishes a clash, but not its duration.
    }
  }
  return longest === null ? null : { minutes: longest };
}

function changeover(from, to) {
  if (from.end === null || to.start === null) return null;
  const minutes = (to.start - (from.end % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return minutes <= SHORT_GAP_MINUTES ? { minutes, from: from.name, to: to.name } : null;
}

function timingWarning(artist, first, second) {
  const overlap = overlapMinutes(first, second);
  if (overlap) {
    const duration = overlap.minutes === null ? "" : ` by ${minutesLabel(overlap.minutes)}`;
    return {
      kind: "overlap",
      text: `${artist}’s sets on ${first.name} and ${second.name} overlap${duration}.`,
    };
  }
  const gap = [changeover(first, second), changeover(second, first)]
    .filter(Boolean)
    .sort((a, b) => a.minutes - b.minutes)[0];
  if (!gap) return null;
  const { minutes, from, to } = gap;
  const text = minutes
    ? `${artist} has ${minutesLabel(minutes)} between ${from} and ${to}.`
    : `${artist} finishes on ${from} just as the set on ${to} starts.`;
  return { kind: "changeover", text };
}

function timingWarnings(slot) {
  const sets = activeSets(slot).flatMap((set, index) =>
    estimatedTime(set) ? [stageTiming(set, index)] : []
  );
  return sets.flatMap((first, index) =>
    sets
      .slice(index + 1)
      .map((second) => timingWarning(slotName(slot), first, second))
      .filter(Boolean)
  );
}

function renderTimingWarnings(slot) {
  const warnings = timingWarnings(slot);
  if (!warnings.length) return "";
  return `<div class="timing-notice">${warnings
    .map(
      ({ kind, text }) =>
        `<p data-timing-kind="${kind}"><strong>${kind === "overlap" ? "Overlapping sets" : "Short gap between sets"}</strong> ${escapeHtml(text)}</p>`
    )
    .join("")}<small>Based on sets taking place on the same night.</small></div>`;
}

function eventWindow() {
  const { start, end } = state.event;
  if (!start || !end) return null;
  const open = clockMinutes(start);
  const close = clockMinutes(end);
  return { open, close: close <= open ? close + MINUTES_PER_DAY : close };
}

// Times before the opening belong to the early hours after midnight.
function outsideEventHours(set, window) {
  const after = (value) => {
    const minutes = clockMinutes(value);
    return minutes === null ? null : minutes < window.open ? minutes + MINUTES_PER_DAY : minutes;
  };
  const start = after(set.start);
  let end = after(set.end);
  if (start !== null && end !== null && end <= start) end += MINUTES_PER_DAY;
  return [start, end].some((point) => point !== null && point > window.close);
}

function stageWarnings() {
  const window = eventWindow();
  return plannedStages().flatMap((stage) => {
    const acts = stageActs(stage.id).filter(([[, set]]) => estimatedTime(set));
    // A single unnamed stage needs no label, as in Review.
    const where =
      state.event.stageCount > 1 || stage.name.trim() ? ` on ${stageName(stage)}` : "";
    const clashes = acts.flatMap((first, index) =>
      acts.slice(index + 1).flatMap((second) => {
        const overlap = overlapMinutes(stageTiming(first[0][1], 0), stageTiming(second[0][1], 0));
        if (!overlap) return [];
        const duration = overlap.minutes === null ? "" : ` by ${minutesLabel(overlap.minutes)}`;
        return [
          {
            kind: "stage-overlap",
            title: "Overlapping sets",
            text: `${actName(first)} and ${actName(second)} overlap${where}${duration}.`,
            join: canJoin(first, second) ? [stage.id, first[0][0].id, second[0][0].id] : null,
          },
        ];
      })
    );
    const outside = window
      ? acts
          .filter(([[, set]]) => outsideEventHours(set, window))
          .map((act) => ({
            kind: "event-hours",
            title: "Outside event hours",
            text: `${actName(act)}${where} plays outside the event hours (${state.event.start}–${state.event.end}).`,
          }))
      : [];
    return [...clashes, ...outside];
  });
}

function renderStageWarnings() {
  const warnings = stageWarnings();
  if (!warnings.length) return "";
  return `<div class="timing-notice">${warnings
    .map(
      ({ kind, title, text, join }) =>
        `<p data-timing-kind="${kind}"><strong>${title}</strong> ${escapeHtml(text)}${join ? ` <button type="button" class="undo-button" data-action="join-b2b" data-join="${join.join(",")}">Make it a B2B</button>` : ""}</p>`
    )
    .join("")}</div>`;
}

function refreshStageWarnings() {
  const region = document.getElementById("timing-stages");
  if (!region) return;
  const template = document.createElement("template");
  template.innerHTML = renderStageWarnings();
  if (region.innerHTML !== template.innerHTML) region.replaceChildren(template.content);
}

function refreshTimingWarnings(slot) {
  const region = document.getElementById(`timing-${slot.id}`);
  if (!region) return;
  const template = document.createElement("template");
  template.innerHTML = renderTimingWarnings(slot);
  if (region.textContent !== template.content.textContent) region.replaceChildren(template.content);
}

const ICON = {
  clock:
    '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/></svg>',
  move: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 5h11m-3-3 3 3-3 3M14 11H3m3-3-3 3 3 3"/></svg>',
  split:
    '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 14V8L3 3m5 5 5-5M3 6V3h3m4 0h3v3"/></svg>',
  sliders:
    '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 4h7m3 0h2M2 8h2m3 0h7M2 12h9"/><circle cx="10.5" cy="4" r="1.5"/><circle cx="5.5" cy="8" r="1.5"/><circle cx="12.5" cy="12" r="1.5"/></svg>',
  plus: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8 2v12M2 8h12"/></svg>',
  minus: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 8h12"/></svg>',
  merge:
    '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 2l5 5v7M13 2 8 7M5 11l3 3 3-3"/></svg>',
  remove:
    '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m4 4 8 8M12 4l-8 8"/></svg>',
  trash:
    '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 4h10M6 4V2.5h4V4M4.5 4l.7 9.5h5.6l.7-9.5"/></svg>',
};

// Square icon button: a short tooltip on hover and focus, and a full accessible name.
function iconButton(action, tip, icon, extra = "", label = tip) {
  return `<button type="button" class="icon-button${action.startsWith("remove") ? " icon-danger" : ""}" data-action="${action}" aria-label="${label}"${tip ? ` data-tip="${tip}"` : ""}${extra}>${icon}</button>`;
}

function timeSummary(set) {
  if (set.start && set.end) return `${set.start}–${set.end}${set.end < set.start ? " (+1 day)" : ""}`;
  if (set.start) return `from ${set.start}`;
  if (set.length) return `${lengthLabel(Number(set.length))} set`;
  return "";
}

// One line under the name: time, role, style, tempo, and a recommendation's note.
function setSummaryParts(slot, set) {
  return [
    timeSummary(set),
    set.role,
    set.energy === "Any" ? "" : set.energy,
    tempoLabel(set),
    slot.mode === "help" && slot.sound.trim() ? `“${slot.sound.trim()}”` : "",
  ].filter(Boolean);
}

function renderSetSummary(slot, set) {
  const parts = setSummaryParts(slot, set);
  const html = parts.length
    ? parts.map((part) => `<span class="summary-part">${escapeHtml(part)}</span>`).join(" · ")
    : "No set details yet";
  return `<p class="set-summary${parts.length ? "" : " is-empty"}" data-set-summary>${html}</p>`;
}

function detailSelect(slot, set, key, label, choices) {
  const id = `set-${slot.id}-${set.id}-${key}`;
  return `<label class="time-input"><span>${label}</span><select class="select" id="${id}" data-set-field="${key}">${choices
    .map(([value, text]) => option(value, text, set[key]))
    .join("")}</select></label>`;
}

// S1: the set's time and sound open together under the row; one row open at a time.
function renderSetDetails(slot, set, act) {
  const bpm = Array.from({ length: (BPM_MAX - BPM_MIN) / BPM_STEP + 1 }, (_, i) => String(BPM_MIN + i * BPM_STEP));
  const custom =
    set.band === "custom"
      ? detailSelect(slot, set, "bpmMin", "BPM from", [["", "Any"], ...bpm.map((v) => [v, v])]) +
        detailSelect(slot, set, "bpmMax", "BPM to", [
          ["", "Any"],
          ...bpm.filter((v) => !set.bpmMin || Number(v) >= Number(set.bpmMin)).map((v) => [v, v]),
        ])
      : "";
  const note =
    slot.mode === "help"
      ? `<label class="time-input detail-note"><span>What sound do you have in mind?</span><textarea class="textarea" data-set-field="sound" maxlength="1000" rows="2">${escapeHtml(slot.sound)}</textarea></label>`
      : "";
  return `<div class="set-details" id="details-${slot.id}-${set.id}">
    <p class="detail-group">Time</p>${renderTimeInputs(slot, set)}
    <p class="detail-group">Sound</p>
    <div class="detail-fields">
      ${detailSelect(slot, set, "role", "Role", [["", "Any"], ...["Opening", "Support", "Headline", "Closing"].map((v) => [v, v])])}
      ${detailSelect(slot, set, "energy", "Style", ["Any", "Warm-up", "Driving", "Uplifting", "Peak-time", "Deep / progressive"].map((v) => [v, v]))}
      ${detailSelect(slot, set, "band", "Tempo", [["", "Any tempo"], ...TEMPO_BANDS.map(([id, name, low, high]) => [id, `${name} · ${low}${high ? `–${high}` : "+"}`]), ["custom", "Custom range…"]])}
      ${custom}
    </div>
    ${note}
    <div class="detail-actions"><button type="button" class="button button-primary" data-action="close-details" aria-label="Done with ${escapeHtml(actName(act))}">Done</button></div>
  </div>`;
}

function endsLabel(set) {
  if (!set.end) return "";
  return `ends ${set.end}${set.end < set.start ? " (+1 day)" : ""}`;
}

// T2: a native start time and a native list of set lengths; the finish is shown, not typed.
function renderTimeInputs(slot, set) {
  const id = `set-${slot.id}-${set.id}`;
  const lengths = SET_LENGTHS.map((minutes) =>
    option(String(minutes), lengthLabel(minutes), set.length)
  ).join("");
  return `<div class="set-times" role="group" aria-labelledby="set-artist-${slot.id}-${set.id}">
    <label class="time-input"><span>Start</span><input class="input" type="time" id="${id}-start" data-set-time="start" aria-label="Estimated start" value="${escapeHtml(set.start)}" /></label>
    <label class="time-input"><span>Length</span><select class="select" id="${id}-length" data-set-time="length" aria-label="Set length">${option("", "Not sure", set.length)}${lengths}</select></label>
    <span class="set-ends" data-set-ends>${escapeHtml(endsLabel(set))}</span></div>`;
}

function artistPortrait(slot) {
  const artist = ROSTER.find((item) => item.name === slot.artist);
  return artist
    ? `<img src="portraits/${artist.portrait}.webp" alt="" width="40" height="40" />`
    : '<span class="set-recommendation" aria-hidden="true">?</span>';
}

function stageSets(stageId) {
  return state.slots.flatMap((slot) => {
    const set = activeSets(slot).find((item) => item.stageId === stageId);
    return set ? [[slot, set]] : [];
  });
}

// An act is one solo set, or the sets of artists playing B2B on that stage.
function stageActs(stageId) {
  const acts = [];
  const groups = new Map();
  for (const entry of stageSets(stageId)) {
    const group = entry[1].b2b;
    if (group !== null && groups.has(group)) groups.get(group).push(entry);
    else {
      const act = [entry];
      acts.push(act);
      if (group !== null) groups.set(group, act);
    }
  }
  return acts;
}

function actOf(slot, set) {
  return stageActs(set.stageId).find((act) => act.some(([item]) => item === slot)) ?? [[slot, set]];
}

function actName(act) {
  return act.map(([slot]) => slotName(slot)).join(" b2b ");
}

// Only named artists play B2B; a recommendation is described in its note instead.
function canJoin(first, second) {
  return (
    first[0][0] !== second[0][0]
  );
}

// The first act with a time gives the B2B its time.
function joinActs(acts) {
  const members = acts.flat();
  const source = acts.find((act) => hasDetails(act[0][1]))?.[0][1];
  const details = source ? detailsOf(source) : { ...EMPTY_DETAILS };
  const group = state.nextB2b++;
  for (const [, set] of members) Object.assign(set, { b2b: group, ...details });
  return members;
}

function joinB2b(first, second) {
  return joinActs([first, second]);
}

// Acts that can join a B2B: named artists only, and at least two of them on the stage.
function pickableActs(stageId) {
  const acts = stageActs(stageId);
  return acts.length > 1 ? acts : [];
}

function pickingOn(stageId) {
  return state.b2bPick.stageId === stageId;
}

function pickedActs(stageId) {
  const { stageId: picked, leads } = state.b2bPick;
  if (picked !== stageId) return [];
  return stageActs(stageId).filter((act) => leads.includes(act[0][0].id));
}

// B2B is opt-in: a quiet link opens selection; only then do rows get checkboxes.
function renderB2bBar(stageId) {
  if (!pickableActs(stageId).length || !pickingOn(stageId)) return "";
  const size = pickedActs(stageId).flat().length;
  return `<div class="b2b-bar" role="group" aria-label="B2B selection">
    <span id="b2b-hint-${stageId}">${size < 2 ? "Select 2 or more artists to play B2B." : `${size} artists selected`}</span>
    <button type="button" class="button button-primary" data-action="make-b2b"${pickedActs(stageId).length < 2 ? " disabled" : ""}>Make B2B</button>
    <button type="button" class="button" data-action="clear-b2b-pick">Cancel</button>
  </div>`;
}

// The time and Split sit under the name, so long B2B names keep the row's width.
// Every row keeps one 40 px face box: a B2B shows two faces on the diagonal, plus a count.
function renderFaces(act) {
  const more = act.length > 2 ? `<span class="face-more">+${act.length - 2}</span>` : "";
  return `<span class="set-portraits${act.length > 1 ? " is-group" : ""}">${act
    .slice(0, 2)
    .map(([member]) => artistPortrait(member))
    .join("")}${more}</span>`;
}

function renderActHeading(act, slot, set) {
  const name = escapeHtml(actName(act));
  const pickable =
    pickingOn(set.stageId) && pickableActs(set.stageId).some((item) => item[0][0] === slot);
  const picked = pickedActs(set.stageId).some((item) => item[0][0] === slot);
  // While selecting, rows that cannot join keep a checkbox-sized gap so every name lines up.
  const check = pickable
    ? `<input type="checkbox" class="b2b-check" data-b2b-pick="${slot.id}"${picked ? " checked" : ""} aria-label="Select ${name} for the B2B" aria-describedby="b2b-hint-${set.stageId}" />`
    : pickingOn(set.stageId)
      ? '<span class="b2b-check" aria-hidden="true"></span>'
      : "";
  return `<div class="set-artist-heading">${check}${renderFaces(act)}
    <h4 id="set-artist-${slot.id}-${set.id}">${act.map(([member]) => `<span class="name-part">${escapeHtml(slotName(member))}</span>`).join(" b2b ")}</h4></div>`;
}

function renderStageArtist(slot, set) {
  const act = actOf(slot, set);
  const name = escapeHtml(actName(act));
  const stages = activeSets(slot).filter((item) => item.stageId);
  const elsewhere = plannedStages().filter((stage) =>
    act.every(([member]) => !activeSets(member).some((item) => item.stageId === stage.id))
  );
  const menuOpen = state.moveMenu?.slotId === slot.id && state.moveMenu?.setId === set.id;
  const menuId = `move-menu-${slot.id}-${set.id}`;
  const move =
    state.event.stageCount > 1 && elsewhere.length
      ? `<span class="move-wrap">${iconButton(
          "open-move",
          elsewhere.length === 1 ? `Move to ${escapeHtml(stageName(elsewhere[0]))}` : "Move to another stage",
          ICON.move,
          elsewhere.length === 1
            ? ` data-move-to="${elsewhere[0].id}"`
            : ` aria-expanded="${menuOpen}" aria-controls="${menuId}"`
        )}${
          menuOpen
            ? `<span class="move-menu" id="${menuId}">${elsewhere.map((stage) => `<button type="button" data-action="move-set" data-move-to="${stage.id}">Move to ${escapeHtml(stageName(stage))}</button>`).join("")}</span>`
            : ""
        }</span>`
      : "";
  const merge = pickableActs(set.stageId).some((item) => item[0][0] === slot)
    ? iconButton("start-b2b", "Make a B2B", ICON.merge, "", `Make a B2B with ${name}`)
    : "";
  const detailsOpen = state.detailsOpen?.slotId === slot.id && state.detailsOpen?.setId === set.id;
  const details = iconButton(
    "open-details",
    "Set details",
    ICON.sliders,
    ` aria-expanded="${detailsOpen}" aria-controls="details-${slot.id}-${set.id}"`,
    `Set details for ${name}`
  );
  const split =
    act.length > 1
      ? iconButton("split-b2b", "Split B2B", ICON.split, "", `Split ${name} into separate sets`)
      : "";
  const remove =
    act.length === 1 && stages.length > 1
      ? iconButton("remove-set", "Remove from this stage", ICON.remove, "", `Remove ${name} from this stage`)
      : "";
  const picked = pickedActs(set.stageId).some((item) => item[0][0] === slot);
  // The time and the icon buttons are one unit: they never wrap apart.
  return `<li class="stage-artist${act.length > 1 ? " stage-b2b-act" : ""}${picked ? " is-picked" : ""}${detailsOpen ? " is-open" : ""}" data-artist-stages="${slot.id}" data-set-id="${set.id}">
    ${renderActHeading(act, slot, set)}${pickingOn(set.stageId) ? "" : `<div class="set-controls" aria-label="${name}">${details}${merge}${move}${split}${remove}</div>`}${renderSetSummary(slot, set)}${detailsOpen ? renderSetDetails(slot, set, act) : ""}</li>`;
}

function renderStageCard(stage) {
  const id = stage.id;
  const multiple = state.event.stageCount > 1;
  const sets = stageSets(id);
  const missing = multiple ? state.slots.filter((slot) => !sets.some(([item]) => item === slot)) : [];
  const title = `stage-title-${id}`;
  const add = missing.length
    ? `<span class="stage-pick"><select class="select stage-add-artist" data-add-artist aria-label="Add an artist to this stage" aria-describedby="${title}${sets.length ? "" : ` stage-error-${id}" aria-invalid="true`}"><option value="">Add artist…</option>${missing.map((slot) => `<option value="${slot.id}">${escapeHtml(slotName(slot))}</option>`).join("")}</select><button type="button" class="button" data-action="add-artist" aria-label="Add the chosen artist to this stage" aria-describedby="${title}">Add</button></span>`
    : "";
  const artists = sets.length
    ? `<ul class="stage-artists">${stageActs(id).map(([[slot, set]]) => renderStageArtist(slot, set)).join("")}</ul>`
    : "";
  const error = sets.length
    ? ""
    : `<span class="field-error" id="stage-error-${id}">No AAA artist on this stage. Add one, or remove the stage.</span>`;
  return `<section class="stage-card${pickingOn(id) ? " is-picking" : ""}" data-venue-stage="${id}" role="group" aria-labelledby="${title}">
    <header class="stage-card-header">
      <h3 id="${title}" class="${multiple ? "stage-card-title" : "sr-only"}">${escapeHtml(stage.label)}</h3>
      <label class="venue-field"><span id="venue-name-${id}">Stage name</span>
        <input class="input" data-stage-field="name" aria-labelledby="venue-name-${id} ${title}" maxlength="80" value="${escapeHtml(stage.name)}"${id === 1 ? ' placeholder="e.g. Main stage"' : ""}></label>
      <label class="venue-field"><span id="venue-audience-${id}">People expected</span>
        <input class="input" data-stage-field="audience" aria-labelledby="venue-audience-${id} ${title}" maxlength="40" value="${escapeHtml(stage.audience)}"${id === 1 ? ' placeholder="e.g. 300"' : ""}></label>
      ${multiple ? `<span class="venue-remove">${iconButton("remove-stage", "Remove stage", ICON.trash, ` aria-describedby="${title}"`)}</span>` : ""}
    </header>
    ${artists}${renderB2bBar(id)}${add ? `<div class="stage-add">${add}${error}</div>` : ""}</section>`;
}

function unusedStages() {
  const used = new Set(
    state.slots
      .flatMap(activeSets)
      .map((set) => set.stageId)
      .filter(Boolean)
  );
  return plannedStages().filter((stage) => !used.has(stage.id));
}

function canAddStage() {
  return state.event.stageCount < 999 && unusedStages().length === 0;
}

function setCountLabel(count) {
  return `${count} ${count === 1 ? "set" : "sets"}`;
}

function stageLayoutTitle() {
  if (state.event.stageCount > 1) return "Where will each artist play?";
  return state.slots.length > 1 ? "Your artists share one stage" : "One stage";
}

function showStagePlan() {
  return state.slots.length > 1 || state.event.stageCount > 1 || state.event.type === "Festival";
}

// One artist at a club night has no stages to plan, only an estimated set time.
function renderSingleSet() {
  const slot = state.slots[0];
  return `<section class="panel event-panel stage-plan" id="stage-details" aria-labelledby="stage-panel-title">
    <header class="panel-header"><h2 class="panel-title" id="stage-panel-title">Set time</h2></header>
    <section class="stage-card" data-venue-stage="1" aria-labelledby="stage-panel-title">
      <ul class="stage-artists">${renderStageArtist(slot, setForStage(slot, 1))}</ul>
    </section><div class="stage-warnings"><div class="artist-warning" id="timing-stages" aria-live="polite" aria-atomic="true">${renderStageWarnings()}</div></div></section>`;
}

function renderStages() {
  if (!showStagePlan()) return renderSingleSet();
  const removed = state.removedStage?.stage;
  const split = state.splitB2b;
  const undo = removed
    ? `<div class="removed-stage"><span>${escapeHtml(stageName(removed))} removed.</span> <button type="button" class="undo-button" data-action="undo-stage-removal">Undo</button></div>`
    : split
      ? `<div class="removed-stage"><span>${escapeHtml(split.name)} split into separate sets.</span> <button type="button" class="undo-button" data-action="undo-split">Undo</button></div>`
      : "";
  const blocked = !canAddStage();
  const hint =
    blocked && state.event.stageCount > 1
      ? '<p class="stage-usage-note" id="add-stage-hint">Give every stage an AAA artist to add another.</p>'
      : "";
  return `<section class="panel event-panel stage-plan" id="stage-details" aria-labelledby="stage-panel-title">
    <header class="panel-header"><h2 class="panel-title" id="stage-panel-title">Stages</h2></header>
    <p class="stage-layout-title" id="stage-layout-title" tabindex="-1">${escapeHtml(stageLayoutTitle())}</p>
    <div id="stage-plan-body">${undo}
      <div class="stage-cards">${plannedStages().map(renderStageCard).join("")}</div>
      <div class="stage-warnings"><div class="artist-warning" id="timing-stages" aria-live="polite" aria-atomic="true">${renderStageWarnings()}</div>${state.slots.map((slot) => `<div class="artist-warning" id="timing-${slot.id}" aria-live="polite" aria-atomic="true">${renderTimingWarnings(slot)}</div>`).join("")}</div>
      <div class="stage-footer">
        <button type="button" class="button add-stage" data-action="add-stage"${blocked ? ` disabled${hint ? ' aria-describedby="add-stage-hint"' : ""}` : ""}>
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M8 2v12M2 8h12"/></svg>Add stage
        </button>${hint}
      </div>
    </div></section>`;
}

function setStageCount(count) {
  state.event.stageCount = count;
  while (state.event.stages.length < count) {
    state.event.stagesCreated += 1;
    state.event.stages.push({
      id: state.event.stages.length + 1,
      label: `Stage ${state.event.stagesCreated}`,
      name: "",
      audience: "",
    });
  }
}

function refreshStagePlan(focus) {
  document.getElementById("stage-details").outerHTML = renderStages();
  if (focus) workArea.querySelector(focus)?.focus();
}

function changeStagePlan(focus, message) {
  state.removedStage = null;
  state.splitB2b = null;
  state.moveMenu = null;
  state.detailsOpen = null;
  state.b2bPick = { stageId: null, leads: [] };
  state.setEditor = null;
  refreshStagePlan(focus);
  announce(message);
}

// Stage ids are positions, so removing one renumbers the stages after it.
function removeStage(id) {
  const stage = state.event.stages[id - 1];
  const slots = [...state.slots];
  if (state.lastRemoval) slots.push(...state.lastRemoval.items.map((item) => item.slot));
  state.removedStage = {
    stage,
    stages: structuredClone(state.event.stages),
    sets: slots.map((slot) => [slot, structuredClone(slot.sets)]),
  };
  state.event.stages.splice(id - 1, 1);
  state.event.stages.forEach((item, index) => (item.id = index + 1));
  state.event.stageCount = state.event.stages.length;
  const moved = [];
  for (const slot of slots) {
    const removed = slot.sets.find((set) => set.stageId === id && set.selected);
    slot.sets = slot.sets.filter((set) => set.stageId !== id);
    for (const set of slot.sets) {
      if (set.stageId > id) set.id = set.stageId = set.stageId - 1;
    }
    // Every artist keeps a stage: one left without any joins the first stage with its time.
    if (removed && !slot.sets.some((set) => set.stageId && set.selected)) {
      Object.assign(setForStage(slot, 1), {
        selected: true,
        ...detailsOf(removed),
      });
      if (state.slots.includes(slot)) moved.push(slotName(slot));
    }
  }
  state.setEditor = null;
  refreshStagePlan('[data-action="undo-stage-removal"]');
  const first = stageName(state.event.stages[0]);
  announce(
    `${stageName(stage)} removed.${moved.length ? ` ${moved.join(", ")} moved to ${first}.` : ""}`
  );
}

function moveSet(slot, source, stageId) {
  const destination = setForStage(slot, stageId);
  if (source === destination || destination.selected) return false;
  Object.assign(destination, { ...detailsOf(source), b2b: source.b2b, selected: true });
  Object.assign(source, { ...EMPTY_DETAILS, selected: false, b2b: null });
  return true;
}

function refreshSetSummary(target, slot, set) {
  const row = target.closest("[data-set-id]");
  const template = document.createElement("template");
  template.innerHTML = renderSetSummary(slot, set);
  row.querySelector("[data-set-summary]").replaceWith(template.content);
}

function moveAct(slot, set, stageId) {
  const act = actOf(slot, set);
  const from = set.stageId;
  for (const [member, memberSet] of act) moveSet(member, memberSet, stageId);
  changeStagePlan(
    `${stageRow(stageId, slot)} [data-set-time="start"]`,
    `${actName(act)} moved to ${nameForSet(setForStage(slot, stageId))}.${emptiedNote(from)}`
  );
}

function stageArtist(target) {
  const row = target.closest("[data-artist-stages]");
  const slot = state.slots.find((item) => item.id === Number(row.dataset.artistStages));
  return { slot, set: slot.sets.find((item) => item.id === Number(row.dataset.setId)) };
}

function emptiedNote(stageId) {
  if (stageSets(stageId).length) return "";
  return ` ${stageName(state.event.stages[stageId - 1])} now has no AAA artist.`;
}

function stageRow(stageId, slot) {
  return `[data-venue-stage="${stageId}"] [data-artist-stages="${slot.id}"]`;
}

function renderEventStep() {
  return `
    ${renderStepHeader("Tell us about the event")}
    <div class="event-layout">
      <section class="panel event-panel" aria-labelledby="eventDateTimeTitle">
          <header class="panel-header">
            <h2 class="panel-title" id="eventDateTimeTitle">Date &amp; time</h2>
          </header>
          <div class="schedule-body">
            <div class="schedule-fields">${scheduleInput("date", "Date", "date")}${scheduleInput("start", "Starts", "time")}${scheduleInput("end", "Ends", "time")}</div>
            <p class="helper-copy" id="schedule-help">Leave any of these empty if it isn’t confirmed yet. The event can end the following day.</p>
          </div>
      </section>
      <section class="panel event-panel" aria-labelledby="eventAboutTitle">
        <header class="panel-header"><h2 class="panel-title" id="eventAboutTitle">About the event</h2></header>
        <div class="event-panel-body event-fields">
          <p class="helper-copy field-wide about-lead">Share what you know and leave the rest blank.</p>
          <label class="field"><span class="field-label">Country</span><input class="input" name="country" data-bind="event.country" value="${escapeHtml(state.event.country)}" placeholder="e.g. Germany" /></label>
          <label class="field"><span class="field-label">City</span><input class="input" data-bind="event.city" value="${escapeHtml(state.event.city)}" placeholder="e.g. Berlin" /></label>
          <label class="field"><span class="field-label">Venue</span><input class="input" data-bind="event.venue" value="${escapeHtml(state.event.venue)}" placeholder="e.g. Fabric" /></label>
          <label class="field"><span class="field-label">Event name</span><input class="input" data-bind="event.name" value="${escapeHtml(state.event.name)}" placeholder="e.g. Saturday Sessions" /></label>
          <label class="field"><span class="field-label">Event type</span><select class="select" data-bind="event.type">${["", "Club Night", "Festival", "Open Air / Day Party", "Other"].map((value) => option(value, value || "Not decided yet", state.event.type)).join("")}</select></label>
          <label class="field"><span class="field-label">Ticketing</span><select class="select" data-bind="event.ticketing">${["", "Ticketed", "Free entry", "Private / guestlist"].map((value) => option(value, value || "Not decided yet", state.event.ticketing)).join("")}</select></label>
          <label class="field field-wide"><span class="field-label">Other artists on the bill</span><textarea class="textarea" data-bind="event.lineup" maxlength="500" rows="2" placeholder="Names of other acts playing, if known">${escapeHtml(state.event.lineup)}</textarea></label>
        </div>
      </section>
      ${renderStages()}
    </div>
    ${renderActionDock("Next: budget")}`;
}

// BA: currency and range on one line, like the phone field.
function renderBudgetStep() {
  const ranges = ["", "Under 1,000", "1,000–2,500", "2,500–5,000", "5,000–10,000", "10,000–25,000", "25,000–50,000", "50,000+", "Prefer to discuss"];
  return `
    ${renderStepHeader("Set the total budget", "One range for all the artists in this enquiry.")}
    ${renderError()}
    <section class="panel">
      <div class="form-grid">
        <div class="field full">
          <span class="field-label" id="budget-label">Total budget for all artists</span>
          <span class="budget-row" role="group" aria-labelledby="budget-label">
            <select class="select" data-bind="budget.currency" aria-label="Currency">${["EUR", "GBP", "USD"].map((value) => option(value, value, state.budget.currency)).join("")}</select>
            <select class="select" data-bind="budget.range" aria-label="Budget range">${ranges.map((value) => option(value, value || "Select a range…", state.budget.range)).join("")}</select>
          </span>
        </div>
        <p class="helper-copy field full">The booking team confirms final fees and availability.</p>
      </div>
    </section>
    ${renderActionDock("Next: contact")}`;
}

function budgetSummary() {
  const { currency, range } = state.budget;
  if (!range) return "Not added";
  return range === "Prefer to discuss" ? range : `${currency} ${range}`;
}

function stagesSummary() {
  const stages = plannedStages();
  const known = stages.some((stage) => stage.name.trim() || stage.audience.trim());
  if (stages.length === 1 && !known) return "";
  return stages
    .map((stage, index) => {
      const audience = stage.audience.trim();
      return `${stageName(stage)}${audience ? ` (${audience} people)` : ""}`;
    })
    .join(" · ");
}

const HEAR_ABOUT = ["Instagram", "SoundCloud / YouTube", "Google search", "Personal referral", "Booked with us before", "Other"];

// Three short groups. WhatsApp is one tick for the common case, with a button for another number.
function renderContactStep() {
  const { contact } = state;
  const problems = contactProblems();
  const codes = [["", "Code"], ["+31", "NL +31"], ["+44", "GB +44"], ["+49", "DE +49"], ["+55", "BR +55"], ["+358", "FI +358"]];
  const other = contact.whatsappOtherOpen
    ? `<label class="field full"><span class="field-label">Other WhatsApp number or @username</span><input class="input" id="contact-whatsapp" data-bind="contact.whatsapp" value="${escapeHtml(contact.whatsapp)}" placeholder="+31 6 1234 5678 or @username" /></label>`
    : `<button type="button" class="button contact-reveal" data-action="whatsapp-other">${ICON.plus}Other WhatsApp number</button>`;
  return `
    ${renderStepHeader("Who should we contact?", "We’ll reply to this email with availability and a quote.")}
    <div class="contact-groups">
      <section class="panel event-panel" aria-labelledby="contact-you">
        <header class="panel-header"><h2 class="panel-title" id="contact-you">You</h2></header>
        <div class="form-grid">
          <p class="required-legend field full">* Required</p>
          ${contactInput("name", "Your name", "text", "Jane Smith", "name", problems)}
          ${contactInput("email", "Email address", "email", "jane@example.com", "email", problems)}
          <label class="field full"><span class="field-label">Company / promoter</span><input class="input" data-bind="contact.company" value="${escapeHtml(contact.company)}" placeholder="Your venue, brand or agency" autocomplete="organization" /></label>
        </div>
      </section>
      <section class="panel event-panel" aria-labelledby="contact-phone">
        <header class="panel-header"><h2 class="panel-title" id="contact-phone">Phone</h2></header>
        <div class="form-grid">
          <label class="field full"><span class="field-label">Phone number</span><span class="phone-row"><select class="select" data-bind="contact.phoneCode" aria-label="Phone country code">${codes
            .map(([value, label]) => option(value, label, contact.phoneCode))
            .join("")}</select><input class="input" type="tel" data-bind="contact.phone" value="${escapeHtml(contact.phone)}" placeholder="Phone number" autocomplete="tel-national" /></span></label>
          <label class="check-row field full"><input type="checkbox" data-bind="contact.whatsappSame"${contact.whatsappSame ? " checked" : ""} /> This number is on WhatsApp</label>
          <div class="field full">${other}</div>
        </div>
      </section>
      <section class="panel event-panel" aria-labelledby="contact-more">
        <header class="panel-header"><h2 class="panel-title" id="contact-more">A little more</h2></header>
        <div class="form-grid">
          <label class="field"><span class="field-label">How did you hear about AAA?</span><select class="select" data-bind="contact.hearAbout">${[["", "Choose…"], ...HEAR_ABOUT.map((v) => [v, v])]
            .map(([value, label]) => option(value, label, contact.hearAbout))
            .join("")}</select></label>
          <label class="field full"><span class="field-label">Anything else?</span><textarea class="textarea" data-bind="contact.message" placeholder="Add context that will help the booking conversation…">${escapeHtml(contact.message)}</textarea></label>
        </div>
      </section>
    </div>
    ${renderActionDock("Review enquiry")}`;
}

// Empty optional fields collapse into one line with a way back to the step.
function reviewMissing(items, step, section) {
  const missing = items.filter(([, value]) => !value).map(([label]) => label);
  if (!missing.length) return "";
  return `<p class="review-wide review-missing"><span class="summary-label">Not added yet</span><br />${escapeHtml(missing.join(" · "))} <button type="button" class="undo-button" data-action="go-step" data-step="${step}" aria-label="Add ${section} details">Add</button></p>`;
}

// Required rows always show, so a gap is visible; optional rows appear only when filled.
function reviewItem(label, value, { required = false, wide = false } = {}) {
  if (!value && !required) return "";
  return `<p${wide ? ' class="review-wide"' : ""}><span class="summary-label">${escapeHtml(label)}</span><br />${escapeHtml(value || "Not added")}</p>`;
}

function reviewArtist(slot, index) {
  const sets = activeSets(slot);
  const stagesNamed = state.event.stageCount > 1 || Boolean(state.event.stages[0].name.trim());
  const details = sets
    .map((set) =>
      [
        stagesNamed ? nameForSet(set) || "Stage undecided" : "",
        set.stageId && actOf(slot, set).length > 1
          ? `B2B with ${actName(actOf(slot, set).filter(([member]) => member !== slot))}`
          : "",
        estimatedTime(set) ? `Est. ${estimatedTime(set)}` : sets.length > 1 ? "Time TBC" : "",
        set.role,
        set.energy === "Any" ? "" : set.energy,
        tempoLabel(set),
      ]
        .filter(Boolean)
        .join(" · ")
    )
    .filter(Boolean)
    .map((text) => `<span class="review-set">${escapeHtml(text)}</span>`)
    .join("");
  return `<li><span>${String(index + 1).padStart(2, "0")}</span><strong>${escapeHtml(slotName(slot))}${sets.length > 1 ? `<small class="set-description">${setCountLabel(sets.length)}</small>` : ""}</strong><div>${slot.mode === "help" && slot.sound.trim() ? `<span class="review-set">${escapeHtml(slot.sound.trim())}</span>` : ""}${details}${renderTimingWarnings(slot)}</div></li>`;
}

function whatsappSummary() {
  const { whatsappSame, whatsappOtherOpen, whatsapp } = state.contact;
  const otherValue = whatsappOtherOpen ? whatsapp.trim() : "";
  return [whatsappSame ? "Same as phone" : "", otherValue].filter(Boolean).join(" · ");
}

function eventOptional() {
  return [
    ["Event", state.event.name],
    ["Type", state.event.type],
    ["Venue", state.event.venue],
    ["Location", [state.event.city, state.event.country].filter(Boolean).join(", ")],
    ["Ticketing", state.event.ticketing],
    ["Other artists", state.event.lineup.trim()],
  ];
}

function contactOptional() {
  return [
    ["Company / promoter", state.contact.company],
    [
      "Phone",
      state.contact.phone &&
        [state.contact.phoneCode, state.contact.phone].filter(Boolean).join(" "),
    ],
    ["WhatsApp", whatsappSummary()],
    ["How you heard about AAA", state.contact.hearAbout],
  ];
}

function renderReviewStep() {
  if (state.submitted) {
    return `
      <section class="success-state">
        <div>
          <span class="success-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12 4 4 10-10"></path></svg></span>
          <h1 tabindex="-1">Prototype complete</h1>
          <p>No enquiry was sent. This confirms the proposed end-to-end interaction, including a mixed lineup and one total event budget.</p>
          <button class="button button-primary" type="button" data-action="restart">Restart prototype</button>
        </div>
      </section>`;
  }

  return `
    ${renderStepHeader("Review your enquiry", "Check everything before you send it. Each section can be edited.")}
    <div class="review-stack">
      <section class="review-section">
        <header class="review-header"><h2 class="panel-title">Artist lineup</h2><button class="review-edit" type="button" data-action="go-step" data-step="0">Edit artists</button></header>
        <div class="review-content"><ol class="review-lineup">${state.slots.map(reviewArtist).join("")}</ol>${renderStageWarnings().replace(/ <button[^>]*data-action="join-b2b"[^>]*>[^<]*<\/button>/g, "")}
        <button type="button" class="undo-button review-stage-edit" data-action="edit-reviewed-sets">${showStagePlan() ? "Edit stages and set times" : "Edit set time"}</button></div>
      </section>
      <section class="review-section">
        <header class="review-header"><h2 class="panel-title">Event</h2><button class="review-edit" type="button" data-action="go-step" data-step="1" aria-label="Edit event">Edit</button></header>
        <div class="review-content">${[
          reviewItem("Date", formatEventDate(), { required: true }),
          reviewItem("Event hours", formatEventHours(), { required: true }),
          ...eventOptional().map(([label, value]) => reviewItem(label, value)),
          reviewItem("Stages", stagesSummary()),
          reviewMissing(eventOptional(), 1, "event"),
        ].join("")}</div>
      </section>
      <section class="review-section">
        <header class="review-header"><h2 class="panel-title">Total budget</h2><button class="review-edit" type="button" data-action="go-step" data-step="2" aria-label="Edit budget">Edit</button></header>
        <div class="review-content"><p><span class="summary-label">All requested artists</span><br />${escapeHtml(budgetSummary())}</p></div>
      </section>
      <section class="review-section">
        <header class="review-header"><h2 class="panel-title">Contact</h2><button class="review-edit" type="button" data-action="go-step" data-step="3" aria-label="Edit contact">Edit</button></header>
        <div class="review-content">${[
          reviewItem("Name", state.contact.name, { required: true }),
          reviewItem("Email", state.contact.email, { required: true }),
          ...contactOptional().map(([label, value]) => reviewItem(label, value)),
          reviewItem("Anything else", state.contact.message, { wide: true }),
          reviewMissing(contactOptional(), 3, "contact"),
        ].join("")}</div>
      </section>
    </div>
    <p class="prototype-disclaimer">Prototype only. The production version would apply validation, Turnstile verification, privacy handling, and the existing first-party enquiry pipeline.</p>
    ${renderActionDock("Send enquiry", { final: true })}`;
}

function render() {
  renderProgress();
  workArea.innerHTML = STEPS[state.step].render();
  // Animate step changes only; replaying it on every control change made the form flicker.
  if (workArea.dataset.renderedStep !== String(state.step)) {
    workArea.dataset.renderedStep = String(state.step);
    workArea.classList.remove("step-reveal");
    void workArea.offsetWidth;
    workArea.classList.add("step-reveal");
  }
}

function stepError(step) {
  if (step === 0 && !state.slots.length) return "Choose an artist or ask for a recommendation.";
  if (step === 1) return eventProblem()?.message ?? "";
  if (STEPS[step].id === "contact") {
    const problems = contactProblems();
    return problems.name ?? problems.email ?? "";
  }
  return "";
}

function contactProblems() {
  const { name, email } = state.contact;
  return {
    name: name.trim() ? undefined : "Add your name.",
    email: !email.trim()
      ? "Add an email address."
      : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ? undefined
        : "Enter a complete email address, such as jane@example.com.",
  };
}

function contactInput(field, label, type, placeholder, autocomplete, problems) {
  const message = state.error ? problems[field] : undefined;
  const id = `contact-${field}`;
  return `<div class="field">
    <label class="field-label" for="${id}">${label} *</label>
    <input class="input" type="${type}" id="${id}" data-bind="contact.${field}" value="${escapeHtml(state.contact[field])}" placeholder="${placeholder}" autocomplete="${autocomplete}" aria-required="true"${message ? ` aria-invalid="true" aria-describedby="${id}-error"` : ""} />
    ${message ? `<span class="field-error" id="${id}-error">${escapeHtml(message)}</span>` : ""}
  </div>`;
}
function focusError() {
  window.requestAnimationFrame(() => {
    const field = workArea.querySelector('[aria-invalid="true"]');
    if (field) {
      field.focus({ preventScroll: true });
      (field.closest(".field") ?? field).scrollIntoView({ block: "center", behavior: "instant" });
    } else {
      workArea.querySelector(".form-error")?.focus();
    }
  });
}

function goToStep(destination, fromLocation = false, focusId = "") {
  const previous = state.step;
  let step = destination;
  let error = "";
  for (let index = 0; index < destination; index += 1) {
    error = stepError(index);
    if (error) {
      step = index;
      break;
    }
  }
  state.step = step;
  state.furthestStep = Math.max(state.furthestStep, step);
  state.error = error;
  state.submitted = false;
  if (previous !== step) {
    state.lastRemoval = null;
  }
  const hash = `#${STEPS[step].id}`;
  if (location.hash !== hash) {
    if (fromLocation || previous === step) history.replaceState(null, "", hash);
    else history.pushState(null, "", hash);
  }
  render();
  revealActiveProgress();
  const editor = state.setEditor;
  const focusTarget =
    (focusId && document.getElementById(focusId)) ||
    (previous === 2 &&
      step === 1 &&
      editor &&
      document.getElementById(`set-${editor.slotId}-${editor.setId}-${editor.kind}`));
  if (error) focusError();
  else if (focusTarget) {
    window.requestAnimationFrame(() => {
      focusTarget.focus({ preventScroll: true });
      focusTarget.scrollIntoView({ block: "center", behavior: "instant" });
    });
  } else if (!fromLocation || previous !== step) queueFocus(".step-header h1");
  if (previous !== step) {
    if (!focusTarget) window.scrollTo(0, 0);
    announce(`${STEPS[step].label} step opened.`);
  }
}

document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;

  if (action === "go-step") goToStep(Number(target.dataset.step));
  if (action === "edit-reviewed-sets") {
    state.setEditor = null;
    goToStep(1, false, "stage-layout-title");
    return;
  }
  if (action === "back" && state.step > 0) goToStep(state.step - 1);
  if (action === "next") goToStep(state.step + 1);
  if (action === "recommend") addRequest("");
  if (action === "add-stage" && canAddStage()) {
    setStageCount(state.event.stageCount + 1);
    const id = state.event.stageCount;
    changeStagePlan(
      `[data-venue-stage="${id}"] [data-stage-field="name"]`,
      `${state.event.stages[id - 1].label} added. Add an artist to it or move one here.`
    );
    return;
  }
  if (action === "remove-stage" && state.event.stageCount > 1) {
    removeStage(Number(target.closest("[data-venue-stage]").dataset.venueStage));
    return;
  }
  if (action === "undo-stage-removal" && state.removedStage) {
    const { stage, stages, sets } = state.removedStage;
    state.event.stages = stages;
    state.event.stageCount = stages.length;
    for (const [slot, previous] of sets) slot.sets = previous;
    changeStagePlan(
      `[data-venue-stage="${stage.id}"] [data-stage-field="name"]`,
      `${stageName(stage)} restored.`
    );
    return;
  }
  if (action === "remove-set") {
    const { slot, set } = stageArtist(target);
    const stage = nameForSet(set);
    set.selected = false;
    changeStagePlan(
      `[data-venue-stage="${set.stageId}"] [data-add-artist]`,
      `${slotName(slot)} removed from ${stage}.${emptiedNote(set.stageId)}`
    );
    return;
  }
  if (action === "whatsapp-other") {
    state.contact.whatsappOtherOpen = true;
    render();
    queueFocus("#contact-whatsapp");
    return;
  }
  if (action === "open-details" || action === "close-details") {
    const { slot, set } = stageArtist(target);
    const open = state.detailsOpen?.slotId === slot.id && state.detailsOpen?.setId === set.id;
    state.detailsOpen = open ? null : { slotId: slot.id, setId: set.id };
    refreshStagePlan(
      open
        ? `${stageRow(set.stageId, slot)} [data-action="open-details"]`
        : `#details-${slot.id}-${set.id} [data-set-time="start"]`
    );
    return;
  }
  if (action === "open-move") {
    const { slot, set } = stageArtist(target);
    if (target.dataset.moveTo) {
      moveAct(slot, set, Number(target.dataset.moveTo));
      return;
    }
    const open = state.moveMenu?.slotId === slot.id && state.moveMenu?.setId === set.id;
    state.moveMenu = open ? null : { slotId: slot.id, setId: set.id };
    refreshStagePlan(open ? `${stageRow(set.stageId, slot)} [data-action="open-move"]` : `#move-menu-${slot.id}-${set.id} button`);
    return;
  }
  if (action === "move-set") {
    const { slot, set } = stageArtist(target);
    moveAct(slot, set, Number(target.dataset.moveTo));
    return;
  }
  if (action === "add-artist") {
    const select = target.closest(".stage-pick").querySelector("select");
    if (!select.value) {
      select.focus();
      return;
    }
    const stageId = Number(target.closest("[data-venue-stage]").dataset.venueStage);
    const slot = state.slots.find((item) => item.id === Number(select.value));
    setForStage(slot, stageId).selected = true;
    changeStagePlan(
      `${stageRow(stageId, slot)} [data-set-time="start"]`,
      `${slotName(slot)} added to ${stageName(state.event.stages[stageId - 1])}.`
    );
    return;
  }
  if (action === "make-b2b") {
    const stageId = state.b2bPick.stageId;
    const acts = pickedActs(stageId);
    if (acts.length < 2) return;
    const members = joinActs(acts);
    changeStagePlan(
      `${stageRow(stageId, members[0][0])} [data-set-time="start"]`,
      `${actName(members)} now play B2B on one line.`
    );
    return;
  }
  // The merge icon opens B2B selection with its own artist ticked; inside selection it toggles.
  if (action === "start-b2b") {
    const stageId = Number(target.closest("[data-venue-stage]").dataset.venueStage);
    const lead = stageArtist(target).slot.id;
    const leads = pickingOn(stageId) ? state.b2bPick.leads : [];
    state.b2bPick = {
      stageId,
      leads: leads.includes(lead) ? leads.filter((id) => id !== lead) : [...leads, lead],
    };
    refreshStagePlan(`[data-b2b-pick="${lead}"]`);
    announce("Select the artists playing together, then choose Make B2B.");
    return;
  }
  if (action === "clear-b2b-pick") {
    const stageId = state.b2bPick.stageId;
    state.b2bPick = { stageId: null, leads: [] };
    refreshStagePlan(`[data-venue-stage="${stageId}"] [data-action="start-b2b"]`);
    announce("B2B selection closed.");
    return;
  }
  if (action === "join-b2b") {
    const [stageId, firstId, secondId] = target.dataset.join.split(",").map(Number);
    const acts = stageActs(stageId);
    const find = (id) => acts.find((act) => act.some(([slot]) => slot.id === id));
    const first = find(firstId);
    const second = find(secondId);
    if (!first || !second || !canJoin(first, second)) return;
    joinB2b(first, second);
    const lead = first[0][0];
    changeStagePlan(
      `${stageRow(stageId, lead)} [data-set-time="start"]`,
      `${actName([...first, ...second])} now play B2B.`
    );
    return;
  }
  if (action === "split-b2b") {
    const { slot, set } = stageArtist(target);
    const act = actOf(slot, set);
    const split = { name: actName(act), sets: act.map(([, item]) => [item, item.b2b]) };
    for (const [, item] of act) item.b2b = null;
    state.setEditor = null;
    state.removedStage = null;
    state.splitB2b = split;
    refreshStagePlan('[data-action="undo-split"]');
    announce(`${split.name} split into separate sets, each keeping the time.`);
    return;
  }
  if (action === "undo-split" && state.splitB2b) {
    const { name, sets } = state.splitB2b;
    for (const [item, group] of sets) item.b2b = group;
    const lead = state.slots.find((slot) => slot.sets.includes(sets[0][0]));
    changeStagePlan(
      lead ? `${stageRow(sets[0][0].stageId, lead)} [data-set-time="start"]` : "",
      `${name} restored as a B2B.`
    );
    return;
  }
  if (action === "undo-remove" && state.lastRemoval) {
    const { items, name, furthestStep } = state.lastRemoval;
    for (const { slot, index } of [...items].sort((a, b) => a.index - b.index))
      state.slots.splice(index, 0, slot);
    state.furthestStep = furthestStep;
    state.lastRemoval = null;
    const first = items[0].slot;
    refreshArtists(first.mode === "help" ? "#recommendation" : artistControl(first));
    announce(`${name} restored.`);
  }
  if (action === "recommend-fewer") {
    const help = state.slots.filter((slot) => slot.mode === "help");
    if (help.length > 1) removeRequests([help.at(-1)], slotName(help.at(-1)), '[data-action="recommend-fewer"]');
  }
  if (action === "submit-demo") {
    state.submitted = true;
    render();
    queueFocus(".success-state h1");
    window.scrollTo({ top: 0, behavior: "smooth" });
    announce("Prototype complete. No enquiry was sent.");
  }
  if (action === "restart") {
    state = initialState();
    goToStep(0);
  }
});

function updateBoundControl(target) {
  if (target.dataset.setTime) {
    state.removedStage = null;
    workArea.querySelector(".removed-stage")?.remove();
    const { slot, set } = stageArtist(target);
    const act = actOf(slot, set);
    set[target.dataset.setTime] = target.value;
    setTime(set, set.start, set.length);
    for (const [, item] of act) setTime(item, set.start, set.length);
    target.closest("[data-set-id]").querySelector("[data-set-ends]").textContent = endsLabel(set);
    refreshSetSummary(target, slot, set);
    for (const [member] of act) refreshTimingWarnings(member);
    refreshStageWarnings();
    return;
  }
  if (target.dataset.setField) {
    const { slot, set } = stageArtist(target);
    const field = target.dataset.setField;
    if (field === "sound") slot.sound = target.value;
    else {
      set[field] = target.value;
      // A new lower bound above the upper one clears the upper bound instead of swapping.
      if (field === "bpmMin" && set.bpmMax && Number(set.bpmMax) < Number(set.bpmMin)) set.bpmMax = "";
      if (field === "band" && set.band !== "custom") Object.assign(set, { bpmMin: "", bpmMax: "" });
      for (const [, item] of actOf(slot, set)) Object.assign(item, detailsOf(set));
    }
    // Choosing a custom range or a new lower bound changes which fields and values exist.
    if (field === "band" || field === "bpmMin") {
      refreshStagePlan(`#${target.id}`);
      return;
    }
    refreshSetSummary(target, slot, set);
    return;
  }
  if (target.dataset.stageField) {
    const id = Number(target.closest("[data-venue-stage]").dataset.venueStage);
    const stage = state.event.stages[id - 1];
    if (stage[target.dataset.stageField] === target.value) return;
    stage[target.dataset.stageField] = target.value;
    if (target.dataset.stageField === "name") {
      for (const button of workArea.querySelectorAll(`[data-move-to="${id}"]`)) {
        const label = `Move to ${stageName(stage)}`;
        if (button.hasAttribute("aria-label")) button.setAttribute("aria-label", label);
        if (button.dataset.tip) button.dataset.tip = label;
        else button.textContent = label;
      }
      for (const slot of state.slots) refreshTimingWarnings(slot);
    }
    return;
  }
  const value = target.type === "checkbox" ? String(target.checked) : target.value;
  if (target.dataset.bind) {
    setNested(target.dataset.bind, target.type === "checkbox" ? target.checked : value);
    const [group, field] = target.dataset.bind.split(".");
    if (group === "contact" && target.getAttribute("aria-invalid") && !contactProblems()[field]) {
      target.removeAttribute("aria-invalid");
      target.removeAttribute("aria-describedby");
      document.getElementById(`${target.id}-error`)?.remove();
    }
    if (state.step === 1) refreshStageWarnings();
    if (state.step === 1 && state.error && state.error !== eventProblem()?.message) {
      state.error = "";
      const invalid = workArea.querySelector('[aria-invalid="true"]');
      if (invalid) {
        invalid.removeAttribute("aria-invalid");
        invalid.removeAttribute("aria-describedby");
        document.getElementById(`${invalid.id}-error`)?.remove();
      }
    }
  }

}

document.addEventListener("focusin", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.dataset.setTime) return;
  const { slot, set } = stageArtist(target);
  state.setEditor = { slotId: slot.id, setId: set.id, kind: target.dataset.setTime };
});

document.addEventListener("input", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
  if (target.dataset.setField === "sound") {
    updateBoundControl(target);
    return;
  }
  updateBoundControl(target);
});

document.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
  if (target.matches("[data-add-artist]")) return;
  if (target.dataset.setField) {
    updateBoundControl(target);
    return;
  }
  if (target.matches("[data-b2b-pick]")) {
    const stageId = Number(target.closest("[data-venue-stage]").dataset.venueStage);
    const lead = Number(target.dataset.b2bPick);
    const pick = state.b2bPick.leads;
    const leads = target.checked ? [...pick, lead] : pick.filter((id) => id !== lead);
    state.b2bPick = { stageId, leads };
    refreshStagePlan(`[data-b2b-pick="${lead}"]`);
    if (leads.length === 2 && target.checked) announce("Make B2B is now available below the list.");
    return;
  }
  if (target.hasAttribute("data-artist")) {
    if (target.checked) addRequest(target.dataset.artist);
    else if (target.dataset.artist === "") {
      const help = state.slots.filter((slot) => slot.mode === "help");
      removeRequests(help, help.length > 1 ? `${help.length} recommendations` : slotName(help[0]), "#recommendation");
    } else removeRequest(state.slots.find((slot) => slot.id === Number(target.dataset.slotId)));
    return;
  }
  const focusSelector = stableControlSelector(target);
  updateBoundControl(target);
  if (state.step === 1) {
    if (
      target.dataset.bind === "event.type"
    ) {
      render();
      workArea.querySelector(focusSelector)?.focus({ preventScroll: true });
    }
    return;
  }
  state.error = "";
  // Re-render only controls that change the visible structure or a live summary.
  // Replacing the DOM when a text/date input blurs can remove the button the
  // pointer is moving toward and swallow its click.
  if (
    !target.dataset.slotBind && target instanceof HTMLSelectElement
  ) {
    render();
    queueFocus(focusSelector);
  }
});

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeToggle.setAttribute(
    "aria-label",
    theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
  );
  try {
    localStorage.setItem("aaa-booking-prototype-theme", theme);
  } catch {
    // Theme persistence is optional in this isolated prototype.
  }
}

themeToggle.addEventListener("click", () => {
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
});

let storedTheme = "";
try {
  storedTheme = localStorage.getItem("aaa-booking-prototype-theme") || "";
} catch {
  storedTheme = "";
}
applyTheme(storedTheme === "light" || storedTheme === "dark" ? storedTheme : "dark");

function openLocation() {
  const id = location.hash.slice(1);
  const destination = STEPS.findIndex((step) => step.id === (id === "timings" ? "budget" : id));
  goToStep(Math.max(0, destination), true);
}

window.addEventListener("popstate", openLocation);
openLocation();
if (stageDemo && state.step === 1) {
  requestAnimationFrame(() =>
    document.getElementById("stage-details")?.scrollIntoView({ block: "start" })
  );
}
revealActiveProgress("auto");
