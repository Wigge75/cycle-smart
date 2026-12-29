import 'react';

declare module 'react' {
  interface CSSProperties { '--zone'?: string }
}

declare global {
  /** Stand der App aus Git, siehe vite.config.ts. */
  const __APP_VERSION__: string;
}
