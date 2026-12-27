/**
 * 封面图生成器
 * 把「标题 + 分类 + 日期」渲染成 1200x630 的 PNG，风格固定但配色随 slug 变化。
 * 依赖：sharp（把 SVG 转成 PNG，Windows/macOS 都能用系统里的中文字体）
 */
import sharp from 'sharp';

// 每套配色：背景渐变两端 + 强调色
const PALETTES = [
  { from: '#0b1220', to: '#1b2b45', accent: '#38bdf8' }, // 深夜蓝
  { from: '#0a1410', to: '#15342c', accent: '#34d399' }, // 松绿
  { from: '#100e1c', to: '#2a1b3d', accent: '#a78bfa' }, // 暮紫
  { from: '#17100e', to: '#3a1d16', accent: '#fb923c' }, // 陶土橙
  { from: '#071a24', to: '#0d3145', accent: '#22d3ee' }, // 海青
];

const FONT = 'Microsoft YaHei, PingFang SC, Noto Sans CJK SC, Source Han Sans SC, sans-serif';
const W = 1200;
const H = 630;

function hashCode(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// 粗略估算字宽：中日韩字符按 1em，其余按比例
function textWidth(text, size) {
  let w = 0;
  for (const ch of String(text)) {
    const code = ch.codePointAt(0);
    if (code >= 0x2e80 && code <= 0x9fff) w += size;
    else if (code >= 0xff00 && code <= 0xffef) w += size;
    else if (/[iIl1.,:;'!|\[\]()]/.test(ch)) w += size * 0.33;
    else if (/[a-zA-Z0-9]/.test(ch)) w += size * 0.62;
    else w += size * 0.45;
  }
  return w;
}

// 行首不该出现的标点（遇到就把标点留在上一行）
const NO_LINE_START = /[，。、；：！？）》」』】…·%\)\],.:;!?]/;
const NO_LINE_END = /[（《「『【\(\[“‘]/;

// 切成「单词 / 单个中文字 / 单个符号」的片段，避免把英文单词拆到两行
function tokenize(text) {
  const tokens = [];
  let buf = '';
  for (const ch of String(text)) {
    if (/[\x00-\x7f]/.test(ch) && ch !== ' ') buf += ch;
    else {
      if (buf) { tokens.push(buf); buf = ''; }
      tokens.push(ch);
    }
  }
  if (buf) tokens.push(buf);
  return tokens;
}

// 按可用宽度折行，返回行数组
function wrapText(text, size, maxWidth) {
  const lines = [];
  let line = '';
  for (const token of tokenize(text)) {
    if (!line && token === ' ') continue;
    const candidate = line + token;
    if (textWidth(candidate, size) > maxWidth && line.trim()) {
      if (NO_LINE_START.test(token)) {
        // 标点跟着上一行走，宁可稍微超宽
        lines.push((line + token).trimEnd());
        line = '';
        continue;
      }
      if (NO_LINE_END.test(line.slice(-1))) {
        // 上一行以左括号结尾，把它带到新行
        const moved = line.slice(-1) + token;
        lines.push(line.slice(0, -1).trimEnd());
        line = moved;
        continue;
      }
      lines.push(line.trimEnd());
      line = token === ' ' ? '' : token;
    } else {
      line = candidate;
    }
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

// 两行时尽量对半分，避免出现「一行长一行只剩两个字」的排版
function balancedSplit(tokens, size, maxWidth) {
  const widths = tokens.map((t) => textWidth(t, size));
  const total = widths.reduce((a, b) => a + b, 0);
  if (total > maxWidth * 2) return null;
  let best = null;
  let acc = 0;
  for (let i = 1; i < tokens.length; i++) {
    acc += widths[i - 1];
    const first = tokens.slice(0, i).join('').trim();
    const second = tokens.slice(i).join('').trim();
    if (!first || !second) continue;
    if (textWidth(first, size) > maxWidth || textWidth(second, size) > maxWidth) continue;
    // 行首不能是标点，行尾不能是左括号
    if (NO_LINE_START.test(second[0]) || NO_LINE_END.test(first.slice(-1))) continue;
    const diff = Math.abs(textWidth(first, size) - textWidth(second, size));
    if (!best || diff < best.diff) best = { diff, lines: [first, second] };
  }
  return best ? best.lines : null;
}

// 自动选字号 + 折行：优先两行以内，实在放不下才用三行
function fitTitle(title, maxWidth) {
  const tokens = tokenize(title);
  const sizes = String(title).length <= 4 ? [88, 76, 68, 60, 52, 46, 40] : [76, 68, 60, 52, 46, 40];
  let fallback = null;
  for (const size of sizes) {
    if (textWidth(title, size) <= maxWidth) return { size, lines: [String(title).trim()] };
    const balanced = balancedSplit(tokens, size, maxWidth);
    if (balanced) return { size, lines: balanced };
    const lines = wrapText(title, size, maxWidth);
    if (lines.length <= 2) return { size, lines };
    if (lines.length <= 3 && !fallback) fallback = { size, lines };
  }
  if (fallback) return fallback;
  const size = 40;
  const lines = wrapText(title, size, maxWidth).slice(0, 3);
  lines[2] = lines[2].slice(0, -1) + '…';
  return { size, lines };
}

/**
 * 生成封面 SVG
 * @param {{title:string, category?:string, date?:string, site?:string, author?:string, slug?:string}} opts
 */
export function buildCoverSvg(opts) {
  const { title, category = '', date = '', site = '', slug = '' } = opts;
  const p = PALETTES[hashCode(String(title) + slug) % PALETTES.length];

  const padX = 84;
  const maxWidth = W - padX * 2 - 62;
  const { size, lines } = fitTitle(title, maxWidth);
  const lineHeight = Math.round(size * 1.34);
  const blockH = lines.length * lineHeight;
  const startY = Math.round(H / 2 - blockH / 2 + size * 0.78 - 18);

  const titleTspans = lines
    .map((ln, i) => `<text x="${padX + 26}" y="${startY + i * lineHeight}" font-family="${FONT}" font-size="${size}" font-weight="700" fill="#ffffff">${escapeXml(ln)}</text>`)
    .join('\n    ');

  const barTop = Math.round(startY - size * 0.74);
  const barH = Math.round((lines.length - 1) * lineHeight + size * 0.95);

  const chipSize = 24;
  const chipText = category ? String(category) : '';
  const chipW = chipText ? Math.round(textWidth(chipText, chipSize) + 44) : 0;

  const grid = [];
  for (let x = 0; x <= W; x += 60) grid.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#ffffff" stroke-opacity="0.032" stroke-width="1"/>`);
  for (let y = 0; y <= H; y += 60) grid.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#ffffff" stroke-opacity="0.032" stroke-width="1"/>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${p.from}"/>
      <stop offset="100%" stop-color="${p.to}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0%" stop-color="${p.accent}" stop-opacity="0.30"/>
      <stop offset="60%" stop-color="${p.accent}" stop-opacity="0.05"/>
      <stop offset="100%" stop-color="${p.accent}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.07"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  ${grid.join('\n  ')}
  <circle cx="${W - 60}" cy="40" r="420" fill="url(#glow)"/>
  <circle cx="40" cy="${H}" r="320" fill="url(#glow2)"/>

  <text x="${W - 64}" y="${H - 62}" text-anchor="end" font-family="${FONT}" font-size="200" font-weight="700" fill="#ffffff" fill-opacity="0.055">&lt;/&gt;</text>

  <text x="${padX}" y="96" font-family="${FONT}" font-size="22" fill="#ffffff" fill-opacity="0.45" letter-spacing="4">ARTICLE</text>
  ${date ? `<text x="${padX + 128}" y="96" font-family="${FONT}" font-size="22" fill="#ffffff" fill-opacity="0.45">${escapeXml(date)}</text>` : ''}

  <rect x="${padX}" y="${barTop}" width="6" height="${barH}" rx="3" fill="${p.accent}"/>
  ${titleTspans}

  ${chipText ? `<rect x="${padX}" y="${H - 118}" width="${chipW}" height="42" rx="21" fill="${p.accent}" fill-opacity="0.16" stroke="${p.accent}" stroke-opacity="0.55"/>` : ''}
  ${chipText ? `<text x="${padX + 22}" y="${H - 90}" font-family="${FONT}" font-size="${chipSize}" fill="${p.accent}">${escapeXml(chipText)}</text>` : ''}
  <text x="${padX + chipW + (chipText ? 22 : 0)}" y="${H - 90}" font-family="${FONT}" font-size="24" fill="#ffffff" fill-opacity="0.62">${escapeXml(site)}</text>
</svg>`;
}

/** 生成封面 PNG 文件 */
export async function writeCover(outPath, opts) {
  const svg = buildCoverSvg(opts);
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(outPath);
  return outPath;
}
