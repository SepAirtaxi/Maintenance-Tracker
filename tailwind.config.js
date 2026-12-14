/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    container: {
      center: true,
      padding: "1rem",
      screens: {
        "2xl": "1440px",
      },
    },
    extend: {
      fontFamily: {
        sans: ['"Inter Tight"', "Inter", "system-ui", "sans-serif"],
        display: ['"Saira"', '"Inter Tight"', "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        status: {
          green: "hsl(var(--sev-green-edge))",
          yellow: "hsl(var(--sev-yellow-edge))",
          red: "hsl(var(--sev-red-edge))",
        },
        sev: {
          "red-fg": "hsl(var(--sev-red-fg))",
          "red-bg": "hsl(var(--sev-red-bg))",
          "red-edge": "hsl(var(--sev-red-edge))",
          "yellow-fg": "hsl(var(--sev-yellow-fg))",
          "yellow-bg": "hsl(var(--sev-yellow-bg))",
          "yellow-edge": "hsl(var(--sev-yellow-edge))",
          "green-fg": "hsl(var(--sev-green-fg))",
          "green-bg": "hsl(var(--sev-green-bg))",
          "green-edge": "hsl(var(--sev-green-edge))",
        },
        note: {
          fill: "hsl(var(--note-fill))",
          bg: "hsl(var(--note-bg))",
          edge: "hsl(var(--note-edge))",
          fg: "hsl(var(--note-fg))",
        },
        new: {
          fill: "hsl(var(--new-fill))",
          "fill-foreground": "hsl(var(--new-fill-foreground))",
          bg: "hsl(var(--new-bg))",
          edge: "hsl(var(--new-edge))",
          fg: "hsl(var(--new-fg))",
        },
        ext: {
          fill: "hsl(var(--ext-fill))",
          "fill-foreground": "hsl(var(--ext-fill-foreground))",
          bg: "hsl(var(--ext-bg))",
          edge: "hsl(var(--ext-edge))",
          fg: "hsl(var(--ext-fg))",
        },
        hangar: {
          bg: "hsl(var(--hangar-bg))",
          edge: "hsl(var(--hangar-edge))",
          fg: "hsl(var(--hangar-fg))",
          "past-bg": "hsl(var(--hangar-past-bg))",
          "past-edge": "hsl(var(--hangar-past-edge))",
          "past-fg": "hsl(var(--hangar-past-fg))",
        },
        off: {
          bg: "hsl(var(--off-bg))",
          edge: "hsl(var(--off-edge))",
          fg: "hsl(var(--off-fg))",
          "past-bg": "hsl(var(--off-past-bg))",
          "past-edge": "hsl(var(--off-past-edge))",
          "past-fg": "hsl(var(--off-past-fg))",
        },
        away: {
          bg: "hsl(var(--away-bg))",
          edge: "hsl(var(--away-edge))",
          fg: "hsl(var(--away-fg))",
        },
        atwork: {
          bg: "hsl(var(--atwork-bg))",
          edge: "hsl(var(--atwork-edge))",
          fg: "hsl(var(--atwork-fg))",
        },
        dept: {
          bg: "hsl(var(--dept-bg))",
          edge: "hsl(var(--dept-edge))",
          fg: "hsl(var(--dept-fg))",
        },
        fl: {
          bg: "hsl(var(--fl-bg))",
          edge: "hsl(var(--fl-edge))",
          fg: "hsl(var(--fl-fg))",
          "past-bg": "hsl(var(--fl-past-bg))",
          "past-edge": "hsl(var(--fl-past-edge))",
          "past-fg": "hsl(var(--fl-past-fg))",
        },
        ad: {
          fill: "hsl(var(--ad-fill))",
          "fill-foreground": "hsl(var(--ad-fill-foreground))",
          bg: "hsl(var(--ad-bg))",
          edge: "hsl(var(--ad-edge))",
          fg: "hsl(var(--ad-fg))",
        },
        sb: {
          fill: "hsl(var(--sb-fill))",
          "fill-foreground": "hsl(var(--sb-fill-foreground))",
          bg: "hsl(var(--sb-bg))",
          edge: "hsl(var(--sb-edge))",
          fg: "hsl(var(--sb-fg))",
        },
        axis: {
          "hours-fg": "hsl(var(--axis-hours-fg))",
          "hours-bg": "hsl(var(--axis-hours-bg))",
          "hours-edge": "hsl(var(--axis-hours-edge))",
          "date-fg": "hsl(var(--axis-date-fg))",
          "date-bg": "hsl(var(--axis-date-bg))",
          "date-edge": "hsl(var(--axis-date-edge))",
          "cycles-fg": "hsl(var(--axis-cycles-fg))",
          "cycles-bg": "hsl(var(--axis-cycles-bg))",
          "cycles-edge": "hsl(var(--axis-cycles-edge))",
        },
        chart: {
          y0: "hsl(var(--chart-y0))",
          y1: "hsl(var(--chart-y1))",
          y2: "hsl(var(--chart-y2))",
        },
      },
      borderRadius: {
        none: "0",
        sm: "0",
        DEFAULT: "0",
        md: "0",
        lg: "0",
        xl: "0",
        "2xl": "0",
        "3xl": "0",
        full: "9999px",
      },
      boxShadow: {
        // Default shadows muted to near-nothing — the aesthetic is flat
        sm: "0 0 0 1px hsl(var(--foreground) / 0.04)",
        DEFAULT: "0 1px 0 hsl(var(--foreground) / 0.06)",
        md: "0 2px 0 hsl(var(--foreground) / 0.06)",
        lg: "0 4px 0 hsl(var(--foreground) / 0.08)",
        // A single intentional elevation for dialogs only
        dialog: "0 24px 60px -20px hsl(var(--foreground) / 0.35), 0 0 0 1px hsl(var(--foreground) / 0.3)",
      },
      letterSpacing: {
        spec: "0.14em",
        stamp: "0.05em",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};
