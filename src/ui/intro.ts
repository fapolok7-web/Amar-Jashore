import { loadSave } from '../store/save';
import { icon } from './icons';
import { usesTouch } from './phoneView';
import type { IntroMessage } from './intro.worker';
import { IntroFlight, type IntroText } from './introScene';

const COPY = {
  en: {
    title: 'Amar Jashore',
    line: 'Taking you from the airport to Doratana.',
    stages: ['Unfolding the map', 'Filling the ponds and the Bhairab', 'Laying the roads', 'Putting up the buildings', 'Starting the engines', 'Polishing every car', 'You are in Jashore'],
    tips: [
      'Hold the mouse and drag to look all the way around your car.',
      'Press C to change the camera. One of the views puts you in the driver’s seat.',
      'Farmers are working the fields beside the airport road.',
      'Army jeeps, 3-ton trucks and APCs patrol the cantonment.',
      'Open the round map to search for a place and get a route.',
    ],
    slow: 'The first time takes a little longer.',
    failed: 'The game could not start. Check your connection and try again.',
    webgl: 'This browser could not start 3D graphics (WebGL 2). Turn on hardware acceleration or try another browser.',
    retry: 'Try again',
    text: { stops: ['Airport', 'Bypass Road', 'Arabpur', 'Police Line', 'Doratana'], unit: 'km to go', digits: 'en-US' },
  },
  bn: {
    title: 'আমার যশোর',
    line: 'এয়ারপোর্ট থেকে দড়াটানা, চলুন রওনা দিই।',
    stages: ['ম্যাপ খোলা হচ্ছে', 'পুকুর আর ভৈরব নদ ভরা হচ্ছে', 'রাস্তা পাতা হচ্ছে', 'বাড়িঘর তোলা হচ্ছে', 'ইঞ্জিন চালু হচ্ছে', 'সব গাড়ি সাজানো হচ্ছে', 'যশোরে পৌঁছে গেছেন'],
    tips: [
      'মাউস চেপে টানলে গাড়ির চারপাশ ঘুরে দেখা যায়।',
      'C চাপলে ক্যামেরা বদলায়। একটা ভিউতে আপনি ড্রাইভারের সিটে।',
      'এয়ারপোর্ট রোডের পাশে কৃষকেরা খেতে কাজ করছেন।',
      'ক্যান্টনমেন্টে আর্মির জিপ, ৩ টন ট্রাক আর এপিসি টহল দেয়।',
      'গোল ম্যাপ খুললে জায়গা খুঁজে রাস্তা দেখা যায়।',
    ],
    slow: 'প্রথমবার একটু বেশি সময় লাগে।',
    failed: 'গেম চালু করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।',
    webgl: 'এই ব্রাউজারে থ্রিডি গ্রাফিক্স (WebGL 2) চালু হয়নি। হার্ডওয়্যার অ্যাক্সেলারেশন চালু করুন বা অন্য ব্রাউজারে দেখুন।',
    retry: 'আবার চেষ্টা করুন',
    text: { stops: ['এয়ারপোর্ট', 'বাইপাস রোড', 'আরবপুর', 'পুলিশ লাইন', 'দড়াটানা'], unit: 'কিমি বাকি', digits: 'bn-BD' },
  },
} satisfies Record<'en' | 'bn', { text: IntroText } & Record<string, unknown>>;

/** Loading progress at which each stage of COPY begins. */
const STAGE_FROM = [0, 0.55, 0.62, 0.72, 0.84, 0.88, 1];

/** The first thing on screen: a flight over the real map that lasts exactly as long as the game takes to load. */
class Intro {
  private readonly root = document.createElement('div');
  private readonly copy: (typeof COPY)['en'];
  private readonly stage: HTMLElement;
  private readonly tip: HTMLElement;
  private readonly timers: number[] = [];
  private send: (message: IntroMessage, transfer?: Transferable[]) => void = () => {};
  private arrive: () => void = () => {};
  private readonly arrived = new Promise<void>((resolve) => { this.arrive = resolve; });
  private over = false;

  constructor() {
    const language = loadSave().settings.language;
    this.copy = COPY[language];
    const { title, line, stages } = this.copy;
    // The first two tips are about the mouse and keyboard
    const tips = usesTouch() ? this.copy.tips.slice(2) : this.copy.tips;
    this.root.className = 'intro';
    this.root.lang = language;
    this.root.innerHTML = `
      <canvas aria-hidden="true"></canvas>
      <div class="intro-title"><h1><span>${title}</span></h1><p>${line}</p></div>
      <div class="intro-notes">
        <p class="intro-stage" role="status">${stages[0]}</p>
        <p class="intro-tip">${tips[0]}</p>
      </div>`;
    this.stage = this.root.querySelector('.intro-stage')!;
    this.tip = this.root.querySelector('.intro-tip')!;
    document.body.append(this.root);
    document.body.classList.add('intro-on');
    this.startFlight(this.root.querySelector('canvas')!);

    let shown = 0;
    this.timers.push(window.setInterval(() => {
      shown = (shown + 1) % tips.length;
      this.tip.textContent = tips[shown];
      this.tip.getAnimations().forEach((animation) => { animation.currentTime = 0; });
    }, 4600), window.setTimeout(() => {
      this.root.querySelector('.intro-title p')!.textContent = this.copy.slow;
    }, 16_000));
  }

  private startFlight(canvas: HTMLCanvasElement): void {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const measure = () => ({
      width: window.innerWidth, height: window.innerHeight, density: Math.min(1.25, window.devicePixelRatio || 1),
    });
    if (typeof canvas.transferControlToOffscreen === 'function') {
      // Off the main thread, building the city cannot make the flight stutter
      const worker = new Worker(new URL('./intro.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = () => this.arrive();
      worker.onerror = () => this.arrive();
      const surface = canvas.transferControlToOffscreen();
      this.send = (message, transfer = []) => worker.postMessage(message, transfer);
      this.send({ type: 'start', canvas: surface, text: this.copy.text, calm }, [surface]);
    } else {
      const flight = new IntroFlight(canvas.getContext('2d')!, this.copy.text, calm);
      let last = performance.now();
      const loop = (now: number) => {
        if (this.over) return;
        flight.frame((now - last) / 1000);
        last = now;
        if (flight.arrived) this.arrive();
        requestAnimationFrame(loop);
      };
      this.send = (message) => {
        if (message.type === 'progress') flight.progress(message.value);
        if (message.type === 'size') {
          canvas.width = Math.round(message.width * message.density);
          canvas.height = Math.round(message.height * message.density);
          flight.resize(message.width, message.height, message.density);
        }
      };
      requestAnimationFrame(loop);
    }
    const fit = () => this.send({ type: 'size', ...measure() });
    fit();
    window.addEventListener('resize', fit);
    void this.arrived.then(() => window.removeEventListener('resize', fit));
  }

  progress(value: number): void {
    this.send({ type: 'progress', value });
    let index = 0;
    while (index < STAGE_FROM.length - 1 && value >= STAGE_FROM[index + 1]) index++;
    const label = this.copy.stages[index];
    if (this.stage.textContent !== label) this.stage.textContent = label;
  }

  /** Lets the car reach Doratana, then opens onto the title screen that is already running underneath. */
  async finish(): Promise<void> {
    this.progress(1);
    // A hidden tab draws no frames, so never wait on the flight alone
    await Promise.race([this.arrived, new Promise((resolve) => setTimeout(resolve, 1800))]);
    this.timers.forEach(clearInterval);
    this.root.classList.add('leaving');
    document.body.classList.remove('intro-on');
    setTimeout(() => {
      this.over = true;
      this.send({ type: 'stop' });
      this.root.remove();
    }, 900);
  }

  fail(error: unknown): void {
    if (this.over || this.root.classList.contains('failed')) return;
    this.timers.forEach(clearInterval);
    this.root.classList.add('failed');
    this.stage.textContent = error instanceof Error && error.message.includes('WebGL 2') ? this.copy.webgl : this.copy.failed;
    const retry = document.createElement('button');
    retry.className = 'cta';
    retry.innerHTML = `${icon('retry')}${this.copy.retry}`;
    retry.addEventListener('click', () => location.reload());
    this.tip.replaceWith(retry);
  }
}

export const intro = new Intro();
