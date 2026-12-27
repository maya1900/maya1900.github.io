/**
 * 与站点配置、路径、front matter 相关的小工具
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const POSTS_DIR = path.join(ROOT, 'source', '_posts');
export const COVERS_DIR = path.join(ROOT, 'source', 'covers');
export const COVER_URL_PREFIX = '/covers';

/** 读取 _config.yml 里的站点标题、作者（只做简单的顶层键解析） */
export function readSiteConfig() {
  const text = fs.readFileSync(path.join(ROOT, '_config.yml'), 'utf8');
  const pick = (key) => {
    const m = text.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'));
    return m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
  };
  return { title: pick('title'), author: pick('author'), url: pick('url') };
}

/** 读取自动分类/标签规则 */
export function readRules() {
  const file = path.join(ROOT, 'tools', 'post-rules.json');
  if (!fs.existsSync(file)) return { defaultCategory: '随笔', rules: [] };
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** 按规则从标题推断分类和标签 */
export function guessMeta(title) {
  const { defaultCategory = '随笔', defaultTags = [], rules = [] } = readRules();
  const lower = title.toLowerCase();
  const tags = new Set(defaultTags);
  let category = '';
  for (const rule of rules) {
    const hit = (rule.match || []).some((kw) => lower.includes(String(kw).toLowerCase()));
    if (!hit) continue;
    if (!category && rule.category) category = rule.category;
    for (const t of rule.tags || []) tags.add(t);
  }
  return { category: category || defaultCategory, tags: [...tags].slice(0, 5) };
}

/** 当前时间格式化成 Hexo 习惯的 'YYYY-MM-DD HH:mm:ss'（Asia/Shanghai） */
export function nowText(d = new Date()) {
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).formatToParts(d).reduce((acc, p) => ((acc[p.type] = p.value), acc), {});
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

/** 'YYYY-MM-DD HH:mm:ss' -> 'YYYY年M月D日'（封面用） */
export function displayDate(text) {
  const m = String(text).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  return `${m[1]}年${Number(m[2])}月${Number(m[3])}日`;
}

/** 日期里的年份，用于 article/<年>/ 目录 */
export function yearOf(text) {
  return String(text).slice(0, 4) || String(new Date().getFullYear());
}

/** 拆分 md 的 front matter 和正文 */
export function splitFrontMatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { frontMatter: '', body: text, hasFrontMatter: false };
  return { frontMatter: m[1], body: text.slice(m[0].length), hasFrontMatter: true };
}

/** 从 front matter 文本里取某个单行字段的值 */
export function getField(frontMatter, key) {
  const line = frontMatter.split(/\r?\n/).find((l) => new RegExp(`^${key}:`).test(l));
  if (!line) return '';
  return line.replace(new RegExp(`^${key}:`), '').trim();
}

export function listPosts() {
  const out = [];
  const walk = (dir) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) walk(full);
      else if (item.isFile() && item.name.endsWith('.md')) out.push(full);
    }
  };
  if (fs.existsSync(POSTS_DIR)) walk(POSTS_DIR);
  return out;
}
