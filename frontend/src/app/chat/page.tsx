import { Suspense } from "react";
import { CareerAssistantWorkspace } from "@/components/career-assistant-workspace";

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
          <div className="h-8 w-56 animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)]" />
          <div className="mt-4 h-[520px] w-full animate-pulse rounded-[var(--radius-md)] bg-[var(--bg-surface-subtle)]" />
        </div>
      }
    >
      <CareerAssistantWorkspace />
    </Suspense>
  );
}
