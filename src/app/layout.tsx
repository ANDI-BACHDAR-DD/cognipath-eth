import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const metadata: Metadata = {
  metadataBase: new URL(production ? `https://${production}` : "http://localhost:3000"),
  title: { default: "CogniPath-ETH: cognitive wayfinding and evacuation twin", template: "%s | CogniPath-ETH" },
  description: "How people who do not know a building find their way out of it. Zurich HB and Yogyakarta International Airport as evacuation twins with signs, landmarks and bounded knowledge.",
};
export const viewport: Viewport = { themeColor: "#06080d", colorScheme: "dark" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
