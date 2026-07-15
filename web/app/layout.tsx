import type { Metadata } from "next";
import NavLinks from "@/components/NavLinks";
import "./globals.css";

export const metadata: Metadata = {
  title: "Blockchain Transparency — System A vs System B",
  description:
    "Live demonstration for the thesis 'Enhancing E-Government Transparency Using Blockchain'.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                E-Government Transparency <span className="text-slate-400">·</span> Blockchain vs Centralized
              </h1>
              <p className="text-xs text-slate-500">
                BINUS · Kelompok 14 — an experimental comparison of a tamperable centralized API and an immutable smart contract
              </p>
            </div>
            <NavLinks />
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-6 py-8">{children}</main>
        <footer className="mx-auto max-w-7xl px-6 py-8 text-center text-xs text-slate-400">
          Thesis demo · System A = Python Flask (centralized) · System B = Solidity on Ethereum (blockchain)
        </footer>
      </body>
    </html>
  );
}
