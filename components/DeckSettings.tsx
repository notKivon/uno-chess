"use client";

import {
  CARD_KEYS, CardKey, cardLabel, cardMeaning, ColorMode, defaultSettings, MAX_PER_CARD, Settings, STANDARD_COUNTS,
  TIMER_INCREMENTS, TIMER_MINUTES,
} from "@/lib/cards";
import { GameCard } from "./GameCard";

type Props = { value: Settings; onChange: (s: Settings) => void; disabled?: boolean };

const sampleColor = (k: CardKey) =>
  k === "wild" || k === "draw4" ? "wild" : (["red", "yellow", "green", "blue"] as const)[CARD_KEYS.indexOf(k) % 4];

function Seg<T extends string | number>({ name, options, value, onPick, disabled }: {
  name: string; options: { id: T; label: string }[]; value: T; onPick: (v: T) => void; disabled?: boolean;
}) {
  return (
    <div className={`seg ${disabled ? "seg-disabled" : ""}`}>
      {options.map((o) => (
        <label key={String(o.id)} className={value === o.id ? "on" : ""}>
          <input type="radio" name={name} checked={value === o.id} disabled={disabled} onChange={() => onPick(o.id)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}

export function SidesPicker({ value, onChange, disabled }: Props) {
  const modes: { id: ColorMode; label: string }[] = [
    { id: "host-white", label: "Host is white" },
    { id: "random", label: "Random" },
    { id: "host-black", label: "Host is black" },
  ];
  return (
    <fieldset className="opt-group">
      <legend>Sides</legend>
      <Seg name="colorMode" options={modes} value={value.colorMode} disabled={disabled}
        onPick={(m) => onChange({ ...value, colorMode: m })} />
    </fieldset>
  );
}

export function TimerPicker({ value, onChange, disabled }: Props) {
  const t = value.timer;
  return (
    <fieldset className="opt-group">
      <legend>Clock</legend>
      <Seg name="minutes" value={t.minutes} disabled={disabled}
        options={TIMER_MINUTES.map((m) => ({ id: m, label: m === 0 ? "Off" : `${m} min` }))}
        onPick={(m) => onChange({ ...value, timer: { ...t, minutes: m } })} />
      {t.minutes > 0 && (
        <>
          <p className="sublabel">Increment</p>
          <Seg name="increment" value={t.increment} disabled={disabled}
            options={TIMER_INCREMENTS.map((s) => ({ id: s, label: s === 0 ? "None" : `+${s}s` }))}
            onPick={(s) => onChange({ ...value, timer: { ...t, increment: s } })} />
        </>
      )}
    </fieldset>
  );
}

export function DeckList({ value, onChange, disabled }: Props) {
  const total = CARD_KEYS.reduce((n, k) => n + (value.enabled[k] ? value.counts[k] : 0), 0);
  const set = (k: CardKey, patch: { enabled?: boolean; count?: number }) => {
    onChange({
      ...value,
      enabled: { ...value.enabled, [k]: patch.enabled ?? value.enabled[k] },
      counts: { ...value.counts, [k]: Math.max(0, Math.min(MAX_PER_CARD, patch.count ?? value.counts[k])) },
    });
  };
  const presetFull = () => onChange({
    ...value,
    counts: { ...STANDARD_COUNTS },
    enabled: Object.fromEntries(CARD_KEYS.map((k) => [k, true])) as Settings["enabled"],
  });
  const presetDefault = () => {
    const d = defaultSettings();
    onChange({ ...value, counts: d.counts, enabled: d.enabled });
  };

  return (
    <div className="deck-opts">
      <div className="deck-head">
        <h3>Deck <span className="deck-total">{total} cards</span></h3>
        {!disabled && (
          <div className="deck-presets">
            <button type="button" className="btn-text" onClick={presetDefault}>Short turns</button>
            <button type="button" className="btn-text" onClick={presetFull}>Full 108-card deck</button>
          </div>
        )}
      </div>
      <ul className="deck-list">
        {CARD_KEYS.map((k) => {
          const on = value.enabled[k];
          return (
            <li key={k} className={on ? "" : "off"}>
              <label className="deck-toggle">
                <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => set(k, { enabled: e.target.checked })} />
                <GameCard card={{ key: k, color: sampleColor(k) }} size="sm" />
                <span className="deck-meaning">{cardMeaning(k, value.wildMax)}</span>
              </label>
              <div className="stepper" role="group" aria-label={`Number of ${cardLabel(k)} cards`}>
                <button type="button" onClick={() => set(k, { count: value.counts[k] - 1 })} disabled={disabled || !on || value.counts[k] <= 0} aria-label="Fewer">−</button>
                <input
                  type="number" inputMode="numeric" min={0} max={MAX_PER_CARD} value={value.counts[k]} disabled={disabled || !on}
                  aria-label={`${cardLabel(k)} cards in the deck`}
                  onChange={(e) => set(k, { count: Number(e.target.value) || 0 })}
                />
                <button type="button" onClick={() => set(k, { count: value.counts[k] + 1 })} disabled={disabled || !on || value.counts[k] >= MAX_PER_CARD} aria-label="More">+</button>
              </div>
            </li>
          );
        })}
      </ul>
      {value.enabled.wild && (
        <label className="wild-max">
          Wild cards allow up to
          <select value={value.wildMax} disabled={disabled} onChange={(e) => onChange({ ...value, wildMax: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          moves
        </label>
      )}
    </div>
  );
}
