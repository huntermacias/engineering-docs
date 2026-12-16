"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { cn } from "../../ui/cn";
import { Icon } from "../../ui/icon";
import type { EntityPreview } from "../entity/chip";

export interface AtlasLayer {
  id: string;
  label: string;
  description: string;
  entities: (EntityPreview & { label?: string })[];
}

/**
 * The system as strata: capabilities on top, data at the bottom. Hovering any
 * component reveals the column of everything above and below it that it is
 * connected to, like a core sample through the layers.
 */
export function AtlasView({ layers, links }: { layers: AtlasLayer[]; links: Record<string, string[]> }) {
  const [focus, setFocus] = useState<string | null>(null);
  const layerOf = useMemo(() => {
    const m = new Map<string, number>();
    layers.forEach((l, i) => l.entities.forEach((e) => m.set(e.id, i)));
    return m;
  }, [layers]);

  const lit = useMemo(() => {
    if (!focus) return null;
    const out = new Set([focus]);
    for (const dir of [1, -1]) {
      const stack = [focus];
      const seen = new Set([focus]);
      while (stack.length) {
        const id = stack.pop()!;
        const here = layerOf.get(id) ?? 0;
        for (const n of links[id] ?? []) {
          const there = layerOf.get(n);
          if (there === undefined || seen.has(n)) continue;
          if ((dir === 1 && there > here) || (dir === -1 && there < here)) {
            seen.add(n);
            out.add(n);
            stack.push(n);
          }
        }
      }
    }
    return out;
  }, [focus, links, layerOf]);

  return (
    <div className="not-prose overflow-hidden rounded-lg border border-line" data-component="atlas" onMouseLeave={() => setFocus(null)}>
      {layers.map((layer, i) => (
        <div key={layer.id} className={cn("grid gap-x-6 gap-y-2 border-b border-line px-4 py-3.5 last:border-0 md:grid-cols-[11rem_minmax(0,1fr)]", i % 2 === 1 && "bg-[color-mix(in_oklch,var(--fg)_1.6%,transparent)]")}>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-2xs tabular-nums text-subtle">L{i + 1}</span>
              <span className="text-[0.8125rem] font-medium text-fg">{layer.label}</span>
            </div>
            <p className="mt-0.5 hidden text-2xs leading-snug text-subtle md:block">{layer.description}</p>
          </div>
          <ul className="flex flex-wrap gap-1.5">
            {layer.entities.map((e) => {
              const on = !lit || lit.has(e.id);
              return (
                <li key={e.id}>
                  <Link
                    href={e.url}
                    onMouseEnter={() => setFocus(e.id)}
                    onFocus={() => setFocus(e.id)}
                    onBlur={() => setFocus(null)}
                    title={e.summary}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-[5px] border px-2 py-1 text-[0.78rem] transition-[opacity,border-color,background-color] duration-150",
                      focus === e.id ? "border-fg bg-raised text-fg" : on ? "border-line-strong bg-raised text-fg" : "border-line text-subtle opacity-35",
                    )}
                  >
                    <Icon name={e.icon} size={12} className="shrink-0 text-subtle" />
                    <span className={cn(e.label && "font-mono text-[0.74rem]")}>{e.label ?? e.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
