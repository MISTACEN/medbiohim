"use client";

/** Рендерер одного блока мини-приложения: только доверенные React-компоненты по типу из реестра. */
import { BLOCK_SPECS } from "@/lib/apps/blocks";
import type { BlockProps } from "./types";
import { MatchTrainerBlock, QuestionDrillBlock, SrsDeckBlock } from "./blocks/PracticeBlocks";
import { AiAssistantBlock, ProgressWidgetBlock, ResourceListBlock, SyllabusBlock } from "./blocks/StudyBlocks";

function blockBody(props: BlockProps) {
  switch (props.block.type) {
    case "question_drill":
      return <QuestionDrillBlock {...props} />;
    case "match_trainer":
      return <MatchTrainerBlock {...props} />;
    case "srs_deck":
      return <SrsDeckBlock {...props} />;
    case "syllabus":
      return <SyllabusBlock {...props} />;
    case "progress_widget":
      return <ProgressWidgetBlock {...props} />;
    case "resource_list":
      return <ResourceListBlock {...props} />;
    case "ai_assistant":
      return <AiAssistantBlock {...props} />;
    default:
      return <p className="text-sm text-[var(--muted)]">Неизвестный тип блока.</p>;
  }
}

export function BlockView(props: BlockProps) {
  const spec = BLOCK_SPECS[props.block.type];
  const title = props.block.title?.trim() || spec?.title || "Блок";
  return (
    <section className="card flex flex-col gap-3 p-4">
      <header>
        <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--primary)]">{spec?.title || props.block.type}</p>
        {props.block.title?.trim() ? <h3 className="mt-0.5 text-sm font-bold text-[var(--text)]">{title}</h3> : null}
      </header>
      {blockBody(props)}
    </section>
  );
}
