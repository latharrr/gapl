"use client";

import { useEffect, useRef } from "react";
import { SAMPLE } from "@/lib/sample-report";
import { isLite } from "@/lib/lite";

const FRAMES = 172; // of 241 rendered: the film stops before the paper is close enough to show its (generated) text
// frames: 1280x720 for wide screens; frames-m: a 540x960 portrait crop on the paper for phones
const frameSrc = (i: number, dir = "frames") => `/living/${dir}/f_${String(i + 1).padStart(4, "0")}.jpg`;

/** Data saver or a slow link: fetch every fourth frame. */
function savesData() {
  const link = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return Boolean(link?.saveData) || /2g|3g/.test(link?.effectiveType ?? "");
}

// Mercor's full-bleed film with figures left and a list right. One overhead push-in, scrubbed by scroll.
export function FilmSection() {
  const ref = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; // the still frame is the picture
    let dispose: (() => void) | undefined;
    let cancelled = false;
    // The frames are several megabytes, so nothing loads until the visitor is scrolling towards the film.
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        void import("@/lib/film-scrubber").then(({ createFilm }) => {
          if (cancelled || !canvasRef.current || !ref.current) return;
          const dir = window.matchMedia("(max-width: 768px)").matches ? "frames-m" : "frames";
          const lite = isLite();
          dispose = createFilm({
            canvas: canvasRef.current,
            section: ref.current,
            count: FRAMES,
            src: (i) => frameSrc(i, dir),
            step: savesData() ? 4 : 1,
            // Each decoded frame costs memory (width x height x 4): about 13 on lite devices, 19 elsewhere.
            ahead: lite ? 8 : 12,
            behind: lite ? 4 : 6,
          });
        });
      },
      { rootMargin: "150% 0px" }
    );
    near.observe(ref.current!);
    return () => {
      cancelled = true;
      near.disconnect();
      dispose?.();
    };
  }, []);

  return (
    <section ref={ref} className="film landing relative h-[240vh]">
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        <div className="film-media absolute inset-0 bg-[#c9a477]">
          {/* The first frame paints instantly; the canvas takes over once frames arrive. */}
          <picture>
            <source media="(max-width: 768px)" srcSet={frameSrc(0, "frames-m")} />
            <img loading="lazy" src={frameSrc(0)} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
          </picture>
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-label="A slow push-in from a sunlit study table onto one highlighted line of a printed resume" role="img" />
          <div className="film-intro absolute inset-x-0 top-0 h-80 bg-gradient-to-b from-[#1c1208]/80 via-[#1c1208]/40 to-transparent" aria-hidden />
          <p className="film-intro absolute left-4 sm:left-[max(1.5rem,calc((100vw-80rem)/2+1.5rem))] top-24 max-w-md serif-display text-[clamp(2rem,3.6vw,3.25rem)] text-white [text-shadow:0_2px_24px_rgb(28_18_8/0.55)]">
            A recruiter picks up your resume.
          </p>
        </div>
        <div className="film-copy absolute inset-0 bg-gradient-to-t from-[#1c1208]/90 via-[#1c1208]/55 via-45% to-transparent to-75%" aria-hidden />
        <div className="film-copy relative h-full max-w-7xl mx-auto px-4 sm:px-6 flex items-end pb-16 text-white">
          <div className="grid w-full gap-8 md:grid-cols-2 md:items-end">
            <div className="max-w-md">
              <p className="serif-display text-[clamp(4.5rem,9vw,8rem)] leading-[0.85]">6 s</p>
              <p className="mt-4 text-[1.0625rem] leading-relaxed text-white/90">
                The average first look a recruiter gives a resume before deciding.
              </p>
              <p className="mt-2 text-[0.8125rem] text-white/65">TheLadders eye-tracking study, 2012</p>
            </div>
            <div className="md:justify-self-end w-full max-w-md rounded-[12px] bg-[#1c1208]/55 border border-white/15 p-5 sm:p-6">
              <div className="flex items-center justify-between text-[0.8125rem]">
                <span className="font-semibold">A sample read, not a real candidate</span>
                <span className="text-white/60">Illustrative</span>
              </div>
              <ul className="mt-4 space-y-3.5">
                {SAMPLE.breakdown.map((b) => (
                  <li key={b.key}>
                    <div className="flex items-baseline justify-between text-[0.875rem]">
                      <span>{b.label}</span>
                      <span className="font-semibold">{b.score}</span>
                    </div>
                    <div className="mt-1.5 h-1 rounded-full bg-white/15">
                      <div className={`h-full rounded-full ${b.score < 50 ? "bg-danger-on-desk" : "bg-highlight"}`} style={{ width: `${b.score}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
