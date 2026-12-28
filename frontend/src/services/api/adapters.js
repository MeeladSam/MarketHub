/**
 * Turns API payloads into the object shapes the React components already use.
 * Fields the database doesn't have arrive as null / [] from the API; they stay null here.
 * Nothing is invented: components decide how to render "not available".
 */

const asArray = (value) => (Array.isArray(value) ? value : []);
const orNull = (value) => (value === undefined ? null : value);

export function adaptStore(api) {
  return {
    id: String(api.id),
    slug: api.slug,
    name: api.name,
    currency: orNull(api.currency),
    createdAt: orNull(api.createdAt),
    productCount: orNull(api.productCount),
    tagline: orNull(api.tagline),
    description: orNull(api.description),
    category: orNull(api.category),
    location: orNull(api.location),
    since: orNull(api.since),
    rating: orNull(api.rating),
    reviews: orNull(api.reviews),
    accent: orNull(api.accent),
    accentSoft: orNull(api.accentSoft),
    logo: orNull(api.logo),
    banner: orNull(api.banner),
    highlights: asArray(api.highlights),
    categories: asArray(api.categories),
  };
}

/** `storeSlug` is needed for links; list endpoints don't include it, so the caller supplies it. */
export function adaptProduct(api, storeSlug) {
  const stock = Number(api.stock);
  return {
    id: String(api.id),
    storeId: String(api.storeId),
    storeSlug: storeSlug ?? null,
    sku: orNull(api.sku),
    name: api.name ?? api.title,
    category: orNull(api.category),
    price: typeof api.price === 'number' && Number.isFinite(api.price) ? api.price : null,
    currency: orNull(api.currency),
    stock: Number.isFinite(stock) ? stock : 0,
    inStock: Boolean(api.inStock),
    createdAt: orNull(api.createdAt),
    description: orNull(api.description),
    image: orNull(api.image),
    images: asArray(api.images),
    rating: orNull(api.rating),
    reviews: orNull(api.reviews),
    compareAt: orNull(api.compareAt),
    badge: orNull(api.badge),
  };
}
