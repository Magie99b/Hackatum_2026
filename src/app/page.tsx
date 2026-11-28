import Link from "next/link";
import { listCases } from "@/lib/case";
import { t } from "@/lib/i18n";

export default async function HomePage() {
  const cases = await listCases();

  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-3xl font-semibold">{t.appName}</h1>
      <p className="mt-2 text-zinc-600">{t.home.intro}</p>

      <h2 className="mt-10 text-lg font-medium">{t.home.chooseCase}</h2>
      <ul className="mt-4 space-y-3">
        {cases.map((c) => (
          <li key={c.id} className="rounded-lg border border-zinc-200 bg-white p-4">
            <p className="font-medium">{c.title}</p>
            <p className="text-sm text-zinc-600">
              {c.patient.name}, {c.patient.age} {t.home.years}
              {c.patient.occupation ? ` · ${c.patient.occupation}` : ""}
            </p>
            <p className="mt-1 text-sm text-zinc-500">{c.setting}</p>
            <Link
              href={`/interview?case=${c.id}`}
              className="mt-3 inline-block rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white hover:bg-zinc-700"
            >
              {t.home.start}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
