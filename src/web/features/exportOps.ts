import type { Ops } from '../../shared/ops.ts';
import { call, picture } from '../hostCall.ts';

export const exportOps = {
  docPDF: (html: string, name: string, paper: 'a4' | 'letter') => call('docPDF', { html, name, paper }),
  saveFile: (data: string, name: string, ext: string) => call('saveFile', { data, name, ext }),
  exportRect: (o: Ops['export']['args']) => picture('export', o),
};

export const exportFallbacks: typeof exportOps = {
  async exportRect() {
    throw new Error('Exporting works in the desktop app');
  },
  // in a browser: an ordinary download
  async saveFile(data: string, name: string, ext: string) {
    const bin = atob(data),
      u8 = Uint8Array.from(bin, c => c.charCodeAt(0));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([u8], {
        type:
          ext === 'docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : 'application/octet-stream',
      }),
    );
    a.download = `${name}.${ext}`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 4000);
    return `${name}.${ext}`;
  },
  // in a browser: print the doc in a hidden frame, and the browser's own "Save as PDF" does the rest
  async docPDF(html: string) {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0';
    document.body.appendChild(f);
    f.srcdoc = html.replace(/__WEB__\//g, location.href.replace(/[^/]*$/, ''));
    await new Promise(r => {
      f.onload = r;
    });
    await f.contentDocument?.fonts?.ready;
    f.contentWindow?.focus();
    f.contentWindow?.print();
    setTimeout(() => f.remove(), 60000);
    return '';
  },
};
