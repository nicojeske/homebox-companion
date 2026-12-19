"""Live probe for the wayfinder upkeep research (issue #4): disposal, lending, asset IDs.

Throwaway: prints compact observations for docs/research/homebox-upkeep-api.md; asserts nothing.
Run: uv run pytest -m live -s tests/test_upkeep_api_probe_live.py
"""

from __future__ import annotations

import uuid

import pytest

from homebox_companion import HomeboxClient

pytestmark = pytest.mark.live


@pytest.mark.asyncio
async def test_probe(homebox_api_url: str, homebox_credentials: tuple[str, str]) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as hb:
        token = (await hb.login(*homebox_credentials))["token"]
        H = hb._auth_headers(token, content_type="application/json")
        B, c = hb.base_url, hb.client
        tag = uuid.uuid4().hex[:6]
        etype = await hb._resolve_entity_type_id(token, is_location=False)

        async def get(path, **params):
            return await c.get(f"{B}{path}", headers=H, params=params or None)

        async def mk(name, parent, **extra):
            r = await c.post(f"{B}/entities", headers=H, json={"name": name, "quantity": 1, "parentId": parent, "entityTypeId": etype, **extra})
            assert r.status_code in (200, 201), r.text
            return r.json()

        async def put(item_id, **over):
            full = (await get(f"/entities/{item_id}")).json()
            body = {
                "name": full["name"], "description": "", "quantity": 1, "assetId": full["assetId"],
                "parentId": (full.get("parent") or {}).get("id"), "tagIds": [t["id"] for t in full.get("tags", [])],
                "fields": full.get("fields", []),
            }
            body.update(over)
            body = {k: v for k, v in body.items() if v is not Ellipsis}
            return await c.put(f"{B}/entities/{item_id}", headers=H, json=body)

        async def aid(item_id):
            return (await get(f"/entities/{item_id}")).json()["assetId"]

        loc = (await hb.list_locations(token))[0]["id"]
        made: list[str] = []

        print("\n=== A. ASSET IDS ===")
        a = await mk(f"pA-{tag}", loc); b = await mk(f"pB-{tag}", loc); made += [a["id"], b["id"]]
        print("auto IDs on create:", a["assetId"], b["assetId"])
        x = await mk(f"pX-{tag}", loc, assetId="000-777"); made.append(x["id"])
        print("POST with assetId=000-777 ->", x["assetId"], "(create ignores the field)")
        r = await put(a["id"], assetId="000-900"); print("PUT 000-900:", r.status_code, "->", await aid(a["id"]))
        r = await put(b["id"], assetId="000-900"); print("PUT same id on 2nd item:", r.status_code, "->", await aid(b["id"]))
        r = await get("/assets/000-900"); print("GET /assets/000-900: total", r.json()["total"], [i["name"] for i in r.json()["items"]])
        r = await get("/assets/000900"); print("GET /assets/000900 (no dash): total", r.json()["total"])
        r = await get("/assets/000-999"); print("GET /assets/000-999 unused:", r.status_code, r.json())
        r = await get("/assets/abc"); print("GET /assets/abc:", r.status_code)
        r = await get("/entities", q="#000-900"); print("q=#000-900:", r.json()["total"])
        n = await mk(f"pN-{tag}", loc); made.append(n["id"]); print("next auto ID after manual 000-900 ->", n["assetId"])
        for label, val in [("1234567", "1234567"), ("garbage 'x1'", "x1"), ("empty ''", ""), ("zero '0'", "0"), ("000-050 (below highest)", "000-050")]:
            r = await put(n["id"], assetId=val); print(f"PUT assetId={label}: HTTP {r.status_code} -> readback {await aid(n['id']) if r.status_code == 200 else '-'!r}")
        r = await put(n["id"], assetId=Ellipsis); print("PUT omitting assetId: HTTP", r.status_code, "-> readback", repr(await aid(n["id"])))
        # highest counts archived?
        z = await mk(f"pZ-{tag}", loc); made.append(z["id"])
        await put(z["id"], assetId="000-950", archived=True)
        w = await mk(f"pW-{tag}", loc); made.append(w["id"]); print("after archived item holds 000-950, next auto ->", w["assetId"])
        # locations: asset IDs?
        lo = await hb.create_location(token, name=f"pLoc-{tag}")
        print("new location assetId:", (await get(f"/entities/{lo['id']}")).json()["assetId"])
        lid = lo["id"]
        full = (await get(f"/entities/{lid}")).json()
        r = await c.put(f"{B}/entities/{lid}", headers=H, json={"name": full["name"], "description": "", "quantity": 1, "assetId": "000-960", "parentId": None, "tagIds": [], "entityTypeId": full["entityType"]["id"]})
        print("PUT assetId=000-960 on a LOCATION:", r.status_code)
        r = await get("/assets/000-960"); print("GET /assets/000-960 (location):", r.json()["total"], [(i["name"], i.get("entityType", {}).get("isLocation")) for i in r.json()["items"]])
        r = await c.get(f"{B}/labelmaker/asset/000-999", headers=H); print("label for unassigned 000-999:", r.status_code, r.text[:80])
        r = await c.get(f"{B}/labelmaker/asset/000-900", headers=H); print("label for 000-900:", r.status_code, r.headers.get("content-type"), r.content[:4])
        r = await c.post(f"{B}/actions/ensure-asset-ids", headers=H); print("ensure-asset-ids:", r.json())

        print("\n=== B. DISPOSAL ===")
        d = await mk(f"pD-{tag}", loc, ); made.append(d["id"])
        r = await put(d["id"], soldDate="2026-12-01", soldTo="Anna", soldPrice=12.5, soldNotes="kleinanzeigen", archived=True)
        f = (await get(f"/entities/{d['id']}")).json()
        print("sold+archived readback:", {k: f.get(k) for k in ("archived", "soldDate", "soldTo", "soldPrice", "soldNotes")})
        print("search q default:", (await get("/entities", q=f"pD-{tag}")).json()["total"], "| includeArchived:", (await get("/entities", q=f"pD-{tag}", includeArchived="true")).json()["total"])
        print("by parentIds default vs includeArchived:", (await get("/entities", parentIds=loc, pageSize=500)).json()["total"], (await get("/entities", parentIds=loc, pageSize=500, includeArchived="true")).json()["total"])
        print("/assets finds archived:", (await get(f"/assets/{f['assetId']}")).json()["total"], "| q=#id finds archived:", (await get("/entities", q=f"#{f['assetId']}")).json()["total"])
        print("GET /entities/{id} works for archived:", (await get(f"/entities/{d['id']}")).status_code, "| summary has soldDate:", (await get("/entities", q=f"pD-{tag}", includeArchived="true")).json()["items"][0].get("soldDate"))
        s0 = (await get("/groups/statistics")).json()["totalItems"]
        print("statistics totalItems:", s0, "(archived counted? compare below)")
        e = await mk(f"pE-{tag}", loc); made.append(e["id"])
        await put(e["id"], soldDate="2026-12-02", soldTo="Bob")
        print("sold-but-not-archived visible in default list:", (await get("/entities", q=f"pE-{tag}")).json()["total"])
        r = await c.patch(f"{B}/entities/{e['id']}", headers=H, json={"archived": True}); print("PATCH archived -> HTTP", r.status_code, "archived now:", (await get(f"/entities/{e['id']}")).json()["archived"])
        r = await c.put(f"{B}/entities/{d['id']}", headers=H, json={"name": f"pD-{tag}", "quantity": 1, "assetId": f["assetId"], "parentId": loc, "tagIds": []})
        f2 = r.json(); print("PUT omitting archived/sold* resets:", {k: f2.get(k) for k in ("archived", "soldDate", "soldTo", "soldPrice")})
        # unarchive
        await put(d["id"], archived=False); print("restore by PUT archived=false:", (await get(f"/entities/{d['id']}")).json()["archived"])

        print("\n=== C. LENDING ===")
        l = await mk(f"pL-{tag}", loc); made.append(l["id"])
        flds = [{"type": "text", "name": "Lent to", "textValue": "Anna"}, {"type": "time", "name": "Lent since", "textValue": "2026-12-10"}]
        r = await put(l["id"], fields=flds); print("PUT custom fields:", r.status_code, [(q["name"], q["type"], q["textValue"]) for q in r.json()["fields"]])
        print("fields filter exact:", (await get("/entities", fields="Lent to=Anna")).json()["total"], "| lowercase:", (await get("/entities", fields="Lent to=anna")).json()["total"], "| partial:", (await get("/entities", fields="Lent to=Ann")).json()["total"])
        print("two-field filter OR semantics (Lent to=Anna & Lent to=Zed):", (await get("/entities", fields=["Lent to=Anna", "Lent to=Zed"])).json()["total"], "| (Lent to=Zed & Lent since=2026-12-10):", (await get("/entities", fields=["Lent to=Zed", "Lent since=2026-12-10"])).json()["total"])
        print("free-text q=Anna (field value only, notes empty):", (await get("/entities", q="Anna")).json()["total"])
        print("GET /entities/fields:", (await get("/entities/fields")).json())
        r = await get("/entities/fields/values", field="Lent to"); print("GET /entities/fields/values?field=Lent to:", r.status_code, r.text[:80])
        r = await put(l["id"], notes="Lent to Anna 2026-12-10"); print("notes searchable by q='Anna':", (await get("/entities", q="Anna")).json()["total"])
        # PUT omitting fields wipes
        r = await put(l["id"], fields=Ellipsis); print("PUT omitting fields wipes custom fields:", r.json()["fields"] == [])
        t = await c.post(f"{B}/tags", headers=H, json={"name": f"Lent-{tag}", "color": "", "description": ""}); tid = t.json()["id"]
        await put(l["id"], tagIds=[tid], fields=flds)
        print("tag filter:", (await get("/entities", tags=tid)).json()["total"], "| negateTags excludes it:", l["id"] not in [i["id"] for i in (await get("/entities", tags=tid, negateTags="true", pageSize=500)).json()["items"]])
        lo2 = await hb.create_location(token, name=f"Lent out {tag}")
        r = await c.patch(f"{B}/entities/{l['id']}", headers=H, json={"parentId": lo2["id"]})
        print("PATCH parentId (move):", r.status_code, "parent now:", ((await get(f"/entities/{l['id']}")).json().get("parent") or {}).get("name"), "| fields kept:", len((await get(f"/entities/{l['id']}")).json()["fields"]))
        r = await c.post(f"{B}/entities/{l['id']}/maintenance", headers=H, json={"name": "Lent to Anna", "description": "", "completedDate": "2026-12-10", "scheduledDate": "", "cost": "0"})
        print("POST maintenance entry:", r.status_code, "| per-item list:", [m["name"] for m in (await get(f"/entities/{l['id']}/maintenance")).json()])
        r = await get("/maintenance"); print("GET /maintenance (no filter):", r.status_code)
        r = await get("/maintenance", status="completed"); print("GET /maintenance?status=completed:", r.status_code, r.text[:100])

        for i in made:
            await c.delete(f"{B}/entities/{i}", headers=H)
        await c.delete(f"{B}/tags/{tid}", headers=H)
        for i in (lid, lo2["id"]):
            await c.delete(f"{B}/entities/{i}", headers=H)
