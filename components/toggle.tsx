"use client";

interface Props {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}

export default function Toggle({ label, checked, onChange }: Props) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-sm text-zinc-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
    >
      <span className={`relative h-5 w-9 rounded-full transition-colors ${checked ? "bg-emerald-500" : "bg-zinc-700"}`}>
        <span className={`absolute top-0.5 size-4 rounded-full bg-white transition-all ${checked ? "left-[1.125rem]" : "left-0.5"}`} />
      </span>
      {label}
    </button>
  );
}