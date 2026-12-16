"use client";

import type { EChartsCoreOption, EChartsType } from "echarts/core";
import { useEffect, useRef, useState } from "react";
import { useIsDark } from "../app/shell/theme";

type EChartsModule = typeof import("echarts/core");
let loader: Promise<EChartsModule> | null = null;

/** Loads only the chart types and components Strata uses (tree-shaken, local). */
function loadECharts() {
  loader ??= (async () => {
    const [core, charts, components, renderers] = await Promise.all([
      import("echarts/core"),
      import("echarts/charts"),
      import("echarts/components"),
      import("echarts/renderers"),
    ]);
    core.use([
      charts.LineChart, charts.BarChart, charts.HeatmapChart, charts.CustomChart, charts.ScatterChart,
      components.GridComponent, components.TooltipComponent, components.LegendComponent, components.MarkLineComponent,
      components.MarkAreaComponent, components.DataZoomComponent, components.AriaComponent, components.VisualMapComponent,
      components.AxisPointerComponent,
      renderers.SVGRenderer,
    ]);
    return core;
  })();
  return loader;
}

export interface ChartTheme {
  text: string;
  muted: string;
  subtle: string;
  grid: string;
  axis: string;
  surface: string;
  border: string;
  accent: string;
  series: string[];
  danger: string;
  warn: string;
  ok: string;
  mono: string;
  sans: string;
}

/** Resolves design tokens to concrete colors, since ECharts cannot read CSS variables. */
export function readTheme(el: HTMLElement): ChartTheme {
  const cs = getComputedStyle(el);
  const v = (name: string) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${name})`;
    el.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  };
  return {
    text: v("--fg"),
    muted: v("--fg-muted"),
    subtle: v("--fg-subtle"),
    grid: v("--viz-grid"),
    axis: v("--viz-axis"),
    surface: v("--bg-raised"),
    border: v("--border-strong"),
    accent: v("--accent"),
    series: [v("--viz-1"), v("--viz-2"), v("--viz-3"), v("--viz-4"), v("--viz-5")],
    danger: v("--danger"),
    warn: v("--warn"),
    ok: v("--ok"),
    mono: cs.getPropertyValue("--font-mono") || "monospace",
    sans: cs.getPropertyValue("--font-sans") || "sans-serif",
  };
}

export function baseOption(t: ChartTheme): EChartsCoreOption {
  return {
    animation: false,
    textStyle: { fontFamily: "Inter Variable, ui-sans-serif, system-ui", color: t.muted, fontSize: 11 },
    grid: { left: 8, right: 16, top: 28, bottom: 8, containLabel: true },
    tooltip: {
      backgroundColor: t.surface,
      borderColor: t.border,
      borderWidth: 1,
      padding: [8, 10],
      textStyle: { color: t.text, fontSize: 12 },
      extraCssText: "border-radius:6px;box-shadow:0 8px 24px -8px rgba(0,0,0,.35);",
      axisPointer: { lineStyle: { color: t.axis, width: 1 }, crossStyle: { color: t.axis } },
    },
    legend: { show: false },
    aria: { enabled: true },
  };
}

export function axisStyle(t: ChartTheme) {
  return {
    axisLine: { lineStyle: { color: t.grid } },
    axisTick: { show: false },
    axisLabel: { color: t.subtle, fontSize: 11, hideOverlap: true },
    splitLine: { lineStyle: { color: t.grid } },
    nameTextStyle: { color: t.subtle, fontSize: 11 },
  };
}

/**
 * Renders an ECharts option produced from the current theme. Re-renders on
 * theme change; charts sharing a `group` get synchronised cursors.
 */
export function EChart({
  build,
  height = 280,
  group,
  ariaLabel,
  onReady,
}: {
  build: (theme: ChartTheme) => EChartsCoreOption;
  height?: number;
  group?: string;
  ariaLabel: string;
  onReady?: (chart: EChartsType) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<EChartsType | null>(null);
  const dark = useIsDark();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    let ro: ResizeObserver | null = null;
    loadECharts()
      .then((ec) => {
        if (disposed || !ref.current) return;
        const chart = ec.init(ref.current, undefined, { renderer: "svg" });
        chartRef.current = chart;
        if (group) {
          (chart as unknown as { group: string }).group = group;
          ec.connect(group);
        }
        ro = new ResizeObserver(() => chart.resize());
        ro.observe(ref.current);
        onReady?.(chart);
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      disposed = true;
      ro?.disconnect();
      chartRef.current?.dispose();
      chartRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group]);

  useEffect(() => {
    let cancelled = false;
    const apply = () => {
      const chart = chartRef.current;
      if (!chart || !ref.current) {
        if (!cancelled) requestAnimationFrame(apply);
        return;
      }
      chart.setOption(build(readTheme(ref.current)), { notMerge: true, lazyUpdate: true });
    };
    apply();
    return () => {
      cancelled = true;
    };
  }, [build, dark]);

  if (error) return <p className="px-4 py-8 text-center text-[0.8125rem] text-danger">Chart failed to load: {error}</p>;
  return <div ref={ref} role="img" aria-label={ariaLabel} style={{ height }} className="w-full" />;
}
