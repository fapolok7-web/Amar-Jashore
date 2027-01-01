import { VEHICLES, getVehicleSpec, type VehicleSpec } from '../game/vehicle';
import { glbVehicles } from '../game/glbVehicleLoader';
import { CEILING } from '../game/aircraft';
import type { ResolvedMission } from '../game/missions';
import { isMissionUnlocked } from '../game/missions';
import type { WorldPlace } from '../world/places';
import { getAmenityColorHex } from '../world/places';
import {
  STRADA_COLORS,
  resolveColorHex,
  type GameSettings,
  type LiveryId,
  type PaintColorId,
  type PaintFinish,
  type SaveData,
  type TimeOfDay,
  type WheelFinish,
} from '../store/save';
import { t, type Translations } from '../i18n/translations';
import { icon, stars, type IconName } from './icons';
import { usesTouch } from './phoneView';

export type ScreenName =
  | 'splash'
  | 'home'
  | 'missions'
  | 'garage'
  | 'settings'
  | 'details'
  | 'playing'
  | 'pause'
  | 'result';

export interface ResultData {
  success: boolean;
  missionTitle: string;
  elapsedSec: number;
  stars: number;
  coinsEarned: number;
  reason?: string;
  hasNext: boolean;
}

export interface UIActions {
  onOpenWorld: () => void;
  onStartFreeOrFirst: () => void;
  onContinue: () => void;
  onNavigate: (screen: ScreenName) => void;
  onExit: () => void;
  onPlayMission: (missionId: string) => void;
  onSelectVehicle: (vehicleId: string) => void;
  onUnlockVehicle: (vehicleId: string) => boolean;
  onSelectColor: (color: string) => void;
  onSelectLivery: (livery: LiveryId) => void;
  onSelectFinish: (finish: PaintFinish) => void;
  onSelectWheelFinish: (wheel: WheelFinish) => void;
  onImportGlb: (vehicleId: string, file: File) => Promise<boolean>;
  onClearGlb: (vehicleId: string) => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onResetProgress: () => void;
  onResume: () => void;
  onRestart: () => void;
  onNextMission: () => void;
}

export class GameScreens {
  readonly root: HTMLElement;
  private readonly panelContainer: HTMLElement;
  private readonly exitToast: HTMLElement;

  private save: SaveData;
  private missions: ResolvedMission[] = [];
  private places: WorldPlace[] = [];
  private currentScreen: ScreenName = 'splash';
  private homeSeen = false;
  private lastResult: ResultData | null = null;
  private readonly actions: UIActions;

  constructor(initialSave: SaveData, actions: UIActions) {
    this.save = initialSave;
    this.actions = actions;

    this.root = document.createElement('div');
    this.root.className = 'ui-layer';

    this.panelContainer = document.createElement('div');
    this.panelContainer.className = 'screen-container hidden';

    this.exitToast = document.createElement('div');
    this.exitToast.className = 'exit-modal hidden';

    this.root.appendChild(this.panelContainer);
    this.root.appendChild(this.exitToast);
  }

  setContextData(missions: ResolvedMission[], places: WorldPlace[]): void {
    this.missions = missions;
    this.places = places;
  }

  setSave(save: SaveData): void {
    this.save = save;
  }

  showExitFallback(): void {
    const strings = t(this.save.settings.language);
    this.exitToast.innerHTML = `
      <div class="menu-card exit-card">
        <h2>${strings.exit}</h2>
        <p>${strings.exitMessage}</p>
        <button class="ui-btn primary" id="exit-ok">${strings.close}</button>
      </div>
    `;
    this.exitToast.classList.remove('hidden');
    this.exitToast.querySelector('#exit-ok')?.addEventListener('click', () => {
      this.exitToast.classList.add('hidden');
    });
  }

  showScreen(screen: ScreenName, resultData?: ResultData): void {
    this.currentScreen = screen;
    this.panelContainer.classList.toggle('landing-screen', screen === 'home');
    this.panelContainer.classList.toggle('over-game', screen === 'pause' || screen === 'result');
    this.panelContainer.classList.toggle('garage-screen', screen === 'garage');
    if (resultData) this.lastResult = resultData;


    if (screen === 'playing') {
      this.panelContainer.classList.add('hidden');
      this.panelContainer.innerHTML = '';
      return;
    }

    this.panelContainer.classList.remove('hidden');
    switch (screen) {
      case 'home':
        this.renderHome();
        break;
      case 'missions':
        this.renderMissions();
        break;
      case 'garage':
        this.renderGarage();
        break;
      case 'settings':
        this.renderSettings();
        break;
      case 'details':
        this.renderDetails();
        break;
      case 'pause':
        this.renderPause();
        break;
      case 'result':
        this.renderResult();
        break;
    }
  }

  getScreen(): ScreenName {
    return this.currentScreen;
  }

  private renderHome(): void {
    const { language: lang, timeOfDay: tod } = this.save.settings;
    const s = t(lang);
    const bn = lang === 'bn';
    const number = new Intl.NumberFormat(bn ? 'bn-BD' : 'en-US');
    const done = this.missions.filter((m) => this.save.missionProgress[m.config.id]?.completed).length;
    const found = this.save.discoveredPlaces.length;
    const count = (value: number, total: number) => `${number.format(value)}/${number.format(total)}`;
    const tiles: { id: string; art: IconName; title: string; note: string }[] = [
      { id: 'missions', art: 'flag', title: s.missions, note: count(done, this.missions.length) + (bn ? ' শেষ' : ' complete') },
      { id: 'garage', art: 'car', title: s.garage, note: `${number.format(VEHICLES.length)} ${bn ? 'টি বাহন' : 'vehicles'}` },
      { id: 'details', art: 'pin', title: s.placesTitle, note: count(found, this.places.length) + (bn ? ' পাওয়া গেছে' : ' found') },
      { id: 'settings', art: 'gear', title: s.settings, note: s[this.save.settings.graphics] + (bn ? ' গ্রাফিক্স' : ' graphics') },
    ];

    // The entrance plays once per visit; changing a setting must not replay it
    this.panelContainer.classList.toggle('settled', this.homeSeen);
    this.homeSeen = true;
    this.panelContainer.innerHTML = `
      <div class="home" lang="${lang}">
        <header class="home-top">
          <div class="home-tools">
            <span class="coin-pill" title="${s.coins}">${icon('coin')}${number.format(this.save.coins)}</span>
            <div class="segmented" role="group" aria-label="${s.atmosphere}">
              ${(['day', 'golden', 'night', 'rain'] as const).map((name) => `
                <button data-home-tod="${name}" class="${name === tod ? 'active' : ''}" aria-pressed="${name === tod}" aria-label="${s[name]}" title="${s[name]}">${icon(name)}</button>`).join('')}
            </div>
            <button class="tool-btn" id="home-quick-lang">${bn ? 'English' : 'বাংলা'}</button>
            <button class="tool-btn square" id="home-exit" aria-label="${s.exit}" title="${s.exit}">${icon('exit')}</button>
          </div>
        </header>
        <section class="home-hero">
          <h1 aria-label="${s.gameTitle}"><span><b>${bn ? 'আমার' : 'Amar'}</b></span><span><b class="accent">${bn ? 'যশোর' : 'Jashore'}</b></span></h1>
          <p>${bn
            ? 'শহরের আসল রাস্তা, আসল মোড়। স্টিয়ারিং এবার আপনার হাতে।'
            : 'The real streets of Jashore, mapped corner by corner. You have the wheel.'}</p>
          <div class="home-actions">
            <button class="cta" id="home-openworld">${icon('play')}${bn ? 'ড্রাইভ শুরু করুন' : 'Start driving'}</button>
            <button class="cta ghost" id="home-continue">${this.save.hasStarted ? (bn ? 'পরের মিশন' : 'Next mission') : s.start}${icon('right')}</button>
          </div>
        </section>
        <aside class="home-car" id="home-car" aria-live="polite"></aside>
        <nav class="home-tiles" aria-label="${bn ? 'গেম মেনু' : 'Game menu'}">
          ${tiles.map((tile) => `
            <button class="tile" data-home-nav="${tile.id}">${icon(tile.art)}<span><strong>${tile.title}</strong><small>${tile.note}</small></span></button>`).join('')}
        </nav>
        <footer class="home-foot">
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">${s.osmAttribution}</a>
          <span>${bn ? (usesTouch() ? 'গাড়ি ঘোরাতে আঙুল দিয়ে টানুন' : 'গাড়ি ঘোরাতে মাউস দিয়ে টানুন') : 'Drag to turn the car'}</span>
        </footer>
      </div>
    `;

    this.renderHomeCar();
    const find = (selector: string) => this.panelContainer.querySelector(selector);
    find('#home-openworld')?.addEventListener('click', this.actions.onOpenWorld);
    find('#home-continue')?.addEventListener('click', this.save.hasStarted ? this.actions.onContinue : this.actions.onStartFreeOrFirst);
    find('#home-exit')?.addEventListener('click', this.actions.onExit);
    this.panelContainer.querySelectorAll<HTMLElement>('[data-home-nav]').forEach((tile) => {
      tile.addEventListener('click', () => this.actions.onNavigate(tile.dataset.homeNav as ScreenName));
    });
    this.panelContainer.querySelectorAll<HTMLElement>('[data-home-tod]').forEach((button) => {
      button.addEventListener('click', () => {
        this.actions.onUpdateSettings({ timeOfDay: button.dataset.homeTod as TimeOfDay });
        this.renderHome();
      });
    });
    find('#home-quick-lang')?.addEventListener('click', () => {
      this.actions.onUpdateSettings({ language: bn ? 'en' : 'bn' });
      this.renderHome();
    });
  }

  /** Vehicle picker on the title screen: name, performance and paint of the car on the road behind it. */
  private renderHomeCar(turned = 0): void {
    const host = this.panelContainer.querySelector<HTMLElement>('#home-car');
    if (!host) return;
    const lang = this.save.settings.language;
    const s = t(lang);
    const bn = lang === 'bn';
    const number = new Intl.NumberFormat(bn ? 'bn-BD' : 'en-US', { maximumFractionDigits: 1 });
    const index = Math.max(0, VEHICLES.findIndex((v) => v.id === this.save.selectedVehicle));
    const vehicle = VEHICLES[index];
    const paint = resolveColorHex(this.save.selectedColor).toLowerCase();
    const jet = vehicle.kind === 'jet'; // measured against itself, or every car's bar would shrink to nothing
    const best = (read: (v: VehicleSpec) => number) => Math.max(...VEHICLES.filter((v) => (v.kind === 'jet') === jet).map(read));
    const stat = (label: string, value: number, top: number, text: string) => `
      <div class="stat"><span>${label}</span><b>${text}</b><i style="--fill:${(value / top).toFixed(3)}"></i></div>`;
    host.innerHTML = `
      <div class="car-name" style="--from:${turned * 24}px">
        <button class="tool-btn square" id="car-prev" aria-label="${bn ? 'আগের গাড়ি' : 'Previous vehicle'}">${icon('left')}</button>
        <h2>${bn ? vehicle.nameBn : vehicle.name}</h2>
        <button class="tool-btn square" id="car-next" aria-label="${bn ? 'পরের গাড়ি' : 'Next vehicle'}">${icon('right')}</button>
      </div>
      <div class="car-stats">
        ${stat(bn ? 'সর্বোচ্চ গতি' : 'Top speed', vehicle.maxSpeedKmh, best((v) => v.maxSpeedKmh), `${number.format(vehicle.maxSpeedKmh)} ${s.speedUnit}`)}
        ${stat(bn ? 'ত্বরণ' : 'Acceleration', vehicle.accel, best((v) => v.accel), `${number.format(vehicle.accel)} m/s²`)}
        ${jet ? stat(s.altitude, CEILING, CEILING, `${number.format(CEILING)} m`) : stat(bn ? 'গ্রিপ' : 'Grip', vehicle.grip, best((v) => v.grip), `${number.format(vehicle.grip)} g`)}
      </div>
      <div class="car-paint">
        ${jet ? '' : (Object.entries(STRADA_COLORS) as [PaintColorId, { hex: string; labelKey: string }][]).map(([id, info]) => {
          const label = s[info.labelKey as keyof Translations];
          const active = paint === info.hex.toLowerCase() || paint === id;
          return `<button class="color-swatch ${active ? 'active' : ''}" style="background:${info.hex}" data-home-color="${info.hex}" title="${label}" aria-label="${label}" aria-pressed="${active}"></button>`;
        }).join('')}
      </div>
    `;
    const step = (direction: number) => {
      this.actions.onSelectVehicle(VEHICLES[(index + direction + VEHICLES.length) % VEHICLES.length].id);
      this.renderHomeCar(direction);
    };
    host.querySelector('#car-prev')?.addEventListener('click', () => step(-1));
    host.querySelector('#car-next')?.addEventListener('click', () => step(1));
    host.querySelectorAll<HTMLElement>('[data-home-color]').forEach((swatch) => {
      swatch.addEventListener('click', () => {
        this.actions.onSelectColor(swatch.dataset.homeColor!);
        this.renderHomeCar();
      });
    });
  }

  private renderMissions(): void {
    const lang = this.save.settings.language;
    const s = t(lang);

    const cardsHtml = this.missions
      .map((m) => {
        const unlocked = isMissionUnlocked(m.config, this.save);
        const rec = this.save.missionProgress[m.config.id];
        const title = lang === 'bn' ? m.config.titleBn : m.config.titleEn;
        const desc = lang === 'bn' ? m.config.descBn : m.config.descEn;
        const bestStr = rec?.bestTimeSec ? `${s.bestTime}: ${rec.bestTimeSec.toFixed(1)}s` : '';
        const timeStr = m.config.timeLimitSec > 0 ? `${m.config.timeLimitSec}s` : s.noLimit;

        return `
          <div class="item-card ${unlocked ? '' : 'locked'}">
            <div class="item-head">
              <span class="mission-type-pill">${m.config.type.toUpperCase()}</span>
              ${stars(rec?.stars ?? 0)}
            </div>
            <h3>${title}</h3>
            <p>${desc}</p>
            <div class="item-meta">
              <span>${icon('clock')}${timeStr}</span>
              <span>${icon('coin')}+${m.config.rewardCoins}</span>
              ${bestStr ? `<span>${bestStr}</span>` : ''}
            </div>
            <div class="item-actions">
              ${
                unlocked
                  ? `<button class="ui-btn primary" data-play-mission="${m.config.id}">${icon('play')}${s.play}</button>`
                  : `<span class="lock-badge">${icon('lock')}${s.locked}</span>`
              }
            </div>
          </div>
        `;
      })
      .join('');

    this.panelContainer.innerHTML = `
      <div class="menu-card wide">
        <div class="card-header">
          <h2>${s.missions}</h2>
          <div class="header-right">
            <span class="coin-pill">${icon('coin')}${this.save.coins}</span>
            <button class="ui-btn secondary" id="btn-back">${icon('back')}${s.back}</button>
          </div>
        </div>
        <div class="card-grid">${cardsHtml}</div>
      </div>
    `;

    this.panelContainer.querySelector('#btn-back')?.addEventListener('click', () => this.actions.onNavigate('home'));
    this.panelContainer.querySelectorAll('[data-play-mission]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.playMission!;
        this.actions.onPlayMission(id);
      });
    });
  }

  private renderGarage(): void {
    const prevScrollEl = this.panelContainer.querySelector<HTMLElement>('.garage-scroll');
    const prevScrollTop = prevScrollEl ? prevScrollEl.scrollTop : 0;

    const lang = this.save.settings.language;
    const s = t(lang);
    const activeVehicle = getVehicleSpec(this.save.selectedVehicle);
    const activeVehicleName = lang === 'bn' ? activeVehicle.nameBn : activeVehicle.name;
    const activeHex = resolveColorHex(this.save.selectedColor).toLowerCase();

    const renderVehicleCard = (v: VehicleSpec) => {
      const owned = true;
      const equipped = this.save.selectedVehicle === v.id;
      const name = lang === 'bn' ? v.nameBn : v.name;
      const canBuy = true;
      const priceLabel = s.free;

      let btnHtml = '';
      if (equipped) {
        btnHtml = `<button class="ui-btn accent garage-card-btn" disabled>${s.equipped}</button>`;
      } else if (owned) {
        btnHtml = `<button class="ui-btn primary garage-card-btn" data-equip="${v.id}">${s.equip}</button>`;
      } else {
        btnHtml = `<button class="ui-btn ${canBuy ? 'primary' : 'secondary'} garage-card-btn" data-buy="${v.id}">${s.buyFor} ${icon('coin')} ${v.price}</button>`;
      }

      return `
        <div class="item-card garage-vehicle-card ${equipped ? 'active' : ''} ${v.category === 'strada' ? 'is-strada' : ''}">
          <div class="garage-card-head">
            <h3>${name}</h3>
            ${v.category === 'strada' ? '<span class="strada-badge">STRADA</span>' : ''}
          </div>
          <div class="item-meta">
            <span>${v.maxSpeedKmh} ${s.speedUnit}</span>
            <span>${priceLabel}</span>
          </div>
          <div class="item-actions">${btnHtml}</div>
        </div>
      `;
    };

    const stradaHtml = VEHICLES.filter((v) => v.category === 'strada').map(renderVehicleCard).join('');
    const jashoreHtml = VEHICLES.filter((v) => v.category === 'jashore').map(renderVehicleCard).join('');

    const aircraftHtml = VEHICLES.filter((v) => v.category === 'aircraft').map(renderVehicleCard).join('');

    let activeColorLabel = '';
    const colorsHtml = (Object.entries(STRADA_COLORS) as [PaintColorId, { hex: string; labelKey: string }][])
      .map(([id, info]) => {
        const active =
          activeHex === info.hex.toLowerCase() || this.save.selectedColor.toLowerCase() === id;
        const label = s[info.labelKey as keyof Translations];
        if (active) activeColorLabel = label;
        return `<button class="color-swatch ${active ? 'active' : ''}" style="background:${info.hex}" data-color="${info.hex}" title="${label}" aria-label="${label}"></button>`;
      })
      .join('');

    const liveries: { id: LiveryId; label: string }[] = [
      { id: 'plain', label: s.liveryPlain },
      { id: 'twin_stripe', label: s.liveryTwin },
      { id: 'targa', label: s.liveryTarga },
      { id: 'tricolore', label: s.liveryTricolore },
    ];
    const liveryHtml = liveries
      .map(
        (l) =>
          `<button class="design-pill ${this.save.selectedLivery === l.id ? 'active' : ''}" data-livery="${l.id}">${l.label}</button>`,
      )
      .join('');

    const finishes: { id: PaintFinish; label: string }[] = [
      { id: 'gloss', label: s.finishGloss },
      { id: 'satin', label: s.finishSatin },
      { id: 'pearl', label: s.finishPearl },
    ];
    const finishHtml = finishes
      .map(
        (f) =>
          `<button class="design-pill ${this.save.selectedFinish === f.id ? 'active' : ''}" data-finish="${f.id}">${f.label}</button>`,
      )
      .join('');

    const wheelFinishes: { id: WheelFinish; label: string }[] = [
      { id: 'factory', label: s.wheelFactory },
      { id: 'silver', label: s.wheelSilver },
      { id: 'bronze', label: s.wheelBronze },
      { id: 'graphite', label: s.wheelGraphite },
    ];
    const wheelHtml = wheelFinishes
      .map(
        (w) =>
          `<button class="design-pill ${this.save.selectedWheelFinish === w.id ? 'active' : ''}" data-wheel="${w.id}">${w.label}</button>`,
      )
      .join('');

    this.panelContainer.innerHTML = `
      <aside class="garage-drawer" aria-label="${s.garage}">
        <div class="card-header garage-drawer-header">
          <h2>${s.garage}</h2>
          <div class="header-right">
            <span class="coin-pill">${icon('coin')}${this.save.coins}</span>
            <button class="ui-btn secondary" id="btn-back">${icon('back')}${s.back}</button>
          </div>
        </div>
        <div class="garage-scroll">
          <div class="garage-group">
            <div class="section-label strada-section-label">${s.stradaSeries}</div>
            <div class="garage-vehicle-rail">${stradaHtml}</div>
          </div>
          <div class="garage-group">
            <div class="section-label">${s.jashoreFleet}</div>
            <div class="garage-vehicle-rail">${jashoreHtml}</div>
          </div>
          <div class="garage-group">
            <div class="section-label">${s.aircraft}</div>
            <div class="garage-vehicle-rail">${aircraftHtml}</div>
          </div>
          <div class="garage-design-section"${activeVehicle.kind === 'jet' ? ' style="display:none"' : ''}>
            <div class="section-label">${s.selectPaint}${activeColorLabel ? ` · <span class="active-design-val">${activeColorLabel}</span>` : ''}</div>
            <div class="color-row">${colorsHtml}</div>
            <div class="section-label">${s.selectLivery}</div>
            <div class="design-pill-row">${liveryHtml}</div>
            <div class="section-label">${s.selectFinish}</div>
            <div class="design-pill-row">${finishHtml}</div>
            <div class="section-label">${s.selectWheels}</div>
            <div class="design-pill-row">${wheelHtml}</div>
            <div class="section-label">3D Model (.GLB / .GLTF)</div>
            <div class="design-pill-row" style="grid-template-columns: 1fr auto;">
              <label class="ui-btn secondary" style="text-align:center;cursor:pointer;">
                ${icon('upload')}${s.importGlb}
                <input type="file" id="garage-glb-input" accept=".glb,.gltf" hidden />
              </label>
              ${
                glbVehicles.hasModel(this.save.selectedVehicle)
                  ? `<button class="ui-btn secondary" id="garage-glb-reset">${s.importGlbReset}</button>`
                  : ''
              }
            </div>
          </div>
          <div class="garage-msg" id="garage-msg"></div>
        </div>
      </aside>
      <div class="garage-preview-badge" aria-live="polite">
        <span class="preview-dot" aria-hidden="true"></span>
        <div>
          <small>${s.livePreview}</small>
          <strong>${activeVehicleName} · ${activeVehicle.maxSpeedKmh} ${s.speedUnit}</strong>
        </div>
      </div>
    `;

    const nextScrollEl = this.panelContainer.querySelector<HTMLElement>('.garage-scroll');
    if (nextScrollEl && prevScrollTop > 0) {
      nextScrollEl.scrollTop = prevScrollTop;
    }

    this.panelContainer.querySelector('#btn-back')?.addEventListener('click', () => this.actions.onNavigate('home'));
    this.panelContainer.querySelector('#garage-glb-input')?.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      const msg = this.panelContainer.querySelector<HTMLElement>('#garage-msg');
      void this.actions.onImportGlb(this.save.selectedVehicle, file).then((ok) => {
        if (ok) {
          this.renderGarage();
          const nextMsg = this.panelContainer.querySelector<HTMLElement>('#garage-msg');
          if (nextMsg) nextMsg.textContent = s.glbLoaded;
        } else if (msg) {
          msg.textContent = s.glbFailed;
        }
      });
    });
    this.panelContainer.querySelector('#garage-glb-reset')?.addEventListener('click', () => {
      this.actions.onClearGlb(this.save.selectedVehicle);
      this.renderGarage();
    });
    this.panelContainer.querySelectorAll('[data-color]').forEach((el) => {
      el.addEventListener('click', () => {
        this.actions.onSelectColor((el as HTMLElement).dataset.color!);
        this.renderGarage();
      });
    });
    this.panelContainer.querySelectorAll('[data-livery]').forEach((el) => {
      el.addEventListener('click', () => {
        this.actions.onSelectLivery((el as HTMLElement).dataset.livery as LiveryId);
        this.renderGarage();
      });
    });
    this.panelContainer.querySelectorAll('[data-finish]').forEach((el) => {
      el.addEventListener('click', () => {
        this.actions.onSelectFinish((el as HTMLElement).dataset.finish as PaintFinish);
        this.renderGarage();
      });
    });
    this.panelContainer.querySelectorAll('[data-wheel]').forEach((el) => {
      el.addEventListener('click', () => {
        this.actions.onSelectWheelFinish((el as HTMLElement).dataset.wheel as WheelFinish);
        this.renderGarage();
      });
    });
    this.panelContainer.querySelectorAll('[data-equip]').forEach((el) => {
      el.addEventListener('click', () => {
        this.actions.onSelectVehicle((el as HTMLElement).dataset.equip!);
        this.renderGarage();
      });
    });
    this.panelContainer.querySelectorAll('[data-buy]').forEach((el) => {
      el.addEventListener('click', () => {
        const ok = this.actions.onUnlockVehicle((el as HTMLElement).dataset.buy!);
        if (!ok) {
          const msg = this.panelContainer.querySelector('#garage-msg');
          if (msg) msg.textContent = s.notEnoughCoins;
        } else {
          this.renderGarage();
        }
      });
    });
  }

  private renderSettings(returnToPause = false): void {
    const cfg = this.save.settings;
    const s = t(cfg.language);

    this.panelContainer.innerHTML = `
      <div class="menu-card">
        <div class="card-header">
          <h2>${s.settings}</h2>
          <button class="ui-btn secondary" id="btn-back">${icon('back')}${s.back}</button>
        </div>
        <div class="settings-list">
          <div class="setting-row">
            <span>${s.music}</span>
            <button class="ui-btn ${cfg.music ? 'primary' : 'secondary'}" id="set-music">${cfg.music ? s.on : s.off}</button>
          </div>
          <div class="setting-row">
            <span>${s.sfx}</span>
            <button class="ui-btn ${cfg.sfx ? 'primary' : 'secondary'}" id="set-sfx">${cfg.sfx ? s.on : s.off}</button>
          </div>
          <div class="setting-row">
            <span>${s.graphics}</span>
            <div class="btn-group">
              ${(['low', 'medium', 'high'] as const)
                .map((g) => `<button class="ui-btn ${cfg.graphics === g ? 'primary' : 'secondary'}" data-gfx="${g}">${s[g]}</button>`)
                .join('')}
            </div>
          </div>
          <div class="setting-row">
            <span>${s.controlType}</span>
            <div class="btn-group">
              <button class="ui-btn ${cfg.controlType === 'buttons' ? 'primary' : 'secondary'}" data-ctrl="buttons">${s.buttons}</button>
              <button class="ui-btn ${cfg.controlType === 'wheel' ? 'primary' : 'secondary'}" data-ctrl="wheel">${s.wheel}</button>
            </div>
          </div>
          <div class="setting-row">
            <span>${s.sensitivity} (${cfg.sensitivity.toFixed(1)}x)</span>
            <input type="range" min="0.5" max="1.8" step="0.1" value="${cfg.sensitivity}" id="set-sens" />
          </div>
          <div class="setting-row">
            <span>${s.cameraDistance} (${cfg.cameraDistance.toFixed(1)}x)</span>
            <input type="range" min="0.7" max="1.5" step="0.1" value="${cfg.cameraDistance}" id="set-cam" />
          </div>
          <div class="setting-row">
            <span>${s.atmosphere}</span>
            <div class="btn-group tod-group">
              ${(['day', 'golden', 'night', 'rain'] as const)
                .map((tod) => `<button class="ui-btn ${cfg.timeOfDay === tod ? 'primary' : 'secondary'}" data-tod="${tod}">${s[tod]}</button>`)
                .join('')}
            </div>
          </div>
          <div class="setting-row">
            <span>${s.language}</span>
            <div class="btn-group">
              <button class="ui-btn ${cfg.language === 'en' ? 'primary' : 'secondary'}" data-lang="en">English</button>
              <button class="ui-btn ${cfg.language === 'bn' ? 'primary' : 'secondary'}" data-lang="bn">বাংলা</button>
            </div>
          </div>
          <div class="setting-row">
            <span>${s.resetProgress}</span>
            <button class="ui-btn danger" id="set-reset">${s.resetProgress}</button>
          </div>
        </div>
      </div>
    `;

    const rerender = () => this.renderSettings(returnToPause);
    this.panelContainer.querySelector('#btn-back')?.addEventListener('click', () => {
      this.actions.onNavigate(returnToPause ? 'pause' : 'home');
    });
    this.panelContainer.querySelector('#set-music')?.addEventListener('click', () => {
      this.actions.onUpdateSettings({ music: !cfg.music });
      rerender();
    });
    this.panelContainer.querySelector('#set-sfx')?.addEventListener('click', () => {
      this.actions.onUpdateSettings({ sfx: !cfg.sfx });
      rerender();
    });
    this.panelContainer.querySelectorAll('[data-gfx]').forEach((b) => {
      b.addEventListener('click', () => {
        this.actions.onUpdateSettings({ graphics: (b as HTMLElement).dataset.gfx as GameSettings['graphics'] });
        rerender();
      });
    });
    this.panelContainer.querySelectorAll('[data-ctrl]').forEach((b) => {
      b.addEventListener('click', () => {
        this.actions.onUpdateSettings({ controlType: (b as HTMLElement).dataset.ctrl as GameSettings['controlType'] });
        rerender();
      });
    });
    this.panelContainer.querySelector('#set-sens')?.addEventListener('input', (e) => {
      this.actions.onUpdateSettings({ sensitivity: parseFloat((e.target as HTMLInputElement).value) });
    });
    this.panelContainer.querySelector('#set-cam')?.addEventListener('input', (e) => {
      this.actions.onUpdateSettings({ cameraDistance: parseFloat((e.target as HTMLInputElement).value) });
    });
    this.panelContainer.querySelectorAll('[data-tod]').forEach((b) => {
      b.addEventListener('click', () => {
        this.actions.onUpdateSettings({ timeOfDay: (b as HTMLElement).dataset.tod as GameSettings['timeOfDay'] });
        rerender();
      });
    });
    this.panelContainer.querySelectorAll('[data-lang]').forEach((b) => {
      b.addEventListener('click', () => {
        this.actions.onUpdateSettings({ language: (b as HTMLElement).dataset.lang as GameSettings['language'] });
        rerender();
      });
    });
    this.panelContainer.querySelector('#set-reset')?.addEventListener('click', () => {
      if (window.confirm(s.resetConfirm)) {
        this.actions.onResetProgress();
        rerender();
      }
    });
  }

  private renderDetails(): void {
    const s = t(this.save.settings.language);
    const namedPlaces = this.places.filter((p) => !p.name.startsWith('(unnamed')).slice(0, 45);
    const placesHtml = namedPlaces
      .map(
        (p) => `
          <div class="place-row">
            <span class="place-dot" style="background:${getAmenityColorHex(p.amenity)}"></span>
            <span class="place-name">${p.name}</span>
            <span class="place-type">${p.amenity}</span>
          </div>
        `,
      )
      .join('');

    this.panelContainer.innerHTML = `
      <div class="menu-card wide">
        <div class="card-header">
          <h2>${s.details}</h2>
          <button class="ui-btn secondary" id="btn-back">${icon('back')}${s.back}</button>
        </div>
        <div class="details-scroll">
          <h3>${s.howToPlay}</h3>
          <p>${s.howToPlayBody}</p>
          <h3>${s.controlsTitle}</h3>
          <p>${usesTouch() ? s.controlsBodyTouch : s.controlsBody}</p>
          <h3>${s.placesInfoTitle} (${this.places.length})</h3>
          <div class="places-list">${placesHtml}</div>
          <h3>${s.aboutTitle}</h3>
          <p>${s.aboutBody}</p>
          <p class="osm-about-link">
            Map data: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">${s.osmAttribution}</a>
          </p>
          <p class="osm-about-link">
            Mujib Road, Daratana, Jail Road, Palbari Road, Arabpur Road, bypass, Chanchra Road, RN Road, Monihar crossing, Rail Road, station and New Market bypass buildings modelled after street photos by <a href="https://www.mapillary.com/app/user/Shafayat_808" target="_blank" rel="noopener noreferrer">Shafayat_808</a>,
            <a href="https://www.mapillary.com/app/user/mozammel" target="_blank" rel="noopener noreferrer">mozammel</a>
            and <a href="https://www.mapillary.com/app/user/SamsulArafin" target="_blank" rel="noopener noreferrer">SamsulArafin</a>
            on <a href="https://www.mapillary.com" target="_blank" rel="noopener noreferrer">Mapillary</a>,
            <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>; BAF Museum gate after photos by
            <a href="https://commons.wikimedia.org/wiki/Category:Jashore_Airport" target="_blank" rel="noopener noreferrer">Srabony56</a> , Jashore Junction after a photo by <a href="https://commons.wikimedia.org/wiki/File:%E0%A6%AF%E0%A6%B6%E0%A7%8B%E0%A6%B0_%E0%A6%9C%E0%A6%82%E0%A6%B6%E0%A6%A8.jpg" target="_blank" rel="noopener noreferrer">Reaid Hossain</a> and Monihar cinema after a photo by
            <a href="https://commons.wikimedia.org/wiki/File:Front_view_of_Monihar_Cinema_Hall.jpg" target="_blank" rel="noopener noreferrer">Emonkhan</a> on Wikimedia Commons, CC BY-SA 4.0
          </p>
          <p class="osm-about-link">
            Aircraft: <a href="https://sketchfab.com/3d-models/mig-29-fighter-jet-free-0a21787096244220b246ec8747e7b09c" target="_blank" rel="noopener noreferrer">MiG-29 - Fighter Jet - Free</a>
            by <a href="https://sketchfab.com/bohmerang" target="_blank" rel="noopener noreferrer">bohmerang</a>,
            <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0</a>, pictures made smaller for this game
          </p>
          <p class="osm-about-link">
            People: based on <a href="https://sketchfab.com/3d-models/20-npc-characters-pack-lowpoly-be953ba983844586895ef8caf303e3f4" target="_blank" rel="noopener noreferrer">20 NPC Characters Pack - Lowpoly</a>
            on Sketchfab (author named on that page), <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>, with new clothes, colours and fewer polygons. Police pickup modelled after a photo by
            <a href="https://commons.wikimedia.org/wiki/File:Bangladesh_Police_(DMP)_2nd_gen_Mitsubishi_L200_(26614784134).jpg" target="_blank" rel="noopener noreferrer">Shadman Samee</a>, CC BY-SA 2.0
          </p>
        </div>
      </div>
    `;

    this.panelContainer.querySelector('#btn-back')?.addEventListener('click', () => this.actions.onNavigate('home'));
  }

  private renderPause(): void {
    const s = t(this.save.settings.language);
    this.panelContainer.innerHTML = `
      <div class="menu-card compact">
        <h2>${s.pause}</h2>
        <p class="pause-tip">${usesTouch() ? s.pauseTipTouch : s.pauseTip}</p>
        <div class="stack-btns">
          <button class="ui-btn primary lg" id="pause-resume">${icon('play')}${s.resume}</button>
          <button class="ui-btn secondary" id="pause-restart">${icon('retry')}${s.restart}</button>
          <button class="ui-btn secondary" id="pause-settings">${icon('gear')}${s.settings}</button>
          <button class="ui-btn danger" id="pause-home">${icon('home')}${s.home}</button>
        </div>
      </div>
    `;

    this.panelContainer.querySelector('#pause-resume')?.addEventListener('click', this.actions.onResume);
    this.panelContainer.querySelector('#pause-restart')?.addEventListener('click', this.actions.onRestart);
    this.panelContainer.querySelector('#pause-settings')?.addEventListener('click', () => this.renderSettings(true));
    this.panelContainer.querySelector('#pause-home')?.addEventListener('click', () => this.actions.onNavigate('home'));
  }

  private renderResult(): void {
    const s = t(this.save.settings.language);
    const res = this.lastResult;
    if (!res) return;

    this.panelContainer.innerHTML = `
      <div class="menu-card compact">
        <h2 class="${res.success ? 'result-won' : 'result-lost'}">
          ${res.success ? s.missionComplete : s.missionFailed}
        </h2>
        <p class="result-subtitle">${res.missionTitle}</p>
        ${res.reason ? `<p class="result-reason">${res.reason}</p>` : ''}
        <div class="result-stars">${stars(res.success ? res.stars : 0)}</div>
        <div class="result-stats">
          <div>${s.timeTaken}: <strong>${res.elapsedSec.toFixed(1)}s</strong></div>
          <div>${s.earnedCoins}: <strong>+${res.coinsEarned}</strong></div>
        </div>
        <div class="stack-btns">
          ${res.success && res.hasNext ? `<button class="ui-btn primary lg" id="res-next">${s.nextMission}</button>` : ''}
          <button class="ui-btn accent" id="res-retry">${icon('retry')}${s.retry}</button>
          <button class="ui-btn secondary" id="res-home">${icon('home')}${s.home}</button>
        </div>
      </div>
    `;

    this.panelContainer.querySelector('#res-next')?.addEventListener('click', this.actions.onNextMission);
    this.panelContainer.querySelector('#res-retry')?.addEventListener('click', this.actions.onRestart);
    this.panelContainer.querySelector('#res-home')?.addEventListener('click', () => this.actions.onNavigate('home'));
  }
}
