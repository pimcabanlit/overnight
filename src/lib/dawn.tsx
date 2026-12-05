import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

// The share of the morning cleared, which the dawn frame turns into the ground's colour. Only a page
// that read stored decisions sets it (look-and-feel.md, Rule 1); leaving that page sets it back to 0.
const Dawn = createContext<{ share: number; set: (share: number) => void }>({ share: 0, set: () => {} });

export function DawnProvider({ children }: { children: ReactNode }) {
  const [share, set] = useState(0);
  return <Dawn.Provider value={{ share, set }}>{children}</Dawn.Provider>;
}

export const useDawnShare = () => useContext(Dawn).share;

/** Sets the ground for this page from cleared runs out of the morning's total. */
export function useDawn(cleared: number, total: number) {
  const { set } = useContext(Dawn);
  const share = total > 0 ? cleared / total : 0;
  useEffect(() => {
    set(share);
    return () => set(0);
  }, [share, set]);
}
