import { Analytics } from "@vercel/analytics/next";
import type { Metadata } from "next";
import {
  Barlow_Condensed,
  DM_Sans,
  Instrument_Serif,
  Space_Mono,
} from "next/font/google";
import { SnapshotProvider } from "@/context/SnapshotContext";
import { Header } from "@/components/layout/Header";
import { SmoothScroll } from "@/components/layout/SmoothScroll";
import "./globals.css";

const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800", "900"],
  variable: "--font-display",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-editorial",
  display: "swap",
});

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-mono",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || "https://theatre-of-screams.vercel.app"
  ),
  title: "The Theatre of Screams — Manchester United Crisis Archive",
  description:
    "A forensic crisis dossier mapping Manchester United's 2026/27 relegation battle, simulated survival odds, downside exposure and historical records.",
  keywords: [
    "Manchester United",
    "Premier League",
    "Relegation",
    "Simulation",
    "Crisis Archive",
    "Old Trafford",
  ],
  authors: [{ name: "The Theatre of Screams Editorial Desk" }],
  creator: "Theatre of Screams",
  publisher: "Theatre of Screams",
  openGraph: {
    type: "website",
    locale: "en_GB",
    url: "https://theatre-of-screams.vercel.app",
    siteName: "The Theatre of Screams",
    title: "The Theatre of Screams — Manchester United Crisis Archive",
    description:
      "An autopsy of Manchester United's catastrophic 2026/27 campaign — simulated relegation odds, debt exposure and unwanted records.",
  },
  twitter: {
    card: "summary_large_image",
    title: "The Theatre of Screams — Manchester United Crisis Archive",
    description:
      "An autopsy of Manchester United's catastrophic 2026/27 campaign — simulated relegation odds, debt exposure and unwanted records.",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

const themeBootstrap = `(() => {
  try {
    const saved = localStorage.getItem("mufc-archive-theme");
    document.documentElement.dataset.theme =
      saved === "defcon1" ? "defcon1" : "programme";
  } catch {
    document.documentElement.dataset.theme = "programme";
  }
})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="programme" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body
        className={`${barlowCondensed.variable} ${instrumentSerif.variable} ${spaceMono.variable} ${dmSans.variable} type-body min-h-dvh antialiased`}
      >
        <SnapshotProvider>
          <SmoothScroll>
            <Header />
            {children}
          </SmoothScroll>
        </SnapshotProvider>
        <Analytics />
      </body>
    </html>
  );
}
