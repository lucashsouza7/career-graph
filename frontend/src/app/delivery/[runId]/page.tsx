import type { Metadata } from "next";
import { DeliveryPanel } from "@/components/delivery-panel";
import { TopNav } from "@/components/top-nav";

export const metadata: Metadata = {
  title: "CareerGraph — Delivery Panel",
  description:
    "Review the recruiter scorecard, explainable CV diff, Human vs. Machine ATS PDF audit, and on-demand outreach drafts.",
};

type DeliveryPageProps = {
  params: Promise<{ runId: string }>;
};

export default async function DeliveryPage({ params }: DeliveryPageProps) {
  const { runId } = await params;

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-6xl px-6 py-8">
        <TopNav />
        <DeliveryPanel runId={runId} />
      </div>
    </main>
  );
}
