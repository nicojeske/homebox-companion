"""The custom fields the companion keeps on a Homebox item, by name (all ``type: "text"``).

Mirrored in ``frontend/src/lib/utils/companionFields.ts``: change both together.
"""

from __future__ import annotations

BARCODE_FIELD = "Barcode"
"""The item's product barcode (GTIN-13, or EAN-8; spec #39, ``product_barcodes``)."""

# The item's state (spec #40, States in Homebox), dates as ``YYYY-MM-DD``.
LENT_TO_FIELD = "Lent to"
LENT_SINCE_FIELD = "Lent since"
DUE_BACK_FIELD = "Due back"
GONE_REASON_FIELD = "Gone reason"
GONE_DATE_FIELD = "Gone date"
STATE_FIELDS = (LENT_TO_FIELD, LENT_SINCE_FIELD, DUE_BACK_FIELD, GONE_REASON_FIELD, GONE_DATE_FIELD)
"""Every state field. The item page shows them on the status card, never as Details rows."""
