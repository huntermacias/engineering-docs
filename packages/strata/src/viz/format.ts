/** Formats a value with its unit at a precision suited to its magnitude. */
export function formatValue(v: number | null | undefined, unit?: string): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const abs = Math.abs(v);
  let s: string;
  if (unit === "%") s = abs >= 10 ? v.toFixed(0) : abs >= 1 ? v.toFixed(1) : v.toFixed(2);
  else if (abs >= 100_000) s = `${(v / 1000).toFixed(0)}k`;
  else if (abs >= 10_000) s = `${(v / 1000).toFixed(1)}k`;
  else if (abs >= 100) s = v.toFixed(0);
  else if (abs >= 10) s = v.toFixed(1).replace(/\.0$/, "");
  else if (abs >= 1) s = v.toFixed(2).replace(/\.?0+$/, "");
  else s = v.toPrecision(2);
  if (!unit) return s;
  return unit === "%" ? `${s}%` : `${s} ${unit}`;
}
