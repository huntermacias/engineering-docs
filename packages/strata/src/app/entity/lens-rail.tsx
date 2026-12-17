"use client";

import { useEffect, useState } from "react";
import { cn } from "../../ui/cn";

export interface Lens {
  id: string;
  label: string;
  /** Short count or fact shown next to the label. */
  meta?: string;
  /** Number of knowledge gaps in this lens. */
  gaps?: number;
}

/** Sticky navigation between the lenses of a dossier, with scroll tracking. */
export function LensRail({ lenses }: { lenses: Lens[] }) {
  const [active, setActive] = useState(lenses[0]?.id);
  useEffect(() => {
    const els = lenses.map((l) => document.getElementById(l.id)).filter((x): x is HTMLElement => !!x);
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = els[0]?.id;
      for (const el of els) {
        if (el.getBoundingClientRect().top - 140 <= 0) current = el.id;
        else break;
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = els.at(-1)?.id ?? current;
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [lenses]);

  return (
    <nav aria-label="Lenses" className="text-[0.8125rem]">
      <ol className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:gap-0 lg:overflow-visible lg:pb-0">
        {lenses.map((l, i) => (
          <li key={l.id}>
            <a
              href={`#${l.id}`}
              aria-current={active === l.id ? "location" : undefined}
              className={cn(
                "group relative flex items-baseline gap-2.5 whitespace-nowrap rounded-md px-2 py-1.5 transition-colors lg:rounded-none lg:border-l lg:py-[5px] lg:pl-3.5",
                active === l.id ? "text-fg lg:border-fg" : "text-subtle hover:text-fg lg:border-line",
              )}
            >
              <span className="font-mono text-2xs tabular-nums" aria-hidden>{String(i + 1).padStart(2, "0")}</span>
              <span>{l.label}</span>
              {l.meta && <span className="ml-auto hidden font-mono text-2xs tabular-nums text-subtle lg:inline">{l.meta}</span>}
              {!!l.gaps && <span className="size-1.5 self-center rounded-full bg-warn" title={`${l.gaps} knowledge gap${l.gaps > 1 ? "s" : ""}`} role="img" aria-label={`${l.gaps} gaps`} />}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
