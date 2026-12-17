import type { Metadata } from "next";
import { RagMemoryManager } from "@/components/rag-memory-manager";

export const metadata: Metadata = {
  title: "CareerGraph — RAG Memory Manager",
  description:
    "Browse, search, edit, and back up the career facts stored in your local vector database.",
};

export default function MemoryPage() {
  return <RagMemoryManager />;
}
