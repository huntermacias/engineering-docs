"use client";

import * as RTabs from "@radix-ui/react-tabs";
import { Children, isValidElement, useEffect, useState, type ReactElement, type ReactNode } from "react";

interface TabProps {
  label: string;
  children?: ReactNode;
}

/** A single tab. Only meaningful inside <Tabs>. */
export function Tab({ children }: TabProps) {
  return <>{children}</>;
}

/**
 * Tabs with optional synchronisation: tabs sharing a `group` switch together
 * across the page and remember the reader's choice.
 */
export function Tabs({ children, group, defaultValue }: { children: ReactNode; group?: string; defaultValue?: string }) {
  const tabs = Children.toArray(children).filter((c): c is ReactElement<TabProps> => isValidElement(c) && typeof (c.props as TabProps).label === "string");
  const labels = tabs.map((t) => t.props.label);
  const [value, setValue] = useState(defaultValue ?? labels[0] ?? "");

  useEffect(() => {
    if (!group) return;
    const stored = localStorage.getItem(`strata-tabs:${group}`);
    if (stored && labels.includes(stored)) setValue(stored);
    const onSync = (e: Event) => {
      const detail = (e as CustomEvent<{ group: string; value: string }>).detail;
      if (detail.group === group && labels.includes(detail.value)) setValue(detail.value);
    };
    window.addEventListener("strata:tabs", onSync);
    return () => window.removeEventListener("strata:tabs", onSync);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, labels.join("|")]);

  const change = (v: string) => {
    setValue(v);
    if (group) {
      localStorage.setItem(`strata-tabs:${group}`, v);
      window.dispatchEvent(new CustomEvent("strata:tabs", { detail: { group, value: v } }));
    }
  };

  return (
    <RTabs.Root value={value} onValueChange={change} className="not-prose overflow-hidden rounded-lg border border-line">
      <RTabs.List className="flex gap-1 overflow-x-auto border-b border-line bg-inset px-2" aria-label="Tabs">
        {labels.map((l) => (
          <RTabs.Trigger
            key={l}
            value={l}
            className="relative h-9 whitespace-nowrap px-2 text-[0.8125rem] font-medium text-subtle transition-colors hover:text-fg data-[state=active]:text-fg data-[state=active]:after:absolute data-[state=active]:after:inset-x-2 data-[state=active]:after:-bottom-px data-[state=active]:after:h-px data-[state=active]:after:bg-fg"
          >
            {l}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
      {tabs.map((t) => (
        <RTabs.Content key={t.props.label} value={t.props.label} className="prose px-4 py-3 text-[0.875rem] [&>[data-code-block]]:-mx-4 [&>[data-code-block]]:-my-3 [&>[data-code-block]]:rounded-none [&>[data-code-block]]:border-0">
          {t.props.children}
        </RTabs.Content>
      ))}
    </RTabs.Root>
  );
}
