import { redirect } from "next/navigation";

export default async function LegacyDeliveryRedirectPage({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;
  redirect(`/analysis/${encodeURIComponent(runId)}`);
}
