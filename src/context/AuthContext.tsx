import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { onSnapshot, doc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { ensureUserProfile } from "@/services/users";
import { setCurrentUserCtx } from "@/lib/currentUser";
import { isSharedViewEmail } from "@/lib/access";
import type { UserProfile } from "@/types";

type AuthContextValue = {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  // Read-only: the shared view-only login (SEP, 2026-12-14). Every screen
  // stays read-only for it. (The anonymous "View only" button it replaced is
  // gone; there's no self sign-up either — SEP hands out logins.)
  isViewer: boolean;
  // May see the people data (Week / People tabs, crew): every signed-in
  // account — members and the shared view-only login.
  seesPeople: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOutUser: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      // A browser still holding a session from the retired anonymous "View
      // only" button: sign it out, so it lands on the login page.
      if (u?.isAnonymous) {
        await signOut(auth);
        return;
      }
      setUser(u);
      // The shared view-only login has no profile of its own (it can't
      // write one, and nothing it does needs a name).
      if (u && !isSharedViewEmail(u.email)) {
        await ensureUserProfile(u);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!user || isSharedViewEmail(user.email)) {
      setCurrentUserCtx(null);
      return;
    }
    const unsub = onSnapshot(doc(db, "users", user.uid), (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Omit<UserProfile, "uid">;
        setProfile({ uid: user.uid, ...data });
        setCurrentUserCtx({ uid: user.uid, initials: data.initials });
      }
    });
    return () => {
      unsub();
      setCurrentUserCtx(null);
    };
  }, [user]);

  const isViewer = !!user && isSharedViewEmail(user.email);
  const seesPeople = !!user;

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      loading,
      isViewer,
      seesPeople,
      signIn: async (email, password) => {
        await signInWithEmailAndPassword(auth, email, password);
      },
      signOutUser: async () => {
        await signOut(auth);
      },
    }),
    [user, profile, loading, isViewer, seesPeople],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
