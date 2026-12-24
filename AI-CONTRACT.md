# Hub 公开查询约定 · App Reader

只读 HTML 时，从首页进入 `/{lang}/ai/`（`lang` 为 `zh` 或 `en`），按应用选择完整版本；
或从 `/{lang}/ai/tasks/` 按中英文任务查找。与网页搜索共用词表与排序，每个任务对每个应用列一条线索。
`data-level="usage"` 指向一个匹配的版本及命令原文，`metadata` 仅匹配简介或标签。未列出不表示不支持。
版本页的代表用法只列部分参数与原始 CWL 类型；完整条件、示例和绑定仍以对应版本的原文为准。
当阅读工具无法打开 JSON 或 Markdown 时，仅报告可见事实；不要把读取失败当作 `missing`。

按任务找流程：从本站 `llms.txt` 读取 `data/flow-directory.json`（`hub-flow-directory/1`），
在 `groups[].flows[]` 查找方向、角色、标题、代表输入与产物。按该 JSON 自身的位置解析 `directory`，
再从 App 目录选择精确包装版。已知 App 时可直接读 App 目录，不必绕路。
`version` 是展示版，只有 `default=true` 才是默认版；`versions` 是收录数。`inputs` 不是必填清单，
空数组仅表示未列举格式。`report_versions` 是报告所在版本的线索，不表示其他版本也有报告。
以本次构建收据、版本目录与该版原文为准，不能把分类当作执行约束、兼容性或测试结论。

示例报告：从 `/ai/{app}/index.json` 的精确版本行读取可选 `example_reports[]`（英文
`title`、绝对 HTTPS `url`、文件 `bytes`、主辅 `kind=main|supplement`、角色
`role=workflow|compiler`）。两种角色分别指该版生产流程结果、汇编报告，不是两次独立验证。
只有用户需要查看案例才访问站外公开报告，不携带本地数据。未提供字段不意味着不能生成报告；
不得用示例代替实际运行结果或科学验收，也不得据此推断本机已安装。

这里的 JSON 和英文阅读页供公开检索，不是本机安装记录、MCP 返回或执行许可。
所有链接按所在文件解析（以 `/` 开头表示站点根）。始终先核对站点与
`build-receipt.json` 的来源；`localOnly=true` 的预览不是上线证明。
搜索只用公开的任务词和软件名，私人路径、数据和日志不进入网络请求。

1. 从 `/llms.txt` 的字母、主题和续页进入 App。目录不可达不代表没有收录；
   有需要时用官方 Index 的命令索引、包索引与准确来源提交的帮助。
2. `taffish-hub-app/1` 保留 `default_version`、`versions[].guide`。按完整的
   `version`（含 `-rN`）选择。只有未指定版本的新查询才参考明确的默认值；
   不用排列位置、描述新旧或完整程度代替。确认 `index_commit`、`catalog` 和仓库身份。
3. 版本项的 `command` 是未锁版命令，`versioned_launcher` 是按发行记录得到的版本化文件名，
   不是本地可用性的证明。`source_commit` 锁定包装源码；`original_help` 为该提交的帮助，
   `landing.en/zh` 为静态版本摘要，`html` 是交互页面，`guide` 是无脚本文本入口。
4. `binding` 对应 Index 的 `bundled` 或 `catalog`（无绑定为 null）。`status` 为 `package`、`catalog` 或 `missing`。未核实和冲突分别为 `unknown` 与 `conflict`，均保留上次可用站点。
   `redistribution` 单列来源判断，不能推断实际验证、完整覆盖或运行许可。
   通过 `provenance`、可选 `review` 检查来源及审阅记录。`entry_coverage` 仅为入口覆盖；
   查看各入口的规则、风险、未决条件和分维度覆盖。缺件用本版本原帮助，不借邻版。
5. `interface` 指向 gzip，`sha256` 是**解压后的原文字节**摘要，另核对 profile 与描述 revision。
   `lookup` 指向 `taffish-hub-lookup/1`，缺件为 null。核对每页的 App、版本、来源提交、
   profile、revision、sha256、status。按 `next` 读完所有 `pages`，同一入口跨页时按 id 合并。
   `entries[].id` 保留前导 #；别名只作发现，不改写基础词。`guide` 指入口原文，
   `uses` 按用法 key 给首篇位置，`parameters` 分组给出参数页与顶层输入 ID；
   每组的 `records` 与 `ids` 同序，数字对应参数页的方括号编号。跟随共享页、续页和入口检查链接，
   不猜文件名，不只读示例。共享页须匹配版本和摘要。仅收录正式英文 help-v1。
6. 转入本机前通过本地 CLI 或 MCP 重读同一版本。核对本地安装范围、仓库、启动器、来源与
   `interfaceSha256`，再核实本地返回的入口、用法与参数 ID。身份不同或缺失必须报告。
   不从网页合成本地 appRef、游标、批准或执行状态。不把示例当默认值、结果说明当实测。

本约定为增补字段，不替换旧的 Markdown 路径。发行时只用正式来源的生成物；
跨快照链接、旧缓存、同版新修订或查询中途摘要改变时，重新从对应版本目录核对。

## 构建身份与证据边界

目录中的 receipt 按声明文件解析；同一次查询固定同一副本，用 input_sha256（包含生成器身份）、generator、
index_commit、catalog 对应的 generation、preview、localOnly 对照收据。结束再核收据 payload_sha256，
变化则重新查。scope 是 catalogue-only，local_installation、local_interface 和 execution 保持 unknown。
只有精确版本行的 status=missing 才说明这次构建没有对应描述。目录请求失败、未收录或路径错误都不等于缺件。

lookup 保留旧相对路径。含共享目标的分片可另给 shared_paths，键为原相对路径，
值是从该构建根算起的路径提示；不是绝对网址。子目录镜像和文件副本优先跟随相对 URL，
或去掉提示的首个斜杠，相对同一构建的根目录解析。两者不一致时停止，不换站、不猜 ID。
命令页本身仍可能通过 Read command 跳转到共享页，不能跳过。所有相对路径均以声明链接的文件为基准。

## 复现说明与空白记录

版本项 `reproduction` 指向英文注意事项；`worksheet` 是同版空白 JSON 的可选相对 URL，
不改变 `taffish-hub-app/1`。本版构建对每个版本都生成该字段，含 `status=missing`、
`lookup=null` 的版本。模板存在不表示有参数描述、已安装或执行过。

1. 需要模板时，从精确版本行读取 `worksheet`，以声明它的 App 目录文件为基址解析。
   例如 `new URL(row.worksheet, appIndexURL)`。限定同一构建，保留镜像或离线前缀。
2. **仅字段不存在时**，按旧版从该行 `guide` 读取 `Blank local record`，以导读 URL 解析。
   旧站也没有该链接时报告无法取得模板。字段为空、目标不可读或身份不符时报告异常并重新核对，
   不猜路径、不跨站补取。网页中英文下载、Markdown 和 JSON 目录指向同一个文件。
3. 确认 `schema=hub-reproduction-worksheet/1`、`state=blank`，按上节核对 `build`；
   用 `reference` 核对 App、完整版本、仓库、来源提交、启动器和描述状态、profile、修订与摘要。
   缺描述时后三项为 null。保留公开依据，`local_only` 各叶值初始均为 null，只在本地副本填写。

`/ai/knowledge/index.md` 是方法与可复核案例入口，不属于命令语法。分清复现参考、执行日志与科学判断。

## 选择最短路径

- 已知正式 App 名：直接读 `/ai/{app}/index.json`，无需先下载全库。已知版本仍须核对目录，
  不要拼接入口名猜 Markdown 文件名。缺少本版本的描述时，只返回本版可确认的事实。
- 仅知选项或入口：由 `/llms.txt` 选择 options 或 entries 的首字母分片，区分短选项大小写。
  中文任务先查 topics/zh.md；格式与任务联合检索可直接沿比较目录走。
- 跨软件探索：`/ai/compare/index.md` → 格式与动作 → Next。逐条只对应同一版、入口和用法。
  结果是条件成立时的可能去向，不是预言。格式可能指输出，未命中也不等于软件不能做。
  条目只供初筛；比较结论必须引用所选版本的用法、适用边界和来源。以每个版本的实际资料为准。
  如果要给人分享，优先返回该版本的 landing 路径；需要进一步核查时附上可读证据链接。
