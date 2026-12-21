# Homebox API: behaviour the companion relies on

Facts probed against Homebox 0.26 with `pytest.mark.live` tests. Each section names its probe; rerun that probe before relying on a fact after a Homebox upgrade.

## Writing an item (`PUT /entities/{id}`)

Probe: `tests/test_item_state_probe_live.py` (field round-trip).

- **A PUT replaces the whole item.** Keys left out are reset, not kept: `archived` and the sold fields (`soldDate`, `soldTo`, `soldPrice`, `soldNotes`) go back to unset, and custom fields missing from `fields` are deleted. Start every write from `entity_update_payload(GET result)` (`homebox_companion/homebox/payloads.py`) and merge into it.
- **Custom fields keep their id** when changed through `merge_custom_fields` (`server/services/item_fields.py`). New entries without an `id` are appended and get one.
- **Clearing a custom field means leaving it out.** Sending `textValue: ""` keeps the field, empty, with its id.
- **Number fields hold whole numbers.** A PUT with `numberValue: 2.5` answers 500.
- Fields read back with all of `id`, `type`, `name`, `textValue`, `numberValue`, `booleanValue`; the unused ones as `""` / `0` / `false`.
- `soldDate` is `YYYY-MM-DD`; unset reads back `""`, and `None`, `""` or `"0001-01-01"` all clear it. `soldPrice` is a float.
- Two-step create: `POST /items`, then a PUT for the extended fields (manufacturer, model, serial).

## Reading items

- **Item lists carry no custom fields.** `GET /entities` (lists, search, recent) returns `archived` but not `fields`. A list that needs a custom field (Lent to, Due back) costs one `GET /entities/{id}` per item, or a query on the field's value (seen while building spec #40; no probe yet).
- **Filter by a custom field's value:** `GET /entities?fields=<Name>=<value>&includeArchived=true`. The match is exact and case-sensitive. Probe: `tests/test_barcode_live.py`.
- **Archived items are hidden from lists** unless `includeArchived=true`. `GET /assets/{id}` (asset ID lookup) includes them. Probe: `tests/test_entity_holders_live.py`.
- **Distinct values of a field:** `GET /entities/fields/values?field=<Name>` returns a flat `list[str]`: raw values (no trimming or case folding, `""` included), archived items included, creation order. The field name is case-sensitive. Probe: `tests/test_item_state_probe_live.py` (Borrower seed).

## Photos

Probe: `tests/test_item_state_probe_live.py` (photos for AI).

- `attachments` (from `GET /entities/{id}`) are in upload order; the first upload becomes primary; thumbnails are nested in their photo, not separate attachments.
- Homebox stores uploads as they come (a 12 MP camera JPEG stays ~3.5 MB). `encode_image_bytes_to_data_uri` sends ~0.7 MB per 12 MP photo; it is synchronous CPU work, so run it with `asyncio.to_thread`.
- `get_attachment` shares the client's write rate limiter (30/s, burst 10).
