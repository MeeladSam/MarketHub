# Storefront to orders

The existing application router accepts a selected store in the URL.

- From a storefront or product screen, link to `storefrontCartPath(storeId)` from `order-navigation.js`. It returns `/cart?storeId=<id>` and preserves the store target through sign-in.
- Add products using the existing authenticated cart route, `POST /api/cart/:storeId/items` with `{ productId, quantity }`. A product ID is the course MySQL product ID. The storefront display price is not accepted by checkout.
- Cart links to `/checkout?storeId=<id>`. That page quotes the authorized cart and uses the server’s price and currency. A successful order continues to `/order-confirmation?storeId=<id>&orderId=<id>` and `/customer-orders?storeId=<id>&orderId=<id>`.
- Existing order components use the account provider and shared theme. Keep navigation within the same app when possible, because the current authentication provider stores tokens in memory. The server verifies customer or merchant authorization for the selected store.
