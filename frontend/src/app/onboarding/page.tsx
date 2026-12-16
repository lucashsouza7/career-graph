import type { Metadata } from "next";
import { OnboardingWizard } from "@/components/onboarding-wizard";

export const metadata: Metadata = {
  title: "CareerGraph — Onboarding Wizard",
  description:
    "Upload your base CV, answer Agent 0 gap questions, and resolve conflicting career facts.",
};

export default function OnboardingPage() {
  return <OnboardingWizard />;
}
