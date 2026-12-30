import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout.tsx';
import { Loading } from './components/ui.tsx';
import { ItemPage } from './pages/ItemPage.tsx';
import { MarketPage } from './pages/MarketPage.tsx';
import { AlertsPage, NotFoundPage, SignInPage, WatchlistPage } from './pages/UserPages.tsx';

// The only page with a large form, so its validation library is loaded when it is opened.
const RecipesPage = lazy(() => import('./pages/RecipesPage.tsx').then((m) => ({ default: m.RecipesPage })));

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<MarketPage />} />
        <Route path="items/:id" element={<ItemPage />} />
        <Route path="watchlist" element={<WatchlistPage />} />
        <Route path="alerts" element={<AlertsPage />} />
        <Route path="recipes" element={<Suspense fallback={<Loading tall />}><RecipesPage /></Suspense>} />
        <Route path="sign-in" element={<SignInPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
