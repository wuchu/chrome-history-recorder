import type { WebContents } from 'electron';
import type { SignInPage } from '../sign-in';

export function createWebContentsSignInPage(contents: WebContents): SignInPage {
  return {
    getUrl: () => contents.getURL(),
    executeJavaScript: async <T = unknown>(code: string): Promise<T> =>
      (await contents.executeJavaScript(code, false)) as T,
  };
}
