import * as THREE from 'three';
import type { GeoProjection, Point2D } from './projection';
import type { TreeKind } from './foliage';
import type { Landmark } from './landmarks';
import type { LandmarkKit } from './landmarkKit';
import { hangWires, looking } from './daratana';
import type { Side } from './jailRoadEast';
import { tower, unfinished, wall } from './palbariRoad';
import { dwelling, type Kind } from './railRoad';
import { billboard, built, OPEN, row, SHOW, sign, type Extra, type Look } from './rnRoad';

/**
 * The bypass from Monihar over the Bhairab to New Market and on to Palbari, 4.3 km. Ground plans come from OpenStreetMap;
 * storeys, colours and signs were read off street photographs on Mapillary by Shafayat_808 (4, 5 and 27 April 2026),
 * CC BY-SA 4.0. Nothing of the photographs themselves is used. They show the road from 430 m to 1800 m, the New Market
 * crossing, and from 2450 m to Palbari, there through a rainy windscreen. The rest, and every house listed below by
 * kind only, is a guess in the manner of what stands beside it.
 */
/** The middle of the (western, then southern) carriageway, by distance from Monihar, in metres from Daratana. */
const ROAD: readonly (readonly [at: number, x: number, z: number])[] = [
  [0.0, 1397.4, 554.1], [58.3, 1397.7, 495.8], [223.2, 1385.5, 331.4], [303.9, 1390.2, 250.8], [318.0, 1391, 236.7], [357.2, 1393.3, 197.6], [410.9, 1395.2, 143.9],
  [519.7, 1401.3, 35.3], [548.1, 1400.1, 6.9], [557.5, 1399.7, -2.5], [585.8, 1394.2, -30.2], [621.2, 1381.4, -63.2], [685.0, 1354.6, -121.2], [788.4, 1309.4, -214.2],
  [829.4, 1293.3, -251.8], [860.5, 1283.6, -281.4], [890.1, 1277.2, -310.3], [918.8, 1272.2, -338.6], [969.0, 1268, -388.6], [994.1, 1260.6, -412.6], [1018.6, 1253.5, -436],
  [1060.3, 1236.3, -474], [1094.1, 1223.2, -505.2], [1165.0, 1198.7, -571.7], [1227.7, 1182.6, -632.3], [1397.0, 1132.7, -794.1], [1419.6, 1121.8, -813.9], [1468.6, 1109.4, -861.3],
  [1538.4, 1091.7, -928.8], [1591.9, 1078.1, -980.5], [1712.1, 1045, -1096.1], [1763.4, 1027.4, -1144.3], [1770.8, 1022.9, -1150.2], [1778.7, 1016.1, -1154.2], [1794.1, 1001.3, -1158.4],
  [1959.9, 835.5, -1161.5], [2113.1, 682.4, -1164.5], [2200.6, 594.9, -1165.4], [2310.2, 485.4, -1170.8], [2328.6, 467.1, -1168.6], [2400.2, 396.2, -1158.6], [2430.6, 366.2, -1153.8],
  [2554.8, 243.8, -1132.7], [2601.0, 198.4, -1124.3], [2732.8, 69.3, -1097.9], [2795.6, 7.9, -1084.7], [2812.1, -8.2, -1081], [2836.8, -32.5, -1076.6], [2845.2, -40.8, -1075],
  [2876.1, -70.1, -1065.4], [2902.8, -95.8, -1058.1], [2944.4, -136.2, -1048.1], [2972.1, -163.4, -1043.2], [2994.4, -185.5, -1040.1], [3040.2, -231.3, -1038], [3055.1, -246.2, -1037.7],
  [3075.6, -266.6, -1039.1], [3098.7, -289.6, -1041.3], [3113.9, -304.8, -1042.8], [3157.5, -347.8, -1050], [3185.6, -375.3, -1055.5], [3210.9, -399.7, -1062.4], [3256.3, -441.4, -1080.2],
  [3275.7, -459, -1088.3], [3306.8, -487.3, -1101.2], [3347.2, -524.1, -1118], [3399.7, -571.8, -1139.8], [3413.8, -584.6, -1145.7], [3418.7, -589.1, -1147.8], [3430.4, -599.7, -1152.6],
  [3451.2, -619, -1160.6], [3510.4, -673.8, -1182.9], [3571.3, -730.2, -1205.9], [3576.2, -734.7, -1207.7], [3608.7, -765.3, -1218.8], [3709.3, -859.5, -1254], [3782.4, -929.6, -1274.9],
  [3836.3, -980.7, -1292.1], [3842.1, -986.2, -1293.9], [3852.2, -995.7, -1297.1], [3921.9, -1061.8, -1319.2], [4008.6, -1143.5, -1348.3], [4087.0, -1216, -1378.3], [4251.7, -1368.8, -1439.7],
  [4333.6, -1443.2, -1474],
];
/** 1 on the right hand going to Palbari (east, then north), -1 on the left. */
type Flank = 1 | -1;
type Spot = readonly [at: number, flank: Flank, away: number];
const [R, L] = [1, -1] as const;
const stretch = (at: number) => {
  const i = Math.max(1, ROAD.findIndex(([s]) => s >= at));
  const [[s0, x0, z0], [s1, x1, z1]] = [ROAD[i - 1], ROAD[i]];
  return { x0, z0, t: at - s0, dx: (x1 - x0) / (s1 - s0), dz: (z1 - z0) / (s1 - s0) };
};
const place = (projection: GeoProjection) => {
  const origin = projection.project(23.1665, 89.2085);
  return ([at, flank, away]: Spot): Point2D => {
    const { x0, z0, t, dx, dz } = stretch(at);
    return { x: origin.x + x0 + dx * t - dz * flank * away, z: origin.z + z0 + dz * t + dx * flank * away };
  };
};
const facing = (at: number, flank: Flank): Side => { const { dx, dz } = stretch(at); return [dz * flank, dx * flank]; };
const made = (flank: Flank) => (at: number, top: number, look: Look, more?: Extra): Landmark => built(facing(at, flank), top, look, more);
const [right, left] = [made(R), made(L)];
const high = (flank: Flank) => (at: number, top: number, paint: number, glass: number): Landmark => ({ height: top + 0.9, far: paint, build: tower(facing(at, flank), top, paint, glass) });
const bare = (flank: Flank, at: number, top: number, sheet = false): Landmark => ({ height: top + 3, far: 0x9a7a66, build: unfinished(top, facing(at, flank), sheet) });
const hut = (flank: Flank, at: number, paint: number, shops: number[], awning?: number, boards: Look['boards'] = []) => made(flank)(at, 3.4, { wall: paint, shops, awning, boards });

const [RED, WHITE, BLUE, GREEN, YELLOW, DARK, TEAL] = [0xb8262b, 0xe3e2dc, 0x2a5f9a, 0x1f8a5c, 0xd8c23a, 0x24282b, 0x2f8a86];

// ---- Houses of their own kind ----

/** The mosque going up beyond the bridge road: bare concrete storeys of pointed openings, brick between them. */
const mosque: Landmark = { height: 13.4, far: 0x9a9388, build: (kit) => {
  const side = facing(595, L);
  kit.slab(kit.outline, 0, 12.8, 0xa39c90, 'plaster', false);
  for (const face of kit.faces) {
    if (face.length < 3 || face.nx * side[0] - face.nz * side[1] < -0.5) continue;
    const count = Math.max(1, Math.round(face.length / 3.6));
    for (let y = 0.2, floor = 0; floor < 4; y += 3.2, floor++) {
      kit.box(face, 0, face.length, y + 2.85, y + 3.1, 0, 0.35, 0x8d877c);
      for (let i = 0; i < count; i++) {
        const u = face.length * (i + 0.5) / count;
        if (floor && (i + floor) % 4 === 1) { kit.pane(face, u - 1.1, u + 1.1, y + 0.2, y + 2.7, 0.03, 0x94503f, 'brick'); continue; }
        const arch = new THREE.Shape();
        arch.moveTo(u - 1, y + 0.1); arch.lineTo(u + 1, y + 0.1); arch.lineTo(u + 1, y + 1.5);
        arch.quadraticCurveTo(u + 0.8, y + 2.3, u, y + 2.65); arch.quadraticCurveTo(u - 0.8, y + 2.3, u - 1, y + 1.5); arch.closePath();
        kit.plate(face, arch, 0.03, 0.03, 0x1f1d1b);
      }
    }
    for (let i = 0; i <= count; i++) { const u = Math.min(face.length - 0.3, face.length * i / count); kit.box(face, u, u + 0.3, 0, 14.4, -0.05, 0.3, 0x9c968a); }
  }
} };
/** The white-walled gate of a temple, green boards above, red finials. */
const temple: Landmark = { height: 4.4, far: 0xd9d6cc, build: (kit) => {
  const front = looking(kit, ...facing(1013, L));
  const W = front.length;
  kit.slab(kit.outline, 0, 3, 0xd9d6cc);
  kit.box(front, 0, W, 2.9, 4.1, -0.2, 0.25, 0x2f5f4a);
  kit.pane(front, W * 0.25, W * 0.75, 0, 2.5, 0.05, 0x7a2f2c, 'plaster');
  kit.box(front, 0, W, 0.5, 0.8, 0, 0.08, RED);
  for (const u of [0.25, W / 2, W - 0.25]) for (const [y, r] of [[4.3, 0.28], [4.75, 0.22], [5.1, 0.14]]) kit.geometry(new THREE.SphereGeometry(r, 7, 5), kit.frame(front, u, y, 0), 0xa32a34);
} };
/** Jashore Polytechnic: three grey-blue storeys in bays, a white pier, and the dark red frame of the entrance. */
const polytechnic = built([0, 1], 10, { wall: 0x8fa3b5, front: 'ribbon', bands: 0x4f86a8, glass: 0x33474f, frame: 0xc3ced3, strips: [[0.08, 0.12, 0xe3e2dc], [0.3, 0.33, 0xe3e2dc], [0.52, 0.58, 0x8a2f2c], [0.8, 0.84, 0xe3e2dc]] }, (kit, front) => {
  const [a, b] = [front.length * 0.6, front.length * 0.76];
  for (const u of [a, b - 1]) kit.box(front, u, u + 1, 0, 11.6, 0, 1.6, 0x8a2f2c);
  kit.box(front, a, b, 10.6, 11.8, 0, 1.6, 0x8a2f2c);
});
const balusters: Extra = (kit, front) => { for (let y = 3.4; y < 12; y += 3.1) for (let u = 0.3; u + 0.3 < front.length; u += 0.8) kit.pane(front, u, u + 0.28, y + 0.12, y + 0.7, 0.97, 0x8d9294, 'plaster'); };
/** An advertisement as high as the side of the house. */
const poster = (from: number, to: number, y0: number, y1: number, fill: number): Extra => (kit, front) => {
  kit.box(front, front.length * from, front.length * to, y0, y1, 0.05, 0.2, fill);
  kit.pane(front, front.length * (from + 0.06), front.length * (to - 0.06), y0 + 0.5, y0 + (y1 - y0) * 0.45, 0.23, 0xd8a86a, 'plaster');
};

/** OpenStreetMap's number of each further house, how far along the road it stands, and its kind. */
const RIGHT = `
  579106295:73c 1015038291:132b 1013752955:149c 579106304:181b 579106305:190b 579106306:201t 579106309:228b 579106311:237b 579106328:248b 579106329:258a
  579106330:263c 579106332:285a 578090866:338a 578090870:351a 578090872:364b 578091216:375a 578091218:386a 578090874:415c 578090875:429a 1013709377:486l
  1013800056:496a 578090880:509h 578090883:510l 578090885:520a 1013516860:547a 581440101:552h 581440100:558a 1013516862:563h 581440099:565l 581440098:576a
  581440097:587h 581440095:599a 581440094:617h 581440093:623a 581440092:628l 581440090:635a 581440086:657b 654443108:811a 654443121:864b 654442305:911h
  654442303:927a 1205274928:934b 616579388:944a 616579390:960a 614638422:1109a 614638421:1114l 1173363336:1313a 571992835:1350l 571992941:1436b 571992959:1546a
  571992961:1578b 1173363819:1603b 1567612775:1645a 561487929:1781a 561487938:1800b 1013574571:1813b 561487942:1833a 561487939:1845a 561487940:1854h 561476486:1879b
  561427122:2045b 561427125:2064a 561427126:2083b 561427139:2135a 561427137:2159b 561427138:2164a 561427136:2173h 561427134:2183t 1006916900:2188c 1013459587:2242a
  561156595:2263b 561156594:2282a 561156593:2304c 561156596:2306b 561156591:2320a 1012174453:2345a 561156586:2347a 561156588:2361a 1012174452:2361a 561156589:2371c
  1012174451:2380b 1012174457:2389a 561160773:2404c 1013481240:2406c 561160786:2416a 561160787:2430b 561160785:2441a 1012168288:2452a 1013459591:2472a 561160783:2487c
  561160782:2506a 1012168289:2537a 1013481237:2549b 1013481236:2551c 561427319:2592c 561427304:2629b 561427305:2647a 1013481256:2653c 1013481255:2663c
  561427306:2677a 561427308:2690b 561427307:2691c 561427303:2703h 1013481259:2718a 561427309:2730a 1013481324:2758a 573547999:2805b 573547978:2830a 573547984:2844a
  1013481364:2867a 1013481363:2875a 573907269:2891a 1013481365:2913a 573547956:2954a 573547959:2964a 573547962:2973l 573547951:2984l 573547911:3165h 573556493:3248h
  1173387468:3259i 573556486:3290l 573556484:3299b 573556485:3303l 573547893:3413a 1119637700:3512b 1119637694:3534c 573570068:3548b 1119637692:3563b
  573487781:3585l 573487778:3597h 573943517:3631b 573487825:3639i 1173388280:3721a 1173388281:3744a 573487831:3753b 573488375:3852b 573488408:3965l 573488410:3968a
  573488422:3991h 573453981:4050h 573453988:4059l 573453993:4063b 573454989:4311t 573454993:4326c`;
const LEFT = `
  578034310:67c 532902089:96c 578034298:168c 578034301:177a 578034303:181b 578034300:185a 578034304:203t 578034305:218c 578034306:226b 578034307:236a
  578034309:252a 578024462:269a 578024463:280c 578024465:288c 578024471:297b 578006604:311t 1015038293:324t 578024473:341b 578024477:380c 578024510:420t
  578024512:448b 578024480:463b 578024489:487l 1013800054:510a 1013800055:532l 1013800053:533l 1205274934:543b 1013800052:546a 1013799979:641b 575456090:837h
  575452739:983i 575452742:1006h 1117720089:1023b 575452744:1028a 575452745:1034c 1012211495:1339a 571971121:1386a 1012211496:1408a 1012211402:1436a 1012211404:1445a
  1012211405:1453a 1012211403:1462l 1012223362:1502a 1012223365:1603a 571971093:1816a 1012211332:1820a 1012211333:1824a 1012211337:1829h 1012211334:1833b 1012211335:1839c
  1012211336:1844b 571971094:1850a 1012211338:1864a 1012211339:1881l 566995027:2192c 1012211366:2192b 1013150036:2252c 1013150030:2258a 1013150035:2259c 564061801:2270a
  1013150031:2271a 564061812:2293b 564061813:2313a 1454821540:2395c 533294976:2418a 1013481242:2452c 561490002:2473b 1013186337:2483b 1012223393:2514a 1012223382:2530b
  561490005:2542b 561490010:2561a 561490007:2588a 1012223380:2600a 1013186134:2607c 561490016:2630a 567055184:2651b 567055185:2666b 567055186:2678a 561490024:2692c
  561490026:2707a 1013150063:2747a 1013150064:2748a 1013150065:2758b 573556475:2768c 1013150066:2768h 1013150068:2777a 1013150067:2778a 1013150072:2787a 573556474:2793a
  1013150074:2798a 1013186138:2808a 1013150071:2818b 1013150070:2821a 1013150069:2823a 1013209424:2970a 573942509:3060a 573942510:3071a 573942522:3226h 573942523:3243l
  573942629:3269l 1013606714:3383b 573943527:3435b 573868866:3474c 573868864:3504a 573868863:3513a 573868853:3524a 1013603700:3563l 573869279:3593i 573869281:3602i
  573869298:3658h 573906691:3670b 1013603638:3703a 573907240:3722l 1013603595:3734b 1013603596:3743l 1013603597:3755l 1013603598:3765h 573907267:3788l 573907266:3795l
  573907265:3806h 1013569841:3847h 573569661:3853h 1013569842:3855l 1013569844:3859a 1013569843:3864l 1013569833:3875l 1013569831:3886i 1013569811:3918b
  1013569810:3929i 1013569805:3944a 1013569795:3982h 573454373:4005i 1013561786:4024l 1013611843:4031l 573454861:4131b 1013561723:4192i
  1013611842:4203t 1013553067:4212c 1013561794:4223b 1013553070:4228c 1013561800:4232a 1013561801:4234a 1013561799:4237a`;
const houses = (list: string, flank: Flank): [string, Landmark][] => list.trim().split(/\s+/).map((entry, i) => {
  const [id, rest] = entry.split(':');
  return [`way/${id}`, dwelling(facing(parseInt(rest, 10), flank), rest.slice(-1) as Kind, i * 2 + (flank === L ? 1 : 0))];
});

export const NEW_MARKET_ROAD: Record<string, Landmark> = {
  ...Object.fromEntries([...houses(RIGHT, R), ...houses(LEFT, L)]),
  // ---- Monihar to the bridge, right hand ----
  'way/269764192': high(R)(461, 22, 0xd9d9d3, 0x4a5a60),
  'way/654443077': right(674, 9.6, { wall: 0xc9ccca, frame: 0x59666c, bands: 0xa8443a, every: 2.6 }),
  'way/654443076': right(688, 6.5, { wall: 0xd8b8a8, rail: 0xc9b38a, frame: 0xb08a3a, shops: [0x7a6a58, OPEN], awning: 0x857f74 }, billboard(0x8a2f2c, 6.5)),
  'way/1013516854': right(731, 9.6, { wall: 0xd3a8a4, rail: 0xd9c9b5, shops: [OPEN, 0x5a666a, OPEN], awning: 0x6b6f70, boards: row([WHITE, BLUE]) }),
  'way/1013516846': right(780, 6.5, { wall: 0xa8a49c, bars: 0x8f8a80, strips: [[0, 0.45, 0xa83a86]], shade: 0x857d6d }),
  // ---- and left hand ----
  'way/578024491': high(L)(479, 31, 0xa9aeb0, 0x3a4a55),
  'way/577934107': left(500, 12.8, { wall: 0xd6c9a0, frame: 0x8f7a5a, shade: 0xb5a47a, shops: [OPEN, 0x5a666a] }),
  'way/1013800048': left(524, 9.6, { wall: 0xdfe0dc, front: 'ribbon', rail: 0xe3e4e0, glass: 0x33474f }),
  'way/575456015': bare(L, 571, 9.5),
  'way/438489163': mosque,
  'way/575456005': left(632, 9.6, { wall: 0x94604c, glass: 0x2f6f9f, every: 4, frame: 0x9c988e, bands: 0x9c988e }),
  'way/1013799980': high(L)(696, 32, 0xb9bab4, 0x3f9a66),
  'way/575455949': high(L)(740, 22, 0xa8443a, 0x3a3230),
  'way/575455948': high(L)(740, 22, 0xd3d3cc, 0x4a4a46),
  'way/575456034': bare(L, 755, 6.4),
  'way/575456088': left(819, 6.5, { wall: 0xd9dad4, frame: 0x3f5f5a, shops: [0x6b5a44, OPEN, 0x6b5a44], awning: 0x6b6258 }),
  'way/1013799936': left(854, 12.8, { wall: 0x8a5f4c, rail: 0x8fa3b5, strips: [[0.72, 1, 0xdfe0dc]], frame: 0xd9dcdc }),
  'way/575456107': high(L)(879, 16.4, 0xadb0ae, 0x4a3a34),
  'way/575456109': left(894, 9.6, { wall: 0xcdb39a, bars: 0x59666c, bands: 0xe3d6c3, shops: [OPEN, 0x33383a], boards: row([TEAL, WHITE, TEAL], 4, 0.8) }),
  'way/575456113': left(953, 12.8, { wall: 0xcfc39a, bars: 0x5a4a3a, bands: 0xb5a87e, shops: [OPEN, SHOW, 0x7a3a30], boards: row([WHITE, WHITE, TEAL, RED], 3, 1.2) }),
  'way/575452741': left(998, 9.6, { wall: 0x9a6a54, rail: 0x7f9a6a, shade: 0x2f6fa5, shops: [OPEN, 0x4a4238, OPEN], awning: 0x6b6258, boards: [{ from: 0.1, to: 0.9, y: 3.1, high: 1, fill: 0xc9478a }] }),
  'way/1117720088': temple,
  'way/575452746': left(1042, 9.6, { wall: 0xdcdcd6, frame: 0xa8443a, rail: 0xd3d3cc }),
  'way/1119280042': left(1059, 12.8, { wall: 0xdfe0dc, bands: 0xe3b72a, glass: 0x2f5f86, strips: [[0, 0.06, 0xe3b72a], [0.94, 1, 0xe3b72a]] }),
  // ---- From the bridge to the bend ----
  'way/571971115': hut(L, 1282, 0x6fb5b0, [0x2f8a86, OPEN, 0x2f8a86]),
  'way/1012211479': hut(L, 1284, 0x6fb5b0, [0x2f8a86, OPEN], 0x6b6f70),
  'way/571971116': left(1295, 9.6, { wall: 0x8f9aa3, glass: 0x2f5f9a, frame: 0xd9dcdc, bands: 0x2f5f9a, shops: [SHOW, OPEN], boards: [sign('ROZA FURNITURE', 0xe3e2dc, '#1f4f9a')] }),
  'way/571971112': bare(L, 1359, 9.5),
  'way/571992834': right(1361, 6.5, { wall: 0x3fc2b5, glass: 0x1f3f86, frame: 0xd99aa8, shade: 0xd9a8b0, shops: [0xa8332c, OPEN] }),
  'way/1012694735': high(R)(1383, 25.5, 0xd3ccb8, 0x3f86b5),
  'way/571992814': right(1396, 6.5, { wall: 0xd9dad4, glass: 0x33383a, shops: [OPEN, OPEN], awning: 0x2f7a5c, boards: row([RED, RED]) }),
  'way/571992815': hut(R, 1400, 0xcfc6b0, [OPEN, 0x5a666a], 0x6b6f70, [sign('রূপসী বাংলা', 0xe8d23a, '#a3262b')]),
  'way/571992947': right(1457, 9.6, { wall: 0xe3e4e0, frame: 0x7a4a2c, glass: 0x4a3a30, shade: 0xc9ccca, boards: [sign('অটো ক্রপ কেয়ার লিঃ', 0x3fa8c9, '#ffffff', 0.06, 0.94, 1.1, 1.2)] }),
  'way/1013921024': right(1492, 9.6, { wall: 0xcdbd98, shade: 0xa3946f }),
  'way/571992957': right(1523, 9.6, { wall: 0xdfe0dc, glass: 0xc2703a, frame: 0xb5b2a6, bands: 0xc9ccca, shade: 0xc9ccca }),
  'way/572013154': hut(R, 1669, 0x4a4d4e, [0x33383a, OPEN, OPEN], 0x3a3d3f, [{ ...sign('PARVES BIKE ZONE', 0x17191a, '#f08a2a'), y: 3.3, high: 1.4 }]),
  'way/572013159': hut(R, 1714, 0x8a7a66, [OPEN, OPEN], 0x5f5a52, row([BLUE, WHITE])),
  'way/572013160': right(1728, 9.6, { wall: 0xb5aa98, bars: 0x8f8a80, shops: [OPEN, OPEN, 0x7a3a30], awning: 0x5f5a52, boards: row([TEAL, WHITE, DARK]) }),
  'way/1013574573': right(1794, 9.6, { wall: 0xa9a59a, glass: 0x2f62c8, frame: 0xd9dcdc, bars: 0xc9cdcd, strips: [[0, 0.3, 0x94604c]], shops: [OPEN] }),
  'way/569956053': polytechnic,
  // ---- New Market crossing ----
  'way/564061799': hut(L, 2220, 0x6b7a78, [OPEN, 0x7a3a30, 0x2f5f6b], 0x5f5a52, [sign('সাইদ ফার্মেসী', 0x2f86c8), ...row([RED], 4.05, 0.7)]),
  'way/564061798': left(2231, 6.5, { wall: 0x8fc2c9, glass: 0x2f5f5a, frame: 0xdfe5e8, shade: 0x6fa8b0 }),
  'way/564061800': hut(L, 2231, 0x8f9a98, [OPEN, 0x5a666a], 0x6b6258, [{ ...sign('ফার্মেসী', 0x2f86c8), high: 1.1 }]),
  'way/564061802': left(2280, 9.6, { wall: 0xd9dad4, front: 'ribbon', bands: 0xb9bab4, shops: [OPEN, SHOW], boards: row([BLUE, YELLOW, RED]) }),
  // ---- On to Palbari ----
  'way/561490003': left(2504, 12.8, { wall: 0xdfe3e5, front: 'ribbon', strips: [[0.8, 1, 0x3f72b0]], shops: [SHOW, OPEN], boards: row([BLUE, RED]) }),
  'way/561427318': right(2575, 9.6, { wall: 0x93a5b3, frame: 0xd9dcdc, cap: 0xb8392f, shade: 0xb5c3cb }),
  'way/561490020': left(2639, 6.5, { wall: 0xd9dfe3, strips: [[0, 0.5, 0x3f9ad0]], shade: 0x3f9ad0, shops: [0x5a666a, OPEN] }),
  'way/1013481323': right(2738, 9.6, { wall: 0x9aa09f, rail: 0xa8443a, shade: 0x7f8584, shops: [OPEN, 0x7a3a30], boards: row([RED, RED]) }),
  'way/573547996': right(2782, 6.5, { wall: 0x4fb5b0, rail: 0x3fa09c, shops: [SHOW, OPEN], boards: row([RED, WHITE, RED], 3, 1.6) }),
  'way/573547981': bare(R, 2838, 6.4),
  'way/573942492': hut(L, 2987, 0x2f6f9f, [0x2f5f86, 0x2f5f86], 0x2f6fb5),
  'way/573942515': bare(L, 3134, 9.5),
  'way/573942520': left(3197, 9.6, { wall: 0xa9aeb0, rail: 0xb9bebf, shade: 0x8f9494 }),
  'way/573556492': right(3235, 12.8, { wall: 0x7fa3ad, rail: 0x8fb3bd, glass: 0x33474f, strips: [[0.4, 0.55, 0xa86a5a]] }),
  'way/1173387469': bare(R, 3338, 18.8),
  'way/573868868': left(3460, 12.8, { wall: 0xdfe0dc, rail: 0xe6e7e3, shops: [OPEN, 0x2f6f5c], awning: 0x6b6258, boards: row([GREEN]) }, balusters),
  'way/573868854': left(3534, 12.8, { wall: 0x3fb5a5, bands: 0xb8392f, glass: 0x2f5f5a, rail: 0x3fa89a }),
  'way/1119637697': right(3523, 6.5, { wall: 0xadb0ae, strips: [[0, 0.3, 0xb5452f]], bars: 0xe3e4e0, shops: [OPEN, 0x5a666a], boards: row([WHITE, TEAL]) }),
  'way/573943513': right(3597, 6.5, { wall: 0x3fb5b0, rail: 0x6fc9c5 }),
  'way/573943515': right(3621, 12.8, { wall: 0x7fbfe0, rail: 0x8fc9e6, frame: 0x3f6f9a, glass: 0x5a5f5a, shade: 0x5f9fc5 }),
  'way/573907259': left(3777, 12.8, { wall: 0x2f6f66, bands: 0x24584f, rail: 0x8a5a54, strips: [[0.3, 0.7, 0x8a5a54]] }),
  'way/573488368': bare(R, 3900, 25),
  'way/573488412': right(3978, 12.8, { wall: 0xa8543a, rail: 0xe3e4e0, bands: 0xe3e4e0, glass: 0x33474f, every: 3.6 }),
  'way/573454383': left(4047, 6.5, { wall: 0x5f9fc5, rail: 0x7fb5d5, shops: [0x5a666a, OPEN] }),
  'way/573453961': right(4105, 6.5, { wall: 0xe09a4a, bands: 0x3f9ad0, frame: 0xdfe5e8, strips: [[0, 0.12, 0x3f9ad0], [0.5, 0.62, 0x3f9ad0]] }),
  'way/573453958': right(4151, 12.8, { wall: 0x5fa8d5, rail: 0xe09a5a, bands: 0xe0824a }),
  'way/573454863': left(4147, 9.6, { wall: 0xb5babc, shade: 0x8f9494, shops: [0x5a666a, OPEN], awning: 0x6b6f70 }),
  'way/1173389902': right(4202, 16, { wall: 0xa9aaa5, every: 4, glass: 0x24201e, shops: [OPEN], awning: 0x2f6fb5, boards: row([RED]) }),
  'way/573454967': right(4221, 9.6, { wall: 0xdfe0dc, shops: [OPEN, 0x33383a], awning: 0x33383a }, poster(0.5, 0.95, 4, 10.2, 0xc2332c)),
  'way/573454976': right(4248, 12.8, { wall: 0xdfe3e8, front: 'ribbon', glass: 0x3f62a8, strips: [[0.85, 1, 0xd98a7a]], shops: [SHOW] }, billboard(0x6b5a7a, 12.8)),
  'way/573454912': left(4246, 9.6, { wall: 0xdfe3e3, front: 'ribbon', glass: 0x4f7a80, shops: [0x2f5f86, OPEN], boards: row([BLUE]) }),
  'way/573454982': right(4290, 15.8, { wall: 0x7fa06a, rail: 0xe6e7e3, bands: 0x6b8a58, shops: [OPEN, SHOW, OPEN], boards: [...row([0xd8c27a], 5, 1), ...row([GREEN, GREEN], 3, 1)] }, balusters),
  'way/573454985': right(4299, 15.8, { wall: 0x6f9fc5, rail: 0x8fb5d5, glass: 0x33474f, shops: [OPEN], boards: row([WHITE]) }),
};

// ---- Along the road ----

type Build = Landmark['build'];
interface Thing { id: string; outline: (projection: GeoProjection) => Point2D[]; height: number; far: number; build: Build }
const kerb = (id: string, from: number, to: number, flank: Flank, away: number, deep: number, height: number, far: number, build: (side: Side) => Build): Thing => ({
  id: `new-market/${id}`, height, far, build: build(facing((from + to) / 2, flank)),
  outline: (projection) => {
    const corners: Spot[] = [[from, flank, away], [to, flank, away], [to, flank, away + deep], [from, flank, away + deep]];
    return (flank === R ? corners : corners.reverse()).map(place(projection));
  },
});
const PAINTS = [[0xc9c1ae, 0x94897a], [0xa3563f, 0x8a4636], [0xb5b0a4, 0x8f8a7c], [0xa3563f, 0x8f4a3a]];
const WALLED: readonly (readonly [flank: Flank, from: number, to: number])[] = [
  [R, 319, 333], [R, 699, 724], [R, 816, 847], [R, 871, 907], [R, 1018, 1048], [R, 1119, 1149], [R, 1267, 1277], [R, 1292, 1302], [R, 1501, 1512],
  [R, 1860, 1870], [R, 1899, 1929], [R, 2091, 2100], [R, 2762, 2775], [R, 3101, 3131], [R, 3174, 3204], [R, 3311, 3334], [R, 3353, 3383], [R, 3431, 3462],
  [R, 3794, 3824], [R, 3907, 3918], [R, 3929, 3960], [R, 4028, 4043], [R, 4117, 4142], [R, 4230, 4239], [R, 4256, 4269], [L, 128, 150], [L, 403, 416],
  [L, 608, 624], [L, 647, 679], [L, 734, 764], [L, 935, 945], [L, 1104, 1134], [L, 1302, 1330], [L, 1611, 1628], [L, 1641, 1671], [L, 1717, 1747],
  [L, 1885, 1915], [L, 1965, 1995], [L, 2055, 2085], [L, 2149, 2185], [L, 2339, 2369], [L, 3075, 3096], [L, 3107, 3126], [L, 3170, 3187],
  [L, 3204, 3219], [L, 3281, 3311], [L, 3482, 3499], [L, 3607, 3637], [L, 3892, 3912], [L, 4011, 4021], 
];
const walls = WALLED.map(([flank, from, to], i) => {
  const [color, post] = PAINTS[i % PAINTS.length];
  return kerb(`wall-${from}${flank === R ? 'r' : 'l'}`, from, to, flank, kerbside(from, flank) + 0.5, 0.35, 1.9, color, (side) => wall(side, color, post, color === 0xa3563f ? 'brick' : 'plaster'));
});
/** Half the road, its pavement and a step: how far from the middle of the left carriageway the ground is free. */
function kerbside(at: number, flank: Flank): number {
  const single = at < 1400 || at > 2880;
  if (single) return 9.1;
  return (at < 2206) === (flank === R) ? 16.4 : 6;
}
/** The telephone company's blue wall before the bend, with its white leaves. */
const blueWall = (side: Side): Build => (kit) => {
  const front = looking(kit, ...side);
  kit.slab(kit.outline, 0, 2, 0x2f86c2);
  for (let u = 0; u < front.length; u += 4) {
    kit.box(front, u, u + 0.25, 0, 2.15, 0, 0.1, 0x2a76ab);
    if (u + 3 > front.length) continue;
    for (const k of [0, 0.7, 1.4]) kit.pane(front, u + 1 + k, u + 1.35 + k, 0.7 + (k % 1.4) * 0.4, 1.5 - (k % 1.4) * 0.2, 0.03, WHITE, 'plaster');
  }
};
/** Yellow panels between white posts. */
const panelWall = (side: Side): Build => (kit) => {
  const front = looking(kit, ...side);
  kit.slab(kit.outline, 0, 1.9, 0xe0dfd8);
  for (let u = 0.3; u + 1.5 < front.length; u += 1.9) kit.pane(front, u, u + 1.5, 0.35, 1.6, 0.03, 0xe0b53a, 'plaster');
  kit.box(front, 0, front.length, 1.85, 2.05, -0.3, 0.08, 0xc9c8c0);
};
const THINGS: readonly Thing[] = [
  ...walls,
  kerb('blue-wall', 1684, 1706, R, 16.9, 0.35, 2, 0x2f86c2, blueWall),
  kerb('panel-wall', 3466, 3498, R, 9.6, 0.35, 2, 0xe0b53a, panelWall),
];

/** Poles down the left hand; each stretch of wire is drawn along with the wall it passes. */
const line = (...at: number[]): Spot[] => at.map((s) => [s, L, kerbside(s, L) - 0.3]);
const LINES: Record<string, readonly Spot[]> = {
  'wall-128l': line(24, 53),
  'wall-319r': line(233, 269, 305, 341),
  'wall-403l': line(341, 377, 413, 449),
  'wall-608l': line(449, 485, 521, 557),
  'wall-647l': line(557, 593, 629, 665),
  'wall-699r': line(665, 701, 737, 773),
  'wall-816r': line(773, 809, 845, 881),
  'wall-935l': line(881, 917, 953, 989),
  'wall-1018r': line(989, 1025, 1061, 1097),
  'wall-1119r': line(1097, 1133, 1159),
  'wall-1292r': line(1241, 1279, 1315, 1351),
  'wall-1302l': line(1351, 1387, 1427, 1463),
  'wall-1501r': line(1463, 1499, 1533, 1569),
  'wall-1611l': line(1569, 1609, 1645, 1681),
  'wall-1717l': line(1681, 1717, 1753, 1789),
  'wall-1860r': line(1789, 1825, 1861, 1897),
  'wall-1965l': line(1897, 1933, 1969, 2005),
  'wall-2055l': line(2005, 2041, 2077, 2107),
  'wall-2149l': line(2107, 2143, 2179),
  'wall-2339l': line(2245, 2281, 2317, 2353),
  'wall-2762r': line(2639, 2675),
  'wall-3075l': line(2783, 2819, 2855, 2891),
  'wall-3107l': line(3071, 3107, 3143, 3179),
  'wall-3204l': line(3179, 3215, 3251, 3287),
  'wall-3311r': line(3287, 3323, 3359, 3395),
  'wall-3431r': line(3395, 3431, 3467, 3503),
  'wall-3607l': line(3503, 3539, 3579, 3615),
  'wall-3794r': line(3615, 3651, 3687, 3723),
  'wall-3892l': line(3723, 3759, 3795, 3831),
  'wall-3907r': line(3831, 3867, 3903, 3939),
  'wall-4011l': line(3939, 3975, 4011, 4047),
  'wall-4117r': line(4047, 4083, 4119, 4157),
  'wall-4230r': line(4157, 4193),
};

export function newMarketRoadExtras(projection: GeoProjection): { id: string; landmark: Landmark; outline: Point2D[] }[] {
  const spot = place(projection);
  const standing = new Set<string>();
  return THINGS.map(({ id, outline, height, far, build }) => {
    const poles = LINES[id.slice('new-market/'.length)] ?? [];
    const there = poles.flatMap((pole, n) => (standing.has(String(pole)) ? [n] : []));
    for (const pole of poles) standing.add(String(pole));
    return { id, outline: outline(projection), landmark: { height, far, build: (kit: LandmarkKit) => {
      build(kit);
      if (poles.length) hangWires(kit, poles.map(spot), poles.slice(1).map((_, n) => [n, n + 1] as const), there);
    } } };
  });
}

/** Old rain trees and banyans on the paved strip between the carriageways: the sight of this road. */
const MIDDLE: readonly (readonly [at: number, flank: Flank, away: number])[] = [
  [1450, R, 4.8], [1463, R, 4.8], [1476, R, 4.8], [1489, R, 4.9], [1502, R, 4.9], [1515, R, 4.9], [1528, R, 4.9], [1541, R, 5.0], [1554, R, 5.0], [1567, R, 5.0], [1580, R, 5.1], [1593, R, 5.1],
  [1606, R, 5.2], [1619, R, 5.4], [1632, R, 5.4], [1645, R, 5.4], [1658, R, 5.4], [1671, R, 5.4], [1684, R, 5.4], [1697, R, 5.4], [1710, R, 5.4], [1723, R, 5.7], [1736, R, 6.2], [1749, R, 6.5],
  [1762, R, 6.6], [1775, R, 7.8], [1788, R, 6.9], [1801, R, 6.2], [1814, R, 6.1], [1827, R, 5.9], [1840, R, 5.8], [1853, R, 5.6], [1866, R, 5.4], [1879, R, 5.3], [1892, R, 5.1], [1905, R, 5.1],
  [1918, R, 5.1], [1931, R, 5.1], [1944, R, 5.1], [1957, R, 5.1], [1970, R, 5.1], [1983, R, 5.1], [1996, R, 5.1], [2009, R, 5.1], [2022, R, 5.0], [2035, R, 4.9], [2048, R, 4.8], [2061, R, 4.7],
  [2074, R, 4.6], [2087, R, 4.6], [2100, R, 4.5], [2113, R, 4.4], [2126, R, 4.4], [2139, R, 4.3], [2308, L, 5.2], [2321, L, 5.2], [2334, L, 5.0], [2347, L, 4.8], [2360, L, 4.6], [2373, L, 4.4],
  [2386, L, 4.2], [2399, L, 4.0], [2412, L, 3.8], [2425, L, 3.7], [2438, L, 3.7], [2451, L, 3.7], [2464, L, 3.7], [2477, L, 4.0], [2490, L, 4.3], [2503, L, 4.4], [2516, L, 4.4], [2529, L, 4.4],
  [2542, L, 4.4], [2555, L, 4.5], [2568, L, 4.5], [2581, L, 4.5], [2594, L, 4.8], [2607, L, 4.9], [2620, L, 5.0], [2633, L, 5.1], [2646, L, 5.2], [2659, L, 5.3], [2672, L, 5.4], [2685, L, 5.5],
  [2698, L, 5.6], [2711, L, 5.7], [2724, L, 5.8], [2737, L, 5.8], [2750, L, 5.6], [2763, L, 5.4], [2776, L, 5.2], [2789, L, 5.1], [2802, L, 5.0], [2815, L, 4.9], [2828, L, 4.9], [2841, L, 4.5],
];
/** Trees behind the verge: from, to, how far apart. */
const ROWS: readonly (readonly [flank: Flank, from: number, to: number, apart: number])[] = [
  [R, 40, 240, 20], [L, 110, 420, 24], [R, 255, 440, 20],
  [L, 440, 620, 15], [R, 470, 720, 11], [R, 790, 1160, 10], [L, 760, 800, 9], [L, 930, 1090, 17], [L, 1100, 1260, 12], [R, 1215, 1420, 16], [L, 1250, 1420, 20], [R, 1440, 1560, 16], [L, 1440, 2190, 18], [R, 1600, 1760, 20],
  [L, 2820, 3060, 10], [R, 2860, 3060, 11], [L, 3120, 3420, 9], [R, 3080, 3440, 10], [L, 3480, 3800, 9], [R, 3620, 3980, 9], [L, 3820, 4250, 15], [R, 4000, 4140, 10], [R, 4240, 4280, 10],
];
const KINDS: readonly TreeKind[] = ['mango', 'neem', 'rain', 'mango', 'coconut', 'neem', 'mango', 'palm'];
export function newMarketRoadTrees(projection: GeoProjection): (Point2D & { kind: TreeKind; size: number; paved?: boolean })[] {
  const spot = place(projection);
  return [
    ...MIDDLE.map(([at, flank, away], i) => ({ ...spot([at, flank, away]), kind: (at > 2300 && i % 4 === 1 ? 'banyan' : 'rain') as TreeKind, size: 0.95 + ((i * 3) % 4) * 0.08, paved: true })),
    ...ROWS.flatMap(([flank, from, to, apart], r) => Array.from({ length: Math.floor((to - from) / apart) + 1 }, (_, i) => {
      const at = from + i * apart + ((i * 7 + r) % 5);
      return { ...spot([at, flank, kerbside(at, flank) + 1.1 + ((i * 5 + r) % 4) * 0.9]), kind: KINDS[(i * 3 + r) % KINDS.length], size: 0.84 + ((i * 7 + r) % 5) * 0.07 };
    })),
  ];
}
/** The trees above are all there are along this road. */
export function newMarketRoadPaving(projection: GeoProjection): (x: number, z: number) => boolean {
  const spot = place(projection);
  const CELL = 40;
  const cells = new Map<string, Point2D[]>();
  for (let at = 40; at < 4300; at += 10) {
    const p = spot([at, R, at > 1400 && at < 2206 ? 4 : 0]);
    for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
      const key = `${Math.floor(p.x / CELL) + dx},${Math.floor(p.z / CELL) + dz}`;
      const cell = cells.get(key);
      if (cell) cell.push(p); else cells.set(key, [p]);
    }
  }
  return (x, z) => cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`)?.some((p) => Math.hypot(p.x - x, p.z - z) < 17) ?? false;
}
