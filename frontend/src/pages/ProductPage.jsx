// src/pages/ProductPage.jsx
import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import StoreShell from '../components/storefront/StoreShell.jsx';
import Breadcrumbs from '../components/common/Breadcrumbs.jsx';
import ProductGallery from '../components/storefront/ProductGallery.jsx';
import ProductInfo from '../components/storefront/ProductInfo.jsx';
import StoreInfoCard from '../components/storefront/StoreInfoCard.jsx';
import RelatedProducts from '../components/storefront/RelatedProducts.jsx';
import NotFoundPage from './NotFoundPage.jsx';
import { getStoreBySlug, getStoreProduct } from '../utils/data.js';

export default function ProductPage() {
  const { slug, productId } = useParams();
  const store = getStoreBySlug(slug);
  // Store-scoped lookup: a product id from another store resolves to undefined (404).
  const product = store ? getStoreProduct(store.id, productId) : undefined;

  useEffect(() => {
    document.title = product && store ? `${product.name} – ${store.name}` : 'Product not found – MarketHub';
  }, [product, store]);

  if (!store || !product) return <NotFoundPage standalone />;

  const home = `/store/${store.slug}`;

  return (
    <StoreShell store={store}>
      <div className="container sf-pdp">
        <Breadcrumbs
          items={[
            { label: store.name, to: home, state: { scrollTo: 'top' } },
            {
              label: product.category,
              to: { pathname: home, search: `?category=${encodeURIComponent(product.category)}` },
              state: { scrollTo: 'shop' },
            },
            { label: product.name },
          ]}
        />

        <div className="sf-pdp__layout">
          <ProductGallery key={product.id} images={product.images} name={product.name} badge={product.inStock ? product.badge : null} />
          <ProductInfo key={product.id} store={store} product={product} />
        </div>

        <StoreInfoCard store={store} />
        <RelatedProducts key={product.id} product={product} storeSlug={store.slug} />
      </div>
    </StoreShell>
  );
}