import type { Metadata } from "next";
import { Suspense } from "react";
import { BatchQueue } from "@/components/batch-queue";

export const metadata: Metadata = {
  title: "CareerGraph — Batch Queue",
  description:
    "Run a linear batch of job applications with live SSE progress, inline HITL cards, and automatic RAG memory reuse.",
};

export default function BatchesPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-950 px-6 py-8 text-sm text-slate-400">
          Loading Batch Queue...
        </main>
      }
    >
      <BatchQueue />
    </Suspense>
  );
}
