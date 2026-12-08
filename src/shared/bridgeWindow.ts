// The window properties both sides of the bridge use, declared once so the page and src/host/preload.ts agree on them.
// The preload gives fenmyrHost and fenmyrWindow, and calls the two the page sets.
declare global {
  interface Window {
    fenmyrHost?: { platform?: string; test?: boolean; post(msg: unknown): void; pathOf?(file: File): string };
    fenmyrWindow?: { minimize(): void; maximize(): void; close(): void };
    __fenmyrReply?: (id: number, ok: boolean, value: unknown) => void;
    __fenmyrEvent?: (name: string, data: unknown) => void;
  }
}

export {};
