# Product barcode lookup sources for household goods (DE/EU)

Research for wayfinder ticket #3. Date: 2026-12-19. "Verified" = read on the provider's own page or observed in an anonymous live call today. "Inferred" = my judgement.

## Answer

- **Primary: UPCitemdb** (`api.upcitemdb.com/prod/trial/lookup`, no key, 100 requests/day per the `X-RateLimit-Limit` header). It returned a correct title, brand, model, category tree and image for a German EAN of a non-food item (Stabilo pen). Fine for a one-household app that scans a few items a day.
- **Secondary / free community data: Open Food Facts** (and its sister Open Products Facts), no key, ODbL/DbCL. Strong for food, weak and sometimes wrong for tools and electronics (see test below).
- **Paid fallback if the free tier is too thin: EAN-search.org** (from about 9 EUR/month, German operator, EAN-centric). Returns name and category only, no image.
- **Realistic answer for misses: a photo of the product or packaging sent to the existing vision/LLM pipeline.** No lookup source covers all German household goods. This is inferred, but the test results below support it.
- Skip: Barcode Lookup (99 USD/month), Go-UPC (74.95 USD/month), GEPIR / Verified by GS1 (not usable for this).

## Candidate comparison

| Source | Free tier for API | Paid | Key | Fields (verified) | Non-food / DE coverage | Terms for a personal self-hosted app |
|---|---|---|---|---|---|---|
| UPCitemdb | Yes, "EXPLORER": 100 combined lookup+search requests/day, no sign-up; 429 and `Retry-After` when exceeded; response was a `TOO_FAST` error when I called quickly | DEV 99 USD/month (20k/day), PRO 699 USD/month | None for free; header key for paid | title, brand, model, color, size, dimension, weight, category (Google-style tree), images (hotlinked from merchants), offers with prices | Strong on US retail incl. office, home & garden; it knew a German-market EAN. No published DE/EU coverage figures | ToS covers paid DEV/PRO only; it says nothing on caching or personal use. Grey area for the free tier (inferred) |
| Open Food Facts | Yes, fully free | n/a | None; custom `User-Agent: App/Version (contact)` required | name, brands, categories, image_url, many more | Food-first. Quality for non-food is poor (see test) | ODbL for the database, DbCL for contents, CC BY-SA for images. Attribution and share-alike apply |
| Open Products Facts | Yes, free | n/a | None | same schema as OFF | About 52k products in total, "general products but not food, cosmetics or pet food"; far too small for broad coverage (inferred) | "Open data, anyone can re-use it" per its homepage; no named licence on that page |
| Open EAN/GTIN DB (opengtindb.org) | Free | n/a | Query id parameter | name, detailname, vendor, category, origin | German, community-run. Today it returned the right detailname for the Stabilo pen but a wrong main category ("Eier"). Currently read-only after a security incident | GNU FDL per the homepage. Reliability is a risk |
| EAN-search.org | None; 1 EUR trial month, limited to one per person | Trial 1 EUR then 9 EUR/mo (100 queries/mo), Pro 19 EUR (5k), Bronze 39 EUR (50k) | Token | ean, name, categoryId, categoryName, googleCategoryId, issuingCountry. No product images | Claims 1.3 billion barcodes; German operator. No coverage breakdown | ToS (read) forbids scraping other than via API; says nothing on caching or personal use. Unused credits expire monthly |
| Barcode Lookup | Only "free test account", limits not stated | 99 to 949 USD/month | API key | richest: brand, MPN, model, category, description, features, images, stores, reviews | US-centric (stores filter US/CA/UK/EU) | Not read in detail. Too expensive for the use |
| Go-UPC | Trial key on request, terms not stated | 74.95 to 795 USD/month | API key | name, image, description | Claims 500M+ products | Too expensive for the use |
| GS1 Verified / GEPIR | No public lookup | Membership | n/a | company prefix owner, not product name or photo | Only identifies the company (inferred; the GS1 page returned 403 so this is not verified) | Not an option |

## Anonymous test lookups (2026-12-19, tiny sample, anecdotal)

- EAN 4006381333931 (Stabilo Point 88 fineliner, a German non-food product):
  - UPCitemdb: correct (title, STABILO, model 88/57, "Office Supplies > ... > Pens"), one image from a US art-supply shop.
  - Open Food Facts: **wrong product**, returned "Pommes Würzsalz", brand Kania, category "Gels".
  - Open Products Facts: not found; it replied "product found with a different product type: food" (so the OFF entry is misfiled).
  - Open EAN/GTIN DB: right `detailname` ("Stabilo point 88 fine 0.4 marker"), wrong main category.
- EAN 4011200296908: OFF has only a retailer test entry ("Test auchan"); UPCitemdb returned a US laundry detergent, which is unrelated to what is probably a different German product. So both sources can return junk for a given EAN. A lookup result must be shown to the user for confirmation, never auto-saved.
- Four other EANs I guessed were rejected by UPCitemdb as invalid (probably bad check digits) or not found in OFF, so they say nothing about coverage. I did not run a larger coverage test.

## What is not known

- No source publishes DE/EU coverage for non-food goods. Anything beyond the single-EAN tests above would need a sample of the household's real EANs.
- UPCitemdb's free-tier legal terms for a personal, self-hosted app are not stated; the Terms of Service page covers paid plans only.
- Barcode Lookup and Go-UPC terms were not read.
- GS1 page was unreachable (403).

## Recommendation for the spec

1. Lookup chain per scanned product barcode: UPCitemdb free endpoint first (best non-food data), then Open Food Facts for food, then optional EAN-search.org with a user-supplied token. Run server-side so the 100/day limit is per instance, and cache each result in Homebox companion's own store to save quota.
2. Treat every hit as a suggestion for the user to confirm, since sources contain wrong entries.
3. On a miss, fall back to the existing photo and vision flow for a name and category.
4. Make the provider list configurable (env vars), since limits and terms of free tiers can change.

## Sources

- Open Food Facts API intro (rate limits, User-Agent, licences): https://openfoodfacts.github.io/openfoodfacts-server/api/
- Open Products Facts homepage: https://world.openproductsfacts.org/
- UPCitemdb developer plans: https://devs.upcitemdb.com/ and ToS https://devs.upcitemdb.com/termsofservice
- EAN-search.org: https://www.ean-search.org/ean-database-api.html, https://www.ean-search.org/ean-api-intro.html, https://www.ean-search.org/tos.html
- Barcode Lookup API: https://www.barcodelookup.com/api
- Go-UPC API plans: https://go-upc.com/plans/api
- Open EAN/GTIN DB: https://opengtindb.org/
- Live calls: `world.openfoodfacts.org/api/v2/product/{ean}.json`, `world.openproductsfacts.org/api/v2/...`, `api.upcitemdb.com/prod/trial/lookup?upc=`, `opengtindb.org/?cmd=query`
