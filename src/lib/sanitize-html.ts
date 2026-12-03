/**
 * Санитайзер сохранённого HTML (лекции и материалы, P-32).
 *
 * Раньше он жил только в `LectureRenderer`, поэтому лекция с `<script>` была
 * безопасной, а материал с тем же содержимым — нет: `content_html` уходил в
 * `dangerouslySetInnerHTML` как есть. Теперь правило одно на оба пути.
 *
 * Работает через DOMParser: вызывать только в браузере (на сервере возвращает
 * пустую строку, поэтому компоненты применяют его после монтирования).
 */
export function sanitizeHtml(raw: string): string {
  if (typeof window === "undefined") return "";
  const doc = new DOMParser().parseFromString(raw, "text/html");
  // Таблицы, индексы и код нужны химическим и медицинским конспектам:
  // без них из DOCX пропадают таблицы свойств и формулы вида H₂SO₄.
  const allowed = new Set(["P","DIV","BR","STRONG","B","EM","I","U","S","STRIKE","H1","H2","H3","H4","H5","H6","UL","OL","LI","BLOCKQUOTE","A","IMG","VIDEO","IFRAME","HR","SPAN","FONT","TABLE","THEAD","TBODY","TFOOT","TR","TH","TD","CAPTION","COLGROUP","COL","CODE","PRE","SUP","SUB","DL","DT","DD"]);
  const walk=(root: Node)=>{
    [...root.childNodes].forEach(node=>{
      if(node.nodeType!==Node.ELEMENT_NODE){ if(node.parentNode) walk(node); return; }
      const el=node as HTMLElement;
      if(!allowed.has(el.tagName)){ const p=el.parentNode; if(p){while(el.firstChild)p.insertBefore(el.firstChild,el);p.removeChild(el);} return; }
      [...el.attributes].forEach(a=>{
        const keep=["href","src","alt","title","target","rel","width","height","size","style","class"].includes(a.name);
        if(!keep) el.removeAttribute(a.name);
        if(a.name==="class"){
          // Классы нужны рендеру формул (lec-math) и диаграмм (mermaid).
          // Оставляем только известные токены, чужие — выкидываем.
          const tokens=a.value.split(/\s+/).filter(x=>/^(lec-[a-z-]+|mermaid|katex|formula|chem-[a-z-]+)$/i.test(x));
          if(tokens.length)el.setAttribute("class",tokens.join(" "));else el.removeAttribute("class");
        }
        if(a.name==="style"){
          // Разрешаем ещё и положение фото в тексте (обтекание, ширина, отступы),
          // иначе картинку можно было вставить только «во всю ширину».
          const safe=a.value.split(";").map(x=>x.trim()).filter(x=>/^(font-size|font-weight|font-style|text-decoration|text-align|color|background-color|float|display|width|max-width|margin)\s*:\s*[^;]+$/i.test(x)&&!/url\s*\(|expression\s*\(|javascript:/i.test(x)).join(";");
          if(safe)el.setAttribute("style",safe);else el.removeAttribute("style");
        }
      });
      if(el.hasAttribute("href")||el.hasAttribute("src")){
        const attr=el.hasAttribute("href")?"href":"src";
        try{const u=new URL(el.getAttribute(attr)||"",window.location.origin);if(!["http:","https:"].includes(u.protocol))el.removeAttribute(attr);}catch{el.removeAttribute(attr);}
      }
      if(el.tagName==="IFRAME"){
        const src=el.getAttribute("src")||"";
        if(!/^https:\/\/(www\.)?(youtube\.com|youtube-nocookie\.com|rutube\.ru|vk\.com)\//i.test(src))el.remove();
        else{el.setAttribute("allowfullscreen","true");el.setAttribute("loading","lazy");}
      }
      if(el.tagName==="A"){el.setAttribute("target","_blank");el.setAttribute("rel","noreferrer");}
      if(el.parentNode)walk(el);
    });
  };
  walk(doc.body); return doc.body.innerHTML;
}
