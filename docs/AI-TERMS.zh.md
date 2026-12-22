# 多模型 AI 高频词：来源、取舍和边界

2026-12-22 检索。这里的“AI 高频词”是写作风格线索，不是作者归属证据，更不是可靠的 AI 检测器。

## 来源

| 来源 | 页面里有什么 | 在本项目中的用途 |
|---|---|---|
| [Wikipedia: Signs of AI writing](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing) | 按 GPT 世代整理的英文词频观察，以及“高密度词不等于唯一证据”的提醒 | F27 的英文整句口头禅、F28 的英文高频词簇；没有单独采信 `crucial`、`landscape` 等通用词 |
| [Wikipedia: AI生成文的特徵](https://zh.wikipedia.org/wiki/Wikipedia:AI%E7%94%9F%E6%88%90%E6%96%87%E7%9A%84%E7%89%B9%E5%BE%B5) | 中文维基的对照观察 | 和中文来源交叉核对，不把单凭频率的现象当作定论 |
| [PromptPlay: AI Slop Words List by Model](https://promptplay.io/guides/ai-slop-words-list-by-model) | 社区整理的 Claude、ChatGPT、Gemini、Grok、DeepSeek 等词句样本及来源链接 | F27 的 Claude / ChatGPT 口头禅，以及 F28 的跨模型英文词；DeepSeek 小说角色扮演句只作观察，没有硬编码进通用门禁 |
| [Claudisms](https://claudisms.ai/) | Claude 英文套话的社区禁用表 | 用来核对 Claude 词句，补充 F27 |
| [Use AI Writer：AI words to avoid](https://www.useaiwriter.com/articles/zh/ai-words-to-avoid-2026) | 中文开场、空词、黑话、过渡词和互动式套话分组 | F24 的中文大词和黑话，F25 的“让我们……”和元叙述，F26 的“希望对你有所帮助”式收尾 |
| [tone-terms-zh](https://bahayonghang.github.io/academic-writing-skills/zh/skills/latex-thesis-zh/resources/references/deai/tone-terms-zh.html) | 带频次阈值的学术中文词表，并引用语料研究 | 帮我们判断哪些词太常见、不适合单独记分；F25 的连接词与套话从此处核对 |
| [stop-slop-zh](https://github.com/KamiOrz/stop-slop-zh) | 中文套话表、句式表、结构表和改写原则 | F01/F03/F24/F25 的扩充，例如“值得注意的是”“不仅……更是……” |
| [reduce-ai-flavor-zh](https://github.com/xiaoqing-dev/reduce-ai-flavor-zh) | 中文黑话、名物化、翻译腔和结尾套话 | F24 的大词黑话；保留“改写而非一律删除”的思路 |
| [humanizer-zh](https://github.com/EchoInCode26/humanizer-zh) | 面向中文 Claude 聊天的 AI 腔规则 | 核对 F25、F26 的助手式口吻 |
| [DeepSeek V4 八股禁用表](https://github.com/Sunny-Sky77/deepseek-novel-forge-skill) | 网文场景的 DeepSeek V4 句式、弱化副词、动作套话 | 只作小说写作用例参考；`喉结滚动`、`稳稳接住` 等高度依赖体裁，未加入通用门禁 |
| [de-ai-writing 原技能](https://github.com/makarkee/de-ai-writing) | 原 F01–F23 清单和计分思路 | 现有 F01–F22 的基础；新增词表不冒充原技能的科学结论 |
| [说人话 / shuorenhua](https://github.com/MrGeDiao/shuorenhua) | 改稿时“一个字也可能让关系反转”的案例 | 支持保真优先：宁可拒绝补丁，也不默认重写主语、数字和承诺方向 |

这些来源的证据强度差别很大。英文维基是编辑对公开语料的观察，社区词表多是个人体验或限定样本，tone-terms-zh 的阈值有语料研究支撑但也依赖语域。中文的“某模型专属词”公开证据更弱。词表会随模型版本、提示、语言和任务变化。

## 纳入了什么

- **F24 大词黑话簇**：同段至少 3 个不同词才触发，例如 `赋能`、`闭环`、`底层逻辑`、`抓手`、`颠覆性`。这样不会因为一个 `痛点` 或 `生态` 就判错，但同一段出现大量营销黑话会被拦。
- **F25 清嗓子式铺垫与元叙述**：`在当今……时代`、`随着……的发展`、`值得注意的是`、`综上所述`、`本文旨在`。每个 0.75 分，单个只记提示；两个不同用法达到默认拦截线。
- **F26 助手口吻**：`希望对你有所帮助`、`如果你还有其他问题`、`需要我帮你`、`以下是详细步骤`。每处 0.8 分，两个达到默认拦截线。
- **F27 跨模型英文口头禅**：`Let's dive in`、`deep dive`、`Here's the thing`、`You're absolutely right`、`one honest caveat`、`sit with it`、`that tracks`、`both can be true` 等。每处 0.5 分，三处才会被默认拦下。
- **F28 英文 AI 高频词簇**：同段至少 3 个不同词干才触发，如 `delve`、`intricate`、`pivotal`、`tapestry`、`underscore`、`testament`、`meticulous`、`foster`、`nuanced` 等。
- 同时扩充了旧规则的变体：更多句首报幕（`简单来说`、`坦白讲`、`说真的`）、更多拔高词（`从根本上看`、`究其本质`）、更多结尾（`未来可期`、`拭目以待`），以及 `不仅……更是……`、`关键不在……而在……`。

## 没纳入什么

- `重要`、`显著`、`关键`、`全面`、`深入` 和 `important`、`crucial`、`landscape` 这类通用词不单独记分，避免把正常中文、学术英文和业务写作一网打尽。
- Gemini 的 `serves as` 和引用标记不够特异；Grok 的 `causal`、`empirical`、`correlate` 在真实学术写作里太正常，没有做成硬规则。
- DeepSeek 词表中的 `A beat.`、`The house held its breath.`、`喉结滚动`、`稳稳接住` 是小说语料，混进通用中文门禁会误伤叙事写作；只保留在参考范围内。
- 不根据词表推断“这是哪个模型写的”。所有规则只说“像某种被整理出来的 AI 腔”，不建议当作作者归因。

## 词条在哪里

完整规则在 [`gate.mjs`](../gate.mjs) 的 `F24_TERMS`、`F25_PATTERNS`、`F26_PATTERNS`、`F27_PATTERNS`、`F28_TERMS` 里；命中样例和防误伤样例在 [`test/gate.test.mjs`](../test/gate.test.mjs)。改词表后重跑 `node test/gate.test.mjs` 和 `node skills/ai-writing-checkup/evals/run-skill-eval.mjs`。单一来源可能有误，更新时应记录检索日期和来源。
