import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ProgramaActivoBoot } from "@/components/layout/ProgramaActivoBoot";
import { RegistroServiceWorker } from "@/components/offline/RegistroServiceWorker";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "SIGMA",
    template: "%s | SIGMA",
  },
  description: "Plataforma de Gestión Operativa - San Martín Contratistas Generales",
  icons: {
    icon: "/images/sigma-logo.png",
    shortcut: "/images/sigma-logo.png",
    apple: "/images/sigma-logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ProgramaActivoBoot />
        <RegistroServiceWorker />
        {children}
      </body>
    </html>
  );
}
