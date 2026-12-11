/**
 * Re-optimizes existing `backend/uploads/media/` WebP files using tuned Sharp compression
 * (effort: 5, smartSubsample: true, q: 75/72/70) directly from original archive files
 * when available (falls back to master `.webp` if missing from --source).
 *
 * Usage:
 *   node scripts/reoptimize-media.js --source="C:\Users\ADMIN\Downloads\Cloudinary_Archive_2026-12-10_13_07_384_Originals"
 */

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const dns = require('node:dns');
const sharp = require('sharp');
const mongoose = require('mongoose');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const Banner = require('../models/Banner');
const { getMediaDir, processImageBufferToMediaDir } = require('../utils/mediaStorage');
const { buildSourceFileIndex } = require('./migrate-cloudinary-to-local');

const extractStem = (url = '') => {
  const m = String(url).match(/\/uploads\/media\/([^/?#]+?)(?:-(?:200|400|800)w)?\.webp/i);
  return m ? m[1].toLowerCase() : null;
};

const main = async () => {
  const sourceArg = process.argv.find((a) => a.startsWith('--source=')) || '';
  const sourceDir = sourceArg ? sourceArg.slice('--source='.length).replace(/^["']|["']$/g, '') : '';
  const mediaDir = getMediaDir();

  if (!fs.existsSync(mediaDir)) {
    console.error('Media dir does not exist:', mediaDir);
    process.exit(1);
  }

  const bannerStems = new Set();
  if (process.env.MONGO_URI) {
    try {
      dns.setServers(['8.8.8.8', '8.8.4.4']);
      await mongoose.connect(process.env.MONGO_URI);
      const banners = await Banner.find({}).lean();
      for (const b of banners) {
        [b.mobileImage?.url, b.tabletImage?.url, b.desktopImage?.url].forEach((u) => {
          const s = extractStem(u);
          if (s) bannerStems.add(s);
        });
      }
      await mongoose.disconnect();
      console.log(`[Reoptimize] Identified ${bannerStems.size} banner assets from MongoDB.`);
    } catch (e) {
      console.warn('[Reoptimize] Could not query banners for preset detection:', e.message);
    }
  }

  const sourceIndex = await buildSourceFileIndex(sourceDir);
  console.log(`[Reoptimize] Indexed ${sourceIndex.scannedCount} original source files from ${sourceDir || '(none)'}`);

  const entries = await fsp.readdir(mediaDir, { withFileTypes: true });
  const masters = entries
    .filter((e) => e.isFile() && /\.webp$/i.test(e.name) && !/-(?:200|400|800)w\.webp$/i.test(e.name))
    .map((e) => e.name);

  let beforeBytes = 0;
  let afterBytes = 0;
  let recompressed = 0;
  let fromOriginal = 0;

  for (const masterFile of masters) {
    const stem = masterFile.replace(/\.webp$/i, '');
    const masterPath = path.join(mediaDir, masterFile);

    let prevGroupBytes = 0;
    for (const f of [masterFile, `${stem}-200w.webp`, `${stem}-400w.webp`, `${stem}-800w.webp`]) {
      try {
        const st = await fsp.stat(path.join(mediaDir, f));
        prevGroupBytes += st.size;
      } catch { }
    }
    beforeBytes += prevGroupBytes;

    let preset = bannerStems.has(stem.toLowerCase()) ? 'banner' : 'product';
    try {
      const masterBuf = await fsp.readFile(masterPath);
      if (preset !== 'banner') {
        const meta = await sharp(masterBuf).metadata();
        if ((meta.width || 0) > 1200) preset = 'banner';
      }

      const originalPath = sourceIndex.byStem.get(stem.toLowerCase());
      const srcBuf = originalPath ? await fsp.readFile(originalPath) : masterBuf;
      if (originalPath) fromOriginal += 1;

      const res = await processImageBufferToMediaDir(srcBuf, stem, { preset, mediaDir });
      afterBytes += res.totalBytes || 0;
      recompressed += 1;
    } catch (err) {
      console.error(`[Reoptimize] Failed for ${masterFile}:`, err.message);
      afterBytes += prevGroupBytes;
    }
  }

  const saved = beforeBytes - afterBytes;
  console.log(`\n[Reoptimize] Processed ${recompressed} assets (${fromOriginal} from original source files).`);
  console.log(`[Reoptimize] Total size before: ${(beforeBytes / (1024 * 1024)).toFixed(2)} MB`);
  console.log(`[Reoptimize] Total size after : ${(afterBytes / (1024 * 1024)).toFixed(2)} MB`);
  console.log(`[Reoptimize] Saved            : ${(saved / (1024 * 1024)).toFixed(2)} MB (${beforeBytes ? ((saved / beforeBytes) * 100).toFixed(1) : 0}%)`);
};

main().catch((err) => {
  console.error('[Reoptimize] Fatal error:', err);
  process.exit(1);
});