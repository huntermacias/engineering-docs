"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { KeyState, KeyTimeline } from "../../sim/models/cache";

const LANE = 18;
const LABEL_W = 92;

const fill: Record<KeyState, string> = {
  fresh: "color-mix(in oklch, var(--accent-base) 42%, transparent)",
  stale: "url(#strata-stale)",
  expired: "transparent",
  empty: "transparent",
};

/**
 * Cache state of the most popular keys over simulated time: when each entry
 * was fresh, stale or missing, and when fetches for it were in flight. Peak
 * concurrent fetches above one are duplicate work (a stampede).
 */
export function KeyLanes({ keys, durationMs, cursorMs, title }: { keys: KeyTimeline[]; durationMs: number; cursorMs: number; title?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.max(320, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const plotW = width - LABEL_W - 8;
  const x = (t: number) => LABEL_W + (Math.min(t, cursorMs) / durationMs) * plotW;
  const h = keys.length * LANE + 18;

  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-1">
        <h4 className="text-xs font-medium text-fg">{title ?? "Cache state of the hottest keys"}</h4>
        <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-3.5 rounded-[2px]" style={{ background: fill.fresh }} aria-hidden /> Fresh
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-3.5 rounded-[2px] border border-[color-mix(in_oklch,var(--accent-base)_45%,transparent)]" style={{ background: "repeating-linear-gradient(135deg, color-mix(in oklch, var(--accent-base) 35%, transparent) 0 2px, transparent 2px 4px)" }} aria-hidden /> Stale (served)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-3.5 rounded-[2px] border border-line-strong" aria-hidden /> Missing or expired
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-[3px] w-3.5 rounded-full bg-fg" aria-hidden /> Fetch in flight (count = concurrent)
          </span>
        </div>
      </div>
      <div ref={ref}>
        <svg width={width} height={h} role="img" aria-label="Cache key state timeline" className="block">
          <defs>
            <pattern id="strata-stale" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="2" height="4" fill="color-mix(in oklch, var(--accent-base) 35%, transparent)" />
            </pattern>
          </defs>
          {keys.map((k, i) => {
            const y = i * LANE + 2;
            const segments = k.states.map(([t, s], j) => ({ start: t, end: k.states[j + 1]?.[0] ?? durationMs, state: s })).filter((s) => s.start < cursorMs);
            return (
              <g key={k.key}>
                <text x={0} y={y + 11} fontSize={10.5} fill="var(--fg-muted)" fontFamily="var(--font-mono)">
                  key {k.key}
                </text>
                <text x={LABEL_W - 6} y={y + 11} fontSize={10} textAnchor="end" fill="var(--fg-subtle)" fontFamily="var(--font-mono)">
                  {(k.share * 100).toFixed(k.share >= 0.1 ? 0 : 1)}%
                </text>
                <rect x={LABEL_W} y={y} width={plotW} height={LANE - 6} rx={2} fill="var(--bg-inset)" stroke="var(--border)" />
                {segments.map((s, j) =>
                  s.state === "fresh" || s.state === "stale" ? (
                    <rect key={j} x={x(s.start)} y={y + 0.5} width={Math.max(0.5, x(s.end) - x(s.start))} height={LANE - 7} fill={fill[s.state]} />
                  ) : null,
                )}
                {k.fetches
                  .filter(([start]) => start < cursorMs)
                  .map(([start, end, peak], j) => {
                    const fx = x(start);
                    const fw = Math.max(1.5, x(end) - fx);
                    return (
                      <g key={`f${j}`}>
                        <rect x={fx} y={y + LANE - 9} width={fw} height={peak > 1 ? 3 : 2} rx={1} fill={peak > 1 ? "var(--danger)" : "var(--fg)"}>
                          <title>{`${peak} concurrent fetch${peak > 1 ? "es" : ""}, ${Math.round(end - start)} ms`}</title>
                        </rect>
                        {peak > 1 && (
                          <text x={fx + fw + 2} y={y + LANE - 5.5} fontSize={9} fill="var(--danger)" fontFamily="var(--font-mono)">
                            ×{peak}
                          </text>
                        )}
                      </g>
                    );
                  })}
              </g>
            );
          })}
          {cursorMs < durationMs && <line x1={x(cursorMs)} x2={x(cursorMs)} y1={0} y2={h - 16} stroke="var(--accent)" />}
          <text x={LABEL_W} y={h - 3} fontSize={10} fill="var(--fg-subtle)">
            0s
          </text>
          <text x={LABEL_W + plotW} y={h - 3} fontSize={10} fill="var(--fg-subtle)" textAnchor="end">
            {durationMs / 1000}s
          </text>
        </svg>
      </div>
    </section>
  );
}
