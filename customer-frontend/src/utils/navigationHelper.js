/**
 * Safely navigates back within the SPA history stack (matching system/browser Back)
 * without risking exiting to an external origin when landing directly on a deep link.
 */
export const goBackInApp = (navigate, fallback = '/') => {
  const historyIdx = typeof window !== 'undefined' ? window.history.state?.idx : 0;
  if (typeof historyIdx === 'number' && historyIdx > 0) {
    navigate(-1);
    return;
  }
  navigate(fallback, { replace: true });
};
