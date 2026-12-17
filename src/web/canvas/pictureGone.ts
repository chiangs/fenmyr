// Pictures this computer lacks because they were too big for the repo (#518), by the address their card holds. The card
// says so in place of the picture; pictureWatch.ts asks the host why a picture didn't load, and marks the ones it says.
const tooBig = new Set<string>();
export const isTooBig = (src: string) => tooBig.has(src);
export const markTooBig = (src: string) => {
  tooBig.add(src);
};

const TOO_BIG_WORDS = 'This picture is too big for the repo, so it is only on the computer it was added on.';
export const pictureTooBig = () => `<div class="imgwrap img-gone"><p>${TOO_BIG_WORDS}</p></div>`;
