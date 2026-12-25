import React from 'react';
import { createPortal } from 'react-dom';

interface ModalPortalProps {
  children: React.ReactNode;
}

/**
 * Renders full-screen modals directly into document.body so they always
 * sit above sticky headers, mobile bottom tab bars, and floating AI buttons
 * regardless of ancestor CSS stacking contexts.
 */
export const ModalPortal: React.FC<ModalPortalProps> = ({ children }) => {
  if (typeof document === 'undefined') {
    return <>{children}</>;
  }
  return createPortal(children, document.body);
};
