import { Check, ChevronsUpDown, Copy, RefreshCw, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { inviteUrl } from "@/lib/format";
import type { Family, Role } from "@/lib/types";
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg viewBox="0 0 64 64" className="size-7 shrink-0" aria-hidden="true">
        <rect width="64" height="64" rx="14" className="fill-primary" />
        <path d="M14 30c0-10 8-18 18-18s18 8 18 18M16 30v20M48 30v20" fill="none" strokeWidth="4" strokeLinecap="round" className="stroke-highlight" />
        <circle cx="32" cy="38" r="6" className="fill-primary-foreground" />
        <circle cx="32" cy="27" r="2.2" className="fill-highlight" />
        <circle cx="32" cy="49" r="2.2" className="fill-highlight" />
        <circle cx="21" cy="38" r="2.2" className="fill-highlight" />
        <circle cx="43" cy="38" r="2.2" className="fill-highlight" />
      </svg>
      <span className="heading text-xl">Mandap</span>
    </span>
  );
}

export function Field({
  id,
  label,
  error,
  hint,
  children,
  className,
}: {
  id: string;
  label: ReactNode;
  error?: string | undefined;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function FormError({ message }: { message?: string | undefined }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-foreground">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
      <span>{message}</span>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  text?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("surface flex flex-col items-center gap-3 border-dashed px-6 py-12 text-center", className)}>
      {Icon ? (
        <span className="grid size-12 place-items-center rounded-full bg-secondary text-secondary-foreground">
          <Icon className="size-5" />
        </span>
      ) : null}
      <h2 className="heading text-2xl">{title}</h2>
      {text ? <p className="max-w-md text-sm text-muted-foreground">{text}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="surface flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-danger-soft text-destructive">
        <TriangleAlert className="size-5" />
      </span>
      <h2 className="heading text-2xl">Something went wrong</h2>
      <p className="max-w-md text-sm text-muted-foreground">{message}</p>
      {onRetry ? (
        <Button variant="outline" onClick={onRetry}>
          <RefreshCw /> Retry
        </Button>
      ) : null}
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-9 w-56" />
      <div className="grid gap-3 sm:grid-cols-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-14" />
      ))}
    </div>
  );
}

type Tone = "primary" | "success" | "warning" | "danger" | "muted" | "highlight";

const TONES: Record<Tone, string> = {
  primary: "bg-primary text-primary-foreground",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-destructive",
  muted: "bg-muted text-muted-foreground",
  highlight: "bg-highlight text-highlight-foreground",
};

export function Pill({ tone = "muted", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", TONES[tone], className)}>
      {children}
    </span>
  );
}

const ROLE_LABEL: Record<Role, string> = { organiser: "Organiser", head: "Family head", member: "Member" };

export function RoleBadge({ role }: { role: Role }) {
  return <Pill tone={role === "organiser" ? "primary" : role === "head" ? "highlight" : "muted"}>{ROLE_LABEL[role]}</Pill>;
}

export function SideLabel({ side }: { side: Family["side"] }) {
  return <span>{side === "bride" ? "Bride's side" : side === "groom" ? "Groom's side" : "Not set"}</span>;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="heading text-2xl">{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className={destructive ? buttonVariants({ variant: "destructive" }) : undefined}
            onClick={onConfirm}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-2.9-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.200Zm4.600-6.200c-.3-.1-1.500-.700-1.700-.800-.200-.100-.400-.100-.600.100l-.800 1c-.100.200-.300.200-.500.100-1.400-.700-2.500-1.700-3.300-3-.200-.400.200-.400.700-1.400.100-.100 0-.300 0-.400l-.800-1.900c-.200-.500-.400-.400-.600-.400h-.500c-.300 0-.500.100-.700.300-.600.600-.900 1.400-.900 2.200.100 1 .500 1.900 1.100 2.700 1.100 1.700 2.600 3 4.400 3.900 1.600.700 2.300.800 3.100.600.700-.200 1.300-.600 1.700-1.200.200-.400.300-.800.200-1.200-.100-.200-.300-.200-.500-.300Z" />
    </svg>
  );
}

export async function copyInvite(code: string) {
  try {
    await navigator.clipboard.writeText(inviteUrl(code));
    toast.success("Link copied");
  } catch {
    toast.error("Could not copy. Select the link and copy it yourself.");
  }
}

export function whatsappHref(code: string, familyName: string, marriageTitle: string): string {
  const text = `Namaste! Please join the ${familyName} family for ${marriageTitle}'s wedding and tell us who is coming: ${inviteUrl(code)}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function InviteActions({
  code,
  familyName,
  marriageTitle,
  compact,
}: {
  code: string;
  familyName: string;
  marriageTitle: string;
  compact?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size={compact ? "sm" : "default"} onClick={() => void copyInvite(code)}>
        <Copy /> Copy link
      </Button>
      <Button asChild variant="outline" size={compact ? "sm" : "default"}>
        <a href={whatsappHref(code, familyName, marriageTitle)} target="_blank" rel="noreferrer">
          <WhatsAppIcon /> Share on WhatsApp
        </a>
      </Button>
    </div>
  );
}

export function FamilyCombobox({
  id,
  families,
  value,
  onChange,
  exclude,
  placeholder = "Choose a family",
  invalid,
}: {
  id: string;
  families: Family[];
  value: string;
  onChange: (familyId: string) => void;
  exclude?: string;
  placeholder?: string;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = families.find((f) => f.familyId === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid ? true : undefined}
          className={cn("w-full justify-between font-normal", !selected && "text-muted-foreground", invalid && "border-destructive")}
        >
          <span className="truncate">{selected ? `${selected.name} family` : placeholder}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command>
          <CommandInput placeholder="Search families…" />
          <CommandList>
            <CommandEmpty>No family found.</CommandEmpty>
            <CommandGroup>
              {families
                .filter((f) => f.familyId !== exclude)
                .map((f) => (
                  <CommandItem
                    key={f.familyId}
                    value={f.name}
                    onSelect={() => {
                      onChange(f.familyId);
                      setOpen(false);
                    }}
                  >
                    <Check className={cn("size-4", f.familyId === value ? "opacity-100" : "opacity-0")} />
                    {f.name} family
                  </CommandItem>
                ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
