/**
 * Resolves the customer storefront base URL across local development and deployed environments.
 */
export const getStorefrontUrl = () => {
  const configured = (process.env.REACT_APP_STOREFRONT_URL || '').trim();
  if (configured) return configured.replace(/\/$/, '');

  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://localhost:3000';
    }
  }
  return 'https://prettyglitz.in';
};
