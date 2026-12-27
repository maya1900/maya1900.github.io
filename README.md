博客1

构建：npm run clean && npm run build
预览：npm run server
发布：npm run latest

目前是github actions，推送代码就行

## 写文章（只需要写标题和正文）

```bash
npm run new -- "文章标题"
```

会生成：

- 文章：`source/_posts/article/<年>/<拼音slug>.md`（front matter 已填好，正文骨架在文件里）
- 封面：`source/covers/<slug>.png`（1200×630，配色随标题变化）

然后打开 md 写标题和正文，`git push` 到 `hexo` 分支，CI 自动构建发布。

可选参数：

| 参数 | 作用 |
| --- | --- |
| `-t 标签1,标签2` | 指定标签，不写就按规则自动判断 |
| `-c 分类` | 指定分类，不写就按规则自动判断 |
| `-s 自定义slug` | 自定义文件名/URL，不写就用标题拼音 |
| `--date "2026-01-01 10:00:00"` | 指定时间，不写就是当前时间 |
| `--no-cover` | 不生成封面 |
| `--no-open` | 生成后不用 VS Code 打开 |

分类和标签怎么自动判断：改 `tools/post-rules.json` 里的关键词规则即可，第一个命中的规则定分类，所有命中的关键词合并成标签。

## 封面相关

```bash
npm run cover              # 给还没有 cover 的文章补封面
npm run cover -- --all     # 所有文章重做封面
npm run cover -- 某篇.md    # 只重做这一篇（改了标题以后用）
```

封面图在 `source/covers/`，要提交到仓库（CI 构建时直接用，不在 CI 里现画）。
字体用的是系统里的微软雅黑，换机器跑封面脚本时建议确认有中文字体。

## 删除文章

```bash
npm run rm -- 慢查询        # 标题/文件名/slug 都能模糊匹配，会先列出来让你确认
npm run rm -- 慢查询 -y     # 不确认直接删
npm run rm -- 慢查询 --list  # 只看匹配到哪几篇，不删
```

会同时删掉 `source/covers/` 里自动生成的封面（远程图床的封面不动），匹配到多篇时会要求写得更具体。删完记得提交。

