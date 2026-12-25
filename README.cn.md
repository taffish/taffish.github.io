# TAFFISH Hub

[English](README.md) · [网站](https://taffish.github.io/) · [TAFFISH 官网](https://taffish.com/) · [AI 阅读约定](AI-CONTRACT.md)

按应用、任务、命令或参数查找工具和工作流，选择完整包装版本，查看安装方式、依赖、平台与测试记录。界面支持中英文，原版帮助保持英文。命令生成器只提供可编辑草稿，不读取本地输入，也不运行软件。

## 使用与数据来源

- 中英文入口分别是 `/zh/` 和 `/en/`。旧站首页、`/browse/` 和 `/flows/` 继续识别语言与列表偏好，链接显式指定的语言优先。原工作流专题和示例报告保留原址。
- 无脚本阅读从 `/llms.txt` 或 `/ai/{app}/index.json` 开始。相对链接按声明文件自身位置解析；使用前核对完整版本、来源和摘要。
- 只读 HTML 时，从首页的「AI 阅读入口」进入[应用目录](https://taffish.github.io/zh/ai/)或[按任务查找](https://taffish.github.io/zh/ai/tasks/)。双语任务目录复用搜索结果，用法线索指向一个匹配版本与命令原文；仅简介匹配不代表确认支持。版本页只展示部分参数，不是完整调用。
- 构建时固定 [TAFFISH Index](https://github.com/taffish/taffish-index) 提交及其指定的 [Interface Catalog](https://github.com/taffish/interface-catalog) 快照。每版只认一个绑定：随包原件、库内单版压缩包或明确缺件。核实为 ready 的正式英文 help-v1 才生成结构化指南；缺件保留本版资料，不借用别版。绑定不明或核验失败会中止构建。
- 来源与覆盖率见 `/build-receipt.json`。`bindings_verified` 表示已声明的绑定均核实，不等于全库已有描述。普通新版本进入 Index 后自动收录；教学页、流程图和公开报告另行维护。

## 构建和验证

使用 Node.js 24，需能访问 GitHub API 和 raw；可选只读 `GITHUB_TOKEN`，无需安装 npm 依赖。

```sh
node build.mjs --live --cold
node tests/full.mjs
node serve.mjs
```

打开[本地预览](http://127.0.0.1:49864/zh/)，在另一终端使用 Chrome 执行 `node browser/check.mjs`（[验收说明](browser/README.md)）。日常运行 `node build.mjs --live` 复用核实过的输入。本地构建标记 `localOnly: true`，工作目录、浏览器配置、验收记录独立于源码。

## 自动更新和部署

使用 [Pages 工作流](.github/workflows/hub-pages.yml)时，发布来源应为 **GitHub Actions**，而非源码分支。main 推送与 PR 均检查，手动运行默认仅校验（`check_only`）；勾选 `cold_cache` 从空缓存验证。只有正式仓库的 main 在 `HUB_PAGES_ENABLED=true` 时才可部署，上传目录仅为校验后的 `.work/github/current/site`。

[Index 配置通知](https://github.com/taffish/taffish-index/blob/main/README.cn.md#发布后通知-hub)后，每次成功发布新索引都会请求本工作流在 `main` 上检查更新。该请求使用 `workflow_dispatch`，设置 `index_refresh=true`、`check_only=false`，沿用默认的 `cold_cache=false`。普通手动运行保留默认选项即可。仅校验或冷缓存复验都会执行完整检查。Hub 无需保存跨仓库密钥。

收到通知和每小时第 43 分钟（UTC）的定时检查都会对比最新 Index 与**已上线**收据。仅生成时间变化可沿用上次构建。新增应用、版本、绑定、参数库修订或生成器变更会进入验证。部署前再次核对两个仓库的最新提交。通知缺失时仍有定时检查，错误输入不替换站点，部署失败可重试。

上线后可查看 [Pages 运行记录](https://github.com/taffish/taffish.github.io/actions/workflows/hub-pages.yml)和[公开收据](https://taffish.github.io/build-receipt.json)。在与发布版一致的源码下用 `node health.mjs` 独立核对最近一次已结束的定时运行和公开收据。[GitHub 定时任务](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)可能延迟或被停用，检查命令只读，不会自动启用任务。

## 论文、联系与许可

Kaiyuan Han et al. [TAFFISH: shell-native command-level reproducibility for bioinformatics](https://doi.org/10.1093/bioinformatics/btag825). *Bioinformatics*. 2026;42(12):btag825.

联系：[support@taffish.com](mailto:support@taffish.com)

网站代码采用 [Apache-2.0](LICENSE)，网站原创文本与文档采用 [CC BY 4.0](CONTENT-LICENSE)。另见 [Index 数据许可](shells/index-license.txt)、[Interface Catalog 许可](shells/catalog-license.txt)和[图标声明](portal/static/assets/official/lucide-LICENSE.txt)。软件、描述、示例报告及第三方材料各自适用原来源的许可和署名要求。
