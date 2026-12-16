"use client";

import { Info } from "lucide-react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { useEffect, useId, useState, type ReactNode } from "react";
import { cn } from "../../ui/cn";

export function Help({ children }: { children: ReactNode }) {
  return (
    <Tooltip.Provider delayDuration={150}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button type="button" className="inline-flex text-subtle hover:text-fg" aria-label="Explain">
            <Info size={11} aria-hidden />
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content side="top" sideOffset={4} collisionPadding={12} className="z-50 max-w-64 rounded-md bg-raised px-2.5 py-1.5 text-xs leading-relaxed text-muted shadow-pop">
            {children}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}

/**
 * Numeric parameter with a slider and an exact input. The slider can be
 * logarithmic for parameters that span orders of magnitude. Out-of-range
 * input is shown as an error rather than silently clamped.
 */
export function NumberParam({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  log = false,
  help,
  changed,
  error,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  log?: boolean;
  help?: ReactNode;
  changed?: boolean;
  error?: string;
}) {
  const id = useId();
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const toSlider = (v: number) => (log ? (Math.log(Math.max(v, min)) - Math.log(min)) / (Math.log(max) - Math.log(min)) : (v - min) / (max - min));
  const fromSlider = (p: number) => {
    const raw = log ? Math.exp(Math.log(min) + p * (Math.log(max) - Math.log(min))) : min + p * (max - min);
    const snapped = Math.round(raw / step) * step;
    return Number(Math.min(max, Math.max(min, snapped)).toPrecision(6));
  };
  const outOfRange = !(Number(text) >= min && Number(text) <= max);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <label htmlFor={id} className={cn("text-xs", changed ? "font-medium text-fg" : "text-muted")}>
          {label}
        </label>
        {help && <Help>{help}</Help>}
        <div className="ml-auto flex items-center gap-1">
          <input
            id={id}
            inputMode="decimal"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              const n = Number(e.target.value);
              if (e.target.value.trim() !== "" && Number.isFinite(n) && n >= min && n <= max) onChange(n);
            }}
            onBlur={() => setText(String(value))}
            aria-invalid={outOfRange || !!error}
            className={cn(
              "h-6 w-16 rounded-sm border bg-inset px-1.5 text-right font-mono text-[11px] tabular-nums text-fg outline-none focus:border-line-strong",
              outOfRange || error ? "border-danger" : "border-line",
            )}
          />
          {unit && <span className="w-5 text-2xs text-subtle">{unit}</span>}
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={1000}
        value={Math.round(toSlider(value) * 1000)}
        onChange={(e) => onChange(fromSlider(Number(e.target.value) / 1000))}
        aria-label={`${label} slider`}
        className="strata-range"
      />
      {(outOfRange || error) && <p className="text-2xs text-danger">{error ?? `Enter a value between ${min} and ${max}.`}</p>}
    </div>
  );
}

export function ToggleParam({ label, value, onChange, help, changed }: { label: string; value: boolean; onChange: (v: boolean) => void; help?: ReactNode; changed?: boolean }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={cn("text-xs", changed ? "font-medium text-fg" : "text-muted")}>{label}</span>
      {help && <Help>{help}</Help>}
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={label}
        onClick={() => onChange(!value)}
        className={cn("relative ml-auto h-4 w-7 rounded-full border transition-colors", value ? "border-accent bg-accent" : "border-line-strong bg-inset")}
      >
        <span className={cn("absolute top-1/2 size-2.5 -translate-y-1/2 rounded-full transition-all", value ? "left-[14px] bg-accent-fg" : "left-[2px] bg-[var(--fg-subtle)]")} />
      </button>
    </div>
  );
}

export function SelectParam<T extends string>({ label, value, options, onChange, help, changed }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; help?: ReactNode; changed?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center gap-1.5">
      <label htmlFor={id} className={cn("text-xs", changed ? "font-medium text-fg" : "text-muted")}>
        {label}
      </label>
      {help && <Help>{help}</Help>}
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} className="ml-auto h-6 rounded-sm border border-line bg-inset px-1 text-[11px] text-fg outline-none focus:border-line-strong">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ParamGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-3 border-t border-line px-3.5 py-3 first:border-t-0">
      <legend className="sr-only">{title}</legend>
      <p aria-hidden className="text-2xs font-medium text-subtle">
        {title}
      </p>
      {children}
    </fieldset>
  );
}
