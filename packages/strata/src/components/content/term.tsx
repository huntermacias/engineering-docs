"use client";

import * as Popover from "@radix-ui/react-popover";
import Link from "next/link";
import type { ReactNode } from "react";

/** Inline glossary reference with its definition on hover or focus. */
export function TermView({ term, definition, href, children }: { term: string; definition: string; href: string; children: ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="cursor-help text-inherit underline decoration-dotted decoration-[var(--fg-subtle)] underline-offset-[3px] hover:decoration-[var(--fg-muted)]"
        >
          {children}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="top" sideOffset={6} collisionPadding={12} className="z-50 w-72 rounded-lg bg-raised p-3 text-[0.8125rem] leading-relaxed shadow-pop outline-none">
          <p className="font-medium text-fg">{term}</p>
          <p className="mt-1 text-muted">{definition}</p>
          <Link href={href} className="mt-2 inline-block text-xs text-accent-text hover:underline">
            Open in glossary
          </Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
