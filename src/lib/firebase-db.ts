// Firestore in the browser. Kept apart from firebase.ts so pages that only need sign-in
// (the landing, pricing, auth) never download it.
import { addDoc, collection, doc, getDocs, getFirestore, onSnapshot, orderBy, query, updateDoc, where } from "firebase/firestore";
import { getClientAuth, getFirebaseApp, setAuthDisplayName } from "./firebase";

const getClientDb = () => getFirestore(getFirebaseApp());

/** Calls back with the profile now and on every change; null when it doesn't exist. Returns the unsubscribe. */
export const watchUserDocument = (uid: string, onChange: (profile: Record<string, unknown> | null) => void) =>
  onSnapshot(
    doc(getClientDb(), "users", uid),
    (snapshot) => onChange(snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null),
    (err) => console.error("Firestore onSnapshot error on user doc:", err)
  );

export const updateUserProfile = async (displayName: string) => {
  const user = getClientAuth().currentUser;
  if (!user) throw new Error("No authenticated user.");
  await setAuthDisplayName(user, displayName);
  return updateDoc(doc(getClientDb(), "users", user.uid), { displayName, updatedAt: new Date() });
};

// ── CV Builder ────────────────────────────────────────────────────────────────
export interface SavedCV {
  id?: string;
  userId: string;
  role: string;
  seniority: string;
  companyType: string;
  companyName?: string;
  atsScore: number;
  originalAtsScore: number;
  name: string;
  createdAt: Date | { toDate: () => Date };
  cv: Record<string, unknown>;
}

export const saveCV = async (uid: string, data: Omit<SavedCV, "id" | "userId" | "createdAt">) =>
  addDoc(collection(getClientDb(), "cvs"), { userId: uid, createdAt: new Date(), ...data });

export const getUserCVs = async (uid: string): Promise<SavedCV[]> => {
  const snapshot = await getDocs(query(collection(getClientDb(), "cvs"), where("userId", "==", uid), orderBy("createdAt", "desc")));
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as SavedCV);
};
