import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  cachedFocalPoint,
  focusObjectPosition,
  requestFocalPoints,
  subscribeFocalPoints,
} from '../../utils/focalPoints';

type ImgProps = React.ImgHTMLAttributes<HTMLImageElement>;

interface FocusImgProps extends ImgProps {
  /** The image to look up a focal point for; defaults to `src`. */
  focusSource?: string | null;
}

/**
 * An `<img>` for `object-fit: cover` tiles that recentres on the most
 * prominent face once its focal point is known. Until then, and for images
 * without one, it keeps whatever `object-position` the stylesheet sets.
 */
export const FocusImg: React.FC<FocusImgProps> = ({ focusSource, onLoad, style, ...props }) => {
  const source = focusSource ?? (typeof props.src === 'string' ? props.src : null);
  // Only the aspect ratios matter, so sizes captured at load stay valid when
  // the tile is resized.
  const [sizes, setSizes] = useState<{ nw: number; nh: number; bw: number; bh: number } | null>(null);
  const focus = useSyncExternalStore(
    subscribeFocalPoints,
    () => cachedFocalPoint(source),
    () => undefined,
  );

  useEffect(() => {
    if (focus === undefined) void requestFocalPoints([source]);
  }, [focus, source]);

  const handleLoad = useCallback((event: React.SyntheticEvent<HTMLImageElement>) => {
    const target = event.currentTarget;
    setSizes({ nw: target.naturalWidth, nh: target.naturalHeight, bw: target.clientWidth, bh: target.clientHeight });
    onLoad?.(event);
  }, [onLoad]);

  const objectPosition = focus && sizes
    ? focusObjectPosition(focus, sizes.nw, sizes.nh, sizes.bw, sizes.bh)
    : undefined;

  return (
    <img
      {...props}
      onLoad={handleLoad}
      style={objectPosition ? { ...style, objectPosition } : style}
      data-focus={focus ? 'face' : undefined}
    />
  );
};
