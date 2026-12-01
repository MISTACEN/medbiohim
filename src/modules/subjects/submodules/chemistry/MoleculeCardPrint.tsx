"use client";

/**
 * Печатный лист карточки вещества: то же, что на экране, но без кнопок и рамок.
 *
 * Живёт в портале к <body> и виден только в @media print (`MoleculeCardPrint`
 * CSS-модуль), поэтому печатается карточка одного вещества, а не вся страница
 * предмета с вкладками и боковой панелью.
 */
import type { ReactNode } from "react";
import type { ChemicalMolecule } from "@/lib/chemistry/types";
import { EffectChips } from "@/components/chemistry/EffectChips";
import type { MoleculeProfile, StructurePanelExtras } from "./moleculeProfile";
import "./MoleculeCardPrint.global.css";
import sheet from "./MoleculeCardPrint.module.css";

const PLACE_KIND: Record<string, string> = {
  lecture: "лекция",
  assignment: "задание",
  test: "тест",
  lab: "лаборатория",
};

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>{children}</td>
    </tr>
  );
}

export function MoleculeCardSheet({
  molecule,
  profile,
  extras,
}: {
  molecule: ChemicalMolecule;
  profile: MoleculeProfile;
  extras?: StructurePanelExtras;
}) {
  const smiles = molecule.isomericSmiles || molecule.canonicalSmiles || "";
  const iupac = extras?.iupacName ?? null;
  const atoms = Object.entries(extras?.atoms ?? {});
  const synonyms = extras?.synonyms ?? [];
  const source = molecule.provenance.label || molecule.provenance.source;

  return (
    <div className={sheet.sheet} data-molecule-print-root="true">
      <h1 className={sheet.title}>{molecule.name}</h1>
      {iupac && iupac !== molecule.name && (
        <p className={sheet.subtitle}>ИЮПАК: {iupac}</p>
      )}

      <table className={sheet.table}>
        <tbody>
          {molecule.formula && <Fact label="Брутто-формула">{molecule.formula}</Fact>}
          {molecule.molecularWeight != null && (
            <Fact label="Молярная масса">{molecule.molecularWeight} г/моль</Fact>
          )}
          <Fact label="Класс соединения">
            {profile.className ?? "не определено"}
            {profile.derivedFromClass ? " (группы и эффекты — типичные для класса)" : ""}
          </Fact>
          <Fact label="Функциональные группы">
            {profile.functionalGroups.length > 0 ? profile.functionalGroups.join(", ") : "не определено"}
          </Fact>
          <Fact label="Эффекты заместителей">
            {profile.effects.length > 0 ? (
              <EffectChips effects={profile.effects.map((key) => ({ key }))} />
            ) : (
              "не определено"
            )}
          </Fact>
          <Fact label="Источник записи">{source}</Fact>
          {molecule.cid != null && <Fact label="PubChem CID">{molecule.cid}</Fact>}
        </tbody>
      </table>

      <section className={sheet.section}>
        <h2 className={sheet.sectionTitle}>Где встречается в курсе</h2>
        {profile.places.length > 0 ? (
          profile.places.map((place) => (
            <p key={`${place.kind ?? "place"}-${place.label}`} className={sheet.text}>
              {place.kind ? `${PLACE_KIND[place.kind] ?? place.kind}: ` : ""}
              {place.label}
              {place.href ? ` — ${place.href}` : ""}
            </p>
          ))
        ) : (
          <p className={sheet.text}>не определено</p>
        )}
      </section>

      {smiles && (
        <section className={sheet.section}>
          <h2 className={sheet.sectionTitle}>SMILES</h2>
          <p className={sheet.mono}>{smiles}</p>
        </section>
      )}

      {atoms.length > 0 && (
        <section className={sheet.section}>
          <h2 className={sheet.sectionTitle}>Состав</h2>
          <p className={sheet.text}>
            {atoms.map(([element, count]) => `${element} × ${count}`).join(", ")}
          </p>
        </section>
      )}

      {synonyms.length > 0 && (
        <section className={sheet.section}>
          <h2 className={sheet.sectionTitle}>Синонимы</h2>
          <p className={sheet.text}>{synonyms.join(", ")}</p>
        </section>
      )}

      {(profile.classNote || molecule.provenance.sourceUrl) && (
        <p className={sheet.footer}>
          {profile.classNote ? `${profile.classNote} ` : ""}
          {molecule.provenance.sourceUrl ? `Источник: ${molecule.provenance.sourceUrl}` : ""}
        </p>
      )}
    </div>
  );
}
