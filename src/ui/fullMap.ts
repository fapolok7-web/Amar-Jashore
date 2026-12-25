import type { Point2D } from '../world/projection';
import type { WorldPlace } from '../world/places';
import { getAmenityColorHex } from '../world/places';
import type { Language } from '../store/save';
import { t } from '../i18n/translations';
import { icon } from './icons';
import { MAP_COLORS, drawCar, drawPin, drawShopBadge, type MapPainter } from './mapStyle';

const MIN_ZOOM = 0.025;
const MAX_ZOOM = 1.2;

export class FullMapModal {
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly search: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly named: WorldPlace[];
  private lang: Language = 'en';

  private zoom = 0.2;
  private panX = 0;
  private panZ = 0;
  private density = 1;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private dragMoved = false;
  private frame = 0;

  private player = { x: 0, z: 0, heading: 0 };
  private routePoints: Point2D[] | null = null;
  private activeTarget: { x: number; z: number; name: string } | null = null;

  constructor(
    private readonly painter: MapPainter,
    private readonly places: WorldPlace[],
    private readonly onSelectWaypoint: (place: WorldPlace | null) => void,
    private readonly onClose: () => void,
  ) {
    this.named = places.filter((place) => !place.name.startsWith('(unnamed'))
      .sort((a, b) => a.name.localeCompare(b.name));
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop fullmap hidden';
    this.root.innerHTML = `
      <div class="fullmap-dialog" role="dialog" aria-modal="true" aria-labelledby="fullmap-title">
        <aside class="fullmap-side">
          <h2 id="fullmap-title"></h2>
          <p class="fullmap-hint" id="fullmap-hint"></p>
          <label class="fullmap-search">${icon('search')}<input id="fullmap-search" type="search" autocomplete="off"></label>
          <div class="fullmap-list" id="fullmap-list"></div>
        </aside>
        <div class="fullmap-view">
          <canvas id="fullmap-canvas"></canvas>
          <button class="tool-btn square fullmap-close" id="fullmap-close">${icon('close')}</button>
          <div class="fullmap-zoom">
            <button class="tool-btn square" id="fullmap-in">${icon('plus')}</button>
            <button class="tool-btn square" id="fullmap-out">${icon('minus')}</button>
            <button class="tool-btn square" id="fullmap-me">${icon('locate')}</button>
          </div>
          <button class="ui-btn secondary fullmap-clear" id="fullmap-clear"></button>
        </div>
      </div>
    `;
    const find = <T extends HTMLElement>(id: string) => this.root.querySelector<T>(`#${id}`)!;
    this.canvas = find<HTMLCanvasElement>('fullmap-canvas');
    this.ctx = this.canvas.getContext('2d')!;
    this.search = find<HTMLInputElement>('fullmap-search');
    this.list = find('fullmap-list');

    find('fullmap-clear').addEventListener('click', () => {
      this.onSelectWaypoint(null);
      this.activeTarget = null;
      this.routePoints = null;
      this.renderList();
      this.render();
    });
    find('fullmap-close').addEventListener('click', () => this.onClose());
    find('fullmap-in').addEventListener('click', () => this.zoomAt(1.5));
    find('fullmap-out').addEventListener('click', () => this.zoomAt(1 / 1.5));
    find('fullmap-me').addEventListener('click', () => {
      this.panX = this.player.x;
      this.panZ = this.player.z;
      this.render();
    });
    this.search.addEventListener('input', () => this.renderList());
    // Typing a name must not steer the car or toggle the map
    this.search.addEventListener('keydown', (e) => { if (e.code !== 'Escape') e.stopPropagation(); });
    this.list.addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-place]')?.dataset.place;
      const place = this.places.find((item) => item.id === id);
      if (!place) return;
      this.panX = place.x;
      this.panZ = place.z;
      this.zoom = Math.max(this.zoom, 0.3);
      this.choose(place);
    });
    this.bindCanvasEvents();
    window.addEventListener('resize', () => {
      if (!this.isOpen()) return;
      this.resizeCanvas();
      this.render();
    });
  }

  private zoomAt(factor: number, clientX?: number, clientY?: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX === undefined ? 0 : clientX - rect.left - rect.width * 0.5;
    const sy = clientY === undefined ? 0 : clientY - rect.top - rect.height * 0.5;
    const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom * factor));
    // Keep whatever is under the cursor in place
    this.panX += sx / this.zoom - sx / next;
    this.panZ += sy / this.zoom - sy / next;
    this.zoom = next;
    this.render();
  }

  private bindCanvasEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.pointers.size) this.dragMoved = false;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      const last = this.pointers.get(e.pointerId);
      if (!last) return;
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      if (!this.dragMoved && Math.hypot(dx, dy) < 4) return;
      this.dragMoved = true;
      if (this.pointers.size === 2) {
        const other = [...this.pointers].find(([id]) => id !== e.pointerId)![1];
        const before = Math.hypot(last.x - other.x, last.y - other.y);
        const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        if (before > 10) this.zoomAt(after / before, (e.clientX + other.x) / 2, (e.clientY + other.y) / 2);
      } else {
        this.panX -= dx / this.zoom;
        this.panZ -= dy / this.zoom;
      }
      last.x = e.clientX;
      last.y = e.clientY;
      this.render();
    });
    this.canvas.addEventListener('pointerup', (e) => {
      const tapped = this.pointers.delete(e.pointerId) && !this.dragMoved;
      if (tapped) this.handleTap(e.clientX, e.clientY);
    });
    this.canvas.addEventListener('pointercancel', (e) => this.pointers.delete(e.pointerId));
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomAt(Math.exp(-e.deltaY * 0.0014), e.clientX, e.clientY);
    }, { passive: false });
  }

  private handleTap(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const worldX = this.panX + (clientX - rect.left - rect.width * 0.5) / this.zoom;
    const worldZ = this.panZ + (clientY - rect.top - rect.height * 0.5) / this.zoom;
    let closest: WorldPlace | null = null;
    let best = 26;
    for (const place of this.places) {
      const distance = Math.hypot(place.x - worldX, place.z - worldZ) * this.zoom;
      if (distance < best) {
        best = distance;
        closest = place;
      }
    }
    if (closest) this.choose(closest);
  }

  private choose(place: WorldPlace): void {
    this.activeTarget = { x: place.x, z: place.z, name: place.name };
    this.onSelectWaypoint(place);
    this.renderList();
    this.render();
  }

  private renderList(): void {
    const query = this.search.value.trim().toLowerCase();
    const away = (place: WorldPlace) => Math.hypot(place.x - this.player.x, place.z - this.player.z);
    const matches = this.named
      .filter((place) => !query || place.name.toLowerCase().includes(query) || place.amenity.toLowerCase().includes(query))
      .map((place) => ({ place, distance: away(place) }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 60);
    this.list.replaceChildren(...matches.map(({ place, distance }) => {
      const row = document.createElement('button');
      row.className = 'place-row';
      row.dataset.place = place.id;
      row.classList.toggle('active', place.name === this.activeTarget?.name);
      const dot = document.createElement('i');
      dot.className = 'place-dot';
      dot.style.background = getAmenityColorHex(place.amenity);
      const name = document.createElement('span');
      name.className = 'place-name';
      name.textContent = place.name;
      const far = document.createElement('span');
      far.className = 'place-type';
      far.textContent = distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance)} m`;
      row.append(dot, name, far);
      return row;
    }));
    if (!matches.length) {
      const empty = document.createElement('p');
      empty.className = 'fullmap-hint';
      empty.textContent = t(this.lang).noPlaces;
      this.list.append(empty);
    }
  }

  open(
    lang: Language,
    playerX: number,
    playerZ: number,
    routePoints: Point2D[] | null,
    activeTarget: { x: number; z: number; name: string } | null,
    heading = 0,
  ): void {
    const strings = t(lang);
    this.lang = lang;
    this.root.querySelector('#fullmap-title')!.textContent = strings.fullMap;
    this.root.querySelector('#fullmap-hint')!.textContent = strings.tapPlaceWaypoint;
    this.root.querySelector('#fullmap-clear')!.textContent = strings.clearWaypoint;
    this.search.placeholder = strings.searchPlaces;
    this.search.setAttribute('aria-label', strings.searchPlaces);
    for (const [id, label] of [['close', strings.close], ['in', strings.zoomIn], ['out', strings.zoomOut], ['me', strings.myLocation]]) {
      const button = this.root.querySelector<HTMLElement>(`#fullmap-${id}`)!;
      button.title = label;
      button.setAttribute('aria-label', label);
    }

    this.player = { x: playerX, z: playerZ, heading };
    this.panX = playerX;
    this.panZ = playerZ;
    this.routePoints = routePoints;
    this.activeTarget = activeTarget;
    this.search.value = '';
    this.pointers.clear();

    this.root.classList.remove('hidden');
    this.renderList();
    this.resizeCanvas();
    this.render();
  }

  updateRoute(routePoints: Point2D[] | null): void {
    this.routePoints = routePoints;
    if (this.isOpen()) this.render();
  }

  close(): void {
    this.root.classList.add('hidden');
    this.search.blur();
  }

  isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  private resizeCanvas(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.density = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(240, Math.floor(rect.width * this.density));
    this.canvas.height = Math.max(200, Math.floor(rect.height * this.density));
  }

  /** Draws at most once per screen refresh, however many pointer events arrive. */
  render(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  private draw(): void {
    const { ctx, density } = this;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const scale = this.zoom * density;
    ctx.fillStyle = MAP_COLORS.land;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    this.painter.paint(ctx, this.panX, this.panZ, scale, Math.max(w, h) * 0.5 / scale, density * Math.min(1, 0.45 + this.zoom * 3));
    if (this.routePoints) this.painter.route(ctx, this.routePoints, this.panX, this.panZ, scale, 4.5 * density);
    ctx.restore();

    const toX = (x: number) => (x - this.panX) * scale + w * 0.5;
    const toY = (z: number) => (z - this.panZ) * scale + h * 0.5;
    ctx.font = `600 ${12 * density}px "Segoe UI", "Nirmala UI", system-ui, sans-serif`;
    ctx.lineJoin = 'round';
    const labels: { x: number; y: number }[] = [];
    for (const place of this.places) {
      const x = toX(place.x);
      const y = toY(place.z);
      if (x < -40 || x > w + 40 || y < -40 || y > h + 40) continue;
      if (place.amenity === 'car_repair') {
        drawShopBadge(ctx, x, y, 9 * density);
        ctx.strokeStyle = MAP_COLORS.casing;
      } else {
        ctx.fillStyle = getAmenityColorHex(place.amenity);
        ctx.strokeStyle = MAP_COLORS.casing;
        ctx.lineWidth = 2 * density;
        ctx.beginPath();
        ctx.arc(x, y, 5 * density, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fill();
      }
      if (this.zoom < 0.16 || place.name.startsWith('(unnamed')) continue;
      // Skip names that would print over one already placed
      if (labels.some((other) => Math.abs(other.y - y) < 15 * density && Math.abs(other.x - x) < 130 * density)) continue;
      labels.push({ x, y });
      const text = place.name.length > 28 ? `${place.name.slice(0, 27)}…` : place.name;
      ctx.lineWidth = 3.5 * density;
      ctx.strokeText(text, x + 9 * density, y + 4 * density);
      ctx.fillStyle = '#eef3f1';
      ctx.fillText(text, x + 9 * density, y + 4 * density);
    }
    if (this.activeTarget) drawPin(ctx, toX(this.activeTarget.x), toY(this.activeTarget.z), 14 * density);
    drawCar(ctx, toX(this.player.x), toY(this.player.z), this.player.heading, 11 * density);
  }
}
