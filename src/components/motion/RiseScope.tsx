"use client";

import { useEffect, useRef } from "react";

/** Reveals each [data-rise] inside it once, as it scrolls into view. The motion itself is CSS (globals.css). */
export function RiseScope({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries
          .filter((entry) => entry.isIntersecting)
          .forEach((entry, i) => {
            const el = entry.target as HTMLElement;
            el.style.setProperty("--d", `${i * 80}ms`);
            el.setAttribute("data-risen", "");
            observer.unobserve(el);
          });
      },
      // Anything already scrolled past counts as seen, so a jump down the page never leaves a gap above.
      { rootMargin: "100000px 0px -10% 0px" }
    );
    ref.current?.querySelectorAll("[data-rise]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="rise-scope">
      {children}
    </div>
  );
}
