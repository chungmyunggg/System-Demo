/** @type {import('tailwindcss').Config} */
const channel = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  // Hover styles apply only on devices that can hover, so they never stick after a touch.
  future: { hoverOnlyWhenSupported: true },
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // Design tokens (docs/design.md §3.1)
        app: channel("bg"),
        surface: channel("surface"),
        raised: channel("surface-raised"),
        fill: "var(--fill)",
        label: {
          DEFAULT: channel("label"),
          2: "var(--label-2)",
          3: "var(--label-3)"
        },
        separator: "var(--separator)",
        accent: { DEFAULT: channel("accent"), text: channel("accent-text") },
        success: { DEFAULT: channel("success"), text: channel("success-text") },
        warning: { DEFAULT: channel("warning"), text: channel("warning-text") },
        danger: { DEFAULT: channel("danger"), text: channel("danger-text") },
        frozen: { DEFAULT: channel("frozen"), text: channel("frozen-text") },
        // Legacy: still used by screens not yet migrated; removed at cleanup.
        brand: {
          bg: "#111114",
          bgHover: "#26262b"
        }
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          '"SF Pro Text"',
          '"SF Pro Display"',
          '"Inter"',
          '"Segoe UI"',
          "system-ui",
          "sans-serif"
        ],
        mono: ["ui-monospace", '"SF Mono"', "Menlo", "Consolas", "monospace"]
      },
      // Type roles (§3.2): size / line-height / weight
      fontSize: {
        "large-title": ["2.125rem", { lineHeight: "2.5625rem", fontWeight: "700", letterSpacing: "-0.02em" }],
        "title-1": ["1.75rem", { lineHeight: "2.125rem", fontWeight: "700", letterSpacing: "-0.02em" }],
        "title-2": ["1.375rem", { lineHeight: "1.75rem", fontWeight: "600", letterSpacing: "-0.01em" }],
        headline: ["1.0625rem", { lineHeight: "1.375rem", fontWeight: "600" }],
        body: ["1.0625rem", { lineHeight: "1.375rem" }],
        "body-dense": ["0.9375rem", { lineHeight: "1.25rem" }],
        callout: ["0.9375rem", { lineHeight: "1.25rem" }],
        footnote: ["0.8125rem", { lineHeight: "1.125rem" }],
        caption: ["0.75rem", { lineHeight: "1rem", fontWeight: "500", letterSpacing: "0.01em" }]
      },
      borderRadius: {
        chip: "6px",
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)"
      },
      opacity: {
        8: "0.08",
        12: "0.12"
      },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "fade-out": { from: { opacity: "1" }, to: { opacity: "0" } },
        "dialog-in": {
          from: { opacity: "0", transform: "translate(-50%, -50%) scale(0.96)" },
          to: { opacity: "1", transform: "translate(-50%, -50%) scale(1)" }
        },
        "dialog-out": {
          from: { opacity: "1", transform: "translate(-50%, -50%) scale(1)" },
          to: { opacity: "0", transform: "translate(-50%, -50%) scale(0.96)" }
        },
        "sheet-in": { from: { transform: "translateY(100%)" }, to: { transform: "translateY(0)" } },
        "sheet-out": { from: { transform: "translateY(0)" }, to: { transform: "translateY(100%)" } },
        pulse: { "0%, 100%": { opacity: "1" }, "50%": { opacity: "0.5" } }
      },
      animation: {
        "fade-in": "fade-in var(--dur-toggle) var(--ease-out)",
        "fade-out": "fade-out var(--dur-toggle) var(--ease-in-out)",
        "dialog-in": "dialog-in var(--dur-sheet) var(--ease-out)",
        "dialog-out": "dialog-out var(--dur-toggle) var(--ease-in-out)",
        "sheet-in": "sheet-in var(--dur-sheet) var(--ease-out)",
        "sheet-out": "sheet-out var(--dur-sheet) var(--ease-in-out)",
        skeleton: "pulse 1.2s ease-in-out infinite"
      },
      boxShadow: {
        popover: "var(--shadow-popover)"
      },
      backgroundColor: {
        material: "var(--material)",
        backdrop: "var(--backdrop)"
      },
      transitionTimingFunction: {
        ios: "var(--ease-out)"
      },
      transitionDuration: {
        press: "var(--dur-press)",
        toggle: "var(--dur-toggle)",
        sheet: "var(--dur-sheet)"
      }
    }
  },
  plugins: []
};
