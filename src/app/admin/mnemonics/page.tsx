"use client";

/**
 * Очередь мнемоник от ИИ (У-788): админский вход на тот же серверный контур,
 * что и таб «Мнемоники» в кабинете преподавателя.
 */
import { Lightbulb } from "lucide-react";
import { MnemonicReviewPanel } from "@/components/teacher/MnemonicReviewPanel";

export default function AdminMnemonicsPage() {
  return (
    <div className="space-y-4">
      <div className="page-head">
        <h1 className="page-title flex items-center gap-2">
          <Lightbulb className="h-6 w-6 text-[var(--primary)]" /> Мнемоники от ИИ
        </h1>
        <p className="page-subtitle">Предложения публикуются только после проверки преподавателем или администратором.</p>
      </div>
      <MnemonicReviewPanel />
    </div>
  );
}
