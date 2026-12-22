// Herdr's Markdown view draws no pictures and colors code its own way, so a document is cut into blocks:
//   { text }                     Markdown, for TextView
//   { code, lang }               a fenced block, drawn in a code view with Monokai colors
//   { images: [...], center }    a row of pictures, such as badges: { src, alt, href, width }
const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+#.-]*)/;
const IMAGE_MD = /(?:\[\s*)?!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)(?:\s*\]\(\s*<?([^)\s>]+)>?[^)]*\))?/g;
const IMAGE_HTML = /(?:<a\b[^>]*?\bhref\s*=\s*["']([^"']*)["'][^>]*>\s*)?<img\b([^>]*?)\/?>(?:\s*<\/a>)?/gi;
const WRAPPER = /<\/?(?:p|div|center|a|picture|source|br|h[1-6])\b[^>]*>/gi;
const attr = (tag, name) => new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1] ?? "";

// The pictures of a line that holds nothing else, or null.
function pictures(line) {
  const found = [];
  const rest = line
    .replace(IMAGE_MD, (_m, alt, src, href) => { found.push({ src, alt, href: href ?? null, width: null }); return ""; })
    .replace(IMAGE_HTML, (_m, href, tag) => { found.push({ src: attr(tag, "src"), alt: attr(tag, "alt"), href: href ?? null, width: Number(attr(tag, "width")) || null }); return ""; })
    .replace(WRAPPER, "").replace(/&nbsp;/g, "").trim();
  return !rest && found.length && found.every(i => i.src) ? found : null;
}

// A picture inside a sentence, a list or a table stays as a link.
const inline = line => line.replace(IMAGE_MD, (_m, alt, src, href) => `[${alt || src.split(/[?#]/)[0].split("/").pop() || "image"}](${href ?? src})`);

export function blocks(source) {
  let text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  // Front matter would read as a rule and a heading: show it as YAML.
  text = text.replace(/^---\n([\s\S]*?)\n---(?:\n|$)/, (_m, yaml) => `\`\`\`yaml\n${yaml}\n\`\`\`\n`);
  const out = [], links = [];
  let lines = [], fence = null, row = null, center = false;
  const flushText = () => { if (lines.some(l => l.trim())) out.push({ text: lines.join("\n") }); lines = []; };
  const flushRow = () => { if (row) out.push(row); row = null; };
  for (const line of text.split("\n")) {
    const mark = FENCE.exec(line);
    if (fence) {
      const closes = mark && mark[1][0] === fence.mark[0] && mark[1].length >= fence.mark.length && !line.trim().slice(mark[1].length).trim();
      if (!fence.own) lines.push(line);
      else if (!closes) fence.body.push(line.slice(Math.min(fence.indent, line.length - line.trimStart().length)));
      if (closes) {
        if (fence.own) out.push({ code: fence.body.join("\n"), lang: fence.lang });
        fence = null;
      }
      continue;
    }
    if (mark) {
      flushRow();
      // An indented fence belongs to a list item: cutting it out would break the list.
      const indent = line.length - line.trimStart().length;
      fence = { mark: mark[1], lang: mark[2].toLowerCase(), own: indent === 0, indent, body: [] };
      if (fence.own) flushText(); else lines.push(line);
      continue;
    }
    if (/^ {0,3}\[[^\]]+\]:\s*\S/.test(line)) links.push(line);
    if (/<(?:p|div|h[1-6])\b[^>]*\balign\s*=\s*["']center/i.test(line) || /<center\b/i.test(line)) center = true;
    const closing = /<\/(?:p|div|center|h[1-6])>/i.test(line);
    const found = /^ {4}|^\t/.test(line) ? null : pictures(line);
    if (found) {
      // The tags that open around the pictures would show as empty text.
      while (lines.length && (!lines.at(-1).trim() || !lines.at(-1).replace(WRAPPER, "").trim())) lines.pop();
      flushText();
      row ??= { images: [], center };
      row.images.push(...found);
    } else if (row && !line.replace(WRAPPER, "").trim()) {
      // A blank line or a wrapping tag: a blank one ends the row.
      if (!line.trim()) flushRow();
    } else {
      flushRow();
      lines.push(/!\[/.test(line) ? inline(line) : line);
    }
    if (closing) { flushRow(); center = false; }
  }
  // An unclosed fence runs to the end of the file.
  if (fence?.own) out.push({ code: fence.body.join("\n"), lang: fence.lang });
  flushRow();
  flushText();
  // Link definitions work across the whole document, so every text block carries them.
  if (links.length && out.length > 1) for (const b of out) if (b.text !== undefined) b.text += `\n\n${links.join("\n")}`;
  return out;
}
