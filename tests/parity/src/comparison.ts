import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

/** How far apart two photographs are. */
export class Comparison {
  /** From 0 (the same) to 1. */
  public readonly share: number;
  /** What differs, in red. */
  public readonly picture: Buffer;

  public constructor(before: Buffer, after: Buffer) {
    const [old, current] = [PNG.sync.read(before), PNG.sync.read(after)];
    const width = Math.max(old.width, current.width);
    const height = Math.max(old.height, current.height);
    const difference = new PNG({ width, height });
    // A page that is longer than the other differs by everything on the extra part.
    const [left, right] = [old, current].map((image) => this.#extend(image, width, height));
    if (left === undefined || right === undefined) throw new Error('Two photographs are needed');
    const changed = pixelmatch(left.data, right.data, difference.data, width, height, { threshold: 0.05 });
    this.share = changed / (width * height);
    this.picture = PNG.sync.write(difference);
  }

  #extend(image: PNG, width: number, height: number): PNG {
    const larger = new PNG({ width, height });
    PNG.bitblt(image, larger, 0, 0, image.width, image.height, 0, 0);
    return larger;
  }
}
