const TEXT = "A recruiter gives your resume six seconds. Most students never find out what happened in them.";
const WORDS = TEXT.split(" ");
const HI = new Set([3, 4, 5, 6]); // "your resume six seconds."

// Gem's giant serif statement, lit word by word as you scroll through it (.statement in globals.css).
export function Statement() {
  return (
    <section className="statement landing relative h-[170vh]">
      <div className="sticky top-0 h-[100svh] flex items-center">
        <p className="max-w-6xl mx-auto px-4 sm:px-6 serif-display text-[clamp(2.5rem,6.6vw,6.25rem)] leading-[1]">
          {WORDS.map((w, i) => (
            <span
              key={i}
              className={`statement-word ${HI.has(i) ? "text-ink" : "text-ink-secondary"}`}
              style={{ "--from": `${(i / WORDS.length) * 100}%`, "--to": `${((i + 1) / WORDS.length) * 100}%` } as React.CSSProperties}
            >
              {HI.has(i) ? <span className="mark-hl">{w}</span> : w}{" "}
            </span>
          ))}
        </p>
      </div>
    </section>
  );
}
