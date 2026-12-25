import type { Language } from '../store/save';

export interface Translations {
  gameTitle: string;
  subtitle: string;
  openWorld: string;
  openWorldSub: string;
  start: string;
  continueBtn: string;
  missions: string;
  garage: string;
  settings: string;
  details: string;
  exit: string;
  exitMessage: string;
  back: string;
  coins: string;
  locked: string;
  unlocked: string;
  play: string;
  bestTime: string;
  reward: string;
  noLimit: string;
  selectVehicle: string;
  selectColor: string;
  buyFor: string;
  equipped: string;
  equip: string;
  notEnoughCoins: string;
  speedUnit: string;
  offRoad: string;
  pause: string;
  resume: string;
  restart: string;
  home: string;
  fullMap: string;
  tapPlaceWaypoint: string;
  clearWaypoint: string;
  waypointSet: string;
  missionComplete: string;
  missionFailed: string;
  timeTaken: string;
  earnedCoins: string;
  nextMission: string;
  retry: string;
  discovered: string;
  health: string;
  jetHealth: string;
  parcelIntegrity: string;
  music: string;
  sfx: string;
  graphics: string;
  low: string;
  medium: string;
  high: string;
  controlType: string;
  buttons: string;
  wheel: string;
  brakePedal: string;
  gasPedal: string;
  sensitivity: string;
  cameraDistance: string;
  timeOfDay: string;
  atmosphere: string;
  day: string;
  golden: string;
  night: string;
  rain: string;
  language: string;
  resetProgress: string;
  resetConfirm: string;
  on: string;
  off: string;
  stradaSeries: string;
  jashoreFleet: string;
  selectPaint: string;
  selectLivery: string;
  selectFinish: string;
  selectWheels: string;
  free: string;
  livePreview: string;
  importGlb: string;
  importGlbReset: string;
  glbLoaded: string;
  glbFailed: string;
  colorTitanium: string;
  colorVermilion: string;
  colorGiallo: string;
  colorAlpine: string;
  colorPorcelain: string;
  colorMidnight: string;
  colorRiviera: string;
  colorBarolo: string;
  liveryPlain: string;
  liveryTwin: string;
  liveryTarga: string;
  liveryTricolore: string;
  finishGloss: string;
  finishSatin: string;
  finishPearl: string;
  wheelFactory: string;
  wheelSilver: string;
  wheelBronze: string;
  wheelGraphite: string;
  camChaseFar: string;
  camChaseClose: string;
  camOverview: string;
  camHood: string;
  camCockpit: string;
  camShortCockpit: string;
  camShortFar: string;
  camShortClose: string;
  camShortOverview: string;
  camShortHood: string;
  expandMap: string;
  howToPlay: string;
  timeExpired: string;
  carRepaired: string;
  controlsBodyTouch: string;
  carOnFireTouch: string;
  tapHere: string;
  viewTitle: string;
  viewLandscape: string;
  viewLandscapeNote: string;
  viewPortrait: string;
  viewPortraitNote: string;
  turnSideways: string;
  turnUpright: string;
  playAnyway: string;
  carOnFire: string;
  repairShop: string;
  waterRescue: string;
  aircraft: string;
  altitude: string;
  enginePower: string;
  toRunway: string;
  flyStart: string;
  flyStartTouch: string;
  flyLiftOff: string;
  flyLiftOffTouch: string;
  stall: string;
  jetLanded: string;
  jetHard: string;
  jetCrashed: string;
  mapEdge: string;
  jetFreeOnly: string;
  controlsTitle: string;
  placesInfoTitle: string;
  aboutTitle: string;
  howToPlayBody: string;
  controlsBody: string;
  aboutBody: string;
  osmAttribution: string;
  close: string;
  placesTitle: string;
  pauseTip: string;
  pauseTipTouch: string;
  searchPlaces: string;
  noPlaces: string;
  myLocation: string;
  zoomIn: string;
  zoomOut: string;
  camera: string;
  horn: string;
}

const EN: Translations = {
  gameTitle: 'Amar Jashore',
  subtitle: 'Open-world driving across real OpenStreetMap roads of Jashore',
  openWorld: 'Open World',
  openWorldSub: 'Free roam · No timer · Discover landmarks',
  start: 'Play Missions',
  continueBtn: 'Continue',
  missions: 'Missions',
  garage: 'Garage',
  settings: 'Settings',
  details: 'Details',
  exit: 'Exit',
  exitMessage: 'Browser prevented closing the tab automatically. Please close this tab manually (Tab close korun).',
  back: 'Back',
  coins: 'Coins',
  locked: 'Locked',
  unlocked: 'Unlocked',
  play: 'Play',
  bestTime: 'Best',
  reward: 'Reward',
  noLimit: 'No timer',
  selectVehicle: 'Vehicles',
  selectColor: 'Paint Color',
  buyFor: 'Unlock',
  equipped: 'Equipped',
  equip: 'Select',
  notEnoughCoins: 'Need more coins!',
  speedUnit: 'km/h',
  offRoad: 'OFF-ROAD',
  pause: 'Pause',
  resume: 'Resume',
  restart: 'Restart',
  home: 'Home',
  fullMap: 'Jashore City Map',
  tapPlaceWaypoint: 'Tap any place pin to set a navigation waypoint',
  clearWaypoint: 'Clear Waypoint',
  waypointSet: 'Waypoint',
  missionComplete: 'Mission Complete!',
  missionFailed: 'Mission Failed',
  timeTaken: 'Time',
  earnedCoins: 'Coins Earned',
  nextMission: 'Next',
  retry: 'Retry',
  discovered: 'Places',
  health: 'Car health',
  jetHealth: 'Jet health',
  parcelIntegrity: 'Parcels',
  music: 'Music',
  sfx: 'SFX',
  graphics: 'Graphics',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  controlType: 'Mobile Controls',
  buttons: 'Buttons',
  wheel: 'Steer Pad',
  brakePedal: 'BRAKE',
  gasPedal: 'GAS',
  sensitivity: 'Steering Sensitivity',
  cameraDistance: 'Camera Distance',
  timeOfDay: 'Time of Day',
  atmosphere: 'Atmosphere',
  day: 'Day',
  golden: 'Golden Hour',
  night: 'Night',
  rain: 'Rain',
  language: 'Language',
  resetProgress: 'Reset Progress',
  resetConfirm: 'Reset all coins, unlocks, and mission progress?',
  on: 'ON',
  off: 'OFF',
  stradaSeries: 'STRADA Signature',
  jashoreFleet: 'Jashore Fleet',
  selectPaint: 'Body Paint',
  selectLivery: 'Livery',
  selectFinish: 'Paint Finish',
  selectWheels: 'Wheel Finish',
  free: 'Free',
  livePreview: 'Live 3D Preview',
  importGlb: 'Import .GLB Model',
  importGlbReset: 'Use Built-in Model',
  glbLoaded: 'Custom .GLB model loaded!',
  glbFailed: 'Could not load .GLB/.GLTF file.',
  colorTitanium: 'Titanium',
  colorVermilion: 'Vermilion',
  colorGiallo: 'Giallo',
  colorAlpine: 'Alpine',
  colorPorcelain: 'Porcelain',
  colorMidnight: 'Midnight',
  colorRiviera: 'Riviera',
  colorBarolo: 'Barolo',
  liveryPlain: 'Plain',
  liveryTwin: 'Twin Stripe',
  liveryTarga: 'Targa 82',
  liveryTricolore: 'Tricolore',
  finishGloss: 'Gloss',
  finishSatin: 'Satin',
  finishPearl: 'Pearl',
  wheelFactory: 'Factory',
  wheelSilver: 'Silver',
  wheelBronze: 'Bronze',
  wheelGraphite: 'Graphite',
  camChaseFar: 'Chase Far',
  camChaseClose: 'Chase Close',
  camOverview: 'Overview',
  camHood: 'Bonnet',
  camCockpit: 'Cockpit',
  camShortCockpit: 'SEAT',
  camShortFar: 'FAR',
  camShortClose: 'CLOSE',
  camShortOverview: 'TOP',
  camShortHood: 'HOOD',
  expandMap: 'Expand Map',
  howToPlay: 'How to Play',
  timeExpired: 'Time expired',
  carRepaired: 'Repaired: health 100%',
  controlsBodyTouch: 'Left thumb: steer with the pad or arrows. Right thumb: GAS and BRAKE; keep the brake pressed after stopping to back up. Drag the view to look all the way around, pinch to zoom. The buttons at the top change the camera, open the map, sound the horn and pause. When the car is damaged, tap the yellow button to go to the nearest repair shop. Jet: GAS and BRAKE raise and lower the engine power, the round stick climbs, descends and turns, and Back to runway brings a new one. To land, come in low over the runway, cut the power and let it settle.',
  carOnFireTouch: 'Your car is on fire! Tap the yellow button to go to a repair shop',
  tapHere: 'Tap here',
  viewTitle: 'How do you want to play?',
  viewLandscape: 'Landscape',
  viewLandscapeNote: 'Sideways, wider view',
  viewPortrait: 'Portrait',
  viewPortraitNote: 'Upright, taller view',
  turnSideways: 'Turn your phone sideways',
  turnUpright: 'Hold your phone upright',
  playAnyway: 'Play anyway',
  carOnFire: 'Your car is on fire! Press R for the nearest repair shop',
  repairShop: 'Repair shop',
  waterRescue: 'Pulled out of the water',
  aircraft: 'Aircraft',
  altitude: 'Altitude',
  enginePower: 'Power',
  toRunway: 'Back to runway',
  flyStart: 'Hold W for full power. At 240 km/h hold ↑ to take off.',
  flyStartTouch: 'Hold GAS for full power, then push the stick up to take off.',
  flyLiftOff: 'Now pull up: ↑',
  flyLiftOffTouch: 'Now push the stick up',
  stall: 'Too slow! More power',
  jetLanded: 'Smooth landing!',
  jetHard: 'Hard landing',
  jetCrashed: 'The jet is destroyed. A new one is on its way to the runway.',
  mapEdge: 'Edge of the map: turning back',
  jetFreeOnly: 'Missions need a car. The jet flies in Open World.',
  controlsTitle: 'Controls',
  placesInfoTitle: 'Jashore Landmarks (OSM)',
  aboutTitle: 'About & Credits',
  howToPlayBody:
    'Choose a mission or Free Ride, follow the green A* route line on the minimap and destination arrow, reach schools, colleges, hospitals, or markets within the time limit, earn coins, and unlock new vehicles in the Garage. Crashes cost health; a car at 0% burns out. Drive into any of the 20 repair shops (yellow spanner on the map) to have it mended.',
  controlsBody:
    'PC: W/S or Up/Down = Accelerate / Brake & Reverse, A/D or Left/Right = Steer, Space = Handbrake (drift; press again once stopped to back up), R = Go to the nearest repair shop, H = Horn, C = Change Camera, M = Full Map, Esc = Pause. Hold and drag the mouse to look all the way around, scroll to zoom, double-click to look ahead again. Jet: W/S = engine power, Up/Down = climb / descend, A/D or Left/Right = turn, Space = brake, R = back to the runway. To land, come in low over the runway, cut the power and let it settle.',
  aboutBody:
    'Amar Jashore is built with Three.js, Vite, TypeScript, and Rapier physics using real road, building, waterway, park, and amenity geometry from OpenStreetMap.',
  osmAttribution: '© OpenStreetMap contributors',
  close: 'Close',
  placesTitle: 'Places & controls',
  pauseTip: 'Drag the mouse to look around, press C to change the camera.',
  pauseTipTouch: 'Drag the view to look around. Once stopped, keep the brake pressed to back up.',
  searchPlaces: 'Search places',
  noPlaces: 'No place matches that name',
  myLocation: 'Show my car',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  camera: 'Camera',
  horn: 'Horn',
};

const BN: Translations = {
  gameTitle: 'আমার যশোর',
  subtitle: 'OpenStreetMap-এর আসল যশোর শহরের রাস্তায় ওপেন-ওয়ার্ল্ড ড্রাইভিং',
  openWorld: 'ওপেন ওয়ার্ল্ড',
  openWorldSub: 'ফ্রি ড্রাইভ · কোনো সময় সীমা নেই · শহর ঘুরুন',
  start: 'মিশন খেলুন',
  continueBtn: 'চালিয়ে যান',
  missions: 'মিশন',
  garage: 'গ্যারেজ',
  settings: 'সেটিংস',
  details: 'বিস্তারিত',
  exit: 'বাহির',
  exitMessage: 'ব্রাউজার নিজে থেকে ট্যাব বন্ধ করতে দেয়নি। অনুগ্রহ করে ট্যাবটি বন্ধ করুন (Tab close korun)।',
  back: 'পেছনে',
  coins: 'কয়েন',
  locked: 'লক করা',
  unlocked: 'আনলকড',
  play: 'খেলুন',
  bestTime: 'সেরা সময়',
  reward: 'পুরস্কার',
  noLimit: 'সময় সীমা নেই',
  selectVehicle: 'গাড়ি সমূহ',
  selectColor: 'রঙ বাছাই',
  buyFor: 'আনলক',
  equipped: 'নির্বাচিত',
  equip: 'বেছে নিন',
  notEnoughCoins: 'আরও কয়েন প্রয়োজন!',
  speedUnit: 'কিমি/ঘ',
  offRoad: 'অফ-রোড',
  pause: 'বিরতি',
  resume: 'আবার শুরু',
  restart: 'পুনরায় শুরু',
  home: 'হোম',
  fullMap: 'যশোর শহর ম্যাপ',
  tapPlaceWaypoint: 'যেকোনো জায়গায় ট্যাপ করে ওয়েপয়েন্ট সেট করুন',
  clearWaypoint: 'ওয়েপয়েন্ট মুছুন',
  waypointSet: 'গন্তব্য',
  missionComplete: 'মিশন সম্পন্ন!',
  missionFailed: 'মিশন ব্যর্থ',
  timeTaken: 'সময়',
  earnedCoins: 'অর্জিত কয়েন',
  nextMission: 'পরবর্তী',
  retry: 'আবার চেষ্টা',
  discovered: 'আবিষ্কৃত স্থান',
  health: 'গাড়ির হেলথ',
  jetHealth: 'বিমানের হেলথ',
  parcelIntegrity: 'পার্সেল',
  music: 'মিউজিক',
  sfx: 'সাউন্ড ইফেক্ট',
  graphics: 'গ্রাফিক্স',
  low: 'লো',
  medium: 'মিডিয়াম',
  high: 'হাই',
  controlType: 'মোবাইল কন্ট্রোল',
  buttons: 'বাটন',
  wheel: 'স্টিয়ার প্যাড',
  brakePedal: 'ব্রেক',
  gasPedal: 'গ্যাস',
  sensitivity: 'স্টিয়ারিং সেনসিটিভিটি',
  cameraDistance: 'ক্যামেরা দূরত্ব',
  timeOfDay: 'সময়',
  atmosphere: 'আবহাওয়া ও সময়',
  day: 'দিন',
  golden: 'গোধূলি',
  night: 'রাত',
  rain: 'বৃষ্টি',
  language: 'ভাষা',
  resetProgress: 'প্রোগ্রেস রিসেট',
  resetConfirm: 'সব কয়েন, আনলক ও মিশন প্রোগ্রেস মুছে ফেলবেন?',
  on: 'চালু',
  off: 'বন্ধ',
  stradaSeries: 'স্ট্রাদা সিগনেচার',
  jashoreFleet: 'যশোর ফ্লিট',
  selectPaint: 'বডি পেইন্ট',
  selectLivery: 'লিভারি স্ট্রাইপ',
  selectFinish: 'পেইন্ট ফিনিশ',
  selectWheels: 'হুইল ফিনিশ',
  free: 'ফ্রি',
  livePreview: 'লাইভ ৩ডি প্রিভিউ',
  importGlb: '.GLB মডেল ইমপোর্ট করুন',
  importGlbReset: 'ডিফল্ট মডেল ব্যবহার করুন',
  glbLoaded: 'কাস্টম .GLB মডেল লোড হয়েছে!',
  glbFailed: '.GLB/.GLTF ফাইল লোড করা যায়নি।',
  colorTitanium: 'টাইটেনিয়াম',
  colorVermilion: 'ভারমিলিয়ন',
  colorGiallo: 'জিয়ালো',
  colorAlpine: 'অ্যালপাইন',
  colorPorcelain: 'পোরসেলিন',
  colorMidnight: 'মিডনাইট',
  colorRiviera: 'রিভিয়েরা',
  colorBarolo: 'বারোলো',
  liveryPlain: 'সলিড',
  liveryTwin: 'টুইন স্ট্রাইপ',
  liveryTarga: 'টার্গা ৮২',
  liveryTricolore: 'ট্রাইকোলোর',
  finishGloss: 'গ্লস',
  finishSatin: 'সাটিন',
  finishPearl: 'পার্ল',
  wheelFactory: 'ফ্যাক্টরি',
  wheelSilver: 'সিলভার',
  wheelBronze: 'ব্রোঞ্জ',
  wheelGraphite: 'গ্রাফাইট',
  camChaseFar: 'চেজ (দূর)',
  camChaseClose: 'চেজ (কাছ)',
  camOverview: 'ওভারভিউ',
  camHood: 'বনেট',
  camCockpit: 'ককপিট',
  camShortCockpit: 'সিট',
  camShortFar: 'দূর',
  camShortClose: 'কাছ',
  camShortOverview: 'টপ',
  camShortHood: 'হুড',
  expandMap: 'বড় ম্যাপ',
  howToPlay: 'কিভাবে খেলবেন',
  timeExpired: 'সময় শেষ',
  carRepaired: 'গাড়ি মেরামত হয়েছে: হেলথ ১০০%',
  controlsBodyTouch: 'বাঁ হাতের আঙুলে স্টিয়ারিং, ডান হাতের আঙুলে গ্যাস ও ব্রেক; থামার পর ব্রেক চেপে রাখলে গাড়ি পেছনে যায়। স্ক্রিনে আঙুল টানলে ৩৬০° চারপাশ দেখা যায়, দুই আঙুলে জুম হয়। ওপরের বাটন দিয়ে ক্যামেরা, ম্যাপ, হর্ন ও পজ। গাড়ি নষ্ট হলে হলুদ বাটনে ট্যাপ করলে কাছের রিপেয়ার শপে চলে যাবে। যুদ্ধবিমান: গ্যাস ও ব্রেক দিয়ে ইঞ্জিনের পাওয়ার বাড়ান-কমান, গোল স্টিক দিয়ে ওপরে, নিচে ও পাশে নিন। নামতে হলে রানওয়ের ওপর নিচু হয়ে আসুন, পাওয়ার কমিয়ে দিন, বিমান নিজেই নেমে বসবে।',
  carOnFireTouch: 'গাড়িতে আগুন লেগেছে! রিপেয়ার শপে যেতে হলুদ বাটনে ট্যাপ করুন',
  tapHere: 'এখানে ট্যাপ করুন',
  viewTitle: 'কীভাবে খেলবেন?',
  viewLandscape: 'ল্যান্ডস্কেপ',
  viewLandscapeNote: 'ফোন আড়াআড়ি, বড় ভিউ',
  viewPortrait: 'পোর্ট্রেট',
  viewPortraitNote: 'ফোন সোজা, লম্বা ভিউ',
  turnSideways: 'ফোনটা আড়াআড়ি ঘোরান',
  turnUpright: 'ফোনটা সোজা করে ধরুন',
  playAnyway: 'এভাবেই খেলি',
  carOnFire: 'গাড়িতে আগুন লেগেছে! কাছের রিপেয়ার শপে যেতে R চাপুন',
  repairShop: 'রিপেয়ার শপ',
  waterRescue: 'গাড়ি পানি থেকে তোলা হয়েছে',
  aircraft: 'বিমান',
  altitude: 'উচ্চতা',
  enginePower: 'পাওয়ার',
  toRunway: 'রানওয়েতে ফিরুন',
  flyStart: 'W চেপে ফুল পাওয়ার দিন। ২৪০ কিমি/ঘণ্টা হলে ↑ চেপে উড়ুন।',
  flyStartTouch: 'গ্যাস চেপে ফুল পাওয়ার দিন, তারপর স্টিক ওপরে ঠেলে উড়ুন।',
  flyLiftOff: 'এবার ↑ চাপুন, উড়ুন',
  flyLiftOffTouch: 'এবার স্টিক ওপরে ঠেলুন',
  stall: 'গতি কম! পাওয়ার বাড়ান',
  jetLanded: 'দারুণ ল্যান্ডিং!',
  jetHard: 'শক্ত ল্যান্ডিং',
  jetCrashed: 'বিমান ধ্বংস হয়েছে। রানওয়েতে নতুন বিমান আসছে।',
  mapEdge: 'ম্যাপের শেষ: ফিরে আসছে',
  jetFreeOnly: 'মিশনে গাড়ি লাগবে। বিমান ওড়ে ওপেন ওয়ার্ল্ডে।',
  controlsTitle: 'কন্ট্রোল',
  placesInfoTitle: 'যশোরের স্থান সমূহ (OSM)',
  aboutTitle: 'তথ্য ও ক্রেডিট',
  howToPlayBody:
    'মিশন বা ফ্রি রাইড বেছে নিন, মিনিম্যাপের সবুজ রুট লাইন এবং গন্তব্য তীর দেখে স্কুল, কলেজ, হাসপাতাল বা বাজারে সময়মতো পৌঁছান, কয়েন জিতুন এবং গ্যারেজ থেকে নতুন গাড়ি আনলক করুন। ধাক্কা খেলে হেলথ কমে, ০% হলে গাড়িতে আগুন ধরে যায়। ম্যাপে হলুদ রেঞ্চ চিহ্ন দেওয়া ২০টি রিপেয়ার শপের যেকোনোটিতে গাড়ি নিয়ে গেলেই ঠিক হয়ে যাবে।',
  controlsBody:
    'পিসি: W/S বা Up/Down = গ্যাস / ব্রেক ও রিভার্স, A/D বা Left/Right = স্টিয়ারিং, Space = হ্যান্ডব্রেক (ড্রিফট; থামার পর আবার চাপলে পেছনে যায়), R = কাছের রিপেয়ার শপে যান, H = হর্ন, C = ক্যামেরা, M = ফুল ম্যাপ, Esc = পজ। মাউস চেপে টানলে ৩৬০° চারপাশ দেখা যায়, স্ক্রল করলে জুম হয়, ডাবল-ক্লিক করলে আবার সামনে। যুদ্ধবিমান: W/S = ইঞ্জিনের পাওয়ার, Up/Down = ওপরে / নিচে, A/D বা Left/Right = ঘোরা, Space = ব্রেক, R = রানওয়েতে ফেরা। নামতে হলে রানওয়ের ওপর নিচু হয়ে আসুন, পাওয়ার কমিয়ে দিন, বিমান নিজেই নেমে বসবে।',
  aboutBody:
    'আমার যশোর তৈরি হয়েছে Three.js, Vite, TypeScript এবং Rapier ফিজিক্স দিয়ে, যেখানে OpenStreetMap থেকে নেওয়া যশোরের আসল রাস্তা ও ভবন ব্যবহার করা হয়েছে।',
  osmAttribution: '© OpenStreetMap contributors',
  close: 'বন্ধ করুন',
  placesTitle: 'জায়গা ও কন্ট্রোল',
  pauseTip: 'চারপাশ দেখতে মাউস টানুন, ক্যামেরা বদলাতে C চাপুন।',
  pauseTipTouch: 'চারপাশ দেখতে স্ক্রিনে আঙুল টানুন। থামার পর ব্রেক চেপে রাখলে গাড়ি পেছনে যায়।',
  searchPlaces: 'জায়গা খুঁজুন',
  noPlaces: 'এই নামে কোনো জায়গা নেই',
  myLocation: 'আমার গাড়ি দেখান',
  zoomIn: 'বড় করুন',
  zoomOut: 'ছোট করুন',
  camera: 'ক্যামেরা',
  horn: 'হর্ন',
};

export function t(lang: Language): Translations {
  return lang === 'bn' ? BN : EN;
}
