import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  updateProfile,
  reauthenticateWithCredential,
  updatePassword,
  EmailAuthProvider,
  type Auth,
  type User,
} from "firebase/auth";
import { firebaseConfig } from "./firebase-config";

// ── Lazy initialization ───────────────────────────────────────────────────────
// Firebase must NOT initialize at module scope: importing this module during
// `next build` prerendering (or anywhere env vars are missing) would throw
// `auth/invalid-api-key` and crash the build. Initialization happens on first
// use instead, with a clear error pointing at the missing configuration.

let cachedApp: FirebaseApp | null = null;
let persistenceEnsured = false;

export function getFirebaseApp(): FirebaseApp {
  if (cachedApp) return cachedApp;
  if (!firebaseConfig.apiKey) {
    throw new Error(
      "Firebase client configuration is missing (NEXT_PUBLIC_FIREBASE_API_KEY is not set). " +
        "Copy .env.example to .env.local and fill in your Firebase web app keys."
    );
  }
  cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  return cachedApp;
}

export function getClientAuth(): Auth {
  const auth = getAuth(getFirebaseApp());
  // Ensure login persists across browser sessions / page reloads (once, client-side only)
  if (typeof window !== "undefined" && !persistenceEnsured) {
    persistenceEnsured = true;
    setPersistence(auth, browserLocalPersistence).catch(console.error);
  }
  return auth;
}

const googleProvider = new GoogleAuthProvider();

// ── Auth ──────────────────────────────────────────────────────────────────────
export const signInWithGoogle = () => signInWithPopup(getClientAuth(), googleProvider);
export const signInWithEmail = (email: string, password: string) =>
  signInWithEmailAndPassword(getClientAuth(), email, password);
export const signUpWithEmail = async (email: string, password: string, displayName?: string) => {
  const result = await createUserWithEmailAndPassword(getClientAuth(), email, password);
  // Email signups have no Auth display name; without this the typed name never shows.
  const name = displayName?.trim();
  if (name) await updateProfile(result.user, { displayName: name }).catch((e) => console.warn("updateProfile failed:", e));
  return result;
};
/** Email-password accounts only: Firebase requires a fresh sign-in before a password change. */
export const changePassword = async (currentPassword: string, newPassword: string) => {
  const user = getClientAuth().currentUser;
  if (!user?.email) throw new Error("Please sign in again.");
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
  await updatePassword(user, newPassword);
};
export const resetPassword = (email: string) => sendPasswordResetEmail(getClientAuth(), email);
export const logOut = () => signOut(getClientAuth());
export const onAuthChange = (callback: (user: User | null) => void) =>
  onAuthStateChanged(getClientAuth(), callback);

/** Changes the name on the sign-in account only; updateUserProfile in firebase-db.ts keeps the profile in step. */
export const setAuthDisplayName = (user: User, displayName: string) => updateProfile(user, { displayName });

// ── User document ─────────────────────────────────────────────────────────────
export const createUserDocument = async (user: User, additionalData?: { displayName?: string }) => {
  if (!user) return;
  // Created server-side (/api/user/ensure) so signup never depends on the deployed Firestore rules.
  const res = await fetch("/api/user/ensure", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${await user.getIdToken()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      displayName: additionalData?.displayName || user.displayName || "",
      photoURL: user.photoURL || "",
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Couldn't finish setting up your account. Please try again.");
  return data.user as Record<string, unknown>;
};

// ── Analysis reports ──────────────────────────────────────────────────────────
export const getUserReports = async (uid: string) => {
  const user = getClientAuth().currentUser;
  if (!user || user.uid !== uid) throw new Error("Please sign in to continue.");
  const res = await fetch("/api/reports", { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Couldn't load your reports.");
  return data.reports as Record<string, unknown>[];
};
