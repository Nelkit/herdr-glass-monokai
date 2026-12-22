// Image files for `image()`, which only loads paths inside Herdr's folder: a copy goes to a hidden
// cache (a dot folder, so saving to it never reloads the mod).
import { appHome, exec } from "herdr";

const CACHE = "data/.gm-md-cache";
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function base64Bytes(text) {
  const out = []; let acc = 0, bits = 0;
  for (const ch of text) {
    const v = B64.indexOf(ch);
    if (v < 0) continue;
    acc = ((acc << 6) | v) & 0xffffff; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 0xff); }
  }
  return out;
}

// Natural pixel size from a file's first bytes, or null.
function imageSize(b) {
  const be = i => (b[i] << 8) | b[i + 1], le = i => b[i] | (b[i + 1] << 8);
  if (b[0] === 0x89 && b[1] === 0x50) return { w: be(16) * 65536 + be(18), h: be(20) * 65536 + be(22) }; // PNG
  if (b[0] === 0x47 && b[1] === 0x49) return { w: le(6), h: le(8) }; // GIF
  if (b[0] === 0xff && b[1] === 0xd8) { // JPEG: walk the markers to a frame header
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: be(i + 7), h: be(i + 5) };
      i += 2 + be(i + 2);
    }
    return null;
  }
  const text = String.fromCharCode(...b.slice(0, 4096));
  if (text.startsWith("RIFF") && text.slice(8, 12) === "WEBP") {
    const kind = text.slice(12, 16);
    if (kind === "VP8 ") return { w: le(26) & 0x3fff, h: le(28) & 0x3fff };
    if (kind === "VP8L") return { w: ((b[21] | (b[22] << 8)) & 0x3fff) + 1, h: (((b[22] >> 6) | (b[23] << 2) | (b[24] << 10)) & 0x3fff) + 1 };
    if (kind === "VP8X") return { w: (b[24] | (b[25] << 8) | (b[26] << 16)) + 1, h: (b[27] | (b[28] << 8) | (b[29] << 16)) + 1 };
  }
  const svg = /<svg\b[^>]*>/i.exec(text)?.[0];
  if (svg) {
    const px = name => Number(new RegExp(`\\s${name}=["']([\\d.]+)(?:px)?["']`).exec(svg)?.[1]);
    const box = /viewBox=["']\s*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(svg);
    const w = px("width") || Number(box?.[1]), h = px("height") || Number(box?.[2]);
    if (w > 0 && h > 0) return { w, h };
  }
  return null;
}

// Copies a local image into the cache, named by its content; keeps the 60 newest.
const SCRIPT = 'mkdir -p "$2" && n="$(cksum < "$1" | tr -cs 0-9 - | sed "s/-*$//").$3" && cp "$1" "$2/$n" && echo "$n" && head -c 65536 "$1" | base64 | tr -d "\\n"; '
  + 'ls -t "$2" | tail -n +61 | while read -r old; do rm -f "$2/$old"; done';
// Web pictures (badges, mostly) are fetched over HTTP(S), up to 5 MB, and kept for a day.
const FETCH = 'mkdir -p "$2" && n="web-$(printf %s "$1" | cksum | tr -cs 0-9 - | sed "s/-*$//")" && f="$2/$n" && '
  + '{ [ -n "$(find "$f" -mmin -1440 2>/dev/null)" ] || { curl -sSfL --max-time 10 --max-filesize 5000000 --proto "=http,https" --proto-redir "=http,https" -o "$f.part" "$1" && mv -f "$f.part" "$f"; } || [ -s "$f" ]; } && '
  + 'k=$(head -c 4096 "$f" | LC_ALL=C tr -d "\\000") && case "$k" in *"<svg"*) e=svg ;; *PNG*) e=png ;; GIF8*) e=gif ;; *WEBP*) e=webp ;; *JFIF*|*Exif*) e=jpg ;; *) exit 1 ;; esac && '
  + 'cp "$f" "$f.$e" && echo "$n.$e" && head -c 65536 "$f" | base64 | tr -d "\\n"; '
  + 'ls -t "$2" | tail -n +121 | while read -r old; do rm -f "$2/$old"; done';

function cached(r) {
  const at = r.stdout.indexOf("\n");
  return r.code === 0 && at > 0 ? { path: `${CACHE}/${r.stdout.slice(0, at)}`, size: imageSize(base64Bytes(r.stdout.slice(at + 1))) } : null;
}

export async function cacheWebImage(url) {
  if (!/^https?:\/\//i.test(url)) return null;
  return cached(await exec("sh", ["-c", FETCH, "gm-md", url, `${appHome()}/${CACHE}`], { timeout: 15000 }));
}

export async function cacheImage(path) {
  const ext = /\.(png|jpe?g|gif|webp|bmp|svg)$/i.exec(path)?.[1].toLowerCase();
  if (!ext) return null;
  const r = await exec("sh", ["-c", SCRIPT, "gm-md", path, `${appHome()}/${CACHE}`, ext], { timeout: 10000 });
  return cached(r);
}
