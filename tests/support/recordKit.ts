// What a test of recording needs: Chromium's fake microphone and camera, every stream the page opens put on a list so a test
// can see that none is left running, and the waits for a memo or a video to be recording.
import type { BrowserContext, Page } from 'playwright';

declare global {
  interface Window {
    __streams?: MediaStream[];
  }
}

export const FAKE_DEVICES = ['--use-fake-device-for-media-stream'];

// Every stream the page opens goes on a list, before the app's own code runs. Launch passes this as `prepare`.
export async function watchStreams(context: BrowserContext) {
  await context.addInitScript(() => {
    const devices = navigator.mediaDevices;
    if (!devices) return;
    window.__streams = [];
    const real = devices.getUserMedia.bind(devices);
    devices.getUserMedia = async constraints => {
      const stream = await real(constraints);
      window.__streams?.push(stream);
      return stream;
    };
  });
}

// the tracks of every stream the page has opened so far that have not ended
export const openTracks = (page: Page) =>
  page.evaluate(
    () => (window.__streams ?? []).flatMap(s => s.getTracks()).filter(t => t.readyState !== 'ended').length,
  );

// how many streams the page has opened with a microphone, or with a camera
export const streamsOpened = (page: Page, kind: 'audio' | 'video') =>
  page.evaluate(
    kind =>
      (window.__streams ?? []).filter(s => (kind === 'audio' ? s.getAudioTracks() : s.getVideoTracks()).length).length,
    kind,
  );

export const memoRecording = (page: Page, id: string) =>
  page.waitForFunction(id => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    return c?.type === 'voiceMemo' && c.rec === true && !c.starting && !c.count;
  }, id);

// a video's clock leaves 0:00 once the recorder has begun
export const videoRecording = (page: Page, id: string) =>
  page.waitForFunction(id => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    const time = document.querySelector(`#cards [data-id="${id}"] .vd-rtime`)?.textContent;
    return c?.type === 'video' && c.rec === true && !c.count && !!time && time !== '0:00';
  }, id);
