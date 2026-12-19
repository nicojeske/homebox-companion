# Homebox Companion

A companion app that keeps a household's Homebox inventory current: adding things, recording what happens to them, and finding them again.

## Language

### Identifying things

**Asset tag**:
A label stuck on one specific item or location (Data Matrix, QR, or a printed asset ID) that identifies exactly that thing in Homebox.
_Avoid_: Barcode, QR code (as a generic name), label

**Product barcode**:
A manufacturer's code (EAN/UPC/GTIN) printed on packaging that identifies a product type, shared by every unit of that product.
_Avoid_: Barcode (unqualified), asset ID

**BLE scanner**:
A dedicated handheld Bluetooth scanner paired with the app, which reads codes and sends them as text.
_Avoid_: Scanner (unqualified), barcode gun

**Camera scan**:
Reading a code with the phone's own camera inside the app.
_Avoid_: QR scan, handy scan

### Keeping the inventory current

**Upkeep**:
Everything done to keep the inventory true after things are first catalogued: adding single new things, recording changes, finding things, and fixing data quality.
_Avoid_: Maintenance (Homebox uses that for item service records)

**Onboarding**:
Cataloguing many existing things at once for the first time, typically a whole shelf, box or room from photos.
_Avoid_: Initial import, bulk scan
