import Image from "next/image";
import Link from "next/link";
import { Poppins } from "next/font/google";
import type { CSSProperties } from "react";
import { listCases } from "@/lib/case";
import { t } from "@/lib/i18n";

const headingFont = Poppins({ subsets: ["latin"], weight: ["600", "700"] });

// All brand colors live here (exact values from the Avelios website).
const brand = {
  blue: "rgb(0, 18, 51)", // page background (darker)
  card: "color-mix(in srgb, white 10%, lab(15.7931% 12.2867 -42.9207))", // the old card shade
  teal: "#00F8C2",
};

export default async function HomePage() {
  const cases = await listCases();

  return (
    <div
      className="min-h-screen bg-[var(--brand-blue)]"
      style={
        {
          "--brand-blue": brand.blue,
          "--brand-teal": brand.teal,
        } as CSSProperties
      }
    >
      <main className="mx-auto max-w-6xl px-4 py-12">
        <h1 className={`${headingFont.className} text-center text-4xl font-bold text-white`}>
          {t.appName}
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-balance text-center text-white/80">
          {t.home.intro}
        </p>

        <h2 className={`${headingFont.className} mt-12 text-center text-xl font-semibold text-white`}>
          {t.home.chooseCase}
        </h2>
        <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {cases.map((c) => (
            <li
            key={c.id}
            className="flex flex-col items-center rounded-lg border border-white/15 bg-[var(--brand-card)] p-6 text-center transition duration-200 ease-out hover:scale-105 hover:border-[var(--brand-teal)]/60 hover:shadow-[0_12px_40px_color-mix(in_srgb,var(--brand-teal)_35%,transparent)]"
          >
            {/* Round photo, centered at the top of the card */}
            <div className="relative h-28 w-28 overflow-hidden rounded-full ring-2 ring-[var(--brand-teal)]">
              <Image
                src={`/images/${c.id}.png`}
                alt={c.patient.name}
                fill
                sizes="112px"
                className="object-cover"
              />
            </div>
          
            <p className="mt-4 text-lg font-bold text-[var(--brand-teal)]">{c.patient.name}</p>
            <p className="text-sm text-white/70">
              {c.patient.age} {t.home.years}
            </p>
          
            <Link
              href={`/interview?case=${c.id}`}
              className="mt-4 inline-block rounded-md bg-[var(--brand-teal)] px-3 py-1.5 text-sm font-medium text-[var(--brand-blue)] hover:opacity-90"
            >
              {t.home.start}
            </Link>
          </li>
          ))}
        </ul>
      </main>
    </div>
  );
}