// The company-wide shared view-only login (SEP, 2026-12-14): one password for
// everyone outside the planners, so nobody has to manage personal logins.
// It sees what a member sees, people data included, but changes nothing.
//
// This address must match `isSharedViewer()` in firestore.rules — the rules
// are what actually stop it writing; this only makes the screens read-only.
export const SHARED_VIEW_EMAIL = "visning@aircat.dk";

export function isSharedViewEmail(email: string | null | undefined): boolean {
  return (email ?? "").trim().toLowerCase() === SHARED_VIEW_EMAIL;
}

// Who hands out logins — named on the login page (SEP, 2026-12-14: there's
// no self sign-up; colleagues ask, and get the shared view-only password).
export const ACCESS_CONTACT_EMAIL = "sep@aircat.dk";
