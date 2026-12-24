import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
// @ts-ignore CSS is loaded by the bundler; TypeScript may not have a CSS module declaration.
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);