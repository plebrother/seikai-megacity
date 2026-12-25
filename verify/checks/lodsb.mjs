// The same test as lodsa.mjs (8 real lots of every type, lod 0, 1, 2 and far box: outline, heights, colour of the roof and of each wall; its header explains sample, limits and the
// one special case) for the other half of the building families: towers, offices, shops, public buildings, works, port, hotels, waterfront, open lots, building sites.
process.env.LODS_FAMILIES ||=
  'cbd_towers,cbd_offices,commercial,station_front,res_tower,vertical_podium,civic,industrial,port,tech,hotels,waterfront,openlots,construction';
const m = await import('./lodsa.mjs');
export const title = 'towers, shops, works, open lots: outline and colours stay when the level of detail changes',
  check = m.check;
