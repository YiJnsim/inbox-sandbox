export interface SliderProps {
  label: string;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  value: number;
  onChange: (value: number) => void;
  hint?: string;
  id?: string;
}

/** S1.4 自研滑块：min/max/step/unit 可配，数值实时显示。 */
export default function Slider({ label, min, max, step = 1, unit = "", value, onChange, hint, id }: SliderProps) {
  const inputId = id ?? `slider-${label}`;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={inputId} className="text-sm text-slate-300">
          {label}
        </label>
        <span className="text-sm font-medium text-sky-300" aria-live="polite">
          {value}
          {unit}
        </span>
      </div>

      <input
        id={inputId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-3 w-full accent-sky-500"
      />

      <div className="mt-1 flex justify-between text-[11px] text-slate-500">
        <span>
          {min}
          {unit}
        </span>
        <span>
          {max}
          {unit}
        </span>
      </div>

      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}
