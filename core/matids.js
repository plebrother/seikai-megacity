// Material ids stored per vertex (attribute aMat.x). One uber shader draws all of them.
// ids < 40  : surface materials, uv in METRES
// ids >= 40 : facade patterns, uv in (BAY, FLOOR) units, aMat.y = bay width in dm, aMat.z = floor height in dm
//             so floor(uv) is a window index and windows never get cut at a wall end.
// aMat.w is a per-object seed (0..255) used for colour variation and lit windows.
export const M = {
  PLAIN: 0, // flat vertex colour, no pattern. Also used for all painted road markings
  CONCRETE: 1,
  PLASTER: 2,
  BRICK: 3,
  TILE_SMALL: 4,
  WOOD: 5,
  CORRUGATED: 6,
  METAL_PANEL: 7,
  STONE: 8,
  ROOF_TILE: 9,
  ROOF_SHINGLE: 10,
  ROOF_FLAT: 11,
  ROOF_METAL: 12,
  GLASS: 13, // plain glass pane reflecting the sky
  ASPHALT: 14,
  PAVING: 15,
  GRASS: 16,
  SOIL: 17,
  WATER_STILL: 18,
  EMISSIVE: 19, // vertex colour glows; p0 = strength/255 by day, always strong at night
  SIGN: 20, // sign atlas (uv = atlas uv), lit at night
  NEON: 21, // neon tube: bright at night, pastel by day
  SCREEN: 22, // animated video wall, uv 0..1
  LEAVES: 23,
  RUST: 24,
  SOLAR: 25,
  MESH: 26, // chain link / safety net: alpha tested pattern
  LATTICE: 27, // steel lattice: alpha tested pattern, only for distant LODs
  TATAMI_STONE: 28, // castle / retaining wall masonry
  GRAVEL: 29,
  SAND: 30,
  COURT: 31, // COURT: sports ground colour, plain
  ROADSIGN: 32, // second atlas: traffic signs, street names, station names (uv = atlas uv)
  GLASS_ROOF: 33, // arcade / station glazing with frames, uv metres
  SIGNAL_LAMP: 35, // traffic signal lens, switched by the clock in the shader: see core/signals.js
  WALL_STAIN: 34, // weathered concrete with streaks (poor areas, retaining walls)

  WIN_PUNCHED: 40,
  WIN_DOUBLE: 41,
  WIN_RIBBON: 42,
  CURTAIN_GRID: 43,
  CURTAIN_FINS: 44,
  CURTAIN_DIAG: 45,
  CURTAIN_BLUE: 46,
  BALCONY_RAIL: 47,
  BALCONY_GLASS: 48,
  GALLERY: 49,
  SHOPFRONT: 50,
  SHUTTER: 51,
  WOOD_LATTICE: 52,
  WIN_ARCH: 53,
  WIN_TONGLAU: 54,
  WIN_INDUSTRIAL: 55,
  LOUVER: 56,
  STORE_GLASS: 57,
  WIN_SCHOOL: 58,
  WIN_HOTEL: 59,
  SCAFFOLD: 60,
  CONTAINER: 61,
  PARKING_DECK: 62,
  WIN_ABANDONED: 63,
  WIN_SMALL: 64,
  WIN_BAND_BRICK: 65,
  CURTAIN_WARM: 66,
  WIN_LOFT: 67,
};
export const MAT_NAMES = Object.fromEntries(Object.entries(M).map(([k, v]) => [v, k]));
export const isFacade = (id) => id >= 40;

// Far-building facade classes (3 bits in the far instance record)
export const FAR = { PLAIN: 0, PUNCHED: 1, RIBBON: 2, CURTAIN: 3, BALCONY: 4, INDUSTRIAL: 5, HOUSE: 6, FINS: 7 };
