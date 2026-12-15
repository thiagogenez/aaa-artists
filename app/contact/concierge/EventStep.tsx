"use client";

// Event step of the Booking Concierge (#107): date and hours, About the event, and the
// single-stage set plan with Set details and optional B2B. Several stages arrive with #212.
import Image from "next/image";
import { useState } from "react";
import {
  BPM_VALUES,
  CAPACITY_RANGES,
  DURATION_VALUES,
  EVENT_TYPES,
  SET_ROLES,
  SET_STYLES,
  TEMPO_BANDS,
  TICKETING_OPTIONS,
} from "@/config/booking";
import CityCombobox from "../CityCombobox";
import CountryCombobox from "../CountryCombobox";
import { ActionDock, StepHeader, type RosterArtist } from "./ConciergeForm";
import {
  type Act,
  type Concierge,
  type EventInfo,
  type SetDetails,
  acts,
  actName,
  advisories,
  currencyForCountry,
  joinActs,
  lengthLabel,
  setFinish,
  slotName,
  splitAct,
  summaryParts,
  updateSet,
} from "./model";

type Props = {
  state: Concierge;
  setState: React.Dispatch<React.SetStateAction<Concierge>>;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  roster: RosterArtist[];
  onBack: () => void;
  onNext: () => void;
};

function Icon({ path, ...rest }: { path: string } & React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      {...rest}
    >
      <path d={path} />
    </svg>
  );
}

const SLIDERS = "M2 4h7m3 0h2M2 8h2m3 0h7M2 12h9";
const MERGE = "M3 2l5 5v7M13 2 8 7M5 11l3 3 3-3";
const SPLIT = "M8 14V8L3 3m5 5 5-5M3 6V3h3m4 0h3v3";

function IconButton({
  label,
  tip,
  path,
  ...rest
}: { label: string; tip: string; path: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="icon-button" aria-label={label} data-tip={tip} {...rest}>
      <Icon path={path} />
      {path === SLIDERS && (
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          style={{ position: "absolute" }}
        >
          <circle cx="10.5" cy="4" r="1.5" />
          <circle cx="5.5" cy="8" r="1.5" />
          <circle cx="12.5" cy="12" r="1.5" />
        </svg>
      )}
    </button>
  );
}

export default function EventStep({ state, setState, headingRef, roster, onBack, onNext }: Props) {
  const [detailsOpen, setDetailsOpen] = useState<number | null>(null);
  const [picking, setPicking] = useState<number[] | null>(null);
  const [splitUndo, setSplitUndo] = useState<{ previous: Concierge; name: string } | null>(null);
  const event = state.event;
  const setEvent = (change: Partial<EventInfo>) =>
    setState((current) => ({ ...current, event: { ...current.event, ...change } }));
  const lineup = acts(state.slots);
  const showPlan = state.slots.length > 1 || event.type === "Festival";
  const pickable = lineup.length > 1;
  const notices = advisories(state);
  const portrait = (name: string) => roster.find((artist) => artist.name === name)?.image;

  function join(leads: number[]) {
    setState((current) => joinActs(current, leads));
    setPicking(null);
    setSplitUndo(null);
  }

  function renderFaces(act: Act) {
    return (
      <span className={`set-portraits${act.length > 1 ? " is-group" : ""}`}>
        {act.slice(0, 2).map((slot) => {
          const image = slot.kind === "artist" ? portrait(slot.artist) : undefined;
          return image ? (
            <Image key={slot.id} src={image} alt="" width={40} height={40} />
          ) : (
            <span key={slot.id} className="set-recommendation" aria-hidden="true">
              ?
            </span>
          );
        })}
        {act.length > 2 && <span className="face-more">+{act.length - 2}</span>}
      </span>
    );
  }

  function renderRow(act: Act) {
    const lead = act[0];
    const name = actName(state, act);
    const open = detailsOpen === lead.id;
    const picked = picking?.includes(lead.id) ?? false;
    const parts = summaryParts(act);
    return (
      <li
        key={lead.id}
        className={`stage-artist${act.length > 1 ? " stage-b2b-act" : ""}${picked ? " is-picked" : ""}${open ? " is-open" : ""}`}
      >
        <div className="set-artist-heading">
          {picking && (
            <input
              type="checkbox"
              className="b2b-check"
              aria-label={`Select ${name} for the B2B`}
              checked={picked}
              onChange={(eventChange) =>
                setPicking((current) =>
                  eventChange.target.checked
                    ? [...(current ?? []), lead.id]
                    : (current ?? []).filter((id) => id !== lead.id)
                )
              }
            />
          )}
          {renderFaces(act)}
          <h4 id={`set-artist-${lead.id}`}>
            {act.map((slot, index) => (
              <span key={slot.id}>
                {index > 0 && " b2b "}
                <span className="name-part">{slotName(state, slot)}</span>
              </span>
            ))}
          </h4>
        </div>
        {!picking && (
          // biome-ignore lint/a11y/useSemanticElements: a labelled group of one row's actions
          <div className="set-controls" role="group" aria-label={name}>
            <IconButton
              label={`Set details for ${name}`}
              tip="Set details"
              path={SLIDERS}
              aria-expanded={open}
              aria-controls={`details-${lead.id}`}
              onClick={() => setDetailsOpen(open ? null : lead.id)}
            />
            {pickable && (
              <IconButton
                label={`Make a B2B with ${name}`}
                tip="Make a B2B"
                path={MERGE}
                onClick={() => {
                  setPicking([lead.id]);
                  setDetailsOpen(null);
                }}
              />
            )}
            {act.length > 1 && (
              <IconButton
                label={`Split ${name} into separate sets`}
                tip="Split B2B"
                path={SPLIT}
                onClick={() => {
                  setSplitUndo({ previous: state, name });
                  setState((current) => splitAct(current, lead.id));
                }}
              />
            )}
          </div>
        )}
        <p className={`set-summary${parts.length ? "" : " is-empty"}`} data-set-summary>
          {parts.length
            ? parts.map((part, index) => (
                <span key={part}>
                  {index > 0 && " · "}
                  <span className="summary-part">{part}</span>
                </span>
              ))
            : "No set details yet"}
        </p>
        {open && (
          <SetDetailsPanel
            act={act}
            name={name}
            onChange={(change) => setState((current) => updateSet(current, lead.id, change))}
            slotLabel={(slot) => slotName(state, slot)}
            onNote={(slotId, note) =>
              setState((current) => ({
                ...current,
                slots: current.slots.map((slot) => (slot.id === slotId ? { ...slot, note } : slot)),
              }))
            }
            onDone={() => setDetailsOpen(null)}
          />
        )}
      </li>
    );
  }

  return (
    <>
      <StepHeader headingRef={headingRef} title="Tell us about the event" />
      <div className="event-layout">
        <section className="panel event-panel" aria-labelledby="eventDateTimeTitle">
          <header className="panel-header">
            <h2 className="panel-title" id="eventDateTimeTitle">
              Date &amp; time
            </h2>
          </header>
          <div className="schedule-body">
            <div className="schedule-fields">
              <label className="field schedule-date" htmlFor="event-date">
                <span className="field-label">Date</span>
                <input
                  className="input"
                  type="date"
                  id="event-date"
                  value={event.date}
                  onChange={(e) => setEvent({ date: e.target.value })}
                />
              </label>
              <label className="field" htmlFor="event-start">
                <span className="field-label">Starts</span>
                <input
                  className="input"
                  type="time"
                  id="event-start"
                  value={event.start}
                  onChange={(e) => setEvent({ start: e.target.value })}
                />
              </label>
              <label className="field" htmlFor="event-end">
                <span className="field-label">Ends</span>
                <input
                  className="input"
                  type="time"
                  id="event-end"
                  value={event.end}
                  onChange={(e) => setEvent({ end: e.target.value })}
                />
              </label>
            </div>
            <p className="helper-copy">
              Leave any of these empty if it isn’t confirmed yet. The event can end the following
              day.
            </p>
          </div>
        </section>

        <section className="panel event-panel" aria-labelledby="eventAboutTitle">
          <header className="panel-header">
            <h2 className="panel-title" id="eventAboutTitle">
              About the event
            </h2>
          </header>
          <div className="event-panel-body event-fields">
            <p className="helper-copy field-wide about-lead">
              Share what you know and leave the rest blank.
            </p>
            <div className="field">
              <span className="field-label">Country</span>
              <CountryCombobox
                value={event.country}
                onChange={(country) =>
                  setState((current) => ({
                    ...current,
                    event: { ...current.event, country, city: "" },
                    budget: {
                      ...current.budget,
                      currency: currencyForCountry(country) ?? current.budget.currency,
                    },
                  }))
                }
              />
            </div>
            <div className="field">
              <span className="field-label">City</span>
              <CityCombobox
                country={event.country}
                value={event.city}
                onChange={(city) => setEvent({ city })}
              />
            </div>
            <label className="field">
              <span className="field-label">Venue</span>
              <input
                className="input"
                placeholder="e.g. Fabric"
                maxLength={120}
                value={event.venue}
                onChange={(e) => setEvent({ venue: e.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Event name</span>
              <input
                className="input"
                placeholder="e.g. Saturday Sessions"
                maxLength={120}
                value={event.name}
                onChange={(e) => setEvent({ name: e.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Event type</span>
              <select
                className="select"
                value={event.type}
                onChange={(e) => setEvent({ type: e.target.value })}
              >
                <option value="">Not decided yet</option>
                {EVENT_TYPES.map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Ticketing</span>
              <select
                className="select"
                value={event.ticketing}
                onChange={(e) => setEvent({ ticketing: e.target.value })}
              >
                <option value="">Not decided yet</option>
                {TICKETING_OPTIONS.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">People expected</span>
              <select
                className="select"
                value={event.capacity}
                onChange={(e) => setEvent({ capacity: e.target.value })}
              >
                <option value="">Not decided yet</option>
                {CAPACITY_RANGES.map((range) => (
                  <option key={range} value={range}>
                    {range.replace("-", "–")}
                  </option>
                ))}
              </select>
            </label>
            <label className="field field-wide">
              <span className="field-label">Non-AAA artists on the bill</span>
              <textarea
                className="textarea"
                rows={2}
                maxLength={500}
                placeholder="Names of other acts playing, if known"
                value={event.lineup}
                onChange={(e) => setEvent({ lineup: e.target.value })}
              />
            </label>
          </div>
        </section>

        <section
          className="panel event-panel stage-plan"
          id="stage-details"
          aria-labelledby="stage-panel-title"
        >
          <header className="panel-header">
            <h2 className="panel-title" id="stage-panel-title">
              {showPlan ? "Lineup" : "Set time"}
            </h2>
          </header>
          {splitUndo && (
            <div className="removed-stage">
              <span>{splitUndo.name} split into separate sets.</span>{" "}
              <button
                type="button"
                className="undo-button"
                onClick={() => {
                  setState(splitUndo.previous);
                  setSplitUndo(null);
                }}
              >
                Undo
              </button>
            </div>
          )}
          <div className="stage-cards">
            <section
              className={`stage-card${picking ? " is-picking" : ""}`}
              aria-labelledby="stage-panel-title"
            >
              <ul className="stage-artists">{lineup.map(renderRow)}</ul>
              {picking && (
                // biome-ignore lint/a11y/useSemanticElements: a labelled group for the B2B selection actions
                <div className="b2b-bar" role="group" aria-label="B2B selection">
                  <span>
                    {picking.length < 2
                      ? "Select 2 or more artists to play B2B."
                      : `${lineup.filter((act) => picking.includes(act[0].id)).flat().length} artists selected`}
                  </span>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={picking.length < 2}
                    onClick={() => join(picking)}
                  >
                    Make B2B
                  </button>
                  <button type="button" className="button" onClick={() => setPicking(null)}>
                    Cancel
                  </button>
                </div>
              )}
            </section>
          </div>
          {notices.length > 0 && (
            <div className="stage-warnings">
              <div className="timing-notice" aria-live="polite">
                {notices.map((notice) => (
                  <p key={notice.text} data-timing-kind={notice.kind}>
                    <strong>
                      {notice.kind === "overlap" ? "Overlapping sets" : "Outside event hours"}
                    </strong>{" "}
                    {notice.text}
                    {notice.join && (
                      <>
                        {" "}
                        <button
                          type="button"
                          className="undo-button"
                          onClick={() => join(notice.join as [number, number])}
                        >
                          Make it a B2B
                        </button>
                      </>
                    )}
                  </p>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
      <ActionDock onBack={onBack} onNext={onNext} nextLabel="Next: budget" />
    </>
  );
}

function SetDetailsPanel({
  act,
  name,
  onChange,
  slotLabel,
  onNote,
  onDone,
}: {
  act: Act;
  name: string;
  onChange: (change: Partial<SetDetails>) => void;
  slotLabel: (slot: Act[number]) => string;
  onNote: (slotId: number, note: string) => void;
  onDone: () => void;
}) {
  const lead = act[0];
  const set = lead.set;
  const finish = setFinish(set);
  const id = `set-${lead.id}`;
  const select = (key: keyof SetDetails, label: string, choices: [string, string][]) => (
    <label className="time-input" htmlFor={`${id}-${key}`}>
      <span>{label}</span>
      <select
        className="select"
        id={`${id}-${key}`}
        data-set-field={key}
        data-set-time={key === "length" ? "length" : undefined}
        aria-label={key === "length" ? "Set length" : undefined}
        value={set[key]}
        onChange={(e) => onChange({ [key]: e.target.value })}
      >
        {choices.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
  const bpm = BPM_VALUES.map((value) => [value, value] as [string, string]);
  return (
    <div className="set-details" id={`details-${lead.id}`}>
      <p className="detail-group">Time</p>
      {/* biome-ignore lint/a11y/useSemanticElements: a labelled group of the set's time fields */}
      <div className="set-times" role="group" aria-labelledby={`set-artist-${lead.id}`}>
        <label className="time-input" htmlFor={`${id}-start`}>
          <span>Start</span>
          <input
            className="input"
            type="time"
            id={`${id}-start`}
            data-set-time="start"
            aria-label="Estimated start"
            value={set.start}
            onChange={(e) => onChange({ start: e.target.value })}
          />
        </label>
        {select("length", "Length", [
          ["", "Not sure"],
          ...DURATION_VALUES.map(
            (value) => [value, lengthLabel(Number(value))] as [string, string]
          ),
        ])}
        <span className="set-ends">
          {finish ? `ends ${finish}${finish < set.start ? " (+1 day)" : ""}` : ""}
        </span>
      </div>
      <p className="detail-group">Sound</p>
      <div className="detail-fields">
        {select("role", "Role", [
          ["", "Any"],
          ...SET_ROLES.map((role) => [role, role] as [string, string]),
        ])}
        {select("style", "Style", [
          ["", "Any"],
          ...SET_STYLES.map((style) => [style, style] as [string, string]),
        ])}
        {select("tempoBand", "Tempo", [
          ["", "Any tempo"],
          ...TEMPO_BANDS.map(
            (band) =>
              [band.id, `${band.name} · ${band.min}${band.max ? `–${band.max}` : "+"}`] as [
                string,
                string,
              ]
          ),
          ["custom", "Custom range…"],
        ])}
        {set.tempoBand === "custom" && (
          <>
            {select("bpmMin", "BPM from", [["", "Any"], ...bpm])}
            {select("bpmMax", "BPM to", [
              ["", "Any"],
              ...bpm.filter(([value]) => !set.bpmMin || Number(value) >= Number(set.bpmMin)),
            ])}
          </>
        )}
      </div>
      {act
        .filter((slot) => slot.kind === "recommendation")
        .map((slot) => (
          <label key={slot.id} className="time-input detail-note">
            <span>
              {act.length > 1
                ? `What sound do you have in mind for ${slotLabel(slot)}?`
                : "What sound do you have in mind?"}
            </span>
            <textarea
              className="textarea"
              rows={2}
              maxLength={1000}
              value={slot.note}
              onChange={(e) => onNote(slot.id, e.target.value)}
            />
          </label>
        ))}
      <div className="detail-actions">
        <button
          type="button"
          className="button button-primary"
          aria-label={`Done with ${name}`}
          onClick={onDone}
        >
          Done
        </button>
      </div>
    </div>
  );
}
