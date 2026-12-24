import { useLayoutEffect, useRef, type RefObject } from "react";

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function useMorphHeight(
  outerRef: RefObject<HTMLElement | null>,
  innerRef: RefObject<HTMLElement | null>,
  active: boolean,
) {
  const primed = useRef(false);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner || !active) return;

    const apply = (animate: boolean) => {
      const min = Number.parseFloat(getComputedStyle(outer).minHeight) || 0;
      const next = Math.max(Math.ceil(inner.getBoundingClientRect().height), Math.ceil(min));
      const prev = Math.ceil(outer.getBoundingClientRect().height);
      if (!primed.current || prefersReducedMotion() || !animate || Math.abs(next - prev) < 1) {
        outer.style.height = `${next}px`;
        primed.current = true;
        return;
      }
      outer.style.height = `${prev}px`;
      outer.getBoundingClientRect();
      outer.style.height = `${next}px`;
    };

    apply(false);
    const observer = new ResizeObserver(() => apply(true));
    observer.observe(inner);
    return () => observer.disconnect();
  }, [active, innerRef, outerRef]);
}
