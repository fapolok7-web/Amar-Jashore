import './style.css';
import { intro } from './ui/intro';
import { startMapDownload } from './world/osmLoader';

startMapDownload();

// The loading flight is on screen before the engine itself (three.js, physics) has been downloaded
import('./main').catch((error) => {
  console.error('Could not load the game:', error);
  intro.fail(error);
});
