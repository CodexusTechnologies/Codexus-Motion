# Changelog

## 1.1.2

Fixed
* AI captions keep the last word of a recording inside the audio, so the timeline no longer grows past the end

## 1.1.1

Fixed
* MP4 export now uses the avc3 H.264 format, which keeps recordings stable on the newest Chrome and Edge

## 1.1.0

New
* AI auto captions with word by word highlighting, 16 languages, 3 quality levels and 4 caption looks
* AI background removal that runs offline on the device
* Video effects: Shake, Glitch, VHS, RGB Split, Pixelate, Film Grain, Invert, Sharpen, Earthquake
* Masks: Circle, Rectangle, Linear, Band, Heart, Star with feather, rotation and invert
* Crop with ratio presets, mirror, flip and rotate 90°
* 32 stickers and 8 shapes
* Voiceover recording, enhance voice, reduce noise and 6 voice effects
* Beat detection that adds markers on the music
* Freeze frame, copy style and paste style
* Export audio only as WAV
* New text, stickers and shapes go on a new track when the playhead spot is busy

Fixed
* Dragging a clip to the very start of the main track now reorders it correctly
* Snapping now works when only the start edge of a clip is near a marker or edge
* Desktop app serves its files through a secure app protocol for reliable AI and storage

Quality
* 36 automated end to end tests run before every release

## 1.0.0

The first release of Codexus Motion by Codexus Technologies.

* Multitrack timeline with magnetic main track, overlay, text and audio tracks
* Split, trim, duplicate, move, snapping, markers, timeline zoom, unlimited undo
* Live preview with on canvas move, resize and rotate
* Keyframe animation for position, scale, rotation and opacity
* Text with 8 styles, fonts, outline, shadow, background box and 5 entrance animations
* 8 transitions for clip entrances and exits
* 14 filter looks and 9 color and effect adjustments on the GPU
* Chroma key with spill suppression
* Blend modes, color clips and canvas background
* Volume, fades, audio extraction and speed from 0.1x to 8x
* Export up to 4K and 60 fps as MP4 or WebM, plus PNG snapshots
* Autosave, session restore and portable project files
* Installers for Windows, macOS and Linux, apps for Android and iOS, a native HarmonyOS NEXT project and an offline capable web version
