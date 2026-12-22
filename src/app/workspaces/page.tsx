import type { Metadata } from "next";
import { FolderOpen } from "lucide-react";
import WorkspacesDashboard from "@/components/workspaces/WorkspacesDashboard";

export const metadata: Metadata = {
  title: "Рабочие пространства — MEDBIOHIM",
  description:
    "Личные, учебные и групповые рабочие пространства MEDBIOHIM: заметки, ссылки и материалы по одному месту.",
};

export default function WorkspacesPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
          <FolderOpen className="h-4 w-4" /> Рабочие пространства
        </div>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Рабочие пространства</h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-[var(--muted)]">
          Собирайте заметки, ссылки и материалы в своём личном, учебном или групповом пространстве и возвращайтесь в один клик.
        </p>
      </header>

      <WorkspacesDashboard />
    </div>
  );
}
