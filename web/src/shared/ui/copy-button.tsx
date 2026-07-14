"use client";

// F4: reusable robust copy button. navigator.clipboard is unavailable in
// non-secure contexts and some older mobile webviews — the previous ad-hoc
// `onClick={() => void navigator.clipboard?.writeText(...)}` pattern silently
// did nothing there. This component always gives visible feedback: clipboard
// API first, then a hidden-textarea + execCommand("copy") fallback, and if
// both fail a "select the text yourself" hint — never a silent no-op.

import { useEffect, useRef, useState } from "react";

import { Button } from "@/shared/ui/button";
import type { buttonVariants } from "@/shared/ui/button";
import type { VariantProps } from "class-variance-authority";

type CopyButtonProps = {
  value: string;
  label?: string;
  copiedLabel?: string;
  "aria-label"?: string;
} & Pick<VariantProps<typeof buttonVariants>, "variant" | "size">;

const RESET_DELAY_MS = 2000;

function copyViaTextarea(value: string): boolean {
  const textarea = document.createElement("textarea");
  textarea.value = value;
  // Keep it off-screen but focusable/selectable.
  textarea.style.position = "fixed";
  textarea.style.top = "-1000px";
  textarea.style.left = "-1000px";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();

  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return ok;
}

export function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied!",
  "aria-label": ariaLabel,
  variant = "outline",
  size = "sm",
}: CopyButtonProps) {
  const [state, setState] = useState<"idle" | "copied" | "hint">("idle");
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  function scheduleReset() {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      if (mountedRef.current) setState("idle");
    }, RESET_DELAY_MS);
  }

  async function handleClick() {
    let copied = false;

    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied) {
      copied = copyViaTextarea(value);
    }

    if (!mountedRef.current) return;

    if (copied) {
      setState("copied");
      scheduleReset();
    } else {
      setState("hint");
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button
        type="button"
        variant={variant}
        size={size}
        aria-label={ariaLabel ?? label}
        onClick={() => void handleClick()}
      >
        {state === "copied" ? copiedLabel : label}
      </Button>
      {state === "hint" && (
        <span role="status" className="text-xs text-muted-foreground">
          Press Ctrl/Cmd+C to copy
        </span>
      )}
      {state === "copied" && (
        <span role="status" className="sr-only">
          Copied to clipboard
        </span>
      )}
    </span>
  );
}
