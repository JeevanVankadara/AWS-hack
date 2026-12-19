import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { DEFAULT_DESIGN, DESIGN_STORAGE_KEY, isDesignId, type DesignId } from "@/lib/designs";
import { initStore } from "@/lib/store";

interface DesignContextValue {
  design: DesignId;
  setDesign: (d: DesignId) => void;
}

const DesignContext = createContext<DesignContextValue>({
  design: DEFAULT_DESIGN,
  setDesign: () => {},
});

export function DesignProvider({ children }: { children: ReactNode }) {
  const [design, setState] = useState<DesignId>(DEFAULT_DESIGN);

  useEffect(() => {
    initStore();
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(DESIGN_STORAGE_KEY);
    } catch {
      saved = null;
    }
    if (isDesignId(saved)) setState(saved);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-design", design);
  }, [design]);

  const setDesign = useCallback((d: DesignId) => {
    setState(d);
    try {
      window.localStorage.setItem(DESIGN_STORAGE_KEY, d);
    } catch {
      // Not saved; the choice still applies until the page is closed.
    }
  }, []);

  const value = useMemo(() => ({ design, setDesign }), [design, setDesign]);
  return <DesignContext.Provider value={value}>{children}</DesignContext.Provider>;
}

export function useDesign(): DesignContextValue {
  return useContext(DesignContext);
}

/** Organiser pages use side navigation in these designs and tabs in the others. */
export function usesSideNav(design: DesignId): boolean {
  return design === "peacock" || design === "monsoon";
}
