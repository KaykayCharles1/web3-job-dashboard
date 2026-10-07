"use client";

import { useState } from "react";
import { Lock } from "lucide-react";

interface Props {
  onSubmit: (code: string) => void;
  error: string | null;
}

export default function TeamCodeGate({ onSubmit, error }: Props) {
  const [code, setCode] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(code);
      }}
      className="mx-auto flex max-w-md flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-6"
    >
      <div className="flex items-center gap-2 text-zinc-200">
        <Lock className="size-4 text-emerald-400" />
        <p className="font-semibold">Team code required</p>
      </div>
      <p className="text-sm text-zinc-500">The saved list is shared. Enter the code your team uses to view and edit it.</p>
      <input
        type="password"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Team code"
        className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-400/60 focus:outline-none"
      />
      {error && <p className="text-sm text-red-300">{error}</p>}
      <button
        type="submit"
        className="rounded-lg bg-emerald-500 px-3 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
      >
        Unlock
      </button>
    </form>
  );
}