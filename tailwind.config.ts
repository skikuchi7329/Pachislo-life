import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        neon: {
          green: "#00ff88",
          red: "#ff3366",
          gold: "#ffd700",
          blue: "#00ccff",
          purple: "#cc00ff",
        },
        dark: {
          900: "#0a0a0f",
          800: "#12121a",
          700: "#1a1a28",
          600: "#222235",
          500: "#2a2a42",
        },
      },
      fontFamily: {
        mono: ["'Courier New'", "monospace"],
      },
      animation: {
        "pulse-fast": "pulse 0.5s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "count-up": "countUp 0.5s ease-out",
        flicker: "flicker 2s linear infinite",
      },
      keyframes: {
        countUp: {
          "0%": { transform: "translateY(10px)", opacity: "0" },
          "100%": { transform: "translateY(0)", opacity: "1" },
        },
        flicker: {
          "0%, 95%, 100%": { opacity: "1" },
          "96%": { opacity: "0.8" },
          "97%": { opacity: "1" },
          "98%": { opacity: "0.6" },
          "99%": { opacity: "1" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
