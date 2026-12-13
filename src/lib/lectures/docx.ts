/**
 * Настоящий .docx из лекции (У-113).
 *
 * Раньше «Скачать Word» отдавал HTML с расширением .doc и mime
 * `application/msword`. Word такое открывает через предупреждение, Google
 * Docs — через конвертацию, а в мобильном Word файл часто открывается как
 * веб-страница с поломанной вёрсткой.
 *
 * Здесь собираем минимальный OOXML-пакет (WordprocessingML 1.0): zip с
 * `[Content_Types].xml`, `_rels/.rels`, `word/document.xml` и
 * `word/styles.xml`. Этого достаточно, чтобы Word, LibreOffice, Google Docs и
 * Pages открыли файл как обычный документ и сохранили кириллицу.
 *
 * Сборка — на клиенте и только по клику: `jszip` подгружается динамически,
 * чтобы не утяжелять страницу лекции.
 */
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\u00a0/g, " ");
}

type Run = { text: string; bold?: boolean; italic?: boolean };

function runsXml(runs: Run[]): string {
  return runs
    .map((run) => {
      const props = [run.bold ? "<w:b/>" : "", run.italic ? "<w:i/>" : ""].join("");
      const rPr = props ? `<w:rPr>${props}</w:rPr>` : "";
      const space = /^\s|\s$/.test(run.text) ? ' xml:space="preserve"' : "";
      return `<w:r>${rPr}<w:t${space}>${escapeXml(run.text)}</w:t></w:r>`;
    })
    .join("");
}

function paragraph(runs: Run[], style?: string, extra = ""): string {
  const pPr = [style ? `<w:pStyle w:val="${style}"/>` : "", extra].join("");
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}${runsXml(runs)}</w:p>`;
}

/** Инлайновые пометки **жирный**, *курсив*, `код` → runs. */
function inlineRuns(text: string): Run[] {
  const runs: Run[] = [];
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|`[^`]+`)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) runs.push({ text: text.slice(last, index) });
    const token = match[0];
    if (token.startsWith("**") || token.startsWith("__")) runs.push({ text: token.slice(2, -2), bold: true });
    else if (token.startsWith("`")) runs.push({ text: token.slice(1, -1) });
    else runs.push({ text: token.slice(1, -1), italic: true });
    last = index + token.length;
  }
  if (last < text.length) runs.push({ text: text.slice(last) });
  return runs.length ? runs : [{ text }];
}

/**
 * Прогоны с сохранением начертаний: `**жирный**` в markdown уже стал
 * `<strong>`, поэтому markdown-разбор годится только для текстовых узлов —
 * иначе весь текст уезжает в документ обычным.
 */
function runsFor(element: Element, bold = false, italic = false): Run[] {
  const runs: Run[] = [];
  for (const node of Array.from(element.childNodes)) {
    if (node.nodeType === 3) {
      const text = (node.textContent || "").replace(/\s+/g, " ");
      if (text.trim()) runs.push({ text, bold: bold || undefined, italic: italic || undefined });
      else if (text && runs.length) runs.push({ text: " " });
      continue;
    }
    if (node.nodeType !== 1) continue;
    const tag = (node as Element).tagName.toLowerCase();
    const nextBold = bold || tag === "strong" || tag === "b";
    const nextItalic = italic || tag === "em" || tag === "i";
    if (tag === "br") {
      runs.push({ text: " " });
      continue;
    }
    runs.push(...runsFor(node as Element, nextBold, nextItalic));
  }
  return runs;
}

/** Превращает HTML лекции в параграфы WordprocessingML. */
function htmlToParagraphs(html: string): string[] {
  const out: string[] = [];
  if (typeof DOMParser === "undefined") {
    // Node (тесты): грубый, но предсказуемый разбор по строкам.
    for (const line of html.split(/<\/(?:p|h\d|li|blockquote|tr)>/i)) {
      const text = line.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      if (text) out.push(paragraph([{ text }]));
    }
    return out;
  }

  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild || doc.body;

  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      const tag = child.tagName.toLowerCase();
      const text = (child.textContent || "").replace(/\s+/g, " ").trim();
      if (tag === "h1") out.push(paragraph(runsFor(child), "Heading1"));
      else if (tag === "h2") out.push(paragraph(runsFor(child), "Heading2"));
      else if (tag === "h3" || tag === "h4") out.push(paragraph(runsFor(child), "Heading3"));
      else if (tag === "ul" || tag === "ol") {
        let number = 1;
        for (const item of Array.from(child.querySelectorAll(":scope > li"))) {
          const itemText = (item.textContent || "").replace(/\s+/g, " ").trim();
          if (!itemText) continue;
          const marker = tag === "ol" ? `${number}. ` : "• ";
          number += 1;
          out.push(paragraph([{ text: marker }, ...runsFor(item)], "ListParagraph"));
        }
      } else if (tag === "table") {
        for (const row of Array.from(child.querySelectorAll("tr"))) {
          const cells = Array.from(row.querySelectorAll("th,td")).map((cell) =>
            (cell.textContent || "").replace(/\s+/g, " ").trim(),
          );
          if (cells.some(Boolean)) out.push(paragraph([{ text: cells.join(" · ") }]));
        }
      } else if (tag === "blockquote") out.push(paragraph(runsFor(child), "Quote"));
      else if (tag === "hr") out.push(paragraph([{ text: "" }]));
      else if (tag === "p" || tag === "div") {
        if (text) out.push(paragraph(runsFor(child)));
        else if (child.children.length) walk(child);
      } else if (child.children.length) walk(child);
      else if (text) out.push(paragraph(runsFor(child)));
    }
  };
  walk(root);
  return out;
}

const CONTENT_TYPES = `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

const RELS = `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOC_RELS = `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const STYLES = `${XML_HEAD}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="120"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="200" w:after="100"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="160" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720"/></w:pPr><w:rPr><w:i/></w:rPr></w:style>
</w:styles>`;

function documentXml(paragraphs: string[]): string {
  const sectPr =
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>';
  return `${XML_HEAD}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.join("")}${sectPr}</w:body></w:document>`;
}

/**
 * HTML уже собран вызывающей стороной: docx не импортирует markdown-конвертер,
 * иначе модули ссылаются друг на друга и тест на циклы импортов падает.
 */
export type DocxSource = { title: string; html: string };

/** Собирает .docx в памяти. Возвращает Blob с правильным mime. */
export async function buildDocxBlob(source: DocxSource): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const paragraphs = [
    paragraph([{ text: source.title || "Лекция" }], "Heading1"),
    ...htmlToParagraphs(source.html || ""),
  ];

  const zip = new JSZip();
  zip.file("[Content_Types].xml", CONTENT_TYPES);
  zip.file("_rels/.rels", RELS);
  zip.file("word/document.xml", documentXml(paragraphs));
  zip.file("word/styles.xml", STYLES);
  zip.file("word/_rels/document.xml.rels", DOC_RELS);
  const data = await zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    compression: "DEFLATE",
  });
  return data;
}
