# ADR 0004: ECharts for data charts

Status: accepted · 2026-12-16

## Decision
Use ECharts 6 through `echarts/core` with only the chart types and components we use, SVG renderer, and colours read from CSS variables at mount and on theme change. Every chart has a table view, a legend for two or more series, provenance, and a source caption. Missing values stay missing.

## Consequences
- About 300 kB of JavaScript, loaded only on pages with charts.
- One axis per chart; log scale supported with a computed floor.
- Alternatives: Recharts (lighter but weaker log axes and connected tooltips), Observable Plot (great static output, less interaction), visx (more code per chart).
