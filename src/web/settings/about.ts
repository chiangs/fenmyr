import { type AppBuild, detailsText, releaseUrl, versionLine } from '../../shared/buildStamp.ts';
import { channelFor } from '../../shared/updateChannel.ts';
import { $ } from '../core/dom.ts';
import { settings } from './settings.ts';

// The build this copy is, asked for once. About, the update line and Myra's snapshot all name the version from it.
let build: AppBuild | null = null;
let loading: Promise<unknown> | null = null;

export function loadBuild() {
  loading ??= Fenmyr.appBuild().then(
    b => {
      build = b;
    },
    () => {},
  );
  return loading;
}
export const currentBuild = () => build;
export const installedLine = () => (build ? versionLine(build) : '');
export const currentChannel = () => channelFor(settings.updateChannel, build?.version ?? '');

export function initAbout() {
  loadBuild().then(() => {
    if (!build) return;
    // the version is the link and the rest of the line stays text, so #aboutVersion still reads as the whole line
    $('aboutRelease').textContent = build.version;
    $('aboutRest').textContent = installedLine().slice(build.version.length);
    const url = releaseUrl(build);
    $('aboutRelease').onclick = () => Fenmyr.openURL(url);
  });
  $('copyDetails').onclick = async () => {
    await loadBuild();
    if (!build) return;
    try {
      await navigator.clipboard.writeText(detailsText(build));
    } catch (_e) {
      return;
    }
    $('copyDetails').textContent = 'Copied';
    setTimeout(() => {
      $('copyDetails').textContent = 'Copy details';
    }, 1500);
  };
}
