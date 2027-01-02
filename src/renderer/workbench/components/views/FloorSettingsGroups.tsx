// Floor settings groups: the group tab list, its changed counts, and the two-column page panel
// (the standalone settings page's arrangement) with row controls from FloorSettingsView.

import { useState } from "react";
import type { SettingsChangeOutcome, SettingsGroup, SettingsRow } from "../../../../shared/types/floorSettings";
import type { FloorSettingsService } from "../../services/FloorSettingsService";

/** A human word for each change outcome; an unknown result never claims that nothing was sent. */
function outcomeText(outcome: SettingsChangeOutcome): string {
  if (outcome.status === "confirmed") return "Changed. The Floor's read-back has the new value.";
  if (outcome.status === "unchanged") return "It already had that value. Nothing was sent.";
  if (outcome.status === "unknown") return outcome.reason ?? "The write may have reached the Floor. It was read again.";
  return "Nothing changed: " + (outcome.reason ?? "the Floor refused it.");
}

/** The display words for one row's value, without pretending an unknown or missing value is a default. */
function rowValue(row: SettingsRow): string {
  if (row.permission === "missing") return "— (not in the Floor's answer)";
  if (row.permission === "future") return `${String(row.rawValue)} (not a value we know)`;
  if (row.permission === "unknown") return `${String(row.rawValue)} (not a value we know)`;
  return row.displayValue;
}

/** Chooses the human label of a choice, with on/off for booleans. */
function choiceLabel(value: string | number | boolean): string {
  if (value === true) return "On";
  if (value === false) return "Off";
  return String(value);
}

/** Shows a default choice by its Floor label while keeping its raw value for comparisons. */
function defaultLabel(row: SettingsRow): string {
  const at = row.choices?.findIndex((choice) => choice === row.defaultValue) ?? -1;
  const label = at < 0 ? undefined : row.choiceLabels?.[at];
  const choice = at < 0 ? undefined : row.choices?.[at];
  if (label !== undefined) return label;
  return choice === undefined ? String(row.defaultValue) : choiceLabel(choice);
}

/** A select for a choice row; choosing sends the explicit new value with the shown old value. */
function ChoiceControl({
  row,
  service,
  pending,
}: {
  row: SettingsRow;
  service: FloorSettingsService;
  pending: boolean;
}) {
  if (!row.choices) return <span className="settings-readonly">{rowValue(row)}</span>;
  const index = row.choices.findIndex((choice) => choice === row.rawValue);
  return (
    <select
      aria-label={row.label}
      value={index < 0 ? "" : String(index)}
      disabled={pending}
      onChange={(event) => {
        const choice = row.choices?.[Number(event.target.value)];
        if (choice !== undefined) service.change(row, choice);
      }}
    >
      {index < 0 ? <option value="">Choose a value</option> : null}
      {row.choices.map((choice, at) => (
        <option key={at} value={String(at)}>
          {choiceLabel(row.choiceLabels?.[at] ?? choice)}
        </option>
      ))}
    </select>
  );
}

/** A number box for a range row; the value is sent once on blur, not for every keystroke. */
function NumberControl({
  row,
  service,
  pending,
}: {
  row: SettingsRow;
  service: FloorSettingsService;
  pending: boolean;
}) {
  return (
    <input
      key={String(row.rawValue)}
      type="number"
      aria-label={row.label}
      defaultValue={typeof row.rawValue === "number" ? String(row.rawValue) : ""}
      min={row.range?.min}
      max={row.range?.max}
      disabled={pending}
      onBlur={(event) => {
        const next = Number(event.target.value);
        if (Number.isFinite(next) && next !== row.rawValue) service.change(row, next);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
      }}
    />
  );
}

/** A verified control for a writable row; all edits carry the value shown when the page was drawn. */
function SettingControl({
  row,
  service,
  pending,
}: {
  row: SettingsRow;
  service: FloorSettingsService;
  pending: boolean;
}) {
  if (row.permission === "writable-choice" && row.choices)
    return <ChoiceControl row={row} service={service} pending={pending} />;
  if (row.permission === "writable-number") return <NumberControl row={row} service={service} pending={pending} />;
  return <span className="settings-readonly">{rowValue(row)}</span>;
}

/** Renders one row with its group, default marker, state message and control. */
function SettingRowView({
  row,
  outcome,
  service,
  pending,
}: {
  row: SettingsRow;
  outcome: SettingsChangeOutcome | null;
  service: FloorSettingsService;
  pending: boolean;
}) {
  const own = outcome?.settingId === row.identifier ? outcome : null;
  return (
    <div className={"settings-row" + (row.changed ? " changed" : "")}>
      <div className="settings-name">
        {row.changed ? <i className="settings-dot" title="Not the Floor's default" /> : null}
        <span>{row.label}</span>
        {row.defaultValue !== undefined ? <small> default: {defaultLabel(row)}</small> : null}
      </div>
      <SettingControl row={row} service={service} pending={pending} />
      {own ? <p className="settings-result">{outcomeText(own)}</p> : null}
    </div>
  );
}

/** Renders one page and its rows in the order supplied by the Floor. */
function SettingsPage({
  heading,
  rows,
  outcome,
  service,
  pending,
}: {
  heading: string;
  rows: readonly SettingsRow[];
  outcome: SettingsChangeOutcome | null;
  service: FloorSettingsService;
  pending: boolean;
}) {
  return (
    <div className="settings-page">
      {heading ? <h6>{heading}</h6> : null}
      {rows.map((row) => (
        <SettingRowView key={row.identifier} row={row} outcome={outcome} service={service} pending={pending} />
      ))}
    </div>
  );
}

/** One group tab with its changed count. */
function SettingsGroupTab({
  group,
  selected,
  onPick,
}: {
  group: SettingsGroup;
  selected: boolean;
  onPick: () => void;
}) {
  const changed = group.rows.filter((row) => row.changed).length;
  return (
    <button type="button" role="tab" aria-selected={selected} className={selected ? "on" : ""} onClick={onPick}>
      <span>{group.title}</span>
      {changed ? <i>{changed} changed</i> : null}
    </button>
  );
}

/** The vertical group tabs; selecting one shows its pages. */
function SettingsTabs({
  groups,
  current,
  onPick,
}: {
  groups: readonly SettingsGroup[];
  current: string;
  onPick: (title: string) => void;
}) {
  return (
    <div className="settings-tabs" role="tablist" aria-orientation="vertical" aria-label="Settings groups">
      {groups.map((group) => (
        <SettingsGroupTab
          key={group.title}
          group={group}
          selected={group.title === current}
          onPick={() => onPick(group.title)}
        />
      ))}
    </div>
  );
}

/** The selected group's pages in the standalone two-column arrangement. */
function SettingsPanel({
  group,
  outcome,
  service,
  pending,
}: {
  group: SettingsGroup;
  outcome: SettingsChangeOutcome | null;
  service: FloorSettingsService;
  pending: boolean;
}) {
  return (
    <div className="settings-panel" role="tabpanel" aria-label={group.title}>
      {group.pages.map((page) => {
        const heading = group.title === "Unbound" ? `Unbound: ${page}` : group.pages.length > 1 ? `Page ${page}` : "";
        return (
          <SettingsPage
            key={page}
            heading={heading}
            rows={group.rows.filter((row) => row.page === page)}
            outcome={outcome}
            service={service}
            pending={pending}
          />
        );
      })}
    </div>
  );
}

/** Renders all Floor-supplied groups and pages as the standalone-style group tabs. */
export default function SettingsGroups({
  groups,
  outcome,
  service,
  pending,
}: {
  groups: readonly SettingsGroup[];
  outcome: SettingsChangeOutcome | null;
  service: FloorSettingsService;
  pending: boolean;
}) {
  const [active, setActive] = useState("");
  const fallback = groups.find((group) => group.rows.some((row) => row.changed))?.title ?? groups[0]?.title ?? "";
  const current = groups.find((group) => group.title === active) ?? groups.find((group) => group.title === fallback);
  if (!current) return null;
  return (
    <div className="settings-layout">
      <SettingsTabs groups={groups} current={current.title} onPick={setActive} />
      <SettingsPanel group={current} outcome={outcome} service={service} pending={pending} />
    </div>
  );
}
