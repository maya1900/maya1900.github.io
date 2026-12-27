#!/usr/bin/env node
/**
 * 删除文章（连同自动生成的封面）
 *
 *   npm run rm -- 慢查询          按标题 / 文件名 / slug 模糊匹配
 *   npm run rm -- 慢查询 -y       不确认，直接删
 *   npm run rm -- --list          只列出匹配结果，不删
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { ROOT, POSTS_DIR, COVERS_DIR, COVER_URL_PREFIX, listPosts, splitFrontMatter, getField } from './lib/site.mjs';

const usage = `用法: npm run rm -- <关键字> [-y|--list]

  关键字      标题、文件名或 slug 的一部分都能匹配
  -y, --yes   不询问，直接删除
  --list      只列出匹配到的文章
`;

function describe(file) {
  const text = fs.readFileSync(file, 'utf8');
  const { frontMatter } = splitFrontMatter(text);
  return {
    file,
    rel: path.relative(ROOT, file),
    slug: path.basename(file, '.md'),
    title: getField(frontMatter, 'title') || '(无标题)',
    cover: getField(frontMatter, 'cover'),
    date: getField(frontMatter, 'date'),
  };
}

async function main() {
  const argv = process.argv.slice(2);
  const yes = argv.includes('-y') || argv.includes('--yes') || argv.includes('--force');
  const listOnly = argv.includes('--list');
  const keywords = argv.filter((a) => !a.startsWith('-'));

  if (!keywords.length) {
    console.log(usage);
    process.exitCode = 1;
    return;
  }

  const all = listPosts().map(describe);
  const hits = all.filter((p) =>
    keywords.some((k) => {
      const key = k.toLowerCase();
      return p.slug.toLowerCase().includes(key) || p.title.toLowerCase().includes(key) || p.rel.toLowerCase().includes(key);
    }),
  );

  if (!hits.length) {
    console.error(`没找到匹配「${keywords.join(' ')}」的文章，换个关键字试试。`);
    process.exitCode = 1;
    return;
  }

  console.log(`匹配到 ${hits.length} 篇：`);
  for (const h of hits) console.log(`  - ${h.rel}\n    标题：${h.title}${h.date ? `   时间：${h.date}` : ''}`);

  if (listOnly) return;

  if (hits.length > 1) {
    console.log('\n匹配到多篇，请把关键字写得更具体（或用完整文件名）再执行。');
    process.exitCode = 1;
    return;
  }

  const target = hits[0];
  if (!yes) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(`\n确认删除《${target.title}》？(y/N) `);
    rl.close();
    if (!/^y(es)?$/i.test(answer.trim())) {
      console.log('已取消。');
      return;
    }
  }

  fs.rmSync(target.file);

  // 顺手清掉自动生成的封面（远程图床的封面不动）
  let removedCover = '';
  if (target.cover.startsWith(COVER_URL_PREFIX + '/')) {
    const coverFile = path.join(COVERS_DIR, path.basename(target.cover));
    if (fs.existsSync(coverFile)) {
      fs.rmSync(coverFile);
      removedCover = path.relative(ROOT, coverFile);
    }
  }

  // 目录空了就一起删掉
  let dir = path.dirname(target.file);
  while (dir.startsWith(path.join(POSTS_DIR, 'article')) && fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir);
    dir = path.dirname(dir);
  }

  console.log(`\n🗑️ 已删除：${target.rel}`);
  if (removedCover) console.log(`   同时删除封面：${removedCover}`);
  console.log('   记得把这次删除也提交上去（git add -A && git commit && git push）。');
}

main().catch((e) => {
  console.error('删除失败：', e.message);
  process.exitCode = 1;
});
