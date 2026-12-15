// src/App.jsx
import { Routes, Route } from 'react-router-dom';
import { CartProvider } from './context/CartContext.jsx';
import MarketLayout from './components/common/MarketLayout.jsx';
import ScrollToTop from './components/common/ScrollToTop.jsx';
import HomePage from './pages/HomePage.jsx';
import StoresPage from './pages/StoresPage.jsx';
import StorePage from './pages/StorePage.jsx';
import ProductPage from './pages/ProductPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

export default function App() {
  return (
    <CartProvider>
      <ScrollToTop />
      <Routes>
        {/* MarketHub (marketplace) shell */}
        <Route element={<MarketLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/stores" element={<StoresPage />} />
          <Route path="/admin" element={<AdminPage />} />
        </Route>

        {/* Individual stores render their own standalone shell */}
        <Route path="/store/:slug" element={<StorePage />} />
        <Route path="/store/:slug/product/:productId" element={<ProductPage />} />

        <Route element={<MarketLayout />}>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </CartProvider>
  );
}