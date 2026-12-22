#!/usr/bin/env node
/**
 * de-ai-gate — deterministic, pre-delivery checks for Chinese prose.
 *
 * This is a gate, not a classifier. It catches only high-confidence,
 * mechanically visible template patterns. Semantic judgements such as
 * "does this paragraph rebut a position nobody holds?" still need a reader.
 *
 * CLI:
 *   node gate.mjs - < draft.md
 *   node gate.mjs draft.md --json
 *   node gate.mjs draft.md --threshold 5 --categories 4
 *
 * Exit codes: 0 = pass, 1 = blocked, 2 = usage/input error.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';


export const DEFAULT_OPTIONS = Object.freeze({
  // Stricter than the source skill's "moderate" band on purpose: this gate only
  // sees a mechanical subset of the 23 features, so the remaining budget must
  // be spent on signals a script can prove. Raise this to relax the gate.
  blockScore: 1.5,
  blockCategories: 3,
  maskBlockquotes: true,
});

const F01_PATTERNS = [
  /(?:并|只)?不是[^。！？!?\n]{1,40}?[，,；;]?\s*(?:而|倒)是/gu,
  /并非[^。！？!?\n]{1,40}?[，,；;]?\s*(?:而|倒)是/gu,
  /不是[^。！？!?\n]{1,40}?[，,；;]\s*是/gu,
  /看似[^。！？!?\n]{1,40}?[，,；;]?\s*(?:实则|其实|实际上)/gu,
  /与其说[^。！？!?\n]{1,40}?[，,；;]?\s*不如说/gu,
  /不仅(?:仅)?是[^。！？!?\n]{1,40}?[，,；;]\s*(?:更是|更在于|还更是|并且是)/gu,
  /关键(?:问题|点)?(?:不在|不是)[^。！？!?\n]{1,30}?[，,；;]\s*(?:而在|而是|是)/gu,
];

const F02_TERMS = ['表面', '真正', '落点', '那条线', '这条线', '中间一环', '两头', '一层', '底层逻辑', '决定走向'];

const F03_PHRASES = [
  '先说结论', '先说答案', '先给结论', '直接说结论', '直接上结论', '先说重点',
  '先说一个', '先分两层', '先分清两层', '先分清', '一句话总结', '一句话',
  '就两点', '就三点', '先讲结论', '总结一下', '核心是', '关键在于',
  '更关键的是', '真正的关键是', '真正的关键在于', '说白了', '划重点',
  '敲黑板', '重点来了', '一言以蔽之',
  '先看结论', '先看结果', '先给答案', '直接说', '直接讲', '直接给答案',
  '简单来说', '简单讲', '通俗地讲', '通俗点说', '坦率地说', '坦白讲',
  '老实讲', '老实说', '实话实说', '说句实话', '说实在的', '说真的', '讲真',
];

const F04_PHRASES = [
  '这账我认', '这话我收下了', '我先接住', '你去，我跟', '你去，我守着',
  '睡吧，我守着', '我不拦也不催', '接得漂亮', '这话我不接', '没接你的',
  '这话是别人告诉你的，还是你自己想明白的',
];

const F07_PATTERNS = [
  [/死死(?:锁住|抓住|攥住|按住)/gu, '死死锁住/抓住'],
  [/掰开揉碎|掰碎了讲|揉碎了讲/gu, '掰开揉碎'],
  [/一刀(?:切开|劈开|切穿)/gu, '一刀切开'],
  [/[^。！？!?\n]{0,6}戳人肺管子|戳中肺管子/gu, '戳人肺管子'],
  [/(?:撕开|撕裂|劈开|剖开|切开)(?:表象|假象)/gu, '撕开表象'],
  [/狠狠(?:砸|甩|钉|按)在/gu, '狠狠砸在'],
];

const F08_PATTERNS = [
  /怕[，,]\s*但更怕/gu,
  /难过[，,]\s*但(?:更|更多的?是)/gu,
  /累[，,]\s*但(?:是)?值得/gu,
  /不是不爱了[，,]\s*是爱不起了/gu,
  /失望[，,]\s*但更(?:多的是)?/gu,
];

const F10_PATTERNS = [
  /既要[^。！？!?\n]{1,45}?[，,；;]?\s*(?:也|又|更)(?:要|不能|不应|不可|得)/gu,
];

const F12_TERMS = [
  '本质上', '归根结底', '归根到底', '归根结蒂', '说到底', '究其根本', '究其本质',
  '从本质上', '从本质上讲', '从根本上看', '从根本上说', '从根本上讲',
];

const F22_ENDING = /(?:你值得|愿你|愿我们|未来可期|未来可待|未来值得期待|前景可期|大有可为|拭目以待|相信在不久的将来)[^\n。！？!?]{0,50}[。！!～~]?\s*$/u;

/**
 * F24–F28 were added after reviewing public AI-writing word lists. They are
 * deliberately cluster-based or multi-word based: common individual words such
 * as 重要, 关键 or "important" are not enough to flag a text. The source notes
 * and the reason each group exists live in docs/AI-TERMS.zh.md.
 */
const F24_TERMS = [
  '赋能', '闭环', '底层逻辑', '抓手', '颗粒度', '痛点', '赛道', '打法', '心智',
  '护城河', '范式转变', '组合拳', '拉通', '全链路', '全场景', '无缝衔接',
  '无缝整合', '一站式', '颠覆性', '革命性', '颠覆式', '史无前例', '无与伦比',
  '不可替代', '不可或缺', '至关重要', '意义重大', '影响深远', '无限可能',
  '改变游戏规则', '提升到新高度', '释放潜能', '释放潜力', '解锁潜能',
  '解锁潜力', '激发潜能', '激发潜力', '价值最大化', '新高度', '新范式',
  '新格局', '新篇章', '跨越式', '井喷式', '爆发式', '新高地', '新赛道',
  '生态闭环', '生态体系', '生态位', '多维度', '全方位', '立体化',
];

const F25_PATTERNS = [
  /随着[^。！？!?\n]{1,26}?(?:的)?(?:飞速|快速|迅猛|持续|不断)?(?:发展|进步|普及|到来|崛起)/gu,
  /在当今[^。！？!?\n]{0,18}?(?:时代|社会|世界)/gu,
  /(?:在|于)这个[^。！？!?\n]{0,15}?的时代/gu,
  /在[^。！？!?\n]{0,18}?的大背景下/gu,
  /面对日益(?:复杂|激烈|严峻|多变)的[^。！？!?\n]{0,20}/gu,
  /在(?:数字化|智能化|信息化|互联网|移动互联网)时代/gu,
  /(?:值得(?:注意|一提|指出|说明)的是|不得不提的是|正如我们所知|众所周知|有目共睹|毋庸置疑|毫无疑问|显而易见|不难发现|不难看出)/gu,
  /(?:综上所述|总而言之|总的来说|一言以蔽之|由此可见|换句话说|换言之|也就是说|从某种意义上(?:上)?来说|在一定程度上|从本质上讲)/gu,
  /(?:本文旨在|本文共分为|本部分将|下文将(?:详细)?介绍|接下来我们(?:将)?探讨|在深入探讨之前|让我们(?:先)?(?:来看|看看|一起)|试想一下|试问|不妨思考一下)/gu,
  /(?:让我们(?:深入|探索|拆解|开始)|如果你愿意|我们可以进一步)/gu,
];

const F26_PATTERNS = [
  /希望(?:这|以上|本|该)?(?:篇|个|份)?(?:回答|内容|信息|分析|建议|方案)?(?:能|可以|会)?(?:对(?:你|您))?(?:有所)?帮助/gu,
  /希望(?:这|它|以上)?(?:能|可以)?帮到(?:你|您)/gu,
  /(?:如果|若)(?:你|您)(?:还有|还|有)(?:任何|其他|别的|什么)?(?:问题|疑问|需要)/gu,
  /(?:如果|若)(?:你|您)想(?:要)?(?:的)?的话?[，,]?(?:我|可以)/gu,
  /需要我(?:再|继续|进一步|帮你|为你)/gu,
  /要不要我(?:再|继续|进一步|帮你|为你)/gu,
  /(?:如果|若)需要(?:的)?(?:话)?[，,]?(?:我|随时|可以)/gu,
  /请(?:你|您)?随时(?:告诉|说|问|找我)/gu,
  /以下是(?:完整|详细|具体|简要)?(?:的)?(?:回答|内容|步骤|方案|分析|总结|介绍)/gu,
  /当然可以[！!。，,]?/gu,
  /很高兴(?:帮到|为你|认识)/gu,
  /(?:你|您)想让我(?:再)?[^。！？!?\n]{0,20}吗[？?]/gu,
];

/**
 * A small subset of the community "slop" lists that is distinctive as a whole
 * phrase. A lone "load-bearing" in an engineering document is not a verdict;
 * three of these phrases in one reply is. Model labels are only provenance
 * hints from those lists, not authorship attribution.
 */
const F27_PATTERNS = [
  /\b(?:let(?:'|’)s|let us)\s+(?:dive|delve)\s+(?:in|into)\b/giu,
  /\bdeep dive\b/giu,
  /\b(?:rich|vibrant) tapestry\b/giu,
  /\ba testament to\b/giu,
  /\bstark contrast\b/giu,
  /\bever[- ]evolving landscape\b/giu,
  /\bin today(?:'|’)s (?:fast[- ]paced )?(?:world|era|age|landscape)\b/giu,
  /\bunlock(?:ing|s|ed)? (?:the |your |its )?(?:full )?potential\b/giu,
  /\bhere(?:'|’)s (?:the thing|the kicker)\b/giu,
  /\b(?:and )?here(?:'|’)s why it (?:works|matters)\b/giu,
  /\bwhy it matters\b/giu,
  /\blet me walk you through\b/giu,
  /\bwithout further ado\b/giu,
  /\blet that sink in\b/giu,
  /\bread that again\b/giu,
  /\bmake no mistake\b/giu,
  /\bthe real question is\b/giu,
  /\bi hope this helps\b/giu,
  /\bshould i continue\b/giu,
  /\bdespite these challenges\b/giu,
  /\bdiverse array\b/giu,
  /\bthe future looks bright\b/giu,
  /\bindelible mark\b/giu,
  /\b(?:one|an?) honest caveat\b/giu,
  /\bgently push(?:es|ing|ed)? back\b/giu,
  /\bthat tracks\b/giu,
  /\bboth can be true\b/giu,
  /\bgenuinely uncertain\b/giu,
  /\byou(?:'|’)re absolutely right\b/giu,
  /\bgood catch\b/giu,
  /\b(?:let me |let(?:'|’)s )?sit with (?:it|that)\b/giu,
  /\blet(?:'|’)s break (?:this|it) down\b/giu,
  /\bhere(?:'|’)s a (?:quick|simple|detailed|straightforward)?\s*breakdown\b/giu,
  /\bthe house held its breath\b/giu,
  /\bbreath hitches\b/giu,
  /\bthe scent of ozone\b/giu,
  /\blike a live wire\b/giu,
  /\ba beat\b/giu,
];

const F28_TERMS = [
  ['delve', /\bdelv(?:e|es|ed|ing)\b/giu],
  ['tapestry', /\btapestry\b/giu],
  ['testament', /\btestament\b/giu],
  ['pivotal', /\bpivotal\b/giu],
  ['underscore', /\bunderscor(?:e|es|ed|ing)\b/giu],
  ['intricate', /\bintricat(?:e|es|ies|acy)\b/giu],
  ['interplay', /\binterplay\b/giu],
  ['meticulous', /\bmeticulous(?:ly)?\b/giu],
  ['vibrant', /\bvibrant\b/giu],
  ['showcase', /\bshowcas(?:e|es|ed|ing)\b/giu],
  ['foster', /\bfoster(?:s|ed|ing)?\b/giu],
  ['bolster', /\bbolster(?:s|ed|ing)?\b/giu],
  ['garner', /\bgarner(?:s|ed|ing)?\b/giu],
  ['enduring', /\benduring\b/giu],
  ['multifaceted', /\bmultifaceted\b/giu],
  ['ever-evolving', /\bever[- ]evolving\b/giu],
  ['nuanced', /\bnuanced\b/giu],
  ['transformative', /\btransformative\b/giu],
  ['holistic', /\bholistic\b/giu],
];

const RULE_NAMES = {
  F01: '翻案腔与虚空立靶',
  F02: '占位符搭出的抽象逻辑句',
  F03: '预告式开头与报幕腔',
  F04: '承诺腔、陪伴腔与导师腔',
  F07: '重动词配抽象宾语',
  F08: '情绪跳步与过于光滑的情绪曲线',
  F10: '完美端水与零犹豫防御',
  F12: '硬拔高与概念包装',
  F22: '“你值得”式祝福结尾',
  F24: '大词黑话与营销腔簇',
  F25: '清嗓子式铺垫与元叙述',
  F26: '助手口吻与互动邀请',
  F27: '跨模型英文口头禅',
  F28: '英文 AI 高频词簇',
};

const RULE_FIXES = {
  F01: '没有真实对立就删掉翻转结构，保留原句后半段的结论；真有分歧时，写明是谁的观点、原话是什么、哪里不成立。',
  F02: '删掉关系词搭的骨架，写清具体的人做了什么、结果如何、依据是什么。',
  F03: '删掉预告语，直接进入内容；不要先报幕再讲。',
  F04: '去掉陪伴、认错和导师式点评，直接回应问题。',
  F07: '换回普通、准确的动词，把力气用在事实和论证上。',
  F08: '情绪停在实际感受处，不要自动接升华、转折或结论。',
  F10: '直接给出判断和适用条件；需要让步时只让一次，不堆“既要……也要……”。',
  F12: '删掉抬高语气的总括词；能说具体结论就说具体结论。',
  F22: '删掉鸡汤式收尾，在最后一个实质性观点处结束。',
  F24: '把大词落回具体动作、对象和结果；删掉没有信息量的形容词。',
  F25: '删掉背景铺垫、套话过渡和介绍文章自身的句子，直接进入事实或判断。',
  F26: '删掉客服式收尾和继续互动的邀请，在最后一个实质结论处结束。',
  F27: '删掉英文套话，保留真实专名、术语和引用；需要具体表述时用普通动词。',
  F28: '降低英文大词的密度，换成具体名词和动作；确属技术术语的保留。',
};

/** A fatal problem with the input supplied to the command line. */
export class GateInputError extends Error {}

function round1(value) {
  return Math.round(value * 10) / 10;
}

/** Normalize newlines without changing character order beyond CR removal. */
export function normalizeGateText(input) {
  return input.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n');
}

function nonSpacePrefix(text) {
  const prefix = new Array(text.length + 1);
  prefix[0] = 0;
  for (let i = 0; i < text.length; i += 1) {
    prefix[i + 1] = prefix[i] + (/\s/u.test(text[i]) ? 0 : 1);
  }
  return prefix;
}

function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

function lineAt(text, starts, index) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (starts[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

function maskRange(text, start, end, chars) {
  for (let i = start; i < end; i += 1) {
    if (chars[i] !== '\n') chars[i] = ' ';
  }
}

function maskFencedBlocks(text, chars) {
  let fence = null;
  let offset = 0;
  const lines = text.split('\n');
  for (const line of lines) {
    const start = offset;
    const end = offset + line.length;
    if (fence === null) {
      const open = line.match(/^ {0,3}(`{3,}|~{3,})/u);
      if (open) {
        fence = { char: open[1][0], length: open[1].length };
        maskRange(text, start, end, chars);
      }
    } else {
      maskRange(text, start, end, chars);
      const close = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/u);
      if (close && close[1][0] === fence.char && close[1].length >= fence.length) fence = null;
    }
    offset = end + 1;
  }
}

function maskFrontMatter(text, chars) {
  if (!text.startsWith('---\n')) return;
  const close = text.indexOf('\n---\n', 4);
  if (close === -1) return;
  maskRange(text, 0, close + 5, chars);
}

function maskBlockquotes(text, chars) {
  const lines = text.split('\n');
  const ranges = [];
  let offset = 0;
  let quotedNonSpace = 0;
  let totalNonSpace = 0;
  for (const line of lines) {
    const isQuote = /^\s{0,3}>/u.test(line);
    const count = line.replace(/\s/gu, '').length;
    totalNonSpace += count;
    if (isQuote) {
      quotedNonSpace += count;
      ranges.push([offset, offset + line.length]);
    }
    offset += line.length + 1;
  }
  // An entire answer wrapped in blockquotes is treated as the answer, not as
  // an excerpt. Only ignore quoted blocks when they are a minority of the text.
  if (totalNonSpace === 0 || quotedNonSpace / totalNonSpace > 0.6) return;
  for (const [start, end] of ranges) maskRange(text, start, end, chars);
}

function buildMaskedText(raw, options) {
  // Use UTF-16 code units so indexes line up with regex match indexes.
  const chars = raw.split('');
  maskFrontMatter(raw, chars);
  maskFencedBlocks(raw, chars);

  let working = chars.join('');
  if (options.maskBlockquotes) {
    maskBlockquotes(working, chars);
    working = chars.join('');
  }

  const maskRegex = (pattern) => {
    for (const match of working.matchAll(pattern)) {
      maskRange(raw, match.index, match.index + match[0].length, chars);
      working = chars.join('');
    }
  };
  maskRegex(/<!--[\s\S]*?-->/gu);
  maskRegex(/https?:\/\/[^\s<>)\]]+/gu);
  maskRegex(/(`+)[^\n]*?\1/gu);
  return chars.join('');
}

function mergedMatches(text, regexes) {
  const raw = [];
  for (const pattern of regexes) {
    for (const match of text.matchAll(pattern)) {
      if (match[0].length > 0) raw.push({ index: match.index, end: match.index + match[0].length, text: match[0] });
    }
  }
  raw.sort((a, b) => a.index - b.index || b.end - a.end);
  const merged = [];
  for (const match of raw) {
    const last = merged.at(-1);
    if (last && match.index < last.end) {
      last.end = Math.max(last.end, match.end);
      last.text = text.slice(last.index, last.end);
    } else {
      merged.push({ ...match });
    }
  }
  return merged;
}

function regexHitsWithLabels(text, entries) {
  const hits = [];
  for (const [label, pattern] of entries) {
    for (const match of text.matchAll(pattern)) {
      if (match[0].length === 0) continue;
      hits.push({
        index: match.index,
        end: match.index + match[0].length,
        text: match[0],
        label,
      });
    }
  }
  hits.sort((a, b) => a.index - b.index || a.end - b.end);
  return hits;
}

function phraseMatches(text, phrases) {
  const raw = [];
  for (const phrase of phrases) {
    let from = 0;
    while (from <= text.length) {
      const index = text.indexOf(phrase, from);
      if (index === -1) break;
      raw.push({ index, end: index + phrase.length, text: phrase });
      from = index + Math.max(1, phrase.length);
    }
  }
  raw.sort((a, b) => a.index - b.index || b.end - a.end);
  const merged = [];
  for (const match of raw) {
    const last = merged.at(-1);
    // "一句话总结" contains "一句话". Prefer the longer span, but continue to
    // count a distinct occurrence that starts after the previous one ends.
    if (last && match.index < last.end) {
      if (match.end > last.end) {
        last.end = match.end;
        last.text = text.slice(last.index, last.end);
      }
    } else {
      merged.push({ ...match });
    }
  }
  return merged;
}

function isSentenceStart(text, index) {
  const lineStart = text.lastIndexOf('\n', index - 1) + 1;
  const prefix = text.slice(lineStart, index);
  if (/^[\s>*#_`\-–—•·\d.、:：()（）[\]【】]*$/u.test(prefix)) return true;
  let i = index - 1;
  while (i >= 0 && /\s/u.test(text[i])) i -= 1;
  return i < 0 || '。！？!?'.includes(text[i]);
}

function paragraphs(text) {
  const result = [];
  const lines = text.split('\n');
  let offset = 0;
  let start = 0;
  let current = '';
  const flush = () => {
    if (current.trim() !== '' || current !== '') result.push({ start, end: offset, text: current });
    current = '';
  };
  for (const line of lines) {
    if (line.trim() === '') {
      flush();
      offset += line.length + 1;
      start = offset;
    } else {
      current += (current ? '\n' : '') + line;
      offset += line.length + 1;
    }
  }
  flush();
  return result.filter(item => item.end > item.start);
}

function makeEvidence(raw, starts, index, end) {
  const line = lineAt(raw, starts, index);
  let from = Math.max(0, index - 28);
  let to = Math.min(raw.length, end + 36);
  // Keep excerpts on one line and avoid chopping a surrogate pair.
  if (from > 0 && /[\uDC00-\uDFFF]/u.test(raw[from])) from -= 1;
  if (to < raw.length && /[\uDC00-\uDFFF]/u.test(raw[to])) to += 1;
  return {
    line,
    quote: raw.slice(from, to).replace(/\s+/gu, ' ').trim(),
    start: index,
    end,
  };
}

function maxHitsInWindow(hits, prefix, windowSize = 800) {
  let best = 0;
  let right = 0;
  for (let left = 0; left < hits.length; left += 1) {
    if (right < left) right = left;
    while (right < hits.length && prefix[hits[right].index] - prefix[hits[left].index] <= windowSize) {
      right += 1;
    }
    best = Math.max(best, right - left);
  }
  return best;
}

/**
 * Run the deterministic gate over one piece of text.
 *
 * @param {string} input
 * @param {{blockScore?: number, blockCategories?: number, maskBlockquotes?: boolean}} [options]
 * @returns {object} Structured verdict. `ok` is the pass/fail decision.
 */
export function runGate(input, options = {}) {
  if (typeof input !== 'string') throw new GateInputError('gate input must be a string');
  const opts = { ...DEFAULT_OPTIONS, ...options };

  const raw = normalizeGateText(input);
  const masked = buildMaskedText(raw, opts);
  const starts = lineStarts(raw);
  const prefix = nonSpacePrefix(masked);
  const violations = [];
  const warnings = [];
  const violationSpans = [];
  const evidence = (matches, limit = 3) => matches.slice(0, limit).map(match => makeEvidence(raw, starts, match.index, match.end));
  const addSpans = (id, matches) => {
    for (const match of matches) {
      violationSpans.push({ id, start: match.index, end: match.end });
    }
  };

  // F01: 翻转句式只有达到密度阈值才算强信号。单次出现只做提醒。
  const f01 = mergedMatches(masked, F01_PATTERNS);
  const f01Max = maxHitsInWindow(f01, prefix, 800);
  if (f01Max >= 3) {
    violations.push({
      id: 'F01',
      name: RULE_NAMES.F01,
      points: 2.0,
      max: 2.0,
      reason: `800 个非空白字符的窗口内出现 ${f01Max} 次翻转句式。`,
      fix: RULE_FIXES.F01,
      evidence: evidence(f01),
    });
    addSpans('F01', f01);
  } else {
    for (const match of f01) {
      warnings.push({
        id: 'F01',
        name: RULE_NAMES.F01,
        message: '出现一次翻转句式，未达到 800 字内 3 次的脚本阈值；是否有真实对立需人工复核。',
        evidence: makeEvidence(raw, starts, match.index, match.end),
      });
    }
  }

  // F02: 一个段落里同时出现至少三个抽象关系词，才判为脚手架式表达。
  const f02Paragraphs = [];
  for (const para of paragraphs(masked)) {
    const present = F02_TERMS.filter(term => para.text.includes(term));
    if (present.length >= 3) f02Paragraphs.push({ para, present });
  }
  if (f02Paragraphs.length > 0) {
    violations.push({
      id: 'F02',
      name: RULE_NAMES.F02,
      points: 1.8,
      max: 1.8,
      reason: `同一段落里出现 3 个以上抽象关系词：${[...new Set(f02Paragraphs.flatMap(item => item.present))].join('、')}。`,
      fix: RULE_FIXES.F02,
      evidence: f02Paragraphs.slice(0, 2).map(({ para }) => ({
        line: lineAt(raw, starts, para.start),
        quote: raw.slice(para.start, Math.min(para.end, para.start + 120)).replace(/\s+/gu, ' ').trim(),
        start: para.start,
        end: para.end,
      })),
    });
    addSpans('F02', f02Paragraphs.map(({ para }) => ({ index: para.start, end: para.end })));
  }

  // F03: 句首/段首报幕。按出现次数加分，上限 1.5。
  const f03 = phraseMatches(masked, F03_PHRASES).filter(match => isSentenceStart(masked, match.index));
  if (f03.length > 0) {
    violations.push({
      id: 'F03',
      name: RULE_NAMES.F03,
      points: Math.min(1.5, f03.length * 0.75),
      max: 1.5,
      reason: `在句首/段首发现 ${f03.length} 次预告或报幕式表达。`,
      fix: RULE_FIXES.F03,
      evidence: evidence(f03),
    });
    addSpans('F03', f03);
  }

  // F04: 只收高辨识度的陪伴/认错/导师原句，避免误伤普通交流。
  const f04 = phraseMatches(masked, F04_PHRASES);
  if (f04.length > 0) {
    violations.push({
      id: 'F04',
      name: RULE_NAMES.F04,
      points: 1.8,
      max: 1.8,
      reason: `出现 ${f04.length} 处承诺腔、陪伴腔或导师腔原句。`,
      fix: RULE_FIXES.F04,
      evidence: evidence(f04),
    });
    addSpans('F04', f04);
  }

  // F07: 少数辨识度很高的重动词搭配。
  const f07 = [];
  for (const [pattern, label] of F07_PATTERNS) {
    for (const match of masked.matchAll(pattern)) {
      f07.push({ index: match.index, end: match.index + match[0].length, text: match[0], label });
    }
  }
  f07.sort((a, b) => a.index - b.index);
  if (f07.length > 0) {
    violations.push({
      id: 'F07',
      name: RULE_NAMES.F07,
      points: Math.min(1.2, f07.length * 0.6),
      max: 1.2,
      reason: `出现 ${f07.length} 处夸张动词/抽象宾语搭配。`,
      fix: RULE_FIXES.F07,
      evidence: evidence(f07),
    });
    addSpans('F07', f07);
  }

  // F08: 过度光滑的情绪转折，只识别少量固定搭配。
  const f08 = mergedMatches(masked, F08_PATTERNS);
  if (f08.length > 0) {
    violations.push({
      id: 'F08',
      name: RULE_NAMES.F08,
      points: Math.min(1.2, f08.length * 0.6),
      max: 1.2,
      reason: `发现 ${f08.length} 处把情绪立刻转成升华或结论的句式。`,
      fix: RULE_FIXES.F08,
      evidence: evidence(f08),
    });
    addSpans('F08', f08);
  }

  // F10: 既要...也要... 的万能平衡句。
  const f10 = mergedMatches(masked, F10_PATTERNS);
  if (f10.length > 0) {
    violations.push({
      id: 'F10',
      name: RULE_NAMES.F10,
      points: Math.min(1.2, f10.length * 0.8),
      max: 1.2,
      reason: `发现 ${f10.length} 处“既要……也要……”式端水。`,
      fix: RULE_FIXES.F10,
      evidence: evidence(f10),
    });
    addSpans('F10', f10);
  }

  // F12: 抬高语气的总括词。单次出现不重罚，多次才明显。
  const f12 = [];
  for (const term of F12_TERMS) {
    let from = 0;
    while (from <= masked.length) {
      const index = masked.indexOf(term, from);
      if (index === -1) break;
      f12.push({ index, end: index + term.length, text: term });
      from = index + term.length;
    }
  }
  f12.sort((a, b) => a.index - b.index);
  const f12Merged = [];
  for (const hit of f12) {
    const last = f12Merged.at(-1);
    if (last && hit.index < last.end) {
      if (hit.end > last.end) {
        last.end = hit.end;
        last.text = masked.slice(last.index, last.end);
      }
    } else {
      f12Merged.push(hit);
    }
  }
  if (f12Merged.length > 0) {
    violations.push({
      id: 'F12',
      name: RULE_NAMES.F12,
      points: Math.min(1.2, f12Merged.length * 0.4),
      max: 1.2,
      reason: `出现 ${f12Merged.length} 处“本质上/归根结底/说到底”式拔高。`,
      fix: RULE_FIXES.F12,
      evidence: evidence(f12Merged),
    });
    addSpans('F12', f12Merged);
  }

  // F22: 只在文末命中，避免把正文里正常的“你值得”一棍子打死。
  const ending = F22_ENDING.exec(masked);
  if (ending) {
    violations.push({
      id: 'F22',
      name: RULE_NAMES.F22,
      points: 0.5,
      max: 0.5,
      reason: '文末以祝福/肯定式金句收尾。',
      fix: RULE_FIXES.F22,
      evidence: [makeEvidence(raw, starts, ending.index, ending.index + ending[0].length)],
    });
    violationSpans.push({ id: 'F22', start: ending.index, end: ending.index + ending[0].length });
  }

  // F24: 黑话靠同段密度判断。单独一个“痛点”“赋能”可能只是行业用语，
  // 同一段同时出现三个不同的大词/营销词才触发。
  const f24Paragraphs = [];
  const f24Hits = [];
  for (const para of paragraphs(masked)) {
    const localHits = phraseMatches(para.text, F24_TERMS);
    const distinct = [...new Set(localHits.map(hit => hit.text))];
    if (distinct.length < 3) continue;
    f24Paragraphs.push({ para, distinct });
    for (const hit of localHits) {
      f24Hits.push({ ...hit, index: para.start + hit.index, end: para.start + hit.end });
    }
  }
  if (f24Paragraphs.length > 0) {
    const terms = [...new Set(f24Paragraphs.flatMap(item => item.distinct))];
    violations.push({
      id: 'F24',
      name: RULE_NAMES.F24,
      points: 1.5,
      max: 1.5,
      reason: `同一段落出现 3 个以上大词/黑话：${terms.join('、')}。`,
      fix: RULE_FIXES.F24,
      evidence: evidence(f24Hits),
    });
    addSpans('F24', f24Hits);
  }

  // F25: 空泛背景开场、套话过渡和“本文/下文”元叙述。每个命中 0.75 分，
  // 单次只是提示，两个不同命中即可达到默认拦截线。
  const f25 = mergedMatches(masked, F25_PATTERNS);
  if (f25.length > 0) {
    violations.push({
      id: 'F25',
      name: RULE_NAMES.F25,
      points: Math.min(1.5, f25.length * 0.75),
      max: 1.5,
      reason: `出现 ${f25.length} 处清嗓子式铺垫、套话过渡或元叙述。`,
      fix: RULE_FIXES.F25,
      evidence: evidence(f25),
    });
    addSpans('F25', f25);
  }

  // F26: 助手聊天界面常见的服务式收尾。单处 0.8 分，两处触发默认分数线。
  const f26 = mergedMatches(masked, F26_PATTERNS);
  if (f26.length > 0) {
    violations.push({
      id: 'F26',
      name: RULE_NAMES.F26,
      points: Math.min(1.5, f26.length * 0.8),
      max: 1.5,
      reason: `出现 ${f26.length} 处客服式收尾或继续互动的邀请。`,
      fix: RULE_FIXES.F26,
      evidence: evidence(f26),
    });
    addSpans('F26', f26);
  }

  // F27: 社区词表里模型特有的英文整句口头禅。单处 0.5 分，三处才过线；
  // 英文技术术语和正常的 "load-bearing" 等不单独构成问题。
  const f27 = mergedMatches(masked, F27_PATTERNS);
  if (f27.length > 0) {
    violations.push({
      id: 'F27',
      name: RULE_NAMES.F27,
      points: Math.min(1.5, f27.length * 0.5),
      max: 1.5,
      reason: `出现 ${f27.length} 处英文模型口头禅或对话式套话。`,
      fix: RULE_FIXES.F27,
      evidence: evidence(f27),
    });
    addSpans('F27', f27);
  }

  // F28: 英文 AI 高频词按段落内不同词干的密度判断；单独一个
  // "crucial" 或 "landscape" 不罚，三个不同词干才触发。
  const f28Paragraphs = [];
  const f28Hits = [];
  for (const para of paragraphs(masked)) {
    const localHits = regexHitsWithLabels(para.text, F28_TERMS);
    const labels = [...new Set(localHits.map(hit => hit.label))];
    if (labels.length < 3) continue;
    f28Paragraphs.push({ para, labels });
    for (const hit of localHits) {
      f28Hits.push({ ...hit, index: para.start + hit.index, end: para.start + hit.end });
    }
  }
  if (f28Paragraphs.length > 0) {
    const labels = [...new Set(f28Paragraphs.flatMap(item => item.labels))];
    violations.push({
      id: 'F28',
      name: RULE_NAMES.F28,
      points: 1.5,
      max: 1.5,
      reason: `同一段落出现 3 个以上英文 AI 高频词：${labels.join('、')}。`,
      fix: RULE_FIXES.F28,
      evidence: evidence(f28Hits),
    });
    addSpans('F28', f28Hits);
  }

  violations.sort((a, b) => b.points - a.points || a.id.localeCompare(b.id));
  violationSpans.sort((a, b) => a.start - b.start || a.end - b.end);
  const score = Math.min(10, round1(violations.reduce((sum, item) => sum + item.points, 0)));
  const blocked = violations.length > 0
    && (score >= opts.blockScore || violations.length >= opts.blockCategories);
  const cjkChars = (masked.match(/[\u3400-\u9FFF]/gu) ?? []).length;
  const reasons = [];
  if (blocked && score >= opts.blockScore) reasons.push(`分数 ${score} ≥ 阈值 ${opts.blockScore}`);
  if (blocked && violations.length >= opts.blockCategories) reasons.push(`命中类别 ${violations.length} ≥ ${opts.blockCategories}`);

  return {
    gate: 'ai-writing-checkup',
    ok: !blocked,
    verdict: blocked ? 'block' : (violations.length > 0 || warnings.length > 0 ? 'pass_with_notes' : 'pass'),
    score,
    threshold: opts.blockScore,
    categoryThreshold: opts.blockCategories,
    reasons,
    counts: {
      categories: violations.length,
      warnings: warnings.length,
      cjkChars,
      contrastPatternsMaxIn800Chars: f01Max,
    },
    violations,
    warnings,
    /** Offsets relative to the normalized input; used for surgical repair. */
    spans: violationSpans,
    metrics: {
      chars: raw.length,
      nonSpaceChars: prefix[prefix.length - 1],
      paragraphs: paragraphs(masked).length,
    },
    note: 'This is a deterministic style lint, not an AI-authorship detector or a full F01–F23 judgement. Semantic and factual checks still need a reader.',
  };
}

function hasDecoratingMarker(text, start, end) {
  const before = text.slice(Math.max(0, start - 3), start);
  const after = text.slice(end, end + 3);
  return /[*_~`\]\)]$/u.test(before)
    || /^[*_~`\]\)]/u.test(after)
    || /[“‘「『"']$/u.test(before);
}

function f03RemovalRange(text, span) {
  const trimmedBefore = text.slice(0, span.start).trimEnd();
  if (/[*_~`\]\)"'“”‘’「」『』]$/u.test(trimmedBefore)) return undefined;
  let end = span.end;
  const tail = text.slice(end).match(/^[ \t]*[：:，,、]?[ \t]*/u);
  end += tail ? tail[0].length : 0;
  if (hasDecoratingMarker(text, span.start, end)) return undefined;
  return { start: span.start, end, id: 'F03' };
}

function f12RemovalRange(text, span) {
  let end = span.end;
  const rest = text.slice(end);
  let suffix = rest.match(/^(?:上来说|来讲|来说)[ \t]*[：:，,]?[ \t]*/u);
  if (!suffix) {
    suffix = rest.match(/^(?:上讲|讲|看)(?=[ \t]*[：:，,])[ \t]*[：:，,]?[ \t]*/u);
  }
  if (!suffix) suffix = rest.match(/^[ \t]*[：:，,]?[ \t]*/u);
  end += suffix ? suffix[0].length : 0;
  if (hasDecoratingMarker(text, span.start, end)) return undefined;
  return { start: span.start, end, id: 'F12' };
}

function f22RemovalRange(text, span) {
  if (!isSentenceStart(text, span.start)) return undefined;
  // The regex now also catches “未来可期”等空泛展望 for the model repair
  // path. Only the old blessing variants are mechanically safe to delete;
  // the newer endings may carry a real prediction and stay in the draft.
  if (!/^(?:你值得|愿你)/u.test(text.slice(span.start, span.end))) return undefined;
  let start = span.start;
  while (start > 0 && /[ \t]/u.test(text[start - 1])) start -= 1;
  const end = text.trimEnd().length;
  if (end <= start) return undefined;
  if (hasDecoratingMarker(text, start, end)) return undefined;
  return { start, end, id: 'F22' };
}

/**
 * Remove a few surface-only phrases without calling a model.
 *
 * These edits are deliberately restricted to spans whose surrounding
 * punctuation and Markdown markup make deletion safe. Anything decorated,
 * quoted, or semantically entangled is left for the surgical LLM patch.
 * The result is re-gated, so this helper can never make a blocked draft pass
 * without actually satisfying the same threshold it failed before.
 *
 * @param {string} input
 * @param {{blockScore?: number, blockCategories?: number, maskBlockquotes?: boolean}} [options]
 */
export function autoRepair(input, options = {}) {
  const original = normalizeGateText(input);
  const initial = runGate(original, options);
  const removed = [];
  let text = original;
  let verdict = initial;

  for (let round = 0; round < 3 && !verdict.ok; round += 1) {
    const ranges = [];
    for (const span of verdict.spans) {
      if (span.id === 'F03') ranges.push(f03RemovalRange(text, span));
      else if (span.id === 'F12') ranges.push(f12RemovalRange(text, span));
      else if (span.id === 'F22') ranges.push(f22RemovalRange(text, span));
    }
    const usable = ranges.filter(Boolean).sort((a, b) => a.start - b.start || a.end - b.end);
    if (usable.length === 0) break;
    const mergedRanges = [];
    for (const range of usable) {
      const last = mergedRanges.at(-1);
      if (last && range.start <= last.end) {
        last.end = Math.max(last.end, range.end);
        if (!last.ids.includes(range.id)) last.ids.push(range.id);
      } else {
        mergedRanges.push({ start: range.start, end: range.end, ids: [range.id] });
      }
    }
    let nextText = text;
    for (const range of [...mergedRanges].sort((a, b) => b.start - a.start)) {
      removed.push({
        ids: range.ids,
        text: text.slice(range.start, range.end),
      });
      nextText = nextText.slice(0, range.start) + nextText.slice(range.end);
    }
    nextText = nextText.trim();
    if (nextText === '' || nextText === text) break;
    text = nextText;
    verdict = runGate(text, options);
  }

  return {
    text: removed.length > 0 ? text : original,
    changed: removed.length > 0 && text !== original,
    removed,
    before: initial,
    verdict,
  };
}

function usage() {
  return [
    '用法：',
    '  node gate.mjs - < draft.md',
    '  node gate.mjs draft.md [--json] [--threshold 1.5] [--categories 3]',
    '  node gate.mjs draft.md --no-mask-blockquotes',
    '',
    '退出码：0 = 通过，1 = 拦截，2 = 输入/参数错误。',
    'stdout 始终输出 JSON；失败时也输出完整 JSON。',
  ].join('\n');
}

function parseArgs(argv) {
  const opts = { ...DEFAULT_OPTIONS };
  let inputFile;
  let json = true;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg === '--json') continue;
    if (arg === '--no-mask-blockquotes') {
      opts.maskBlockquotes = false;
      continue;
    }
    if (arg === '--threshold' || arg === '--categories') {
      const value = Number(argv[++i]);
      if (!Number.isFinite(value) || value < 0) throw new GateInputError(`${arg} 需要非负数字`);
      if (arg === '--threshold') opts.blockScore = value;
      else opts.blockCategories = Math.max(1, Math.floor(value));
      continue;
    }
    if (arg.startsWith('-') && arg !== '-') throw new GateInputError(`未知参数：${arg}`);
    if (inputFile !== undefined) throw new GateInputError('只能传入一个输入文件（或 - 表示 stdin）');
    inputFile = arg;
  }
  if (inputFile === undefined) throw new GateInputError('缺少输入文件；使用 - 从 stdin 读取');
  return { opts, inputFile, json };
}

function readInput(inputFile) {
  if (inputFile === '-') return fs.readFileSync(0, 'utf8');
  const resolved = path.resolve(inputFile);
  return fs.readFileSync(resolved, 'utf8');
}

async function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.help) {
      process.stdout.write(`${usage()}\n`);
      return 0;
    }
    const input = readInput(parsed.inputFile);
    if (input.trim() === '') throw new GateInputError('输入为空');
    const result = runGate(input, parsed.opts);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return result.ok ? 0 : 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`de-ai-gate: ${message}\n${usage()}\n`);
    return 2;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = await main();
}
