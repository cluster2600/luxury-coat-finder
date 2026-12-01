import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/globals.css';

const BUILD_TIME = '2025-01-15T22:00:00Z';
console.log(`Luxury Coat Finder build: ${BUILD_TIME}`);
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);