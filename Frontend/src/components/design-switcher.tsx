import { Link } from "@tanstack/react-router";
import { Check, Palette } from "lucide-react";
import { useState } from "react";

import { useDesign } from "@/components/design";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DESIGNS } from "@/lib/designs";
import { cn } from "@/lib/utils";

/** Floating control for comparing the designs on any page. */
export function DesignSwitcher() {
  const { design, setDesign } = useDesign();
  const [open, setOpen] = useState(false);
  const current = DESIGNS.find((d) => d.id === design);

  return (
    <div className="fixed bottom-4 left-4 z-40" data-print-hide>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button className="shadow-pop h-11 rounded-full px-4" aria-label="Choose a design">
            <Palette />
            <span className="hidden sm:inline">Design:</span> {current?.name}
          </Button>
        </PopoverTrigger>
        <PopoverContent side="top" align="start" className="w-[min(22rem,calc(100vw-2rem))] p-4">
          <p className="eyebrow">Compare designs</p>
          <div className="mt-2 grid gap-2">
            {DESIGNS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDesign(d.id)}
                aria-pressed={d.id === design}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-md border p-2.5 text-left transition-colors hover:bg-accent",
                  d.id === design && "border-primary bg-accent",
                )}
              >
                <span className="flex shrink-0 overflow-hidden rounded-full border">
                  {d.swatches.map((c) => (
                    <span key={c} className="h-7 w-3.5" style={{ backgroundColor: c }} />
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{d.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{d.tagline}</span>
                </span>
                {d.id === design ? <Check className="size-4 shrink-0 text-primary" /> : null}
              </button>
            ))}
          </div>


          <div className="mt-4 flex items-center justify-between gap-2 border-t pt-3">
            <Button asChild variant="link" size="sm" className="px-0">
              <Link to="/designs" onClick={() => setOpen(false)}>
                See all designs side by side
              </Link>
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
