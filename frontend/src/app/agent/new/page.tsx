"use client";

import { useRouter } from "next/navigation";
import { AuthGuard } from "@/components/auth/auth-guard";
import { AgentForm } from "@/components/agent/agent-form";
import { useUserStore } from "@/stores/user-store";
import type { AgentConfigFormValues } from "@/lib/validators";
import { toast } from "sonner";

export default function NewAgentPage() {
  const router = useRouter();
  const addAgent = useUserStore((s) => s.addAgent);

  const handleSubmit = (values: AgentConfigFormValues) => {
    // Create a mock agent (in production, POST to backend)
    const newAgent = {
      ...values,
      id: crypto.randomUUID(),
      userId: "current-user",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    addAgent(newAgent);
    toast.success(`Agent "${values.name}" created!`);
    router.push("/dashboard");
  };

  return (
    <AuthGuard>
      <div className="container max-w-3xl mx-auto py-8 px-4">
        <div className="mb-8">
          <h1 className="text-3xl font-bold">Create New Agent</h1>
          <p className="text-muted-foreground mt-2">
            Configure your AI poker agent&apos;s strategy, personality, and
            decision-making model.
          </p>
        </div>
        <AgentForm onSubmit={handleSubmit} submitLabel="Create Agent" />
      </div>
    </AuthGuard>
  );
}
