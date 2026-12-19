import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * A small spreadsheet look for editable tables: grid lines, row numbers, cells you type straight into.
 * Keyboard: Enter saves a cell and moves down, Esc undoes the typing, ↑ / ↓ move between rows in the same column.
 */

export function Sheet({ label, columns, children, footer }: { label: string; columns: Array<{ label: ReactNode; className?: string }>; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="surface overflow-x-auto p-0">
      <table aria-label={label} className="w-full min-w-[44rem] border-collapse text-sm">
        <thead>
          <tr className="bg-muted/60">
            <th scope="col" className="w-10 border-b border-r px-2 py-2 text-center text-xs font-medium text-muted-foreground">
              #
            </th>
            {columns.map((c, i) => (
              <th key={i} scope="col" className={cn("border-b border-r px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground last:border-r-0", c.className)}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
        {footer ? <tfoot>{footer}</tfoot> : null}
      </table>
    </div>
  );
}

export function SheetRow({ n, children, muted, className }: { n: ReactNode; children: ReactNode; muted?: boolean; className?: string }) {
  return (
    <tr className={cn("group border-b last:border-b-0", muted ? "bg-muted/30" : "hover:bg-accent/30", className)}>
      <td className="w-10 border-r bg-muted/40 px-2 text-center text-xs tabular-nums text-muted-foreground">{n}</td>
      {children}
    </tr>
  );
}

export function SheetCell({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cn("h-10 border-r p-0 align-middle last:border-r-0", className)}>{children}</td>;
}

/** Moves focus to the same column in the row above or below. */
function moveFocus(from: HTMLElement, delta: number) {
  const col = from.dataset["col"];
  const row = Number(from.dataset["row"]);
  const sheet = from.closest("table");
  if (!col || Number.isNaN(row) || !sheet) return;
  const next = sheet.querySelector<HTMLElement>(`[data-col="${col}"][data-row="${row + delta}"]`);
  next?.focus();
}

const cellBox =
  "h-10 w-full min-w-0 bg-transparent px-2.5 outline-none transition-shadow placeholder:text-muted-foreground/70 focus:bg-background focus:ring-2 focus:ring-inset focus:ring-ring disabled:opacity-60";

/** A text cell. Calls onCommit when the value changed and the user pressed Enter or left the cell. */
export function CellInput({
  value,
  onCommit,
  col,
  row,
  placeholder,
  label,
  maxLength,
  clearOnCommit,
  onPasteLines,
  disabled,
}: {
  value: string;
  onCommit: (v: string) => Promise<boolean> | boolean | void;
  col: string;
  row: number;
  placeholder?: string;
  label: string;
  maxLength?: number;
  /** For the "new row": empty the cell after a successful save. */
  clearOnCommit?: boolean;
  /** Pasting several lines (e.g. a column copied from Excel) hands every line over at once. */
  onPasteLines?: (lines: string[]) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const saving = useRef(false);
  useEffect(() => setDraft(value), [value]);

  const commit = async () => {
    if (saving.current) return;
    const v = draft.trim();
    if (v === value.trim()) {
      setDraft(value);
      return;
    }
    saving.current = true;
    const ok = await onCommit(v);
    saving.current = false;
    if (ok === false) setDraft(value);
    else if (clearOnCommit) setDraft("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const el = e.currentTarget;
      void commit().then(() => {
        if (!clearOnCommit) moveFocus(el, 1);
      });
    } else if (e.key === "Escape") {
      setDraft(value);
      e.currentTarget.blur();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      moveFocus(e.currentTarget, 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveFocus(e.currentTarget, -1);
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    if (!onPasteLines) return;
    const lines = e.clipboardData
      .getData("text")
      .split(/\r?\n/)
      .map((l) => l.split("\t")[0]?.trim() ?? "")
      .filter(Boolean);
    if (lines.length > 1) {
      e.preventDefault();
      onPasteLines(lines);
    }
  };

  return (
    <input
      aria-label={label}
      data-col={col}
      data-row={row}
      className={cellBox}
      value={draft}
      placeholder={placeholder}
      maxLength={maxLength}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
    />
  );
}

/** A drop-down cell. Saves as soon as a value is picked. */
export function CellSelect({
  value,
  onChange,
  options,
  col,
  row,
  label,
  placeholder,
  disabled,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string; disabled?: boolean }>;
  col: string;
  row: number;
  label: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      data-col={col}
      data-row={row}
      className={cn(cellBox, "cursor-pointer pr-6", !value && "text-muted-foreground", className)}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          moveFocus(e.currentTarget, 1);
        }
      }}
    >
      {placeholder !== undefined ? (
        <option value="" disabled>
          {placeholder}
        </option>
      ) : null}
      {options.map((o) => (
        <option key={o.value} value={o.value} disabled={o.disabled}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** A yes/no cell. */
export function CellCheck({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className="flex h-10 cursor-pointer items-center justify-center">
      <input type="checkbox" aria-label={label} className="size-4 cursor-pointer accent-primary" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
