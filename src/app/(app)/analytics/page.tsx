"use client";

import React from "react";
import { useLanguage } from "@/components/providers/language-provider";
import { ModuleShell } from "@/components/features/module-shell";

export default function AnalyticsPage() {
  const { t } = useLanguage();
  const page = t.pages.analytics;

  return (
    <ModuleShell
      title={page.title}
      subtitle={page.subtitle}
      phaseBadge="Phase 5"
      emptyDescription={page.emptyBody}
    />
  );
}
