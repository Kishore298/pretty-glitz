const express = require('express');
const router = express.Router();
const {
  upload,
  createUniqueBaseName,
  getMediaBaseUrl,
  processImageBufferToMediaDir,
} = require('../utils/mediaStorage');
const { protectAdmin } = require('../middleware/authMiddleware');

router.post('/', protectAdmin, (req, res) => {
  upload.single('image')(req, res, async (uploadErr) => {
    if (uploadErr) {
      const statusCode = uploadErr.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return res.status(statusCode).json({
        message: uploadErr.message || 'Invalid image upload request',
      });
    }

    try {
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ message: 'No file uploaded' });
      }

      const preset = req.query.preset === 'banner' ? 'banner' : 'product';
      const baseName = createUniqueBaseName(req.file.originalname);
      const result = await processImageBufferToMediaDir(req.file.buffer, baseName, { preset });
      const baseUrl = getMediaBaseUrl(req);

      return res.json({
        url: `${baseUrl}${result.relativePath}`,
        filename: `${result.baseName}.webp`,
        variants: {
          w200: `${baseUrl}${result.variants.w200}`,
          w400: `${baseUrl}${result.variants.w400}`,
          w800: `${baseUrl}${result.variants.w800}`,
          master: `${baseUrl}${result.variants.master}`,
        },
        size: result.masterBytes,
      });
    } catch (err) {
      console.error('Upload Error:', err);
      const isInvalidFormat = /invalid or unsupported image/i.test(err.message || '');
      return res.status(isInvalidFormat ? 400 : 500).json({
        message: isInvalidFormat ? err.message : 'Failed to process and upload image',
      });
    }
  });
});

module.exports = router;
