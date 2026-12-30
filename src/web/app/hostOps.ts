import { appBuildOf, readStamp } from '../../shared/buildStamp.ts';
import type { Ops } from '../../shared/ops.ts';
import type { UpdateChannel } from '../../shared/updateChannel.ts';
import { call, desktopOnly } from '../hostCall.ts';
import { NEWS } from './newsItems.ts';

export const appOps = {
  caelestia: () => call('caelestia'),
  chromiumLicenses: () => call('chromiumLicenses'),
  version: () => call('version'),
  appBuild: () => call('appBuild'),
  assistiveTech: () => call('assistiveTech'),
  diagnostics: (channel: UpdateChannel) => call('diagnostics', { channel }),
  placeWindowButtons: (x: number, y: number) => call('placeWindowButtons', { x, y }),
  linkPreview: (url: string) => call('linkPreview', { url }),
  songLookup: (song: Ops['songLookup']['args']) => call('songLookup', song),
  fetchImage: (url: string) => call('fetchImage', { url }),
  openURL: (url: string) => call('openURL', { url }),
  log: (event: Ops['log']['args']) => call('log', event),
  reveal: (path?: string) => call('reveal', path ? { path } : {}),
  fonts: () => call('fonts'),
  updateCheck: (channel: UpdateChannel) => call('updateCheck', { channel }),
  updateNow: (channel: UpdateChannel) => call('updateNow', { channel }),
  updateProgress: () => call('updateProgress'),
  updateEnded: () => call('updateEnded'),
  updatePrepare: () => call('updatePrepare'),
};

export const appFallbacks: typeof appOps = {
  async caelestia() {
    return null;
  },
  chromiumLicenses: desktopOnly,
  updateCheck: desktopOnly,
  updatePrepare: desktopOnly,
  updateNow: desktopOnly,
  updateProgress: async () => null,
  updateEnded: async () => null,
  // a browser has no host to ask
  assistiveTech: async () => false,
  version: desktopOnly,
  diagnostics: desktopOnly,
  // a browser has no build of its own, so it counts as the newest version with news
  async appBuild() {
    return appBuildOf(Object.keys(NEWS).at(-1) ?? '', readStamp(null), {
      install: 'web',
      platform: 'web',
      arch: null,
      electron: null,
      chrome: null,
    });
  },
  // a browser's window has no buttons the page can move
  async placeWindowButtons() {
    return true as const;
  },
  async fetchImage(url: string) {
    return url;
  },
  // a browser has no host to keep a log
  async log() {
    return true as const;
  },
  async openURL(url: string) {
    window.open(url, '_blank');
    return true as const;
  },
  async fonts() {
    return [
      'DM Sans',
      'Caveat',
      'Inter',
      'Helvetica Neue',
      'Arial',
      'Georgia',
      'Times New Roman',
      'Courier New',
      'SF Pro Display',
      'Avenir Next',
      'Futura',
      'Menlo',
    ];
  },
  async reveal() {
    alert('Your boards live in this browser while you try Fenmyr here. In the desktop app this opens their folder.');
    return true as const;
  },
  async linkPreview(url: string) {
    let host = url;
    try {
      host = new URL(url).hostname.replace(/^www\./, '');
      // ignores on purpose: an address that doesn't parse keeps its whole text as the host
    } catch (_e) {}
    return { title: host, desc: url, image: '', tags: {} };
  },
  // looking a song up is the desktop app's: the sources it asks don't answer a page
  async songLookup() {
    return { genres: [], moodTags: [], about: '', aboutUrl: '', lyrics: '' };
  },
};
