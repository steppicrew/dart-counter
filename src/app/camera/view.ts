/** Enlarged part of the picture: moved by x and y screen pixels, then scaled from the top left. */
export interface View {
  scale: number;
  x: number;
  y: number;
}
export const WHOLE_PICTURE: View = { scale: 1, x: 0, y: 0 };
