"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "../../ui/cn";
import { Icon } from "../../ui/icon";

/** Everything needed to preview an entity without navigating to it. */
export interface EntityPreview {
  id: string;
  name: string;
  type: string;
  icon: string;
  url: string;
  summary: string;
  owner?: string;
}

/**
 * An entity reference that previews on hover or focus, so readers can check
 * what something is without losing their place.
 */
export function EntityChip({
  entity,
  children,
  className,
  plain = false,
  detail,
}: {
  entity: EntityPreview;
  children?: ReactNode;
  className?: string;
  /** Render as inline text instead of a bordered chip. */
  plain?: boolean;
  /** Extra line shown in the preview, e.g. the column or field. */
  detail?: string;
}) {
  return (
    <Tooltip.Provider delayDuration={350} skipDelayDuration={150}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <Link
            href={entity.url}
            className={cn(
              plain
                ? "text-fg underline decoration-[var(--border-strong)] underline-offset-[3px] transition-colors hover:decoration-[var(--fg-muted)]"
                : "inline-flex max-w-full items-center gap-1.5 rounded-[5px] border border-line bg-raised px-1.5 py-0.5 align-middle text-[0.78rem] leading-5 text-fg transition-colors hover:border-line-strong hover:bg-hover",
              className,
            )}
          >
            {!plain && <Icon name={entity.icon} size={12} className="shrink-0 text-subtle" />}
            <span className="truncate">{children ?? entity.name}</span>
          </Link>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="top"
            align="start"
            sideOffset={6}
            collisionPadding={12}
            className="z-50 w-72 rounded-lg border border-line bg-raised p-3 text-left shadow-pop data-[state=delayed-open]:animate-[fade-in_120ms_ease-out]"
          >
            <div className="flex items-center gap-1.5 text-2xs text-subtle">
              <Icon name={entity.icon} size={12} />
              <span>{entity.type}</span>
              <span className="opacity-50">·</span>
              <code className="font-mono">{entity.id}</code>
            </div>
            <div className="mt-1 text-[0.8125rem] font-medium text-fg">{entity.name}</div>
            {detail && <div className="mt-0.5 font-mono text-2xs text-accent-text">{detail}</div>}
            {entity.summary && <p className="mt-1.5 line-clamp-4 text-xs leading-relaxed text-muted">{entity.summary}</p>}
            {entity.owner && <div className="mt-2 border-t border-line pt-2 text-2xs text-subtle">Owned by {entity.owner}</div>}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
