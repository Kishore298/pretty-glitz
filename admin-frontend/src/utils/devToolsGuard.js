/**
 * Production-only casual deterrent for right-click inspect and common DevTools shortcuts.
 * Note: Browsers intentionally allow users to open DevTools via browser menus or flags;
 * this restricts accidental/casual inspection while preserving right-click in form fields.
 */
export const installDevToolsGuard = () => {
  if (typeof window === 'undefined' || process.env.NODE_ENV !== 'production') {
    return;
  }

  document.addEventListener('contextmenu', (e) => {
    const tag = e.target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) {
      return;
    }
    e.preventDefault();
  });

  document.addEventListener('keydown', (e) => {
    const key = String(e.key || '').toUpperCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;

    if (
      key === 'F12' ||
      (ctrlOrMeta && e.shiftKey && (key === 'I' || key === 'J' || key === 'C')) ||
      (ctrlOrMeta && e.altKey && (key === 'I' || key === 'J' || key === 'C')) ||
      (ctrlOrMeta && key === 'U')
    ) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
};
