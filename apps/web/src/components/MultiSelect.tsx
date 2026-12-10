export interface MultiSelectOption {
  id: string;
  label: string;
  hint?: string;
}

export interface MultiSelectProps {
  label: string;
  options: MultiSelectOption[];
  value: string[];
  onChange: (value: string[]) => void;
}

/** S1.4 自研多选组：可同时勾选多个，互不排斥。 */
export default function MultiSelect({ label, options, value, onChange }: MultiSelectProps) {
  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);
  }

  return (
    <fieldset>
      <legend className="text-sm text-slate-300">{label}（可多选）</legend>

      <div className="mt-3 space-y-2">
        {options.map((option) => {
          const checked = value.includes(option.id);
          return (
            <label
              key={option.id}
              className={[
                "flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition",
                checked ? "border-sky-500 bg-sky-500/10" : "border-slate-800 hover:border-slate-600"
              ].join(" ")}
            >
              <input type="checkbox" className="sr-only" checked={checked} onChange={() => toggle(option.id)} />
              <span
                aria-hidden="true"
                className={[
                  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px]",
                  checked ? "border-sky-400 bg-sky-500 text-slate-950" : "border-slate-600 text-transparent"
                ].join(" ")}
              >
                ✓
              </span>
              <span className="min-w-0">
                <span className={checked ? "block text-sm text-sky-100" : "block text-sm text-slate-200"}>{option.label}</span>
                {option.hint ? <span className="mt-0.5 block text-xs text-slate-500">{option.hint}</span> : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
