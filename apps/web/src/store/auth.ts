import { create } from "zustand";

import { api, errorMessage } from "../lib/api";

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  role: string;
  tenantId: string | null;
  organizationName: string;
  createdAt: string;
}

type Status = "loading" | "guest" | "authed";

interface AuthState {
  user: AuthUser | null;
  status: Status;
  error: string | null;
  pending: boolean;
  bootstrap: () => Promise<void>;
  login: (email: string, password: string) => Promise<boolean>;
  register: (name: string, email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  status: "loading",
  error: null,
  pending: false,

  bootstrap: async () => {
    try {
      const res = await api.get<{ user: AuthUser }>("/auth/me");
      set({ user: res.data.user, status: "authed" });
    } catch {
      set({ user: null, status: "guest" });
    }
  },

  login: async (email, password) => {
    set({ pending: true, error: null });
    try {
      const res = await api.post<{ user: AuthUser }>("/auth/login", { email, password });
      set({ user: res.data.user, status: "authed", pending: false });
      return true;
    } catch (error) {
      set({ error: errorMessage(error), pending: false });
      return false;
    }
  },

  register: async (name, email, password) => {
    set({ pending: true, error: null });
    try {
      const res = await api.post<{ user: AuthUser }>("/auth/register", { name, email, password });
      set({ user: res.data.user, status: "authed", pending: false });
      return true;
    } catch (error) {
      set({ error: errorMessage(error), pending: false });
      return false;
    }
  },

  logout: async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      set({ user: null, status: "guest", error: null });
    }
  },

  clearError: () => set({ error: null })
}));