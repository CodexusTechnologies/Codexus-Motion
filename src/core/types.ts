export type TrackKind = 'video' | 'overlay' | 'text' | 'audio';
export type ClipKind = 'video' | 'image' | 'audio' | 'text' | 'color';
export type MediaKind = 'video' | 'image' | 'audio';

export interface MediaItem {
  id: string;
  name: string;
  kind: MediaKind;
  url: string;
  duration: number;
  width: number;
  height: number;
  size: number;
  /** Sprite of evenly spaced thumbnails (data URL) */
  sprite?: string;
  spriteCount?: number;
  /** Audio peaks, PEAKS_PER_SEC values per second, 0..1 */
  peaks?: number[];
  missing?: boolean;
}

export interface Transform {
  x: number; // centre, fraction of canvas width
  y: number; // centre, fraction of canvas height
  scale: number;
  rotation: number; // degrees
  opacity: number; // 0..1
}

export interface Keyframe extends Transform {
  t: number; // seconds from clip start
}

export interface Filters {
  brightness: number; // -1..1
  contrast: number; // 0..2
  saturation: number; // 0..2
  hue: number; // degrees
  temperature: number; // -1..1
  blur: number; // 0..10
  grayscale: number; // 0..1
  sepia: number; // 0..1
  vignette: number; // 0..1
}

export type TransitionType = 'none' | 'fade' | 'slideLeft' | 'slideRight' | 'slideUp' | 'zoom' | 'wipe' | 'spin' | 'blur';
export interface Transition {
  type: TransitionType;
  duration: number;
}

export type TextAnim = 'none' | 'fade' | 'pop' | 'typewriter' | 'slideUp' | 'bounce';
export interface TextStyle {
  content: string;
  font: string;
  size: number; // px at 1080 height
  weight: number;
  color: string;
  stroke: string;
  strokeWidth: number;
  shadow: boolean;
  background: string; // '' = none
  align: CanvasTextAlign;
  anim: TextAnim;
  italic: boolean;
}

export interface Chroma {
  enabled: boolean;
  color: string;
  similarity: number;
  smoothness: number;
}

export type Fit = 'contain' | 'cover' | 'stretch';
export type Blend = 'source-over' | 'screen' | 'multiply' | 'overlay' | 'lighten' | 'darken' | 'difference';

export interface Clip {
  id: string;
  trackId: string;
  kind: ClipKind;
  mediaId?: string;
  name: string;
  start: number;
  in: number;
  duration: number;
  speed: number;
  volume: number;
  muted: boolean;
  audioFadeIn: number;
  audioFadeOut: number;
  fit: Fit;
  blend: Blend;
  transform: Transform;
  keyframes: Keyframe[];
  filters: Filters;
  look: string;
  transitionIn: Transition;
  transitionOut: Transition;
  text?: TextStyle;
  color?: string;
  chroma: Chroma;
}

export interface Track {
  id: string;
  kind: TrackKind;
  name: string;
  muted: boolean;
  hidden: boolean;
  locked: boolean;
}

export interface Project {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  background: string;
  magnetic: boolean;
  tracks: Track[];
  clips: Clip[];
  markers: number[];
  version: number;
}

export type LeftTab = 'media' | 'text' | 'looks' | 'transitions' | 'backgrounds';
