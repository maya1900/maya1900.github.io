#!/usr/bin/env node
/**
 * 批量补封面 / 重做封面
 *
 *   npm run cover               给还没有 cover 的文章各生成一张封面
 *   npm run cover -- --all      所有文章重新生成（覆盖原有封面字段）
 *   npm run cover -- 某篇文章.md  只重做这一篇
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, COVERS_DIR, COVER_URL_PREFIX, readSiteConfig, displayDate, listPosts, splitFrontMatter, getField } from './lib/site.mjs';
import { writeCover } from './lib/cover.mjs';

/** 取某个字段的第一个值，兼容 `key: v` 与 `key:\n  - v` 两种写法 */
function firstValue(frontMatter, key) {
  const lines = frontMatter.split(/\r?\n/);
  const re = new RegExp(`^${key}:`);
  const i = lines.findIndex((l) => re.test(l));
  if (i < 0) return '';
  const inline = lines[i].replace(re, '').trim();
  if (inline) return inline.replace(/^\[|\]$/g, '');
  for (let j = i + 1; j < lines.length; j++) {
    const m = lines[j].match(/^\s*-\s*(.+)$/);
    if (!m) break;
    return m[1].trim();
  }
  return '';
}

function setCoverField(frontMatter, coverUrl) {
  if (/^cover:.*$/m.test(frontMatter)) {
    return frontMatter.replace(/^cover:.*$/m, `cover: ${coverUrl}`);
  }
  const lines = frontMatter.split(/\r?\n/);
  let anchor = lines.findIndex((l) => /^categories?:/.test(l));
  if (anchor < 0) anchor = lines.findIndex((l) => /^date:/.test(l) || /^tags?:/.test(l));
  let idx = anchor >= 0 ? anchor + 1 : lines.length;
  // 锚点如果是 `categories:` + 下面的 `  - xx` 数组写法，要插在整个数组之后
  if (anchor >= 0 && /^[^:]+:\s*$/.test(lines[anchor])) {
    while (idx < lines.length && /^\s*-\s/.test(lines[idx])) idx++;
  }
  lines.splice(idx, 0, `cover: ${coverUrl}`);
  return lines.join('\n');
}

async function main() {
  const argv = process.argv.slice(2);
  const all = argv.includes('--all');
  const targets = argv.filter((a) => !a.startsWith('--'));

  const site = readSiteConfig();
  fs.mkdirSync(COVERS_DIR, { recursive: true });

  let posts = listPosts();
  if (targets.length) {
    posts = posts.filter((p) => targets.some((t) => p.endsWith(t) || path.basename(p) === t || p === path.resolve(t)));
    if (!posts.length) {
      console.error('没找到匹配的文章：' + targets.join(', '));
      process.exitCode = 1;
      return;
    }
  }

  const used = new Map();
  let made = 0;
  let skipped = 0;

  for (const post of posts) {
    const text = fs.readFileSync(post, 'utf8');
    const { frontMatter, body, hasFrontMatter } = splitFrontMatter(text);
    if (!hasFrontMatter) {
      skipped++;
      continue;
    }
    const title = getField(frontMatter, 'title');
    const existing = getField(frontMatter, 'cover');
    if (existing && !all && !targets.length) {
      skipped++;
      continue;
    }
    if (!title) {
      skipped++;
      continue;
    }

    const base = path.basename(post, '.md');
    const count = (used.get(base) || 0) + 1;
    used.set(base, count);
    const slug = count > 1 ? `${base}-${count}` : base;

    // 分类可能是 `categories: js` 或 `categories:\n  - js`，没有分类就退而用第一个标签
    const cat =
      firstValue(frontMatter, 'categories?') ||
      firstValue(frontMatter, 'tags') ||
      '';

    const coverPath = path.join(COVERS_DIR, `${slug}.png`);
    await writeCover(coverPath, {
      title,
      category: cat,
      date: displayDate(getField(frontMatter, 'date')),
      site: site.title,
      author: site.author,
      slug,
    });

    const coverUrl = `${COVER_URL_PREFIX}/${slug}.png`;
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    fs.writeFileSync(
      post,
      `---${nl}${setCoverField(frontMatter, coverUrl).split('\n').join(nl)}${nl}---${nl}${body}`,
      'utf8',
    );
    made++;
    console.log(`✅ ${path.relative(ROOT, post)}  →  ${coverUrl}`);
  }

  console.log(`\n共生成 ${made} 张封面，跳过 ${skipped} 篇（已有封面或无标题）。`);
}

main().catch((e) => {
  console.error('生成失败：', e.message);
  process.exitCode = 1;
});
