// packages/client/src/stores/authStore.js
// Zustand store for authentication state with IndexedDB persistence
// Step 14: Full implementation

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { clearAuth, getAuth, saveAuth } from '../db/index.js';

/**
 * Auth Store
 * Manages user authentication state with dual persistence:
 * - localStorage (via zustand persist) for quick hydration
 * - IndexedDB for crash recovery
 */
const useAuthStore = create(
  persist(
    (set, get) => ({
      // ============================================
      // State
      // ============================================
      user: null,           // { id, email, name, role, roll_number? }
      token: null,          // JWT token
      isAuthenticated: false,
      isLoading: true,      // True until initial check completes
      error: null,          // Last auth error

      // ============================================
      // Actions
      // ============================================

      /**
       * Login user - save to both store and IndexedDB
       * @param {Object} user - User data from server
       * @param {string} token - JWT token
       */
      login: async (user, token) => {
        try {
          // Save to IndexedDB for crash recovery
          await saveAuth(user, token);
          
          // Update store state
          set({
            user,
            token,
            isAuthenticated: true,
            isLoading: false,
            error: null,
          });
          
          console.log('✅ Login successful:', user.email);
          return true;
        } catch (error) {
          console.error('❌ Login failed:', error);
          set({ error: error.message });
          return false;
        }
      },

      /**
       * Logout user - clear all auth data
       */
      logout: async () => {
        try {
          // Clear from IndexedDB
          await clearAuth();
          
          // Clear store state
          set({
            user: null,
            token: null,
            isAuthenticated: false,
            isLoading: false,
            error: null,
          });
          
          console.log('👋 Logged out');
        } catch (error) {
          console.error('❌ Logout error:', error);
        }
      },

      /**
       * Restore auth from IndexedDB on app start
       * Call this in App.jsx useEffect
       */
      restoreAuth: async () => {
        try {
          set({ isLoading: true });
          
          const auth = await getAuth();
          
          if (auth?.token) {
            set({
              user: {
                id: auth.userId || auth.id,
                email: auth.email,
                name: auth.name,
                role: auth.role,
                roll_number: auth.roll_number ?? null,
              },
              token: auth.token,
              isAuthenticated: true,
              isLoading: false,
            });
            console.log('🔄 Auth restored from IndexedDB');
            return true;
          } else {
            set({ isLoading: false });
            return false;
          }
        } catch (error) {
          console.error('❌ Failed to restore auth:', error);
          set({ isLoading: false, error: error.message });
          return false;
        }
      },

      /**
       * Update user data (e.g., after profile edit)
       * @param {Object} updates - Partial user data to update
       */
      updateUser: async (updates) => {
        const { user, token } = get();
        if (!user) return false;

        const updatedUser = { ...user, ...updates };
        
        try {
          await saveAuth(updatedUser, token);
          set({ user: updatedUser });
          return true;
        } catch (error) {
          console.error('❌ Failed to update user:', error);
          return false;
        }
      },

      /**
       * Set loading state
       */
      setLoading: (isLoading) => set({ isLoading }),

      /**
       * Clear error
       */
      clearError: () => set({ error: null }),

      /**
       * Set error message
       */
      setError: (error) => set({ error }),
    }),
    {
      // Persist configuration
      name: 'nextquiz-auth',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        // Only persist these fields to localStorage
        user: state.user,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);

export default useAuthStore;

// ============================================
// Selector Hooks (for performance optimization)
// ============================================

/**
 * Get just the user object
 */
export const useUser = () => useAuthStore((state) => state.user);

/**
 * Get just the token
 */
export const useToken = () => useAuthStore((state) => state.token);

/**
 * Get authentication status
 */
export const useIsAuthenticated = () => useAuthStore((state) => state.isAuthenticated);

/**
 * Get loading state
 */
export const useIsAuthLoading = () => useAuthStore((state) => state.isLoading);
