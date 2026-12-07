import { renderCard } from '../canvas/render.ts';
import { dropRecording } from './recordings.ts';
import { cams, type VideoCard } from './video.ts';

// Stops a recording and resolves once its card holds the video. One still in the countdown has recorded nothing and goes
// back to ready at once, with the camera on as a preview.
export function stopVideo(c: VideoCard): Promise<void> {
  const cam = cams.get(c.id);
  if (cam?.rec && !c.count) {
    // a second press, once the recorder has stopped, waits for its handler like the first
    if (cam.rec.state !== 'inactive') cam.rec.stop();
    return cam.saved ?? Promise.resolve();
  }
  c.rec = false;
  c.count = 0;
  c.ready = true;
  renderCard(c);
  dropRecording(c.id);
  return Promise.resolve();
}
