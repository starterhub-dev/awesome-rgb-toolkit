// 全量重验运行器：跑样本库全部类别，逐类报告通过/未通过。
// 用法：node tests/run-samples.mjs [--report <md路径>] [--json <json路径>]
// 任一样本未通过时退出码为 1。报告包含解码器文件哈希（作为版本指纹）。
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseText } from '../decoder-engine.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const lib = JSON.parse(readFileSync(join(here, 'samples', 'synthetic-samples.json'), 'utf8'));
const engineSrc = readFileSync(join(root, 'decoder-engine.mjs'), 'utf8');
const engineHash = createHash('sha256').update(engineSrc).digest('hex').slice(0, 16);

function buildInput(sample) {
  if (sample.base64Of) {
    const b64 = Buffer.from(sample.base64Of, 'utf8').toString('base64');
    return { input: sample.template ? sample.template.replace('{B64}', b64) : b64, b64 };
  }
  return { input: sample.input, b64: null };
}

function checkSample(sample) {
  const { input, b64 } = buildInput(sample);
  const result = parseText(input);
  const failures = [];
  if (sample.expectOk === false) {
    if (result.ok !== false) failures.push(`预期 ok=false，实际 ok=${result.ok}`);
    return { result, failures };
  }
  if (!result.ok) {
    failures.push(`解析失败：${result.error || 'ok=false'}`);
    return { result, failures };
  }
  if (sample.expectFormat && result.format !== sample.expectFormat) {
    failures.push(`格式预期「${sample.expectFormat}」，实际「${result.format}」`);
  }
  if (sample.notFormat && result.format === sample.notFormat) {
    failures.push(`不应识别为「${sample.notFormat}」，实际正是该格式`);
  }
  if (sample.notFormatAny) {
    for (const f of sample.notFormatAny) {
      if (result.format === f) failures.push(`不应识别为「${f}」，实际正是该格式`);
    }
  }
  for (const needle of sample.includes || []) {
    if (!result.text.includes(needle)) failures.push(`输出缺少「${needle}」`);
  }
  for (const needle of sample.excludes || []) {
    if (result.text.includes(needle)) failures.push(`输出不应包含「${needle}」`);
  }
  if (sample.excludesBase64Head && b64 && result.text.includes(b64.slice(0, 20))) {
    failures.push('输出不应回显 Base64 原文');
  }
  if (sample.warningIncludes && !result.warnings.some(w => w.includes(sample.warningIncludes))) {
    failures.push(`警告缺少「${sample.warningIncludes}」`);
  }
  return { result, failures };
}

const categoryResults = [];
let totalSamples = 0;
let failedSamples = 0;

for (const category of lib.categories) {
  const sampleResults = category.samples.map((sample, index) => {
    const { failures } = checkSample(sample);
    totalSamples += 1;
    if (failures.length) failedSamples += 1;
    return { index: index + 1, passed: failures.length === 0, failures };
  });
  categoryResults.push({
    id: category.id,
    name: category.name,
    passed: sampleResults.every(s => s.passed),
    samples: sampleResults,
  });
}

const passedCategories = categoryResults.filter(c => c.passed).length;
const allPassed = failedSamples === 0;
const now = new Date().toISOString();

console.log(`解码器版本指纹（SHA-256 前 16 位）：${engineHash}`);
console.log(`样本库：${lib.categories.length} 类 / ${totalSamples} 个样本`);
for (const c of categoryResults) {
  const mark = c.passed ? '✅' : '❌';
  console.log(`${mark} ${c.name}（${c.samples.filter(s => s.passed).length}/${c.samples.length}）`);
  for (const s of c.samples.filter(s => !s.passed)) {
    for (const f of s.failures) console.log(`   样本 ${s.index}：${f}`);
  }
}
console.log(allPassed
  ? `全部通过：${passedCategories}/${categoryResults.length} 类，${totalSamples} 个样本`
  : `未全部通过：${passedCategories}/${categoryResults.length} 类通过，${failedSamples} 个样本失败`);

const args = process.argv.slice(2);
function argValue(flag) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
}

const reportPath = argValue('--report');
if (reportPath) {
  const lines = [
    '# 卡密解码器全量重验报告',
    '',
    `- 运行时间：${now}`,
    `- 解码器版本指纹（SHA-256 前 16 位）：${engineHash}`,
    `- 覆盖：${categoryResults.length} 类格式 / ${totalSamples} 个合成样本`,
    `- 结果：${allPassed ? '全部通过' : `${failedSamples} 个样本未通过`}`,
    '',
    '| 类别 | 结果 | 样本 |',
    '| --- | --- | --- |',
  ];
  for (const c of categoryResults) {
    lines.push(`| ${c.name} | ${c.passed ? '✅ 通过' : '❌ 未通过'} | ${c.samples.filter(s => s.passed).length}/${c.samples.length} |`);
  }
  const failed = categoryResults.filter(c => !c.passed);
  if (failed.length) {
    lines.push('', '## 未通过明细', '');
    for (const c of failed) {
      lines.push(`### ${c.name}`, '');
      for (const s of c.samples.filter(s => !s.passed)) {
        for (const f of s.failures) lines.push(`- 样本 ${s.index}：${f}`);
      }
      lines.push('');
    }
  }
  writeFileSync(reportPath, lines.join('\n') + '\n');
}

const jsonPath = argValue('--json');
if (jsonPath) {
  writeFileSync(jsonPath, JSON.stringify({
    ranAt: now,
    engineHash,
    allPassed,
    totalCategories: categoryResults.length,
    passedCategories,
    totalSamples,
    failedSamples,
    categories: categoryResults,
  }, null, 2) + '\n');
}

process.exit(allPassed ? 0 : 1);
