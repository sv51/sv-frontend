"use client";

import { useRouter, useParams } from "next/navigation";
import { AuthGuard } from "@/components/auth/auth-guard";
import { AgentForm } from "@/components/agent/agent-form";
import { useUserStore } from "@/stores/user-store";
import type { AgentConfigFormValues } from "@/lib/validators";
import { toast } from "sonner";

export default function EditAgentPage() {
  const router = useRouter();
  const params = useParams();
  const agentId = params.id as string;
  const agents = useUserStore((s) => s.agents);
  const updateAgent = useUserStore((s) => s.updateAgent);

  const agent = agents.find((a) => a.id === agentId);

  if (!agent) {
    return (
      <AuthGuard>
        <div className="container max-w-3xl mx-auto py-8 px-4 text-center">
          <h1 className="text-2xl font-bold">Agent Not Found</h1>
          <p className="text-muted-foreground mt-2">
            This agent doesn&apos;t exist or has been deleted.
          </p>
        </div>
      </AuthGuard>
    );
  }

  const handleSubmit = (values: AgentConfigFormValues) => {
    updateAgent(agentId, { ...values, updatedAt: new Date().toISOString() });
    toast.success(`Agent "${values.name}" updated!`);
    router.push("/dashboard");
  };

  return (
    <AuthGuard>
      <div className="container max-w-3xl mx-auto py-8 px-4">
        <div className="mb-8">
          <h1 className="text-3xl font-bold">Edit Agent</h1>
          <p className="text-muted-foreground mt-2">
            Update your agent&apos;s configuration.
          </p>
        </div>
        <AgentForm
          defaultValues={agent}
          onSubmit={handleSubmit}
          submitLabel="Save Changes"
        />
      </div>
    </AuthGuard>
  );
}
