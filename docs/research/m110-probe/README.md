# M110 no-print transport probe (2026-12-19)

Run from the Linux desktop (BlueZ 5.88) against the user's M110 `Q199G4391370147` (`E4:BE:43:F6:1B:FA`, firmware 2.1.8).
Only status queries (`1f 11 07/08/09`) were sent. No raster, feed or media command.

- `scan.py`: BLE advertisement scan (bleak).
- `le_probe.py <hexquery>`: forces the **LE** bearer via `org.bluez.Bearer.LE1.Connect`, dumps the GATT table, subscribes `FF03`, writes the query to `FF02`, prints notifications. `HOLD=45` keeps the link open to test idle drops.
- `rfcomm_probe.py <hexquery>...`: classic RFCOMM socket (channel 1) with the same queries.

Run: `uv run --with dbus-fast python -I le_probe.py 1f1108`, `python3 -I rfcomm_probe.py 1f1108 1f1107 1f1109`.

## Results

GATT over LE (unpaired over LE; BR/EDR bonded):

| Service | Characteristic | Properties |
|---|---|---|
| `1800` GAP | `2A00` device name | read (`Q199G4391370147`) |
| `FF00` | `FF01` | read (empty) |
| | `FF02` | write, write-without-response |
| | `FF03` | notify (CCCD `2902`) |

`AF30` and `1101` (SPP) are advertised but `AF30` exposes no GATT service. No HID `1812` service.

| Query | LE (`FF02` write, `FF03` notify) | Classic RFCOMM ch 1 |
|---|---|---|
| `1f 11 08` battery | `1a 04 5d` (93%) | `1a 04 5e` (94%) |
| `1f 11 07` firmware | `1a 07 02 01 08` | `1a 07 02 01 08` |
| `1f 11 09` serial | `1a 08` + `Q199G4391370147` | same |

On subscribe the printer pushes `01 01` and `02 b6 00`; `01 01` also precedes each reply (meaning unknown).
`FF03` subscribe works **without LE pairing**. The unpaired LE link stayed up 45 s idle and still answered (no 28.8 s drop).
Both transports answered while both links were up.
