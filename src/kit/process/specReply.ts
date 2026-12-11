import { useEffect } from 'react';

// Fenmyr's preview asks the page for its spec by posting { fenmyrSpec: true } to it. The page answers once, with the spec
// as the views show it now. Nothing else is ever sent up, and only the parent window is listened to.
export function useSpecReply(markdown: string) {
  useEffect(() => {
    if (parent === window) return;
    const answer = (e: MessageEvent) => {
      if (e.source !== parent || typeof e.data !== 'object' || e.data === null) return;
      if (!('fenmyrSpec' in e.data) || e.data.fenmyrSpec !== true) return;
      parent.postMessage({ fenmyrPreview: true, type: 'spec', text: markdown }, '*');
    };
    addEventListener('message', answer);
    return () => removeEventListener('message', answer);
  }, [markdown]);
}
