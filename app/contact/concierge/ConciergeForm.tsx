"use client";

// Booking Concierge (#107): five steps, one enquiry. Mirrors the approved prototype in
// .impeccable/prototypes/booking-concierge; the stage plan lives in EventStep.
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Iso2 } from "intl-tel-input";
import { BUDGET_RANGES, CURRENCY_CODES, HEAR_ABOUT_OPTIONS } from "@/config/booking";
import { BOOKING_EMAIL_DISPLAY } from "@/lib/site";
import PhoneField from "../PhoneField";
import TurnstileWidget from "../TurnstileWidget";
import EmailField from "./EmailField";
import EventStep from "./EventStep";
import {
  type Advisory,
  type Concierge,
  type ContactInfo,
  MAX_REQUESTS,
  ADVISORY_TITLES,
  actName,
  actOf,
  addSlot,
  advisories,
  contactProblems,
  emptyConcierge,
  eventProblem,
  migrateDraft,
  enquiryPayload,
  recommendations,
  slotName,
  showStagePlan,
  stageById,
  stageName,
  stagesNamed,
  stagesSummary,
  tempoSummary,
  timeSummary,
} from "./model";
import "./concierge.css";

export type RosterArtist = { name: string; slug: string; genre: string; image: string };

const STEPS = [
  { id: "artists", label: "Artists" },
  { id: "event", label: "Event" },
  { id: "budget", label: "Budget" },
  { id: "contact", label: "Contact" },
  { id: "review", label: "Review" },
] as const;

const DRAFT_KEY = "aaa-booking-draft-v2";
const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
const RANGE_LABEL = (range: string) => range.replace("-", "–");

// The draft survives closing the tab; anything malformed or naming an unknown artist is dropped.
function readDraft(names: Set<string>): Concierge | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null") as Concierge | null;
    if (!parsed || !Array.isArray(parsed.slots)) return null;
    // Drafts saved before #212 had one set per artist; migrateDraft moves them onto a stage.
    const draft = migrateDraft(parsed);
    const stages = new Set(draft.stages.map((stage) => stage.id));
    const slots = draft.slots
      .filter((slot) => slot && (slot.kind === "recommendation" || names.has(slot.artist)))
      .map((slot) => ({ ...slot, sets: slot.sets.filter((set) => stages.has(set.stage)) }))
      .filter((slot) => slot.sets.length);
    return { ...draft, slots };
  } catch {
    return null;
  }
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M4 12h15m-6-6 6 6-6 6" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      <path d="M8 2v12M2 8h12" />
    </svg>
  );
}

function MinusIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      <path d="M2 8h12" />
    </svg>
  );
}

const subscribeToHydration = () => () => {};

// localStorage is unavailable while the static HTML is generated, so the form mounts after
// hydration and reads its draft straight into the initial state (the MediaConsentBanner pattern).
export default function ConciergeForm(props: {
  roster: RosterArtist[];
  preselectedArtist: string;
}) {
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false
  );
  return hydrated ? <ConciergeSteps {...props} /> : <div className="concierge" aria-busy="true" />;
}

function initialState(roster: RosterArtist[], preselectedArtist: string): Concierge {
  const names = new Set(roster.map((artist) => artist.name));
  const draft = readDraft(names) ?? emptyConcierge();
  // A valid ?artist= link is added on top of the draft.
  return preselectedArtist && !draft.slots.some((slot) => slot.artist === preselectedArtist)
    ? addSlot(draft, preselectedArtist)
    : draft;
}

function ConciergeSteps({
  roster,
  preselectedArtist,
}: {
  roster: RosterArtist[];
  preselectedArtist: string;
}) {
  const [state, setState] = useState<Concierge>(() => initialState(roster, preselectedArtist));
  const [step, setStep] = useState(0);
  const [furthest, setFurthest] = useState(0);
  const [contactChecked, setContactChecked] = useState(false);
  const [lastRemoval, setLastRemoval] = useState<{ previous: Concierge; name: string } | null>(
    null
  );
  const [phoneCountry, setPhoneCountry] = useState<Iso2 | "">("");
  const [submissionId] = useState(() => crypto.randomUUID());
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const furthestRef = useRef(0);
  useEffect(() => {
    furthestRef.current = furthest;
  }, [furthest]);

  useEffect(() => {
    if (submitted) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(state));
    } catch {
      // Storage can be unavailable (private mode); the form still works without a draft.
    }
  }, [state, submitted]);

  // Steps follow the URL hash so the browser Back button moves between them.
  useEffect(() => {
    const open = () => {
      // The page opens without a hash, so going back to it means the first step.
      const index = location.hash ? STEPS.findIndex((item) => `#${item.id}` === location.hash) : 0;
      if (index >= 0) setStep((current) => (index <= furthestRef.current ? index : current));
    };
    window.addEventListener("popstate", open);
    return () => window.removeEventListener("popstate", open);
  }, []);

  function goTo(index: number) {
    const target = Math.max(0, Math.min(index, STEPS.length - 1));
    if (target > 0 && state.slots.length === 0) return;
    // An empty stage is the Event step's one blocking error: stay and focus its Add artist.
    if (target > 1 && eventProblem(state)) {
      setStep(1);
      history.replaceState(null, "", "#event");
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('.stage-add-artist[aria-invalid="true"]')?.focus()
      );
      return;
    }
    if (target > 3 && Object.keys(contactProblems(state.contact)).length) {
      setContactChecked(true);
      setStep(3);
      history.replaceState(null, "", "#contact");
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      );
      return;
    }
    setStep(target);
    setFurthest((current) => Math.max(current, target));
    setLastRemoval(null);
    history.pushState(null, "", `#${STEPS[target].id}`);
    requestAnimationFrame(() => {
      // Instant: the page's smooth scrolling would keep it moving under the next tap.
      window.scrollTo({ top: 0, behavior: "instant" });
      headingRef.current?.focus({ preventScroll: true });
    });
  }

  function toggleArtist(name: string, checked: boolean) {
    if (checked) {
      setState((current) => addSlot(current, name));
      setLastRemoval(null);
      return;
    }
    setLastRemoval({ previous: state, name });
    setState({ ...state, slots: state.slots.filter((slot) => slot.artist !== name) });
  }

  function setRecommendationCount(count: number) {
    const existing = recommendations(state);
    if (count > existing.length) {
      let next = state;
      for (let index = existing.length; index < count; index += 1) next = addSlot(next);
      setState(next);
      setLastRemoval(null);
      return;
    }
    const remove = new Set(existing.slice(count).map((slot) => slot.id));
    setLastRemoval({
      previous: state,
      name: remove.size > 1 ? `${remove.size} recommendations` : slotName(state, existing[count]),
    });
    setState({ ...state, slots: state.slots.filter((slot) => !remove.has(slot.id)) });
  }

  function updateContact(change: Partial<ContactInfo>) {
    setState((current) => ({ ...current, contact: { ...current.contact, ...change } }));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const turnstileToken = String(data.get("cf-turnstile-response") ?? "");
    if (TURNSTILE_SITE_KEY && TURNSTILE_SITE_KEY !== "test-site-key" && !turnstileToken) {
      setSendError("Please complete the security check, then send your enquiry again.");
      return;
    }
    setSending(true);
    setSendError("");
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(
          enquiryPayload(state, {
            submissionId,
            turnstileToken,
            website: String(data.get("website") ?? ""),
          })
        ),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        requestId?: string;
      };
      if (!response.ok) {
        const reference = result.requestId ? ` Reference: ${result.requestId}.` : "";
        throw new Error(`${result.error || "Request failed"}${reference}`);
      }
      setSubmitted(true);
      localStorage.removeItem(DRAFT_KEY);
      requestAnimationFrame(() => headingRef.current?.focus());
    } catch (error) {
      setSendError(
        error instanceof Error && error.message !== "Request failed"
          ? error.message
          : `Something went wrong sending your enquiry. Please email ${BOOKING_EMAIL_DISPLAY} directly.`
      );
    } finally {
      setSending(false);
    }
  }

  if (submitted)
    return (
      <div className="concierge">
        <div className="page-shell">
          <section className="success-state" role="status">
            <div>
              <h1 ref={headingRef} tabIndex={-1}>
                Enquiry sent
              </h1>
              <p>
                Thanks, {state.contact.name.trim()}. We’ve emailed you a copy and aim to reply
                within 48 hours.
              </p>
            </div>
          </section>
        </div>
      </div>
    );

  const count = state.slots.length;

  return (
    <div className="concierge">
      <div className="page-shell">
        <nav className="step-navigation" aria-label="Booking steps">
          <ol className={step === 0 && furthest === 0 ? "first-visit" : undefined}>
            {STEPS.map((item, index) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="step-button"
                  aria-label={`${item.label}, step ${index + 1} of ${STEPS.length}`}
                  aria-current={index === step ? "step" : undefined}
                  disabled={index > furthest}
                  onClick={() => goTo(index)}
                >
                  <span className="step-number">{String(index + 1).padStart(2, "0")}</span>
                  {item.label}
                </button>
              </li>
            ))}
          </ol>
          <span className="compact-step-count" aria-hidden="true">
            {step + 1} of {STEPS.length}
          </span>
        </nav>

        <form
          className="work-area"
          onSubmit={submit}
          noValidate
          // Build-time marker: tests wait for a Turnstile token only when a widget really renders.
          data-turnstile={
            TURNSTILE_SITE_KEY && TURNSTILE_SITE_KEY !== "test-site-key" ? "widget" : "disabled"
          }
        >
          {step === 0 && (
            <div className="quote-step">
              <div className="booking-intro">
                <header className="step-header">
                  <h1 ref={headingRef} tabIndex={-1}>
                    Which artists would you like to book?
                  </h1>
                  <p>Select one or more for your quote.</p>
                </header>
              </div>
              <ul className="artist-roster" aria-label="Artists">
                {roster.map((artist, index) => {
                  const chosen = state.slots.some((slot) => slot.artist === artist.name);
                  return (
                    <li key={artist.slug} className={`roster-row${chosen ? " selected" : ""}`}>
                      <label className="roster-choice" htmlFor={`artist-${index}`}>
                        <Image
                          className="artist-portrait"
                          src={artist.image}
                          alt=""
                          width={56}
                          height={56}
                        />
                        <span className="artist-copy">
                          <strong id={`artist-name-${index}`}>{artist.name}</strong>
                          <span id={`genre-${index}`}>{artist.genre}</span>
                        </span>
                        <input
                          type="checkbox"
                          id={`artist-${index}`}
                          aria-labelledby={`artist-name-${index}`}
                          aria-describedby={`genre-${index}`}
                          checked={chosen}
                          disabled={!chosen && count >= MAX_REQUESTS}
                          onChange={(event) => toggleArtist(artist.name, event.target.checked)}
                        />
                      </label>
                    </li>
                  );
                })}
                <RecommendationRow
                  count={recommendations(state).length}
                  full={count >= MAX_REQUESTS}
                  onCount={setRecommendationCount}
                />
              </ul>
              {(count > 0 || lastRemoval) && (
                <footer className="quote-continue">
                  <div className="selection-status">
                    {lastRemoval ? (
                      <>
                        <span>{lastRemoval.name} removed</span>
                        <button
                          className="undo-button"
                          type="button"
                          onClick={() => {
                            setState(lastRemoval.previous);
                            setLastRemoval(null);
                          }}
                        >
                          Undo
                        </button>
                      </>
                    ) : (
                      <span>
                        <strong>{count}</strong> selected
                      </span>
                    )}
                  </div>
                  {count > 0 && (
                    <button className="button button-primary" type="button" onClick={() => goTo(1)}>
                      Continue to event <ArrowIcon />
                    </button>
                  )}
                </footer>
              )}
            </div>
          )}

          {step === 1 && (
            <EventStep
              state={state}
              setState={setState}
              headingRef={headingRef}
              roster={roster}
              onBack={() => goTo(0)}
              onNext={() => goTo(2)}
            />
          )}

          {step === 2 && (
            <>
              <StepHeader
                headingRef={headingRef}
                title="Set the total budget"
                copy="One range for all the artists in this enquiry."
              />
              <section className="panel">
                <div className="form-grid">
                  <div className="field full">
                    <span className="field-label" id="budget-label">
                      Total budget for all artists
                    </span>
                    {/* biome-ignore lint/a11y/useSemanticElements: a labelled group of two lists */}
                    <span className="budget-row" role="group" aria-labelledby="budget-label">
                      <select
                        className="select"
                        aria-label="Currency"
                        value={state.budget.currency}
                        onChange={(event) =>
                          setState((current) => ({
                            ...current,
                            budget: { ...current.budget, currency: event.target.value },
                          }))
                        }
                      >
                        {CURRENCY_CODES.map((code) => (
                          <option key={code}>{code}</option>
                        ))}
                      </select>
                      <select
                        className="select"
                        aria-label="Budget range"
                        value={state.budget.range}
                        onChange={(event) =>
                          setState((current) => ({
                            ...current,
                            budget: { ...current.budget, range: event.target.value },
                          }))
                        }
                      >
                        <option value="">Select a range…</option>
                        {BUDGET_RANGES.map((range) => (
                          <option key={range} value={range}>
                            {RANGE_LABEL(range)}
                          </option>
                        ))}
                      </select>
                    </span>
                  </div>
                  <p className="helper-copy field full">
                    The booking team confirms final fees and availability.
                  </p>
                </div>
              </section>
              <ActionDock onBack={() => goTo(1)} onNext={() => goTo(3)} nextLabel="Next: contact" />
            </>
          )}

          {step === 3 && (
            <ContactStep
              headingRef={headingRef}
              contact={state.contact}
              checked={contactChecked}
              phoneCountry={phoneCountry}
              onPhoneCountry={setPhoneCountry}
              onChange={updateContact}
              onBack={() => goTo(2)}
              onNext={() => {
                setContactChecked(true);
                goTo(4);
              }}
            />
          )}

          {step === 4 && (
            <ReviewStep
              headingRef={headingRef}
              state={state}
              goTo={goTo}
              sending={sending}
              sendError={sendError}
            />
          )}

          <div className="honeypot" aria-hidden="true">
            <label>
              Website
              <input type="text" name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
        </form>
        <PrivacyNote />
      </div>
    </div>
  );
}

// The notice at the point of collection, carried over from the previous form.
function PrivacyNote() {
  return (
    <p className="prototype-note">
      AAA Artists uses your details to respond to and manage this booking enquiry. We will email you
      a copy so you can reply in the same booking thread. Delivery is handled by Brevo. Read our{" "}
      <Link href="/privacy">privacy notice</Link>. We aim to respond within 48 hours.
    </p>
  );
}

function StepHeader({
  headingRef,
  title,
  copy,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  title: string;
  copy?: string;
}) {
  return (
    <header className="step-header">
      <h1 ref={headingRef} tabIndex={-1}>
        {title}
      </h1>
      {copy && <p>{copy}</p>}
    </header>
  );
}

export { StepHeader, ArrowIcon, PlusIcon };

/** One artist's clashes across stages, with the prototype's same-night note (#212). */
export function SameNightNotice({ notices }: { notices: Advisory[] }) {
  if (!notices.length) return null;
  return (
    <div className="timing-notice">
      {notices.map((notice) => (
        <p key={notice.text} data-timing-kind={notice.kind}>
          <strong>{ADVISORY_TITLES[notice.kind]}</strong> {notice.text}
        </p>
      ))}
      <small>Based on sets taking place on the same night.</small>
    </div>
  );
}

export function ActionDock({
  onBack,
  onNext,
  nextLabel,
  submit = false,
  disabled = false,
}: {
  onBack: () => void;
  onNext?: () => void;
  nextLabel: string;
  submit?: boolean;
  disabled?: boolean;
}) {
  return (
    <footer className="action-dock action-dock-simple">
      <div className="dock-actions">
        <button className="button" type="button" onClick={onBack}>
          Back
        </button>
        <button
          className="button button-primary"
          type={submit ? "submit" : "button"}
          onClick={submit ? undefined : onNext}
          disabled={disabled}
        >
          {nextLabel} <ArrowIcon />
        </button>
      </div>
    </footer>
  );
}

function RecommendationRow({
  count,
  full,
  onCount,
}: {
  count: number;
  full: boolean;
  onCount: (count: number) => void;
}) {
  return (
    <li className={`roster-row${count ? " selected" : ""}`}>
      <label className="roster-choice" htmlFor="recommendation">
        <span className="recommendation-art" aria-hidden="true">
          ?
        </span>
        <span className="artist-copy">
          <strong>Ask AAA for recommendations</strong>
        </span>
        <input
          type="checkbox"
          id="recommendation"
          checked={count > 0}
          disabled={!count && full}
          onChange={(event) => onCount(event.target.checked ? 1 : 0)}
        />
      </label>
      {count > 0 && (
        // biome-ignore lint/a11y/useSemanticElements: a labelled group for the counter
        <div className="recommend-count" role="group" aria-labelledby="recommend-count-label">
          <span id="recommend-count-label">How many artists should we suggest?</span>
          <span className="stepper">
            <button
              type="button"
              className="icon-button"
              aria-label="One fewer recommendation"
              disabled={count === 1}
              onClick={() => onCount(count - 1)}
            >
              <MinusIcon />
            </button>
            <output aria-live="polite">{count}</output>
            <button
              type="button"
              className="icon-button"
              aria-label="One more recommendation"
              disabled={full}
              onClick={() => onCount(count + 1)}
            >
              <PlusIcon />
            </button>
          </span>
        </div>
      )}
      {full && <p className="selection-limit">You can include up to 12 requests in one quote.</p>}
    </li>
  );
}

function ContactStep({
  headingRef,
  contact,
  checked,
  phoneCountry,
  onPhoneCountry,
  onChange,
  onBack,
  onNext,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  contact: ContactInfo;
  checked: boolean;
  phoneCountry: Iso2 | "";
  onPhoneCountry: (country: Iso2 | "") => void;
  onChange: (change: Partial<ContactInfo>) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const problems = checked ? contactProblems(contact) : {};
  const invalid = (field: keyof typeof problems) =>
    problems[field] ? { "aria-invalid": true, "aria-describedby": `contact-${field}-error` } : {};
  return (
    <>
      <StepHeader
        headingRef={headingRef}
        title="Who should we contact?"
        copy="We’ll reply to this email with availability and a quote."
      />
      <div className="contact-groups">
        <section className="panel event-panel" aria-labelledby="contact-you">
          <header className="panel-header">
            <h2 className="panel-title" id="contact-you">
              You
            </h2>
          </header>
          <div className="form-grid">
            <p className="required-legend field full">* Required</p>
            <div className="field">
              <label className="field-label" htmlFor="contact-name">
                Your name *
              </label>
              <input
                className="input"
                id="contact-name"
                name="name"
                autoComplete="name"
                placeholder="Jane Smith"
                aria-required="true"
                value={contact.name}
                onChange={(event) => onChange({ name: event.target.value })}
                {...invalid("name")}
              />
              {problems.name && (
                <span className="field-error" id="contact-name-error">
                  {problems.name}
                </span>
              )}
            </div>
            <div className="field">
              <label className="field-label" htmlFor="contact-email">
                Email address *
              </label>
              <EmailField
                id="contact-email"
                aria-required="true"
                value={contact.email}
                regionHint={phoneCountry}
                error={problems.email}
                onChange={(event) => onChange({ email: event.target.value })}
                onComplete={(email) => onChange({ email })}
                {...invalid("email")}
              />
              {problems.email && (
                <span className="field-error" id="contact-email-error">
                  {problems.email}
                </span>
              )}
            </div>
            <label className="field full">
              <span className="field-label">Company / promoter</span>
              <input
                className="input"
                autoComplete="organization"
                placeholder="Your venue, brand or agency"
                value={contact.company}
                onChange={(event) => onChange({ company: event.target.value })}
              />
            </label>
          </div>
        </section>

        <section className="panel event-panel" aria-labelledby="contact-phone">
          <header className="panel-header">
            <h2 className="panel-title" id="contact-phone">
              Phone
            </h2>
          </header>
          <div className="form-grid">
            <div className="field full">
              <span className="field-label">Phone number</span>
              <PhoneField
                value={contact.phone}
                initialCountry={phoneCountry}
                onChange={(phone) => onChange({ phone })}
                onCountryChange={onPhoneCountry}
                onValidityChange={() => {}}
                onBlur={() => {}}
              />
            </div>
            <label className="check-row field full">
              <input
                type="checkbox"
                checked={contact.whatsappSame}
                onChange={(event) => onChange({ whatsappSame: event.target.checked })}
              />{" "}
              This number is on WhatsApp
            </label>
            <div className="field full">
              {contact.whatsappOtherOpen ? (
                <>
                  <label className="field-label" htmlFor="contact-whatsapp">
                    Other WhatsApp number or @username
                  </label>
                  <input
                    className="input"
                    id="contact-whatsapp"
                    // biome-ignore lint/a11y/noAutofocus: revealed on request, focus follows the action
                    autoFocus
                    placeholder="+31 6 1234 5678 or @username"
                    value={contact.whatsappOther}
                    onChange={(event) => onChange({ whatsappOther: event.target.value })}
                    {...invalid("whatsappOther")}
                  />
                  {problems.whatsappOther && (
                    <span className="field-error" id="contact-whatsappOther-error">
                      {problems.whatsappOther}
                    </span>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className="button contact-reveal"
                  onClick={() => onChange({ whatsappOtherOpen: true })}
                >
                  <PlusIcon />
                  Other WhatsApp number
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="panel event-panel" aria-labelledby="contact-more">
          <header className="panel-header">
            <h2 className="panel-title" id="contact-more">
              A little more
            </h2>
          </header>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">How did you hear about AAA?</span>
              <select
                className="select"
                value={contact.hearAbout}
                onChange={(event) => onChange({ hearAbout: event.target.value })}
              >
                <option value="">Choose…</option>
                {HEAR_ABOUT_OPTIONS.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
            <label className="field full">
              <span className="field-label">Anything else?</span>
              <textarea
                className="textarea"
                maxLength={4000}
                placeholder="Add context that will help the booking conversation…"
                value={contact.message}
                onChange={(event) => onChange({ message: event.target.value })}
              />
            </label>
          </div>
        </section>
      </div>
      <ActionDock onBack={onBack} onNext={onNext} nextLabel="Review enquiry" />
    </>
  );
}

// D3: an empty date means not confirmed yet; a set one reads "01 Dec 2026".
function formatEventDate(value: string) {
  if (!value) return "TBC";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.valueOf())
    ? value
    : new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(
        date
      );
}

function ReviewStep({
  headingRef,
  state,
  goTo,
  sending,
  sendError,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  state: Concierge;
  goTo: (step: number) => void;
  sending: boolean;
  sendError: string;
}) {
  const { event, contact, budget } = state;
  const hours =
    event.start && event.end
      ? `${event.start}–${event.end}`
      : event.start
        ? `From ${event.start}`
        : event.end
          ? `Until ${event.end}`
          : "TBC";
  const eventOptional: [string, string][] = [
    ["Event", event.name],
    ["Type", event.type],
    ["Venue", event.venue],
    ["Location", [event.city, event.country].filter(Boolean).join(", ")],
    ["Ticketing", event.ticketing],
    ["Non-AAA artists", event.lineup.trim()],
  ];
  const whatsapp = [
    contact.whatsappSame ? "Same as phone" : "",
    contact.whatsappOtherOpen ? contact.whatsappOther.trim() : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const contactOptional: [string, string][] = [
    ["Company / promoter", contact.company],
    ["Phone", contact.phone],
    ["WhatsApp", whatsapp],
    ["How you heard about AAA", contact.hearAbout],
  ];
  const item = (label: string, value: string, wide = false) =>
    value ? (
      <p key={label} className={wide ? "review-wide" : undefined}>
        <span className="summary-label">{label}</span>
        <br />
        {value}
      </p>
    ) : null;
  const missing = (items: [string, string][], step: number, section: string) => {
    const labels = items.filter(([, value]) => !value).map(([label]) => label);
    return labels.length ? (
      <p className="review-wide review-missing">
        <span className="summary-label">Not added yet</span>
        <br />
        {labels.join(" · ")}{" "}
        <button
          type="button"
          className="undo-button"
          aria-label={`Add ${section} details`}
          onClick={() => goTo(step)}
        >
          Add
        </button>
      </p>
    ) : null;
  };
  const notices = advisories(state);
  return (
    <>
      <StepHeader
        headingRef={headingRef}
        title="Review your enquiry"
        copy="Check everything before you send it. Each section can be edited."
      />
      <div className="review-stack">
        <section className="review-section">
          <header className="review-header">
            <h2 className="panel-title">Artist lineup</h2>
            <button className="review-edit" type="button" onClick={() => goTo(0)}>
              Edit artists
            </button>
          </header>
          <div className="review-content">
            <ol className="review-lineup">
              {state.slots.map((slot, index) => {
                // One line per artist, as in the prototype; one detail line per set it plays.
                const named = stagesNamed(state);
                const lines = slot.sets.map((set) => {
                  const stage = stageById(state, set.stage);
                  const act = actOf(state, set.id);
                  const time = timeSummary(set);
                  return [
                    named && stage ? stageName(stage) : "",
                    act.length > 1
                      ? `B2B with ${actName(
                          state,
                          act.filter((entry) => entry.slot.id !== slot.id)
                        )}`
                      : "",
                    time ? `Est. ${time}` : slot.sets.length > 1 ? "Time TBC" : "",
                    set.role,
                    set.style,
                    tempoSummary(set),
                  ]
                    .filter(Boolean)
                    .join(" · ");
                });
                return (
                  <li key={slot.id}>
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    <strong>
                      {slotName(state, slot)}
                      {slot.sets.length > 1 && (
                        <small className="set-description">{slot.sets.length} sets</small>
                      )}
                    </strong>
                    <div>
                      {slot.kind === "recommendation" && slot.note.trim() && (
                        <span className="review-set">{slot.note.trim()}</span>
                      )}
                      {lines.filter(Boolean).map((line, lineIndex) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: two sets can read the same
                        <span key={lineIndex} className="review-set">
                          {line}
                        </span>
                      ))}
                      <SameNightNotice
                        notices={notices.filter((notice) => notice.slots?.includes(slot.id))}
                      />
                    </div>
                  </li>
                );
              })}
            </ol>
            {notices.some((notice) => !notice.slots) && (
              <div className="timing-notice">
                {notices
                  .filter((notice) => !notice.slots)
                  .map((notice) => (
                    <p key={notice.text} data-timing-kind={notice.kind}>
                      <strong>{ADVISORY_TITLES[notice.kind]}</strong> {notice.text}
                    </p>
                  ))}
              </div>
            )}
            <button type="button" className="undo-button review-stage-edit" onClick={() => goTo(1)}>
              {showStagePlan(state) ? "Edit stages and set times" : "Edit set details"}
            </button>
          </div>
        </section>
        <section className="review-section">
          <header className="review-header">
            <h2 className="panel-title">Event</h2>
            <button
              className="review-edit"
              type="button"
              aria-label="Edit event"
              onClick={() => goTo(1)}
            >
              Edit
            </button>
          </header>
          <div className="review-content">
            <p>
              <span className="summary-label">Date</span>
              <br />
              {formatEventDate(event.date)}
            </p>
            <p>
              <span className="summary-label">Event hours</span>
              <br />
              {hours}
            </p>
            {item("Stages", stagesSummary(state), true)}
            {eventOptional.map(([label, value]) => item(label, value))}
            {missing(eventOptional, 1, "event")}
          </div>
        </section>
        <section className="review-section">
          <header className="review-header">
            <h2 className="panel-title">Total budget</h2>
            <button
              className="review-edit"
              type="button"
              aria-label="Edit budget"
              onClick={() => goTo(2)}
            >
              Edit
            </button>
          </header>
          <div className="review-content">
            <p>
              <span className="summary-label">All requested artists</span>
              <br />
              {!budget.range
                ? "Not added"
                : budget.range === "Prefer to discuss"
                  ? budget.range
                  : `${budget.currency} ${RANGE_LABEL(budget.range)}`}
            </p>
          </div>
        </section>
        <section className="review-section">
          <header className="review-header">
            <h2 className="panel-title">Contact</h2>
            <button
              className="review-edit"
              type="button"
              aria-label="Edit contact"
              onClick={() => goTo(3)}
            >
              Edit
            </button>
          </header>
          <div className="review-content">
            {item("Name", contact.name)}
            {item("Email", contact.email)}
            {contactOptional.map(([label, value]) => item(label, value))}
            {item("Anything else", contact.message, true)}
            {missing(contactOptional, 3, "contact")}
          </div>
        </section>
      </div>
      {TURNSTILE_SITE_KEY && <TurnstileWidget siteKey={TURNSTILE_SITE_KEY} />}
      {sendError && (
        <p className="form-error" role="alert">
          {sendError}
        </p>
      )}
      <ActionDock
        onBack={() => goTo(3)}
        nextLabel={sending ? "Sending…" : "Send enquiry"}
        submit
        disabled={sending}
      />
    </>
  );
}
