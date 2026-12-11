const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

let cachedSharp = undefined;
const getSharp = () => {
  if (cachedSharp !== undefined) return cachedSharp;
  try {
    cachedSharp = require('sharp');
  } catch (err) {
    console.warn('[Media] sharp unavailable on this runtime:', err.message);
    cachedSharp = null;
  }
  return cachedSharp;
};

const RESPONSIVE_WIDTHS = [200, 400, 800];
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
]);

/**
 * Resolves the root directory where local uploads are stored and served from (`/uploads`).
 */
const getUploadsRoot = () => {
  const configured = (process.env.UPLOAD_DIR || '').trim();
  return path.resolve(configured || path.join(__dirname, '..', 'uploads'));
};

/**
 * Resolves the media subdirectory (`<uploadsRoot>/media`).
 */
const getMediaDir = () => path.join(getUploadsRoot(), 'media');

/**
 * Ensures upload directories exist on disk.
 */
const ensureMediaDir = async () => {
  const dir = getMediaDir();
  await fsp.mkdir(dir, { recursive: true });
  return dir;
};

/**
 * Validates image file buffer magic bytes to guard against spoofed extensions/MIME types.
 */
const isValidImageBuffer = (buf) => {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  // WEBP: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return true;
  }
  // AVIF / HEIF: ISO-BMFF 'ftyp' box
  if (buf.toString('ascii', 4, 8) === 'ftyp') return true;
  return false;
};

/**
 * Normalizes a filename stem cleanly so paths are URL-safe and immune to directory traversal.
 */
const sanitizeBaseName = (rawName = '') => {
  const parsed = path.parse(String(rawName || 'image')).name;
  const cleaned = parsed
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || `img-${Date.now()}`;
};

/**
 * Generates a unique URL-safe filename stem for fresh Admin uploads.
 */
const createUniqueBaseName = (originalName = '') => {
  const stem = sanitizeBaseName(originalName);
  const suffix = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
  return `${stem}-${suffix}`;
};

/**
 * Resolves public base URL (e.g. https://api.prettyglitz.in) for persisted asset links.
 */
const getMediaBaseUrl = (req = null) => {
  const configured = (process.env.MEDIA_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (req && req.get && req.get('host')) {
    return `${req.protocol}://${req.get('host')}`.replace(/\/+$/, '');
  }
  return `http://localhost:${process.env.PORT || 5000}`;
};

/**
 * Converts an image Buffer into an optimized master `.webp` plus `-200w.webp`,
 * `-400w.webp`, and `-800w.webp` responsive siblings inside `uploads/media/`.
 */
const processImageBufferToMediaDir = async (
  buffer,
  baseName,
  { preset = 'product', mediaDir = null, skipIfExists = false } = {}
) => {
  if (!isValidImageBuffer(buffer)) {
    throw new Error('Invalid or unsupported image file format.');
  }

  const targetDir = mediaDir || (await ensureMediaDir());
  const safeBase = sanitizeBaseName(baseName);
  const masterMaxWidth = preset === 'banner' ? 2400 : 1600;
  const masterQuality = 95;

  const masterPath = path.join(targetDir, `${safeBase}.webp`);
  if (skipIfExists && fs.existsSync(masterPath)) {
    return {
      baseName: safeBase,
      relativePath: `/uploads/media/${safeBase}.webp`,
      variants: {
        w200: `/uploads/media/${safeBase}-200w.webp`,
        w400: `/uploads/media/${safeBase}-400w.webp`,
        w800: `/uploads/media/${safeBase}-800w.webp`,
        master: `/uploads/media/${safeBase}.webp`,
      },
      skipped: true,
    };
  }

  const sharpLib = getSharp();
  if (!sharpLib) {
    // Graceful fallback if sharp native binary isn't installed on host: save original file and link responsive paths so none 404
    const fallbackPath = path.join(targetDir, `${safeBase}.webp`);
    await fsp.writeFile(fallbackPath, buffer);
    for (const width of RESPONSIVE_WIDTHS) {
      const variantPath = path.join(targetDir, `${safeBase}-${width}w.webp`);
      try {
        await fsp.unlink(variantPath);
      } catch {}
      try {
        await fsp.link(fallbackPath, variantPath);
      } catch {
        await fsp.copyFile(fallbackPath, variantPath);
      }
    }
    return {
      baseName: safeBase,
      relativePath: `/uploads/media/${safeBase}.webp`,
      variants: {
        w200: `/uploads/media/${safeBase}-200w.webp`,
        w400: `/uploads/media/${safeBase}-400w.webp`,
        w800: `/uploads/media/${safeBase}-800w.webp`,
        master: `/uploads/media/${safeBase}.webp`,
      },
      masterBytes: buffer.length,
      totalBytes: buffer.length,
      skipped: false,
      fallback: true,
    };
  }

  // Auto-orient according to EXIF, strip private metadata by default in Sharp
  const basePipeline = sharpLib(buffer, { failOn: 'error' }).rotate();
  const lanczosKernel = sharpLib.kernel?.lanczos3;

  const writeTasks = [
    basePipeline
      .clone()
      .resize({
        width: masterMaxWidth,
        withoutEnlargement: true,
        kernel: lanczosKernel,
      })
      .webp({ quality: masterQuality, effort: 4, smartSubsample: false })
      .toFile(masterPath),
    ...RESPONSIVE_WIDTHS.map((width) => {
      const variantPath = path.join(targetDir, `${safeBase}-${width}w.webp`);
      const quality = width <= 200 ? 90 : 92;
      return basePipeline
        .clone()
        .resize({
          width,
          withoutEnlargement: true,
          kernel: lanczosKernel,
        })
        .webp({ quality, effort: 4, smartSubsample: false })
        .toFile(variantPath);
    }),
  ];

  const results = await Promise.all(writeTasks);
  const totalBytes = results.reduce((sum, info) => sum + (info?.size || 0), 0);

  return {
    baseName: safeBase,
    relativePath: `/uploads/media/${safeBase}.webp`,
    variants: {
      w200: `/uploads/media/${safeBase}-200w.webp`,
      w400: `/uploads/media/${safeBase}-400w.webp`,
      w800: `/uploads/media/${safeBase}-800w.webp`,
      master: `/uploads/media/${safeBase}.webp`,
    },
    masterBytes: results[0]?.size || 0,
    totalBytes,
    skipped: false,
  };
};

// Multer memory upload configuration (15 MB max input before Sharp WebP shrinking)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has((file.mimetype || '').toLowerCase())) {
      return cb(new Error('Only JPEG, PNG, WebP, or AVIF images are allowed.'));
    }
    return cb(null, true);
  },
});

module.exports = {
  RESPONSIVE_WIDTHS,
  getUploadsRoot,
  getMediaDir,
  ensureMediaDir,
  isValidImageBuffer,
  sanitizeBaseName,
  createUniqueBaseName,
  getMediaBaseUrl,
  processImageBufferToMediaDir,
  upload,
};
