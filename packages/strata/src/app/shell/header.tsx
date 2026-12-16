"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Menu, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { PublicSiteConfig } from "../../config";
import type { NavNode } from "../../content/nav";
import { SearchTrigger, useSearch } from "../../search/dialog";
import { cn } from "../../ui/cn";
import { IconButton } from "../../ui/primitives";
import { DocsSidebar } from "../docs/sidebar";
import { ThemeSwitch, type ThemeMode } from "./theme";

export interface HeaderProps {
  site: PublicSiteConfig;
  nav: NavNode[];
  defaultMode: ThemeMode;
  sections: { label: string; href: string; match: string }[];
}

function Wordmark({ site }: { site: PublicSiteConfig }) {
  return (
    <Link href="/" className="flex items-center gap-2 rounded-sm text-fg" data-plain>
      {site.logo ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${site.basePath}${site.logo.light}`} alt={site.logo.alt ?? site.name} className={cn("h-5 w-auto", site.logo.dark && "dark:hidden")} />
          {site.logo.dark && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`${site.basePath}${site.logo.dark}`} alt={site.logo.alt ?? site.name} className="hidden h-5 w-auto dark:block" />
          )}
        </>
      ) : (
        <svg aria-hidden width="20" height="20" viewBox="0 0 20 20" fill="none" className="shrink-0">
          <path d="M10 2.5 17.5 6.25 10 10 2.5 6.25 10 2.5Z" fill="var(--accent)" />
          <path d="m2.5 10 7.5 3.75L17.5 10" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" opacity=".75" />
          <path d="m2.5 13.75 7.5 3.75 7.5-3.75" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" opacity=".4" />
        </svg>
      )}
      <span className="text-[0.9375rem] font-semibold tracking-[-0.01em]">{site.name}</span>
    </Link>
  );
}

export function Header({ site, nav, defaultMode, sections }: HeaderProps) {
  const pathname = usePathname() ?? "/";
  const [menuOpen, setMenuOpen] = useState(false);
  const { open } = useSearch();

  return (
    <header className="sticky top-0 z-40 h-[var(--header-h)] border-b border-line bg-[color-mix(in_oklch,var(--bg)_88%,transparent)] backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[96rem] items-center gap-6 px-4 md:px-6">
        <Wordmark site={site} />
        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {sections.map((s) => {
            const active = pathname.startsWith(s.match);
            return (
              <Link
                key={s.href}
                href={s.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-md px-2.5 py-1.5 text-[0.8125rem] font-medium transition-colors",
                  active ? "text-fg" : "text-subtle hover:text-fg",
                )}
              >
                {s.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <SearchTrigger className="hidden w-60 md:flex" />
          <IconButton label="Search" className="md:hidden" onClick={() => open()}>
            <Search size={16} />
          </IconButton>
          {site.links.map((l) => (
            <a key={l.href} href={l.href} className="hidden px-1.5 text-[0.8125rem] text-subtle transition-colors hover:text-fg lg:block" {...(l.external ? { target: "_blank", rel: "noreferrer" } : {})}>
              {l.label}
            </a>
          ))}
          <div className="hidden md:block">
            <ThemeSwitch defaultMode={defaultMode} />
          </div>
          <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
            <Dialog.Trigger asChild>
              <IconButton label="Open menu" className="md:hidden">
                <Menu size={16} />
              </IconButton>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-[oklch(0.1_0_0/0.4)]" />
              <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 right-0 z-50 flex w-[min(20rem,88vw)] flex-col bg-bg shadow-overlay outline-none">
                <div className="flex h-[var(--header-h)] items-center justify-between border-b border-line px-4">
                  <Dialog.Title className="text-sm font-medium">Navigation</Dialog.Title>
                  <Dialog.Close asChild>
                    <IconButton label="Close menu">
                      <X size={16} />
                    </IconButton>
                  </Dialog.Close>
                </div>
                <div className="flex flex-col gap-0.5 border-b border-line p-3">
                  {sections.map((s) => (
                    <Link key={s.href} href={s.href} onClick={() => setMenuOpen(false)} className={cn("rounded-md px-2 py-1.5 text-sm font-medium", pathname.startsWith(s.match) ? "bg-hover text-fg" : "text-muted")}>
                      {s.label}
                    </Link>
                  ))}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-3">
                  <DocsSidebar tree={nav} onNavigate={() => setMenuOpen(false)} />
                </div>
                <div className="flex items-center justify-between border-t border-line p-3">
                  <span className="text-xs text-subtle">Theme</span>
                  <ThemeSwitch defaultMode={defaultMode} />
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      </div>
    </header>
  );
}
