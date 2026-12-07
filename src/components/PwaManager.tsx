'use client';

import React, { useEffect, useState } from 'react';

export function PwaManager() {
  const [swActive, setSwActive] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then(() => setSwActive(true))
        .catch((err) => console.error('SW registration failed:', err));
    }
  }, []);

  return <span data-pwa-sw={swActive ? 'active' : 'pending'} hidden />;
}

export default PwaManager;