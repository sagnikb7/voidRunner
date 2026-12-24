import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { DesktopEntry } from './components/DesktopEntry';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <DesktopEntry><App /></DesktopEntry>
  </React.StrictMode>
);
