import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout.tsx';
import { ItemPage } from './pages/ItemPage.tsx';
import { MarketPage } from './pages/MarketPage.tsx';
import { RecipesPage } from './pages/RecipesPage.tsx';
import { AlertsPage, NotFoundPage, SignInPage, WatchlistPage } from './pages/UserPages.tsx';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<MarketPage />} />
        <Route path="items/:id" element={<ItemPage />} />
        <Route path="watchlist" element={<WatchlistPage />} />
        <Route path="alerts" element={<AlertsPage />} />
        <Route path="recipes" element={<RecipesPage />} />
        <Route path="sign-in" element={<SignInPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
