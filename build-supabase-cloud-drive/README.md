# 私人云盘：从本机到 GitHub Pages

**没有注册或登录页面。** 每次打开或刷新都要输入管理员、访客密钥，或管理员创建的 8 位限时分享 / 上传 Key。普通访客只能浏览、预览和下载公开文件；限时分享 Key 只访问指定项目，限时上传 Key 只能递交文件，不能查看或下载云盘内容。上传 Key 可设置有效期和最多文件数，文件统一进入管理员的“访客文件”目录，单文件最多 50 MiB。分享下载须先由数据库预留一次授权，之后才读取私有 Storage；Key 到期或额度用尽后失效。文件夹压缩包按其中的文件分别计次。保险箱使用浏览器端 AES-GCM 加密文件名和内容；相同密码可解锁同密码文件，忘记密码无法恢复。访客不会显示使用帮助或云端自检。文件列表默认紧凑，搜索支持文件名、路径和备注。

## 最快路径：不需要终端

1. 解压 `pan-pages.zip`（内容与 `pages/` 一致）。发布时选择里面的文件，而不是整个开发工程。`index.html`、`config.js`、`island.jpg`、字体等要在同一级。不要直接双击 HTML。
2. **先备份**。打开 https://supabase.com/dashboard/project/puszufalklyryzfvdzjf ，在 Storage 下载重要文件，另存当前策略和数据库备份。原 Allow all for pan 允许绕过 UI 直接改动数据，不能用于生产。请先暂停旧客户端写入。若此项目有同名 app_health 函数、pan_files 表或其他应用使用此桶，先审查 SQL，不要直接运行。
3. Authentication → Sign In / Providers → Anonymous Sign-Ins 打开启用并 Save。匿名认证只负责在后台生成会话，不会出现账号页。无匿名登录开关时确认你在正确项目，有项目编辑权限。
4. SQL Editor → New query，粘贴 `supabase/setup.sql`（也可用压缩包中的 `setup.sql`）全文，阅读后点 Run。应显示 Success。该脚本使用 pgcrypto 摘要写入初始两把密钥，不需要手填。它把 `pan` 设为私有，移除名为 Allow all for pan 的策略，添加限制性策略，并创建文件、会话、限时分享和限时访客上传数据结构及安全函数。分享 / 上传 Key 不保存明文；用带索引的 SHA-256 摘要定位，再以 bcrypt 校验。下载先由数据库原子预留一次额度，私有 Storage RLS 只允许该路径读取；访客上传只能写入已预留的内容摘要，并由安全函数登记到统一的“访客文件”目录。已存在的文件对象不会被重写，重复执行不会重置密钥。**不要执行原来的全开放 SQL**，否则会破坏私有 bucket 限制。如果报权限错误，换项目所有者在 SQL Editor 执行，检查报错行，不要关闭 RLS。
5. 有旧文件时可另运行 `supabase/import-existing.sql`：按原对象路径建立元数据，放进默认隐藏的“原存储桶文件”文件夹，不移动源文件。名称前加短 ID 防撞名，旧目录被摊平，旧编码不会自行猜测；请手动整理和重命名，再取消隐藏。仅想公开部分内容时，将选定文件移动到非隐藏目录。导入不是备份，在此站永久删除也会删除原对象。
6. 打开 `pages/config.js`（或解压后的同名文件），确认 `CLOUD_ONLY: true` 并保存后发布；正式云端站点不得设置为 false。亦可先打开站点的“使用帮助 → 云端自检”，核对项目网址和公开密钥，点“下载云端配置”，替换原文件后重新上传。这里只能写 `sb_publishable_` 开头的公开密钥。第一次部署未准备云端且 CLOUD_ONLY 为 false 时，会明确标为“本机空间”，数据只在本浏览器 IndexedDB。本机与云端不会自动迁移，请在启用云端前下载需要保留的本机文件。浏览器成功连接过云端后，离线不会静默改用本机空间。
7. 按下文发布后访问 `https://用户名.github.io/仓库名/#/setup`，点检查连接。它检查 app_health 和桶/密钥是否就绪，不验证所有权限。关闭弹层，输入管理员密钥，侧栏应显示“云端空间”。如果是“本机空间”，请先停止上传，检查第 3 到 6 步。

## 1. 可选：安装 Node.js 和本地打开

使用上面的网页流程无需 Node。要使用 CLI，可在 https://nodejs.org/ 下载安装当前 LTS，重开终端运行 `node -v` 和 `npm -v`，应有版本号。找不到命令时重启终端或检查 PATH。进入解压目录，执行 `python3 -m http.server 8000` 或 `npx serve . -l 8000`。Windows 可用 `py -m http.server 8000`。浏览器打开 http://localhost:8000/ 。请用 localhost 或 HTTPS，Web Crypto 在普通局域网 HTTP 地址上不可用。

## 2. 可选：用 CLI 管理数据库（与上面的 SQL Editor 二选一）

开发目录带 `supabase/migrations/`。先在自己电脑该目录的上一级运行 `npx supabase login`，浏览器中核对账号并授权，回终端等待成功。若使用 MCP，首次调用也需要浏览器授权；本应用运行时不依赖 MCP 或插件。只在自己的终端设置临时数据库密码，不写入仓库或聊天。忘记密码可去 Dashboard → Database → Settings 重置，注意同步更新已有应用。

macOS（zsh）：
```sh
read -s 'SUPABASE_DB_PASSWORD?数据库密码：'; export SUPABASE_DB_PASSWORD
```
Linux（bash）：
```sh
read -rsp '数据库密码：' SUPABASE_DB_PASSWORD; export SUPABASE_DB_PASSWORD
```
Windows PowerShell：
```powershell
$secure = Read-Host '数据库密码' -AsSecureString
$env:SUPABASE_DB_PASSWORD = [System.Net.NetworkCredential]::new('', $secure).Password
```
三者都继续执行：
```sh
npx supabase link --project-ref puszufalklyryzfvdzjf
npx supabase db push --dry-run --remote
```
核对目标项目和迁移列表。若出现其他迁移或线上已有迁移历史不匹配，停止，先比对历史，不要强制修复。仅确认要执行上述变更时才运行 `npx supabase db push --yes --remote`。CLI 3.7 使用 `supabase/config.jsonc`。本地默认网址不能覆盖生产配置，因此不要直接推完整 config。IPv6 不可用时，从 Dashboard 顶部 Connect → Session pooler 选 IPv4 连接（5432），优先用网页 SQL Editor 避免在终端历史记录密码；不要用 Transaction pooler 做迁移。结束运行 `unset SUPABASE_DB_PASSWORD`，PowerShell 用 `Remove-Item Env:SUPABASE_DB_PASSWORD`，关闭终端。

## 3. 核对 Dashboard

- Authentication → Sign In / Providers：Anonymous 开启。此版无邮箱、OAuth、魔法链接流程，无需开启 Email；同项目其他服务如需邮件再单独配置 Confirm email。Authentication → URL Configuration，Site URL 和 Redirect URLs 填真实 Pages 首页完整地址，包含仓库子路径和结尾 `/`，点 Save。改域名后更新这两项。
- 若其他服务收不到验证邮件，检查垃圾箱、Auth Logs、频率限制。Authentication → Emails → SMTP Settings 中可填自己的 SMTP 服务和验证发件人。本应用不发邮件。建议核对 Authentication → Rate Limits 的匿名请求上限。开启 CAPTCHA 前必须先接入相应验证组件，本版没有提供令牌，直接打开会导致匿名认证失败。
- Storage → Buckets → pan 确认没有 Public 标记，建议单文件上限 50 MiB。Storage → Policies 检查旧策略已移除。本版用指定的 `pan`，不是规划中的 `drive` 和 `collect` 双桶。Database → Publications → supabase_realtime 核对 pan_files 已选中，没有则手动选中保存。只有管理员订阅变更，访客用刷新按钮更新列表。私有项目暂停时先点 Restore project 等待恢复。

## 4. GitHub Pages

**网页**：登录 GitHub，右上角加号 → New repository，填写仓库名（例如 pan），按套餐要求选择可用 Pages 的可见性，Create repository。点 uploading an existing file 或 Add file → Upload files，把 `pages/` **里面的文件**全部拖入，Commit changes 到 main。不要只传 zip 或把文件放在二级目录。隐藏的 .nojekyll 可通过 Add file → Create new file 补建。Settings → Pages → Build and deployment → Source 选 Deploy from a branch，Branch 选 main / (root)，Save。等待约 1 到 3 分钟，刷新 Pages 页，点 Visit site。Actions 中 pages build and deployment 应为绿色。

**Git**：新建空仓库，在独立的解压目录执行（替换用户名和仓库名）：
```sh
git init -b main
git add .
git commit -m "Publish cloud drive"
git remote add origin https://github.com/用户名/仓库名.git
git push -u origin main
```
再照上面启用 Pages。已有仓库请先 clone，在其根目录覆盖发布文件、commit、push，不要强推。源工程使用 React/Vite；只修改公开配置不需要重新构建。开发者改源码后运行 `npm ci`、`npm run build`，将新 dist 的内容作为发布文件。GitHub 端不需要安装依赖或执行构建。

## 5. 自定义域名（推荐）

同一 github.io 账号的各项目站共享浏览器存储。建议用专用账号或完全独立域名。在 Settings → Pages → Custom domain 填 `pan.example.com` 并保存。发布根目录 CNAME 文件只写该域名一行。在 DNS 控制台添加主机 pan、类型 CNAME、目标 `用户名.github.io`（不要附加仓库路径）。等待 DNS check successful 和证书就绪，勾选 Enforce HTTPS。失败时清除同名冲突记录并等待 DNS 生效。推荐先在 GitHub Settings → Pages 验证域名归属。

## 6. 首次验收

无需注册或验证邮箱。管理员上传文件、隐藏文件、移动目录并多选项目创建限时分享；设置有效期和下载次数，无痕窗口用生成的 8 位 Key 登录，确认只能看到被选项目，再验证预览不会提前消耗下载额度。另在“访客文件”页面创建限时上传 Key，设置有效期和文件数；无痕窗口输入 Key，确认只能上传，提交的文件统一出现在“访客文件”目录且其他云盘数据不可见。下载额度或上传文件数耗尽、Key 到期后都应拒绝继续访问。保险箱分别上传两个同密码文件和一个不同密码文件，列表名称应隐藏；用第一个密码解锁后只显示并可下载前两个。最后测试错密码、重载窗口和移入回收站。普通隐藏不是加密。不要拿唯一一份重要数据做测试。

## 7. 故障排查

- 白屏：不要双击文件。检查站点根目录有 index.html、config.js，Network 无 404，使用近期浏览器，允许站点数据。打开 `#/setup` 生成新公开配置，替换后刷新。
- 自检找不到 app_health：核对项目 URL、公开密钥、迁移是否提交；等 API 重载后重试。登录失败看 Anonymous、限流、网络和项目是否暂停。自检成功不等于上传策略成功。
- 上传 403：检查管理员角色、pan 桶、Storage 策略以及会话是否超过 8 小时，重新打开输入密钥。413 检查套餐、全局和桶上限。不要恢复 Allow all。中文文件名保存在数据库，上传路径是内容摘要，不要手动修改 Storage 中的文件名。
- 限时分享 Key 无法进入或下载被拒绝：确认已在云端执行当前新版 `setup.sql`，用新 Key 重试并检查有效期、额度和网络。下载授权在每次明确发起下载前预留；图片预览不会读取私有对象。文件夹压缩包按其中的文件分别计次，不要使用旧的 `#/s/` 直链。
- 访客上传 Key 无效或无法提交：先在“访客文件”页面创建新 Key；如果数据库未更新，在 SQL Editor 审核并运行 `supabase/setup.sql`。Key 只写入摘要，创建后仅显示一次；每把 Key 有效期内最多接收设定数量的文件，单文件上限 50 MiB。访客不能读取已上传对象或云盘其他文件。
- Pages 未更新：先检查 Actions 和部署分支，等待缓存更新，再用 Ctrl+Shift+R 或 Cmd+Shift+R。开发者工具 Application → Service Workers → Unregister，清理 Cache Storage 后刷新。**不要清理 IndexedDB 或所有站点数据，除非已备份本机文件。**
- 免费计划的存储、出口、邮件和暂停规则会变化，以 Dashboard 实际配额为准。链接导入依赖对方允许跨域，不支持时先下载再上传。

## 可验证范围

`tests/rls_test.sql` 是隔离环境中的基础 RLS 回归测试；必须在部署目标上运行新版 setup SQL 后，以管理员和匿名会话实测限时分享的对象级隔离、过期、下载计数与保险箱端到端加密流程。分享下载改为私有 Storage `download()` 请求而非可重放的签名 URL；仍请在目标 Supabase 项目完成浏览器验收，不要把本机构建通过等同于线上策略验证。
