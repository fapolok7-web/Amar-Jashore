import type { Language } from '../store/save';
import { t } from '../i18n/translations';
import { icon } from './icons';

export type PhoneView = 'landscape' | 'portrait';

/** Played with fingers rather than a mouse. */
export const isTouchDevice = (): boolean => window.matchMedia('(pointer: coarse)').matches;

/** The on-screen pedals are shown, so nothing may speak of keys or the mouse. */
export const usesTouch = (): boolean => isTouchDevice() || window.innerWidth <= 900;

/** A device that can be held either way round. */
export const isPhone = (): boolean => isTouchDevice() || (navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) <= 600);

const heldAs = (view: PhoneView): boolean => window.matchMedia(`(orientation: ${view})`).matches;

/** Hides the browser's own bars and keeps the screen the chosen way round, where the phone allows it. Needs a tap. */
export async function fillPhoneScreen(view: PhoneView): Promise<void> {
  if (!isPhone()) return;
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await (screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> }).lock?.(view);
  } catch {
    // Not allowed here: the game plays the same inside the page
  }
}

/**
 * Asks which way round the phone will be held. A phone that will not turn its screen by itself is waited for.
 * Resolves with null when the player goes back instead.
 */
export function askPhoneView(lang: Language, suggested: PhoneView): Promise<PhoneView | null> {
  const s = t(lang);
  const root = document.createElement('div');
  root.className = 'modal-backdrop phone-view';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', s.viewTitle);
  root.lang = lang;
  const option = (view: PhoneView, title: string, note: string) => `
    <button class="view-option${view === suggested ? ' suggested' : ''}" data-view="${view}">
      <i class="phone-shape ${view}" aria-hidden="true"></i><strong>${title}</strong><small>${note}</small>
    </button>`;
  root.innerHTML = `
    <div class="menu-card compact">
      <h2>${s.viewTitle}</h2>
      <div class="view-options">
        ${option('landscape', s.viewLandscape, s.viewLandscapeNote)}
        ${option('portrait', s.viewPortrait, s.viewPortraitNote)}
      </div>
      <button class="ui-btn secondary" id="view-back">${icon('back')}${s.back}</button>
    </div>`;
  document.body.append(root);

  return new Promise((resolve) => {
    const finish = (view: PhoneView | null) => {
      root.remove();
      resolve(view);
    };
    root.querySelector('#view-back')!.addEventListener('click', () => finish(null));
    for (const button of root.querySelectorAll<HTMLElement>('[data-view]')) {
      button.addEventListener('click', async () => {
        const view = button.dataset.view as PhoneView;
        for (const other of root.querySelectorAll('button')) other.disabled = true;
        // Some browsers never answer the request, so it is not waited for long
        await Promise.race([fillPhoneScreen(view), new Promise((done) => setTimeout(done, 1200))]);
        if (heldAs(view)) return finish(view);
        root.querySelector('.menu-card')!.innerHTML = `
          <i class="phone-shape turning ${view}" aria-hidden="true"></i>
          <h2>${view === 'landscape' ? s.turnSideways : s.turnUpright}</h2>
          <button class="ui-btn secondary" id="view-anyway">${s.playAnyway}</button>`;
        const turned = window.matchMedia(`(orientation: ${view})`);
        const go = () => {
          turned.removeEventListener('change', go);
          finish(view);
        };
        turned.addEventListener('change', go);
        root.querySelector('#view-anyway')!.addEventListener('click', go);
      });
    }
  });
}
