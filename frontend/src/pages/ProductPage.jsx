// src/pages/ProductPage.jsx
import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import StoreShell from '../components/storefront/StoreShell.jsx';
import Breadcrumbs from '../components/common/Breadcrumbs.jsx';
import ProductGallery from '../components/storefront/ProductGallery.jsx';
import ProductInfo from '../components/storefront/ProductInfo.jsx';
import StoreInfoCard from '../components/storefront/StoreInfoCard.jsx';
import RelatedProducts from '../components/storefront/RelatedProducts.jsx';
import LoadingState from '../components/common/LoadingState.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import NotFoundPage from './NotFoundPage.jsx';
import useApiResource from '../hooks/useApiResource.js';
import { fetchProduct, fetchStoreBySlug } from '../services/api/storefrontApi.js';
import { isNotFoundError } from '../services/api/httpClient.js';

export default function ProductPage() {
  const { slug, productId } = useParams();

  const { data, error, loading, reload } = useApiResource(
    async (signal) => {
      const [store, product] = await Promise.all([fetchStoreBySlug(slug, signal), fetchProduct(productId, signal)]);
      return { store, product };
    },
    [slug, productId]
  );

  // Store-scoped URL rule: the product must belong to the store named in the URL.
  const belongsToStore = Boolean(data && data.product.storeId === data.store.id);

  useEffect(() => {
    document.title = belongsToStore ? `${data.product.name} – ${data.store.name}` : 'MarketHub';
  }, [belongsToStore, data]);

  if (loading) return <LoadingState standalone label="Loading product…" />;
  if (error) {
    return isNotFoundError(error) ? (
      <NotFoundPage standalone />
    ) : (
      <ErrorState standalone message={error.message} onRetry={reload} />
    );
  }
  if (!belongsToStore) return <NotFoundPage standalone />;

  const { store } = data;
  const product = { ...data.product, storeSlug: store.slug };
  const home = `/store/${store.slug}`;

  return (
    <StoreShell store={store}>
      <div className="container sf-pdp">
        <Breadcrumbs
          items={[{ label: store.name, to: home, state: { scrollTo: 'top' } }, { label: product.name }]}
        />

        <div className="sf-pdp__layout">
          <ProductGallery
            key={product.id}
            images={product.images}
            name={product.name}
            badge={product.inStock ? product.badge : null}
          />
          <ProductInfo key={product.id} store={store} product={product} />
        </div>

        <StoreInfoCard store={store} />
        <RelatedProducts key={product.id} product={product} />
      </div>
    </StoreShell>
  );
}
