/** Markdown de un borrador → HTML para WordPress. Todo el texto se escapa: del borrador nunca pasa HTML. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const inline = (s: string) =>
  esc(s)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*(\S[^*]*?)\*(?=[\s).,;:]|$)/g, "$1<em>$2</em>");

const ITEM = /^\s*(?:[-*•]|\d+[.)])\s+/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const HEADING = /^#{1,6}\s/;
const isTable = (l: string) => l.trim().startsWith("|");

export function articleHtml(markdown: string): { title: string; html: string } {
  const lines = markdown.replace(/\r/g, "").split("\n");
  const at = lines.findIndex((l) => /^#\s+/.test(l));
  const title = at >= 0 ? lines.splice(at, 1)[0].replace(/^#\s+/, "").replace(/<[^>]*>|[<>]|\*\*/g, "").trim() : "";
  const starts = (l: string) => HEADING.test(l) || isTable(l) || RULE.test(l) || ITEM.test(l);
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
    } else if (isTable(line)) {
      const rows: string[][] = [];
      for (; i < lines.length && isTable(lines[i]); i++) {
        const cells = lines[i]
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
      }
      const [head = [], ...body] = rows;
      const row = (r: string[], tag: string) => `<tr>${r.map((c) => `<${tag}>${inline(c)}</${tag}>`).join("")}</tr>`;
      out.push(`<figure class="wp-block-table"><table><thead>${row(head, "th")}</thead><tbody>${body.map((r) => row(r, "td")).join("")}</tbody></table></figure>`);
    } else if (HEADING.test(line)) {
      const level = Math.max(2, /^#+/.exec(line)![0].length);
      out.push(`<h${level}>${inline(line.replace(/^#+\s+/, ""))}</h${level}>`);
      i++;
    } else if (RULE.test(line)) {
      out.push("<hr />");
      i++;
    } else if (ITEM.test(line)) {
      const tag = /^\s*\d/.test(line) ? "ol" : "ul";
      const items: string[] = [];
      while (i < lines.length && ITEM.test(lines[i]) && !RULE.test(lines[i])) items.push(`<li>${inline(lines[i++].replace(ITEM, ""))}</li>`);
      out.push(`<${tag}>${items.join("")}</${tag}>`);
    } else {
      const para: string[] = [];
      while (i < lines.length && lines[i].trim() && !starts(lines[i])) para.push(lines[i++].trim());
      out.push(`<p>${inline(para.join(" "))}</p>`);
    }
  }
  return { title, html: out.join("\n\n") };
}
