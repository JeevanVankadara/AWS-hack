import { useEffect, useState } from "react";

import { CoupleArt } from "@/components/couple-art";
import { cn } from "@/lib/utils";

/** Book spread when open: two 340px pages side by side. */
const SPREAD_W = 680;
const SPREAD_H = 460;

function fitScale() {
  if (typeof window === "undefined") return 1;
  return Math.min(
    1,
    (window.innerWidth - 24) / (SPREAD_W + 20),
    (window.innerHeight - 110) / (SPREAD_H + 20),
  );
}

function Kalasam() {
  return (
    <svg viewBox="0 0 80 90" width="88" height="99" aria-hidden="true">
      <path
        d="M18 22 L8 8 M28 18 L24 2 M40 16 L40 0 M52 18 L56 2 M62 22 L72 8"
        stroke="#6FA84F"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <circle cx="40" cy="22" r="12" fill="#B98522" />
      <rect x="26" y="32" width="28" height="8" rx="3" fill="var(--highlight)" />
      <path
        d="M14 62 C14 44 26 38 40 38 C54 38 66 44 66 62 C66 78 54 86 40 86 C26 86 14 78 14 62 Z"
        fill="var(--highlight)"
      />
      <path d="M18 58 H62" stroke="var(--primary)" strokeWidth="3" />
      <circle cx="40" cy="68" r="5" fill="var(--primary)" />
    </svg>
  );
}

/**
 * Full-screen wedding-card intro shown when a marriage opens: a శుభలేఖ card opens like a book
 * and the couple pops up. `leaving` plays the exit (zoom + fade) while the page fades in below.
 */
export function PatrikaIntro({
  bride,
  groom,
  date,
  leaving,
  onSkip,
}: {
  bride: string;
  groom: string;
  date: string;
  leaving: boolean;
  onSkip: () => void;
}) {
  const [scale, setScale] = useState(fitScale);

  useEffect(() => {
    const onResize = () => setScale(fitScale());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onSkip();
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onSkip]);

  const gold = "var(--highlight)";
  const maroon = "var(--primary)";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Wedding invitation of ${bride} and ${groom}`}
      className={cn(
        "patrika-overlay fixed inset-0 z-[100] grid place-items-center overflow-hidden",
        leaving && "patrika-leaving",
      )}
      data-print-hide
    >
      <div
        style={{
          width: SPREAD_W,
          height: SPREAD_H,
          transform: `scale(${scale})`,
          perspective: 1800,
        }}
        className="relative"
      >
        <div
          className="patrika-book absolute top-0 h-full"
          style={{ left: SPREAD_W / 2, width: SPREAD_W / 2, transformStyle: "preserve-3d" }}
        >
          {/* right page with the pop-up */}
          <div
            className="absolute inset-0 rounded-md"
            style={{
              background: "var(--card)",
              border: `2px solid ${gold}`,
              boxShadow: `inset 0 0 0 8px var(--card), inset 0 0 0 9px ${gold}, 0 30px 60px rgb(30 6 9 / 45%)`,
              perspective: 900,
            }}
          >
            <div
              className="patrika-pop-a absolute"
              style={{
                left: 40,
                top: 36,
                width: 260,
                height: 334,
                borderRadius: "130px 130px 10px 10px",
                background: maroon,
                border: `5px solid ${gold}`,
                boxSizing: "border-box",
              }}
            >
              <div
                className="absolute"
                style={{
                  inset: 12,
                  borderRadius: "118px 118px 6px 6px",
                  background: "radial-gradient(ellipse at 50% 35%, #FFFDF6, #F3E7CF)",
                }}
              />
            </div>
            <div
              className="patrika-pop-b absolute"
              style={{ left: 70, top: 100, width: 200, height: 267 }}
            >
              <CoupleArt className="size-full" />
            </div>
            <div
              className="patrika-pop-c absolute"
              style={{ left: 22, top: 346, width: 296, height: 40 }}
            >
              <div
                className="absolute bottom-0 left-0"
                style={{
                  width: 46,
                  height: 40,
                  borderRadius: "0 100% 0 100%",
                  background: "#4E8A3A",
                }}
              />
              <div
                className="absolute right-0 bottom-0"
                style={{
                  width: 46,
                  height: 40,
                  borderRadius: "100% 0 100% 0",
                  background: "#4E8A3A",
                }}
              />
              <div
                className="absolute"
                style={{
                  left: 30,
                  right: 30,
                  bottom: 4,
                  height: 22,
                  background:
                    "radial-gradient(circle, #F08A1C 10px, transparent 11px) 0 0 / 22px 22px repeat-x",
                }}
              />
            </div>
            <p
              className="patrika-up absolute inset-x-0 text-center text-xs font-semibold tracking-[0.16em] uppercase"
              style={{ top: 404, color: maroon }}
            >
              Your seat is waiting
            </p>
          </div>

          {/* cover: front is the closed card, back becomes the left page */}
          <div
            className="patrika-cover absolute inset-0"
            style={{
              transformOrigin: "0 50%",
              transform: "rotateY(-178deg)",
              transformStyle: "preserve-3d",
            }}
          >
            <div
              className="patrika-face flex flex-col items-center justify-center gap-3.5"
              style={{
                background: maroon,
                border: `2px solid ${gold}`,
                boxShadow: `inset 0 0 0 10px ${maroon}, inset 0 0 0 12px ${gold}`,
              }}
            >
              <Kalasam />
              <p className="font-telugu text-[44px] font-semibold" style={{ color: gold }}>
                శుభలేఖ
              </p>
              <p
                className="text-xs font-semibold tracking-[0.2em] uppercase"
                style={{ color: "var(--primary-foreground)" }}
              >
                Shubha Lekha
              </p>
            </div>
            <div
              className="patrika-face flex flex-col items-center justify-center gap-2 p-8 text-center"
              style={{
                transform: "rotateY(180deg)",
                background: "var(--card)",
                border: `2px solid ${gold}`,
                boxShadow: `inset 0 0 0 8px var(--card), inset 0 0 0 9px ${gold}`,
              }}
            >
              <p className="font-telugu text-base" style={{ color: maroon }}>
                శుభ వివాహం
              </p>
              <div className="mt-1.5 mb-2.5 h-0.5 w-15" style={{ background: gold }} />
              <p
                className="font-display text-4xl leading-tight font-semibold tracking-tight break-words"
                style={{ color: maroon }}
              >
                {bride}
              </p>
              <p className="font-display text-2xl font-medium" style={{ color: "#C98F25" }}>
                &amp;
              </p>
              <p
                className="font-display text-4xl leading-tight font-semibold tracking-tight break-words"
                style={{ color: maroon }}
              >
                {groom}
              </p>
              <div className="mt-2.5 mb-1.5 h-0.5 w-15" style={{ background: gold }} />
              <p className="text-xs font-semibold tracking-[0.16em] uppercase text-muted-foreground">
                {date}
              </p>
            </div>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onSkip}
        className="absolute right-5 bottom-5 h-11 rounded-full border border-white/50 bg-black/20 px-5 text-sm font-medium text-white transition-colors hover:bg-black/35 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
      >
        Skip
      </button>
    </div>
  );
}
