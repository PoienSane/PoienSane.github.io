# 题图接入（data/cache → 站点）

题库里的图片引用来自原站点接口，形如：

```html
<img src="/api/img/03ea11d50111f8.png" width="332" height="146" alt="题图" loading="lazy">
```

静态托管没有这个接口，所以要在构建期把 `src` 换成 `${BASE_PATH}/img/<实际文件名>`，
并把文件复制进发布目录。全程**逐张匹配、逐张替换**，不做整体开关。

## 目录约定

| 路径 | 作用 | 进 git |
| --- | --- | --- |
| `apps/physic/data/cache/` | 你上传的原始题图（可带子目录） | 否（`.gitignore`） |
| `apps/physic/data/img/` | 入库结果：按实际文件名存放 | 否（派生目录） |
| `apps/physic/data/reports/image_map.json` | 引用名 → 实际文件名 | 否（派生） |
| `apps/physic/data/reports/image_ingest.json` | 缺图 / 冲突 / 模糊匹配明细 | 否（派生） |
| `仓库根/physic/img/` | 真正被 GitHub Pages 托管的图片 | **是** |

`physic/img/` 同时是入库脚本的输入之一：即使换一台机器、清空了 cache，
只要发布目录里还有图片，重新构建也能完整复现（不会把已有图片弄丢）。

## 匹配规则（按顺序，宁缺勿错）

1. **完全同名**（大小写不敏感）：`03ea11d50111f8.png` → 直接用。
2. **同 hash、换扩展名**：题库写 `.png`、文件是 `.jpg/.jpeg/.webp/.gif` → 采用，并把页面地址改成实际扩展名（避免 Content-Type 不符）。
3. **唯一的前后缀匹配**：如 `img_03ea11d50111f8.png`、`03ea11d50111f8_1.png`。
   要求 hash 部分 ≥10 字符，且同长度候选唯一。
4. 以上都不成立 → **判定缺图**，构建时把这一张换成「题图暂未导入」占位块。

同名多份的处理：先按 SHA-1 折叠「字节完全相同」的副本（例如 cache 与 `data/img` 各一份）；
剩下的若仍有多个且扩展名无法区分，记为**冲突**并放弃匹配（防止张冠李戴）。

## 命令

```bash
npm run ingest      # 只认图：输出匹配/缺图/冲突/模糊明细
npm run build:site  # 认图 → 生成静态数据 → next build → 发布到 ../../physic
```

`build:site` 已内置 ingest，所以「丢图片进 cache → 重新构建」就够了。

## 自检

`prepare-data.mjs` 在写盘后会核对：

- 改写后的每个 `src` 都必须在 `data/img/` 里真实存在（不一致会警告）；
- 映射表里不存在的文件会被报出来（说明 `data/img` 与 `image_map.json` 不同步）；
- 统计写进 `stats.json`：`images_available / images_missing / images_rewritten_tags / images_ghosted_tags`。

## 版面稳定性

- `<img>` 的 `width`/`height` 属性保留，配合 `.qc img { max-width: 100%; height: auto }`：
  图片只会等比缩放，不会拉伸变形、不会顶出卡片。
- 缺图占位块 `.img-ph` 是 `inline-flex`，高度约 52px：只影响它自己占位的那一行，不会推移其它图片。
- 试卷（`.sheet`）里图片固定白底、不跟随深色主题，打印时等比缩放。

## 已验证的用例

| 场景 | 期望 | 结果 |
| --- | --- | --- |
| 完全同名 | 命中 | ✅ |
| `.png` 引用 + `.jpg` 文件 | 命中并改写为 `.jpg` | ✅ |
| 子目录 `photos/xxx.png` | 命中 | ✅ |
| 前缀 `img_xxx.png` | 唯一命中 | ✅ |
| 同名两份且内容不同 | 放弃 → 占位 | ✅ |
| 未引用的多余文件 | 忽略 | ✅ |
| 压缩包未解压 | 提示，不参与匹配 | ✅ |
| 连续构建两次 | 结果完全一致（幂等） | ✅ |
| 清空 cache 后构建 | 从 `physic/img` 还原，不丢图 | ✅ |

### 原始 HTML 缓存不是图片文件

例如 `ffabf9c0d92ccfc7f80f689065cf60a4.html` 是原题网页，里面的 `img src` 指向原站资源；它本身不包含图片像素。当前图片入库只扫描本地图片，不执行网页里的脚本、不下载外站资源，也不会把 HTML 当作题图。原流水线以**图片原始 URL 的 MD5 前 14 位**生成题库文件名，不能把网页文件名直接当图片名。若只有 HTML，没有对应图片文件，需要另行取得图片及可靠的 URL 到文件映射后才能导入；否则保持占位，避免错配。网页里有些公式本来就是图片，缺图时不能凭空还原成 KaTeX。
