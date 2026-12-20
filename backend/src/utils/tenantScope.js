'use strict';

/**
 * Integration point for the separate Auth/Tenant middleware feature.
 *
 * The storefront is public today: no middleware sets req.tenantScope, so getTenantScope()
 * returns null and every tenant's storefront is visible.
 *
 * When the Auth/Tenant middleware ships, it can set
 *     req.tenantScope = { tenantId: '<tenant id from the verified token/session>' }
 * and every storefront service automatically hides other tenants' data. Out-of-scope
 * resources answer 404 (not 403) so their existence is not revealed.
 *
 * The scope must come from verified server-side identity, never from a header, query
 * string or body supplied by the browser.
 */

function getTenantScope(req) {
  const scope = req.tenantScope;
  if (!scope || scope.tenantId === undefined || scope.tenantId === null) return null;
  return { tenantId: String(scope.tenantId) };
}

/** True when there is no scope, or the resource's tenant equals the scope's tenant. */
function isInScope(scope, tenantId) {
  return !scope || String(scope.tenantId) === String(tenantId);
}

module.exports = { getTenantScope, isInScope };
