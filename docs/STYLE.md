# Style: what the city must look like

A bright Japanese animation background: clean shapes, fresh colours, thin ink lines, painted light. Not photoreal, not grey,
not neon-dystopian. It should feel like a sunny early-summer day by the sea.

## The look in one paragraph
Midday sun from the south-west, high. Colours are light and clean: whites, creams, pale blues, soft greys, with small saturated
accents (red roofs, orange lattice tower, pink cherry trees, shop signs). Shadows are BLUE, never grey or black: shaded faces keep
their hue and shift towards periwinkle. Glass is sky blue with a lighter upper part. Water is saturated cobalt / cerulean with
painted lighter strokes. Greens are fresh yellow-green in the light and cool teal-green in the shade. Distance fades to light blue
in layers, far mountains become flat blue silhouettes with a paler foot. Clouds are big painted cumulus with cool grey-blue undersides.
Outlines are thin, dark blue-grey (never pure black) and fade out with distance.

## Palette (sRGB, use as starting points and vary +-6 %)
| use | colours |
|---|---|
| office / apartment walls | F4F1EA EDE7DB E3E8EC D8E2EA F2E4D0 E9D9C3 DCE6E2 CFDCE8 |
| warm accents (brick, tile, terracotta) | D98B66 C8705A E2A77A B9695A EBC49A |
| glass towers | 9CC7EA B5D8F2 7FB2E0 A9D3E8 C9E4F4, dark glass 5E8FC2 |
| roofs flat | C3CCD2 B5C0C8 D3D8D8, painted green 9DBFA2, light blue A9C4D8 |
| roofs tiled | 5F6F88 (slate blue) 7A6A78 4F6A72 B5614C (red) 8C5F4E 6E8A78 |
| concrete / kerb / viaducts | CBD3DA BCC6CF DDE2E5 |
| asphalt / lane asphalt | 8F97A3 / A4A9B0, markings F8F8F4, yellow F2C33C |
| sidewalk | D9D7D0 CFD3D6 E2D8C8, tactile F0CE4A |
| grass / trees light / trees dark | A6D27C 8CC66E / 6FB45C 5BA35A / 3F8A5E |
| cherry blossom | F7C6D6 F2A9C0 FBE0E8 |
| water: sea / river | 2F8FE0 4FAAEC / 4BA3E2 6FBCEC, shallow 8AD2EE |
| sky zenith / horizon | 5FB0F0 / DDF1FB, haze C6DFF0 |
| steel red-white | E5522F / FAFAF5 |
| wood | B98A5E 8F6A4A D3AE82 |
Dark tones: nothing larger than a door is darker than about 3A4660. No pure black, no pure white walls (max F8F6F0).

## Shape language
- Clear silhouettes first, then two or three levels of detail that read at their distance: massing, storey rhythm, small life
  (air conditioners, laundry, plants, signs, antennas, water tanks, stairs, awnings, vending machines, bicycles).
- Slight irregularity makes it alive: varied heights, setbacks, colours, roof clutter. Never the same building twice side by side.
- Curves use enough segments to look round at their normal viewing distance (12 to 24), no visible faceting on big objects.
- Everything stands on something: foundations, kerbs, bases, posts. Nothing floats, nothing is cut by the ground.

## Light through the day
- 昼 day: as above. 夕 evening: warm orange low sun from the west, long violet-blue shadows, peach to violet sky, first lamps.
- 夜 night: deep blue (never black) sky and shadows, warm windows, lamps with soft halos, signs glowing, car light streaks, moonlit sea.
Materials are never recoloured by hand for night: the shared uniforms do it (`src/engine/globals.js`).

## Text
All names are invented (city 霁海都 SEIKAI and the names in `plan/masterplan.js`). No real brands, logos, companies or characters.
Signs in Chinese characters with a little Latin and kana-like decoration are fine. UI text is Simplified Chinese.
