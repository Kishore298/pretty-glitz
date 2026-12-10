const LOCAL_MEDIA_WEBP_RE = /^(https?:\/\/[^?#]+\/uploads\/media\/[^/?#]+?)(?:-(?:200|400|800)w)?\.webp([?#].*)?$/i;

/**
 * Optimizes a local MilesWeb WebP URL or legacy Cloudinary URL for delivery.
 * @param {string} url - The original image URL
 * @param {number|object} options - Desired width in pixels OR an options object { width, height, crop, gravity }
 * @returns {string} - The optimized URL
 */
export const optimizeImageUrl = (url, options = 600) => {
  if (!url || typeof url !== 'string') {
    return url;
  }

  let width, height, crop = 'limit', gravity;

  if (typeof options === 'number') {
    width = options;
  } else if (typeof options === 'object' && options !== null) {
    width = options.width;
    height = options.height;
    crop = options.crop || 'limit';
    gravity = options.gravity;
  }

  const localMatch = url.match(LOCAL_MEDIA_WEBP_RE);
  if (localMatch) {
    const [, basePath, suffix = ''] = localMatch;
    if (width && width <= 240) return `${basePath}-200w.webp${suffix}`;
    if (width && width <= 500) return `${basePath}-400w.webp${suffix}`;
    if (width && width <= 900) return `${basePath}-800w.webp${suffix}`;
    return `${basePath}.webp${suffix}`;
  }

  const match =
    url.match(/^(https?:\/\/[^/]*cloudinary\.com\/[^/]+\/image\/upload\/)(.*)$/i) ||
    url.match(/^(https?:\/\/[^/]*cloudinary\.com\/image\/upload\/)(.*)$/i);

  if (!match) {
    return url;
  }

  const [, prefix, rest] = match;
  const firstSlash = rest.indexOf('/');
  const firstSeg = firstSlash === -1 ? '' : rest.slice(0, firstSlash);
  const hasExistingTransforms =
    Boolean(firstSeg) &&
    !/^v\d+$/.test(firstSeg) &&
    /^[a-z]{1,3}_[^,/]+(?:,[a-z]{1,3}_[^,/]+)*$/i.test(firstSeg);

  if (hasExistingTransforms) {
    return url;
  }

  let transformations = 'f_auto,q_auto:good';
  if (crop) transformations += `,c_${crop}`;
  if (width) transformations += `,w_${width}`;
  if (height) transformations += `,h_${height}`;
  if (gravity) transformations += `,g_${gravity}`;

  return `${prefix}${transformations}/${rest}`;
};