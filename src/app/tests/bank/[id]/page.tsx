"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { ArrowLeft } from "lucide-react";

import { hasToken } from "@/lib/api";
import { downloadVariantWord } from "@/lib/tests/variant-export";
import { BankHeader } from "@/components/tests-hub/bank/BankHeader";
import { BankModes } from "@/components/tests-hub/bank/BankModes";
import { BankQuestions } from "@/components/tests-hub/bank/BankQuestions";
import { useTestBank } from "@/components/tests-hub/bank/useTestBank";
import { RouteFailure, describeRouteFailure } from "@/components/tests/RouteFailure";

function TestBankPageInner({ params }: { params: Promise<{ id: string }> }) {
  const bank = useTestBank(params);
  const [exporting, setExporting] = useState(false);
  async function exportVariant() {
    if (!test) return;
    setExporting(true);
    try {
      await downloadVariantWord({
        title: String(test.title || "Вариант"),
        subject: context.subject ?? null,
        topic: context.topic ?? null,
        questions,
      });
    } finally {
      setExporting(false);
    }
  }
  const {
    loading, ready, error, test, questions, progress, context,
    completedCorrect, answered, total, percent,
  } = bank;

  // Сначала ждём bootstrap сессии: иначе на холодной загрузке авторизованный
  // студент видит «Войдите» (тот же дефект, что P-107 на /materials).
  // BANK-FALSE-ERROR: ждём и первый ответ API (`ready`): до него `loading` у
  // `useApiRequest` ещё false (он стартует с loading=enabled, а enabled=false,
  // пока идёт проверка сессии), и раньше этот промежуточный рендер видел
  // error="" + test=null и монтировал RouteFailure с ложным NOT_FOUND.
  if (bank.authLoading || loading || (!ready && !error)) {
    return <div className="card p-8 text-sm text-slate-500">Загрузка банка…</div>;
  }

  if (!hasToken()) {
    return (
      <div className="card p-8 text-center">
        <p className="text-slate-600">Войдите, чтобы открыть банк вопросов</p>
        <Link href="/login" className="btn-primary mt-4 inline-flex">Войти</Link>
      </div>
    );
  }

  if (error || !test) {
    // B-108: 401/403/404 больше не сваливаются в одну строку без действия.
    const info = describeRouteFailure(
      error ? { code: bank.errorCode, message: error } : { code: "NOT_FOUND" },
      { backHref: "/tests", backLabel: "К тестам" },
    );
    return <RouteFailure info={info} onRetry={bank.reload} scope="tests/bank" />;
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6">
      <Link href="/tests" className="inline-flex items-center gap-1 text-sm text-indigo-600 hover:underline">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" /> К тестам
      </Link>

      <BankHeader test={test} questionCount={questions.length} context={context} onExport={() => void exportVariant()} exporting={exporting} />

      <BankModes
        modeLinks={bank.modeLinks}
        questionCount={questions.length}
        progress={progress}
        answered={answered}
        total={total}
        percent={percent}
        completedCorrect={completedCorrect}
      />

      <BankQuestions page={bank} />
    </main>
  );
}

export default function TestBankPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Загрузка…</div>}>
      <TestBankPageInner params={params} />
    </Suspense>
  );
}
