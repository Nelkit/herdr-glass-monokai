// Herdr's Markdown view draws no pictures, so a document is cut into text and image blocks.
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const ALONE = /^\s*!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)]*["'])?\s*\)\s*$/;
const TAG = /^\s*(?:<(?:p|div|center|a|picture)\b[^>]*>\s*)*<img\b([^>]*)>\s*(?:<\/(?:p|div|center|a|picture)>\s*)*$/i;
const attr = (tag, name) => new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1] ?? "";
const isWeb = src => /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(src);
const nameOf = src => src.split(/[?#]/)[0].split("/").pop() || "image";

// Pictures inside a line (badges, mostly) and pictures from the web stay as links.
const inline = line => line
  .replace(/\[!\[([^\]]*)\]\(([^)\s]+)[^)]*\)\]\(([^)]+)\)/g, (_m, alt, src, link) => `[${alt || nameOf(src)}](${link})`)
  .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt, src) => `[${alt || nameOf(src)}](${src})`);

export function blocks(source) {
  let text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  // Front matter would read as a rule and a heading: show it as YAML.
  text = text.replace(/^---\n([\s\S]*?)\n---(?:\n|$)/, (_m, yaml) => `\`\`\`yaml\n${yaml}\n\`\`\`\n`);
  const out = [], links = [];
  let lines = [], fence = null;
  const flush = () => { if (lines.some(l => l.trim())) out.push({ text: lines.join("\n") }); lines = []; };
  for (const line of text.split("\n")) {
    const mark = FENCE.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length).trim()) fence = null;
      lines.push(line);
      continue;
    }
    if (mark) { fence = mark; lines.push(line); continue; }
    if (/^ {0,3}\[[^\]]+\]:\s*\S/.test(line)) links.push(line);
    const md = ALONE.exec(line), tag = md ? null : TAG.exec(line)?.[1];
    const src = md ? md[2] : tag ? attr(tag, "src") : "", alt = md ? md[1] : tag ? attr(tag, "alt") : "";
    if (!src) lines.push(inline(line));
    else if (isWeb(src)) lines.push(`[${alt || nameOf(src)}](${src})`);
    else { flush(); out.push({ src, alt }); }
  }
  flush();
  // Link definitions work across the whole document, so every text block carries them.
  if (links.length && out.length > 1) for (const b of out) if (b.text) b.text += `\n\n${links.join("\n")}`;
  return out;
}
