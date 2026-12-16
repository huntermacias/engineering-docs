"use client";

import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearch } from "../../search/dialog";
import { cn } from "../../ui/cn";
import { Kbd } from "../../ui/primitives";

export function HomeSearch({ className }: { className?: string }) {
  const { open } = useSearch();
  const [mac, setMac] = useState(true);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);
  return (
    <button
      type="button"
      onClick={() => open()}
      className={cn(
        "flex h-11 w-full items-center gap-3 rounded-lg border border-line-strong bg-raised px-3.5 text-left text-[0.9375rem] text-subtle shadow-[0_1px_2px_oklch(0_0_0/0.04)] transition-colors hover:border-[var(--fg-subtle)]",
        className,
      )}
    >
      <Search size={16} aria-hidden />
      <span className="flex-1">Search a service, a response field, an error code, an alert…</span>
      <span className="flex gap-0.5">
        <Kbd>{mac ? "⌘" : "Ctrl"}</Kbd>
        <Kbd>K</Kbd>
      </span>
    </button>
  );
}
