import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen } from "lucide-react";
import { DigestViewer } from "@/components/physiology/DigestViewer";

const TOPICS: Record<string, string> = {
  cns: "ЦНС",
  "dyhanie-vydelenie": "Дыхание и выделение",
  "krov-endokrin": "Кровь и эндокринная система",
  "pishchevarenie-obmen": "Пищеварение и обмен",
  "sensornye-vnd": "Сенсорные системы и ВНД",
  "serdce-sosudistaya": "Сердце и сосуды",
  "vozbudimye-sistemy": "Возбудимые системы",
};

export function generateStaticParams() {
  return Object.keys(TOPICS).map((topic) => ({ topic }));
}

export default async function PhysiologyDigestPage({ params }: { params: Promise<{ topic: string }> }) {
  const { topic } = await params;
  const title = TOPICS[topic];
  if (!title) notFound();

  return (
    <main className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
      <header>
        <Link href="/physiology/digests" className="text-sm text-indigo-600">
          ← Все темы
        </Link>
        <h1 className="page-title mt-1 flex items-center gap-2">
          <BookOpen className="h-6 w-6" />
          {title}
        </h1>
        <p className="page-subtitle">
          Методичка занятий: контрольные вопросы, учебные задачи, практикум,
          ситуационные задачи, эссе и тестовые блоки.
        </p>
      </header>
      <DigestViewer topic={topic} />
    </main>
  );
}
