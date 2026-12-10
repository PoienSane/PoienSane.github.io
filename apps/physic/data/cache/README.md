# 题图上传目录（data/cache）

把**还没进站点的题图**直接放进这个文件夹即可。构建时会自动完成「认图 → 摆位」。

## 怎么放

- **文件名保持题库里的 hash 名**（最稳、零歧义）：`03ea11d50111f8.png`、`994a77ff9da47f.jpeg`
  题库里的引用形如 `<img src="/api/img/03ea11d50111f8.png">`，同名即命中。
- 允许放在子文件夹里（会递归扫描），也允许文件名带前后缀（如 `img_03ea11d50111f8.png`），
  但**只有唯一命中时才会采用**；一旦出现歧义就按缺图处理，宁缺勿错。
- 扩展名不同也能认：题库写 `.png`、你给的是 `.jpg/.jpeg/.webp/.gif` 时，
  匹配到同一个 hash 就会自动把页面地址改成你给的扩展名。
- 压缩包（.zip/.rar）不会被自动解压：请先解压，或把压缩包放进来后告诉我，我来处理。

## 构建时会做什么

```
data/cache/  ──┐
data/img/    ──┼─→ scripts/ingest-images.mjs ─→ data/img/<实际文件名>
physic/img/  ──┘                                 data/reports/image_map.json
                                                     │
                                scripts/prepare-data.mjs（逐张替换 <img src>）
                                                     │
                              public/data/questions.json + public/img/
                                                     │
                                        next build → publish.mjs → 仓库 physic/
```

- 逐张匹配、逐张替换：某一张缺失只会把它自己换成「题图暂未导入」占位，**不会影响同一段里的其他图**。
- 匹配不上、或同名多份内容冲突时，一律按缺图处理（留占位），绝不会拿相近的图顶替。
- 每次构建都会重建 `data/img/`，过期图片会被清掉；`physic/img/` 也随发布目录整体重建。
- 结果是幂等的：同一批图片反复构建，产出完全一致。

## 相关命令

```bash
npm run ingest     # 只做认图/入库，输出缺图、冲突、模糊匹配明细
npm run build:site # 认图 → 生成静态数据 → next build → 发布到 ../../physic
```

明细报告：`data/reports/image_ingest.json`（缺图清单、冲突清单、模糊匹配清单）。

## 注意

- 这个目录里的原始文件**不进 git**（几千张图会让仓库翻倍）。真正被托管的是构建产物 `仓库根/physic/img/`。
- 图片不要放进 `physic/data/cache/`：那是发布目录，每次发布会整体重建；放进去的会被自动拾取一次，但仍建议挪回这里。
