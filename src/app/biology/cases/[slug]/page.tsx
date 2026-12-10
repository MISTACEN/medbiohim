import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BiologyCaseView } from "@/components/biology/cases/BiologyCaseView";
import { biologyCases, getBiologyCase } from "@/lib/biology/cases";

export function generateStaticParams() {
  return biologyCases.map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const item = getBiologyCase(slug);
  if (!item) return { title: "Ситуационная задача" };
  return { title: `${item.title} — ситуационные задачи`, description: item.excerpt };
}

/** Экран одной задачи; slug — номер («1»…«55»). */
export default async function BiologyCasePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const item = getBiologyCase(slug);
  if (!item) notFound();

  return <BiologyCaseView item={item} />;
}