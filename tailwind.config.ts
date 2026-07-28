import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#090a0c",
        panel: "#111316",
        line: "#202328",
        muted: "#8a9099",
        lime: "#c6f069",
      },
      boxShadow: {
        soft: "0 18px 50px rgba(0,0,0,.28)",
      },
    },
  },
  plugins: [],
} satisfies Config;
