import type { Metadata } from "next";
import { DeliveryPanel } from "@/components/delivery-panel";

export const metadata: Metadata = {
  title: "CareerGraph: CV Analysis",
};

export default async function AnalysisPage({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;
  return <DeliveryPanel runId={runId} />;
}
