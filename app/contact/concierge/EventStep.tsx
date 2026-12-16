"use client";

// Event step of the Booking Concierge (#107, #212): date and hours, About the event, and the
// stage plan. Each stage card lists its acts with Set details, B2B, Move and Remove; stages can
// be added, named, given an expected audience and removed with Undo.
import Image from "next/image";
import { useEffect, useState } from "react";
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
import { ActionDock, SameNightNotice, StepHeader, type RosterArtist } from "./ConciergeForm";
import {
  ADVISORY_TITLES,
  type Act,
  type Concierge,
  type EventInfo,
  type SetDetails,
  type Stage,
  acts,
  actName,
  addStage,
  addToStage,
  advisories,
  b2bOptions,
  canAddStage,
  canPlayTogether,
  canRemoveFromStage,
  currencyForCountry,
  joinActs,
  lengthLabel,
  moveAct,
  moveTargets,
  removeFromStage,
  removeStage,
  setFinish,
  showStagePlan,
  slotName,
  splitAct,
  stageName,
  summaryParts,
  unusedStages,
  updateSet,
  updateStage,
} from "./model";

type Props = {
  state: Concierge;
  setState: React.Dispatch<React.SetStateAction<Concierge>>;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  roster: RosterArtist[];
  onBack: () => void;
  onNext: () => void;
};

const ICONS = {
  sliders: "M2 4h7m3 0h2M2 8h2m3 0h7M2 12h9",
  merge: "M3 2l5 5v7M13 2 8 7M5 11l3 3 3-3",
  split: "M8 14V8L3 3m5 5 5-5M3 6V3h3m4 0h3v3",
  move: "M2 5h11m-3-3 3 3-3 3M14 11H3m3-3-3 3 3 3",
  remove: "m4 4 8 8M12 4l-8 8",
  trash: "M3 4h10M6 4V2.5h4V4M4.5 4l.7 9.5h5.6l.7-9.5",
};

function IconButton({
  label,
  tip,
  icon,
  danger = false,
  ...rest
}: {
  label: string;
  tip: string;
  icon: keyof typeof ICONS;
  danger?: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`icon-button${danger ? " icon-danger" : ""}`}
      aria-label={label}
      data-tip={tip}
      {...rest}
    >
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path d={ICONS[icon]} />
        {icon === "sliders" && (
          <>
            <circle cx="10.5" cy="4" r="1.5" />
            <circle cx="5.5" cy="8" r="1.5" />
            <circle cx="12.5" cy="12" r="1.5" />
          </>
        )}
      </svg>
    </button>
  );
}

const rowKey = (setId: number) => `set-${setId}`;

/** Focus an element after React has rendered the change that creates it. */
function focusSoon(selector: string) {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus());
}

export default function EventStep({ state, setState, headingRef, roster, onBack, onNext }: Props) {
  const [detailsOpen, setDetailsOpen] = useState<string | null>(null);
  // Leads are the first set of each chosen act.
  const [picking, setPicking] = useState<{ stage: number; leads: number[] } | null>(null);
  const [moveMenu, setMoveMenu] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ previous: Concierge; text: string } | null>(null);
  const [choice, setChoice] = useState<Record<number, string>>({});
  const event = state.event;
  const setEvent = (change: Partial<EventInfo>) =>
    setState((current) => ({ ...current, event: { ...current.event, ...change } }));
  const plan = showStagePlan(state);
  const multiple = state.stages.length > 1;
  const empty = new Set(multiple ? unusedStages(state).map((stage) => stage.id) : []);
  const notices = advisories(state);
  const portrait = (name: string) => roster.find((artist) => artist.name === name)?.image;

  // An open Move menu can cover the rows below it, so a tap elsewhere or Escape closes it.
  useEffect(() => {
    if (!moveMenu) return;
    const outside = (event: PointerEvent) => {
      if (!(event.target as Element).closest?.(".move-wrap")) setMoveMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMoveMenu(null);
      document.querySelector<HTMLElement>(`[aria-controls="move-menu-${moveMenu}"]`)?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", onKey);
    };
  }, [moveMenu]);

  // Every structural change closes menus and selection, like the prototype's changeStagePlan.
  function change(next: (current: Concierge) => Concierge, undoText = "") {
    setUndo(undoText ? { previous: state, text: undoText } : null);
    setState(next);
    setPicking(null);
    setMoveMenu(null);
  }

  function join(leads: number[]) {
    change((current) => joinActs(current, leads));
  }

  function renderFaces(act: Act) {
    return (
      <span className={`set-portraits${act.length > 1 ? " is-group" : ""}`}>
        {act.slice(0, 2).map(({ slot }) => {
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

  function renderRow(stage: Stage, act: Act, stageActs: Act[]) {
    const lead = act[0];
    const key = rowKey(lead.set.id);
    const name = actName(state, act);
    const open = detailsOpen === key;
    const picked = picking?.stage === stage.id && picking.leads.includes(lead.set.id);
    const selecting = picking?.stage === stage.id;
    // An artist never plays B2B with themselves: only acts without a shared artist can join.
    const others = stageActs.filter((other) => other !== act && canPlayTogether(act, other));
    const pickedActs = selecting
      ? stageActs.filter((other) => picking.leads.includes(other[0].set.id) && other !== act)
      : [];
    const selectable = picked || pickedActs.every((other) => canPlayTogether(act, other));
    const parts = summaryParts(act);
    const targets = multiple ? moveTargets(state, stage.id) : [];
    const menuOpen = moveMenu === key;
    return (
      <li
        key={key}
        className={`stage-artist${act.length > 1 ? " stage-b2b-act" : ""}${picked ? " is-picked" : ""}${open ? " is-open" : ""}`}
        data-row={key}
      >
        <div className="set-artist-heading">
          {selecting && (
            <input
              type="checkbox"
              className="b2b-check"
              aria-label={`Select ${name} for the B2B`}
              checked={picked}
              disabled={!selectable}
              onChange={(eventChange) =>
                setPicking((current) =>
                  current
                    ? {
                        ...current,
                        leads: eventChange.target.checked
                          ? [...current.leads, lead.set.id]
                          : current.leads.filter((id) => id !== lead.set.id),
                      }
                    : current
                )
              }
            />
          )}
          {renderFaces(act)}
          <h4 id={`set-artist-${key}`}>
            {act.map(({ slot }, index) => (
              <span key={slot.id}>
                {index > 0 && " b2b "}
                <span className="name-part">{slotName(state, slot)}</span>
              </span>
            ))}
          </h4>
        </div>
        {!selecting && (
          // biome-ignore lint/a11y/useSemanticElements: a labelled group of one row's actions
          <div className="set-controls" role="group" aria-label={name}>
            <IconButton
              label={`Set details for ${name}`}
              tip="Set details"
              icon="sliders"
              aria-expanded={open}
              aria-controls={`details-${key}`}
              onClick={() => {
                setDetailsOpen(open ? null : key);
                setMoveMenu(null);
              }}
            />
            {others.length > 0 && (
              <IconButton
                label={`Make a B2B with ${name}`}
                tip="Make a B2B"
                icon="merge"
                onClick={() => {
                  setPicking({ stage: stage.id, leads: [lead.set.id] });
                  setDetailsOpen(null);
                  setMoveMenu(null);
                }}
              />
            )}
            {targets.length > 0 && (
              <span className="move-wrap">
                <IconButton
                  label={
                    targets.length === 1
                      ? `Move ${name} to ${stageName(targets[0])}`
                      : `Move ${name} to another stage`
                  }
                  tip={
                    targets.length === 1
                      ? `Move to ${stageName(targets[0])}`
                      : "Move to another stage"
                  }
                  icon="move"
                  {...(targets.length > 1 && {
                    "aria-expanded": menuOpen,
                    "aria-controls": `move-menu-${key}`,
                  })}
                  onClick={() => {
                    if (targets.length === 1) {
                      change((current) => moveAct(current, lead.set.id, targets[0].id));
                      focusSoon(`[data-row="${key}"] .icon-button`);
                    } else setMoveMenu(menuOpen ? null : key);
                  }}
                />
                {menuOpen && (
                  <span className="move-menu" id={`move-menu-${key}`}>
                    {targets.map((target) => (
                      <button
                        key={target.id}
                        type="button"
                        onClick={() => {
                          change((current) => moveAct(current, lead.set.id, target.id));
                          focusSoon(`[data-row="${key}"] .icon-button`);
                        }}
                      >
                        Move to {stageName(target)}
                      </button>
                    ))}
                  </span>
                )}
              </span>
            )}
            {act.length > 1 && (
              <IconButton
                label={`Split ${name} into separate sets`}
                tip="Split B2B"
                icon="split"
                onClick={() =>
                  change(
                    (current) => splitAct(current, lead.set.id),
                    `${name} split into separate sets.`
                  )
                }
              />
            )}
            {canRemoveFromStage(act) && (
              <IconButton
                label={`Remove ${name} from this stage`}
                tip="Remove from this stage"
                icon="remove"
                danger
                onClick={() => {
                  change((current) => removeFromStage(current, lead.set.id));
                  focusSoon(`[data-venue-stage="${stage.id}"] .stage-add-artist`);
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
            idPrefix={key}
            name={name}
            onChange={(update) => setState((current) => updateSet(current, lead.set.id, update))}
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

  function renderStageCard(stage: Stage, index: number) {
    const stageActs = acts(state, stage.id);
    const b2bs = plan ? b2bOptions(state) : [];
    const artistOptions = state.slots.map((slot) => (
      <option key={slot.id} value={slot.id}>
        {slotName(state, slot)}
      </option>
    ));
    const isEmpty = empty.has(stage.id);
    const title = `stage-title-${stage.id}`;
    const selecting = picking?.stage === stage.id;
    const chosen = selecting
      ? stageActs.filter((act) => picking.leads.includes(act[0].set.id))
      : [];
    return (
      <section
        key={stage.id}
        className={`stage-card${selecting ? " is-picking" : ""}`}
        data-venue-stage={stage.id}
        aria-labelledby={title}
      >
        {plan && (
          <header className="stage-card-header">
            <h3 id={title} className={multiple ? "stage-card-title" : "sr-only"}>
              {stage.label}
            </h3>
            <label className="venue-field">
              <span id={`venue-name-${stage.id}`}>Stage name</span>
              <input
                className="input"
                data-stage-field="name"
                aria-labelledby={`venue-name-${stage.id} ${title}`}
                maxLength={80}
                placeholder={index === 0 ? "e.g. Main stage" : undefined}
                value={stage.name}
                onChange={(e) =>
                  setState((current) => updateStage(current, stage.id, { name: e.target.value }))
                }
              />
            </label>
            <label className="venue-field">
              <span id={`venue-capacity-${stage.id}`}>People expected</span>
              <select
                className="select"
                data-stage-field="capacity"
                aria-labelledby={`venue-capacity-${stage.id} ${title}`}
                value={stage.capacity}
                onChange={(e) =>
                  setState((current) =>
                    updateStage(current, stage.id, { capacity: e.target.value })
                  )
                }
              >
                {/* Short, as in Set length: the stage card leaves this list little room. */}
                <option value="">Not sure</option>
                {CAPACITY_RANGES.map((range) => (
                  <option key={range} value={range}>
                    {range.replace("-", "–")}
                  </option>
                ))}
              </select>
            </label>
            {multiple && (
              <span className="venue-remove">
                <IconButton
                  label={`Remove ${stageName(stage)}`}
                  tip="Remove stage"
                  icon="trash"
                  danger
                  aria-describedby={title}
                  onClick={() => {
                    change(
                      (current) => removeStage(current, stage.id),
                      `${stageName(stage)} removed.`
                    );
                    focusSoon(".removed-stage .undo-button");
                  }}
                />
              </span>
            )}
          </header>
        )}
        {!plan && (
          <h3 id={title} className="sr-only">
            {stage.label}
          </h3>
        )}
        {stageActs.length > 0 && (
          <ul className="stage-artists">
            {stageActs.map((act) => renderRow(stage, act, stageActs))}
          </ul>
        )}
        {selecting && (
          // biome-ignore lint/a11y/useSemanticElements: a labelled group for the B2B selection actions
          <div className="b2b-bar" role="group" aria-label="B2B selection">
            <span>
              {chosen.length < 2
                ? "Select 2 or more artists to play B2B."
                : `${chosen.flat().length} artists selected`}
            </span>
            <button
              type="button"
              className="button button-primary"
              disabled={chosen.length < 2}
              onClick={() => join(picking.leads)}
            >
              Make B2B
            </button>
            <button type="button" className="button" onClick={() => setPicking(null)}>
              Cancel
            </button>
          </div>
        )}
        {plan && (
          <div className="stage-add">
            <span className="stage-pick">
              <select
                className="select stage-add-artist"
                aria-label={`Add an artist to ${stageName(stage)}`}
                aria-invalid={isEmpty || undefined}
                aria-describedby={isEmpty ? `stage-error-${stage.id}` : undefined}
                value={choice[stage.id] ?? ""}
                onChange={(e) =>
                  setChoice((current) => ({ ...current, [stage.id]: e.target.value }))
                }
              >
                <option value="">Add artist…</option>
                {b2bs.length > 0 ? (
                  <>
                    <optgroup label="B2Bs">
                      {b2bs.map((members) => (
                        <option
                          key={members.map((slot) => slot.id).join()}
                          value={members.map((slot) => slot.id).join()}
                        >
                          {members.map((slot) => slotName(state, slot)).join(" b2b ")}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Artists">{artistOptions}</optgroup>
                  </>
                ) : (
                  artistOptions
                )}
              </select>
              <button
                type="button"
                className="button"
                aria-label={`Add the chosen artist to ${stageName(stage)}`}
                onClick={() => {
                  const slotIds = (choice[stage.id] ?? "").split(",").filter(Boolean).map(Number);
                  const slotId = slotIds[0];
                  if (!slotId) {
                    focusSoon(`[data-venue-stage="${stage.id}"] .stage-add-artist`);
                    return;
                  }
                  const added = state.nextSet;
                  change((current) => addToStage(current, stage.id, slotIds));
                  setChoice((current) => ({ ...current, [stage.id]: "" }));
                  focusSoon(`[data-row="${rowKey(added)}"] .icon-button`);
                }}
              >
                Add
              </button>
            </span>
            {isEmpty && (
              <span className="field-error" id={`stage-error-${stage.id}`}>
                No AAA artist on this stage. Add one, or remove the stage.
              </span>
            )}
          </div>
        )}
      </section>
    );
  }

  const layoutTitle = multiple
    ? "Where will each artist play?"
    : state.slots.length > 1
      ? "Your artists share one stage"
      : "One stage";
  const blocked = !canAddStage(state);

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
            {!plan && (
              // One artist, one stage: the audience sits here; a stage plan puts it on each stage.
              <label className="field">
                <span className="field-label">People expected</span>
                <select
                  className="select"
                  value={state.stages[0].capacity}
                  onChange={(e) =>
                    setState((current) =>
                      updateStage(current, current.stages[0].id, { capacity: e.target.value })
                    )
                  }
                >
                  <option value="">Not decided yet</option>
                  {CAPACITY_RANGES.map((range) => (
                    <option key={range} value={range}>
                      {range.replace("-", "–")}
                    </option>
                  ))}
                </select>
              </label>
            )}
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
          className={`panel event-panel stage-plan${plan ? "" : " is-single"}`}
          id="stage-details"
          aria-labelledby="stage-panel-title"
        >
          <header className="panel-header">
            <h2 className="panel-title" id="stage-panel-title">
              {plan ? "Stages" : "Set time"}
            </h2>
          </header>
          {plan && (
            <p className="stage-layout-title" id="stage-layout-title">
              {layoutTitle}
            </p>
          )}
          {undo && (
            <div className="removed-stage">
              <span>{undo.text}</span>{" "}
              <button
                type="button"
                className="undo-button"
                onClick={() => {
                  setState(undo.previous);
                  setUndo(null);
                }}
              >
                Undo
              </button>
            </div>
          )}
          <div className="stage-cards">{state.stages.map(renderStageCard)}</div>
          {notices.length > 0 && (
            <div className="stage-warnings" aria-live="polite">
              {notices.some((notice) => !notice.slots) && (
                <div className="timing-notice">
                  {notices
                    .filter((notice) => !notice.slots)
                    .map((notice) => (
                      <p key={notice.text} data-timing-kind={notice.kind}>
                        <strong>{ADVISORY_TITLES[notice.kind]}</strong> {notice.text}
                        {notice.join && (
                          <>
                            {" "}
                            <button
                              type="button"
                              className="undo-button"
                              onClick={() => join((notice.join as { leads: number[] }).leads)}
                            >
                              Make it a B2B
                            </button>
                          </>
                        )}
                      </p>
                    ))}
                </div>
              )}
              <SameNightNotice notices={notices.filter((notice) => notice.slots)} />
            </div>
          )}
          {plan && (
            <div className="stage-footer">
              <button
                type="button"
                className="button add-stage"
                disabled={blocked}
                aria-describedby={blocked && multiple ? "add-stage-hint" : undefined}
                onClick={() => {
                  const id = state.nextStage;
                  change((current) => addStage(current));
                  focusSoon(`[data-venue-stage="${id}"] [data-stage-field="name"]`);
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                >
                  <path d="M8 2v12M2 8h12" />
                </svg>
                Add stage
              </button>
              {blocked && multiple && (
                <p className="stage-usage-note" id="add-stage-hint">
                  Give every stage an AAA artist to add another.
                </p>
              )}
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
  idPrefix,
  name,
  onChange,
  slotLabel,
  onNote,
  onDone,
}: {
  act: Act;
  idPrefix: string;
  name: string;
  onChange: (change: Partial<SetDetails>) => void;
  slotLabel: (slot: Act[number]["slot"]) => string;
  onNote: (slotId: number, note: string) => void;
  onDone: () => void;
}) {
  const set = act[0].set;
  const finish = setFinish(set);
  const id = `set-${idPrefix}`;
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
    <div className="set-details" id={`details-${idPrefix}`}>
      <p className="detail-group">Time</p>
      {/* biome-ignore lint/a11y/useSemanticElements: a labelled group of the set's time fields */}
      <div className="set-times" role="group" aria-labelledby={`set-artist-${idPrefix}`}>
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
        .filter(({ slot }) => slot.kind === "recommendation")
        .map(({ slot }) => (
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
