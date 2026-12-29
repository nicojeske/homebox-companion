"""Tidy a product title from a barcode lookup (spec #39): marketplace titles carry sales words.

The person's Name instruction (field preferences) replaces the default one, as in every prompt.
"""

from __future__ import annotations

from .llm import chat_completion
from .prompts import build_language_instruction, resolve_name_instruction


async def tidy_product_title(
    title: str,
    *,
    brand: str | None,
    customizations: dict[str, str],
    output_language: str | None = None,
) -> str:
    """The title as the Name of an inventory item; empty when the model gave none.

    Raises like ``chat_completion`` (no model configured, provider errors).
    """
    system = (
        "You turn a shop's product title into the name of one item in a home inventory.\n"
        "Keep what identifies the thing (type, brand, model, size, colour, amount). Drop sales words,"
        " promises, gifts, seller names and repetitions. Invent nothing.\n"
        f"Name format: {resolve_name_instruction(customizations, output_language)}"
        f"{build_language_instruction(output_language)}\n"
        'Return only JSON: {"name": "..."}'
    )
    user = f"Title: {title}" + (f"\nBrand: {brand}" if brand else "")
    parsed = await chat_completion(
        [{"role": "system", "content": system}, {"role": "user", "content": user}],
        expected_keys=["name"],
    )
    return str(parsed.get("name") or "").strip()
