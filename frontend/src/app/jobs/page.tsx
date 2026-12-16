import type { Metadata } from "next";
import { JobIngestion } from "@/components/job-ingestion";

export const metadata: Metadata = {
  title: "CareerGraph — Job Ingestion",
  description:
    "Ingest public job URLs or paste job descriptions to detect ATS rules and target CV language.",
};

export default function JobsPage() {
  return <JobIngestion />;
}
