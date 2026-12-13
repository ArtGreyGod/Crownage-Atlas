import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land50m from 'world-atlas/land-50m.json';
import {
  GeoBounds,
  getMapMeta,
  GRID_H,
  GRID_W,
  MapId,
  ResourceNode,
  ResourceNodeType,
  TerrainType,
} from './types';

export interface GeoFeatureZone {
  name: string;
  terrain: TerrainType.Forest | TerrainType.Highlands;
  lon: number;
  lat: number;
  rxLon: number;
  ryLat: number;
  rotRad: number;
  polygon: Array<[number, number]>;
}

export interface GeoRiver {
  name: string;
  points: Array<[number, number]>; // projected [0..GRID_W, 0..GRID_H]
}

export interface GeneratedMap {
  id: MapId;
  width: number;
  height: number;
  bounds: GeoBounds;
  terrain: Uint8Array;
  isCoast: Uint8Array;
  totalLandTiles: number;
  /** Exact Natural Earth 1:50m vector landmass rings projected into [0..GRID_W, 0..GRID_H] */
  landRings: Array<Array<[number, number]>>;
  /** Optional geographic theater clip polygon in [0..GRID_W, 0..GRID_H] space */
  clipPolygon: Array<[number, number]> | null;
  /** Real geographic mountain ridges & timberlands as smooth vector zones */
  biomeZones: GeoFeatureZone[];
  /** Major real-world rivers projected into grid space */
  rivers: GeoRiver[];
  /** Strategic economic provinces / trade nodes on the map */
  resourceNodes: ResourceNode[];
}

// Optional geographic theater masks (lon, lat) so focused maps (Great Britain, Korea, Italy)
// keep the hero landmass crisp & dominant without foreign mainland margins eating playable land.
const THEATER_CLIP_LONLAT: Partial<Record<MapId, Array<[number, number]>>> = {
  british_isles: [
    [-8.3, 59.65],
    [-8.3, 56.4],
    [-6.9, 55.48],
    [-5.9, 55.24],
    [-5.32, 54.68],
    [-5.25, 54.3],
    [-5.45, 52.95],
    [-5.95, 51.45],
    [-6.4, 49.8],
    [-2.4, 50.05],
    [0.25, 50.48],
    [1.62, 51.03],
    [2.35, 51.75],
    [2.5, 54.6],
    [0.6, 59.65],
  ],
  korea: [
    [124.0, 40.05],
    [126.3, 41.05],
    [129.6, 41.15],
    [131.6, 40.4],
    [131.5, 37.2],
    [129.85, 34.85],
    [129.55, 34.05],
    [127.7, 32.9],
    [125.6, 32.9],
    [124.3, 35.15],
    [124.0, 38.2],
  ],
  italy: [
    [6.45, 46.15],
    [8.6, 46.72],
    [11.6, 46.95],
    [13.85, 46.45],
    [13.85, 45.35],
    [12.85, 44.55],
    [15.4, 42.35],
    [18.85, 40.2],
    [18.35, 39.2],
    [16.8, 37.45],
    [15.75, 36.3],
    [12.15, 37.35],
    [11.55, 38.25],
    [10.2, 38.65],
    [8.0, 38.75],
    [7.9, 43.2],
    [7.4, 43.78],
    [6.5, 44.75],
  ],
};

// Real-world geographic mountain ridges & forest belts per theater (accurate lat/lon!)
const REGIONAL_BIOMES: Record<
  MapId,
  Array<{
    name: string;
    terrain: TerrainType.Forest | TerrainType.Highlands;
    lon: number;
    lat: number;
    rxLon: number;
    ryLat: number;
    rotDeg: number;
  }>
> = {
  iberian_strait: [
    { name: 'Pyrenees', terrain: TerrainType.Highlands, lon: 0.4, lat: 42.65, rxLon: 2.6, ryLat: 0.62, rotDeg: -12 },
    { name: 'Cantabrian Range', terrain: TerrainType.Highlands, lon: -5.3, lat: 43.0, rxLon: 2.3, ryLat: 0.55, rotDeg: 4 },
    { name: 'Sistema Central', terrain: TerrainType.Highlands, lon: -4.8, lat: 40.5, rxLon: 2.4, ryLat: 0.52, rotDeg: 18 },
    { name: 'Sierra Nevada', terrain: TerrainType.Highlands, lon: -3.2, lat: 37.1, rxLon: 1.8, ryLat: 0.52, rotDeg: 10 },
    { name: 'Rif & Atlas', terrain: TerrainType.Highlands, lon: -4.4, lat: 34.7, rxLon: 3.1, ryLat: 0.68, rotDeg: 14 },
    { name: 'Galician Woods', terrain: TerrainType.Forest, lon: -7.9, lat: 42.4, rxLon: 1.6, ryLat: 1.1, rotDeg: 0 },
    { name: 'Iberian Timber', terrain: TerrainType.Forest, lon: -1.9, lat: 40.8, rxLon: 1.7, ryLat: 1.15, rotDeg: -22 },
    { name: 'Alentejo Corklands', terrain: TerrainType.Forest, lon: -7.5, lat: 38.7, rxLon: 1.5, ryLat: 1.1, rotDeg: 8 },
  ],
  japan: [
    { name: 'Japanese Alps', terrain: TerrainType.Highlands, lon: 137.8, lat: 36.2, rxLon: 1.45, ryLat: 1.25, rotDeg: 28 },
    { name: 'Tohoku Spine', terrain: TerrainType.Highlands, lon: 140.6, lat: 39.2, rxLon: 0.85, ryLat: 2.1, rotDeg: 12 },
    { name: 'Hokkaido Daisetsuzan', terrain: TerrainType.Highlands, lon: 143.0, lat: 43.4, rxLon: 1.35, ryLat: 0.85, rotDeg: 20 },
    { name: 'Kyushu Highlands', terrain: TerrainType.Highlands, lon: 131.1, lat: 32.7, rxLon: 0.9, ryLat: 0.95, rotDeg: 15 },
    { name: 'Chugoku Range', terrain: TerrainType.Highlands, lon: 133.4, lat: 35.1, rxLon: 1.8, ryLat: 0.55, rotDeg: 16 },
    { name: 'Hokkaido Boreal', terrain: TerrainType.Forest, lon: 142.2, lat: 43.1, rxLon: 2.4, ryLat: 1.3, rotDeg: 10 },
    { name: 'Kii & Shikoku Cedar', terrain: TerrainType.Forest, lon: 134.8, lat: 33.8, rxLon: 2.1, ryLat: 0.95, rotDeg: 14 },
    { name: 'Northern Honshu Woods', terrain: TerrainType.Forest, lon: 140.4, lat: 38.2, rxLon: 1.25, ryLat: 2.3, rotDeg: 14 },
  ],
  korea: [
    { name: 'Taebaek Spine', terrain: TerrainType.Highlands, lon: 128.55, lat: 37.55, rxLon: 0.62, ryLat: 1.65, rotDeg: -14 },
    { name: 'Sobaek Range', terrain: TerrainType.Highlands, lon: 127.75, lat: 35.9, rxLon: 0.85, ryLat: 0.68, rotDeg: 38 },
    { name: 'Nangnim Range', terrain: TerrainType.Highlands, lon: 126.9, lat: 40.0, rxLon: 0.72, ryLat: 1.15, rotDeg: 8 },
    { name: 'Kaema Plateau', terrain: TerrainType.Highlands, lon: 128.4, lat: 40.45, rxLon: 1.15, ryLat: 0.68, rotDeg: 18 },
    { name: 'Hallasan Peak', terrain: TerrainType.Highlands, lon: 126.53, lat: 33.36, rxLon: 0.34, ryLat: 0.2, rotDeg: 8 },
    { name: 'Jirisan Crest', terrain: TerrainType.Highlands, lon: 127.72, lat: 35.33, rxLon: 0.48, ryLat: 0.35, rotDeg: 10 },
    { name: 'Gangwon Pine Forest', terrain: TerrainType.Forest, lon: 128.05, lat: 37.85, rxLon: 0.95, ryLat: 1.25, rotDeg: -10 },
    { name: 'Gyeongsang Timber', terrain: TerrainType.Forest, lon: 128.65, lat: 36.15, rxLon: 0.72, ryLat: 0.85, rotDeg: -6 },
    { name: 'Northern Taiga', terrain: TerrainType.Forest, lon: 127.4, lat: 39.75, rxLon: 1.45, ryLat: 0.9, rotDeg: 12 },
    { name: 'Chungcheong Woods', terrain: TerrainType.Forest, lon: 127.35, lat: 36.65, rxLon: 0.72, ryLat: 0.62, rotDeg: 14 },
  ],
  italy: [
    { name: 'Western Alps', terrain: TerrainType.Highlands, lon: 7.5, lat: 45.6, rxLon: 1.25, ryLat: 1.1, rotDeg: 35 },
    { name: 'Dolomites & Carnic Alps', terrain: TerrainType.Highlands, lon: 11.7, lat: 46.35, rxLon: 2.15, ryLat: 0.62, rotDeg: 8 },
    { name: 'Northern Apennines', terrain: TerrainType.Highlands, lon: 10.7, lat: 44.15, rxLon: 1.75, ryLat: 0.48, rotDeg: -26 },
    { name: 'Central Apennines', terrain: TerrainType.Highlands, lon: 13.4, lat: 42.35, rxLon: 0.88, ryLat: 1.32, rotDeg: -32 },
    { name: 'Calabrian Sila', terrain: TerrainType.Highlands, lon: 16.3, lat: 39.35, rxLon: 0.65, ryLat: 1.18, rotDeg: -18 },
    { name: 'Mount Etna & Nebrodi', terrain: TerrainType.Highlands, lon: 14.8, lat: 37.85, rxLon: 0.95, ryLat: 0.36, rotDeg: 6 },
    { name: 'Gennargentu Range', terrain: TerrainType.Highlands, lon: 9.3, lat: 40.05, rxLon: 0.55, ryLat: 0.72, rotDeg: 4 },
    { name: 'Tuscan & Umbrian Woods', terrain: TerrainType.Forest, lon: 11.75, lat: 43.3, rxLon: 1.15, ryLat: 0.95, rotDeg: -15 },
    { name: 'Alpine Foothill Pine', terrain: TerrainType.Forest, lon: 9.6, lat: 45.95, rxLon: 1.85, ryLat: 0.45, rotDeg: 6 },
    { name: 'Sardinian Corklands', terrain: TerrainType.Forest, lon: 8.95, lat: 40.45, rxLon: 0.68, ryLat: 0.95, rotDeg: -4 },
    { name: 'Corsican Maquis', terrain: TerrainType.Forest, lon: 9.05, lat: 42.18, rxLon: 0.42, ryLat: 0.78, rotDeg: 2 },
    { name: 'Basilicata Woods', terrain: TerrainType.Forest, lon: 15.8, lat: 40.6, rxLon: 0.95, ryLat: 0.7, rotDeg: -25 },
  ],
  british_isles: [
    { name: 'Scottish Highlands', terrain: TerrainType.Highlands, lon: -4.45, lat: 57.25, rxLon: 1.65, ryLat: 1.05, rotDeg: 20 },
    { name: 'Grampian Mountains', terrain: TerrainType.Highlands, lon: -3.5, lat: 56.85, rxLon: 1.15, ryLat: 0.62, rotDeg: 18 },
    { name: 'Southern Uplands', terrain: TerrainType.Highlands, lon: -3.5, lat: 55.35, rxLon: 1.25, ryLat: 0.42, rotDeg: 12 },
    { name: 'Lake District', terrain: TerrainType.Highlands, lon: -3.05, lat: 54.45, rxLon: 0.55, ryLat: 0.36, rotDeg: 5 },
    { name: 'Pennine Spine', terrain: TerrainType.Highlands, lon: -2.05, lat: 54.0, rxLon: 0.52, ryLat: 1.18, rotDeg: -5 },
    { name: 'Snowdonia & Cambrian Mtns', terrain: TerrainType.Highlands, lon: -3.65, lat: 52.55, rxLon: 0.72, ryLat: 0.88, rotDeg: 8 },
    { name: 'Dartmoor & Exmoor', terrain: TerrainType.Highlands, lon: -3.85, lat: 50.72, rxLon: 0.62, ryLat: 0.32, rotDeg: 14 },
    { name: 'Caledonian Forest', terrain: TerrainType.Forest, lon: -3.65, lat: 56.35, rxLon: 1.25, ryLat: 0.65, rotDeg: 14 },
    { name: 'Kielder & Cheviot Woods', terrain: TerrainType.Forest, lon: -2.35, lat: 55.2, rxLon: 0.78, ryLat: 0.42, rotDeg: 10 },
    { name: 'Sherwood & Midland Woods', terrain: TerrainType.Forest, lon: -1.25, lat: 52.9, rxLon: 1.05, ryLat: 0.72, rotDeg: 4 },
    { name: 'The Weald & New Forest', terrain: TerrainType.Forest, lon: -0.45, lat: 51.05, rxLon: 1.35, ryLat: 0.36, rotDeg: 6 },
    { name: 'Welsh Marches Timber', terrain: TerrainType.Forest, lon: -2.95, lat: 52.1, rxLon: 0.68, ryLat: 0.58, rotDeg: -8 },
  ],
  aegean_sea: [
    { name: 'Pindus Range', terrain: TerrainType.Highlands, lon: 21.3, lat: 39.6, rxLon: 0.95, ryLat: 1.5, rotDeg: -22 },
    { name: 'Peloponnese Peaks', terrain: TerrainType.Highlands, lon: 22.3, lat: 37.4, rxLon: 0.95, ryLat: 0.75, rotDeg: -10 },
    { name: 'Rhodope & Olympus', terrain: TerrainType.Highlands, lon: 24.4, lat: 41.3, rxLon: 2.1, ryLat: 0.55, rotDeg: 5 },
    { name: 'Anatolian Taurus', terrain: TerrainType.Highlands, lon: 29.4, lat: 37.1, rxLon: 2.2, ryLat: 0.85, rotDeg: 12 },
    { name: 'Cretan Spine', terrain: TerrainType.Highlands, lon: 24.8, lat: 35.25, rxLon: 1.4, ryLat: 0.32, rotDeg: -4 },
    { name: 'Macedonian Timber', terrain: TerrainType.Forest, lon: 22.6, lat: 40.7, rxLon: 1.7, ryLat: 0.8, rotDeg: 8 },
    { name: 'Mysian Woods', terrain: TerrainType.Forest, lon: 28.2, lat: 39.4, rxLon: 1.8, ryLat: 1.0, rotDeg: -10 },
  ],
  western_mediterranean: [
    { name: 'Pyrenees', terrain: TerrainType.Highlands, lon: 0.4, lat: 42.65, rxLon: 2.6, ryLat: 0.75, rotDeg: -10 },
    { name: 'Western & Central Alps', terrain: TerrainType.Highlands, lon: 9.2, lat: 46.3, rxLon: 4.5, ryLat: 1.4, rotDeg: 14 },
    { name: 'Atlas Mountains', terrain: TerrainType.Highlands, lon: -2.5, lat: 33.6, rxLon: 6.2, ryLat: 1.3, rotDeg: 16 },
    { name: 'Apennines', terrain: TerrainType.Highlands, lon: 13.0, lat: 42.6, rxLon: 1.3, ryLat: 3.1, rotDeg: -32 },
    { name: 'Massif Central', terrain: TerrainType.Highlands, lon: 3.0, lat: 45.3, rxLon: 2.0, ryLat: 1.3, rotDeg: 6 },
    { name: 'Black Forest & Ardennes', terrain: TerrainType.Forest, lon: 7.4, lat: 49.0, rxLon: 3.4, ryLat: 1.6, rotDeg: 10 },
    { name: 'Gallic Woodlands', terrain: TerrainType.Forest, lon: 2.5, lat: 48.0, rxLon: 3.6, ryLat: 1.8, rotDeg: 4 },
  ],
  east_asian_seas: [
    { name: 'Japanese Alps', terrain: TerrainType.Highlands, lon: 138.0, lat: 36.2, rxLon: 2.2, ryLat: 2.4, rotDeg: 28 },
    { name: 'Taebaek & Changbai Mtns', terrain: TerrainType.Highlands, lon: 128.2, lat: 40.2, rxLon: 2.8, ryLat: 3.4, rotDeg: 18 },
    { name: 'Wuyi & Nanling Peaks', terrain: TerrainType.Highlands, lon: 116.5, lat: 26.8, rxLon: 3.8, ryLat: 2.4, rotDeg: 24 },
    { name: 'Greater Khingan', terrain: TerrainType.Highlands, lon: 121.0, lat: 45.8, rxLon: 3.0, ryLat: 3.2, rotDeg: 18 },
    { name: 'Manchurian Taiga', terrain: TerrainType.Forest, lon: 130.5, lat: 45.2, rxLon: 4.5, ryLat: 2.6, rotDeg: 12 },
    { name: 'Lower Yangtze Timber', terrain: TerrainType.Forest, lon: 118.2, lat: 30.2, rxLon: 3.2, ryLat: 2.0, rotDeg: -8 },
  ],
  northeast_asia: [
    { name: 'Changbai & Taebaek Spine', terrain: TerrainType.Highlands, lon: 128.0, lat: 39.8, rxLon: 2.6, ryLat: 3.8, rotDeg: 16 },
    { name: 'Taihang & Yan Mountains', terrain: TerrainType.Highlands, lon: 114.2, lat: 39.5, rxLon: 3.8, ryLat: 2.6, rotDeg: 22 },
    { name: 'Greater Khingan Range', terrain: TerrainType.Highlands, lon: 120.5, lat: 45.6, rxLon: 3.2, ryLat: 3.4, rotDeg: 18 },
    { name: 'Japanese Alps', terrain: TerrainType.Highlands, lon: 138.0, lat: 36.2, rxLon: 2.2, ryLat: 2.4, rotDeg: 26 },
    { name: 'Manchurian Pine Belt', terrain: TerrainType.Forest, lon: 128.8, lat: 45.2, rxLon: 4.4, ryLat: 2.4, rotDeg: 8 },
    { name: 'Korean & Liaodong Woods', terrain: TerrainType.Forest, lon: 125.0, lat: 40.8, rxLon: 2.8, ryLat: 1.8, rotDeg: 12 },
  ],
  central_mediterranean: [
    { name: 'Alpine Arc', terrain: TerrainType.Highlands, lon: 10.6, lat: 46.5, rxLon: 4.8, ryLat: 1.5, rotDeg: 12 },
    { name: 'Dinaric Alps & Balkans', terrain: TerrainType.Highlands, lon: 19.6, lat: 42.6, rxLon: 3.6, ryLat: 2.4, rotDeg: -26 },
    { name: 'Carpathian Arc', terrain: TerrainType.Highlands, lon: 24.4, lat: 46.6, rxLon: 3.4, ryLat: 2.2, rotDeg: -22 },
    { name: 'Apennine Ridge', terrain: TerrainType.Highlands, lon: 13.5, lat: 42.0, rxLon: 1.2, ryLat: 3.0, rotDeg: -34 },
    { name: 'Anatolian Plateau', terrain: TerrainType.Highlands, lon: 29.5, lat: 38.2, rxLon: 3.0, ryLat: 1.8, rotDeg: 8 },
    { name: 'Danubian & Alpine Timber', terrain: TerrainType.Forest, lon: 14.5, lat: 48.2, rxLon: 4.2, ryLat: 1.8, rotDeg: 5 },
    { name: 'Balkan Oaklands', terrain: TerrainType.Forest, lon: 23.0, lat: 42.5, rxLon: 3.2, ryLat: 1.5, rotDeg: 4 },
  ],
  north_atlantic_europe: [
    { name: 'Scottish Highlands', terrain: TerrainType.Highlands, lon: -4.4, lat: 57.2, rxLon: 2.2, ryLat: 1.3, rotDeg: 16 },
    { name: 'Scandinavian Kjolen', terrain: TerrainType.Highlands, lon: 11.2, lat: 62.6, rxLon: 4.6, ryLat: 3.8, rotDeg: 28 },
    { name: 'Central Alps', terrain: TerrainType.Highlands, lon: 10.2, lat: 46.6, rxLon: 5.0, ryLat: 1.6, rotDeg: 10 },
    { name: 'Carpathian Mountains', terrain: TerrainType.Highlands, lon: 22.8, lat: 47.6, rxLon: 4.2, ryLat: 2.1, rotDeg: -18 },
    { name: 'Icelandic & Greenland Ice', terrain: TerrainType.Highlands, lon: -19.0, lat: 64.9, rxLon: 4.2, ryLat: 1.4, rotDeg: 4 },
    { name: 'Greenland Icecap', terrain: TerrainType.Highlands, lon: -41.5, lat: 63.5, rxLon: 5.5, ryLat: 3.5, rotDeg: 14 },
    { name: 'Hercynian & Polish Woods', terrain: TerrainType.Forest, lon: 14.8, lat: 52.0, rxLon: 6.5, ryLat: 2.5, rotDeg: 6 },
    { name: 'Baltic & Rus Taiga', terrain: TerrainType.Forest, lon: 25.5, lat: 56.8, rxLon: 5.5, ryLat: 3.0, rotDeg: 10 },
  ],
  eastern_mediterranean: [
    { name: 'Anatolian Taurus & Pontic', terrain: TerrainType.Highlands, lon: 34.0, lat: 38.6, rxLon: 5.8, ryLat: 2.2, rotDeg: 6 },
    { name: 'Balkan & Rhodope Spine', terrain: TerrainType.Highlands, lon: 22.8, lat: 42.2, rxLon: 3.6, ryLat: 2.0, rotDeg: -18 },
    { name: 'Carpathian Wall', terrain: TerrainType.Highlands, lon: 24.8, lat: 45.8, rxLon: 3.4, ryLat: 1.8, rotDeg: -14 },
    { name: 'Lebanon & Mount Hermon', terrain: TerrainType.Highlands, lon: 36.2, lat: 33.8, rxLon: 1.4, ryLat: 2.2, rotDeg: 12 },
    { name: 'Caucasus Foothills', terrain: TerrainType.Highlands, lon: 40.5, lat: 42.5, rxLon: 2.6, ryLat: 1.8, rotDeg: -22 },
    { name: 'Pontic & Thracian Woods', terrain: TerrainType.Forest, lon: 27.5, lat: 41.8, rxLon: 3.4, ryLat: 1.4, rotDeg: 6 },
    { name: 'Danubian Woodlands', terrain: TerrainType.Forest, lon: 21.0, lat: 45.0, rxLon: 3.8, ryLat: 1.8, rotDeg: 8 },
  ],
  greater_asia: [
    { name: 'Himalayas & Tibetan Plateau', terrain: TerrainType.Highlands, lon: 88.5, lat: 31.8, rxLon: 12.5, ryLat: 4.8, rotDeg: -10 },
    { name: 'Tian Shan & Pamir', terrain: TerrainType.Highlands, lon: 75.5, lat: 40.5, rxLon: 7.5, ryLat: 3.2, rotDeg: 14 },
    { name: 'Altai & Sayan Ridges', terrain: TerrainType.Highlands, lon: 92.0, lat: 48.5, rxLon: 8.5, ryLat: 3.0, rotDeg: -12 },
    { name: 'Hindu Kush & Zagros East', terrain: TerrainType.Highlands, lon: 65.0, lat: 34.5, rxLon: 6.5, ryLat: 3.2, rotDeg: 18 },
    { name: 'Western Ghats & Deccan', terrain: TerrainType.Highlands, lon: 76.2, lat: 15.5, rxLon: 3.0, ryLat: 5.2, rotDeg: -10 },
    { name: 'Annamite & Shan Highlands', terrain: TerrainType.Highlands, lon: 102.5, lat: 18.5, rxLon: 5.5, ryLat: 4.5, rotDeg: -22 },
    { name: 'Japanese & Korean Ranges', terrain: TerrainType.Highlands, lon: 137.5, lat: 36.2, rxLon: 3.2, ryLat: 3.0, rotDeg: 28 },
    { name: 'Indochina Tropical Jungle', terrain: TerrainType.Forest, lon: 101.5, lat: 14.2, rxLon: 6.5, ryLat: 4.8, rotDeg: -10 },
    { name: 'Sunda & Borneo Rainforests', terrain: TerrainType.Forest, lon: 112.0, lat: 0.5, rxLon: 11.0, ryLat: 4.5, rotDeg: -8 },
    { name: 'Siberian & Manchurian Taiga', terrain: TerrainType.Forest, lon: 122.0, lat: 50.5, rxLon: 16.0, ryLat: 4.0, rotDeg: 6 },
    { name: 'South China Timberlands', terrain: TerrainType.Forest, lon: 113.5, lat: 26.8, rxLon: 7.5, ryLat: 3.4, rotDeg: 10 },
  ],
  greater_europe_atlantic: [
    { name: 'Alpine Arc', terrain: TerrainType.Highlands, lon: 10.2, lat: 46.5, rxLon: 5.8, ryLat: 1.9, rotDeg: 10 },
    { name: 'Pyrenees & Iberia Sierras', terrain: TerrainType.Highlands, lon: -2.2, lat: 41.2, rxLon: 5.0, ryLat: 2.0, rotDeg: 10 },
    { name: 'Scandinavian Kjolen', terrain: TerrainType.Highlands, lon: 11.5, lat: 63.0, rxLon: 5.5, ryLat: 5.8, rotDeg: 26 },
    { name: 'Carpathians & Balkans', terrain: TerrainType.Highlands, lon: 23.8, lat: 44.8, rxLon: 5.2, ryLat: 3.2, rotDeg: -16 },
    { name: 'Caucasus & Anatolian Taurus', terrain: TerrainType.Highlands, lon: 39.0, lat: 40.8, rxLon: 8.5, ryLat: 3.0, rotDeg: -10 },
    { name: 'Atlas Mountain Chain', terrain: TerrainType.Highlands, lon: -2.5, lat: 33.2, rxLon: 8.0, ryLat: 2.2, rotDeg: 14 },
    { name: 'Scottish & Greenlandic Peaks', terrain: TerrainType.Highlands, lon: -41.5, lat: 63.8, rxLon: 6.5, ryLat: 3.8, rotDeg: 18 },
    { name: 'Northern Rus & Baltic Taiga', terrain: TerrainType.Forest, lon: 36.5, lat: 58.8, rxLon: 14.0, ryLat: 4.5, rotDeg: 8 },
    { name: 'Hercynian & Polish Woods', terrain: TerrainType.Forest, lon: 14.5, lat: 51.5, rxLon: 8.5, ryLat: 2.8, rotDeg: 6 },
    { name: 'Gaulish & Iberian Woodlands', terrain: TerrainType.Forest, lon: 2.0, lat: 46.8, rxLon: 5.8, ryLat: 2.5, rotDeg: -8 },
  ],
  afro_eurasian_heartland: [
    { name: 'Himalayas & Hindu Kush', terrain: TerrainType.Highlands, lon: 76.0, lat: 34.0, rxLon: 11.5, ryLat: 4.0, rotDeg: -16 },
    { name: 'Zagros & Iranian Plateau', terrain: TerrainType.Highlands, lon: 51.5, lat: 32.5, rxLon: 7.5, ryLat: 4.0, rotDeg: -28 },
    { name: 'Caucasus & Anatolian Highlands', terrain: TerrainType.Highlands, lon: 38.5, lat: 40.5, rxLon: 7.5, ryLat: 2.8, rotDeg: -8 },
    { name: 'Ethiopian Highlands', terrain: TerrainType.Highlands, lon: 39.0, lat: 10.2, rxLon: 4.5, ryLat: 3.6, rotDeg: 12 },
    { name: 'Carpathian & Balkan Spine', terrain: TerrainType.Highlands, lon: 23.0, lat: 44.0, rxLon: 4.8, ryLat: 3.0, rotDeg: -16 },
    { name: 'Tian Shan & Pamir', terrain: TerrainType.Highlands, lon: 74.5, lat: 41.2, rxLon: 7.5, ryLat: 2.8, rotDeg: 14 },
    { name: 'Ural Ridge', terrain: TerrainType.Highlands, lon: 59.5, lat: 54.0, rxLon: 2.5, ryLat: 6.0, rotDeg: 6 },
    { name: 'Russian & Volga Taiga', terrain: TerrainType.Forest, lon: 42.0, lat: 55.0, rxLon: 13.0, ryLat: 3.5, rotDeg: 6 },
    { name: 'Deccan & Bengal Jungles', terrain: TerrainType.Forest, lon: 82.0, lat: 20.5, rxLon: 7.0, ryLat: 4.5, rotDeg: -10 },
  ],
  world_atlas: [
    { name: 'Rocky Mountains', terrain: TerrainType.Highlands, lon: -112.0, lat: 44.0, rxLon: 9.0, ryLat: 14.0, rotDeg: -18 },
    { name: 'Andes Cordillera', terrain: TerrainType.Highlands, lon: -70.5, lat: -19.0, rxLon: 4.5, ryLat: 24.0, rotDeg: 8 },
    { name: 'Himalayas & Tibetan Plateau', terrain: TerrainType.Highlands, lon: 88.0, lat: 33.5, rxLon: 16.0, ryLat: 6.5, rotDeg: -10 },
    { name: 'Alps, Carpathians & Caucasus', terrain: TerrainType.Highlands, lon: 22.0, lat: 45.0, rxLon: 16.0, ryLat: 4.0, rotDeg: -6 },
    { name: 'Zagros & Ethiopian Rift', terrain: TerrainType.Highlands, lon: 43.0, lat: 18.0, rxLon: 9.0, ryLat: 12.0, rotDeg: -14 },
    { name: 'Ural & Altai Ranges', terrain: TerrainType.Highlands, lon: 78.0, lat: 54.0, rxLon: 18.0, ryLat: 5.5, rotDeg: -6 },
    { name: 'Amazon Rainforest', terrain: TerrainType.Forest, lon: -61.0, lat: -4.5, rxLon: 13.0, ryLat: 8.5, rotDeg: 6 },
    { name: 'Congo Basin Rainforest', terrain: TerrainType.Forest, lon: 21.5, lat: -0.5, rxLon: 9.5, ryLat: 6.5, rotDeg: 0 },
    { name: 'Boreal Canadian Taiga', terrain: TerrainType.Forest, lon: -92.0, lat: 55.0, rxLon: 22.0, ryLat: 6.5, rotDeg: -6 },
    { name: 'Siberian & Eurasian Taiga', terrain: TerrainType.Forest, lon: 74.0, lat: 60.5, rxLon: 38.0, ryLat: 6.5, rotDeg: 4 },
    { name: 'Southeast Asian Jungles', terrain: TerrainType.Forest, lon: 108.0, lat: 8.0, rxLon: 14.0, ryLat: 9.0, rotDeg: -12 },
  ],
};

// Real-world major river courses (lon, lat polylines) for crisp geographic cartography
const REGIONAL_RIVERS_LONLAT: Record<
  MapId,
  Array<{ name: string; coords: Array<[number, number]> }>
> = {
  iberian_strait: [
    {
      name: 'Tagus',
      coords: [
        [-1.8, 40.3],
        [-3.7, 39.95],
        [-5.8, 39.7],
        [-7.6, 39.5],
        [-9.15, 38.7],
      ],
    },
    {
      name: 'Ebro',
      coords: [
        [-4.1, 43.0],
        [-2.5, 42.45],
        [-0.9, 41.65],
        [0.85, 40.72],
      ],
    },
    {
      name: 'Douro',
      coords: [
        [-2.8, 41.9],
        [-4.8, 41.5],
        [-6.6, 41.2],
        [-8.65, 41.15],
      ],
    },
    {
      name: 'Guadalquivir',
      coords: [
        [-3.0, 38.0],
        [-4.8, 37.88],
        [-5.98, 37.38],
        [-6.35, 36.8],
      ],
    },
  ],
  japan: [
    {
      name: 'Shinano',
      coords: [
        [138.2, 36.1],
        [138.6, 37.1],
        [139.05, 37.95],
      ],
    },
    {
      name: 'Tone',
      coords: [
        [138.9, 36.7],
        [139.6, 36.15],
        [140.82, 35.75],
      ],
    },
    {
      name: 'Kitakami',
      coords: [
        [141.2, 40.1],
        [141.15, 39.2],
        [141.35, 38.42],
      ],
    },
  ],
  korea: [
    {
      name: 'Han River',
      coords: [
        [128.4, 37.25],
        [127.7, 37.45],
        [127.0, 37.54],
        [126.52, 37.72],
      ],
    },
    {
      name: 'Nakdong River',
      coords: [
        [128.9, 37.1],
        [128.55, 36.4],
        [128.45, 35.85],
        [128.7, 35.38],
        [128.92, 35.08],
      ],
    },
    {
      name: 'Geum River',
      coords: [
        [127.6, 35.85],
        [127.45, 36.35],
        [127.05, 36.45],
        [126.68, 36.02],
      ],
    },
    {
      name: 'Taedong River',
      coords: [
        [126.85, 39.75],
        [126.25, 39.32],
        [125.75, 39.02],
        [125.32, 38.68],
      ],
    },
    {
      name: 'Imjin River',
      coords: [
        [127.35, 38.55],
        [127.05, 38.12],
        [126.65, 37.78],
      ],
    },
  ],
  italy: [
    {
      name: 'Po River',
      coords: [
        [7.2, 44.75],
        [8.4, 45.1],
        [9.8, 45.12],
        [11.3, 44.95],
        [12.48, 44.95],
      ],
    },
    {
      name: 'Adige River',
      coords: [
        [11.35, 46.5],
        [11.0, 45.45],
        [12.32, 45.15],
      ],
    },
    {
      name: 'Tiber River',
      coords: [
        [12.1, 43.75],
        [12.4, 42.95],
        [12.48, 41.9],
        [12.24, 41.73],
      ],
    },
    {
      name: 'Arno River',
      coords: [
        [11.72, 43.8],
        [11.25, 43.77],
        [10.28, 43.68],
      ],
    },
  ],
  british_isles: [
    {
      name: 'River Thames',
      coords: [
        [-2.05, 51.7],
        [-1.25, 51.75],
        [-0.75, 51.52],
        [-0.12, 51.5],
        [0.82, 51.5],
      ],
    },
    {
      name: 'River Severn',
      coords: [
        [-3.65, 52.48],
        [-2.75, 52.7],
        [-2.25, 52.18],
        [-2.62, 51.55],
      ],
    },
    {
      name: 'River Trent',
      coords: [
        [-2.12, 53.05],
        [-1.35, 52.88],
        [-0.82, 53.35],
        [-0.68, 53.7],
      ],
    },
    {
      name: 'River Tyne',
      coords: [
        [-2.45, 55.02],
        [-1.95, 54.97],
        [-1.42, 55.01],
      ],
    },
    {
      name: 'River Tay',
      coords: [
        [-4.55, 56.45],
        [-3.85, 56.62],
        [-3.42, 56.4],
        [-2.78, 56.46],
      ],
    },
    {
      name: 'River Clyde',
      coords: [
        [-3.68, 55.45],
        [-3.95, 55.72],
        [-4.25, 55.86],
        [-4.75, 55.96],
      ],
    },
  ],
  aegean_sea: [
    {
      name: 'Vardar',
      coords: [
        [21.4, 41.5],
        [22.2, 41.15],
        [22.72, 40.55],
      ],
    },
    {
      name: 'Maritsa',
      coords: [
        [24.5, 41.5],
        [26.2, 41.35],
        [26.05, 40.75],
      ],
    },
    {
      name: 'Meander',
      coords: [
        [29.8, 38.05],
        [28.6, 37.85],
        [27.22, 37.52],
      ],
    },
  ],
  western_mediterranean: [
    { name: 'Rhine', coords: [[9.5, 46.8], [7.8, 48.6], [6.8, 50.9], [4.5, 51.9]] },
    { name: 'Loire', coords: [[4.1, 45.0], [1.9, 47.9], [-0.5, 47.4], [-2.1, 47.2]] },
    { name: 'Rhone', coords: [[6.2, 46.2], [4.85, 45.75], [4.8, 43.4]] },
    { name: 'Po', coords: [[7.4, 44.8], [10.0, 45.1], [12.4, 44.95]] },
    { name: 'Tagus', coords: [[-2.0, 40.3], [-5.8, 39.7], [-9.1, 38.7]] },
  ],
  east_asian_seas: [
    { name: 'Yangtze', coords: [[108.5, 30.8], [114.3, 30.6], [118.8, 32.1], [121.8, 31.3]] },
    { name: 'Yellow River', coords: [[110.5, 34.8], [114.5, 35.1], [118.8, 37.7]] },
    { name: 'Amur', coords: [[124.0, 49.0], [130.5, 47.8], [135.2, 48.5]] },
    { name: 'Han River', coords: [[128.8, 37.4], [127.0, 37.55], [126.4, 37.7]] },
  ],
  northeast_asia: [
    { name: 'Yellow River', coords: [[108.5, 38.5], [110.5, 34.8], [114.5, 35.1], [118.8, 37.7]] },
    { name: 'Yangtze', coords: [[108.5, 30.8], [114.3, 30.6], [118.8, 32.1], [121.8, 31.3]] },
    { name: 'Liao River', coords: [[121.5, 43.2], [123.3, 41.8], [122.0, 40.7]] },
    { name: 'Yalu River', coords: [[128.0, 41.8], [126.2, 41.0], [124.3, 39.9]] },
  ],
  central_mediterranean: [
    { name: 'Danube', coords: [[10.0, 48.4], [16.4, 48.2], [19.0, 47.5], [20.5, 44.8], [28.8, 45.2]] },
    { name: 'Po', coords: [[7.4, 44.8], [10.0, 45.1], [12.4, 44.95]] },
    { name: 'Rhone', coords: [[6.2, 46.2], [4.85, 45.75], [4.8, 43.4]] },
  ],
  north_atlantic_europe: [
    { name: 'Rhine', coords: [[9.5, 46.8], [7.8, 48.6], [6.8, 50.9], [4.5, 51.9]] },
    { name: 'Elbe', coords: [[15.0, 50.3], [13.7, 51.1], [11.6, 52.1], [9.0, 53.9]] },
    { name: 'Vistula', coords: [[19.9, 50.0], [21.0, 52.2], [18.9, 54.3]] },
    { name: 'Danube', coords: [[9.5, 48.3], [16.4, 48.2], [19.0, 47.5], [22.0, 44.7]] },
    { name: 'Seine', coords: [[4.5, 47.8], [2.35, 48.85], [0.15, 49.45]] },
    { name: 'Thames', coords: [[-2.0, 51.7], [-0.1, 51.5], [0.8, 51.5]] },
  ],
  eastern_mediterranean: [
    { name: 'Nile Delta', coords: [[31.2, 29.1], [31.25, 30.1], [30.4, 31.4]] },
    { name: 'Danube', coords: [[19.0, 47.2], [20.5, 44.8], [26.0, 44.0], [29.4, 45.2]] },
    { name: 'Dnieper', coords: [[31.5, 47.5], [35.1, 47.4], [32.4, 46.6]] },
    { name: 'Euphrates', coords: [[38.8, 39.2], [38.0, 36.8], [41.2, 34.4]] },
  ],
  greater_asia: [
    { name: 'Yangtze', coords: [[96.0, 33.0], [104.5, 29.0], [114.2, 30.6], [121.6, 31.3]] },
    { name: 'Yellow River', coords: [[102.0, 36.0], [108.5, 40.2], [113.5, 34.8], [118.8, 37.6]] },
    { name: 'Ganges', coords: [[78.5, 30.0], [82.0, 25.5], [88.5, 22.4]] },
    { name: 'Indus', coords: [[75.5, 35.5], [71.5, 31.2], [67.8, 24.4]] },
    { name: 'Mekong', coords: [[98.5, 26.0], [102.5, 18.0], [105.5, 11.2], [106.5, 9.8]] },
    { name: 'Amu Darya', coords: [[71.5, 37.2], [65.0, 39.0], [60.0, 42.5]] },
    { name: 'Amur', coords: [[122.0, 53.0], [129.0, 49.5], [135.2, 48.5], [140.5, 53.0]] },
  ],
  greater_europe_atlantic: [
    { name: 'Danube', coords: [[8.5, 48.0], [16.4, 48.2], [20.5, 44.8], [29.4, 45.2]] },
    { name: 'Rhine', coords: [[9.5, 46.8], [8.2, 49.8], [6.8, 51.4], [4.2, 52.0]] },
    { name: 'Volga', coords: [[34.0, 57.0], [44.0, 56.3], [49.0, 54.0], [44.5, 48.7], [48.0, 46.2]] },
    { name: 'Dnieper', coords: [[32.0, 54.8], [30.5, 50.4], [35.0, 48.4], [32.4, 46.5]] },
    { name: 'Loire', coords: [[4.0, 45.2], [1.9, 47.9], [-2.1, 47.3]] },
    { name: 'Nile Delta', coords: [[31.2, 24.5], [31.2, 30.1], [30.2, 31.3]] },
  ],
  afro_eurasian_heartland: [
    { name: 'Nile', coords: [[32.5, 15.6], [32.8, 24.0], [31.2, 30.1], [30.5, 31.3]] },
    { name: 'Tigris & Euphrates', coords: [[39.0, 38.5], [44.4, 33.3], [48.2, 30.0]] },
    { name: 'Volga', coords: [[37.5, 56.5], [44.0, 56.3], [49.0, 54.0], [45.0, 48.5], [48.0, 46.2]] },
    { name: 'Indus', coords: [[75.5, 35.5], [71.5, 31.2], [67.8, 24.4]] },
    { name: 'Ganges', coords: [[78.5, 30.0], [82.0, 25.5], [88.5, 22.4]] },
    { name: 'Amu Darya', coords: [[71.5, 37.2], [65.0, 39.0], [60.0, 42.5]] },
    { name: 'Danube', coords: [[16.4, 48.2], [20.5, 44.8], [29.4, 45.2]] },
  ],
  world_atlas: [
    { name: 'Mississippi', coords: [[-93.2, 45.0], [-90.2, 38.6], [-90.0, 30.0]] },
    { name: 'Amazon', coords: [[-74.0, -4.5], [-60.0, -3.1], [-49.5, -0.5]] },
    { name: 'Nile', coords: [[32.5, 15.6], [32.8, 24.0], [31.2, 31.2]] },
    { name: 'Congo', coords: [[25.5, 0.5], [17.5, -1.5], [12.5, -6.0]] },
    { name: 'Danube & Volga', coords: [[16.4, 48.2], [29.4, 45.2]] },
    { name: 'Volga', coords: [[36.0, 57.0], [48.5, 54.0], [48.0, 46.2]] },
    { name: 'Yangtze', coords: [[103.0, 29.0], [114.2, 30.6], [121.6, 31.3]] },
    { name: 'Ganges', coords: [[78.5, 30.0], [88.5, 22.4]] },
  ],
};

// Strategic historical economic landmarks per theater (grant live gold/s or troop cap bonuses)
const REGIONAL_RESOURCE_NODES: Record<
  MapId,
  Array<{
    id: string;
    name: string;
    type: ResourceNodeType;
    lon: number;
    lat: number;
    goldPerSec: number;
    troopCapBonus: number;
  }>
> = {
  iberian_strait: [
    { id: 'seville', name: 'Guadalquivir Granary', type: 'FERTILE_VALLEY', lon: -5.95, lat: 37.42, goldPerSec: 1.8, troopCapBonus: 450 },
    { id: 'lisbon', name: 'Tagus Entrepôt', type: 'TRADE_PORT', lon: -9.05, lat: 38.78, goldPerSec: 3.6, troopCapBonus: 150 },
    { id: 'asturias', name: 'Cantabrian Mines', type: 'SILVER_MINE', lon: -5.85, lat: 43.2, goldPerSec: 4.4, troopCapBonus: 0 },
    { id: 'barcelona', name: 'Catalan Trade Guild', type: 'TRADE_PORT', lon: 2.08, lat: 41.4, goldPerSec: 3.6, troopCapBonus: 150 },
    { id: 'ebro_basin', name: 'Ebro Breadbasket', type: 'FERTILE_VALLEY', lon: -0.95, lat: 41.65, goldPerSec: 1.8, troopCapBonus: 450 },
    { id: 'fez', name: 'Atlas Silver Veins', type: 'SILVER_MINE', lon: -4.95, lat: 34.15, goldPerSec: 4.2, troopCapBonus: 0 },
  ],
  japan: [
    { id: 'kanto', name: 'Kanto Plains Granary', type: 'FERTILE_VALLEY', lon: 139.75, lat: 35.85, goldPerSec: 2.0, troopCapBonus: 500 },
    { id: 'osaka', name: 'Sakai Trade Port', type: 'TRADE_PORT', lon: 135.48, lat: 34.62, goldPerSec: 3.8, troopCapBonus: 150 },
    { id: 'iwami', name: 'Iwami Silver Mine', type: 'SILVER_MINE', lon: 132.45, lat: 35.1, goldPerSec: 4.8, troopCapBonus: 0 },
    { id: 'sado', name: 'Echigo Gold Basin', type: 'SILVER_MINE', lon: 138.85, lat: 37.55, goldPerSec: 4.2, troopCapBonus: 0 },
    { id: 'hakata', name: 'Hakata Sea Mart', type: 'TRADE_PORT', lon: 130.42, lat: 33.58, goldPerSec: 3.5, troopCapBonus: 150 },
    { id: 'ishikari', name: 'Ishikari Valley', type: 'FERTILE_VALLEY', lon: 141.55, lat: 43.1, goldPerSec: 1.8, troopCapBonus: 420 },
  ],
  korea: [
    { id: 'han_basin', name: 'Hanseong Trade Hub', type: 'TRADE_PORT', lon: 127.0, lat: 37.54, goldPerSec: 3.8, troopCapBonus: 200 },
    { id: 'honam', name: 'Honam Rice Plains', type: 'FERTILE_VALLEY', lon: 126.85, lat: 35.65, goldPerSec: 2.0, troopCapBonus: 500 },
    { id: 'busan', name: 'Busan Sea Entrepôt', type: 'TRADE_PORT', lon: 128.98, lat: 35.15, goldPerSec: 3.6, troopCapBonus: 150 },
    { id: 'nakdong', name: 'Nakdong Granary', type: 'FERTILE_VALLEY', lon: 128.55, lat: 36.02, goldPerSec: 1.8, troopCapBonus: 450 },
    { id: 'taebaek_ore', name: 'Taebaek Silver Mines', type: 'SILVER_MINE', lon: 128.65, lat: 37.25, goldPerSec: 4.6, troopCapBonus: 0 },
    { id: 'pyongyang_ore', name: 'Pyongan Iron & Gold', type: 'SILVER_MINE', lon: 125.85, lat: 39.15, goldPerSec: 4.4, troopCapBonus: 0 },
  ],
  italy: [
    { id: 'venice', name: 'Venetian Grand Canal', type: 'TRADE_PORT', lon: 12.28, lat: 45.45, goldPerSec: 4.0, troopCapBonus: 180 },
    { id: 'po_valley', name: 'Lombard Breadbasket', type: 'FERTILE_VALLEY', lon: 9.85, lat: 45.12, goldPerSec: 2.0, troopCapBonus: 520 },
    { id: 'genoa', name: 'Genoese Exchange', type: 'TRADE_PORT', lon: 8.95, lat: 44.42, goldPerSec: 3.6, troopCapBonus: 150 },
    { id: 'tuscany_ore', name: 'Elba & Tuscan Mines', type: 'SILVER_MINE', lon: 10.95, lat: 43.1, goldPerSec: 4.4, troopCapBonus: 0 },
    { id: 'campania', name: 'Campanian Granary', type: 'FERTILE_VALLEY', lon: 14.35, lat: 40.95, goldPerSec: 1.9, troopCapBonus: 460 },
    { id: 'sardinia_ore', name: 'Iglesias Silver Mines', type: 'SILVER_MINE', lon: 8.65, lat: 39.32, goldPerSec: 4.5, troopCapBonus: 0 },
    { id: 'palermo', name: 'Sicilian Sea Mart', type: 'TRADE_PORT', lon: 13.45, lat: 38.05, goldPerSec: 3.5, troopCapBonus: 180 },
  ],
  british_isles: [
    { id: 'london', name: 'Thames Guildhall', type: 'TRADE_PORT', lon: -0.15, lat: 51.52, goldPerSec: 4.0, troopCapBonus: 200 },
    { id: 'east_anglia', name: 'East Anglia Granary', type: 'FERTILE_VALLEY', lon: 0.72, lat: 52.52, goldPerSec: 2.0, troopCapBonus: 480 },
    { id: 'cornwall_tin', name: 'Cornish Tin & Silver', type: 'SILVER_MINE', lon: -4.75, lat: 50.38, goldPerSec: 4.5, troopCapBonus: 0 },
    { id: 'york_lead', name: 'Pennine Lead & Silver', type: 'SILVER_MINE', lon: -1.95, lat: 54.15, goldPerSec: 4.3, troopCapBonus: 0 },
    { id: 'severn_vale', name: 'Severn Valley Farms', type: 'FERTILE_VALLEY', lon: -2.25, lat: 52.12, goldPerSec: 1.8, troopCapBonus: 460 },
    { id: 'forth_clyde', name: 'Forth Trade Firth', type: 'TRADE_PORT', lon: -3.22, lat: 55.95, goldPerSec: 3.6, troopCapBonus: 160 },
  ],
  aegean_sea: [
    { id: 'thessaly', name: 'Thessalian Breadbasket', type: 'FERTILE_VALLEY', lon: 22.4, lat: 39.55, goldPerSec: 1.9, troopCapBonus: 460 },
    { id: 'athens_piraeus', name: 'Laurion Silver Mines', type: 'SILVER_MINE', lon: 23.9, lat: 37.82, goldPerSec: 4.6, troopCapBonus: 0 },
    { id: 'smyrna', name: 'Smyrna Sea Mart', type: 'TRADE_PORT', lon: 27.18, lat: 38.42, goldPerSec: 3.8, troopCapBonus: 160 },
    { id: 'heraklion', name: 'Cretan Trade Haven', type: 'TRADE_PORT', lon: 25.12, lat: 35.3, goldPerSec: 3.5, troopCapBonus: 160 },
    { id: 'thrace_mines', name: 'Pangaion Gold Mines', type: 'SILVER_MINE', lon: 24.1, lat: 40.92, goldPerSec: 4.5, troopCapBonus: 0 },
    { id: 'lydia', name: 'Hermus Fertile Vale', type: 'FERTILE_VALLEY', lon: 28.2, lat: 38.52, goldPerSec: 1.8, troopCapBonus: 440 },
  ],
  western_mediterranean: [
    { id: 'wm_paris', name: 'Ile-de-France Granary', type: 'FERTILE_VALLEY', lon: 2.35, lat: 48.85, goldPerSec: 2.4, troopCapBonus: 540 },
    { id: 'wm_venice', name: 'Venetian Lagoon Mart', type: 'TRADE_PORT', lon: 12.35, lat: 45.45, goldPerSec: 4.4, troopCapBonus: 200 },
    { id: 'wm_seville', name: 'Seville Bullion House', type: 'TRADE_PORT', lon: -5.95, lat: 37.4, goldPerSec: 4.2, troopCapBonus: 180 },
    { id: 'wm_tyrol', name: 'Tyrolean Silver Mines', type: 'SILVER_MINE', lon: 11.4, lat: 47.3, goldPerSec: 4.9, troopCapBonus: 0 },
    { id: 'wm_tunis', name: 'Carthage Sea Entrepot', type: 'TRADE_PORT', lon: 10.2, lat: 36.8, goldPerSec: 3.9, troopCapBonus: 180 },
    { id: 'wm_po', name: 'Lombard Plains', type: 'FERTILE_VALLEY', lon: 9.8, lat: 45.1, goldPerSec: 2.2, troopCapBonus: 520 },
  ],
  east_asian_seas: [
    { id: 'ea_jiangnan', name: 'Jiangnan Silk Delta', type: 'TRADE_PORT', lon: 120.8, lat: 31.2, goldPerSec: 4.6, troopCapBonus: 240 },
    { id: 'ea_kyoto', name: 'Seto Imperial Mart', type: 'TRADE_PORT', lon: 135.5, lat: 34.7, goldPerSec: 4.2, troopCapBonus: 200 },
    { id: 'ea_iwami', name: 'Iwami Silver Mines', type: 'SILVER_MINE', lon: 132.4, lat: 35.1, goldPerSec: 4.9, troopCapBonus: 0 },
    { id: 'ea_shandong', name: 'Yellow River Granary', type: 'FERTILE_VALLEY', lon: 117.2, lat: 36.4, goldPerSec: 2.3, troopCapBonus: 560 },
    { id: 'ea_hanyang', name: 'Han River Citadel', type: 'FERTILE_VALLEY', lon: 127.0, lat: 37.5, goldPerSec: 2.1, troopCapBonus: 500 },
    { id: 'ea_quanzhou', name: 'Zaytun Maritime Port', type: 'TRADE_PORT', lon: 118.6, lat: 24.9, goldPerSec: 4.4, troopCapBonus: 180 },
  ],
  northeast_asia: [
    { id: 'na_beijing', name: 'North China Granary', type: 'FERTILE_VALLEY', lon: 116.4, lat: 39.6, goldPerSec: 2.4, troopCapBonus: 560 },
    { id: 'na_hanyang', name: 'Han Basin Royal Hub', type: 'TRADE_PORT', lon: 127.0, lat: 37.55, goldPerSec: 4.1, troopCapBonus: 200 },
    { id: 'na_liaodong', name: 'Liaodong Iron & Silver', type: 'SILVER_MINE', lon: 123.4, lat: 41.5, goldPerSec: 4.8, troopCapBonus: 0 },
    { id: 'na_nanjing', name: 'Yangtze Imperial Port', type: 'TRADE_PORT', lon: 119.0, lat: 32.0, goldPerSec: 4.6, troopCapBonus: 220 },
    { id: 'na_kyoto', name: 'Kansai Guildhall', type: 'TRADE_PORT', lon: 135.6, lat: 34.8, goldPerSec: 4.3, troopCapBonus: 180 },
    { id: 'na_manchu', name: 'Songhua River Plains', type: 'FERTILE_VALLEY', lon: 126.5, lat: 45.2, goldPerSec: 2.0, troopCapBonus: 520 },
  ],
  central_mediterranean: [
    { id: 'cm_rome', name: 'Tyrrhenian Treasury', type: 'TRADE_PORT', lon: 12.5, lat: 41.9, goldPerSec: 4.2, troopCapBonus: 200 },
    { id: 'cm_constantinople', name: 'Golden Horn Emporium', type: 'TRADE_PORT', lon: 28.9, lat: 41.0, goldPerSec: 4.8, troopCapBonus: 240 },
    { id: 'cm_vienna', name: 'Danubian Imperial Axis', type: 'FERTILE_VALLEY', lon: 16.4, lat: 48.2, goldPerSec: 2.3, troopCapBonus: 540 },
    { id: 'cm_serbia', name: 'Novo Brdo Silver Mines', type: 'SILVER_MINE', lon: 21.4, lat: 42.6, goldPerSec: 4.9, troopCapBonus: 0 },
    { id: 'cm_tunis', name: 'Tunisian Spice Port', type: 'TRADE_PORT', lon: 10.2, lat: 36.8, goldPerSec: 3.9, troopCapBonus: 180 },
    { id: 'cm_hungary', name: 'Pannonian Breadbasket', type: 'FERTILE_VALLEY', lon: 19.6, lat: 47.0, goldPerSec: 2.2, troopCapBonus: 540 },
  ],
  north_atlantic_europe: [
    { id: 'nae_london', name: 'Thames Crown Exchange', type: 'TRADE_PORT', lon: -0.15, lat: 51.5, goldPerSec: 4.3, troopCapBonus: 220 },
    { id: 'nae_antwerp', name: 'Low Countries Guilds', type: 'TRADE_PORT', lon: 4.4, lat: 51.2, goldPerSec: 4.6, troopCapBonus: 200 },
    { id: 'nae_bohemia', name: 'Kutna Hora Silver Mines', type: 'SILVER_MINE', lon: 15.2, lat: 49.9, goldPerSec: 5.0, troopCapBonus: 0 },
    { id: 'nae_gdansk', name: 'Baltic Amber & Grain Port', type: 'TRADE_PORT', lon: 18.6, lat: 54.35, goldPerSec: 4.3, troopCapBonus: 200 },
    { id: 'nae_paris', name: 'Seine Basin Granary', type: 'FERTILE_VALLEY', lon: 2.4, lat: 48.85, goldPerSec: 2.3, troopCapBonus: 560 },
    { id: 'nae_iceland', name: 'Reykjavik North Fisheries', type: 'TRADE_PORT', lon: -21.8, lat: 64.15, goldPerSec: 3.6, troopCapBonus: 180 },
    { id: 'nae_poland', name: 'Vistula Breadbasket', type: 'FERTILE_VALLEY', lon: 20.8, lat: 52.1, goldPerSec: 2.2, troopCapBonus: 540 },
  ],
  eastern_mediterranean: [
    { id: 'em_constantinople', name: 'Bosphorus Golden Horn', type: 'TRADE_PORT', lon: 28.9, lat: 41.0, goldPerSec: 4.9, troopCapBonus: 240 },
    { id: 'em_alexandria', name: 'Alexandria Spice Port', type: 'TRADE_PORT', lon: 29.9, lat: 31.2, goldPerSec: 4.6, troopCapBonus: 220 },
    { id: 'em_nile', name: 'Nile Delta Granary', type: 'FERTILE_VALLEY', lon: 31.2, lat: 30.4, goldPerSec: 2.5, troopCapBonus: 600 },
    { id: 'em_caffa', name: 'Crimean Silk Entrepot', type: 'TRADE_PORT', lon: 35.3, lat: 45.0, goldPerSec: 4.1, troopCapBonus: 180 },
    { id: 'em_taurus', name: 'Cilician Silver Mines', type: 'SILVER_MINE', lon: 34.7, lat: 37.6, goldPerSec: 4.8, troopCapBonus: 0 },
    { id: 'em_danube', name: 'Wallachian Grain Plains', type: 'FERTILE_VALLEY', lon: 25.8, lat: 44.3, goldPerSec: 2.1, troopCapBonus: 520 },
  ],
  greater_asia: [
    { id: 'ga_samarkand', name: 'Samarkand Silk Crossroads', type: 'TRADE_PORT', lon: 66.95, lat: 39.65, goldPerSec: 5.2, troopCapBonus: 260 },
    { id: 'ga_delhi', name: 'Ganges Imperial Granary', type: 'FERTILE_VALLEY', lon: 78.5, lat: 27.6, goldPerSec: 2.8, troopCapBonus: 680 },
    { id: 'ga_malacca', name: 'Malacca Spice Strait', type: 'TRADE_PORT', lon: 102.2, lat: 2.2, goldPerSec: 5.4, troopCapBonus: 240 },
    { id: 'ga_jiangnan', name: 'Jiangnan Silk Delta', type: 'TRADE_PORT', lon: 120.5, lat: 31.2, goldPerSec: 5.0, troopCapBonus: 260 },
    { id: 'ga_mekong', name: 'Mekong Rice Basin', type: 'FERTILE_VALLEY', lon: 105.5, lat: 11.2, goldPerSec: 2.5, troopCapBonus: 600 },
    { id: 'ga_iwami', name: 'Iwami & Yunnan Silver', type: 'SILVER_MINE', lon: 102.7, lat: 25.0, goldPerSec: 5.5, troopCapBonus: 0 },
    { id: 'ga_bengal', name: 'Bengal Textile Mart', type: 'TRADE_PORT', lon: 88.4, lat: 22.6, goldPerSec: 4.8, troopCapBonus: 220 },
    { id: 'ga_java', name: 'Majapahit Spice Isles', type: 'FERTILE_VALLEY', lon: 112.6, lat: -7.4, goldPerSec: 2.6, troopCapBonus: 580 },
  ],
  greater_europe_atlantic: [
    { id: 'gea_london', name: 'Thames & Channel Exchange', type: 'TRADE_PORT', lon: -0.15, lat: 51.5, goldPerSec: 4.8, troopCapBonus: 240 },
    { id: 'gea_venice', name: 'Venetian Mediterranean Mart', type: 'TRADE_PORT', lon: 12.35, lat: 45.45, goldPerSec: 5.0, troopCapBonus: 240 },
    { id: 'gea_constantinople', name: 'Bosphorus Imperial Gate', type: 'TRADE_PORT', lon: 28.9, lat: 41.0, goldPerSec: 5.4, troopCapBonus: 260 },
    { id: 'gea_bohemia', name: 'Bohemian Silver Mines', type: 'SILVER_MINE', lon: 15.2, lat: 49.9, goldPerSec: 5.4, troopCapBonus: 0 },
    { id: 'gea_ukraine', name: 'Dnieper Black-Earth Plains', type: 'FERTILE_VALLEY', lon: 31.5, lat: 49.5, goldPerSec: 2.7, troopCapBonus: 660 },
    { id: 'gea_paris', name: 'Ile-de-France Breadbasket', type: 'FERTILE_VALLEY', lon: 2.35, lat: 48.85, goldPerSec: 2.6, troopCapBonus: 640 },
    { id: 'gea_moscow', name: 'Volga Fur & Timber Hub', type: 'SILVER_MINE', lon: 37.6, lat: 55.75, goldPerSec: 5.0, troopCapBonus: 0 },
    { id: 'gea_seville', name: 'Atlantic Bullion Port', type: 'TRADE_PORT', lon: -5.95, lat: 37.4, goldPerSec: 4.7, troopCapBonus: 220 },
  ],
  afro_eurasian_heartland: [
    { id: 'aeh_constantinople', name: 'Bosphorus Golden Horn', type: 'TRADE_PORT', lon: 28.9, lat: 41.0, goldPerSec: 5.2, troopCapBonus: 260 },
    { id: 'aeh_cairo', name: 'Nile Delta Imperial Granary', type: 'FERTILE_VALLEY', lon: 31.2, lat: 30.2, goldPerSec: 2.8, troopCapBonus: 660 },
    { id: 'aeh_baghdad', name: 'Mesopotamian Crossroads', type: 'TRADE_PORT', lon: 44.4, lat: 33.3, goldPerSec: 4.8, troopCapBonus: 240 },
    { id: 'aeh_hormuz', name: 'Hormuz Pearl & Spice Port', type: 'TRADE_PORT', lon: 56.4, lat: 27.1, goldPerSec: 5.3, troopCapBonus: 220 },
    { id: 'aeh_samarkand', name: 'Samarkand Silk Treasury', type: 'SILVER_MINE', lon: 66.95, lat: 39.65, goldPerSec: 5.5, troopCapBonus: 0 },
    { id: 'aeh_delhi', name: 'Doab Imperial Breadbasket', type: 'FERTILE_VALLEY', lon: 77.5, lat: 28.5, goldPerSec: 2.8, troopCapBonus: 680 },
    { id: 'aeh_aden', name: 'Red Sea Monsoon Port', type: 'TRADE_PORT', lon: 45.0, lat: 12.8, goldPerSec: 4.6, troopCapBonus: 200 },
    { id: 'aeh_urals', name: 'Ural Gold & Iron Veins', type: 'SILVER_MINE', lon: 59.8, lat: 55.2, goldPerSec: 5.2, troopCapBonus: 0 },
  ],
  world_atlas: [
    { id: 'w_london', name: 'North Atlantic Guilds', type: 'TRADE_PORT', lon: -0.2, lat: 51.5, goldPerSec: 5.4, troopCapBonus: 280 },
    { id: 'w_constantinople', name: 'Bosphorus Crossroads', type: 'TRADE_PORT', lon: 29.0, lat: 41.0, goldPerSec: 5.6, troopCapBonus: 280 },
    { id: 'w_jiangnan', name: 'East Asian Silk Delta', type: 'TRADE_PORT', lon: 120.5, lat: 31.2, goldPerSec: 5.8, troopCapBonus: 300 },
    { id: 'w_malacca', name: 'Malacca Global Spice Hub', type: 'TRADE_PORT', lon: 102.2, lat: 2.2, goldPerSec: 5.6, troopCapBonus: 260 },
    { id: 'w_ganges', name: 'Ganges Imperial Granary', type: 'FERTILE_VALLEY', lon: 81.0, lat: 26.2, goldPerSec: 3.0, troopCapBonus: 780 },
    { id: 'w_nile', name: 'Nile Valley Granary', type: 'FERTILE_VALLEY', lon: 31.2, lat: 29.8, goldPerSec: 2.8, troopCapBonus: 720 },
    { id: 'w_potosi', name: 'Andean Potosi Silver', type: 'SILVER_MINE', lon: -65.8, lat: -19.5, goldPerSec: 6.4, troopCapBonus: 0 },
    { id: 'w_tenochtitlan', name: 'Mesoamerican Gold Basin', type: 'SILVER_MINE', lon: -99.1, lat: 19.4, goldPerSec: 5.8, troopCapBonus: 0 },
    { id: 'w_mississippi', name: 'Great Plains Granary', type: 'FERTILE_VALLEY', lon: -91.5, lat: 38.5, goldPerSec: 3.0, troopCapBonus: 740 },
    { id: 'w_timbuktu', name: 'Trans-Saharan Gold Mart', type: 'SILVER_MINE', lon: -3.0, lat: 16.7, goldPerSec: 5.5, troopCapBonus: 0 },
    { id: 'w_sydney', name: 'Pacific Southern Port', type: 'TRADE_PORT', lon: 150.8, lat: -33.8, goldPerSec: 4.8, troopCapBonus: 240 },
  ],
};

// Homeland unification polygons used when a conquered Stage I theater expands into its Stage II Continental Atlas
const HOMELAND_UNIFICATION_LONLAT: Partial<Record<MapId, Array<[number, number]>>> = {
  iberian_strait: [
    [-9.9, 43.9],
    [-1.8, 43.5],
    [3.5, 42.5],
    [4.4, 39.4],
    [0.2, 36.2],
    [-5.6, 35.8],
    [-9.8, 36.8],
  ],
  japan: [
    [128.5, 30.4],
    [131.5, 34.8],
    [138.8, 41.2],
    [140.5, 45.8],
    [146.5, 44.8],
    [143.0, 34.5],
    [132.5, 30.2],
  ],
  aegean_sea: [
    [19.2, 41.4],
    [26.6, 41.6],
    [29.8, 39.8],
    [29.5, 36.2],
    [26.4, 34.8],
    [22.5, 34.7],
    [19.2, 38.2],
  ],
};

export function isGridCellInHomeland(
  originMapId: MapId,
  gx: number,
  gy: number,
  bounds: GeoBounds,
  gridW = GRID_W,
  gridH = GRID_H
): boolean {
  const lon = bounds.lonMin + ((gx + 0.5) / gridW) * (bounds.lonMax - bounds.lonMin);
  const lat = bounds.latMax - ((gy + 0.5) / gridH) * (bounds.latMax - bounds.latMin);

  const poly = THEATER_CLIP_LONLAT[originMapId] ?? HOMELAND_UNIFICATION_LONLAT[originMapId];
  if (poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0];
      const yi = poly[i][1];
      const xj = poly[j][0];
      const yj = poly[j][1];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  const originBounds = getMapMeta(originMapId).bounds;
  return (
    lon >= originBounds.lonMin &&
    lon <= originBounds.lonMax &&
    lat >= originBounds.latMin &&
    lat <= originBounds.latMax
  );
}

// Split any polygon ring that crosses the ±180° antimeridian so projecting onto an
// equirectangular atlas never draws horizontal lines across the map.
function splitRingAtAntimeridian(ring: number[][]): number[][][] {
  if (ring.length < 3) return [];
  let hasJump = false;
  for (let i = 0; i < ring.length - 1; i++) {
    if (Math.abs(ring[i + 1][0] - ring[i][0]) > 180) {
      hasJump = true;
      break;
    }
  }
  if (!hasJump) return [ring];

  const segments: number[][][] = [[[ring[0][0], ring[0][1]]]];
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i];
    const b = ring[i + 1];
    const dlon = b[0] - a[0];
    if (Math.abs(dlon) > 180) {
      if (dlon > 180) {
        // Exited West (-180) and re-entered East (+180)
        const wrappedB = b[0] - 360;
        const denom = wrappedB - a[0];
        const t = Math.abs(denom) > 1e-6 ? (-180 - a[0]) / denom : 0.5;
        const crossLat = a[1] + Math.max(0, Math.min(1, t)) * (b[1] - a[1]);
        segments[segments.length - 1].push([-180, crossLat]);
        segments.push([[180, crossLat], [b[0], b[1]]]);
      } else {
        // Exited East (+180) and re-entered West (-180)
        const wrappedB = b[0] + 360;
        const denom = wrappedB - a[0];
        const t = Math.abs(denom) > 1e-6 ? (180 - a[0]) / denom : 0.5;
        const crossLat = a[1] + Math.max(0, Math.min(1, t)) * (b[1] - a[1]);
        segments[segments.length - 1].push([180, crossLat]);
        segments.push([[-180, crossLat], [b[0], b[1]]]);
      }
    } else {
      segments[segments.length - 1].push([b[0], b[1]]);
    }
  }

  // Merge trailing segment back into leading segment if ring[0] wasn't on a jump
  if (segments.length >= 2) {
    const firstPt = segments[0][0];
    const lastSeg = segments[segments.length - 1];
    const lastPt = lastSeg[lastSeg.length - 1];
    if (Math.abs(lastPt[0] - firstPt[0]) <= 180) {
      segments[0] = lastSeg.slice(0, lastSeg.length - 1).concat(segments[0]);
      segments.pop();
    }
  }

  const out: number[][][] = [];
  for (const seg of segments) {
    if (seg.length < 3) continue;
    const first = seg[0];
    const last = seg[seg.length - 1];
    if (Math.abs(first[0] - last[0]) > 180) {
      // Polar ring spanning all 360° (Antarctica): close cleanly via the South/North Pole
      const poleLat = first[1] < 0 ? -90 : 90;
      const sideEnd = last[0] >= 0 ? 180 : -180;
      const sideStart = first[0] >= 0 ? 180 : -180;
      seg.push([sideEnd, poleLat], [sideStart, poleLat]);
    }
    seg.push([first[0], first[1]]);

    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (let i = 0; i < seg.length; i++) {
      const lon = seg[i][0];
      const lat = seg[i][1];
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    if (maxLon - minLon > 0.005 && maxLat - minLat > 0.005) {
      out.push(seg);
    }
  }
  return out;
}

function computeRingBBox(ring: ReadonlyArray<ReadonlyArray<number>>): [number, number, number, number] {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const lon = ring[i][0];
    const lat = ring[i][1];
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLon, maxLon, minLat, maxLat];
}

function pointInLonLatRing(lon: number, lat: number, ring: ReadonlyArray<ReadonlyArray<number>>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// Decode Natural Earth 1:50m world land polygons once and cache in memory
let cachedLandPolygons: number[][][][] | null = null;

function getWorldLandPolygons(): number[][][][] {
  if (cachedLandPolygons) return cachedLandPolygons;
  const topo = land50m as unknown as Topology<{ land: GeometryCollection }>;
  const geo = feature(topo, topo.objects.land);
  const polys: number[][][][] = [];

  const pushPolygon = (rings: number[][][]) => {
    if (rings.length === 0) return;
    const outerPieces = splitRingAtAntimeridian(rings[0]);
    if (outerPieces.length === 0) return;
    const holePieces: number[][][] = [];
    for (let r = 1; r < rings.length; r++) {
      const splitHoles = splitRingAtAntimeridian(rings[r]);
      for (const h of splitHoles) holePieces.push(h);
    }
    const grouped: number[][][][] = outerPieces.map((outer) => [outer]);
    if (holePieces.length > 0) {
      if (outerPieces.length === 1) {
        grouped[0].push(...holePieces);
      } else {
        const outerBoxes = outerPieces.map((o) => computeRingBBox(o));
        for (const hole of holePieces) {
          if (hole.length === 0) continue;
          // Average vertex inside the hole ring for reliable outer containment check
          let sumLon = 0;
          let sumLat = 0;
          for (let k = 0; k < hole.length; k++) {
            sumLon += hole[k][0];
            sumLat += hole[k][1];
          }
          const testLon = sumLon / hole.length;
          const testLat = sumLat / hole.length;
          let targetIdx = 0;
          for (let i = 0; i < outerPieces.length; i++) {
            const [minLon, maxLon, minLat, maxLat] = outerBoxes[i];
            if (testLon >= minLon && testLon <= maxLon && testLat >= minLat && testLat <= maxLat) {
              if (pointInLonLatRing(testLon, testLat, outerPieces[i])) {
                targetIdx = i;
                break;
              }
              targetIdx = i;
            }
          }
          grouped[targetIdx].push(hole);
        }
      }
    }
    for (const poly of grouped) {
      polys.push(poly);
    }
  };

  const pushGeom = (geom: GeoJSON.Geometry) => {
    if (geom.type === 'Polygon') {
      pushPolygon(geom.coordinates);
    } else if (geom.type === 'MultiPolygon') {
      for (const p of geom.coordinates) pushPolygon(p);
    } else if (geom.type === 'GeometryCollection') {
      for (const g of geom.geometries) pushGeom(g);
    }
  };

  for (const f of geo.features) {
    if (f.geometry) pushGeom(f.geometry);
  }

  cachedLandPolygons = polys;
  return polys;
}

export function projectLonLat(
  lon: number,
  lat: number,
  bounds: GeoBounds,
  gridW = GRID_W,
  gridH = GRID_H
): [number, number] {
  const x = ((lon - bounds.lonMin) / (bounds.lonMax - bounds.lonMin)) * gridW;
  const y = ((bounds.latMax - lat) / (bounds.latMax - bounds.latMin)) * gridH;
  return [x, y];
}

function buildOrganicBiomePolygon(
  lon: number,
  lat: number,
  rxLon: number,
  ryLat: number,
  rotRad: number,
  bounds: GeoBounds,
  seed: number,
  gridW: number,
  gridH: number
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const steps = 28;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const wobble =
      1 +
      0.14 * Math.sin(a * 3 + seed) +
      0.08 * Math.cos(a * 5 - seed * 1.7);
    const lx = Math.cos(a) * rxLon * wobble;
    const ly = Math.sin(a) * ryLat * wobble;
    const rLon = lon + lx * cosR - ly * sinR;
    const rLat = lat + lx * sinR + ly * cosR;
    pts.push(projectLonLat(rLon, rLat, bounds, gridW, gridH));
  }
  return pts;
}

const mapCache = new Map<MapId, GeneratedMap>();

function scanlineFillPolygons(
  gridW: number,
  gridH: number,
  polygons: ReadonlyArray<ReadonlyArray<[number, number]>>,
  onSpan: (rowOffset: number, xStart: number, xEnd: number) => void
): void {
  for (let y = 0; y < gridH; y++) {
    const py = y + 0.5;
    const xs: number[] = [];
    for (const poly of polygons) {
      const n = poly.length;
      if (n < 3) continue;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const x1 = poly[j][0];
        const y1 = poly[j][1];
        const x2 = poly[i][0];
        const y2 = poly[i][1];
        if ((y1 <= py && y2 > py) || (y2 <= py && y1 > py)) {
          xs.push(x1 + ((py - y1) / (y2 - y1)) * (x2 - x1));
        }
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    const rowOffset = y * gridW;
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const xStart = Math.max(0, Math.ceil(xs[i] - 0.5));
      const xEnd = Math.min(gridW - 1, Math.floor(xs[i + 1] - 0.5));
      if (xStart <= xEnd) {
        onSpan(rowOffset, xStart, xEnd);
      }
    }
  }
}

/**
 * Pure-TS scanline rasterizer matching browser offscreen canvas even-odd land & biome filling
 * so headless simulations and Vitest suites generate maps without a DOM.
 */
function rasterizeMapHeadless(
  gridW: number,
  gridH: number,
  landRings: ReadonlyArray<ReadonlyArray<[number, number]>>,
  clipPolygon: ReadonlyArray<[number, number]> | null,
  biomeZones: ReadonlyArray<GeoFeatureZone>,
  terrain: Uint8Array
): number {
  const total = gridW * gridH;
  terrain.fill(TerrainType.Ocean);

  let clipMask: Uint8Array | null = null;
  if (clipPolygon && clipPolygon.length >= 3) {
    clipMask = new Uint8Array(total);
    scanlineFillPolygons(gridW, gridH, [clipPolygon], (rowOffset, xStart, xEnd) => {
      for (let x = xStart; x <= xEnd; x++) {
        clipMask![rowOffset + x] = 1;
      }
    });
  }

  scanlineFillPolygons(gridW, gridH, landRings, (rowOffset, xStart, xEnd) => {
    for (let x = xStart; x <= xEnd; x++) {
      const idx = rowOffset + x;
      if (!clipMask || clipMask[idx] === 1) {
        terrain[idx] = TerrainType.Plains;
      }
    }
  });

  for (const z of biomeZones) {
    if (z.terrain !== TerrainType.Forest || z.polygon.length < 3) continue;
    scanlineFillPolygons(gridW, gridH, [z.polygon], (rowOffset, xStart, xEnd) => {
      for (let x = xStart; x <= xEnd; x++) {
        const idx = rowOffset + x;
        if (terrain[idx] !== TerrainType.Ocean) {
          terrain[idx] = TerrainType.Forest;
        }
      }
    });
  }

  for (const z of biomeZones) {
    if (z.terrain !== TerrainType.Highlands || z.polygon.length < 3) continue;
    scanlineFillPolygons(gridW, gridH, [z.polygon], (rowOffset, xStart, xEnd) => {
      for (let x = xStart; x <= xEnd; x++) {
        const idx = rowOffset + x;
        if (terrain[idx] !== TerrainType.Ocean) {
          terrain[idx] = TerrainType.Highlands;
        }
      }
    });
  }

  let totalLandTiles = 0;
  for (let i = 0; i < total; i++) {
    if (terrain[i] !== TerrainType.Ocean) totalLandTiles++;
  }
  return totalLandTiles;
}

export function generateRegionalMap(id: MapId): GeneratedMap {
  const existing = mapCache.get(id);
  if (existing) return existing;

  const meta = getMapMeta(id);
  const bounds = meta.bounds;
  const gridW = meta.gridW;
  const gridH = meta.gridH;
  const worldPolys = getWorldLandPolygons();

  // Optional geographic theater clip polygon (keeps Great Britain, Korea, Italy cleanly framed)
  const rawClip = THEATER_CLIP_LONLAT[id];
  const clipPolygon: Array<[number, number]> | null = rawClip
    ? rawClip.map(([lon, lat]) => projectLonLat(lon, lat, bounds, gridW, gridH))
    : null;

  // 1. Collect and project every real-world vector ring intersecting our regional bounding box
  //    Keep full Natural Earth vector coastline geometry intact for razor-sharp zoom at every stage.
  const padLon = (bounds.lonMax - bounds.lonMin) * 0.14;
  const padLat = (bounds.latMax - bounds.latMin) * 0.14;
  const minStepSq = meta.stage === 4 ? 0.05 * 0.05 : 0;
  const landRings: Array<Array<[number, number]>> = [];

  for (const poly of worldPolys) {
    const outer = poly[0];
    if (!outer || outer.length < 3) continue;

    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (let i = 0; i < outer.length; i++) {
      const lon = outer[i][0];
      const lat = outer[i][1];
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }

    if (
      maxLon < bounds.lonMin - padLon ||
      minLon > bounds.lonMax + padLon ||
      maxLat < bounds.latMin - padLat ||
      minLat > bounds.latMax + padLat
    ) {
      continue;
    }

    for (const ring of poly) {
      const projected: Array<[number, number]> = [];
      let lastX = -99999;
      let lastY = -99999;
      for (let i = 0; i < ring.length; i++) {
        const pt = projectLonLat(ring[i][0], ring[i][1], bounds, gridW, gridH);
        if (minStepSq > 0 && i > 0 && i < ring.length - 1) {
          const dx = pt[0] - lastX;
          const dy = pt[1] - lastY;
          if (dx * dx + dy * dy < minStepSq) continue;
        }
        projected.push(pt);
        lastX = pt[0];
        lastY = pt[1];
      }
      if (projected.length >= 3) {
        landRings.push(projected);
      }
    }
  }

  // 2. Build real geographic mountain & timberland vector zones
  const rawBiomes = REGIONAL_BIOMES[id] ?? [];
  const biomeZones: GeoFeatureZone[] = rawBiomes.map((b, i) => {
    const rotRad = (b.rotDeg * Math.PI) / 180;
    return {
      name: b.name,
      terrain: b.terrain,
      lon: b.lon,
      lat: b.lat,
      rxLon: b.rxLon,
      ryLat: b.ryLat,
      rotRad,
      polygon: buildOrganicBiomePolygon(
        b.lon,
        b.lat,
        b.rxLon,
        b.ryLat,
        rotRad,
        bounds,
        i * 2.13 + 0.7,
        gridW,
        gridH
      ),
    };
  });

  // 2b. Project major real rivers into grid coordinates
  const rivers: GeoRiver[] = (REGIONAL_RIVERS_LONLAT[id] ?? []).map((rv) => ({
    name: rv.name,
    points: rv.coords.map(([lon, lat]) => projectLonLat(lon, lat, bounds, gridW, gridH)),
  }));

  // 3. Sample exact land/biome mask onto the stage's dynamic simulation grid
  const total = gridW * gridH;
  const terrain = new Uint8Array(total);
  const isCoast = new Uint8Array(total);
  let totalLandTiles = 0;

  if (typeof document === 'undefined') {
    totalLandTiles = rasterizeMapHeadless(gridW, gridH, landRings, clipPolygon, biomeZones, terrain);
  } else {
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = gridW;
    maskCanvas.height = gridH;
    const mctx = maskCanvas.getContext('2d')!;
    // Keep Ocean transparent (alpha = 0) so source-atop biomes clip strictly to filled land
    mctx.clearRect(0, 0, gridW, gridH);

    mctx.save();
    if (clipPolygon && clipPolygon.length >= 3) {
      mctx.beginPath();
      mctx.moveTo(clipPolygon[0][0], clipPolygon[0][1]);
      for (let i = 1; i < clipPolygon.length; i++) {
        mctx.lineTo(clipPolygon[i][0], clipPolygon[i][1]);
      }
      mctx.closePath();
      mctx.clip();
    }

    // Fill exact real geographic landmass in RED channel
    mctx.fillStyle = '#FF0000';
    mctx.beginPath();
    for (const ring of landRings) {
      if (ring.length < 3) continue;
      mctx.moveTo(ring[0][0], ring[0][1]);
      for (let i = 1; i < ring.length; i++) {
        mctx.lineTo(ring[i][0], ring[i][1]);
      }
      mctx.closePath();
    }
    mctx.fill('evenodd');

    // Stamp real forest & highland zones inside landmass using source-atop
    mctx.globalCompositeOperation = 'source-atop';
    for (const z of biomeZones) {
      if (z.terrain !== TerrainType.Forest) continue;
      mctx.fillStyle = '#00FF00';
      mctx.beginPath();
      mctx.moveTo(z.polygon[0][0], z.polygon[0][1]);
      for (let i = 1; i < z.polygon.length; i++) {
        mctx.lineTo(z.polygon[i][0], z.polygon[i][1]);
      }
      mctx.closePath();
      mctx.fill();
    }
    for (const z of biomeZones) {
      if (z.terrain !== TerrainType.Highlands) continue;
      mctx.fillStyle = '#0000FF';
      mctx.beginPath();
      mctx.moveTo(z.polygon[0][0], z.polygon[0][1]);
      for (let i = 1; i < z.polygon.length; i++) {
        mctx.lineTo(z.polygon[i][0], z.polygon[i][1]);
      }
      mctx.closePath();
      mctx.fill();
    }
    mctx.restore();

    const pixels = mctx.getImageData(0, 0, gridW, gridH).data;

    for (let i = 0; i < total; i++) {
      const p = i * 4;
      const r = pixels[p];
      const g = pixels[p + 1];
      const b = pixels[p + 2];
      const a = pixels[p + 3];
      if (a > 96 && (r > 96 || g > 96 || b > 96)) {
        totalLandTiles++;
        if (b > 110) terrain[i] = TerrainType.Highlands;
        else if (g > 110) terrain[i] = TerrainType.Forest;
        else terrain[i] = TerrainType.Plains;
      } else {
        terrain[i] = TerrainType.Ocean;
      }
    }
  }

  // Compute exact coastal shoreline cells for Port placement & naval landings
  for (let y = 0; y < gridH; y++) {
    const row = y * gridW;
    for (let x = 0; x < gridW; x++) {
      const idx = row + x;
      if (terrain[idx] === TerrainType.Ocean) continue;
      const adjOcean =
        (x > 0 && terrain[idx - 1] === TerrainType.Ocean) ||
        (x < gridW - 1 && terrain[idx + 1] === TerrainType.Ocean) ||
        (y > 0 && terrain[idx - gridW] === TerrainType.Ocean) ||
        (y < gridH - 1 && terrain[idx + gridW] === TerrainType.Ocean);
      if (adjOcean) isCoast[idx] = 1;
    }
  }

  // 4. Project & snap economic resource landmarks to guaranteed valid land tiles
  const resourceNodes: ResourceNode[] = [];
  for (const rn of REGIONAL_RESOURCE_NODES[id] ?? []) {
    const [fx, fy] = projectLonLat(rn.lon, rn.lat, bounds, gridW, gridH);
    let gx = Math.max(1, Math.min(gridW - 2, Math.round(fx)));
    let gy = Math.max(1, Math.min(gridH - 2, Math.round(fy)));
    if (terrain[gy * gridW + gx] === TerrainType.Ocean) {
      let bestD = 999;
      let bx = -1;
      let by = -1;
      for (let dy = -8; dy <= 8; dy++) {
        for (let dx = -8; dx <= 8; dx++) {
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx < 1 || nx >= gridW - 1 || ny < 1 || ny >= gridH - 1) continue;
          if (terrain[ny * gridW + nx] !== TerrainType.Ocean) {
            const d = Math.hypot(dx, dy);
            if (d < bestD) {
              bestD = d;
              bx = nx;
              by = ny;
            }
          }
        }
      }
      if (bx >= 0) {
        gx = bx;
        gy = by;
      } else {
        continue;
      }
    }
    resourceNodes.push({
      id: rn.id,
      name: rn.name,
      type: rn.type,
      lon: rn.lon,
      lat: rn.lat,
      x: gx,
      y: gy,
      goldPerSec: rn.goldPerSec,
      troopCapBonus: rn.troopCapBonus,
    });
  }

  const generated: GeneratedMap = {
    id,
    width: gridW,
    height: gridH,
    bounds,
    terrain,
    isCoast,
    totalLandTiles,
    landRings,
    clipPolygon,
    biomeZones,
    rivers,
    resourceNodes,
  };
  mapCache.set(id, generated);
  return generated;
}
