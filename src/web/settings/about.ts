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
    // ignores on purpose: without the build, About and the update line leave the version out, and the host logs a
    // call that fails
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
    said('copyDetails', 'Copied', 'Copy details');
  };
  $('copyDiagnostics').onclick = async () => {
    await loadBuild();
    try {
      await navigator.clipboard.writeText(await Fenmyr.diagnostics(currentChannel()));
    } catch (_e) {
      said('copyDiagnostics', 'Couldn’t copy', 'Copy diagnostics');
      return;
    }
    said('copyDiagnostics', 'Copied', 'Copy diagnostics');
  };
}

// a button says what happened in its own words for a moment, then goes back to its name
function said(id: string, words: string, name: string) {
  $(id).textContent = words;
  setTimeout(() => {
    $(id).textContent = name;
  }, 1500);
}
