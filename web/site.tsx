import { createRoot } from 'react-dom/client';
import './style.css';
import { Team } from './Team';
import { Demo } from './Demo';
createRoot(document.getElementById('root')!).render(
  new URLSearchParams(location.search).has('team') ? <Team /> : <Demo hosted />,
);
