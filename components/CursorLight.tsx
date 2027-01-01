"use client";
import { useEffect } from "react";

/** Tells `.lit` cards where the cursor is, so their edges can catch its light. */
export default function CursorLight() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const paint = () => {
      frame = 0;
      const group = document.elementFromPoint(x, y)?.closest("section");
      const cards = [...(group?.querySelectorAll<HTMLElement>(".lit") ?? [])];
      const rects = cards.map((card) => card.getBoundingClientRect());
      cards.forEach((card, i) => {
        card.style.setProperty("--mx", `${x - rects[i].left}px`);
        card.style.setProperty("--my", `${y - rects[i].top}px`);
      });
    };
    const onMove = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      frame ||= requestAnimationFrame(paint);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
