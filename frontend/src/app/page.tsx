import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

interface OnboardingStatusProbe {
  llm_ready?: boolean;
  has_base_cv?: boolean;
}

export default async function HomePage() {
  const baseUrl = (
    process.env.BACKEND_INTERNAL_URL || "http://backend:8000"
  ).replace(/\/+$/, "");

  let destination = "/setup";

  try {
    const response = await fetch(`${baseUrl}/api/v1/onboarding/status`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });

    if (response.ok) {
      const data = (await response.json()) as OnboardingStatusProbe;
      if (data.llm_ready === true && data.has_base_cv === true) {
        destination = "/jobs";
      }
    }
  } catch {
    destination = "/setup";
  }

  redirect(destination);
}
