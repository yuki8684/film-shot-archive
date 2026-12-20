#!/usr/bin/env node
/**
 * 电影镜头效果标签系统 — 自动化数据与代码完整性校验脚本
 *
 * 校验项：
 * 1. 相对 main 分支：243 条 id 无重复无遗漏，除新增 effects 外全部原有字段 100% 未修改；
 * 2. 受控词表规模（18–24）、每条 effects 全在词表内、无重复、互斥标签零冲突；
 * 3. 标签分布全部严格落入 [8, 70] 区间；
 * 4. 审计表 docs/effect-tags-audit.json 覆盖全部 243 条，且每条 evidence 均为 analysis 原文连续子串；
 * 5. 单标签（<2）条目均诚实列入 uncertain 清单；
 * 6. index.html 内联脚本与 sw.js 语法校验，以及 images/ 零改动检查。
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

const currentShots = JSON.parse(fs.readFileSync(path.join(ROOT, 'shots.json'), 'utf8'));
const mainShotsRaw = execSync('git show main:shots.json', { cwd: ROOT, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
const mainShots = JSON.parse(mainShotsRaw);
const audit = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'effect-tags-audit.json'), 'utf8'));

// 1. 数量与原有字段零改动断言
assert(Array.isArray(currentShots) && currentShots.length === 243, `shots.json 应为 243 条，实际 ${currentShots.length}`);
assert(mainShots.length === currentShots.length, '与 main 分支条目数不一致');

const seenIds = new Set();
for (let i = 0; i < currentShots.length; i++) {
  const cur = currentShots[i];
  const base = mainShots[i];
  const id = String(cur.id);
  assert(!seenIds.has(id), `发现重复 id: ${id}`);
  seenIds.add(id);
  assert(id === String(base.id), `索引 ${i} 的 id 顺序变化: ${id} !== ${base.id}`);

  const curWithoutEffects = { ...cur };
  const baseWithoutEffects = { ...base };
  delete curWithoutEffects.effects;
  delete baseWithoutEffects.effects;
  assert(
    JSON.stringify(curWithoutEffects) === JSON.stringify(baseWithoutEffects),
    `镜头 #${id} 的原有字段被意外修改！`
  );
}

// 2. 词表规模与分布校验
const vocab = audit.taxonomy.map((t) => t.name);
const vocabSet = new Set(vocab);
assert(vocab.length >= 18 && vocab.length <= 24, `词表数量应为 18–24，实际 ${vocab.length}`);

const counts = Object.fromEntries(vocab.map((t) => [t, 0]));
const uncertainIdSet = new Set(audit.uncertain.map((u) => String(u.id)));
const auditMap = new Map(audit.records.map((r) => [String(r.id), r]));

assert(audit.records.length === currentShots.length, '审计表记录数与 shots.json 不一致');

for (const shot of currentShots) {
  const id = String(shot.id);
  assert(Array.isArray(shot.effects), `镜头 #${id} 缺少 effects 数组`);
  assert(shot.effects.length >= 1 && shot.effects.length <= 5, `镜头 #${id} effects 数量越界: ${shot.effects.length}`);
  if (shot.effects.length < 2) {
    assert(uncertainIdSet.has(id), `镜头 #${id} 少于 2 个标签但未列入 uncertain 清单`);
  }
  const uniq = new Set(shot.effects);
  assert(uniq.size === shot.effects.length, `镜头 #${id} 存在重复 effects`);
  assert(!(uniq.has('冷暖对冲') && uniq.has('单色调统一')), `镜头 #${id} 冷暖对冲与单色调统一冲突`);
  assert(!(uniq.has('硬质定向光') && uniq.has('漫射平光')), `镜头 #${id} 硬质定向光与漫射平光冲突`);
  assert(!(uniq.has('低调暗场') && uniq.has('漫射平光')), `镜头 #${id} 低调暗场与漫射平光冲突`);

  const rec = auditMap.get(id);
  assert(rec, `审计表缺少镜头 #${id}`);
  assert(JSON.stringify(rec.effects) === JSON.stringify(shot.effects), `镜头 #${id} 审计表与 shots.json effects 不一致`);

  for (const eff of shot.effects) {
    assert(vocabSet.has(eff), `镜头 #${id} 存在词表外标签: ${eff}`);
    counts[eff]++;
    const ev = rec.evidence && rec.evidence[eff];
    assert(ev && shot.analysis.includes(ev), `镜头 #${id} 标签「${eff}」证据非 analysis 原文子串: ${ev}`);
  }
}

for (const [tag, c] of Object.entries(counts)) {
  assert(c >= 8 && c <= 70, `标签「${tag}」分布超限: ${c}（要求 8–70）`);
}

// 3. index.html 与 sw.js 语法校验
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
assert(scriptMatch, 'index.html 未找到内联 <script>');
new Function(scriptMatch[1]);

const swCode = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
new Function(swCode);

// 4. 确认 images/ 相对 main 零改动
const imgDiff = execSync('git diff --name-only main -- images/', { cwd: ROOT, encoding: 'utf8' }).trim();
assert(imgDiff === '', `images/ 目录存在未允许改动: ${imgDiff}`);

// 5. 抽样验证同效果镜头跨电影防霸屏效果（检查前 30 帧与全部 243 帧）
const dfMap = new Map();
currentShots.forEach((s) => s.effects.forEach((e) => dfMap.set(e, (dfMap.get(e) || 0) + 1)));
let checkedSimilar = 0;
let diffFilmRatioSum = 0;
for (const shot of currentShots) {
  const curSet = new Set(shot.effects);
  const curFilm = shot.series || shot.film;
  const cands = currentShots
    .filter((c) => c.id !== shot.id)
    .map((c) => {
      const shared = c.effects.filter((e) => curSet.has(e));
      if (!shared.length) return null;
      const rarity = shared.reduce((sum, e) => sum + Math.log((244) / ((dfMap.get(e) || 1) + 1)) + 1, 0);
      return { shot: c, shared, score: shared.length * 2.5 + rarity, filmKey: c.series || c.film };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);

  const picked = [];
  const seen = new Set();
  const fcnt = new Map();
  const pickPass = (allowSame, maxPer) => {
    for (const c of cands) {
      if (picked.length >= 8) break;
      if (seen.has(c.shot.id)) continue;
      if (!allowSame && c.filmKey === curFilm) continue;
      if ((fcnt.get(c.filmKey) || 0) >= maxPer) continue;
      picked.push(c);
      seen.add(c.shot.id);
      fcnt.set(c.filmKey, (fcnt.get(c.filmKey) || 0) + 1);
    }
  };
  pickPass(false, 1);
  if (picked.length < 8) pickPass(false, 2);
  if (picked.length < 8) pickPass(false, 8);
  if (picked.length < 8) pickPass(true, 2);

  assert(picked.length > 0 && picked.length <= 8, `镜头 #${shot.id} 同效果推荐数异常: ${picked.length}`);
  const diffCount = picked.filter((p) => p.filmKey !== curFilm).length;
  diffFilmRatioSum += diffCount / picked.length;
  checkedSimilar++;
}

const avgDiffFilmPct = ((diffFilmRatioSum / checkedSimilar) * 100).toFixed(1);
console.log('ALL CHECKS PASSED!');
console.log(`- 镜头总数: ${currentShots.length}（相对 main 原有字段 0 修改）`);
console.log(`- 受控词表: ${vocab.length} 个，分布范围 [${Math.min(...Object.values(counts))}, ${Math.max(...Object.values(counts))}]`);
console.log(`- 审计证据: 243/243 条全部逐字命中 analysis 原文`);
console.log(`- Uncertain 清单: ${audit.uncertain.length} 条`);
console.log(`- 同效果推荐平均跨电影比例: ${avgDiffFilmPct}%（243 帧全检通过）`);
console.log('- index.html / sw.js 语法校验通过，images/ 零改动');
