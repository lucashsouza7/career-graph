import type { Metadata } from "next";
import { Suspense } from "react";
import { JobsHub } from "@/components/jobs-hub";

export const metadata: Metadata = {
  title: "CareerGraph: Jobs",
  description:
    "Capture jobs, tailor CVs in single or batch runs, resolve HITL prompts, and track applications in one workspace.",
};

function JobsHubFallback() {
  return (
    <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="cg-skeleton h-7 w-40" />
          <div className="cg-skeleton h-4 w-72" />
        </div>
        <div className="flex items-center gap-2">
          <div className="cg-skeleton h-9 w-28" />
          <div className="cg-skeleton h-9 w-28" />
        </div>
      </div>
      <div className="cg-skeleton h-12 w-full" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="cg-skeleton h-80 w-full" />
        ))}
      </div>
    </main>
  );
}

export default function JobsPage() {
  return (
    <Suspense fallback={<JobsHubFallback />}>
      <JobsHub />
    </Suspense>
  );
}
