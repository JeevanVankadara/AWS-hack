import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Family } from "@/lib/types";
import { cn } from "@/lib/utils";

const NONE = "none";

/** Picks a family from a list with a search bar; shows each family's happiness when there is a plan. */
export function FamilySearch({ id, families, value, onChange, happiness }: { id: string; families: Family[]; value: string | null; onChange: (id: string | null) => void; happiness?: Map<string, number> | undefined }) {
  const [open, setOpen] = useState(false);
  const pick = (next: string | null) => {
    onChange(next);
    setOpen(false);
  };
  const check = (on: boolean) => <Check className={cn(!on && "invisible")} />;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} variant="outline" size="sm" role="combobox" aria-expanded={open} className="w-44 justify-between font-normal">
          <span className="truncate">{families.find((f) => f.familyId === value)?.name ?? "No family"}</span>
          <ChevronDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <Command filter={(_id, search, names) => (names?.some((n) => n.toLowerCase().includes(search.trim().toLowerCase())) ? 1 : 0)}>
          <CommandInput placeholder="Search families…" />
          <CommandList>
            <CommandEmpty>No family with that name.</CommandEmpty>
            <CommandItem value={NONE} keywords={["No family"]} onSelect={() => pick(null)}>
              {check(value === null)} No family
            </CommandItem>
            {families.map((f) => (
              <CommandItem key={f.familyId} value={f.familyId} keywords={[f.name]} onSelect={() => pick(f.familyId)}>
                {check(value === f.familyId)}
                <span className="truncate">{f.name}</span>
                {happiness?.has(f.familyId) ? (
                  <span className="ml-auto text-xs text-muted-foreground tabular-nums">{happiness.get(f.familyId)}/100</span>
                ) : null}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
