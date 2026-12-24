'use client';

import Image, { type StaticImageData } from 'next/image';

import { useArrive } from '@/shared/ui/use-arrive';

interface ShotProps {
  readonly picture: StaticImageData;
  readonly alt: string;
  readonly caption: string;
  readonly width: number;
  readonly height: number;
  readonly className?: string;
}

/** A picture of the site. */
export function Shot({ picture, alt, caption, width, height, className = '' }: ShotProps) {
  const [frame, arrive] = useArrive<HTMLDivElement>();
  return (
    <figure className={className}>
      {}
      <div ref={frame} data-arrive={arrive} className="shot">
        <Image
          src={picture.src}
          alt={alt}
          width={width}
          height={height}
          loading="lazy"
          decoding="async"
          className="block h-auto w-full rounded-xl border border-zinc-800 bg-zinc-950"
        />
      </div>
      <figcaption className="mt-3 text-[13px] text-zinc-400">{caption}</figcaption>
    </figure>
  );
}
