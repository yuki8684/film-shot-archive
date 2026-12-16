#!/usr/bin/env node
/**
 * 电影镜头收藏 — 独立缩略图与 Open Graph 分享封面生成脚本
 *
 * 原则：
 * 1. 只读取 images/ 无损原图，严禁修改、覆盖或删除 images/ 中的任何文件；
 * 2. 在独立的 thumbs/ 目录生成保留原始画幅的 WebP 缩略图（最大宽度 720px，质量 78）；
 * 3. 自动探测每张原图的真实宽高比 ar，并同步更新 shots.json 的 thumb 与 ar 字段（紧随 image 字段之后）；
 * 4. 可选生成根目录 og-cover.jpg（1200x630）供微信及社交平台分享卡片使用。
 *
 * 用法：
 *   node scripts/generate-thumbs.mjs           # 增量生成缺失或过期的缩略图
 *   node scripts/generate-thumbs.mjs --force   # 强制重新生成全部缩略图与封面
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SHOTS_JSON_PATH = path.join(ROOT_DIR, 'shots.json');
const THUMBS_DIR = path.join(ROOT_DIR, 'thumbs');
const OG_COVER_PATH = path.join(ROOT_DIR, 'og-cover.jpg');

// 默认用于 Open Graph 分享封面的代表帧（#01 电车红椅，1.78:1）
const OG_SOURCE_SHOT_ID = '01';
const THUMB_MAX_WIDTH = 720;
const WEBP_QUALITY = 78;
const CONCURRENCY = 8;
const FORCE = process.argv.includes('--force');

/**
 * 按原字段顺序在 image 字段之后插入/更新 thumb 与 ar（宽高比）字段
 */
function upsertThumbAndArFields(shot, thumbRelPath, ar) {
  const updated = {};
  let inserted = false;
  for (const [key, value] of Object.entries(shot)) {
    if (key === 'thumb' || key === 'ar') continue;
    updated[key] = value;
    if (key === 'image') {
      updated.thumb = thumbRelPath;
      if (Number.isFinite(ar) && ar > 0) {
        updated.ar = ar;
      }
      inserted = true;
    }
  }
  if (!inserted) {
    updated.thumb = thumbRelPath;
    if (Number.isFinite(ar) && ar > 0) {
      updated.ar = ar;
    }
  }
  return updated;
}

/**
 * 调用 ffprobe 读取图片真实显示宽高并计算四舍五入到 4 位小数的宽高比
 */
async function probeAspectRatio(imgAbs) {
  const args = [
    '-v', 'error',
    '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height',
    '-of', 'csv=s=x:p=0',
    imgAbs
  ];
  const { stdout } = await execFileAsync('ffprobe', args, { windowsHide: true });
  const match = String(stdout).trim().match(/^(\d+)x(\d+)/);
  if (!match) {
    throw new Error(`无法读取图片尺寸：${imgAbs}`);
  }
  const w = Number(match[1]);
  const h = Number(match[2]);
  if (!w || !h) {
    throw new Error(`无效的图片尺寸：${w}x${h} (${imgAbs})`);
  }
  return Number((w / h).toFixed(4));
}

/**
 * 调用 ffmpeg 生成单张保留原画幅的 WebP 缩略图
 */
async function generateSingleThumb(srcAbs, dstAbs) {
  // scale 仅在原图宽度大于 THUMB_MAX_WIDTH 时等比缩小，-1 自动按原画幅算高度，零裁剪
  const vf = `scale='min(${THUMB_MAX_WIDTH},iw)':-1:flags=lanczos`;
  const args = [
    '-hide_banner',
    '-loglevel', 'error',
    '-y',
    '-i', srcAbs,
    '-frames:v', '1',
    '-vf', vf,
    '-c:v', 'libwebp',
    '-quality', String(WEBP_QUALITY),
    '-compression_level', '6',
    dstAbs
  ];
  await execFileAsync('ffmpeg', args, { windowsHide: true });
}

/**
 * 生成 1200x630 标准 Open Graph 分享封面（JPEG，兼容微信/Twitter/Telegram）
 */
async function generateOgCover(srcAbs, dstAbs) {
  const vf = 'scale=1200:630:force_original_aspect_ratio=increase:flags=lanczos,crop=1200:630';
  const args = [
    '-hide_banner',
    '-loglevel', 'error',
    '-y',
    '-i', srcAbs,
    '-frames:v', '1',
    '-vf', vf,
    '-q:v', '3',
    dstAbs
  ];
  await execFileAsync('ffmpeg', args, { windowsHide: true });
}

/**
 * 简单并发池执行器
 */
async function runWithConcurrency(items, limit, worker) {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(workers);
}

async function main() {
  if (!fs.existsSync(SHOTS_JSON_PATH)) {
    throw new Error(`未找到 ${SHOTS_JSON_PATH}`);
  }
  fs.mkdirSync(THUMBS_DIR, { recursive: true });

  const shots = JSON.parse(fs.readFileSync(SHOTS_JSON_PATH, 'utf8'));
  if (!Array.isArray(shots)) {
    throw new Error('shots.json 顶层必须为数组');
  }

  let generatedCount = 0;
  let skippedCount = 0;
  let totalOrigBytes = 0;
  let totalThumbBytes = 0;

  const tasks = shots.map((shot) => {
    const srcRel = shot.image;
    const srcAbs = path.join(ROOT_DIR, srcRel);
    if (!fs.existsSync(srcAbs)) {
      throw new Error(`原图不存在：${srcRel}（镜头 #${shot.id}）`);
    }
    const baseName = path.basename(srcRel, path.extname(srcRel));
    const thumbRel = `thumbs/${baseName}.webp`;
    const thumbAbs = path.join(ROOT_DIR, thumbRel);
    return { shot, srcAbs, thumbRel, thumbAbs };
  });

  await runWithConcurrency(tasks, CONCURRENCY, async (task) => {
    const srcStat = fs.statSync(task.srcAbs);
    totalOrigBytes += srcStat.size;

    const needBuild =
      FORCE ||
      !fs.existsSync(task.thumbAbs) ||
      fs.statSync(task.thumbAbs).mtimeMs < srcStat.mtimeMs;

    if (needBuild) {
      await generateSingleThumb(task.srcAbs, task.thumbAbs);
      generatedCount++;
    } else {
      skippedCount++;
    }

    const thumbStat = fs.statSync(task.thumbAbs);
    if (thumbStat.size <= 0) {
      throw new Error(`生成的缩略图为空：${task.thumbRel}`);
    }
    totalThumbBytes += thumbStat.size;

    // 仅在强制刷新或原记录缺少有效 ar 时探测真实宽高比
    if (FORCE || !Number.isFinite(task.shot.ar) || task.shot.ar <= 0) {
      task.ar = await probeAspectRatio(task.srcAbs);
    } else {
      task.ar = Number(Number(task.shot.ar).toFixed(4));
    }
  });

  // 更新 shots.json
  const updatedShots = tasks.map((t) => upsertThumbAndArFields(t.shot, t.thumbRel, t.ar));
  fs.writeFileSync(SHOTS_JSON_PATH, `${JSON.stringify(updatedShots, null, 2)}\n`, 'utf8');

  // 生成 Open Graph 封面图
  const ogShot = shots.find((s) => String(s.id) === OG_SOURCE_SHOT_ID) || shots[0];
  if (ogShot) {
    const ogSrcAbs = path.join(ROOT_DIR, ogShot.image);
    if (FORCE || !fs.existsSync(OG_COVER_PATH)) {
      await generateOgCover(ogSrcAbs, OG_COVER_PATH);
    }
  }

  const origMB = (totalOrigBytes / (1024 * 1024)).toFixed(2);
  const thumbMB = (totalThumbBytes / (1024 * 1024)).toFixed(2);
  const savedPct = (((totalOrigBytes - totalThumbBytes) / totalOrigBytes) * 100).toFixed(1);
  const ogKB = fs.existsSync(OG_COVER_PATH)
    ? (fs.statSync(OG_COVER_PATH).size / 1024).toFixed(1)
    : '0';

  console.log(`完成！共处理 ${shots.length} 张镜头（新生成 ${generatedCount}，跳过 ${skippedCount}）`);
  console.log(`原图总大小：${origMB} MB -> 缩略图总大小：${thumbMB} MB（节省 ${savedPct}%）`);
  console.log(`OG 分享封面：og-cover.jpg (${ogKB} KB)`);
}

main().catch((err) => {
  console.error('[generate-thumbs] 执行失败:', err);
  process.exit(1);
});
