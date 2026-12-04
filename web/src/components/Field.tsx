import type { ReactNode } from "react";

interface NumberFieldProps {
  id: string;
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  placeholder?: string;
  hint?: string;
  error?: string;
  allowEmpty?: boolean;
  disabled?: boolean;
}

export function NumberField({
  id,
  label,
  value,
  onChange,
  unit,
  step = 1,
  min,
  max,
  placeholder,
  hint,
  error,
  allowEmpty = false,
  disabled = false,
}: NumberFieldProps) {
  return (
    <div>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          className={`field ${unit ? "pr-14" : ""} ${
            error ? "border-red-400 focus:border-red-500 focus:ring-red-500" : ""
          }`}
          type="number"
          inputMode="decimal"
          value={value === null ? "" : value}
          step={step}
          min={min}
          max={max}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          onChange={(event) => {
            const raw = event.target.value;
            if (raw === "") {
              onChange(allowEmpty ? null : 0);
              return;
            }
            const parsed = Number(raw);
            if (Number.isFinite(parsed)) {
              onChange(parsed);
            }
          }}
        />
        {unit ? <span className="field-unit">{unit}</span> : null}
      </div>
      {error ? (
        <span id={`${id}-error`} className="mt-1 block text-[11px] text-red-600">
          {error}
        </span>
      ) : hint ? (
        <span id={`${id}-hint`} className="field-hint">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

interface SelectFieldProps<T extends string> {
  id: string;
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  hint?: string;
}

export function SelectField<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  hint,
}: SelectFieldProps<T>) {
  return (
    <div>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="field"
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

interface ToggleProps {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
}

export function Toggle({ id, label, checked, onChange, hint }: ToggleProps) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-paper-300 bg-white/70 px-3 py-2"
    >
      <span>
        <span className="block text-sm font-medium text-ink-800">{label}</span>
        {hint ? <span className="field-hint">{hint}</span> : null}
      </span>
      <span className="relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center">
        <input
          id={id}
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="h-5 w-9 rounded-full bg-ink-200 transition peer-checked:bg-moss-500" />
        <span className="absolute left-0.5 h-4 w-4 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
      </span>
    </label>
  );
}

export function FieldGroup({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="section-title">{title}</h2>
        {description ? (
          <p className="mt-1 text-[11px] leading-relaxed text-ink-400">{description}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}
