import type { SVGProps } from 'react';

const P: Record<string, string> = {
  play: 'M7 4.5v15l13-7.5z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  split: 'M12 2v20M5 7l4 5-4 5M19 7l-4 5 4 5',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  media: 'M3 5h18v14H3zM3 9h18M8 5v4M16 5v4M10 12.5v4l3.5-2z',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  looks: 'M12 3a9 9 0 100 18 4 4 0 010-8 4 4 0 000-8zM7.5 11.5h.01M10 7.5h.01M15 7.5h.01',
  transitions: 'M3 5h8v14H3zM13 5h8v14h-8zM9 12h6M13 10l2 2-2 2',
  backgrounds: 'M4 4h16v16H4zM4 15l5-5 4 4 3-3 4 4',
  export: 'M12 3v12M7 8l5-5 5 5M5 15v5h14v-5',
  plus: 'M12 5v14M5 12h14',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  eyeOff: 'M3 3l18 18M10.6 5.1A10 10 0 0112 5c6 0 10 7 10 7a17 17 0 01-3.2 3.9M6.6 6.6C3.9 8.4 2 12 2 12s4 7 10 7c1.6 0 3-.4 4.3-1',
  volume: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11',
  mute: 'M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 018 0v4',
  unlock: 'M6 11h12v10H6zM8 11V7a4 4 0 017.5-2',
  magnet: 'M6 3v8a6 6 0 0012 0V3h-4v8a2 2 0 01-4 0V3zM6 7h4M14 7h4',
  marker: 'M6 3h12v13l-6 5-6-5z',
  zoomIn: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5M11 8v6M8 11h6',
  zoomOut: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5M8 11h6',
  diamond: 'M12 3l8 9-8 9-8-9z',
  camera: 'M4 7h4l2-3h4l2 3h4v13H4zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 000-7z',
  folder: 'M3 6h7l2 2h9v11H3z',
  save: 'M5 3h11l3 3v15H5zM8 3v6h8V3M8 21v-7h8v7',
  file: 'M6 3h9l4 4v14H6zM14 3v5h5',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 6l-6 6 6 6',
  fwd: 'M9 6l6 6-6 6',
  start: 'M6 5v14M19 5l-9 7 9 7z',
  end: 'M18 5v14M5 5l9 7-9 7z',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  info: 'M12 2a10 10 0 100 20 10 10 0 000-20zM12 11v6M12 7h.01',
  fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  audio: 'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM20 16a3 3 0 11-6 0 3 3 0 016 0z',
  image: 'M4 4h16v16H4zM4 16l5-5 5 5 2-2 4 4M15 8h.01',
  video: 'M3 6h13v12H3zM16 10l5-3v10l-5-3',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  mic: 'M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a7 7 0 0014 0M12 18v3',
  captions: 'M3 5h18v14H3zM7 11h4M13 11h4M7 15h10',
  sticker: 'M12 3a9 9 0 109 9h-6a3 3 0 01-3-3zM14 3.3A9 9 0 0120.7 10H15a1 1 0 01-1-1zM9 10h.01M15 14c-.8 1-1.8 1.5-3 1.5S9.8 15 9 14',
  sparkle: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 3v4M17 5h4',
  crop: 'M6 2v14a2 2 0 002 2h14M2 6h14a2 2 0 012 2v14',
  mask: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v18',
  flipH: 'M12 3v18M8 7l-5 5 5 5zM16 7l5 5-5 5z',
  flipV: 'M3 12h18M7 8l5-5 5 5zM7 16l5 5 5-5z',
  freeze: 'M12 2v20M4.9 4.9l14.2 14.2M2 12h20M4.9 19.1L19.1 4.9',
  paste: 'M9 4h6v3H9zM6 6h2M16 6h2v15H6V6',
};

export function Icon({ name, size = 18, ...rest }: { name: keyof typeof P | string; size?: number } & SVGProps<SVGSVGElement>) {
  const filled = name === 'play' || name === 'pause' || name === 'diamond' || name === 'marker';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...rest}>
      <path d={P[name] || P.info} />
    </svg>
  );
}
