import * as THREE from 'three';
import type { GeoProjection, Point2D } from './projection';
import type { TreeKind } from './foliage';
import type { Landmark } from './landmarks';
import type { LandmarkKit } from './landmarkKit';
import { hangWires, looking } from './daratana';
import type { Side } from './jailRoadEast';
import { stallRow, wall } from './palbariRoad';
import { billboard, built, OPEN, row, SHOW, type Extra, type Look } from './rnRoad';

/**
 * Rail Road and Station Road, from RN Road to Jashore Junction, 1.6 km. Ground plans come from OpenStreetMap. What the
 * first 550 m are like (shops for electrical goods, then garden walls and trees) was read off street photographs on
 * Mapillary by SamsulArafin (7 September 2024), so overexposed that single houses cannot be told apart. The platform
 * roofs, the tower and the ruin follow Shafayat_808 on Mapillary (4 April 2026), the station Reaid Hossain on Wikimedia
 * Commons (7 November 2011), all CC BY-SA 4.0. Nothing of the photographs themselves is used. Nobody photographed the
 * rest of the way: the looks of its houses are guesses in the manner of the neighbouring roads.
 */
/** The middle of the road, by distance from RN Road, in metres from Daratana. */
const ROAD: readonly (readonly [at: number, x: number, z: number])[] = [
  [0, 559.6, 133.8], [42.6, 545.6, 173.8], [121.8, 512.6, 245.6], [152.6, 499.2, 273.2], [167.8, 492.1, 286.6], [218, 469.7, 331.4], [279.5, 444, 387],
  [379.8, 403.4, 478.5], [467.2, 370, 558.8], [545.7, 338.5, 630.5], [564.9, 330.1, 647.7], [638.1, 306.7, 716.8], [695.3, 288, 770.6], [741.5, 272, 813.8],
  [773.7, 260.2, 843.7], [805.3, 251.9, 874.1], [870.3, 237.1, 937.1], [897.7, 229.7, 963.4], [943.4, 217, 1007.1], [1010.1, 193.9, 1069.5], [1117.4, 147.5, 1165.8],
  [1168.5, 132.8, 1214.6], [1216.1, 122.5, 1260.9], [1232.4, 119.6, 1276.8], [1248.8, 116.6, 1292.9], [1300.9, 107.3, 1344], [1325.2, 101.5, 1367.5], [1328.5, 99.7, 1370.2],
  [1332.5, 96.1, 1372], [1368.1, 62.6, 1360], [1396, 37.1, 1348.6], [1438.5, -0.4, 1328.6], [1449, -9.7, 1323.6], [1462.9, -21.9, 1317.1], [1553.5, -102.5, 1275.3],
  [1575.1, -121.6, 1265.5],
];
/** 1 on the right hand going to the station, -1 on the left. */
type Flank = 1 | -1;
type Spot = readonly [at: number, flank: Flank, away: number];
const [S, N] = [1, -1] as const;
const stretch = (at: number) => {
  const i = Math.max(1, ROAD.findIndex(([s]) => s >= at));
  const [[s0, x0, z0], [s1, x1, z1]] = [ROAD[i - 1], ROAD[i]];
  return { x0, z0, t: at - s0, dx: (x1 - x0) / (s1 - s0), dz: (z1 - z0) / (s1 - s0) };
};
const ground = (projection: GeoProjection) => {
  const origin = projection.project(23.1665, 89.2085);
  return (x: number, z: number): Point2D => ({ x: origin.x + x, z: origin.z + z });
};
const place = (projection: GeoProjection) => {
  const local = ground(projection);
  return ([at, flank, away]: Spot): Point2D => {
    const { x0, z0, t, dx, dz } = stretch(at);
    return local(x0 + dx * t - dz * flank * away, z0 + dz * t + dx * flank * away);
  };
};
const facing = (at: number, flank: Flank): Side => { const { dx, dz } = stretch(at); return [dz * flank, dx * flank]; };

// ---- Houses ----

const [RED, WHITE, BLUE, GREEN, YELLOW, TEAL] = [0xb8262b, 0xe3e2dc, 0x2a5f9a, 0x1f8a5c, 0xd8c23a, 0x2f8a86];
const WALLS = [0xcfc6b0, 0xb9b4a6, 0xd6b08a, 0xa9b8ae, 0xd9d3c2, 0xc9a27e, 0xb8c2c4, 0xd8cfa4, 0xc4a6a0];
const SHUTTERS = [[OPEN, 0x5a666a, OPEN], [0x33383a, OPEN, SHOW], [0x7a4a38, 0x7a4a38, OPEN], [OPEN, SHOW], [0x2f6f6a, OPEN, 0x5a666a]];
const SHEETS = [0x857f74, 0x2f6fb5, 0x6b6f70, 0xb0403a, 0x857f74];
const BOARDS = [[RED, WHITE, BLUE], [WHITE, YELLOW], [BLUE, WHITE, GREEN], [TEAL, RED], [YELLOW, BLUE, WHITE], [WHITE, GREEN]];
/** Trades, each lettered once and hung wherever it fits; the first four are makes of electrical goods. */
const TRADES: readonly (readonly [title: string, fill: string, ink: string])[] = [
  ['HITACHI', '#24282b', '#ffffff'], ['SHARP', '#c2272d', '#ffffff'], ['CONION', '#24282b', '#ffffff'], ['GREE', '#e3e2dc', '#1f4f9a'],
  ['ফার্মেসী', '#1f8a5c', '#ffffff'], ['ইলেকট্রনিক্স', '#2a5f9a', '#ffffff'], ['হার্ডওয়্যার', '#b8262b', '#ffffff'], ['কনফেকশনারী', '#d8c23a', '#7a1c20'],
  ['হোটেল', '#b8262b', '#ffffff'], ['চা স্টল', '#e3e2dc', '#b8262b'],
];
/** Always the same size, so that one picture serves every house. */
const trade = (n: number): Extra => (kit, front) => {
  const [title, background, color] = TRADES[n];
  const u = Math.max(0, (front.length - 3.4) * ((n * 0.37) % 1));
  if (front.length < 3.5) return;
  kit.box(front, u, u + 3.4, 3.9, 4.6, 0.16, 0.36, 0x6b6f70);
  kit.sign(front, u, u + 3.4, 3.92, 4.58, 0.38, { title, background, color, small: true });
};

export type Kind = 'a' | 'b' | 'c' | 't' | 'h' | 'i' | 'l';
/** a: one storey of shops, b and c: two and three, t: more; h and i: dwellings of two and three storeys, l: a low one. */
export function dwelling(side: Side, kind: Kind, n: number, makes = false): Landmark {
  const wall = WALLS[n % WALLS.length];
  const [shops, awning, boards] = [SHUTTERS[n % SHUTTERS.length], SHEETS[(n * 3) % SHEETS.length], row(BOARDS[(n * 5) % BOARDS.length])];
  const shop: Look = { wall, shops, awning, boards, shade: n % 3 ? 0x857d6d : undefined, bands: n % 4 ? undefined : 0xa39c8a };
  const home: Look = { wall, frame: 0xd9dcdc, shade: 0x94897a, bands: n % 2 ? 0x94897a : undefined, every: 3.4 };
  const more = n % 3 ? undefined : trade(makes ? (n / 3) % 4 : 4 + (n / 3) % 6);
  switch (kind) {
    case 'a': return built(side, 3.4, { wall, shops, awning, boards: n % 2 ? boards : [] });
    case 'b': return built(side, 6.5, { ...shop, ...(n % 5 === 1 ? { bars: 0xc9cdcd } : {}) }, more);
    case 'c': return built(side, 9.6, { ...shop, ...(n % 4 === 1 ? { rail: 0xe0dccf } : {}) }, n % 4 === 2 ? billboard([RED, BLUE, GREEN][n % 3], 9.6) : more);
    case 't': return built(side, 15.8, { ...shop, front: n % 2 ? 'ribbon' : 'single', bands: 0xa39c8a });
    case 'h': return built(side, 6.5, { ...home, ...(n % 2 ? { bars: 0xb9bfbf } : { rail: 0xd9d3c2 }) });
    case 'i': return built(side, 9.6, { ...home, ...(n % 3 ? { bars: 0xb9bfbf } : {}) });
    case 'l': return built(side, 3.5, { wall, frame: 0x6f8a7a, shade: 0x8a5f48 });
  }
}
/** OpenStreetMap's number of each house, how far down the road it stands, and its kind. */
const LEFT = `
  1173189434:19b 1014296522:27c 1014296532:32a 1173189436:36a 1014296533:43b 1014296534:53b 1014296536:63c 1014296535:64b
  1014296537:76t 1014296539:83b 1014296574:92b 1014296576:102b 1014296578:112c 1014296581:121b 1173189427:129c 1173189441:136a 1014296582:142c
  1014296583:150b 1014296586:160c 1014296593:186h 1014296595:206b 1014296596:222i 1014296600:233h 1014296606:258b 1014296604:270h 572518566:288h
  1014119168:302b 1014119169:313b 572518561:324i 572518551:365a 572518550:388i 572518549:403b 572518548:413h 572518547:426b 1014119163:443a
  572518507:462h 572518509:475h 1014119156:494h 572518501:508b 1014119154:517i 572100272:530h 1014119150:550i 1014040052:588b 1454880122:619b
  574338286:672i 1014040059:751b 1014040060:766i 1014040080:781h 562404192:791h 562404191:800i 1014040062:855h 562389003:874b 1014040099:882i
  1014040100:889i 1014040246:904h 1014040247:911a 562389041:924l 1014040245:931h 562389053:949i 562389051:962b 562389050:972h 562388915:995i
  562388913:1009i 1014040129:1021a 562388076:1056c 562388078:1064a 562388080:1066a 562388081:1075b 562388091:1094a 562388089:1094t 562388093:1105c
  562388094:1120b 1014058707:1131a 1014058706:1142b 562388109:1157a 562388110:1170c 562388112:1178c 562388114:1188t 562388113:1188c 562388115:1198b
  562388116:1201a 1014058692:1222c 1014058693:1231a 1014058694:1236c 1014058695:1236b 1014058697:1242a 1173195641:1241b 1014058696:1244a 1014058698:1253b
  1014058699:1267a 1173195640:1276a 1173195639:1282a 562388272:1288a 562388273:1293a 562388277:1299b 1173195638:1304a 562388276:1309a 562388275:1314a
  562388291:1325a 562388290:1331a`;
const RIGHT = `
  1173189431:31a 575452859:43a 1173189432:55b 532877798:67c 1173189433:79a 575452874:88a 532877837:97a 575452875:105b
  1454944515:110a 575452876:115a 532877842:123a 575452880:136b 1013962361:147b 1014232364:175b 575184068:187h 1014232365:198a 1013962359:244b
  575167570:250a 575167571:267h 575167572:276l 575167573:286i 575167574:293l 575167576:306i 575167582:322l 575167583:335i 575167586:354h
  575167587:366i 575167589:378b 575167592:396h 575167593:412l 1173674906:424h 575167595:441i 575167633:486b 575167634:503i 1013962388:515b
  575167629:527i 575167630:536h 575167626:552b 575167627:561a 1013962352:586b 1173189409:599h 1013962353:608b 562389209:618a 562389208:628h
  562389207:636i 1173189408:644h 562389206:654a 562389205:667h 562389203:678c 562389202:689h 562389201:701c 562389200:719h 562389199:738a
  562389198:754h 562389197:783i 562389194:817h 562389193:847l 562389065:886h 562389064:900l 562389061:909b 562389056:947h 562388304:990h
  562388309:1015a 562388311:1039b 562388312:1054t 562388316:1067a 562388317:1082a 562388320:1108b 562388321:1119a 562388322:1131b 562388323:1157a
  562388377:1176b 562388378:1190a 562388379:1199a 562388381:1209c 562388382:1222b 562388385:1235b 562388386:1241b 562388376:1250t 562388389:1259b
  562388391:1271b 562388297:1272c 562388298:1285a 562388393:1294b 562388412:1300b 562388411:1305c 562388394:1309b 562388410:1331b 562388397:1330b
  562388396:1333c 562388398:1350b 562388399:1353b 562388395:1359a 562388402:1361b 562388400:1359a 562388401:1364a 562388405:1375a 562388404:1370b
  562388406:1372a 562388403:1376a 1013970456:1387a 558215167:1397a 558215168:1410a 558215169:1423b 558215171:1451b 558215199:1507b 558215191:1519b
  558215207:1571a`;
const houses = (list: string, flank: Flank): [string, Landmark][] => list.trim().split(/\s+/).map((entry, i) => {
  const [id, rest] = entry.split(':');
  return [`way/${id}`, dwelling(facing(parseInt(rest, 10), flank), rest.slice(-1) as Kind, i * 2 + (flank === N ? 1 : 0), parseInt(rest, 10) < 175)];
});
/** Rooms the map draws inside the long station building, which already has them. */
const inside: Landmark = { height: 1, far: 0x8a5543, build: (kit) => kit.slab(kit.outline, 0, 1, 0x8a5543) };

export const RAIL_ROAD: Record<string, Landmark> = {
  ...Object.fromEntries([...houses(LEFT, N), ...houses(RIGHT, S)]),
  'way/574354489': inside, 'way/574354490': inside, 'way/574354491': inside, 'way/574354492': inside, 'way/562388295': inside, 'way/562388296': inside,
};

// ---- Along the road ----

type Build = Landmark['build'];
interface Thing { id: string; outline: (projection: GeoProjection) => Point2D[]; height: number; far: number; build: Build }
const kerb = (id: string, from: number, to: number, flank: Flank, away: number, deep: number, height: number, far: number, build: (side: Side) => Build): Thing => ({
  id: `rail-road/${id}`, height, far, build: build(facing((from + to) / 2, flank)),
  outline: (projection) => {
    const corners: Spot[] = [[from, flank, away], [to, flank, away], [to, flank, away + deep], [from, flank, away + deep]];
    return (flank === S ? corners : corners.reverse()).map(place(projection));
  },
});
const PAINTS = [[0xc9c1ae, 0x94897a], [0xb5b0a4, 0x8f8a7c], [0xa3563f, 0x8a4636], [0xd2c8a8, 0xa08f68], [0xb9c4b6, 0x7f8f80]];
const WALLED: readonly (readonly [flank: Flank, from: number, to: number])[] = [
  [S, 181, 194], [S, 266, 281], [S, 284, 297], [S, 300, 313], [S, 316, 329], [S, 332, 343], [S, 350, 371], [S, 391, 403], [S, 433, 449], [S, 500, 507], [S, 526, 540],
  [S, 661, 673], [S, 683, 695], [S, 710, 728], [S, 777, 789], [S, 831, 848], [S, 880, 892], [S, 942, 952], [S, 982, 997],
  [N, 180, 193], [N, 219, 236], [N, 285, 299], [N, 488, 499], [N, 517, 539], [N, 544, 556], [N, 664, 682], [N, 764, 771], [N, 776, 793], [N, 923, 932],
];
const walls = WALLED.map(([flank, from, to], i) => {
  const [color, post] = PAINTS[i % PAINTS.length];
  return kerb(`wall-${from}${flank === S ? 's' : 'n'}`, from, to, flank, 6.9, 0.35, 2, color, (side) => wall(side, color, post, color === 0xa3563f ? 'brick' : 'plaster'));
});
const STALLS: readonly (readonly [from: number, to: number, sheets: number[]])[] = [
  [1127, 1135, [0x2f6fb5, 0xb0403a]], [1188, 1194, [0xd8a23a, 0x2f6fb5]], [1291, 1297, [0xb0403a, 0x2f6fb5]],
];
const stalls = STALLS.map(([from, to, sheets]) => kerb(`stalls-${from}`, from, to, S, 6.9, 1.7, 2.6, sheets[0], (side) => stallRow(side, sheets)));

// ---- The station ----

/** Along the rails (towards Khulna) and away from the town, from the middle of the platforms. */
const RAILS: readonly [number, number] = [0.878, 0.479];
const TOWN: Side = [0.479, 0.878];
const beside = (id: string, along: number, off: number, wide: number, deep: number, height: number, far: number, build: Build): Thing => ({
  id: `rail-station/${id}`, height, far, build,
  outline: (projection) => {
    const local = ground(projection);
    const [dx, dz] = RAILS;
    const corner = (u: number, d: number) => local(63.1 + dx * (along + u * wide / 2) - dz * (off + d * deep / 2), 1409.8 + dz * (along + u * wide / 2) + dx * (off + d * deep / 2));
    return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  },
});
/** The island platform: brown posts in two rows under a long blue iron roof, lamps beyond it. */
const platform: Build = (kit) => {
  const front = looking(kit, ...TOWN);
  const L = front.length;
  const [a, b] = [L * 0.2, L * 0.84];
  const at = (u: number, y: number, d: number) => { const p = kit.point(front, u, d); return [p.x, y, p.z]; };
  kit.slab(kit.outline, 0, 0.72, 0xb5aa98);
  for (const d of [-0.35, -4.15]) kit.box(front, 0, L, 0.72, 0.73, d, d + 0.16, 0xd8c23a);
  for (let u = a + 1; u < b; u += 6.5) {
    for (const d of [-1, -3.6]) kit.box(front, u, u + 0.2, 0.7, 4.3, d, d + 0.2, 0x6a3a2c);
    kit.box(front, u, u + 0.14, 4.25, 4.42, -4.4, 0, 0x6a3a2c);
    if (Math.round(u) % 2) kit.box(front, u + 2, u + 4, 0.72, 1.15, -2.5, -2, 0x8f8a7c);
  }
  for (let u = a; u < b - 0.1; u += 8) {
    const v = Math.min(b, u + 8);
    kit.quad([at(u, 4.4, 0.5), at(v, 4.4, 0.5), at(v, 5.3, -2.2), at(u, 5.3, -2.2)], 0x3f7f9a, 'tin');
    kit.quad([at(u, 5.3, -2.2), at(v, 5.3, -2.2), at(v, 4.4, -4.9), at(u, 4.4, -4.9)], 0x3f7f9a, 'tin');
    kit.quad([at(u, 4.38, -4.9), at(v, 4.38, -4.9), at(v, 5.26, -2.2), at(u, 5.26, -2.2)], 0x4a4f52);
    kit.quad([at(u, 5.26, -2.2), at(v, 5.26, -2.2), at(v, 4.38, 0.5), at(u, 4.38, 0.5)], 0x4a4f52);
  }
  for (const d of [0.5, -5]) kit.box(front, a, b, 4.1, 4.75, d, d + 0.08, 0x2f7f9a, 'tin');
  for (const u of [L * 0.03, L * 0.1, L * 0.17, L * 0.88, L * 0.95]) {
    kit.geometry(new THREE.CylinderGeometry(0.05, 0.08, 6.4, 6), kit.frame(front, u, 3.9, -2.2), 0xd3d6d6);
    kit.box(front, u - 0.9, u + 0.9, 7, 7.08, -2.24, -2.16, 0xd3d6d6);
    for (const k of [-0.9, 0.6]) kit.box(front, u + k, u + k + 0.3, 6.94, 7.02, -2.3, -2.1, 0xf0f2ea);
  }
  for (const u of [L * 0.06, L * 0.9]) {
    for (const k of [0, 3.9]) kit.box(front, u + k, u + k + 0.12, 0.7, 2.7, -2.3, -2.18, 0x24282b);
    for (const [face, v, d] of [[front, u, -2.16], [looking(kit, -TOWN[0], -TOWN[1]), L - u - 4, -2.06]] as const) {
      kit.sign(face, v, v + 4, 2, 2.5, d, { title: 'যশোর জংশন', subtitle: 'JASHORE JUNCTION', background: '#f2c21b', color: '#17150f' });
    }
  }
};
/** Lattice tower of a telephone company, thirty-odd metres of it. */
const tower: Build = (kit) => {
  const front = looking(kit, ...TOWN);
  const m = front.length / 2;
  kit.slab(kit.outline, 0, 0.3, 0x9c968a);
  for (let i = 0; i < 9; i++) {
    const [y, w, next] = [0.3 + i * 4, 2.1 - i * 0.19, 2.1 - (i + 1) * 0.19];
    for (const u of [-1, 1]) for (const d of [-1, 1]) kit.box(front, m + u * w - 0.07, m + u * w + 0.07, y, y + 4, -m + d * w - 0.07, -m + d * w + 0.07, 0x8f9698);
    for (const d of [-1, 1]) {
      kit.box(front, m - w, m + w, y + 3.9, y + 4, -m + d * w - 0.05, -m + d * w + 0.05, 0x8f9698);
      const p = (u: number, h: number, by: number) => { const q = kit.point(front, m + u * by, -m + d * by); return [q.x, h, q.z]; };
      for (const u of [-1, 1]) {
        const [s, e] = [p(u, y, w), p(-u, y + 4, next)];
        const strip = [s, e, [e[0], e[1] + 0.12, e[2]], [s[0], s[1] + 0.12, s[2]]];
        kit.quad(strip, 0x8f9698);
        kit.quad([...strip].reverse(), 0x8f9698);
      }
    }
    if (i > 6) for (const u of [-1, 1]) kit.box(front, m + u * (w + 0.35) - 0.2, m + u * (w + 0.35) + 0.2, y + 0.8, y + 2.9, -m - 0.2, -m + 0.2, 0xd9dcdc);
  }
};
/** Walls of an old brick shed whose roof fell in. */
const ruin: Build = (kit) => {
  for (const [n, face] of kit.faces.entries()) {
    const L = face.length;
    kit.box(face, 0, L * 0.45, 0, 3.6 - n * 0.3, -0.4, 0, 0x8a5a48, 'brick');
    kit.box(face, L * 0.45, L * 0.75, 0, 2.5, -0.4, 0, 0x94604c, 'brick');
    if (n % 2) kit.box(face, L * 0.75, L, 0, 1.3, -0.4, 0, 0x8a5a48, 'brick');
    for (let u = 0.9; u + 1 < L * 0.7; u += 2.4) kit.pane(face, u, u + 0.9, 0.5, 2.1, 0.03, 0x24201e, 'plaster');
  }
  kit.slab(kit.outline, 0, 0.35, 0x8f7a6a);
};
const THINGS: readonly Thing[] = [
  ...walls, ...stalls,
  beside('platform', 0, 3.8, 140, 4.4, 1, 0xb5aa98, platform),
  beside('ruin', -63.3, 32, 10, 6, 3, 0x8a5a48, ruin),
  { id: 'rail-station/tower', height: 1, far: 0x8f9698, build: tower, outline: (projection) => {
    const local = ground(projection);
    return [[-2.5, -2.5], [2.5, -2.5], [2.5, 2.5], [-2.5, 2.5]].map(([x, z]) => local(257 + x, 1457 + z));
  } },
];

/** Poles down the right hand, a span apart; each stretch of wire is drawn along with the thing it passes. */
const line = (from: number, to: number): Spot[] => { const spans = Math.round((to - from) / 29); return Array.from({ length: spans + 1 }, (_, i) => [Math.round(from + (to - from) * i / spans), S, 6.5]); };
const LINES: Record<string, readonly Spot[]> = {
  'wall-181s': line(30, 262), 'wall-350s': line(262, 440), 'wall-526s': line(440, 640), 'wall-710s': line(640, 850), 'wall-942s': line(850, 1000), 'stalls-1188': line(1000, 1300),
};

export function railRoadExtras(projection: GeoProjection): { id: string; landmark: Landmark; outline: Point2D[] }[] {
  const spot = place(projection);
  const standing = new Set<string>();
  return THINGS.map(({ id, outline, height, far, build }) => {
    const poles = LINES[id.slice('rail-road/'.length)] ?? [];
    const there = poles.flatMap((pole, n) => (standing.has(String(pole)) ? [n] : []));
    for (const pole of poles) standing.add(String(pole));
    return { id, outline: outline(projection), landmark: { height, far, build: (kit: LandmarkKit) => {
      build(kit);
      if (poles.length) hangWires(kit, poles.map(spot), poles.slice(1).map((_, n) => [n, n + 1] as const), there);
    } } };
  });
}

/** Trees over the garden walls and between the houses, which is what this road is known by. */
const TREES: readonly (readonly [at: number, flank: Flank, away: number, kind: TreeKind, size: number])[] = [
  [201, S, 7.9, 'mango', 0.80], [221, S, 7.9, 'mango', 0.94], [283, S, 8.4, 'neem', 1.08], [297, S, 9, 'coconut', 0.87], [311, S, 9, 'rain', 1.01], [325, S, 9, 'mango', 0.80],
  [339, S, 9, 'mango', 0.94], [353, S, 9, 'neem', 1.08], [367, S, 9, 'coconut', 0.87], [395, S, 9, 'rain', 1.01], [409, S, 7.9, 'mango', 0.80], [423, S, 7.9, 'mango', 0.94],
  [437, S, 8.4, 'neem', 1.08], [465, S, 7.9, 'coconut', 0.87], [479, S, 7.9, 'rain', 1.01], [507, S, 8.4, 'mango', 0.80], [521, S, 7.9, 'mango', 0.94], [557, S, 7.9, 'neem', 1.08],
  [593, S, 7.9, 'coconut', 0.87], [645, S, 7.9, 'rain', 1.01], [681, S, 7.9, 'mango', 0.80], [727, S, 9, 'mango', 0.94], [769, S, 7.9, 'neem', 1.08], [789, S, 10, 'coconut', 0.87],
  [823, S, 7.9, 'rain', 1.01], [851, S, 7.9, 'mango', 0.80], [873, S, 7.9, 'mango', 0.94], [917, S, 7.9, 'neem', 1.08], [945, S, 9, 'coconut', 0.87], [973, S, 7.9, 'rain', 1.01],
  [191, N, 9, 'mango', 0.80], [237, N, 7.9, 'mango', 0.94], [251, N, 7.9, 'neem', 1.08], [291, N, 10, 'coconut', 0.87], [329, N, 7.9, 'rain', 1.01], [343, N, 7.9, 'mango', 0.80],
  [395, N, 11, 'mango', 0.94], [433, N, 7.9, 'neem', 1.08], [481, N, 7.9, 'coconut', 0.87], [497, N, 11, 'rain', 1.01], [525, N, 9, 'mango', 0.80], [539, N, 9, 'mango', 0.94],
  [567, N, 7.9, 'neem', 1.08], [639, N, 7.9, 'coconut', 0.87], [697, N, 7.9, 'rain', 1.01], [725, N, 7.9, 'mango', 0.80], [769, N, 7.9, 'mango', 0.94], [783, N, 7.9, 'neem', 1.08],
  [811, N, 7.9, 'coconut', 0.87], [839, N, 7.9, 'rain', 1.01], [899, N, 7.9, 'mango', 0.80], [927, N, 8.4, 'mango', 0.94], [955, N, 7.9, 'neem', 1.08],
];
export function railRoadTrees(projection: GeoProjection): (Point2D & { kind: TreeKind; size: number })[] {
  const [spot, local] = [place(projection), ground(projection)];
  return [
    ...TREES.map(([at, flank, away, kind, size]) => ({ ...spot([at, flank, away]), kind, size })),
    { ...local(-16, 1409), kind: 'mango', size: 1.25 }, { ...local(12, 1427), kind: 'neem', size: 0.9 }, { ...local(20, 1431), kind: 'neem', size: 0.85 },
  ];
}
/** The trees above are all there are along this road. */
export function railRoadPaving(projection: GeoProjection): (x: number, z: number) => boolean {
  const spot = place(projection);
  const points = Array.from({ length: 156 }, (_, i) => spot([12 + i * 10, 1, 0]));
  const [left, right] = [Math.min(...points.map((p) => p.x)) - 13, Math.max(...points.map((p) => p.x)) + 13];
  const [top, bottom] = [Math.min(...points.map((p) => p.z)) - 13, Math.max(...points.map((p) => p.z)) + 13];
  return (x, z) => x > left && x < right && z > top && z < bottom && points.some((p) => Math.hypot(p.x - x, p.z - z) < 12);
}
