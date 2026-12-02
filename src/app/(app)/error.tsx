"use client";

import React from "react";
import { StateNotice } from "@/components/ui/state-notice";
import { useLanguage } from "@/components/providers/language-provider";

export default function WorkspaceError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="py-12">
      <StateNotice
        variant="error"
        title={t.states.errorTitle}
        description="An unexpected interface error occurred. Your saved study data is safe."
        actionLabel={t.states.retry}
        onAction={reset}
      />
    </div>
  );
}
