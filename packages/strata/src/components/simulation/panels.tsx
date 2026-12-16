"use client";

import { useCallback } from "react";
import type { CacheResult } from "../../sim/models/cache";
import { axisStyle, baseOption, EChart, type ChartTheme } from "../../viz/echart";
import { formatValue } from "../../viz/format";
import { LegendItem } from "../charts/chart-frame";

export interface SeriesDef {
  name: string;
  values: (number | null)[];
  color: (t: ChartTheme) => string;
  cssColor: string;
  dashed?: boolean;
  area?: boolean;
  stack?: string;
}

export interface PanelProps {
  title: string;
  description?: string;
  t: number[];
  series: SeriesDef[];
  unit?: string;
  /** Index of the playback cursor; data after it is hidden. */
  cursor: number;
  thresholds?: { value: number; label: string; tone: "danger" | "warn" | "neutral" }[];
  log?: boolean;
  group: string;
  height?: number;
}

/** A time-series panel bound to the simulation playback cursor. */
export function Panel({ title, description, t, series, unit, cursor, thresholds = [], log, group, height = 170 }: PanelProps) {
  const build = useCallback(
    (th: ChartTheme) => {
      const ax = axisStyle(th);
      const tone = { danger: th.danger, warn: th.warn, neutral: th.muted };
      const step = t.length > 1 ? t[1]! - t[0]! : 1;
      // Plot each bucket at its end time, so the value at x covers the interval ending there.
      const reveal = (vals: (number | null)[]) => vals.map((v, i) => [t[i]! + step, i <= cursor ? v : null]);
      return {
        ...baseOption(th),
        grid: { left: 6, right: 14, top: 14, bottom: 4, containLabel: true },
        tooltip: {
          ...(baseOption(th).tooltip as object),
          trigger: "axis",
          valueFormatter: (v: number | null) => formatValue(v, unit),
          axisPointer: { type: "line", snap: true, label: { show: false } },
          formatter: (params: { marker: string; seriesName: string; value: [number, number | null] }[]) => {
            if (!params.length) return "";
            const x = params[0]!.value[0];
            const rows = params
              .map((p) => `<div style="display:flex;gap:12px;justify-content:space-between"><span>${p.marker}${p.seriesName}</span><span style="font-family:var(--font-mono)">${formatValue(p.value[1], unit)}</span></div>`)
              .join("");
            return `<div style="font-size:11px;opacity:.7;margin-bottom:4px">${(x - step).toFixed(1)}–${x.toFixed(1)} s</div>${rows}`;
          },
        },
        xAxis: {
          type: "value",
          min: 0,
          max: (t.at(-1) ?? 0) + step,
          ...ax,
          splitLine: { show: false },
          axisLabel: { ...ax.axisLabel, formatter: (x: number) => `${x}s` },
        },
        yAxis: {
          type: log ? "log" : "value",
          min: log ? 1 : 0,
          ...ax,
          axisLine: { show: false },
          axisLabel: { ...ax.axisLabel, formatter: (v: number) => formatValue(v) },
          splitNumber: 3,
        },
        series: series.map((s, i) => ({
          name: s.name,
          type: "line",
          data: reveal(log ? s.values.map((v) => (v === null || v <= 0 ? null : v)) : s.values),
          color: s.color(th),
          stack: s.stack,
          showSymbol: false,
          connectNulls: false,
          lineStyle: { width: s.stack ? 1 : 1.75, type: s.dashed ? "dashed" : "solid" },
          areaStyle: s.area ? { opacity: s.stack ? 0.55 : 0.12 } : undefined,
          emphasis: { disabled: true },
          markLine:
            i === 0
              ? {
                  silent: true,
                  symbol: "none",
                  animation: false,
                  data: [
                    ...thresholds.map((x) => ({ yAxis: x.value, lineStyle: { color: tone[x.tone], type: "dashed", width: 1 }, label: { formatter: x.label, color: tone[x.tone], fontSize: 10, position: "insideEndTop" } })),
                    ...(cursor < t.length - 1 ? [{ xAxis: t[cursor]! + step, lineStyle: { color: th.accent, width: 1, type: "solid" }, label: { show: false } }] : []),
                  ],
                }
              : undefined,
        })),
      };
    },
    [t, series, unit, cursor, thresholds, log],
  );

  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-1">
        <h4 className="text-xs font-medium text-fg">{title}</h4>
        {description && <span className="text-2xs text-subtle">{description}</span>}
        <div className="ml-auto flex flex-wrap gap-x-3 gap-y-1">
          {series.map((s) => (
            <LegendItem key={s.name} color={s.cssColor} label={s.name} dashed={s.dashed} />
          ))}
        </div>
      </div>
      <EChart build={build} height={height} group={group} ariaLabel={`${title} over simulated time`} />
    </section>
  );
}

export const perSecond = (r: CacheResult, values: number[]) => values.map((v) => v / (r.series.bucketMs / 1000));
