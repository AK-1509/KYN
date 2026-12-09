import { create } from "zustand";

export type WorkspaceMode = "live" | "demo";

interface SessionState {
  mode: WorkspaceMode;
  creatorId: string | null;
  sidebarCollapsed: boolean;
  setMode: (m: WorkspaceMode) => void;
  setCreatorId: (id: string | null) => void;
  toggleSidebar: () => void;
}

const read = (k: string) => {
  try {
    return sessionStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string | null) => {
  try {
    if (v === null) sessionStorage.removeItem(k);
    else sessionStorage.setItem(k, v);
  } catch {
    /* storage unavailable */
  }
};

export const useSession = create<SessionState>((set) => ({
  mode: read("kyn-mode") === "demo" ? "demo" : "live",
  creatorId: read("kyn-creator"),
  sidebarCollapsed: (() => {
    try {
      return localStorage.getItem("kyn-sidebar") === "collapsed";
    } catch {
      return false;
    }
  })(),
  setMode: (mode) => {
    write("kyn-mode", mode === "demo" ? "demo" : null);
    set({ mode });
  },
  setCreatorId: (creatorId) => {
    write("kyn-creator", creatorId);
    set({ creatorId });
  },
  toggleSidebar: () =>
    set((s) => {
      try {
        localStorage.setItem("kyn-sidebar", s.sidebarCollapsed ? "expanded" : "collapsed");
      } catch {
        /* ignore */
      }
      return { sidebarCollapsed: !s.sidebarCollapsed };
    }),
}));
