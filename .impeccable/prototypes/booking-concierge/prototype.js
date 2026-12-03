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

const newSet = (stageId = null) => ({
  id: stageId ?? 0,
  stageId,
  selected: false,
  start: "",
  end: "",
});

const newRequest = (id, artist = "") => ({
  id,
  mode: artist ? "known" : "help",
  artist,
  role: "",
  energy: "Any",
  bpmMin: "",
  bpmMax: "",
  sound: "",
  sets: [newSet(), { ...newSet(1), selected: true }],
});

const initialState = (artist) => ({
  step: 0,
  furthestStep: 0,
  lastRemoval: null,
  removedStage: null,
  setEditor: null,
  nextSlotId: artist ? 2 : 1,
  slots: artist ? [newRequest(1, artist)] : [],
  event: {
    dateMode: "tbc",
    date: "",
    timeMode: "tbc",
    name: "",
    type: "",
    venue: "",
    stages: [{ id: 1, name: "", audience: "" }],
    stageCount: 1,
    country: "",
    city: "",
    ticketing: "",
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
    whatsappMode: "none",
    whatsapp: "",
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
  setForStage(state.slots[0], 1).start = "22:00";
  setForStage(state.slots[1], 1).start = "23:00";
} else if (stagePreview === "shared") {
  setStageCount(2);
  state.event.stages[0].name = "Main";
} else if (previewCount) {
  setStageCount(previewCount);
} else if (stageDemo && stagePreview !== "plan") {
  state.event.stages = [
    { id: 1, name: "Main Stage", audience: "2,000" },
    { id: 2, name: "Psy", audience: "300" },
  ];
  Object.assign(setForStage(state.slots[0], 1), { start: "22:00", end: "23:00" });
  setForStage(state.slots[1], 1).selected = false;
  if (stagePreview === "three") {
    state.event.stages.push({ id: 3, name: "Club", audience: "500" });
    state.slots[0].sets.push({ ...newSet(2), selected: true, start: "00:00", end: "01:00" });
    state.slots[1].sets.push({ ...newSet(3), selected: true, start: "23:00", end: "00:00" });
  } else {
    state.slots[1].sets.push({ ...newSet(2), selected: true });
  }
  state.event.stageCount = state.event.stages.length;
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

function renderBpmSelect(slot, key, label) {
  const values = [];
  for (let bpm = BPM_MIN; bpm <= BPM_MAX; bpm += BPM_STEP) values.push(String(bpm));
  return `<label class="field"><span class="field-label">${label}</span>
      <select class="select" data-slot-bind="${key}" data-slot-id="${slot.id}">
        ${option("", "Any", slot[key])}${values.map((bpm) => option(bpm, `${bpm} BPM`, slot[key])).join("")}
      </select></label>`;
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

// A focused note can be inside the viewport and still be behind the sticky Continue bar.
function revealSoundNote() {
  const note = document.activeElement;
  if (!note?.matches('textarea[data-slot-bind="sound"]')) return;
  const viewport = window.visualViewport;
  const visibleBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
  const dockTop = workArea.querySelector(".quote-continue").getBoundingClientRect().top;
  const overlap = note.getBoundingClientRect().bottom + 8 - Math.min(visibleBottom, dockTop);
  if (overlap > 0) window.scrollBy({ top: overlap, behavior: "instant" });
}

workArea.addEventListener("focusin", (event) => {
  if (event.target.matches('textarea[data-slot-bind="sound"]'))
    window.requestAnimationFrame(revealSoundNote);
});
window.visualViewport?.addEventListener("resize", revealSoundNote);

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
function bpmLabel(slot) {
  if (slot.bpmMin && slot.bpmMax) {
    return slot.bpmMin === slot.bpmMax ? `${slot.bpmMin} BPM` : `${slot.bpmMin}–${slot.bpmMax} BPM`;
  }
  if (slot.bpmMin) return `From ${slot.bpmMin} BPM`;
  if (slot.bpmMax) return `Up to ${slot.bpmMax} BPM`;
  return "Any BPM";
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

function renderPreferenceFields(slot) {
  return `
    <label class="field">
      <span class="field-label">Lineup role</span>
      <select class="select" data-slot-bind="role" data-slot-id="${slot.id}">
        ${["", "Opening", "Support", "Headline", "Closing"].map((value) => option(value, value || "Any role", slot.role)).join("")}
      </select>
    </label>
    <label class="field">
      <span class="field-label">Style</span>
      <select class="select" data-slot-bind="energy" data-slot-id="${slot.id}">
        ${["Any", "Warm-up", "Driving", "Uplifting", "Peak-time", "Deep / progressive"].map((value) => option(value, value, slot.energy)).join("")}
      </select>
    </label>
    ${renderBpmSelect(slot, "bpmMin", "BPM from")}
    ${renderBpmSelect(slot, "bpmMax", "BPM to")}`;
}

// A shared name makes the native disclosures an exclusive accordion: one panel open at a time.
function renderPreferences(slot) {
  return `
    <details class="request-preferences" id="prefs-${slot.id}" name="artist-preferences">
      <summary>Set preferences<span class="preference-value" data-summary="${slot.id}">${escapeHtml(setSummary(slot))}</span></summary>
      <div class="editor-fields">${renderPreferenceFields(slot)}</div>
    </details>`;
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
    ${slot ? renderPreferences(slot) : ""}
  </li>`;
}

function renderRecommendation(slot) {
  return `<section class="suggestion" aria-label="${escapeHtml(slotName(slot))}">
    <label class="field">
      <span class="field-label">What sound do you have in mind?</span>
      <textarea class="textarea" data-slot-bind="sound" data-slot-id="${slot.id}" maxlength="1000" rows="2">${escapeHtml(slot.sound)}</textarea>
    </label>
    ${renderPreferences(slot)}
  </section>`;
}

function renderRecommendationChoice(slot, index, choices) {
  const id = `recommendation-${slot?.id ?? "new"}`;
  const label = choices.length === 1 ? "Ask AAA for a recommendation" : slotName(slot);
  const limit = state.slots.length >= MAX_REQUESTS;
  return `<li class="roster-row${slot ? " selected" : ""}">
    <label class="roster-choice" for="${id}">
      <span class="recommendation-art" aria-hidden="true">?</span>
      <span class="artist-copy"><strong>${escapeHtml(label)}</strong></span>
      <input type="checkbox" id="${id}" data-artist="" ${slot ? `checked data-slot-id="${slot.id}"` : limit ? "disabled" : ""} />
    </label>
    ${slot ? renderRecommendation(slot) : ""}
    ${slot && index === choices.length - 1 ? `<button class="add-recommendation" type="button" data-action="recommend"${limit ? " disabled" : ""}>Add another recommendation</button>` : ""}
    ${limit && index === choices.length - 1 ? '<p class="selection-limit">You can include up to 12 requests in one quote.</p>' : ""}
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
  refreshArtists(artistControl(slot));
  announce(`${slotName(slot)} added to your quote.`);
}

function removeRequest(slot) {
  const name = slotName(slot);
  const index = state.slots.indexOf(slot);
  state.lastRemoval = {
    slot,
    index,
    name,
    furthestStep: state.furthestStep,
  };
  state.slots.splice(index, 1);
  if (!state.slots.length) state.furthestStep = 0;
  state.error = "";
  refreshArtists(`input[data-artist="${CSS.escape(slot.artist)}"]`);
  announce(`${name} removed. You can undo this change.`);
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
  const suggestions = state.slots.filter((slot) => slot.mode === "help");
  const count = state.slots.length;
  return `
    <div class="quote-step">
      <div class="booking-intro">
        ${renderStepHeader("Which artists would you like to book?", "Select one or more for your quote.")}
        ${renderError()}
      </div>
      <ul class="artist-roster" aria-labelledby="step-title">
        ${ROSTER.map(renderRosterArtist).join("")}
        ${(suggestions.length ? suggestions : [null]).map(renderRecommendationChoice).join("")}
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
function formatEventDate() {
  if (state.event.dateMode === "tbc") return "TBC";
  if (!state.event.date) return "—";
  const date = new Date(`${state.event.date}T00:00:00`);
  return Number.isNaN(date.valueOf())
    ? state.event.date
    : new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(
        date
      );
}

function formatEventHours() {
  if (state.event.timeMode === "tbc") return "TBC";
  if (state.event.start && state.event.end) return `${state.event.start}–${state.event.end}`;
  if (state.event.start) return `From ${state.event.start}`;
  if (state.event.end) return `Until ${state.event.end}`;
  return "Not added";
}

function eventProblem() {
  const event = state.event;
  if (event.dateMode === "confirmed" && !event.date)
    return { field: "date", message: "Enter the date or choose Not confirmed yet." };
  if (event.timeMode === "confirmed" && !event.start)
    return { field: "start", message: "Enter a start time or choose Not confirmed yet." };
  if (event.timeMode === "confirmed" && !event.end)
    return { field: "end", message: "Enter an end time or choose Not confirmed yet." };
  const empty = unusedStages()[0];
  if (empty)
    return {
      field: "stage",
      message: `${stageName(empty, empty.id - 1)} has no AAA artist. Add one or remove the stage.`,
    };
  return null;
}

function scheduleInput(field, label, type, problem) {
  const invalid = problem?.field === field;
  const id = `event-${field}`;
  return `<div class="field">
    <label class="field-label" for="${id}">${label} *</label>
    <input class="input" type="${type}" id="${id}" name="${field}" data-bind="event.${field}" value="${escapeHtml(state.event[field])}" required${invalid ? ` aria-invalid="true" aria-describedby="${id}-error"` : ""} />
    ${invalid ? `<span class="field-error" id="${id}-error">${escapeHtml(problem.message)}</span>` : ""}
  </div>`;
}

function scheduleMode(field, label, confirmedLabel) {
  const selected = state.event[field];
  return `<label class="schedule-row"><span>${label}</span>
    <select class="select" name="${field}" data-bind="event.${field}">
      ${option("tbc", "Not confirmed yet", selected)}${option("confirmed", confirmedLabel, selected)}
    </select></label>`;
}

function stageName(stage, index) {
  return stage.name.trim() || `Stage ${index + 1}`;
}

function plannedStages() {
  return state.event.stages.slice(0, state.event.stageCount);
}

function nameForSet(set) {
  const stage = state.event.stages[set.stageId - 1];
  return stage ? stageName(stage, stage.id - 1) : "";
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
  if (time?.start) return time.start;
  if (time?.end) return `until ${time.end}`;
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

function refreshTimingWarnings(slot) {
  const region = document.getElementById(`timing-${slot.id}`);
  if (!region) return;
  const template = document.createElement("template");
  template.innerHTML = renderTimingWarnings(slot);
  if (region.textContent !== template.content.textContent) region.replaceChildren(template.content);
}

function renderTimeControl(slot, set) {
  const id = `set-${slot.id}-${set.id}`;
  const open = state.setEditor?.slotId === slot.id && state.setEditor?.setId === set.id;
  const estimate = estimatedTime(set);
  const context = state.event.stageCount > 1 ? ` stage-title-${set.stageId}` : "";
  return `<button type="button" class="undo-button set-time" id="${id}-time" data-action="edit-time" data-kind="time" aria-describedby="set-artist-${slot.id}-${set.id}${context}" aria-expanded="${open}" aria-controls="${id}-fields"><span data-time-value>${escapeHtml(estimate || "Estimated time")}</span></button>
    <div class="set-editor" id="${id}-fields"${open ? "" : " hidden"}>
      ${
        open
          ? `<div class="set-fields">
      <label class="field"><span class="field-label">Estimated start</span><input class="input" type="time" data-set-time="start" value="${escapeHtml(set.start)}" /></label>
      <label class="field"><span class="field-label">Estimated finish</span><input class="input" type="time" data-set-time="end" value="${escapeHtml(set.end)}" /></label>
      </div>`
          : ""
      }</div>`;
}

function artistPortrait(slot) {
  const artist = ROSTER.find((item) => item.name === slot.artist);
  return artist
    ? `<img src="portraits/${artist.portrait}.webp" alt="" width="40" height="40" />`
    : '<span class="set-recommendation" aria-hidden="true">?</span>';
}

function stageOption(stage) {
  return `<option value="${stage.id}" data-stage-label="${stage.id}">${escapeHtml(stageName(stage, stage.id - 1))}</option>`;
}

function stageSets(stageId) {
  return state.slots.flatMap((slot) => {
    const set = activeSets(slot).find((item) => item.stageId === stageId);
    return set ? [[slot, set]] : [];
  });
}

function renderStageArtist(slot, set) {
  const name = escapeHtml(slotName(slot));
  const stages = activeSets(slot).filter((item) => item.stageId);
  const elsewhere = plannedStages().filter(
    (stage) => !stages.some((item) => item.stageId === stage.id)
  );
  const context = `stage-title-${set.stageId}`;
  const move =
    state.event.stageCount > 1 && elsewhere.length
      ? `<select class="select stage-move" data-move-set aria-label="Move ${name} to another stage" aria-describedby="${context}"><option value="">Move to…</option>${elsewhere.map(stageOption).join("")}</select>`
      : "";
  const remove =
    stages.length > 1
      ? `<button type="button" class="remove-set" data-action="remove-set" aria-label="Remove ${name} from this stage" aria-describedby="${context}" title="Remove from this stage"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.5"/></svg></button>`
      : "";
  return `<li class="stage-artist" data-artist-stages="${slot.id}" data-set-id="${set.id}">
    <div class="set-artist-heading">${artistPortrait(slot)}<h4 id="set-artist-${slot.id}-${set.id}">${name}</h4></div>
    ${renderTimeControl(slot, set)}${move}${remove}</li>`;
}

function renderStageCard(stage) {
  const id = stage.id;
  const multiple = state.event.stageCount > 1;
  const sets = stageSets(id);
  const missing = multiple ? state.slots.filter((slot) => !sets.some(([item]) => item === slot)) : [];
  const title = `stage-title-${id}`;
  const add = missing.length
    ? `<select class="select stage-add-artist" data-add-artist aria-label="Add an artist to this stage" aria-describedby="${title}${sets.length ? "" : ` stage-error-${id}" aria-invalid="true`}"><option value="">Add artist…</option>${missing.map((slot) => `<option value="${slot.id}">${escapeHtml(slotName(slot))}</option>`).join("")}</select>`
    : "";
  const artists = sets.length
    ? `<ul class="stage-artists">${sets.map(([slot, set]) => renderStageArtist(slot, set)).join("")}</ul>`
    : "";
  const error = sets.length
    ? ""
    : `<span class="field-error" id="stage-error-${id}">No AAA artist on this stage. Add one, or remove the stage.</span>`;
  return `<section class="stage-card" data-venue-stage="${id}" role="group" aria-labelledby="${title}">
    <header class="stage-card-header">
      <h3 id="${title}" class="${multiple ? "stage-card-title" : "sr-only"}">Stage ${id}</h3>
      <label class="venue-field"><span id="venue-name-${id}">Stage name</span>
        <input class="input" data-stage-field="name" aria-labelledby="venue-name-${id} ${title}" maxlength="80" value="${escapeHtml(stage.name)}"${id === 1 ? ' placeholder="e.g. Main stage"' : ""}></label>
      <label class="venue-field"><span id="venue-audience-${id}">People expected</span>
        <input class="input" data-stage-field="audience" aria-labelledby="venue-audience-${id} ${title}" maxlength="40" value="${escapeHtml(stage.audience)}"${id === 1 ? ' placeholder="e.g. 300"' : ""}></label>
      ${multiple ? `<button type="button" class="undo-button venue-remove" data-action="remove-stage" aria-describedby="${title}">Remove stage</button>` : ""}
    </header>
    ${artists}${add ? `<div class="stage-add">${add}${error}</div>` : ""}</section>`;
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

function renderStages() {
  const removed = state.removedStage?.stage;
  const undo = removed
    ? `<div class="removed-stage"><span>${escapeHtml(stageName(removed, removed.id - 1))} removed.</span> <button type="button" class="undo-button" data-action="undo-stage-removal">Undo</button></div>`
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
      <div class="stage-warnings">${state.slots.map((slot) => `<div class="artist-warning" id="timing-${slot.id}" aria-live="polite" aria-atomic="true">${renderTimingWarnings(slot)}</div>`).join("")}</div>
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
    state.event.stages.push({ id: state.event.stages.length + 1, name: "", audience: "" });
  }
}

function refreshStagePlan(focus) {
  document.getElementById("stage-details").outerHTML = renderStages();
  if (focus) workArea.querySelector(focus)?.focus();
}

function changeStagePlan(focus, message) {
  state.removedStage = null;
  state.setEditor = null;
  refreshStagePlan(focus);
  announce(message);
}

// Stage ids are positions, so removing one renumbers the stages after it.
function removeStage(id) {
  const stage = state.event.stages[id - 1];
  const slots = [...state.slots];
  if (state.lastRemoval) slots.push(state.lastRemoval.slot);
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
        start: removed.start,
        end: removed.end,
      });
      if (state.slots.includes(slot)) moved.push(slotName(slot));
    }
  }
  state.setEditor = null;
  refreshStagePlan('[data-action="undo-stage-removal"]');
  const first = stageName(state.event.stages[0], 0);
  announce(
    `${stageName(stage, id - 1)} removed.${moved.length ? ` ${moved.join(", ")} moved to ${first}.` : ""}`
  );
}

function toggleTimeEditor(slot, set) {
  const active = state.setEditor;
  const closing = active?.slotId === slot.id && active.setId === set.id;
  state.setEditor = closing ? null : { slotId: slot.id, setId: set.id, kind: "time" };
  const id = `#set-${slot.id}-${set.id}`;
  refreshStagePlan(closing ? `${id}-time` : `${id}-fields input`);
}

function moveSet(slot, source, stageId) {
  const destination = setForStage(slot, stageId);
  if (source === destination || destination.selected) return false;
  Object.assign(destination, { start: source.start, end: source.end, selected: true });
  Object.assign(source, { selected: false, start: "", end: "" });
  return true;
}

function stageArtist(target) {
  const row = target.closest("[data-artist-stages]");
  const slot = state.slots.find((item) => item.id === Number(row.dataset.artistStages));
  return { slot, set: slot.sets.find((item) => item.id === Number(row.dataset.setId)) };
}

function emptiedNote(stageId) {
  if (stageSets(stageId).length) return "";
  return ` ${stageName(state.event.stages[stageId - 1], stageId - 1)} now has no AAA artist.`;
}

function stageRow(stageId, slot) {
  return `[data-venue-stage="${stageId}"] [data-artist-stages="${slot.id}"]`;
}

function renderEventStep() {
  const problem = state.error ? eventProblem() : null;
  return `
    ${renderStepHeader("Tell us about the event")}
    <div class="event-layout">
      <section class="panel event-panel" aria-labelledby="eventDateTimeTitle">
          <header class="panel-header">
            <h2 class="panel-title" id="eventDateTimeTitle">Date &amp; time</h2>
          </header>
          <div class="schedule-body">
            ${scheduleMode("dateMode", "Date", "Set a date")}
            ${state.event.dateMode === "confirmed" ? scheduleInput("date", "Event date", "date", problem) : ""}
            ${scheduleMode("timeMode", "Time", "Set times")}
            ${
              state.event.timeMode === "confirmed"
                ? `<div class="field event-hours-field"><div class="inline-fields">${scheduleInput("start", "Starts", "time", problem)}${scheduleInput("end", "Ends", "time", problem)}</div><span class="helper-copy">The event can end the following day.</span></div>`
                : ""
            }
          </div>
      </section>
      <section class="panel event-panel" aria-labelledby="eventIdentityTitle">
        <header class="panel-header"><h2 class="panel-title" id="eventIdentityTitle">Event identity</h2></header>
        <div class="event-panel-body event-fields">
          <label class="field field-wide"><span class="field-label">Event name</span><input class="input" data-bind="event.name" value="${escapeHtml(state.event.name)}" placeholder="e.g. Saturday Sessions" /></label>
          <label class="field"><span class="field-label">Event type</span><select class="select" data-bind="event.type">${["", "Club Night", "Festival", "Open Air / Day Party", "Other"].map((value) => option(value, value || "Select type…", state.event.type)).join("")}</select></label>
          <label class="field"><span class="field-label">Ticketing</span><select class="select" data-bind="event.ticketing">${["", "Ticketed", "Free entry", "Private / guestlist"].map((value) => option(value, value || "Select…", state.event.ticketing)).join("")}</select></label>
        </div>
      </section>
      <section class="panel event-panel" aria-labelledby="eventLocationTitle">
        <header class="panel-header"><h2 class="panel-title" id="eventLocationTitle">Location</h2></header>
        <div class="event-panel-body event-fields">
          <label class="field field-wide"><span class="field-label">Venue / location name</span><input class="input" data-bind="event.venue" value="${escapeHtml(state.event.venue)}" placeholder="e.g. Fabric" /></label>
          <label class="field"><span class="field-label">City</span><input class="input" data-bind="event.city" value="${escapeHtml(state.event.city)}" placeholder="City" /></label>
          <label class="field"><span class="field-label">Country</span><input class="input" name="country" data-bind="event.country" value="${escapeHtml(state.event.country)}" placeholder="e.g. Germany" /></label>
        </div>
      </section>
      ${renderStages()}
    </div>
    ${renderActionDock("Next: budget")}`;
}

function renderBudgetStep() {
  const count = state.slots.length;
  return `
    ${renderStepHeader("Set the total budget", "One range for all the artists in this enquiry.")}
    ${renderError()}
    <section class="panel">
      <div class="form-grid">
        <label class="field"><span class="field-label">Currency</span><select class="select" data-bind="budget.currency">${["EUR", "GBP", "USD"].map((value) => option(value, value, state.budget.currency)).join("")}</select></label>
        <label class="field"><span class="field-label">Total budget <span class="field-hint">(optional)</span></span><select class="select" data-bind="budget.range">${["", "Under 1,000", "1,000–2,500", "2,500–5,000", "5,000–10,000", "10,000–25,000", "25,000–50,000", "50,000+", "Prefer to discuss"].map((value) => option(value, value || "Select a range…", state.budget.range)).join("")}</select></label>
        <p class="helper-copy field full">Covers ${count === 1 ? "the artist" : `the ${count} artists`} in this enquiry. The booking team confirms final fees and availability.</p>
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
      return `${stageName(stage, index)}${audience ? ` (${audience} people)` : ""}`;
    })
    .join(" · ");
}

function renderContactStep() {
  const whatsapp = state.contact.whatsappMode;
  const problems = contactProblems();
  return `
    ${renderStepHeader("Who should we contact?", "We’ll reply to this email with availability and a quote.")}
      <section class="panel">
        <div class="form-grid">
          ${contactInput("name", "Your name", "text", "Jane Smith", "name", problems)}
          ${contactInput("email", "Email address", "email", "jane@example.com", "email", problems)}
          <label class="field full"><span class="field-label">Company / promoter</span><input class="input" data-bind="contact.company" value="${escapeHtml(state.contact.company)}" placeholder="Your venue, brand or agency" autocomplete="organization" /></label>
          <label class="field full"><span class="field-label">Phone number <span class="field-hint">(optional)</span></span><span class="phone-row"><select class="select" data-bind="contact.phoneCode" aria-label="Phone country code">${[
            ["", "Code"],
            ["+31", "NL +31"],
            ["+44", "GB +44"],
            ["+49", "DE +49"],
            ["+55", "BR +55"],
            ["+358", "FI +358"],
          ]
            .map(([value, label]) => option(value, label, state.contact.phoneCode))
            .join(
              ""
            )}</select><input class="input" type="tel" data-bind="contact.phone" value="${escapeHtml(state.contact.phone)}" placeholder="Phone number" autocomplete="tel-national" /></span></label>
          <label class="field full"><span class="field-label">WhatsApp <span class="field-hint">(optional)</span></span><select class="select" data-bind="contact.whatsappMode">${[
            ["none", "Not needed"],
            ["same", "Same as phone number"],
            ["different", "Different number"],
            ["username", "Username"],
          ]
            .map(([value, label]) => option(value, label, whatsapp))
            .join("")}</select></label>
          ${whatsapp === "different" ? `<label class="field full"><span class="field-label">WhatsApp number</span><input class="input" type="tel" data-bind="contact.whatsapp" value="${escapeHtml(state.contact.whatsapp)}" placeholder="International WhatsApp number" /></label>` : ""}
          ${whatsapp === "username" ? `<label class="field full"><span class="field-label">WhatsApp username</span><input class="input" data-bind="contact.whatsapp" value="${escapeHtml(state.contact.whatsapp)}" placeholder="Username without @" /></label>` : ""}
          <label class="field full"><span class="field-label">Anything else? <span class="field-hint">(optional)</span></span><textarea class="textarea" data-bind="contact.message" placeholder="Add context that will help the booking conversation…">${escapeHtml(state.contact.message)}</textarea></label>
        </div>
      </section>
    ${renderActionDock("Review enquiry")}`;
}

// Required rows always show, so a gap is visible; optional rows appear only when filled.
function reviewItem(label, value, { required = false, wide = false } = {}) {
  if (!value && !required) return "";
  return `<p${wide ? ' class="review-wide"' : ""}><span class="summary-label">${escapeHtml(label)}</span><br />${escapeHtml(value || "Not added")}</p>`;
}

function reviewArtist(slot, index) {
  const sets = activeSets(slot);
  const details = sets
    .map(
      (set) =>
        `<span class="review-set">${escapeHtml([nameForSet(set) || "Stage undecided", estimatedTime(set) ? `Est. ${estimatedTime(set)}` : sets.length > 1 ? "Time TBC" : ""].filter(Boolean).join(" · "))}</span>`
    )
    .join("");
  return `<li><span>${String(index + 1).padStart(2, "0")}</span><strong>${escapeHtml(slotName(slot))}${sets.length > 1 ? `<small class="set-description">${setCountLabel(sets.length)}</small>` : ""}</strong><div>${escapeHtml(slotPreferences(slot))}${details}${renderTimingWarnings(slot)}</div></li>`;
}

function setSummary(slot) {
  return [
    slot.role,
    slot.energy === "Any" ? "" : slot.energy,
    slot.bpmMin || slot.bpmMax ? bpmLabel(slot) : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function slotPreferences(slot) {
  return [setSummary(slot), slot.mode === "help" ? slot.sound : ""].filter(Boolean).join(" · ");
}

function whatsappSummary() {
  const { whatsappMode, whatsapp } = state.contact;
  if (whatsappMode === "same") return "Same as phone";
  if (whatsappMode === "username" && whatsapp) return `@${whatsapp.replace(/^@/, "")}`;
  if (whatsappMode === "different") return whatsapp;
  return "";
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
        <div class="review-content"><ol class="review-lineup">${state.slots.map(reviewArtist).join("")}</ol>
        <button type="button" class="undo-button review-stage-edit" data-action="edit-reviewed-sets">Edit stages and set times</button></div>
      </section>
      <section class="review-section">
        <header class="review-header"><h2 class="panel-title">Event</h2><button class="review-edit" type="button" data-action="go-step" data-step="1">Edit</button></header>
        <div class="review-content">${[
          reviewItem("Date", formatEventDate(), { required: true }),
          reviewItem("Event hours", formatEventHours(), { required: true }),
          reviewItem("Event", state.event.name, { required: true }),
          reviewItem("Type", state.event.type),
          reviewItem("Venue", state.event.venue, { required: true }),
          reviewItem("Stages", stagesSummary()),
          reviewItem(
            "Location",
            [state.event.city, state.event.country].filter(Boolean).join(", "),
            { required: true }
          ),
          reviewItem("Ticketing", state.event.ticketing),
        ].join("")}</div>
      </section>
      <section class="review-section">
        <header class="review-header"><h2 class="panel-title">Total budget</h2><button class="review-edit" type="button" data-action="go-step" data-step="2">Edit</button></header>
        <div class="review-content"><p><span class="summary-label">All requested artists</span><br />${escapeHtml(budgetSummary())}</p></div>
      </section>
      <section class="review-section">
        <header class="review-header"><h2 class="panel-title">Contact</h2><button class="review-edit" type="button" data-action="go-step" data-step="3">Edit</button></header>
        <div class="review-content">${[
          reviewItem("Name", state.contact.name, { required: true }),
          reviewItem("Email", state.contact.email, { required: true }),
          reviewItem("Company / promoter", state.contact.company),
          reviewItem(
            "Phone",
            state.contact.phone &&
              [state.contact.phoneCode, state.contact.phone].filter(Boolean).join(" ")
          ),
          reviewItem("WhatsApp", whatsappSummary()),
          reviewItem("Anything else", state.contact.message, { wide: true }),
        ].join("")}</div>
      </section>
    </div>
    <p class="prototype-disclaimer">Prototype only. The production version would apply validation, Turnstile verification, privacy handling, and the existing first-party enquiry pipeline.</p>
    ${renderActionDock("Send enquiry · prototype", { final: true })}`;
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
    <input class="input" type="${type}" id="${id}" data-bind="contact.${field}" value="${escapeHtml(state.contact[field])}" placeholder="${placeholder}" autocomplete="${autocomplete}"${message ? ` aria-invalid="true" aria-describedby="${id}-error"` : ""} />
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
      `Stage ${id} added. Add an artist to it or move one here.`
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
      `${stageName(stage, stage.id - 1)} restored.`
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
  if (action === "edit-time") {
    const { slot, set } = stageArtist(target);
    toggleTimeEditor(slot, set);
    return;
  }
  if (action === "undo-remove" && state.lastRemoval) {
    const { slot, index, furthestStep } = state.lastRemoval;
    state.slots.splice(index, 0, slot);
    state.furthestStep = furthestStep;
    state.lastRemoval = null;
    refreshArtists(artistControl(slot));
    announce(`${slotName(slot)} restored.`);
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
    set[target.dataset.setTime] = target.value;
    target.closest("[data-set-id]").querySelector("[data-time-value]").textContent =
      estimatedTime(set) || "Estimated time";
    refreshTimingWarnings(slot);
    return;
  }
  if (target.dataset.stageField) {
    const id = Number(target.closest("[data-venue-stage]").dataset.venueStage);
    const stage = state.event.stages[id - 1];
    if (stage[target.dataset.stageField] === target.value) return;
    stage[target.dataset.stageField] = target.value;
    if (target.dataset.stageField === "name") {
      for (const label of workArea.querySelectorAll(`[data-stage-label="${id}"]`))
        label.textContent = stageName(stage, id - 1);
      for (const slot of state.slots) refreshTimingWarnings(slot);
    }
    return;
  }
  const value = target.type === "checkbox" ? String(target.checked) : target.value;
  if (target.dataset.bind) {
    setNested(target.dataset.bind, value);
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

  const slotId = Number(target.dataset.slotId);
  const slot = state.slots.find((item) => item.id === slotId);
  if (slot && target.dataset.slotBind) {
    slot[target.dataset.slotBind] = value;
    // A reversed tempo range is read as the same range, so the organiser never sees an error.
    if (slot.bpmMin && slot.bpmMax && Number(slot.bpmMin) > Number(slot.bpmMax)) {
      [slot.bpmMin, slot.bpmMax] = [slot.bpmMax, slot.bpmMin];
      const fields = target.closest(".editor-fields");
      fields.querySelector('[data-slot-bind="bpmMin"]').value = slot.bpmMin;
      fields.querySelector('[data-slot-bind="bpmMax"]').value = slot.bpmMax;
    }
    document.querySelector(`[data-summary="${slot.id}"]`).textContent = setSummary(slot);
  }
}

document.addEventListener("input", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
  updateBoundControl(target);
});

document.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
  if (target.matches("[data-move-set]") && target.value) {
    const { slot, set } = stageArtist(target);
    const stageId = Number(target.value);
    if (moveSet(slot, set, stageId))
      changeStagePlan(
        `${stageRow(stageId, slot)} [data-action="edit-time"]`,
        `${slotName(slot)} moved to ${nameForSet(setForStage(slot, stageId))}.${emptiedNote(set.stageId)}`
      );
    return;
  }
  if (target.matches("[data-add-artist]") && target.value) {
    const stageId = Number(target.closest("[data-venue-stage]").dataset.venueStage);
    const slot = state.slots.find((item) => item.id === Number(target.value));
    setForStage(slot, stageId).selected = true;
    changeStagePlan(
      `${stageRow(stageId, slot)} [data-action="edit-time"]`,
      `${slotName(slot)} added to ${stageName(state.event.stages[stageId - 1], stageId - 1)}.`
    );
    return;
  }
  if (target.hasAttribute("data-artist")) {
    if (target.checked) addRequest(target.dataset.artist);
    else removeRequest(state.slots.find((slot) => slot.id === Number(target.dataset.slotId)));
    return;
  }
  const focusSelector = stableControlSelector(target);
  updateBoundControl(target);
  if (state.step === 1) {
    if (target.name === "dateMode" || target.name === "timeMode") {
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
