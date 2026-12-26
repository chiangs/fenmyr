// What Home and setup ask of the demo project, handed over by main.ts at start. They sit in a cycle of imports that
// demoProject.ts's own would join, so they ask through this rather than importing it.
export type DemoOffer = { id: () => string | null; add: () => Promise<string | null> };

let offer: DemoOffer | null = null;

export const offerDemo = (o: DemoOffer) => {
  offer = o;
};

/** The id of the project the demo was last added as, while a project has it (demoProjectId in demoProject.ts). */
export const demoHeld = () => offer?.id() ?? null;

/** Adds the demo project and answers with its id, or null when it could not be added (addDemoProject in demoProject.ts). */
export const demoAdd = async () => (await offer?.add()) ?? null;
