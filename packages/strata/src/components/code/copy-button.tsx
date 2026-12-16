"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { cn } from "../../ui/cn";

export function CopyButton({ text, className, label = "Copy code" }: { text: string; className?: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={copied ? "Copied" : label}
      title={copied ? "Copied" : label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        } catch {
          /* Clipboard can be unavailable on insecure origins; the code remains selectable. */
        }
      }}
      className={cn(
        "inline-flex size-7 items-center justify-center rounded-md text-subtle transition-colors hover:bg-hover hover:text-fg",
        className,
      )}
    >
      {copied ? <Check size={14} className="text-ok" /> : <Copy size={14} />}
    </button>
  );
}
