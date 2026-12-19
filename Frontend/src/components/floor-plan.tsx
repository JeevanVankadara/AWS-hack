import { Maximize, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { famColor } from "@/lib/format";
import { HALL, TABLES, WARMTH_LABELS, seatCode, seatPosition, type HallTable } from "@/lib/hall";
import { cn } from "@/lib/utils";

export interface Occupant {
  personId: string;
  name: string;
  familyId: string;
  familyName: string;
  colorIndex: number;
  elder: boolean;
  wheelchair: boolean;
  table: string;
  seat: number;
  moved?: boolean;
}

interface View {
  k: number;
  x: number;
  y: number;
}

const HOME: View = { k: 1, x: 0, y: 0 };
const MIN_ZOOM = 0.7;
const MAX_ZOOM = 6;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

interface Tip {
  x: number;
  y: number;
  title: string;
  lines: string[];
}

export interface FloorPlanProps {
  occupants: Occupant[];
  selectedTable?: string | null;
  onSelectTable?: (id: string) => void;
  showWarmth?: boolean;
  highlightFamily?: string | null;
  /** When set, every other table is dimmed. */
  focusTables?: Set<string> | null;
  /** Highlight people who moved since the last approved plan. */
  compare?: boolean;
  /** Simplified plan: no seats, only these tables stand out. */
  simple?: { primary: string | null; others: string[] };
  interactive?: boolean;
  className?: string | undefined;
}

export function FloorPlan({
  occupants,
  selectedTable,
  onSelectTable,
  showWarmth = false,
  highlightFamily = null,
  focusTables = null,
  compare = false,
  simple,
  interactive = true,
  className,
}: FloorPlanProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState<View>(HOME);
  const viewRef = useRef(view);
  viewRef.current = view;
  const [tip, setTip] = useState<Tip | null>(null);
  const dragged = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number } | null>(null);

  const byTable = useMemo(() => {
    const map = new Map<string, Map<number, { occ: Occupant; second: boolean }>>();
    for (const o of occupants) {
      const seats = map.get(o.table) ?? new Map<number, { occ: Occupant; second: boolean }>();
      seats.set(o.seat, { occ: o, second: false });
      if (o.wheelchair) seats.set(o.seat + 1, { occ: o, second: true });
      map.set(o.table, seats);
    }
    return map;
  }, [occupants]);

  const toSvg = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return { x: HALL.width / 2, y: HALL.height / 2, scale: 1 };
    const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: pt.x, y: pt.y, scale: ctm.a };
  }, []);

  const zoomAt = useCallback((px: number, py: number, next: number) => {
    setView((v) => {
      const k = clamp(next, MIN_ZOOM, MAX_ZOOM);
      const r = k / v.k;
      return { k, x: px - (px - v.x) * r, y: py - (py - v.y) * r };
    });
  }, []);

  // React registers wheel listeners as passive, so the page would scroll behind the plan.
  useEffect(() => {
    const el = boxRef.current;
    if (!el || !interactive) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      const p = toSvg(e.clientX, e.clientY);
      zoomAt(p.x, p.y, viewRef.current.k * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [interactive, toSvg, zoomAt]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (!interactive) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragged.current = false;
    setTip(null);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      if (a && b) pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !interactive) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    const a = pts[0];
    const b = pts[1];
    if (a && b && pinch.current) {
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = toSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
      zoomAt(mid.x, mid.y, viewRef.current.k * (dist / pinch.current.dist));
      pinch.current = { dist };
      dragged.current = true;
      return;
    }
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) dragged.current = true;
    const scale = toSvg(0, 0).scale || 1;
    setView((v) => ({ ...v, x: v.x + dx / scale, y: v.y + dy / scale }));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  const showTip = (e: React.PointerEvent, title: string, lines: string[]) => {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box || pointers.current.size > 0) return;
    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, title, lines });
  };

  const select = (id: string) => {
    if (dragged.current) return;
    onSelectTable?.(id);
  };

  const renderTable = (t: HallTable) => {
    const seats = byTable.get(t.id);
    const used = seats?.size ?? 0;
    const hasFamily = highlightFamily
      ? [...(seats?.values() ?? [])].some((s) => s.occ.familyId === highlightFamily)
      : true;
    const isPrimary = simple?.primary === t.id;
    const isOther = simple?.others.includes(t.id) ?? false;
    const dim =
      (highlightFamily !== null && !hasFamily) ||
      (focusTables !== null && !focusTables.has(t.id)) ||
      (simple !== undefined && !isPrimary && !isOther);
    const selected = selectedTable === t.id;
    const warmFill = showWarmth ? `var(--warm-${t.warmth})` : undefined;
    const shapeClass = cn(
      "transition-colors",
      isPrimary ? "fill-primary stroke-primary" : isOther ? "fill-highlight stroke-highlight" : "fill-card stroke-foreground/45",
      onSelectTable && "group-hover:stroke-primary",
    );
    const textClass = isPrimary ? "fill-primary-foreground" : isOther ? "fill-highlight-foreground" : "fill-foreground";
    const textStyle = warmFill && !isPrimary && !isOther ? { fill: "var(--warm-ink)" } : undefined;

    return (
      <g
        key={t.id}
        className={cn("group outline-hidden", onSelectTable && "cursor-pointer")}
        opacity={dim ? 0.22 : 1}
        role={onSelectTable ? "button" : undefined}
        tabIndex={onSelectTable ? 0 : undefined}
        aria-label={onSelectTable ? `Table ${t.id}, ${used} of 10 seats filled` : undefined}
        aria-pressed={onSelectTable ? selected : undefined}
        onClick={() => select(t.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelectTable?.(t.id);
          }
        }}
      >
        {selected ? (
          t.shape === "round" ? (
            <circle cx={t.x} cy={t.y} r={50} className="fill-primary/10 stroke-primary" strokeWidth={2} strokeDasharray="5 4" />
          ) : (
            <rect x={t.x - 62} y={t.y - 40} width={124} height={80} rx={12} className="fill-primary/10 stroke-primary" strokeWidth={2} strokeDasharray="5 4" />
          )
        ) : null}
        {t.shape === "round" ? (
          <circle cx={t.x} cy={t.y} r={25} strokeWidth={1.5} className={shapeClass} style={warmFill && !isPrimary && !isOther ? { fill: warmFill } : undefined} />
        ) : (
          <rect x={t.x - 50} y={t.y - 15} width={100} height={30} rx={5} strokeWidth={1.5} className={shapeClass} style={warmFill && !isPrimary && !isOther ? { fill: warmFill } : undefined} />
        )}
        <text x={t.x} y={simple ? t.y + 4 : t.y - 1} textAnchor="middle" fontSize={11} fontWeight={700} className={textClass} style={textStyle}>
          {t.id}
        </text>
        {simple ? null : (
          <text x={t.x} y={t.y + 10} textAnchor="middle" fontSize={8.5} className={textClass} style={textStyle} opacity={0.75}>
            {used}/10
          </text>
        )}
        {simple
          ? null
          : Array.from({ length: HALL.seatsPerTable }, (_, i) => {
              const seat = i + 1;
              const pos = seatPosition(t, seat);
              const entry = seats?.get(seat);
              if (!entry) {
                return <circle key={seat} cx={pos.x} cy={pos.y} r={6} strokeWidth={1.2} className="fill-floor stroke-foreground/35" />;
              }
              const { occ, second } = entry;
              const color = famColor(occ.colorIndex);
              const faded = highlightFamily !== null && occ.familyId !== highlightFamily;
              const next = occ.wheelchair && !second ? seatPosition(t, seat + 1) : null;
              return (
                <g
                  key={seat}
                  opacity={faded || (compare && !occ.moved) ? 0.3 : 1}
                  onPointerEnter={(e) =>
                    showTip(e, occ.name, [
                      `${occ.familyName} family`,
                      seatCode(t.id, occ.seat) + (occ.wheelchair ? " (2 spaces)" : ""),
                      ...(occ.elder ? ["Elder"] : []),
                      ...(occ.wheelchair ? ["Wheelchair user"] : []),
                      ...(compare && occ.moved ? ["Moved in this draft"] : []),
                    ])
                  }
                  onPointerLeave={() => setTip(null)}
                >
                  {next ? <line x1={pos.x} y1={pos.y} x2={next.x} y2={next.y} strokeWidth={8} strokeLinecap="round" style={{ stroke: color }} /> : null}
                  {compare && occ.moved ? (
                    <circle cx={pos.x} cy={pos.y} r={10} fill="none" strokeWidth={2} className="stroke-highlight" style={{ animation: "seat-pulse 1.4s ease-in-out infinite" }} />
                  ) : null}
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={6.5}
                    strokeWidth={occ.colorIndex >= 12 ? 2 : 1}
                    className={occ.colorIndex >= 12 ? "stroke-foreground" : "stroke-card"}
                    style={{ fill: color }}
                  />
                  {(occ.elder || occ.wheelchair) && !second ? (
                    <text x={pos.x} y={pos.y + 2.8} textAnchor="middle" fontSize={8} fontWeight={800} fill="white" style={{ pointerEvents: "none" }}>
                      {occ.wheelchair ? "W" : "E"}
                    </text>
                  ) : null}
                </g>
              );
            })}
      </g>
    );
  };

  return (
    <div
      ref={boxRef}
      className={cn("relative overflow-hidden select-none", interactive && "touch-none", className)}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${HALL.width} ${HALL.height}`}
        className={cn("block size-full", interactive && "cursor-grab active:cursor-grabbing")}
        role="img"
        aria-label="Floor plan of the banquet hall: stage at the top, windows on both sides, three doors at the bottom, 40 tables"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerUp}
      >
        <defs>
          <linearGradient id="breeze-left" x1="0" x2="1">
            <stop offset="0" stopColor="var(--warm-0)" stopOpacity="0.75" />
            <stop offset="1" stopColor="var(--warm-0)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="breeze-right" x1="1" x2="0">
            <stop offset="0" stopColor="var(--warm-0)" stopOpacity="0.75" />
            <stop offset="1" stopColor="var(--warm-0)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          <rect x={18} y={8} width={964} height={784} rx={10} strokeWidth={2} className="fill-floor stroke-foreground/50" />
          {showWarmth ? (
            <>
              <rect x={19} y={9} width={330} height={782} fill="url(#breeze-left)" />
              <rect x={651} y={9} width={330} height={782} fill="url(#breeze-right)" />
            </>
          ) : null}
          {/* window walls */}
          {[18, 982].map((x) => (
            <line key={x} x1={x} y1={90} x2={x} y2={760} strokeWidth={7} strokeDasharray="34 10" className="stroke-window" />
          ))}
          <text transform="translate(40 425) rotate(-90)" textAnchor="middle" fontSize={11} letterSpacing={3} className="fill-window" fontWeight={600}>
            WINDOWS · OPEN BREEZE
          </text>
          <text transform="translate(960 425) rotate(90)" textAnchor="middle" fontSize={11} letterSpacing={3} className="fill-window" fontWeight={600}>
            WINDOWS · OPEN BREEZE
          </text>
          {/* stage */}
          <rect x={HALL.stage.x} y={HALL.stage.y} width={HALL.stage.w} height={HALL.stage.h} rx={6} className="fill-primary" />
          <text x={500} y={HALL.stage.y + 36} textAnchor="middle" fontSize={18} letterSpacing={8} fontWeight={700} className="fill-primary-foreground">
            STAGE
          </text>
          {/* doors */}
          {HALL.doors.map((d) => (
            <g key={d.id}>
              <rect x={d.x - 46} y={785} width={92} height={14} rx={3} strokeWidth={2} className="fill-highlight stroke-foreground/60" />
              <text x={d.x} y={776} textAnchor="middle" fontSize={11} fontWeight={600} className="fill-muted-foreground">
                {d.label.replace(/^./, (c) => c.toUpperCase())}
              </text>
            </g>
          ))}
          {/* row letters */}
          {TABLES.filter((t) => t.col === 0).map((t) => (
            <text key={t.row} x={62} y={t.y + 4} textAnchor="middle" fontSize={12} fontWeight={700} className="fill-muted-foreground">
              {t.row}
            </text>
          ))}
          {TABLES.map(renderTable)}
        </g>
      </svg>

      {interactive ? (
        <div className="absolute right-3 top-3 flex flex-col gap-1.5" data-print-hide>
          <Button size="icon-sm" variant="outline" aria-label="Zoom in" onClick={() => zoomAt(500, 400, view.k * 1.35)}>
            <Plus />
          </Button>
          <Button size="icon-sm" variant="outline" aria-label="Zoom out" onClick={() => zoomAt(500, 400, view.k / 1.35)}>
            <Minus />
          </Button>
          <Button size="icon-sm" variant="outline" aria-label="Fit to screen" title="Fit to screen" onClick={() => setView(HOME)}>
            <Maximize />
          </Button>
        </div>
      ) : null}

      {tip ? (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 max-w-56 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-pop"
          style={{ left: Math.min(tip.x + 14, (boxRef.current?.clientWidth ?? 300) - 190), top: tip.y + 14 }}
        >
          <p className="font-semibold">{tip.title}</p>
          {tip.lines.map((l) => (
            <p key={l} className="text-muted-foreground">
              {l}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function FloorLegend({ showWarmth }: { showWarmth: boolean }) {
  const item = "inline-flex items-center gap-1.5";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
      <span className={item}>
        <span className="h-3 w-6 rounded-sm bg-primary" /> Stage
      </span>
      <span className={item}>
        <span className="h-3 w-6 border-y-[3px] border-dashed border-window" /> Window walls
      </span>
      <span className={item}>
        <span className="h-2.5 w-6 rounded-sm border border-foreground/60 bg-highlight" /> Doors
      </span>
      <span className={item}>
        <span className="size-3 rounded-full border border-foreground/40" /> Empty seat
      </span>
      <span className={item}>
        <span className="grid size-3.5 place-items-center rounded-full bg-foreground text-[8px] font-extrabold text-background">E</span> Elder
      </span>
      <span className={item}>
        <span className="grid h-3.5 w-7 place-items-start rounded-full bg-foreground pl-1 text-[8px] font-extrabold leading-[14px] text-background">W</span>
        Wheelchair (2 spaces)
      </span>
      {showWarmth ? (
        <span className={item}>
          {WARMTH_LABELS.map((label, i) => (
            <span key={label} title={`${i} · ${label}`} className="size-3.5 border border-foreground/20" style={{ backgroundColor: `var(--warm-${i})` }} />
          ))}
          Warmth 0 (cold) to 4 (warm)
        </span>
      ) : null}
    </div>
  );
}

/** A filled-in sample hall for marketing pages; not connected to real data. */
export function HallPreview({ className }: { className?: string }) {
  const occupants = useMemo(() => {
    const out: Occupant[] = [];
    TABLES.forEach((t, ti) => {
      const fill = 5 + ((ti * 7) % 6);
      for (let s = 1; s <= fill; s++) {
        const wheel = ti % 11 === 5 && s === 1;
        if (ti % 11 === 5 && s === 2) continue;
        out.push({
          personId: `${t.id}-${s}`,
          name: "Guest",
          familyId: `fam-${ti}-${s > 5 ? 1 : 0}`,
          familyName: "Sample",
          colorIndex: (ti * 5 + (s > 5 ? 3 : 0)) % 12,
          elder: t.warmth >= 3 && s === 3 && ti % 2 === 0,
          wheelchair: wheel,
          table: t.id,
          seat: s,
        });
      }
    });
    return out;
  }, []);
  return <FloorPlan occupants={occupants} interactive={false} className={className} />;
}
