import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './estilos/base.css';
import './estilos/componentes.css';
import './estilos/reservas.css';
import './estilos/panel.css';
import './instalar.js';
import App from './App.jsx';
import { ProveedorAvisos } from './ui/index.jsx';

createRoot(document.getElementById('app')).render(
  <StrictMode>
    <ProveedorAvisos>
      <App />
    </ProveedorAvisos>
  </StrictMode>
);
