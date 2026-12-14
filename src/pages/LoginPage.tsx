import { FormEvent, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { FirebaseError } from "firebase/app";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ACCESS_CONTACT_EMAIL } from "@/lib/access";
import logoUrl from "@/img/logo.png";

function friendlyAuthError(err: unknown): string {
  if (err instanceof FirebaseError) {
    switch (err.code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        return "Email or password is incorrect.";
      case "auth/too-many-requests":
        return "Too many attempts — wait a few minutes and try again.";
      case "auth/invalid-email":
        return "That email address looks invalid.";
      case "auth/network-request-failed":
        return "Network error — check your connection.";
      case "auth/operation-not-allowed":
        return "Email/password sign-in is not enabled in Firebase.";
      default:
        return err.message;
    }
  }
  return "Something went wrong. Please try again.";
}

// Sign-in only. There's no "View only" button and no self sign-up any more
// (SEP, 2026-12-14): the planners have their own logins, everyone else uses
// the shared view-only login, and both come from ACCESS_CONTACT_EMAIL.
export default function LoginPage() {
  const { user, loading, signIn } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) {
    const to = (location.state as { from?: Location })?.from?.pathname ?? "/";
    return <Navigate to={to} replace />;
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setError(friendlyAuthError(err));
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-[5fr_4fr]">
      {/* Editorial cover — left side */}
      <div className="relative hidden lg:flex flex-col justify-between bg-primary text-primary-foreground p-12 overflow-hidden">
        {/* Faint grid overlay echoing the body texture */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)",
            backgroundSize: "32px 32px",
          }}
          aria-hidden="true"
        />

        <div className="flex items-center justify-between text-[10px] uppercase tracking-spec text-primary-foreground/70 relative">
          <span>CAT · Maintenance Tracker</span>
          <span className="font-mono tabular-nums">v0.1 / 2026</span>
        </div>

        <div className="relative space-y-8">
          <div className="flex items-center gap-4">
            <img src={logoUrl} alt="" aria-hidden="true" className="h-12 w-auto" />
            <div className="h-12 w-px bg-primary-foreground/30" />
            <div className="flex flex-col gap-1 leading-none">
              <span className="text-[10px] uppercase tracking-spec text-primary-foreground/60">
                Copenhagen AirTaxi
              </span>
              <span className="font-mono text-[10px] tracking-stamp text-primary-foreground/80">
                Part-145 · CAMO
              </span>
            </div>
          </div>
          <h1 className="font-display text-5xl xl:text-6xl font-medium tracking-tight leading-[1.04] text-primary-foreground">
            Maintenance
            <br />
            Tracker.
          </h1>
          <p className="max-w-md text-sm leading-relaxed text-primary-foreground/75">
            Fleet status, hangar bookings, defect register, and maintenance
            statements — one operational picture for the people keeping the
            airplanes flying.
          </p>
        </div>

        <div className="relative grid grid-cols-3 gap-6 max-w-md text-[10px] uppercase tracking-spec text-primary-foreground/60">
          <div className="space-y-1">
            <div className="text-primary-foreground/40">01</div>
            <div>Overview</div>
          </div>
          <div className="space-y-1">
            <div className="text-primary-foreground/40">02</div>
            <div>Calendar</div>
          </div>
          <div className="space-y-1">
            <div className="text-primary-foreground/40">03</div>
            <div>Statement</div>
          </div>
        </div>
      </div>

      {/* Sign-in column — right side */}
      <div className="grid place-items-center p-8 lg:p-12">
        <div className="w-full max-w-sm space-y-8">
          {/* Mobile wordmark (cover is hidden on small screens) */}
          <div className="lg:hidden flex flex-col items-center gap-3 text-center">
            <img src={logoUrl} alt="" aria-hidden="true" className="h-12 w-auto" />
            <h1 className="font-display text-2xl font-medium tracking-tight">
              Maintenance Tracker
            </h1>
          </div>

          <div className="space-y-1">
            <div className="label-eyebrow-strong">Sign in</div>
            <p className="text-sm text-muted-foreground">
              With your own login, or the shared view-only login.
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {error && (
              <p className="text-sm text-sev-red-fg" role="alert">
                {error}
              </p>
            )}

            <Button
              type="submit"
              className="w-full uppercase tracking-spec text-[11px] font-bold"
              disabled={submitting}
            >
              {submitting ? "Signing in…" : "Sign in"}
            </Button>
          </form>

          <div className="border-t border-foreground/15 pt-4 text-center text-xs text-muted-foreground">
            No login, or forgot it? Ask{" "}
            <a
              href={`mailto:${ACCESS_CONTACT_EMAIL}?subject=${encodeURIComponent("Access to Maintenance Tracker")}`}
              className="font-medium text-foreground underline decoration-foreground/40 underline-offset-4 hover:decoration-foreground"
            >
              {ACCESS_CONTACT_EMAIL}
            </a>{" "}
            for access.
          </div>
        </div>
      </div>
    </div>
  );
}
