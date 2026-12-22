# ai-writing-checkup

中文写作的 AI 味自查、打分与改写 skill：先定事实锚点 → 起草 → 扫 28 条检查项 → 只做保真最小改动 → 交付。

de-ai-gate 是这个 skill 的一环：写作前读 `SKILL.md`，写完后用 `gate.mjs` 验收。

## 文件

- [`skills/ai-writing-checkup/SKILL.md`](skills/ai-writing-checkup/SKILL.md) — skill 正文，入口。
- [`skills/ai-writing-checkup/evals/`](skills/ai-writing-checkup/evals/) — 32 条样例、`run-skill-eval.mjs`、记录模板。
- [`skills/ai-writing-checkup/CHANGELOG.md`](skills/ai-writing-checkup/CHANGELOG.md) — 变更记录。
- [`gate.mjs`](gate.mjs) — de-ai-gate，本 skill 的检查环（命令行）：与 skill 的 14 条可机械计分项同源。
- [`docs/AI-TERMS.zh.md`](docs/AI-TERMS.zh.md) — 词表来源、证据强弱与取舍。
- [`test/gate.test.mjs`](test/gate.test.mjs) — 检查脚本的单元测试。

## 使用这个 skill

把 `skills/ai-writing-checkup/` 整个目录放进你的 agent skills 目录，新会话用 `/skill` 确认 `ai-writing-checkup` 已列出（`SKILL.md` 的 frontmatter 有 `name` 和 `description`），然后按 `SKILL.md` 的五步工作流做。

## de-ai-gate：本 skill 的检查环

需要 Node.js 18+，无第三方依赖。

```bash
node gate.mjs draft.md
node gate.mjs - < draft.md
```

Windows PowerShell：`Get-Content -Raw draft.md | node gate.mjs -`

退出码：`0` 通过，`1` 拦截，`2` 输入或参数错误。stdout 是 JSON，包含 `ok`、`verdict`、`score`、`violations`、`warnings`、`spans`。

可选参数：

```text
--threshold 1.5          分数达到多少就拦截
--categories 3           命中多少个类别就拦截
--no-mask-blockquotes    不忽略引用块
```

`autoRepair(input, options)` 也可以从脚本导入，返回删词后的文本、删除记录和复检结果；它只做可证明安全的字面删除，并且每次都会重新过同一套 gate。

## 测试

```bash
node test/gate.test.mjs
node skills/ai-writing-checkup/evals/run-skill-eval.mjs
```

## 跨平台

- `gate.mjs` 与测试：Node.js 18+ 纯 ESM，无第三方依赖，路径走 `node:path` + `node:url`，换行由 `normalizeGateText` 统一。Windows 与 Linux（WSL Ubuntu 22.04，Node 24.22.3）已实测通过；macOS 未实测 [static]。
- 文档命令统一用 `/` 路径，Windows PowerShell 的 `.\` 写法另行给出。
- `.github/workflows/ci.yml` 在 ubuntu-latest / windows-latest / macos-latest × Node 18/20/22 的矩阵上跑同一套命令。

## License

MIT，见 [`LICENSE`](LICENSE)。
