import type { Effects, Filters, ShapeType, TextStyle, TransitionType } from './types';

export const DEFAULT_FILTERS: Filters = {
  brightness: 0,
  contrast: 1,
  saturation: 1,
  hue: 0,
  temperature: 0,
  blur: 0,
  grayscale: 0,
  sepia: 0,
  vignette: 0,
};

export interface Look {
  id: string;
  name: string;
  group: string;
  filters: Partial<Filters>;
  swatch: string;
}

export const LOOKS: Look[] = [
  { id: 'none', name: 'Original', group: 'Basic', filters: {}, swatch: 'linear-gradient(135deg,#3a3f63,#6b7199)' },
  { id: 'vivid', name: 'Vivid', group: 'Basic', filters: { saturation: 1.45, contrast: 1.12 }, swatch: 'linear-gradient(135deg,#ff3d7f,#ffb700)' },
  { id: 'soft', name: 'Soft Glow', group: 'Basic', filters: { brightness: 0.06, contrast: 0.88, saturation: 0.95, blur: 0.4 }, swatch: 'linear-gradient(135deg,#ffd1e8,#c8b6ff)' },
  { id: 'cinema', name: 'Cinema', group: 'Film', filters: { contrast: 1.2, saturation: 0.85, temperature: -0.25, vignette: 0.55 }, swatch: 'linear-gradient(135deg,#0f3d52,#e08b3c)' },
  { id: 'teal', name: 'Teal Orange', group: 'Film', filters: { contrast: 1.15, saturation: 1.1, temperature: 0.35, hue: -8, vignette: 0.3 }, swatch: 'linear-gradient(135deg,#008c8c,#ff8a3d)' },
  { id: 'retro', name: 'Retro 90s', group: 'Film', filters: { sepia: 0.35, contrast: 1.1, saturation: 1.2, vignette: 0.45 }, swatch: 'linear-gradient(135deg,#d4a373,#7f5539)' },
  { id: 'noir', name: 'Noir', group: 'Mono', filters: { grayscale: 1, contrast: 1.45, vignette: 0.6 }, swatch: 'linear-gradient(135deg,#000,#bbb)' },
  { id: 'silver', name: 'Silver', group: 'Mono', filters: { grayscale: 1, brightness: 0.08, contrast: 0.95 }, swatch: 'linear-gradient(135deg,#777,#eee)' },
  { id: 'warm', name: 'Golden Hour', group: 'Color', filters: { temperature: 0.55, saturation: 1.15, brightness: 0.03 }, swatch: 'linear-gradient(135deg,#ff9e00,#ff006e)' },
  { id: 'cool', name: 'Arctic', group: 'Color', filters: { temperature: -0.55, saturation: 0.9, brightness: 0.04 }, swatch: 'linear-gradient(135deg,#90e0ef,#0077b6)' },
  { id: 'neon', name: 'Neon Night', group: 'Color', filters: { saturation: 1.6, contrast: 1.25, hue: 25, vignette: 0.35 }, swatch: 'linear-gradient(135deg,#f149a7,#a322ea)' },
  { id: 'faded', name: 'Faded', group: 'Color', filters: { contrast: 0.78, saturation: 0.7, brightness: 0.08 }, swatch: 'linear-gradient(135deg,#adb5bd,#e9ecef)' },
  { id: 'dream', name: 'Dream', group: 'Creative', filters: { blur: 0.8, brightness: 0.1, saturation: 1.25, hue: -15 }, swatch: 'linear-gradient(135deg,#ffafcc,#a2d2ff)' },
  { id: 'vintage', name: 'Vintage', group: 'Creative', filters: { sepia: 0.75, contrast: 0.92, vignette: 0.5 }, swatch: 'linear-gradient(135deg,#a68a64,#582f0e)' },
];

export const FONTS = [
  'Inter, system-ui, sans-serif',
  'Georgia, serif',
  '"Trebuchet MS", sans-serif',
  'Impact, "Arial Black", sans-serif',
  '"Courier New", monospace',
  '"Brush Script MT", cursive',
  'Verdana, sans-serif',
  '"Palatino Linotype", Palatino, serif',
];

export const BASE_TEXT: TextStyle = {
  content: 'Your Title',
  font: FONTS[0],
  size: 96,
  weight: 800,
  color: '#ffffff',
  stroke: '#000000',
  strokeWidth: 0,
  shadow: true,
  background: '',
  align: 'center',
  anim: 'pop',
  italic: false,
};

export interface TextPreset {
  id: string;
  name: string;
  style: Partial<TextStyle>;
  y: number;
}

export const TEXT_PRESETS: TextPreset[] = [
  { id: 'title', name: 'Big Title', y: 0.5, style: { content: 'BIG TITLE', size: 140, weight: 900, anim: 'pop' } },
  { id: 'subtitle', name: 'Subtitle', y: 0.85, style: { content: 'Add your subtitle here', size: 54, weight: 600, background: 'rgba(0,0,0,0.55)', shadow: false, anim: 'fade' } },
  { id: 'neon', name: 'Neon', y: 0.5, style: { content: 'NEON VIBES', size: 120, color: '#ff5fd2', stroke: '#ffffff', strokeWidth: 3, weight: 900, anim: 'bounce' } },
  { id: 'type', name: 'Typewriter', y: 0.5, style: { content: 'Once upon a time...', font: FONTS[4], size: 72, weight: 700, anim: 'typewriter' } },
  { id: 'outline', name: 'Outline', y: 0.5, style: { content: 'OUTLINE', size: 150, color: 'rgba(0,0,0,0)', stroke: '#ffffff', strokeWidth: 6, weight: 900, shadow: false, anim: 'slideUp' } },
  { id: 'lower', name: 'Lower Third', y: 0.8, style: { content: 'Codexus Technologies', size: 60, align: 'center', background: '#a322ea', weight: 700, shadow: false, anim: 'slideUp' } },
  { id: 'impact', name: 'Meme', y: 0.15, style: { content: 'WHEN THE EDIT HITS', font: FONTS[3], size: 110, stroke: '#000000', strokeWidth: 8, weight: 400, anim: 'none', shadow: false } },
  { id: 'elegant', name: 'Elegant', y: 0.5, style: { content: 'Elegant Story', font: FONTS[1], italic: true, size: 110, weight: 400, color: '#ffe8c2', anim: 'fade' } },
];

export const TRANSITIONS: { id: TransitionType; name: string; icon: string }[] = [
  { id: 'none', name: 'None', icon: '⦸' },
  { id: 'fade', name: 'Fade', icon: '◐' },
  { id: 'slideLeft', name: 'Slide Left', icon: '⇠' },
  { id: 'slideRight', name: 'Slide Right', icon: '⇢' },
  { id: 'slideUp', name: 'Slide Up', icon: '⇡' },
  { id: 'zoom', name: 'Zoom', icon: '⊕' },
  { id: 'wipe', name: 'Wipe', icon: '▤' },
  { id: 'spin', name: 'Spin', icon: '↻' },
  { id: 'blur', name: 'Blur', icon: '◌' },
];

export const BACKGROUNDS = ['#000000', '#ffffff', '#161929', '#f149a7', '#a322ea', '#00e5ff', '#ffb703', '#2ec4b6', '#e63946', '#1d3557', '#06d6a0', '#ff7b00'];

export const ASPECTS: { id: string; name: string; w: number; h: number; hint: string }[] = [
  { id: '16:9', name: '16:9', w: 1920, h: 1080, hint: 'YouTube, TV' },
  { id: '9:16', name: '9:16', w: 1080, h: 1920, hint: 'Reels, Shorts, TikTok' },
  { id: '1:1', name: '1:1', w: 1080, h: 1080, hint: 'Square post' },
  { id: '4:5', name: '4:5', w: 1080, h: 1350, hint: 'Portrait post' },
  { id: '4:3', name: '4:3', w: 1440, h: 1080, hint: 'Classic' },
  { id: '21:9', name: '21:9', w: 2560, h: 1080, hint: 'Cinematic' },
];

export const EFFECT_PRESETS: { id: string; name: string; icon: string; effects: Partial<Effects> }[] = [
  { id: 'none', name: 'None', icon: '⦸', effects: {} },
  { id: 'shake', name: 'Shake', icon: '〰', effects: { shake: 0.6 } },
  { id: 'glitch', name: 'Glitch', icon: '▚', effects: { glitch: 0.7, rgbSplit: 0.3 } },
  { id: 'vhs', name: 'VHS', icon: '📼', effects: { grain: 0.45, rgbSplit: 0.35, glitch: 0.25 } },
  { id: 'rgb', name: 'RGB Split', icon: '◑', effects: { rgbSplit: 0.8 } },
  { id: 'pixel', name: 'Pixelate', icon: '▦', effects: { pixelate: 0.6 } },
  { id: 'grain', name: 'Film Grain', icon: '░', effects: { grain: 0.6 } },
  { id: 'invert', name: 'Invert', icon: '◐', effects: { invert: 1 } },
  { id: 'sharp', name: 'Sharpen', icon: '◆', effects: { sharpen: 0.7 } },
  { id: 'earthquake', name: 'Earthquake', icon: '⚡', effects: { shake: 1, glitch: 0.3 } },
];

export const STICKERS = ['🔥', '❤️', '😂', '😍', '👍', '🎉', '✨', '⭐', '💯', '😎', '🙌', '👏', '💥', '🚀', '🌈', '☀️', '🎵', '📍', '✅', '❌', '👀', '💡', '🎬', '📸', '🏆', '💰', '🥳', '😱', '🤩', '💪', '👉', '👇'];

export const SHAPES: { type: ShapeType; name: string }[] = [
  { type: 'rect', name: 'Square' },
  { type: 'rounded', name: 'Rounded' },
  { type: 'circle', name: 'Circle' },
  { type: 'triangle', name: 'Triangle' },
  { type: 'star', name: 'Star' },
  { type: 'heart', name: 'Heart' },
  { type: 'arrow', name: 'Arrow' },
  { type: 'line', name: 'Line' },
];
