import { compareVersions } from '../../shared/version.ts';
import { $ } from '../core/dom.ts';
import { addDemoProject, demoProjectId } from '../library/demoProject.ts';
import { openHome } from '../library/home.ts';
import { esc } from '../ui/dom.ts';
import { openBetaBoard } from './betaBoardMaker.ts';
import { NEWS, type NewsItem } from './newsItems.ts';
import { startTourHere } from './tour.ts';

// ---------- what's new: a little card, once, the first time a new version opens ----------
// the demo project, shown in Home: the one there is, else one added first
async function showDemoProject() {
  const project = demoProjectId() ?? (await addDemoProject());
  if (project) openHome(`project:${project}`);
}

// the button on each version's card, to try the headline thing; a version takes the newest entry up to it, and null
// is a card with no button
const NEWS_TRY: Record<string, [label: string, run: () => void] | null> = {
  '1.0.0': ['Take the tour', startTourHere],
  // someone who upgraded to the beta was onboarded long ago, so this is their way to the board
  // and to each later beta's board, which a version makes anew, beside the one they filled in
  '1.1.0-beta.1': ['Open the Beta testing board', () => void openBetaBoard()],
  // someone who already has boards is offered the demo here, and never gets it without asking
  '1.1.0': ['Add the demo project', () => void showDemoProject()],
};

export const newsKey = 'fenmyr:newsSeen';

// The running version. In a browser, where the page runs for development, it can't be told, so it counts as the newest
// one with news.
export const currentVersion = async () => (await Fenmyr.version().catch(() => '')) || Object.keys(NEWS).at(-1) || '';

export async function maybeNews() {
  const v = await currentVersion();
  let seen = null;
  try {
    seen = localStorage.getItem(newsKey);
    // ignores on purpose: storage can be blocked; with nothing remembered as seen, all the news shows
  } catch (_e) {}
  try {
    localStorage.setItem(newsKey, v);
    // ignores on purpose: storage can be blocked or full; the news shows again next time
  } catch (_e) {}
  // everything new since the version you last saw (a small fix release has no card of its own)
  const after = (x: string, y: string) => compareVersions(x, y) > 0;
  const items = Object.keys(NEWS)
    .filter(k => (!seen || after(k, seen)) && !after(k, v))
    .flatMap(k => NEWS[k] ?? []);
  if (seen === v || !items.length) return;
  $('newsV').textContent = `Fenmyr ${v}`;
  const newsLine = ([icon, title, line]: NewsItem) => {
    const pic = Icon(icon),
      t = esc(title),
      d = esc(line);
    return `<li><span class="nw-e">${pic}</span><div><b>${t}</b><small>${d}</small></div></li>`;
  };
  $('newsList').innerHTML = items.map(newsLine).join('');
  const tryK = Object.keys(NEWS_TRY)
      .filter(k => !after(k, v))
      .pop(),
    tr = tryK ? NEWS_TRY[tryK] : null;
  $('newsTry').hidden = !tr;
  if (tr) {
    $('newsTry').textContent = tr[0];
    $('newsTry').onclick = () => {
      closeNews();
      tr[1]();
    };
  }
  $('news').classList.add('on');
}

const closeNews = () => $('news').classList.remove('on');
export function initNews() {
  $('newsOk').onclick = closeNews;

  $('news').onclick = e => {
    if (e.target === $('news')) closeNews();
  };
}
