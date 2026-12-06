import { describe, expect, it } from "vitest";

import {
  buildCaption,
  captionUpdateSql,
  guideForPhoto,
  looksTruncated,
  parsePhotoName,
  sqlLiteral,
  withGuideStain,
} from "@/shared/diagnosticum/image-caption";

const parse = (file: string, folder = "частная") => parsePhotoName(file, folder);

describe("Ф3-02: разбор имени файла архива", () => {
  it("название берётся из имени дословно, без номера темы", () => {
    const photo = parse("1.Дентин и цемент.jpg", "стоматологическая");
    expect(photo.name).toBe("Дентин и цемент");
    expect(photo.magnification).toBeNull();
    expect(photo.stain).toBeNull();
    expect(photo.status).toBe("verified");
    expect(photo.sourcePath).toBe("стоматологическая/1.Дентин и цемент.jpg");
  });

  it("увеличение читается только по явному обозначению", () => {
    expect(parse("5.Околоушная железа м.ув..jpg").magnification).toBe("малое увеличение");
    expect(parse("5.Околоушная железа, б.ув..jpg").magnification).toBe("большое увеличение");
    expect(parse("5.Околоушная железа м.ув..jpg").name).toBe("Околоушная железа");
    expect(parse("Пищевод.jpg").magnification).toBeNull();
  });

  it("окраска читается из обозначений «г-э», «окр.OsO4», «AgNO3»", () => {
    expect(parse("8.Мышечная тк.Серд. мыш. тк. г-э..jpg").stain).toBe("гематоксилин-эозин");
    expect(parse("1.Нервная система. Периферический нерв,окр.OsO4.jpg").stain).toBe(
      "осмиевая кислота (OsO₄)",
    );
    expect(parse("1.Нервная система.Кора мозжечка , импрегнация AgNOз.jpg").stain).toBe(
      "импрегнация серебром",
    );
    // «окр.» не остаётся в названии препарата.
    expect(parse("1.Нервная система. Периферический нерв,окр.OsO4.jpg").name).toBe(
      "Нервная система. Периферический нерв",
    );
  });

  it("окраска без обозначения не выдумывается, а берётся из методички", () => {
    const photo = parse("2.Цитология. Митоз. Метафаза..jpg", "цитология-эмбриология");
    expect(photo.stain).toBeNull();
    const guides = [{ key: "cytology-mitosis", id: "cytology-mitosis", name: "Митоз", stain: "Гематоксилин-эозин" }];
    const guide = guideForPhoto(photo, guides);
    expect(guide?.key).toBe("cytology-mitosis");
    const withStain = withGuideStain({ ...photo, caption: buildCaption(photo) }, guide);
    expect(withStain.caption).toBe("Цитология. Митоз. Метафаза · окраска: Гематоксилин-эозин");
  });

  it("методичка ищется и по алиасу кафедрального названия", () => {
    const photo = parse("6.Хрящ.тк. Эласт. хрящ..jpg", "цитология-эмбриология");
    const guides = [
      { key: "ct-elastic-cartilage", name: "Эластичный хрящ", stain: "Орсеин" },
      { key: "ct-hyaline", name: "Гиалиновый хрящ" },
    ];
    expect(guideForPhoto(photo, guides)?.key).toBe("ct-elastic-cartilage");
  });

  it("без методички окраска остаётся пустой — никакой подстановки", () => {
    const photo = parse("Половая система.Яичник, м.ув..jpg");
    const withStain = withGuideStain({ ...photo, caption: buildCaption(photo) }, null);
    expect(withStain.stain).toBeNull();
    expect(withStain.caption).toBe("Половая система.Яичник · малое увеличение");
  });
});

describe("Ф3-02: сомнительные имена не выдаются за проверенные", () => {
  it("сокращения и склейки — «требует сверки» с причиной", () => {
    const abbrev = parse("5.Соед.тк. Кровь. Нейтрофил..jpg", "цитология-эмбриология");
    expect(abbrev.status).toBe("needs_review");
    expect(abbrev.reasons).toContain("сокращения в имени файла");

    const glued = parse("3. Тройничный ганглий, ложноуниполярныенейр.jpg", "стоматологическая");
    expect(glued.status).toBe("needs_review");
    expect(glued.reasons).toContain("слова записаны без пробела");
  });

  it("короткий обрубок в конце имени — сомнительно, полное слово — нет", () => {
    const truncated = parse("5.Эндокринная система.Надпочечник,сетчатая зона и мозговое в.jpg");
    const corpus = [truncated.name, "5.Эндокринная система.Надпочечник,сетчатая зона"];
    expect(looksTruncated(truncated, corpus)).toBe(true);

    const whole = parse("5.Эндокринная система. Надпочечник.jpg");
    expect(looksTruncated(whole, [whole.name, "5.Эндокринная система.Надпочечник, клубочковая зона"])).toBe(
      false,
    );
  });
});

describe("Ф3-02: SQL ставится идемпотентно и не перетирает правку", () => {
  it("подпись пишется только при пустом imageCaption", () => {
    const photo = { ...parse("1.Дентин и цемент.jpg", "стоматологическая") };
    photo.caption = buildCaption(photo);
    const sql = captionUpdateSql(photo);
    expect(sql).toContain("jsonb_build_object");
    expect(sql).toContain("'imageCaption', 'Дентин и цемент'::text");
    expect(sql).toContain("'imageCaptionStatus', 'verified'::text");
    expect(sql).toContain("'imageSource', 'стоматологическая/1.Дентин и цемент.jpg'::text");
    expect(sql).toContain("coalesce(preparation->>'imageCaption', '') = ''");
    // Совпадение по хвосту пути, без LIKE: в именах есть «_» и точки.
    expect(sql).toContain("right(preparation->>'imagePath',");
    expect(sql).not.toMatch(/\blike\b/i);
    expect(sql).not.toMatch(/\bdelete\b|\bdrop\b/i);
  });

  it("кавычка в имени не ломает SQL", () => {
    expect(sqlLiteral("Окраска OsO'4")).toBe("'Окраска OsO''4'");
  });
});
