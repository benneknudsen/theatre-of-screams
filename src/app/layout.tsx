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
  title: "The Theatre of Screams — Manchester United Crisis Archive",
  description:
    "An editorial crisis dossier mapping Manchester United's projected relegation battle after matchday 13.",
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
      </body>
    </html>
  );
}
