// Every id the app asks for is in index.html or was just created; the few optional lookups check the result.
export const $ = (id: string) => document.getElementById(id) as HTMLElement;
export let stage: HTMLElement;
export let world: HTMLElement;
export let cardsEl: HTMLElement;
export let wires: HTMLElement;
// above the words on the wires, so a wire's handles stay under the pointer where its words sit
export let wireHandles: HTMLElement;
export let wireLabels: HTMLElement;
export let grid: HTMLElement;
// the board's surface in the matte finish: its grain, and the edges of the grid's shapes pressed into it
export let ground: HTMLElement;
// the tools, the bottom bar and what opens over them sit outside the stage, at body level, and a drop, the wheel or a
// right-click on them still belongs to the board under them
export let boardLayers: HTMLElement[];
export function initDom() {
  stage = $('stage');
  world = $('world');
  cardsEl = $('cards');
  wires = $('wires');
  wireHandles = $('wireHandles');
  wireLabels = $('wireLabels');
  grid = $('grid');
  ground = $('ground');
  boardLayers = [stage, $('tools'), $('dock'), $('overBar')];
}
