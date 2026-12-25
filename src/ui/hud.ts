import type { Point2D } from '../world/projection';
import { usesTouch } from './phoneView';
import { icon } from './icons';
import { MAP_COLORS, drawCar, drawPin, drawShopBadge, type MapPainter } from './mapStyle';
import { nearestShop, type RepairShop } from '../world/repairShops';
import type { WorldPlace } from '../world/places';
import { getAmenityColorHex } from '../world/places';
import type { ControlType, Language } from '../store/save';
import { t } from '../i18n/translations';

export interface HudUpdateParams {
  /** Signed: negative while reversing. */
  speedKmh: number;
  maxSpeedKmh?: number;
  isOffRoad: boolean;
  coins: number;
  timeText: string;
  timeUrgent: boolean;
  missionLabel: string;
  targetName: string | null;
  targetX: number | null;
  targetZ: number | null;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  routePoints: Point2D[] | null;
  healthPct: number;
  parcelsPct: number | null;
  discoveredText: string | null;
  nearbyPlaceName: string | null;
  flight?: { altitude: number; lever: number; climb: number; warning: string | null } | null;
}

export interface TouchInputState {
  throttle: number;
  steer: number;
  brake: boolean;
  /** Aircraft stick: +1 climbs, -1 dives. */
  pitch: number;
}

const MAP_SIZE = 200; // CSS pixels
const MAP_DENSITY = 1.5;
/** The dial opens downwards: 240 degrees, starting lower left. */
const DIAL = { start: 150, sweep: 240, radius: 84, center: 105 };

function dialPoint(share: number, radius: number): [number, number] {
  const angle = ((DIAL.start + DIAL.sweep * share) * Math.PI) / 180;
  return [DIAL.center + Math.cos(angle) * radius, DIAL.center + Math.sin(angle) * radius];
}

function dialArc(radius: number): string {
  const [x0, y0] = dialPoint(0, radius);
  const [x1, y1] = dialPoint(1, radius);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${radius} ${radius} 0 1 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

/** Tick marks and numbers for a dial that ends at the vehicle's top speed. */
function dialScale(max: number): string {
  const step = max > 400 ? 100 : max > 200 ? 25 : max > 130 ? 20 : 10;
  let marks = '';
  for (let speed = 0; speed <= max; speed += step) {
    const share = speed / max;
    const major = (speed / step) % 2 === 0;
    const [x0, y0] = dialPoint(share, 73);
    const [x1, y1] = dialPoint(share, major ? 65 : 69);
    marks += `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}" class="${major ? 'major' : ''}"/>`;
    if (major) {
      const [tx, ty] = dialPoint(share, 54);
      marks += `<text x="${tx.toFixed(1)}" y="${(ty + 3.5).toFixed(1)}">${speed}</text>`;
    }
  }
  return marks;
}

/** Setting the same text again would still make the browser lay the page out again. */
function write(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** Driven with fingers: phones and tablets, not a laptop that merely has a touchscreen. */

export class GameHud {
  readonly root: HTMLElement;
  private readonly speedEl: HTMLElement;
  private readonly speedUnitEl: HTMLElement;
  private readonly speedFillEl: SVGPathElement;
  private readonly speedTipEl: SVGCircleElement;
  private readonly dialScaleEl: SVGGElement;
  private readonly gearEl: HTMLElement;
  private readonly northEl: HTMLElement;
  private dialMax = 0;
  private shownSpeed = NaN;
  private mapRange = 230;
  private readonly offRoadEl: HTMLElement;
  private readonly coinsEl: HTMLElement;
  private readonly timerEl: HTMLElement;
  private readonly missionEl: HTMLElement;
  private readonly targetEl: HTMLElement;
  private readonly arrowEl: HTMLElement;
  private readonly distEl: HTMLElement;
  private readonly integrityWrap: HTMLElement;
  private readonly integrityLabelEl: HTMLElement;
  private readonly integrityFillEl: HTMLElement;
  private readonly healthEl: HTMLElement;
  private readonly healthValueEl: HTMLElement;
  private readonly healthFillEl: HTMLElement;
  private readonly repairEl: HTMLElement;
  private readonly repairDistEl: HTMLElement;
  private readonly areaBadgeEl: HTMLElement;
  private readonly camBtnEl: HTMLButtonElement;
  private readonly camFullEl: HTMLElement;
  private readonly camShortEl: HTMLElement;
  private readonly camToastEl: HTMLElement;
  private readonly minimapExpandEl: HTMLElement;
  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly minimapCtx: CanvasRenderingContext2D;
  private readonly touchWrap: HTMLElement;
  private readonly steerButtonsWrap: HTMLElement;
  private readonly steerPadWrap: HTMLElement;

  private readonly flightEls: Record<'alt' | 'climb' | 'power' | 'fill' | 'warning', HTMLElement>;
  private lastMapTime = -Infinity;
  private lastMapState?: HudUpdateParams;
  private readonly places: WorldPlace[];
  readonly touchInput: TouchInputState = { throttle: 0, steer: 0, brake: false, pitch: 0 };
  private flying = false;
  private lang: Language = 'en';
  private cameraMode = 0;
  private camToastTimer: number | null = null;

  constructor(
    private readonly painter: MapPainter,
    places: WorldPlace[],
    private readonly shops: readonly RepairShop[],
    callbacks: {
      onRepair: () => void;
      onPause: () => void;
      onMap: () => void;
      onCamera: () => void;
      onHorn: () => void;
    },
  ) {
    this.places = places;

    this.root = document.createElement('div');
    this.root.className = 'game-hud hidden';
    this.root.innerHTML = `
      <div class="hud-top-left">
        <div class="hud-card hud-mission-card">
          <div class="hud-mission-title" id="hud-mission-title"></div>
          <div class="hud-target-row">
            <span class="dest-arrow" id="hud-arrow">${icon('arrow')}</span>
            <span id="hud-target-name"></span>
            <span class="hud-dist" id="hud-dist"></span>
          </div>
          <div class="hud-integrity hidden" id="hud-integrity-wrap">
            <span id="hud-integrity-label"></span>
            <div class="integrity-track"><div class="integrity-fill" id="hud-integrity-fill"></div></div>
          </div>
        </div>
        <div class="hud-card hud-health" id="hud-health">
          <div class="hud-health-row">${icon('car')}<span id="hud-health-label"></span><b id="hud-health-value">100%</b></div>
          <div class="integrity-track"><div class="integrity-fill" id="hud-health-fill"></div></div>
          <button class="hud-repair hidden" id="hud-repair">
            ${icon('wrench')}<span id="hud-repair-label"></span><span id="hud-repair-dist"></span><kbd>R</kbd>
          </button>
          <div class="repair-tap" aria-hidden="true">${icon('tap')}<span id="hud-repair-tap"></span></div>
        </div>
      </div>

      <div class="hud-top-center">
        <div class="hud-card hud-timer" id="hud-timer">00:00</div>
        <div class="hud-card hud-flight">
          <span><small id="hud-alt-label"></small><b id="hud-alt">0 m</b><i id="hud-climb"></i></span>
          <span><small id="hud-power-label"></small><b id="hud-power">0%</b><em><u id="hud-power-fill"></u></em></span>
        </div>
        <div class="hud-flight-warning hidden" id="hud-flight-warning"></div>
        <div class="hud-area-badge hidden" id="hud-area-badge"></div>
      </div>

      <div class="hud-top-right">
        <div class="hud-card hud-coins">${icon('coin')}<span id="hud-coins">0</span></div>
        <button class="hud-icon-btn hud-cam-pill" id="hud-btn-cam" title="Camera (C)">
          ${icon('camera')}
          <span class="cam-label-full" id="hud-cam-full">Chase Far</span>
          <span class="cam-label-short" id="hud-cam-short">FAR</span>
        </button>
        <button class="hud-icon-btn" id="hud-btn-map" title="Map (M)" aria-label="Map (M)">${icon('map')}</button>
        <button class="hud-icon-btn" id="hud-btn-horn" title="Horn (H)" aria-label="Horn (H)">${icon('horn')}</button>
        <button class="hud-icon-btn" id="hud-btn-pause" title="Pause (Esc)" aria-label="Pause (Esc)">${icon('pause')}</button>
      </div>

      <div class="hud-cam-toast" id="hud-cam-toast" role="status" aria-live="polite"></div>

      <div class="hud-bottom-left">
        <div class="minimap-wrap" id="hud-minimap-wrap">
          <canvas id="hud-minimap" width="${MAP_SIZE * MAP_DENSITY}" height="${MAP_SIZE * MAP_DENSITY}"></canvas>
          <span class="minimap-ring" id="hud-north" aria-hidden="true"><b>N</b></span>
          <span class="minimap-expand-badge" id="hud-minimap-expand" title="Expand Map" aria-hidden="true">${icon('plus')}</span>
        </div>
      </div>

      <div class="hud-bottom-right">
        <div class="speedo">
          <svg viewBox="0 0 210 176" aria-hidden="true">
            <path class="speedo-track" d="${dialArc(DIAL.radius)}"/>
            <path class="speedo-fill" id="hud-speed-fill" d="${dialArc(DIAL.radius)}" pathLength="100"/>
            <circle class="speedo-tip" id="hud-speed-tip" r="4.5"/>
            <g class="speedo-scale" id="hud-speed-scale"></g>
          </svg>
          <div class="speedo-read">
            <span class="hud-speed-val" id="hud-speed">0</span>
            <span class="hud-speed-unit" id="hud-speed-unit">km/h</span>
          </div>
          <span class="speedo-gear" id="hud-gear">P</span>
          <span class="hud-offroad hidden" id="hud-offroad">OFF-ROAD</span>
        </div>
      </div>

      <div class="touch-controls hidden" id="touch-controls">
        <div class="touch-left">
          <div class="touch-steer-buttons" id="touch-steer-buttons">
            <button class="touch-btn" id="touch-left" aria-label="Steer left">${icon('left')}</button>
            <button class="touch-btn" id="touch-right" aria-label="Steer right">${icon('right')}</button>
          </div>
          <div class="touch-steer-pad hidden" id="touch-steer-pad">
            <div class="steer-track"><div class="steer-knob" id="steer-knob"></div></div>
          </div>
          <div class="touch-stick" id="touch-stick" aria-label="Flight stick"><i></i><div class="steer-knob" id="stick-knob"></div></div>
        </div>
        <div class="touch-right">
          <button class="touch-btn touch-brake" id="touch-brake"><i></i><span></span></button>
          <button class="touch-btn touch-gas" id="touch-gas"><i></i><span></span></button>
        </div>
      </div>
    `;

    this.speedEl = this.root.querySelector('#hud-speed')!;
    this.speedUnitEl = this.root.querySelector('#hud-speed-unit')!;
    this.speedFillEl = this.root.querySelector('#hud-speed-fill')!;
    this.speedTipEl = this.root.querySelector('#hud-speed-tip')!;
    this.dialScaleEl = this.root.querySelector('#hud-speed-scale')!;
    this.gearEl = this.root.querySelector('#hud-gear')!;
    this.northEl = this.root.querySelector('#hud-north')!;
    this.offRoadEl = this.root.querySelector('#hud-offroad')!;
    this.coinsEl = this.root.querySelector('#hud-coins')!;
    this.timerEl = this.root.querySelector('#hud-timer')!;
    this.missionEl = this.root.querySelector('#hud-mission-title')!;
    this.targetEl = this.root.querySelector('#hud-target-name')!;
    this.arrowEl = this.root.querySelector('#hud-arrow')!;
    this.distEl = this.root.querySelector('#hud-dist')!;
    this.integrityWrap = this.root.querySelector('#hud-integrity-wrap')!;
    this.integrityLabelEl = this.root.querySelector('#hud-integrity-label')!;
    this.integrityFillEl = this.root.querySelector('#hud-integrity-fill')!;
    this.healthEl = this.root.querySelector('#hud-health')!;
    this.healthValueEl = this.root.querySelector('#hud-health-value')!;
    this.healthFillEl = this.root.querySelector('#hud-health-fill')!;
    this.repairEl = this.root.querySelector('#hud-repair')!;
    this.repairDistEl = this.root.querySelector('#hud-repair-dist')!;
    this.areaBadgeEl = this.root.querySelector('#hud-area-badge')!;
    this.camBtnEl = this.root.querySelector('#hud-btn-cam') as HTMLButtonElement;
    this.camFullEl = this.root.querySelector('#hud-cam-full')!;
    this.camShortEl = this.root.querySelector('#hud-cam-short')!;
    this.camToastEl = this.root.querySelector('#hud-cam-toast')!;
    this.minimapExpandEl = this.root.querySelector('#hud-minimap-expand')!;
    this.minimapCanvas = this.root.querySelector('#hud-minimap') as HTMLCanvasElement;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.touchWrap = this.root.querySelector('#touch-controls')!;
    this.steerButtonsWrap = this.root.querySelector('#touch-steer-buttons')!;
    this.steerPadWrap = this.root.querySelector('#touch-steer-pad')!;

    this.repairEl.addEventListener('click', callbacks.onRepair);
    this.root.querySelector('#hud-btn-pause')?.addEventListener('click', callbacks.onPause);
    this.root.querySelector('#hud-btn-map')?.addEventListener('click', callbacks.onMap);
    this.root.querySelector('#hud-btn-cam')?.addEventListener('click', callbacks.onCamera);
    this.root.querySelector('#hud-btn-horn')?.addEventListener('click', callbacks.onHorn);
    this.root.querySelector('#hud-minimap-wrap')?.addEventListener('click', callbacks.onMap);

    const part = (id: string) => this.root.querySelector<HTMLElement>(`#hud-${id}`)!;
    this.flightEls = { alt: part('alt'), climb: part('climb'), power: part('power'), fill: part('power-fill'), warning: part('flight-warning') };

    this.bindTouchControls();
  }

  private bindTouchControls(): void {
    /** Two buttons under one thumb: whichever half it rests on is pressed, so it can slide across without lifting. */
    const bindPair = (wrap: HTMLElement, first: HTMLElement, second: HTMLElement, apply: (a: boolean, b: boolean) => void) => {
      const thumbs = new Map<number, HTMLElement>();
      const refresh = () => {
        const held = [...thumbs.values()];
        for (const button of [first, second]) button.classList.toggle('held', held.includes(button));
        apply(held.includes(first), held.includes(second));
      };
      const place = (e: PointerEvent) => {
        thumbs.set(e.pointerId, e.clientX < (first.getBoundingClientRect().right + second.getBoundingClientRect().left) / 2 ? first : second);
        refresh();
      };
      wrap.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        wrap.setPointerCapture(e.pointerId);
        place(e);
      });
      wrap.addEventListener('pointermove', (e) => { if (thumbs.has(e.pointerId)) place(e); });
      const lift = (e: PointerEvent) => { if (thumbs.delete(e.pointerId)) refresh(); };
      wrap.addEventListener('pointerup', lift);
      wrap.addEventListener('pointercancel', lift);
      wrap.addEventListener('lostpointercapture', lift);
    };
    const el = (selector: string) => this.root.querySelector<HTMLElement>(selector)!;
    bindPair(this.steerButtonsWrap, el('#touch-left'), el('#touch-right'), (left, right) => {
      this.touchInput.steer = Number(left) - Number(right);
    });
    bindPair(el('.touch-right'), el('#touch-brake'), el('#touch-gas'), (brake, gas) => {
      this.touchInput.brake = brake;
      this.touchInput.throttle = gas ? 1 : 0;
    });
    this.touchWrap.addEventListener('contextmenu', (e) => e.preventDefault());

    // Drag steer pad
    const knob = this.root.querySelector('#steer-knob') as HTMLElement;
    const pad = this.steerPadWrap;
    let padActive = false;
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      padActive = true;
      pad.setPointerCapture(e.pointerId);
      updatePad(e.clientX);
    });
    pad.addEventListener('pointermove', (e) => {
      if (!padActive) return;
      updatePad(e.clientX);
    });
    const endPad = () => {
      padActive = false;
      this.touchInput.steer = 0;
      knob.style.transform = 'translateX(0px)';
    };
    pad.addEventListener('pointerup', endPad);
    pad.addEventListener('pointercancel', endPad);

    // Flight stick: up climbs, sideways turns
    const stick = el('#touch-stick');
    const stickKnob = el('#stick-knob');
    let stickFinger: number | null = null;
    const tilt = (e: PointerEvent) => {
      const rect = stick.getBoundingClientRect();
      const reach = rect.width * 0.36;
      let dx = (e.clientX - rect.left - rect.width / 2) / reach;
      let dy = (e.clientY - rect.top - rect.height / 2) / reach;
      const far = Math.max(1, Math.hypot(dx, dy));
      dx /= far;
      dy /= far;
      stickKnob.style.transform = `translate(${dx * reach}px, ${dy * reach}px)`;
      // A small dead zone, so a plain turn does not also climb
      const ease = (value: number) => Math.sign(value) * Math.max(0, Math.abs(value) - 0.14) / 0.86;
      this.touchInput.steer = -ease(dx);
      this.touchInput.pitch = -ease(dy);
    };
    stick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (stickFinger !== null) return;
      stickFinger = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      tilt(e);
    });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickFinger) tilt(e); });
    const release = (e: PointerEvent) => {
      if (e.pointerId !== stickFinger) return;
      stickFinger = null;
      stickKnob.style.transform = '';
      this.touchInput.steer = this.touchInput.pitch = 0;
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) stick.addEventListener(type, release);

    const updatePad = (clientX: number) => {
      const rect = pad.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const maxOffset = rect.width * 0.36;
      const dx = Math.max(-maxOffset, Math.min(maxOffset, clientX - cx));
      knob.style.transform = `translateX(${dx}px)`;
      // Left drag = +1 steer, Right drag = -1 steer
      this.touchInput.steer = -(dx / maxOffset);
    };
  }

  /** Swaps the steering for a flight stick and shows the height and engine lever. */
  setFlying(flying: boolean): void {
    this.flying = flying;
    this.root.querySelector('#hud-health-label')!.textContent = flying ? t(this.lang).jetHealth : t(this.lang).health;
    this.root.classList.toggle('flying', flying);
    const strings = t(this.lang);
    this.root.querySelector('#hud-repair-label')!.textContent = flying ? strings.toRunway : strings.repairShop;
    this.root.querySelector('#hud-alt-label')!.textContent = strings.altitude;
    this.root.querySelector('#hud-power-label')!.textContent = strings.enginePower;
    if (flying) write(this.repairDistEl, '');
  }

  configure(lang: Language, controlType: ControlType): void {
    this.lang = lang;
    const strings = t(lang);
    this.speedUnitEl.textContent = strings.speedUnit;
    this.offRoadEl.textContent = strings.offRoad;
    this.setFlying(this.flying);
    this.minimapExpandEl.title = strings.expandMap;
    for (const [id, label] of [['map', `${strings.fullMap} (M)`], ['horn', `${strings.horn} (H)`], ['pause', `${strings.pause} (Esc)`]]) {
      const button = this.root.querySelector<HTMLElement>(`#hud-btn-${id}`)!;
      button.title = label;
      button.setAttribute('aria-label', label);
    }
    this.setCameraMode(this.cameraMode, false);

    // A laptop with a touchscreen still drives with its keyboard, so only a finger-first device gets the pedals
    const touch = usesTouch();
    this.root.querySelector('#hud-repair-tap')!.textContent = strings.tapHere;
    this.touchWrap.classList.toggle('hidden', !touch);
    this.root.classList.toggle('touch', touch);
    this.root.querySelector('#touch-brake span')!.textContent = strings.brakePedal;
    this.root.querySelector('#touch-gas span')!.textContent = strings.gasPedal;
    this.steerButtonsWrap.classList.toggle('hidden', controlType !== 'buttons');
    this.steerPadWrap.classList.toggle('hidden', controlType !== 'wheel');
  }

  setCameraMode(mode: number, showToast = false): void {
    this.cameraMode = mode;
    const strings = t(this.lang);
    const modes: [string, string][] = [
      [strings.camChaseFar, strings.camShortFar],
      [strings.camChaseClose, strings.camShortClose],
      [strings.camOverview, strings.camShortOverview],
      [strings.camCockpit, strings.camShortCockpit],
      [strings.camHood, strings.camShortHood],
    ];
    const [fullLabel, shortLabel] = modes[this.cameraMode];
    this.camFullEl.textContent = fullLabel;
    this.camShortEl.textContent = shortLabel;
    this.camBtnEl.title = `${fullLabel} (C)`;
    this.camBtnEl.setAttribute('aria-label', `${fullLabel} (C)`);

    if (showToast) this.showToast(fullLabel);
  }

  showToast(text: string, ms = 1800): void {
    this.camToastEl.textContent = text;
    this.camToastEl.classList.add('visible');
    if (this.camToastTimer !== null) {
      window.clearTimeout(this.camToastTimer);
    }
    this.camToastTimer = window.setTimeout(() => {
      this.camToastEl.classList.remove('visible');
      this.camToastTimer = null;
    }, ms);
  }

  show(): void {
    this.lastMapTime = -Infinity;
    this.lastMapState = undefined;
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.touchInput.throttle = 0;
    this.touchInput.steer = 0;
    this.touchInput.brake = false;
    this.touchInput.pitch = 0;
    if (this.camToastTimer !== null) {
      window.clearTimeout(this.camToastTimer);
      this.camToastTimer = null;
    }
    this.camToastEl.classList.remove('visible');
  }

  update(p: HudUpdateParams): void {
    this.updateDial(p.speedKmh, p.maxSpeedKmh && p.maxSpeedKmh > 0 ? p.maxSpeedKmh : 120);
    this.offRoadEl.classList.toggle('hidden', !p.isOffRoad);
    write(this.coinsEl, String(p.coins));
    write(this.timerEl, p.discoveredText ? `${p.timeText} · ${p.discoveredText}` : p.timeText);
    this.timerEl.classList.toggle('urgent', p.timeUrgent);
    write(this.missionEl, p.missionLabel);

    const fill = (bar: HTMLElement, percent: number) => {
      const width = `${Math.max(0, Math.min(100, percent)).toFixed(1)}%`;
      if (bar.style.width === width) return;
      bar.style.width = width;
      bar.style.background = percent > 50 ? 'var(--accent)' : percent > 25 ? 'var(--gold)' : 'var(--hot)';
    };
    this.integrityWrap.classList.toggle('hidden', p.parcelsPct === null);
    if (p.parcelsPct !== null) {
      write(this.integrityLabelEl, t(this.lang).parcelIntegrity);
      fill(this.integrityFillEl, p.parcelsPct);
    }
    write(this.healthValueEl, `${Math.ceil(p.healthPct)}%`);
    fill(this.healthFillEl, p.healthPct);
    this.healthEl.classList.toggle('critical', p.healthPct <= 25);
    this.healthEl.classList.toggle('wrecked', p.healthPct <= 0 && !this.flying);
    this.repairEl.classList.toggle('hidden', p.healthPct >= 100 && !this.flying);
    if (p.flight) {
      const { altitude, lever, climb, warning } = p.flight;
      write(this.flightEls.alt, `${Math.round(altitude)} m`);
      write(this.flightEls.climb, climb > 2 ? '▲' : climb < -2 ? '▼' : '');
      write(this.flightEls.power, `${Math.round(lever * 100)}%`);
      this.flightEls.fill.style.transform = `scaleX(${lever.toFixed(2)})`;
      write(this.flightEls.warning, warning ?? '');
    }
    this.flightEls.warning.classList.toggle('hidden', !p.flight?.warning);
    if (p.healthPct < 100 && !this.flying) {
      const { spot } = nearestShop(this.shops, p.playerX, p.playerZ);
      const away = Math.hypot(spot.x - p.playerX, spot.z - p.playerZ);
      write(this.repairDistEl, away >= 1000 ? `${(away / 1000).toFixed(1)} km` : `${Math.round(away / 10) * 10} m`);
    }

    if (p.nearbyPlaceName) {
      if (this.areaBadgeEl.dataset.place !== p.nearbyPlaceName) {
        this.areaBadgeEl.dataset.place = p.nearbyPlaceName;
        this.areaBadgeEl.innerHTML = icon('pin');
        this.areaBadgeEl.append(p.nearbyPlaceName);
      }
      this.areaBadgeEl.classList.remove('hidden');
    } else {
      this.areaBadgeEl.classList.add('hidden');
    }

    if (p.targetName && p.targetX !== null && p.targetZ !== null) {
      this.root.classList.remove('no-target');
      write(this.targetEl, p.targetName);
      const dx = p.targetX - p.playerX;
      const dz = p.targetZ - p.playerZ;
      const dist = Math.hypot(dx, dz);
      write(this.distEl, dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${Math.round(dist)} m`);

      // Relative angle from vehicle forward (-Z rotated by heading)
      const worldAngle = Math.atan2(-dx, -dz);
      const rel = worldAngle - p.playerHeading;
      this.arrowEl.style.transform = `rotate(${(-rel * 180) / Math.PI}deg)`;
      this.arrowEl.style.opacity = '1';
    } else {
      this.root.classList.add('no-target');
      write(this.targetEl, t(this.lang).tapPlaceWaypoint);
      write(this.distEl, '');
      this.arrowEl.style.opacity = '0.35';
    }

    const now = performance.now();
    const last = this.lastMapState;
    const dirty = !last || last.routePoints !== p.routePoints || last.targetX !== p.targetX ||
      last.targetZ !== p.targetZ || (last.healthPct < 100) !== (p.healthPct < 100) || Math.hypot(last.playerX - p.playerX, last.playerZ - p.playerZ) >= 0.45 ||
      1 - Math.cos(last.playerHeading - p.playerHeading) > 0.000015;
    if (dirty && now - this.lastMapTime >= 46) {
      this.lastMapTime = now;
      this.lastMapState = p;
      this.drawMinimap(p);
    }
  }

  private updateDial(signedKmh: number, max: number): void {
    if (max !== this.dialMax) {
      this.dialMax = max;
      this.shownSpeed = NaN;
      this.dialScaleEl.innerHTML = dialScale(max);
    }
    const speed = Math.abs(signedKmh);
    const rounded = Math.round(speed);
    const gear = signedKmh < -1.5 ? 'R' : speed < 1 ? 'P' : 'D';
    if (this.gearEl.textContent !== gear) this.gearEl.textContent = gear;
    // Tenths of a km/h are enough to look smooth and skip most redundant style work
    const fine = Math.round(speed * 5) / 5;
    if (fine === this.shownSpeed) return;
    this.shownSpeed = fine;
    this.speedEl.textContent = String(rounded);
    const share = Math.min(1, speed / max);
    this.speedFillEl.style.strokeDasharray = `${(share * 100).toFixed(2)} 100`;
    this.speedFillEl.classList.toggle('redline', share > 0.82);
    const [x, y] = dialPoint(share, DIAL.radius);
    this.speedTipEl.setAttribute('cx', x.toFixed(2));
    this.speedTipEl.setAttribute('cy', y.toFixed(2));
  }

  private drawMinimap(p: HudUpdateParams): void {
    const ctx = this.minimapCtx;
    const size = this.minimapCanvas.width;
    const half = size * 0.5;
    // Look further ahead the faster the car goes
    this.mapRange += (210 + Math.min(230, Math.abs(p.speedKmh) * 2.1) + (p.flight ? 160 + p.flight.altitude * 0.5 : 0) - this.mapRange) * 0.12;
    const scale = half / this.mapRange;

    ctx.fillStyle = MAP_COLORS.land;
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(half, half * 1.24); // the car sits low, so more of the road ahead is visible
    ctx.rotate(p.playerHeading);
    this.painter.paint(ctx, p.playerX, p.playerZ, scale, this.mapRange * 1.75, MAP_DENSITY);
    if (p.routePoints) this.painter.route(ctx, p.routePoints, p.playerX, p.playerZ, scale, 5 * MAP_DENSITY);

    const reach = half * 1.8;
    for (const place of this.places) {
      const x = (place.x - p.playerX) * scale;
      const z = (place.z - p.playerZ) * scale;
      if (x * x + z * z > reach * reach) continue;
      ctx.fillStyle = getAmenityColorHex(place.amenity);
      ctx.strokeStyle = MAP_COLORS.casing;
      ctx.lineWidth = 1.4 * MAP_DENSITY;
      ctx.beginPath();
      ctx.arc(x, z, 3.4 * MAP_DENSITY, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();
    }
    ctx.restore();

    // Repair shops stay upright; a damaged car also sees at the rim which way the nearest one is
    const nearest = p.healthPct < 100 ? nearestShop(this.shops, p.playerX, p.playerZ) : null;
    for (const shop of this.shops) {
      const [cos, sin] = [Math.cos(p.playerHeading), Math.sin(p.playerHeading)];
      const [dx, dz] = [(shop.spot.x - p.playerX) * scale, (shop.spot.z - p.playerZ) * scale];
      let x = half + dx * cos - dz * sin;
      let y = half * 1.24 + dx * sin + dz * cos;
      const rim = half - 13 * MAP_DENSITY;
      const away = Math.hypot(x - half, y - half);
      if (away > rim) {
        if (shop !== nearest) continue;
        x = half + (x - half) / away * rim;
        y = half + (y - half) / away * rim;
      }
      drawShopBadge(ctx, x, y, 8.5 * MAP_DENSITY);
    }

    // A jet always sees at the rim which way its runway lies
    if (this.flying && this.painter.runway) {
      const { a, b } = this.painter.runway;
      const [cos, sin] = [Math.cos(p.playerHeading), Math.sin(p.playerHeading)];
      const [dx, dz] = [((a.x + b.x) / 2 - p.playerX) * scale, ((a.z + b.z) / 2 - p.playerZ) * scale];
      const [x, y] = [dx * cos - dz * sin, half * 0.24 + dx * sin + dz * cos];
      const away = Math.hypot(x, y);
      const rim = half - 14 * MAP_DENSITY;
      if (away > rim) {
        ctx.save();
        ctx.translate(half + x / away * rim, half + y / away * rim);
        ctx.fillStyle = MAP_COLORS.route;
        ctx.beginPath();
        ctx.arc(0, 0, 9 * MAP_DENSITY, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(p.playerHeading - Math.atan2(-(b.x - a.x), -(b.z - a.z)));
        ctx.fillStyle = MAP_COLORS.casing;
        ctx.fillRect(-2.6 * MAP_DENSITY, -6 * MAP_DENSITY, 5.2 * MAP_DENSITY, 12 * MAP_DENSITY);
        ctx.fillStyle = '#ffffff';
        for (const at of [-4.2, -0.8, 2.6]) ctx.fillRect(-0.5 * MAP_DENSITY, at * MAP_DENSITY, MAP_DENSITY, 1.9 * MAP_DENSITY);
        ctx.restore();
      }
    }

    if (p.targetX !== null && p.targetZ !== null) {
      // Pins stay upright, and slide along the rim while the target is off the map
      const cos = Math.cos(p.playerHeading);
      const sin = Math.sin(p.playerHeading);
      const dx = (p.targetX - p.playerX) * scale;
      const dz = (p.targetZ - p.playerZ) * scale;
      let x = half + dx * cos - dz * sin;
      let y = half * 1.24 + dx * sin + dz * cos;
      const rim = half - 15 * MAP_DENSITY;
      const away = Math.hypot(x - half, y - half);
      if (away > rim) {
        x = half + (x - half) / away * rim;
        y = half + (y - half) / away * rim;
      }
      drawPin(ctx, x, y + 8 * MAP_DENSITY, 11 * MAP_DENSITY);
    }
    drawCar(ctx, half, half * 1.24, 0, 9 * MAP_DENSITY);
    this.northEl.style.transform = `rotate(${(p.playerHeading * 180) / Math.PI}deg)`;
  }
}
