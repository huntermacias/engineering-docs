"use client";

import { useCallback } from "react";
import { axisStyle, baseOption, EChart, type ChartTheme } from "../../viz/echart";
import type { ChartSpec, PreparedChart } from "../../viz/chart-spec";
import type { DatasetMeta } from "../../viz/dataset";
import { formatValue } from "../../viz/format";
import { ChartFrame, LegendItem } from "./chart-frame";

const seriesVars = ["var(--viz-1)", "var(--viz-2)", "var(--viz-3)", "var(--viz-4)", "var(--viz-5)"];

function logFloor(data: PreparedChart): number {
  let min = Infinity;
  for (const s of data.series) for (const v of s.values) if (typeof v === "number" && v > 0 && v < min) min = v;
  if (!Number.isFinite(min)) return 1;
  let exp = Math.floor(Math.log10(min));
  if (10 ** exp >= min) exp -= 1;
  return 10 ** exp;
}

export function ChartView({ spec, data, meta, dataPath }: { spec: ChartSpec; data: PreparedChart; meta: DatasetMeta; dataPath: string }) {
  const unit = spec.unit ?? meta.units[typeof spec.y === "string" ? spec.y : spec.y[0]!];
  const many = data.series.length > 1;

  const build = useCallback(
    (t: ChartTheme) => {
      const ax = axisStyle(t);
      const categoryAxis = { type: "category" as const, data: data.categories.map(String), name: spec.xLabel, nameLocation: "middle" as const, nameGap: 28, ...ax, splitLine: { show: false } };
      const valueAxis = {
        type: spec.logScale ? ("log" as const) : ("value" as const),
        // A log axis must start below the smallest value, or a value of 1 draws as an empty bar.
        ...(spec.logScale ? { min: logFloor(data), startValue: logFloor(data), logBase: 10 } : {}),
        name: spec.yLabel ?? (unit ? unit : undefined),
        nameLocation: "end" as const,
        nameGap: 10,
        ...ax,
        axisLine: { show: false },
        axisLabel: { ...ax.axisLabel, formatter: (v: number) => formatValue(v) },
      };
      const toneColor = { danger: t.danger, warn: t.warn, neutral: t.muted };
      return {
        ...baseOption(t),
        grid: { left: 8, right: 20, top: 30, bottom: spec.xLabel ? 26 : 8, containLabel: true },
        tooltip: {
          ...(baseOption(t).tooltip as object),
          trigger: "axis",
          axisPointer: { type: spec.type === "bar" ? "shadow" : "line", shadowStyle: { color: t.grid } },
          valueFormatter: (v: number | null) => formatValue(v, unit),
        },
        xAxis: spec.horizontal ? valueAxis : categoryAxis,
        yAxis: spec.horizontal ? { ...categoryAxis, inverse: true } : valueAxis,
        series: data.series.map((s, i) => ({
          name: s.name,
          type: spec.type === "area" ? "line" : spec.type,
          data: s.values,
          color: t.series[i % t.series.length],
          barMaxWidth: 22,
          barGap: "15%",
          barCategoryGap: "35%",
          itemStyle: spec.type === "bar" ? { borderRadius: spec.horizontal ? [0, 3, 3, 0] : [3, 3, 0, 0], borderColor: t.surface, borderWidth: 0 } : undefined,
          lineStyle: spec.type !== "bar" ? { width: 2 } : undefined,
          areaStyle: spec.type === "area" ? { opacity: 0.12 } : undefined,
          showSymbol: false,
          symbolSize: 8,
          connectNulls: false,
          emphasis: { focus: "series" },
          markLine:
            i === 0 && spec.thresholds.length
              ? {
                  silent: true,
                  symbol: "none",
                  data: spec.thresholds.map((th) => ({
                    [spec.horizontal ? "xAxis" : "yAxis"]: th.value,
                    lineStyle: { color: toneColor[th.tone], type: "dashed", width: 1 },
                    label: { formatter: th.label, color: toneColor[th.tone], fontSize: 10.5, position: "insideEndTop" },
                  })),
                }
              : undefined,
        })),
      };
    },
    [data, spec, unit],
  );

  const table = (
    <table className="w-full text-[0.8125rem] tabular-nums">
      <thead>
        <tr className="border-b border-line text-left text-xs text-subtle">
          <th className="px-3.5 py-2 font-medium">{spec.xLabel ?? spec.x}</th>
          {data.series.map((s) => (
            <th key={s.name} className="px-3.5 py-2 text-right font-medium">
              {s.name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.categories.map((c, i) => (
          <tr key={String(c)} className="border-b border-line last:border-0">
            <td className="px-3.5 py-1.5 text-fg">{String(c)}</td>
            {data.series.map((s) => (
              <td key={s.name} className="px-3.5 py-1.5 text-right font-mono text-xs text-muted">
                {s.values[i] === null ? <span title="No measurement">—</span> : formatValue(s.values[i], unit)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <ChartFrame
      title={spec.title}
      meta={meta}
      dataPath={dataPath}
      caption={spec.caption}
      table={table}
      legend={many ? data.series.map((s, i) => <LegendItem key={s.name} color={seriesVars[i % seriesVars.length]!} label={s.name} />) : undefined}
    >
      <EChart build={build} height={spec.height} ariaLabel={`${spec.title ?? meta.title}. Use the Table button for the underlying values.`} />
    </ChartFrame>
  );
}
