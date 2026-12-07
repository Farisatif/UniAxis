'use client';

import React, { useEffect } from 'react';

export function PwaManager() {
  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .catch((err) => console.error('SW registration failed:', err));
    }
  }, []);

  return null;
}

export default PwaManager;