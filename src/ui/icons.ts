/** Line icons drawn on a 24px grid; they take the text colour of whatever holds them. */
const PATHS = {
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  map: '<path d="M9 4 3.5 6.5v13L9 17l6 2.500 5.500-2.500V4L15 6.500zM9 4v13M15 6.500v13"/>',
  horn: '<path d="M4 10v4h3l8 4.500v-13L7 10zM18.500 9.200a4 4 0 0 1 0 5.600"/>',
  camera: '<path d="M4 8h3l1.500-2.500h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.300"/>',
  coin: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500v9M14.300 9.600c-.5-.7-1.300-1-2.300-1-1.300 0-2.200.7-2.200 1.700 0 2.400 4.700 1.200 4.700 3.500 0 1-1 1.700-2.500 1.700-1.100 0-2-.4-2.500-1.100"/>',
  flag: '<path d="M6 21V4M6 5h11l-2.200 3.700L17 12.500H6"/>',
  car: '<path d="M4 16v-3.500l2-5h12l2 5V16M3.500 16h17v2.500h-17zM5 12.500h14"/><path d="M7 18.500V20M17 18.500V20"/>',
  pin: '<path d="M12 21s6.500-6 6.500-11a6.500 6.500 0 0 0-13 0c0 5 6.500 11 6.500 11z"/><circle cx="12" cy="10" r="2.300"/>',
  wheel: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="2.200"/><path d="M3.800 10.800 9.900 12M20.200 10.800 14.100 12M12 14.200v6.200"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  exit: '<path d="M14 4.500H5v15h9M10 12h10.500M17 8.500l3.500 3.500-3.500 3.500"/>',
  back: '<path d="M10 5.500 3.500 12l6.500 6.500M4 12h16.500"/>',
  left: '<path d="M14.500 5.500 8 12l6.500 6.500"/>',
  right: '<path d="M9.500 5.500 16 12l-6.500 6.500"/>',
  day: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M18.400 5.600 17 7M7 17l-1.400 1.400"/>',
  golden: '<path d="M7.500 16a4.500 4.500 0 0 1 9 0M3 16h18M7 19.500h10M12 6v3M5 9.500l1.700 1.700M19 9.500l-1.700 1.700"/>',
  night: '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z"/>',
  rain: '<path d="M7 14.500a4 4 0 0 1 .5-8 5 5 0 0 1 9.500 1.300 3.400 3.400 0 0 1 0 6.700zM8.500 17.500l-1 2.500M12.500 17.500l-1 2.500M16.500 17.500l-1 2.500"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5.300l3.300 2"/>',
  lock: '<path d="M6 10.500h12V20H6zM8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/>',
  star: '<path d="m12 3.500 2.600 5.500 6 .8-4.400 4.200 1.100 6L12 17l-5.300 3 1.100-6-4.400-4.200 6-.8z" fill="currentColor"/>',
  retry: '<path d="M19.500 12A7.500 7.500 0 1 1 17 6.400M17.500 3v4h-4"/>',
  home: '<path d="M4 11.500 12 5l8 6.500M6.500 10v9.500h11V10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  locate: '<circle cx="12" cy="12" r="5.500"/><path d="M12 3v3.500M12 17.500V21M3 12h3.500M17.500 12H21"/>',
  search: '<circle cx="10.500" cy="10.500" r="6"/><path d="m15 15 5.500 5.500"/>',
  arrow: '<path d="M12 3 19 20l-7-4-7 4z" fill="currentColor" stroke-linejoin="round"/>',
  tap: '<path d="M9 11.500V5.200a1.600 1.600 0 0 1 3.200 0v5.300l5 1.100a2.300 2.300 0 0 1 1.800 2.500l-.5 3.900a3.600 3.600 0 0 1-3.600 3.100h-2.700a4 4 0 0 1-3.100-1.500L5 14.600a1.500 1.500 0 0 1 2.200-2z"/>',
  wrench: '<path d="M19.500 7.200a4.600 4.600 0 0 1-6.200 5.600L7 19.100a1.600 1.600 0 0 1-2.200-2.200l6.300-6.300a4.600 4.600 0 0 1 5.600-6.200L14 7.100l.4 2.500 2.500.4z"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  upload: '<path d="M12 15.500V5M8 8.500 12 4.500l4 4M5 15v4.500h14V15"/>',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;
}

export function stars(earned: number): string {
  return `<span class="stars" role="img" aria-label="${earned}/3">${[0, 1, 2]
    .map((i) => `<i class="${i < earned ? 'on' : ''}">${icon('star')}</i>`).join('')}</span>`;
}
