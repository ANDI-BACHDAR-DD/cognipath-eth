import type { Metadata } from "next";
import { AuthCard } from "@/components/auth-card";
import { DemoButton } from "@/components/auth-forms";
import { Studio } from "@/components/studio/studio";
import { requireMember } from "@/lib/auth";
import { loadStudio } from "@/lib/studio";
import { SHORT_NAMES, SLUGS, venueOf } from "@/lib/venue/names";

type Props = { searchParams: Promise<{ venue?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return { title: SHORT_NAMES[venueOf((await searchParams).venue)] };
}

export default async function DashboardPage({ searchParams }: Props) {
  const code = venueOf((await searchParams).venue);
  const { user, profile } = await requireMember(`/dashboard?venue=${SLUGS[code]}`);
  const data = await loadStudio(user, code);
  if (!data) {
    return (
      <AuthCard title="The studio is still empty">
        <p className="text-muted">Both buildings are put into the database the first time someone opens the demo. That takes a few seconds.</p>
        <DemoButton />
      </AuthCard>
    );
  }
  return <Studio key={code} data={data} person={{ name: profile.fullName, isDemo: user.isDemo }} />;
}
