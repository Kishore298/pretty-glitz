/**
 * One-time migration script: Cloudinary -> MilesWeb Local Media Storage (`uploads/media/`).
 *
 * Usage:
 *   1) Dry run (inspects DB URLs and local source folder without changing disk/DB):
 *      node scripts/migrate-cloudinary-to-local.js --source="C:\path\to\downloaded-images"
 *
 *   2) Apply migration (converts matched images to optimized WebP variants & updates MongoDB):
 *      node scripts/migrate-cloudinary-to-local.js --source="C:\path\to\downloaded-images" --apply
 *
 *   Optional flags:
 *      --fetch-missing       Download any Cloudinary URL missing from --source (HTTPS)
 *      --base-url=<url>      Override MEDIA_BASE_URL (default: process.env.MEDIA_BASE_URL || https://api.prettyglitz.in)
 */

const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const https = require('https');
const dns = require('node:dns');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const Product = require('../models/Product');
const Banner = require('../models/Banner');
const Category = require('../models/Category');
const Subcategory = require('../models/Subcategory');
const Testimonial = require('../models/Testimonial');
const Campaign = require('../models/Campaign');
const BroadcastNotification = require('../models/BroadcastNotification');
const Order = require('../models/Order');
const PaymentTransaction = require('../models/PaymentTransaction');

const {
  ensureMediaDir,
  getMediaDir,
  sanitizeBaseName,
  processImageBufferToMediaDir,
} = require('../utils/mediaStorage');

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);

const parseArgs = (argv = []) => {
  const args = {
    source: '',
    apply: false,
    fetchMissing: false,
    baseUrl: (process.env.MEDIA_BASE_URL || 'https://api.prettyglitz.in').trim().replace(/\/+$/, ''),
  };

  for (const raw of argv) {
    if (raw === '--apply') args.apply = true;
    else if (raw === '--fetch-missing') args.fetchMissing = true;
    else if (raw.startsWith('--source=')) args.source = raw.slice('--source='.length).replace(/^["']|["']$/g, '');
    else if (raw.startsWith('--base-url=')) args.baseUrl = raw.slice('--base-url='.length).replace(/\/+$/, '');
  }
  return args;
};

const isCloudinaryUrl = (url) =>
  typeof url === 'string' && /https?:\/\/[^/]*cloudinary\.com\/[^?#]*\/image\/upload\//i.test(url);

/**
 * Extracts filename and stem from a Cloudinary URL regardless of transform or version segments.
 */
const extractCloudinaryAssetKey = (url) => {
  if (!isCloudinaryUrl(url)) return null;
  const cleanUrl = url.split(/[?#]/)[0];
  const marker = '/image/upload/';
  const idx = cleanUrl.toLowerCase().indexOf(marker);
  if (idx === -1) return null;

  let rest = cleanUrl.slice(idx + marker.length);
  const segments = rest.split('/').filter(Boolean);
  while (segments.length > 1) {
    const head = segments[0];
    if (/^v\d+$/i.test(head) || /^[a-z]{1,3}_[^,/]+(?:,[a-z]{1,3}_[^,/]+)*$/i.test(head)) {
      segments.shift();
    } else {
      break;
    }
  }

  let fileSegment = segments[segments.length - 1] || '';
  try {
    fileSegment = decodeURIComponent(fileSegment);
  } catch {
    // Keep raw segment if malformed encoding
  }

  if (!fileSegment) return null;
  const parsed = path.posix.parse(fileSegment);
  return {
    fileNameLower: fileSegment.toLowerCase(),
    stemLower: (parsed.name || fileSegment).toLowerCase(),
    safeBaseName: sanitizeBaseName(parsed.name || fileSegment),
  };
};

/**
 * Recursively indexes all image files inside `--source` by exact filename and extensionless stem.
 */
const buildSourceFileIndex = async (sourceDir) => {
  const byExactName = new Map();
  const byStem = new Map();
  let scannedCount = 0;

  if (!sourceDir || !fs.existsSync(sourceDir)) {
    return { byExactName, byStem, scannedCount };
  }

  const walk = async (dir) => {
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        const parsed = path.parse(entry.name);
        if (!IMAGE_EXTENSIONS.has(parsed.ext.toLowerCase())) continue;
        scannedCount += 1;
        byExactName.set(entry.name.toLowerCase(), fullPath);
        if (!byStem.has(parsed.name.toLowerCase())) {
          byStem.set(parsed.name.toLowerCase(), fullPath);
        }
      }
    }
  };

  await walk(sourceDir);
  return { byExactName, byStem, scannedCount };
};

const downloadBuffer = (url) =>
  new Promise((resolve, reject) => {
    https
      .get(url, { timeout: 20000 }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return resolve(downloadBuffer(res.headers.location));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode} fetching ${url}`));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      })
      .on('error', reject);
  });

/**
 * Collects all image URL slots across MongoDB collections without mutating documents.
 */
const collectCollectionRefs = async () => {
  const refs = [];
  const pushRef = (modelName, doc, getter, setter, preset = 'product') => {
    const oldUrl = getter(doc);
    if (isCloudinaryUrl(oldUrl)) {
      refs.push({ modelName, doc, oldUrl, setter, preset });
    }
  };

  const [
    products,
    banners,
    categories,
    subcategories,
    testimonials,
    campaigns,
    broadcasts,
    orders,
    transactions,
  ] = await Promise.all([
    Product.find({}),
    Banner.find({}),
    Category.find({}),
    Subcategory.find({}),
    Testimonial.find({}),
    Campaign.find({}),
    BroadcastNotification.find({}),
    Order.find({}),
    PaymentTransaction.find({}),
  ]);

  for (const p of products) {
    (p.images || []).forEach((img, idx) => {
      pushRef(
        'Product',
        p,
        () => img?.url,
        (newUrl, baseName) => {
          p.images[idx].url = newUrl;
          p.images[idx].publicId = baseName;
        }
      );
    });
    (p.colorVariants || []).forEach((cv, cIdx) => {
      (cv.images || []).forEach((img, iIdx) => {
        pushRef(
          'Product',
          p,
          () => img?.url,
          (newUrl, baseName) => {
            p.colorVariants[cIdx].images[iIdx].url = newUrl;
            p.colorVariants[cIdx].images[iIdx].publicId = baseName;
          }
        );
      });
    });
  }

  for (const b of banners) {
    ['mobileImage', 'tabletImage', 'desktopImage'].forEach((field) => {
      pushRef(
        'Banner',
        b,
        () => b[field]?.url,
        (newUrl, baseName) => {
          b[field].url = newUrl;
          b[field].publicId = baseName;
        },
        'banner'
      );
    });
  }

  for (const c of categories) {
    pushRef('Category', c, () => c.bannerImage, (newUrl) => { c.bannerImage = newUrl; });
  }

  for (const s of subcategories) {
    pushRef('Subcategory', s, () => s.bannerImage, (newUrl) => { s.bannerImage = newUrl; });
  }

  for (const t of testimonials) {
    pushRef(
      'Testimonial',
      t,
      () => t.avatar?.url,
      (newUrl, baseName) => {
        t.avatar.url = newUrl;
        t.avatar.publicId = baseName;
      }
    );
  }

  for (const camp of campaigns) {
    pushRef('Campaign', camp, () => camp.imageUrl, (newUrl) => { camp.imageUrl = newUrl; });
  }

  for (const bn of broadcasts) {
    pushRef('BroadcastNotification', bn, () => bn.imageUrl, (newUrl) => { bn.imageUrl = newUrl; });
  }

  for (const ord of orders) {
    (ord.items || []).forEach((item, idx) => {
      pushRef('Order', ord, () => item?.image, (newUrl) => { ord.items[idx].image = newUrl; });
    });
  }

  for (const tx of transactions) {
    (tx.items || []).forEach((item, idx) => {
      pushRef('PaymentTransaction', tx, () => item?.image, (newUrl) => { tx.items[idx].image = newUrl; });
    });
  }

  return refs;
};

const runMigration = async () => {
  const args = parseArgs(process.argv.slice(2));
  if (!args.source && !args.fetchMissing) {
    console.error('Error: Provide --source="<path-to-downloaded-images>" (or --fetch-missing).');
    process.exit(1);
  }

  dns.setServers(['8.8.8.8', '8.8.4.4']);
  if (!process.env.MONGO_URI) {
    console.error('Error: MONGO_URI is not set in backend/.env');
    process.exit(1);
  }

  console.log(`\n[Migration] Mode: ${args.apply ? 'APPLY (writes files & updates MongoDB)' : 'DRY RUN (read-only preview)'}`);
  console.log(`[Migration] Target Base URL: ${args.baseUrl}`);

  const sourceIndex = await buildSourceFileIndex(args.source);
  console.log(`[Migration] Indexed ${sourceIndex.scannedCount} image files from ${args.source || '(none)'}`);

  await mongoose.connect(process.env.MONGO_URI);
  console.log('[Migration] Connected to MongoDB.');

  const refs = await collectCollectionRefs();
  console.log(`[Migration] Found ${refs.length} Cloudinary URL references across all collections.`);

  const mediaDir = args.apply ? await ensureMediaDir() : getMediaDir();
  const uniqueTasks = new Map();

  for (const ref of refs) {
    const keyInfo = extractCloudinaryAssetKey(ref.oldUrl);
    if (!keyInfo) continue;

    const existing = uniqueTasks.get(ref.oldUrl);
    if (existing) {
      if (ref.preset === 'banner') existing.preset = 'banner';
      existing.refs.push(ref);
      continue;
    }

    const localPath =
      sourceIndex.byExactName.get(keyInfo.fileNameLower) ||
      sourceIndex.byStem.get(keyInfo.stemLower) ||
      null;

    uniqueTasks.set(ref.oldUrl, {
      oldUrl: ref.oldUrl,
      baseName: keyInfo.safeBaseName,
      localPath,
      preset: ref.preset,
      refs: [ref],
    });
  }

  let matchedLocal = 0;
  let missingLocal = 0;
  let downloadedRemote = 0;
  let totalInputBytes = 0;
  let totalOutputBytes = 0;
  const backupEntries = [];
  const modifiedDocs = new Map();
  const missingList = [];

  for (const task of uniqueTasks.values()) {
    let buffer = null;

    if (task.localPath) {
      matchedLocal += 1;
      if (args.apply) {
        buffer = await fsp.readFile(task.localPath);
      } else {
        const stat = await fsp.stat(task.localPath);
        totalInputBytes += stat.size;
      }
    } else if (args.fetchMissing) {
      if (args.apply) {
        try {
          buffer = await downloadBuffer(task.oldUrl);
          downloadedRemote += 1;
        } catch (err) {
          missingLocal += 1;
          missingList.push(`${task.oldUrl} (${err.message})`);
          continue;
        }
      } else {
        missingLocal += 1;
        missingList.push(task.oldUrl);
      }
    } else {
      missingLocal += 1;
      missingList.push(task.oldUrl);
      continue;
    }

    const newUrl = `${args.baseUrl}/uploads/media/${task.baseName}.webp`;

    if (args.apply && buffer) {
      totalInputBytes += buffer.length;
      const result = await processImageBufferToMediaDir(buffer, task.baseName, {
        preset: task.preset,
        mediaDir,
        skipIfExists: false,
      });
      totalOutputBytes += result.totalBytes || 0;

      for (const ref of task.refs) {
        ref.setter(newUrl, task.baseName);
        modifiedDocs.set(`${ref.modelName}:${ref.doc._id}`, ref.doc);
        backupEntries.push({
          model: ref.modelName,
          docId: String(ref.doc._id),
          oldUrl: ref.oldUrl,
          newUrl,
        });
      }
    }
  }

  console.log('\n─── Summary ──────────────────────────────────────────────');
  console.log(`Unique Cloudinary URLs in DB : ${uniqueTasks.size}`);
  console.log(`Matched in local folder      : ${matchedLocal}`);
  if (downloadedRemote > 0) {
    console.log(`Downloaded via --fetch-missing: ${downloadedRemote}`);
  }
  console.log(`Missing / unmatched URLs     : ${missingLocal}`);
  if (totalInputBytes > 0) {
    console.log(`Input size (matched assets)  : ${(totalInputBytes / (1024 * 1024)).toFixed(2)} MB`);
  }
  if (args.apply) {
    console.log(`Output size (all 4 WebPs)    : ${(totalOutputBytes / (1024 * 1024)).toFixed(2)} MB`);
  }

  if (missingList.length > 0) {
    console.log('\nUnmatched URLs (sample up to 15):');
    missingList.slice(0, 15).forEach((u) => console.log(`  - ${u}`));
  }

  if (args.apply) {
    const backupFile = path.join(__dirname, `migration-backup-${Date.now()}.json`);
    await fsp.writeFile(backupFile, JSON.stringify(backupEntries, null, 2), 'utf8');
    console.log(`\n[Migration] Backup written to ${backupFile}`);

    let savedDocs = 0;
    for (const doc of modifiedDocs.values()) {
      await doc.save({ validateModifiedOnly: true });
      savedDocs += 1;
    }
    console.log(`[Migration] Updated ${savedDocs} MongoDB documents cleanly.`);
  } else {
    console.log('\nDry run complete. Re-run with --apply when ready to write WebP files and update MongoDB.');
  }

  await mongoose.disconnect();
};

if (require.main === module) {
  runMigration().catch((err) => {
    console.error('[Migration] Fatal error:', err);
    process.exit(1);
  });
}

module.exports = {
  parseArgs,
  isCloudinaryUrl,
  extractCloudinaryAssetKey,
  buildSourceFileIndex,
};
