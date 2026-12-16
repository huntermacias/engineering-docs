"use client";

import { useEffect, useState } from "react";
import type { TocEntry } from "../../content/structure";
import { cn } from "../../ui/cn";

/** Table of contents with scroll tracking. The active entry is the last heading above the reading line. */
export function Toc({ entries }: { entries: TocEntry[] }) {
  const [active, setActive] = useState<string | null>(entries[0]?.id ?? null);

  useEffect(() => {
    if (!entries.length) return;
    const elements = entries.map((e) => document.getElementById(e.id)).filter((el): el is HTMLElement => !!el);
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = 120;
      let current = elements[0]?.id ?? null;
      for (const el of elements) {
        if (el.getBoundingClientRect().top - line <= 0) current = el.id;
        else break;
      }
      // At the bottom of the page the last heading may never reach the line.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = elements.at(-1)?.id ?? current;
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [entries]);

  if (!entries.length) return null;
  const minDepth = Math.min(...entries.map((e) => e.depth));

  return (
    <nav aria-label="On this page">
      <p className="mb-2.5 text-xs font-medium text-fg">On this page</p>
      <ul className="relative flex flex-col border-l border-line">
        {entries.map((e) => (
          <li key={e.id}>
            <a
              href={`#${e.id}`}
              data-plain
              aria-current={active === e.id ? "location" : undefined}
              className={cn(
                "-ml-px block border-l py-1 pr-2 text-[0.8125rem] leading-snug transition-colors",
                active === e.id ? "border-accent text-fg" : "border-transparent text-subtle hover:text-muted",
              )}
              style={{ paddingLeft: `${12 + (e.depth - minDepth) * 12}px` }}
            >
              {e.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
