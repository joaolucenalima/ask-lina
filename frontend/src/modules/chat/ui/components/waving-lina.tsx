import { useId } from "react";
import greeting from "../../../../../assets/lina-ola.webp";
import rest from "../../../../../assets/rest.webp";

export function WavingLina({ enabled }: { enabled: boolean }) {
  // Give each conversation a fresh playback of the one-shot WebP.
  const playbackId = useId();

  return (
    <picture className="block h-51 w-34 shrink-0 md:h-60 md:w-40">
      {enabled && (
        <source
          media="(prefers-reduced-motion: no-preference)"
          srcSet={`${greeting}?wave=${playbackId}`}
        />
      )}
      <img src={rest} alt="" width={320} height={480} className="size-full" />
    </picture>
  );
}
