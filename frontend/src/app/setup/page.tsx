import type { Metadata } from "next";
import { SetupWizard } from "@/components/setup-wizard";

export const metadata: Metadata = {
  title: "CareerGraph | Guided Setup",
  description:
    "Verify local services, connect your AI provider, upload your Base CV, and complete your Agent 0 career memory setup.",
};

export default function SetupPage() {
  return <SetupWizard />;
}
