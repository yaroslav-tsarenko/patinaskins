"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Checkbox } from "@/components/ui/Choice";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";

export function ConsentView({ next }: { next: string }) {
  const t = useTranslations("auth.consent");
  const tr = useTranslations("auth.register");
  const tf = useTranslations("forms");
  const [accepted, setAccepted] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!accepted) return;
    setBusy(true);
    setProblem(false);
    try {
      const res = await fetch("/api/auth/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accepted: true }),
      });
      if (!res.ok) throw new Error("consent");
      window.location.assign(next);
    } catch {
      setProblem(true);
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-[560px] flex-col gap-6 px-gutter pb-24 pt-10 lg:pt-16">
      <h1 className="m-0 text-step-5 font-[650] leading-none tracking-[-0.01em] text-ink">{t("title")}</h1>
      <p className="m-0 text-ink-muted">{t("lead")}</p>
      {problem ? <Alert tone="danger" title={t("failed")} /> : null}
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
        <Checkbox
          id="cs-terms"
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
          label={tr.rich("terms", {
            terms: (chunks) => (
              <Link href="/policies/terms" target="_blank" className="font-semibold underline underline-offset-4">
                {chunks}
              </Link>
            ),
            privacy: (chunks) => (
              <Link href="/policies/privacy" target="_blank" className="font-semibold underline underline-offset-4">
                {chunks}
              </Link>
            ),
          })}
          error={touched && !accepted ? tf("errors.termsRequired") : undefined}
        />
        <Button type="submit" size="lg" isDisabled={!accepted} isLoading={busy} className="max-sm:w-full sm:self-start">
          {t("continue")}
        </Button>
      </form>
    </div>
  );
}
