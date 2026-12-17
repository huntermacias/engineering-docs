### Strata: change impact

**1 breaking change.** Reaches **Product discovery**.

Touches 1 endpoint, 3 tests to re-verify, 3 documents. Owners: Catalog Platform.

#### Breaking: products.default_title renamed to base_title.

- **Response fields that read it:** [Get a product](https://handbook.example.org/catalog/endpoint/get-product/) › `title`
- **Capabilities:** [Product discovery](https://handbook.example.org/catalog/capability/product-discovery/)
- **Tests that assert it:** Cache refill and coalescing, GetProduct contract, Title language fallback
- **Tests that exercise it without asserting it:** Catalog database failover drill, Cold-cache load test at 2,000 req/s, Pricing timeout degrades to null price
- **Annotations to update:** `content/catalog/endpoints/get-product.yaml`
- **Documents that describe it:** [Storefront API](https://handbook.example.org/docs/apis/storefront-api/), [Catalog cache expiration](https://handbook.example.org/docs/architecture/caching/cache-expiration/), [Incident review: catalog stampede after a cache failover](https://handbook.example.org/docs/operations/incidents/2026-09-catalog-stampede/)
- **Owners:** Catalog Platform

<sub>Computed by `strata impact` from the compiled system model. Formatting and prose changes are ignored.</sub>
