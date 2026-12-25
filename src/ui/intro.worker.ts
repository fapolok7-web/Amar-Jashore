import { IntroFlight, type IntroText } from './introScene';
import latin from '../fonts/anek-latin.woff2?url';
import bangla from '../fonts/anek-bangla.woff2?url';

export type IntroMessage =
  | { type: 'start'; canvas: OffscreenCanvas; text: IntroText; calm: boolean }
  | { type: 'size'; width: number; height: number; density: number }
  | { type: 'progress'; value: number }
  | { type: 'stop' };

let flight: IntroFlight | null = null;
let canvas: OffscreenCanvas;
let running = true;
let told = false;

self.onmessage = ({ data }: MessageEvent<IntroMessage>) => {
  if (data.type === 'start') {
    canvas = data.canvas;
    flight = new IntroFlight(canvas.getContext('2d', { alpha: false }) as unknown as CanvasRenderingContext2D, data.text, data.calm);
    // Workers do not see the page's own @font-face rules
    flight.lettering = false;
    const faces = [
      new FontFace('Anek', `url(${latin})`, { weight: '100 800', stretch: '75% 125%', unicodeRange: 'U+0000-0951, U+2000-206F' }),
      new FontFace('Anek', `url(${bangla})`, { weight: '100 800', unicodeRange: 'U+0964-09FE, U+200C-200D' }),
    ];
    const { fonts } = self as unknown as { fonts: FontFaceSet };
    void Promise.allSettled(faces.map((face) => { fonts.add(face); return face.load(); })).then(() => { flight!.lettering = true; });
    let last = performance.now();
    const loop = (now: number) => {
      if (!running) return;
      requestAnimationFrame(loop);
      // 30 pictures a second leaves the graphics chip free for building the city
      if (now - last < 26) return;
      flight!.frame((now - last) / 1000);
      last = now;
      if (flight!.arrived && !told) {
        told = true;
        self.postMessage('arrived');
      }
    };
    requestAnimationFrame(loop);
  } else if (data.type === 'size') {
    canvas.width = Math.round(data.width * data.density);
    canvas.height = Math.round(data.height * data.density);
    flight?.resize(data.width, data.height, data.density);
  } else if (data.type === 'progress') flight?.progress(data.value);
  else running = false;
};
