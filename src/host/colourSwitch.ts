// Hyprland offers a fullscreen window HDR on a monitor that has it. Electron takes the offer for its whole surface,
// whatever the page draws, and Hyprland then switches the monitor (#1364). Turning off Electron's Wayland colour
// management stops that. Only on Hyprland, so colours everywhere else stay as they were.

/** The Chromium feature that declares a window's colours to a Wayland desktop. */
export const HDR_FEATURE = 'WaylandWpColorManagerV1';

const onHyprland = (env: NodeJS.ProcessEnv) =>
  !!env.HYPRLAND_INSTANCE_SIGNATURE ||
  (env.XDG_CURRENT_DESKTOP ?? '').split(':').some(name => name.toLowerCase() === 'hyprland');

// a feature may carry a trial or parameters after its name: Name<Trial, Name:key/value
const names = (features: string) => features.split(',').map(f => f.trim().replace(/[<:].*$/, ''));

/** What `disable-features` is to be, with what it holds kept, or null when it stays as it is. `has` reads a switch
 *  Fenmyr was started with, and is empty for one it wasn't. */
export function disableFeatures(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  has: (name: string) => string,
): string | null {
  if (platform !== 'linux' || !onHyprland(env)) return null;
  const off = has('disable-features');
  if ([...names(has('enable-features')), ...names(off)].includes(HDR_FEATURE)) return null;
  return off ? `${off},${HDR_FEATURE}` : HDR_FEATURE;
}
