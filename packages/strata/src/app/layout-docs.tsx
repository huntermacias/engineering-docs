import type { ReactNode } from "react";
import type { Source } from "../content/source";
import { DocsSidebar } from "./docs/sidebar";

/** Three-column documentation frame: navigation, content, page outline. */
export function DocsFrame({ source, children }: { source: Source; children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-[96rem] gap-10 px-4 md:px-6">
      <aside className="sticky top-[var(--header-h)] hidden h-[calc(100vh-var(--header-h))] w-[var(--sidebar-w)] shrink-0 overflow-y-auto overscroll-contain py-7 pr-2 md:block [scrollbar-width:thin]">
        <DocsSidebar tree={source.nav} />
      </aside>
      {children}
    </div>
  );
}
