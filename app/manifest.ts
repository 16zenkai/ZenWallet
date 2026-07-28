import { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ledger Expense Tracker",
    short_name: "Ledger",
    description: "Know where every dollar and rupee went.",
    start_url: "/",
    display: "standalone",
    background_color: "#090a0c",
    theme_color: "#090a0c",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
