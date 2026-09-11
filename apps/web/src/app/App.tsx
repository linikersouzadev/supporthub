import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppProviders } from './providers/AppProviders.js';
import { TechnicalHomePage } from '../features/foundation/TechnicalHomePage.js';
import { NotFoundPage } from '../features/foundation/NotFoundPage.js';

export function App() {
  return (
    <AppProviders>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<TechnicalHomePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AppProviders>
  );
}
