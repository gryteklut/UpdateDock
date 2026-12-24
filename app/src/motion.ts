import { useEffect, useState } from "react";

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function useDrawer(open: boolean, instant = false) {
  const [present, setPresent] = useState(open);

  useEffect(() => {
    if (open) setPresent(true);
    else if (instant || prefersReducedMotion()) setPresent(false);
  }, [open, instant]);

  return {
    present,
    expanded: open && present,
    hidden: !present,
    onTransitionEnd: (event: { target: EventTarget | null; currentTarget: EventTarget | null; propertyName?: string }) => {
      if (event.target !== event.currentTarget) return;
      if (event.propertyName && event.propertyName !== "block-size" && event.propertyName !== "height") return;
      if (!open) setPresent(false);
    },
  };
}
