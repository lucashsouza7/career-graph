import type { Metadata } from "next";
import { LlmSettings } from "@/components/llm-settings";

export const metadata: Metadata = {
  title: "CareerGraph | LLM & Vault",
  description: "Manage encrypted API keys, Ollama connection, and per-stage model routing.",
};

export default function SettingsPage() {
  return <LlmSettings />;
}
