import { render } from 'preact';
import { App } from './ui/app';
import { boot } from './ui/control';
import './ui/style.css';

const root = document.getElementById('ui')!;
root.textContent = '';
render(<App />, root);
boot(document.getElementById('view') as HTMLCanvasElement, document.getElementById('game')!);
