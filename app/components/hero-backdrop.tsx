import Image from "next/image";

// Crosshair on the summit, as a fraction of the image (1692 × 930).
const TARGET_X = 0.612;
const TARGET_Y = 0.392;
const RATIO = 1692 / 930;

/**
 * Hero background: the dot-matrix range with its targeted summit. The image box is sized like
 * `object-fit: cover`, but positioned so the summit sits at 72% of the width, 55% on phones (clamped so no edge
 * shows) and anchored to the bottom; the live reading is drawn on the summit in image coordinates.
 */
export function HeroBackdrop({ temperature }: { temperature: number | null }) {
  // Cover the box, but on tall (phone) boxes cap at 2x the width so the range stays readable.
  const width = `max(100cqw, min(${RATIO * 100}cqh, 200cqw))`;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden [--tx:55cqw] [container-type:size] md:[--tx:72cqw]">
      <div
        className="absolute bottom-0"
        style={{
          width,
          aspectRatio: `${RATIO}`,
          left: `clamp(calc(100cqw - ${width}), calc(var(--tx) - ${TARGET_X} * ${width}), 0px)`,
        }}
      >
        <Image src="/hero-glow.webp" alt="" fill priority sizes="100vw" className="object-cover" />
        <div className="absolute" style={{ left: `${TARGET_X * 100}%`, top: `${TARGET_Y * 100}%` }}>
          <span className="absolute -left-6 -top-6 size-12 animate-ping rounded-full border border-signal/60 [animation-duration:2.4s]" />
          <span className="absolute left-10 -top-9 whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.14em] text-signal">
            [London · temp]
          </span>
          <span className="absolute left-10 -top-4 whitespace-nowrap font-pixel-round text-2xl text-foreground">
            {temperature === null ? "—" : `${temperature.toFixed(1)} °C`}
          </span>
        </div>
      </div>
    </div>
  );
}
