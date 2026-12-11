"use client";
import { useEffect } from "react";

/** Entrance for blocks below the fold. Everything is visible without script; only offscreen blocks are held back. */
export function Reveal({ selector }: { selector: string }) {
  useEffect(() => {
    const below = [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.getBoundingClientRect().top > innerHeight);
    if (!below.length) return;
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.remove("held");
        seen.unobserve(e.target);
      }
    }, { rootMargin: "0px 0px -8% 0px" });
    below.forEach((el, i) => { el.classList.add("held"); el.style.transitionDelay = `${(i % 4) * 60}ms`; seen.observe(el); });
    return () => seen.disconnect();
  }, [selector]);
  return null;
}
