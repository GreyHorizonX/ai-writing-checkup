# ai-writing-checkup evals

`cases.json` 有 32 条中文样例，`run-skill-eval.mjs` 拿它们对 `gate.mjs` 的机器规则打基线。

```powershell
node ./de-ai-gate/skills/ai-writing-checkup/evals/run-skill-eval.mjs
```

输出 `ai-writing-checkup skill eval: 32/32 cases match gate.mjs`，退出码 0。

## 字段

| 字段 | 含义 |
|---|---|
| `id` | E01 起顺序号 |
| `genre` | 文体（公众号、评论、公文、英文技术等） |
| `note` | 这条要测的规则或边界 |
| `text` | 原文 |
| `expectOk` | `runGate(text).ok` 应为 true / false |
| `expectViolations` | `runGate(text).violations` 的 id 集合（已排序） |

覆盖：F01 三次同窗与单次 warning、F02、F03、F04、F07、F08、F10、F12、F22、F24–F28 词簇；围栏代码 / 行内代码 / URL / HTML 注释 / 少数引用块的豁免；整篇引用不豁免；同段三词才计分的边界。21 条 `expectOk: true`（含 8 条只到 warning 的），11 条 `expectOk: false`。

## 边界

- 这里只验 `gate.mjs` 的 14 类机器规则与样例一致；不是人的阅读评分，不是 AI 作者检测。
- 改了 `gate.mjs` 的阈值或词表就重跑；挂掉说明样例或规则要一起改。
- 换模型、换提示词后，这套基线不会变——它不测模型输出，只测规则。

## 端到端评测（人工做，记录模板见 outcomes-template.json）

1. 取 `cases.json` 的 32 条，各跑两遍：带 `ai-writing-checkup` skill 与不带 skill，各 2 个模型 × 2 个温度。
2. 每条由 2 名评分员匿名牌，按 skill 的 10 分制打分，记 `scoreBefore` / `scoreAfter`。
3. 同时记 `faithfulnessPass`：数字、日期、人名机构、引文是否都与原文一致。
4. 汇总：平均分差、忠实率、分歧条 id；换模型后重跑同表。
5. 不要用 GPTZero 等检测器当判据；Liang 等 2023 已证明它偏。
