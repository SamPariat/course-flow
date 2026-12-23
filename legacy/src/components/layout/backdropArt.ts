/**
 * The numbers behind the background pattern, kept apart from the drawing so the contrast test can check them: the light
 * beams must never make a background too pale to read on (tests/unit/contrast.test.ts).
 */
export const BEAM_COLOUR = '#e6d2c2'
/** How much of that colour lies over the page where a beam is brightest. */
export const BEAM_PEAK = 0.037

/** Each beam: where its top edge starts and how wide it is (drawing units, left to right), and its share of the peak. */
export const BEAMS: { x: number; w: number; strength: number }[] = [
  { x: 1003, w: 48, strength: 1 },
  { x: 1078, w: 88, strength: 0.8 },
  { x: 1208, w: 40, strength: 1 },
  { x: 1283, w: 104, strength: 0.6 },
]
