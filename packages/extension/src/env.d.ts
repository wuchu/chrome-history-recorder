/// <reference types="wxt/vite-builder-env" />
/// <reference types="@wxt-dev/module-react" />

/** Build profile injected by `wxt.config.ts` (production | development | test). */
declare const __BMR_PROFILE__: 'production' | 'development' | 'test';

declare module '*.module.css' {
  const classes: Record<string, string>;
  export default classes;
}

