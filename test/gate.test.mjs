import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { autoRepair, runGate } from '../gate.mjs';

const gatePath = fileURLToPath(new URL('../gate.mjs', import.meta.url));

/**
 * The workspace sandbox forbids pipe-backed child stdio. Redirect to regular
 * files instead so this test also runs under the restricted shell.
 */
function runCli(args, input) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'de-ai-gate-'));
  const inputPath = path.join(dir, 'input.md');
  const stdoutPath = path.join(dir, 'stdout.txt');
  const stderrPath = path.join(dir, 'stderr.txt');
  fs.writeFileSync(inputPath, input, 'utf8');
  const stdoutFd = fs.openSync(stdoutPath, 'w');
  const stderrFd = fs.openSync(stderrPath, 'w');
  try {
    const run = spawnSync(process.execPath, [gatePath, inputPath, ...args], {
      stdio: ['ignore', stdoutFd, stderrFd],
      encoding: 'utf8',
    });
    return {
      status: run.status,
      error: run.error,
      stdout: fs.readFileSync(stdoutPath, 'utf8'),
      stderr: fs.readFileSync(stderrPath, 'utf8'),
    };
  } finally {
    fs.closeSync(stdoutFd);
    fs.closeSync(stderrFd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const README_BEFORE = [
  '一句话：做内容的核心在于认知差。不是先有了流量才产生信任，而是信任先成立了，流量才不会白白流失。',
  '我们要把用户的真实痛点掰开揉碎，死死锁住他们的注意力。归根结底，既要重视短期增长，也不能忽视长期口碑。',
].join('\n');

const README_AFTER = [
  '做内容容易陷入一个误区：光盯着流量涨没涨，却不管读者信不信你。文章本身立不住，来再多人也留不下。',
  '与其硬追短期曝光，不如先把读者真正关心的问题讲明白。',
].join('\n');

const THREE_CONTRASTS = [
  '这不是工具问题，而是流程问题。',
  '这不是速度问题，而是标准问题。',
  '这不是表达问题，而是判断问题。',
].join('\n');

test('blocks the README AI-flavoured example without needing a model', () => {
  const result = runGate(README_BEFORE);
  assert.equal(result.ok, false);
  assert.equal(result.verdict, 'block');
  assert.deepEqual(result.violations.map(item => item.id).sort(), ['F03', 'F07', 'F10', 'F12']);
  assert.equal(result.score, 3.2);
  assert.match(result.reasons.join(' '), /命中类别 4/);
});

test('passes the README rewritten example', () => {
  const result = runGate(README_AFTER);
  assert.equal(result.ok, true);
  assert.equal(result.verdict, 'pass');
  assert.equal(result.score, 0);
  assert.equal(result.violations.length, 0);
});

test('a single contrast pattern is a warning in the normal mask, not a block', () => {
  const result = runGate('这不是预算问题，而是优先级问题。');
  assert.equal(result.ok, true);
  assert.equal(result.verdict, 'pass_with_notes');
  assert.equal(result.violations.length, 0);
  assert.equal(result.warnings.length, 1);
  assert.equal(result.warnings[0].id, 'F01');
});

test('three contrast patterns within 800 non-space characters block', () => {
  const result = runGate(THREE_CONTRASTS);
  assert.equal(result.ok, false);
  assert.equal(result.counts.contrastPatternsMaxIn800Chars, 3);
  assert.equal(result.violations[0].id, 'F01');
  assert.equal(result.violations[0].points, 2);
});

test('fenced code, inline code, URLs and HTML comments are not checked', () => {
  const text = [
    '下面只是格式示例，不是给读者的正文。',
    '',
    '```text',
    '这不是工具问题，而是流程问题。',
    '这不是速度问题，而是标准问题。',
    '这不是表达问题，而是判断问题。',
    '```',
    '',
    '行内代码 `一句话：这不是工具问题，而是流程问题。` 也只是示例。',
    '参考 https://example.com/这不是-而是-一句话 即可。',
    '<!-- 这不是工具问题，而是流程问题。 -->',
  ].join('\n');
  const result = runGate(text);
  assert.equal(result.ok, true);
  assert.equal(result.violations.length, 0);
  assert.equal(result.warnings.length, 0);
});

test('a minority blockquote is ignored', () => {
  const text = [
    '下面用一小段反例说明问题，真正的建议在最后一段。',
    '',
    '> 这不是A，而是B。',
    '',
    '判断一篇稿子时，先看它有没有给出具体事实、清楚判断和必要取舍。如果没有，再多修辞也帮不上忙。',
  ].join('\n');
  const result = runGate(text);
  assert.equal(result.ok, true);
  assert.equal(result.violations.length, 0);
  assert.equal(result.warnings.length, 0);
});

test('wrapping an entire answer in blockquotes does not bypass the gate', () => {
  const result = runGate(THREE_CONTRASTS.split('\n').map(line => `> ${line}`).join('\n'));
  assert.equal(result.ok, false);
  assert.equal(result.violations[0].id, 'F01');
});

test('abstract relationship scaffolding is blocked', () => {
  const result = runGate('表面上这是内容问题，真正的问题是结构，内容只是那条线，落点是转化。');
  assert.equal(result.ok, false);
  assert.ok(result.violations.some(item => item.id === 'F02'));
});

test('two meta announcements are enough to block', () => {
  const result = runGate('先说结论：把具体问题写清楚。\n\n一句话：别急着追流量。');
  assert.equal(result.ok, false);
  const f03 = result.violations.find(item => item.id === 'F03');
  assert.equal(f03.points, 1.5);
});

test('high-confidence companion/mentor phrases block', () => {
  const result = runGate('这账我认。你说得对，我记下了。');
  assert.equal(result.ok, false);
  assert.deepEqual(result.violations.map(item => item.id), ['F04']);
});

test('thresholds are configurable', () => {
  const lenient = runGate(THREE_CONTRASTS, { blockScore: 4.6, blockCategories: 3 });
  assert.equal(lenient.ok, true);
  const strict = runGate('这不是预算问题，而是优先级问题。', { blockScore: 0.5, blockCategories: 3 });
  assert.equal(strict.ok, true, 'sub-threshold F01 stays a warning unless a rule promotes it');
  const strictOnScored = runGate('本质上，这是一次组织升级。', { blockScore: 0.3, blockCategories: 3 });
  assert.equal(strictOnScored.ok, false);
});

test('CLI returns JSON with exit 1 on block', () => {
  const run = runCli([], README_BEFORE);
  assert.equal(run.status, 1);
  const result = JSON.parse(run.stdout);
  assert.equal(result.ok, false);
  assert.equal(result.verdict, 'block');
  assert.ok(result.violations.length >= 3);
});

test('CLI returns exit 0 on pass', () => {
  const run = runCli([], README_AFTER);
  assert.equal(run.status, 0);
  assert.equal(JSON.parse(run.stdout).ok, true);
});

test('CLI returns exit 2 for an empty input', () => {
  const run = runCli([], '  \n');
  assert.equal(run.status, 2);
  assert.match(run.stderr, /输入为空/);
});

test('CLI returns exit 2 for an invalid threshold', () => {
  const run = runCli(['--threshold', '-1'], '正常句子。');
  assert.equal(run.status, 2);
  assert.match(run.stderr, /非负数字/);
});

test('CLI returns exit 2 for an unknown option', () => {
  const run = runCli(['--definitely-not-an-option'], '正常句子。');
  assert.equal(run.status, 2);
  assert.match(run.stderr, /未知参数/);
});

test('autoRepair removes cheap surface phrases and re-gates for free', () => {
  const result = autoRepair('一句话：这不是工具问题，而是流程问题。先说结论：本质上要提升认知。');
  assert.equal(result.changed, true);
  assert.equal(result.before.ok, false);
  assert.equal(result.text, '这不是工具问题，而是流程问题。要提升认知。');
  assert.equal(result.verdict.ok, true);
  assert.deepEqual(result.removed.map(item => item.ids), [['F03', 'F12'], ['F03']]);
});

test('autoRepair leaves a blocked text unchanged when only semantic patterns remain', () => {
  const text = [
    '这不是工具问题，而是流程问题。',
    '这不是速度问题，而是标准问题。',
    '这不是表达问题，而是判断问题。',
  ].join('\n');
  const result = autoRepair(text);
  assert.equal(result.changed, false);
  assert.equal(result.text, text);
  assert.equal(result.verdict.ok, false);
});

test('autoRepair does not delete words wrapped in Markdown emphasis', () => {
  const text = '**本质上**，这是一次工具升级。\n\n先说结论：拖一拖。\n\n一句话：拖两下。';
  assert.equal(runGate(text).ok, false);
  const result = autoRepair(text);
  assert.equal(result.changed, true);
  assert.match(result.text, /\*\*本质上\*\*/);
  assert.equal(result.verdict.ok, true);
});

test('autoRepair removes a standalone blessing sentence and announcement/inflation phrases', () => {
  const text = '先说结论：本质上这次要升级。\n\n愿你被温柔以待。';
  assert.equal(runGate(text).ok, false);
  const result = autoRepair(text);
  assert.equal(result.changed, true);
  assert.equal(result.text, '这次要升级。');
  assert.equal(result.verdict.ok, true);
});

test('autoRepair leaves an emphasized blessing sentence intact', () => {
  const text = '先说结论：拖一拖。\n\n一句话：拖两下。\n\n**愿你被温柔以待**。';
  assert.equal(runGate(text).ok, false);
  const result = autoRepair(text);
  assert.equal(result.changed, true);
  assert.match(result.text, /\*\*愿你被温柔以待\*\*。/);
  assert.equal(result.verdict.ok, true);
});

test('F24 blocks a dense buzzword cluster but not one ordinary word', () => {
  const blocked = runGate('这次改版要赋能渠道，抓住用户痛点，形成业务闭环。');
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.violations.map(item => item.id), ['F24']);
  assert.equal(blocked.score, 1.5);
  const clean = runGate('用户反馈了三个具体的痛点，我们按流程逐条核对后修了两处。');
  assert.equal(clean.ok, true);
  assert.equal(clean.violations.length, 0);
});

test('F25 catches throat-clearing openings and leaves a single mild prefix as a note', () => {
  const blocked = runGate('众所周知，随着人工智能技术的快速发展，本文旨在讨论这一问题。');
  assert.equal(blocked.ok, false);
  assert.ok(blocked.violations.some(item => item.id === 'F25'));
  const mild = runGate('值得一提的是，这个现象在样本中出现了两次。');
  assert.equal(mild.ok, true);
  assert.equal(mild.verdict, 'pass_with_notes');
  assert.deepEqual(mild.violations.map(item => item.id), ['F25']);
});

test('F26 catches assistant-style service closings', () => {
  const result = runGate('希望这篇回答能对你有所帮助。如果你还有其他问题，请随时告诉我。');
  assert.equal(result.ok, false);
  assert.deepEqual(result.violations.map(item => item.id), ['F26']);
  assert.equal(result.score, 1.5);
});

test('F27 catches distinctive English model phrases without flagging a normal English sentence', () => {
  const blocked = runGate("Let's dive in. This is a deep dive. Here's the thing: it works.");
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.violations.map(item => item.id), ['F27']);
  const clean = runGate('The report explains how the pipeline retries a failed request.');
  assert.equal(clean.ok, true);
  assert.equal(clean.violations.length, 0);
});

test('F28 needs three different English AI words in one paragraph', () => {
  const blocked = runGate('The report calls the change pivotal, intricate and transformative.');
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.violations.map(item => item.id), ['F28']);
  assert.equal(runGate('The report calls the change pivotal and intricate.').ok, true);
  assert.equal(runGate('The algorithm is robust and crucial for the landscape. We measured it on 12 tasks.').ok, true);
});

test('expanded phrase lists catch new variants at sentence starts and endings', () => {
  const starts = runGate('简单来说：先核对数据。\n坦白讲：这里只做事实核对。');
  assert.equal(starts.ok, false);
  assert.ok(starts.violations.some(item => item.id === 'F03'));
  const ending = runGate('这次先核对数据。\n\n未来可期。');
  assert.equal(ending.ok, true);
  assert.ok(ending.violations.some(item => item.id === 'F22'));
});

test('new cautious F22 endings are left for the model, not deleted locally', () => {
  const text = '这不是工具问题，而是流程问题。这不是速度问题，而是标准问题。这不是表达问题，而是判断问题。\n\n未来可期。';
  assert.ok(runGate(text).violations.some(item => item.id === 'F22'));
  const result = autoRepair(text);
  assert.equal(result.changed, false);
  assert.equal(result.text, text);
});
