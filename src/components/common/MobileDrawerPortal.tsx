import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface MobileDrawerContextValue {
  isOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
}

const MobileDrawerContext = createContext<MobileDrawerContextValue>({
  isOpen: false,
  openDrawer: () => {},
  closeDrawer: () => {},
  toggleDrawer: () => {},
});

export const useMobileDrawer = () => useContext(MobileDrawerContext);

interface MobileDrawerProviderProps {
  desktopBreakpointPx?: number;
  children: React.ReactNode;
}

/**
 * Isolates mobile drawer open/close state from heavy portal layouts.
 * Because `children` is passed as a React prop from the parent portal,
 * toggling `isOpen` ONLY re-renders consumers of `useMobileDrawer()`
 * (trigger buttons and MobileDrawerPortal) — zero re-render of dashboards/tables.
 */
export const MobileDrawerProvider: React.FC<MobileDrawerProviderProps> = ({
  desktopBreakpointPx = 768,
  children,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  const openDrawer = useCallback(() => setIsOpen(true), []);
  const closeDrawer = useCallback(() => setIsOpen(false), []);
  const toggleDrawer = useCallback(() => setIsOpen((prev) => !prev), []);

  useEffect(() => {
    if (!isOpen) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    const mediaQuery =
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia(`(min-width: ${desktopBreakpointPx}px)`)
        : null;

    const handleMediaChange = (ev: MediaQueryListEvent) => {
      if (ev.matches) {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKey);
    mediaQuery?.addEventListener?.('change', handleMediaChange);

    return () => {
      window.removeEventListener('keydown', handleKey);
      mediaQuery?.removeEventListener?.('change', handleMediaChange);
    };
  }, [isOpen, desktopBreakpointPx]);

  return (
    <MobileDrawerContext.Provider
      value={{
        isOpen,
        openDrawer,
        closeDrawer,
        toggleDrawer,
      }}
    >
      {children}
    </MobileDrawerContext.Provider>
  );
};

interface MobileDrawerPortalProps {
  drawerBgClass?: string;
  hideBelowClass?: string;
  ariaLabel?: string;
  children: React.ReactNode;
}

/**
 * Renders the mobile slide-over drawer directly into `document.body`
 * via React Portal so ancestor overflow-x:clip, sticky headers, or transforms
 * never block pointer/touch events or freeze the screen.
 */
export const MobileDrawerPortal: React.FC<MobileDrawerPortalProps> = ({
  drawerBgClass = 'bg-white',
  hideBelowClass = 'md:hidden',
  ariaLabel = 'Mobile Navigation',
  children,
}) => {
  const { isOpen, closeDrawer } = useMobileDrawer();

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      className={`fixed inset-0 z-[9999] flex ${hideBelowClass} overscroll-none`}
    >
      <div
        className={`relative z-10 w-[84vw] max-w-[320px] h-[100dvh] ${drawerBgClass} shadow-2xl flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
      <button
        type="button"
        aria-label="Close navigation menu"
        onClick={closeDrawer}
        className="flex-1 h-[100dvh] bg-slate-950/60 touch-none cursor-default"
      />
    </div>,
    document.body
  );
};
