import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { LoginGate } from './components/Auth/LoginGate.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LoginGate />
  </StrictMode>,
);
