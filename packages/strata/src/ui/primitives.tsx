import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-line bg-inset px-1 font-sans text-2xs font-medium text-subtle",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

type Tone = "neutral" | "accent" | "ok" | "warn" | "danger";

const toneClass: Record<Tone, string> = {
  neutral: "text-muted border-line bg-inset",
  accent: "text-accent-text border-[color-mix(in_oklch,var(--accent-base)_30%,transparent)] bg-accent-soft",
  ok: "text-ok border-[color-mix(in_oklch,var(--ok)_30%,transparent)] bg-[color-mix(in_oklch,var(--ok)_8%,transparent)]",
  warn: "text-[color-mix(in_oklch,var(--warn)_78%,var(--fg))] border-[color-mix(in_oklch,var(--warn)_35%,transparent)] bg-[color-mix(in_oklch,var(--warn)_9%,transparent)]",
  danger: "text-danger border-[color-mix(in_oklch,var(--danger)_30%,transparent)] bg-[color-mix(in_oklch,var(--danger)_8%,transparent)]",
};

/** A compact status label. Use sparingly: only for state that changes how a reader should act. */
export function Tag({ tone = "neutral", children, className, ...rest }: { tone?: Tone } & ComponentProps<"span">) {
  return (
    <span
      className={cn("inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-sm border px-1.5 text-2xs font-medium", toneClass[tone], className)}
      {...rest}
    >
      {children}
    </span>
  );
}

export function Button({
  variant = "secondary",
  size = "md",
  className,
  ...rest
}: { variant?: "primary" | "secondary" | "ghost"; size?: "sm" | "md" } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors disabled:pointer-events-none disabled:opacity-45",
        size === "sm" ? "h-7 px-2 text-xs" : "h-8 px-3 text-[0.8125rem]",
        variant === "primary" && "bg-fg text-bg hover:bg-[color-mix(in_oklch,var(--fg)_86%,var(--bg))]",
        variant === "secondary" && "border border-line-strong bg-raised text-fg hover:bg-hover",
        variant === "ghost" && "text-muted hover:bg-hover hover:text-fg",
        className,
      )}
      {...rest}
    />
  );
}

export function IconButton({ label, className, ...rest }: { label: string } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-40",
        className,
      )}
      {...rest}
    />
  );
}
