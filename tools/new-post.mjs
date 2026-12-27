#!/usr/bin/env node
/**
 * 新建文章：你只给标题，其余（目录、slug、日期、分类、标签、封面图、正文骨架）自动生成。
 *
 *   npm run new -- "重装 win11 的一些问题"
 *   npm run new -- "跨域到底是怎么回事" -t 跨域,http -c 网络 -s cors-notes
 *
 * 参数：
 *   -t, --tags     标签，逗号分隔
 *   -c, --category 分类，默认按 tools/post-rules.json 的规则从标题猜
 *   -s, --slug     自定义 slug（不填则用标题的拼音）
 *   --date         "YYYY-MM-DD HH:mm:ss"，不填则用当前时间
 *   --no-cover     不生成封面
 *   --open         生成后用编辑器打开（默认自动尝试 VS Code）
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pinyin } from 'pinyin-pro';
import {
  ROOT, POSTS_DIR, COVERS_DIR, COVER_URL_PREFIX,
  readSiteConfig, guessMeta, nowText, displayDate, yearOf,
} from './lib/site.mjs';
import { writeCover } from './lib/cover.mjs';

function parseArgs(argv) {
  const out = { positional: [], tags: null, category: null, slug: null, date: null, cover: true, open: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '-t' || a === '--tags') out.tags = next();
    else if (a === '-c' || a === '--category') out.category = next();
    else if (a === '-s' || a === '--slug') out.slug = next();
    else if (a === '--date') out.date = next();
    else if (a === '--no-cover') out.cover = false;
    else if (a === '--no-open') out.open = false;
    else if (a === '--open') out.open = true;
    else if (a === '-h' || a === '--help') out.help = true;
    else out.positional.push(a);
  }
  return out;
}

/** 标题 -> 拼音 slug：重装win11 -> zhong-zhuang-win11 */
function makeSlug(title) {
  const raw = pinyin(title, { toneType: 'none', type: 'array', nonZh: 'consecutive' }).join(' ');
  let slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug.length > 52) slug = slug.slice(0, 52).replace(/-+[^-]*$/, '');
  return slug || `post-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
}

/** slug 在 source/_posts 下不重复 */
function uniqueSlug(slug) {
  let candidate = slug;
  let i = 2;
  const exists = (s) => {
    const stack = [POSTS_DIR];
    while (stack.length) {
      const dir = stack.pop();
      for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, item.name);
        if (item.isDirectory()) stack.push(full);
        else if (item.name === `${s}.md`) return true;
      }
    }
    return false;
  };
  if (!fs.existsSync(POSTS_DIR)) return candidate;
  while (exists(candidate)) candidate = `${slug}-${i++}`;
  return candidate;
}

/** 正文骨架取自 scaffolds/post.md，去掉里面的 front matter */
function readBodyTemplate() {
  const file = path.join(ROOT, 'scaffolds', 'post.md');
  if (!fs.existsSync(file)) return '\n';
  const text = fs.readFileSync(file, 'utf8');
  const m = text.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  return m ? text.slice(m[0].length) : text;
}

const usage = `用法: npm run new -- "文章标题" [选项]

  -t, --tags      标签，逗号分隔，如 -t vue,性能
  -c, --category  分类，默认按标题关键词自动判断
  -s, --slug      自定义 slug（默认标题拼音）
  --date          "YYYY-MM-DD HH:mm:ss"（默认当前时间）
  --no-cover      不生成封面图
  --no-open       生成后不打开编辑器
`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) return console.log(usage);

  const title = args.positional.join(' ').trim();
  if (!title) {
    console.error('缺少标题。\n\n' + usage);
    process.exitCode = 1;
    return;
  }

  const site = readSiteConfig();
  const date = args.date || nowText();
  const guessed = guessMeta(title);
  const category = args.category || guessed.category;
  const tags = args.tags
    ? args.tags.split(/[,，、\s]+/).filter(Boolean)
    : [category, ...guessed.tags.filter((t) => t !== category)].filter(Boolean);

  const slug = uniqueSlug(args.slug ? makeSlug(args.slug) || args.slug : makeSlug(title));
  const dir = path.join(POSTS_DIR, 'article', yearOf(date));
  fs.mkdirSync(dir, { recursive: true });
  const postPath = path.join(dir, `${slug}.md`);

  // 封面图
  let coverUrl = '';
  if (args.cover) {
    fs.mkdirSync(COVERS_DIR, { recursive: true });
    const coverPath = path.join(COVERS_DIR, `${slug}.png`);
    await writeCover(coverPath, {
      title,
      category,
      date: displayDate(date),
      site: site.title,
      author: site.author,
      slug,
    });
    coverUrl = `${COVER_URL_PREFIX}/${slug}.png`;
  }

  const frontMatter = [
    '---',
    `title: ${title}`,
    'tags:',
    ...tags.map((t) => `  - ${t}`),
    `categories: ${category}`,
    ...(coverUrl ? [`cover: ${coverUrl}`] : []),
    `date: ${date}`,
    '---',
  ].join('\n');

  const body = readBodyTemplate().replace(/^\r?\n*/, '\n');
  fs.writeFileSync(postPath, `${frontMatter}\n${body}`, 'utf8');

  const rel = path.relative(ROOT, postPath);
  // 文章放在 source/_posts/article/<年>/ 下，Hexo 会保留这个层级作为 URL
  const urlPath = path.relative(POSTS_DIR, postPath).replace(/\\/g, '/').replace(/\.md$/, '');
  console.log(`✅ 已创建：${rel}`);
  console.log(`   分类：${category}   标签：${tags.join(', ') || '(空)'}`);
  if (coverUrl) console.log(`   封面：${path.join('source', coverUrl)}`);
  if (site.url) console.log(`   预览：${site.url.replace(/\/$/, '')}/${urlPath}/`);

  if (args.open) {
    const r = spawnSync('code', ['-g', postPath], { stdio: 'ignore', shell: true });
    if (r.status !== 0) console.log(`   提示：没找到 VS Code，手动打开这个文件即可 → ${postPath}`);
  }
}

main().catch((e) => {
  console.error('生成失败：', e.message);
  process.exitCode = 1;
});
