"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import type { User } from "firebase/auth";
import { clearLastReport } from "@/lib/report-cache";

interface AuthUser extends User {
  plan?: string;
  analysisCount?: number;
}

interface AuthContextType {
  user: AuthUser | null;
  userDoc: Record<string, unknown> | null;
  loading: boolean;
  isDemo: boolean;
  setIsDemo: (demo: boolean) => void;
  /** Re-reads the profile from the server; call after anything that spends or adds credits. */
  refreshUserDoc: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  userDoc: null,
  loading: true,
  isDemo: false,
  setIsDemo: () => {},
  refreshUserDoc: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [userDoc, setUserDoc] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      let sid = localStorage.getItem("gapl_session_id");
      if (!sid) {
        sid = "sess_" + Math.random().toString(36).substring(2, 15) + "_" + Date.now();
        localStorage.setItem("gapl_session_id", sid);
      }
    }

    let active = true;
    let stopAuth: (() => void) | null = null;
    let stopProfile: (() => void) | null = null;
    let lastUid: string | null = null;
    // Counts auth changes, so work started for one account stops when another signs in.
    let session = 0;

    const handleAuth = async (firebaseUser: User | null) => {
      const mine = ++session;
      const current = () => active && mine === session;
      stopProfile?.();
      stopProfile = null;

      // Sign-out or a switch to another account drops the cached report and the old profile.
      if (!firebaseUser || (lastUid && lastUid !== firebaseUser.uid)) {
        clearLastReport();
        setUserDoc(null);
      }
      lastUid = firebaseUser?.uid ?? null;
      setUser(firebaseUser as AuthUser | null);
      // Render the app shell now; the profile below fills in when the server answers.
      setLoading(false);
      if (!firebaseUser) return;

      // Firestore is a large download, so only signed-in people fetch it, and alongside the profile.
      const firestore = import("@/lib/firebase-db");
      firestore.catch(() => {}); // reported by the await below
      try {
        // The server returns the profile too, so plan and usage show even if the live listener is denied.
        const { createUserDocument } = await import("@/lib/firebase");
        const profile = await createUserDocument(firebaseUser);
        if (profile && current()) setUserDoc((previous) => ({ ...previous, ...profile }));
      } catch (e) {
        console.warn("Could not create user document:", e);
      }

      try {
        const { watchUserDocument } = await firestore;
        if (current()) stopProfile = watchUserDocument(firebaseUser.uid, setUserDoc);
      } catch (e) {
        console.warn("Could not follow the user document:", e);
      }
    };

    import("@/lib/firebase")
      .then(({ onAuthChange }) => {
        if (active) stopAuth = onAuthChange((firebaseUser) => void handleAuth(firebaseUser));
      })
      .catch((e) => {
        // Without sign-in the public pages still work, as for any signed-out visitor.
        console.error("Could not start authentication:", e);
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      stopAuth?.();
      stopProfile?.();
    };
  }, []);

  // The live listener normally keeps userDoc current, but if it is denied or drops,
  // the credit count would stay at its signup value. The server read is the source of truth.
  const refreshUserDoc = useCallback(async () => {
    if (!user) return;
    try {
      const { createUserDocument } = await import("@/lib/firebase");
      const profile = await createUserDocument(user);
      if (profile) setUserDoc((current) => ({ ...current, ...profile }));
    } catch (e) {
      console.warn("Could not refresh user document:", e);
    }
  }, [user]);

  const value = useMemo(
    () => ({ user, userDoc, loading, isDemo, setIsDemo, refreshUserDoc }),
    [user, userDoc, loading, isDemo, refreshUserDoc]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
