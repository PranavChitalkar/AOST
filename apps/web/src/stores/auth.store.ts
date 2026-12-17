import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from '@/types/api';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  activeOrganizationId: string | null;
  activeProjectId: string | null;
  setSession: (payload: { user: User; accessToken: string; refreshToken: string }) => void;
  setUser: (user: User) => void;
  setActiveOrganizationId: (orgId: string | null) => void;
  setActiveProjectId: (projectId: string | null) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      activeOrganizationId: null,
      activeProjectId: null,
      setSession: ({ user, accessToken, refreshToken }) =>
        set({ user, accessToken, refreshToken }),
      setUser: (user) => set({ user }),
      setActiveOrganizationId: (activeOrganizationId) =>
        set((state) => ({
          activeOrganizationId,
          activeProjectId:
            state.activeOrganizationId === activeOrganizationId ? state.activeProjectId : null,
        })),
      setActiveProjectId: (activeProjectId) => set({ activeProjectId }),
      clearSession: () =>
        set({
          user: null,
          accessToken: null,
          refreshToken: null,
          activeOrganizationId: null,
          activeProjectId: null,
        }),
    }),
    {
      name: 'ai-os-auth',
    },
  ),
);
