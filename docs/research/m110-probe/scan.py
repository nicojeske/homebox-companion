import asyncio
from bleak import BleakScanner
async def main():
    found = await BleakScanner.discover(timeout=8.0, return_adv=True)
    for addr,(d,adv) in found.items():
        if addr.upper().startswith("E4:BE:43") or (adv.local_name or "").startswith("Q199"):
            print(addr, adv.local_name, adv.rssi, adv.service_uuids, adv.manufacturer_data)
    print("total", len(found))
asyncio.run(main())
