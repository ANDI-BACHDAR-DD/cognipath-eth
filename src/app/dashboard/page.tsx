import type { Metadata } from "next";
import { Studio } from "@/components/studio/studio";
import { requireUser } from "@/lib/auth";
import { loadExperiments } from "@/lib/experiments";
import { loadStudio } from "@/lib/studio";
import { SHORT_NAMES, SLUGS, venueOf } from "@/lib/venue/names";

type Props = { searchParams: Promise<{ venue?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return { title: SHORT_NAMES[venueOf((await searchParams).venue)] };
}

export default async function DashboardPage({ searchParams }: Props) {
  const code = venueOf((await searchParams).venue);
  await requireUser(`/dashboard?venue=${SLUGS[code]}`);
  const [data, experiments] = await Promise.all([loadStudio(code), loadExperiments(code)]);
  return <Studio key={code} data={data} saved={experiments} />;
}
