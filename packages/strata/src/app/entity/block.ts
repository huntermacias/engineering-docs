import type { ReactNode } from "react";
import type { Gap } from "../../content/graph";

export type Block = { id: string; label: string; meta?: string; gapCategories?: Gap["category"][]; render: (index: number) => ReactNode };
