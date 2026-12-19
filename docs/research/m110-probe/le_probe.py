import asyncio, sys
from dbus_fast.aio import MessageBus
from dbus_fast import BusType, Message, Variant, MessageType

DEV = "/org/bluez/hci0/dev_E4_BE_43_F6_1B_FA"
QUERY = bytes.fromhex(sys.argv[1]) if len(sys.argv) > 1 else bytes.fromhex("1f1108")

async def call(bus, path, iface, member, sig="", body=None):
    r = await bus.call(Message(destination="org.bluez", path=path, interface=iface, member=member, signature=sig, body=body or []))
    if r.message_type == MessageType.ERROR:
        raise RuntimeError(f"{iface}.{member}: {r.error_name} {r.body}")
    return r.body

async def prop(bus, path, iface, name):
    return (await call(bus, path, "org.freedesktop.DBus.Properties", "Get", "ss", [iface, name]))[0].value

async def main():
    bus = await MessageBus(bus_type=BusType.SYSTEM).connect()
    notes = []
    def on_msg(m):
        if m.member == "PropertiesChanged" and m.path and m.path.startswith(DEV):
            iface, changed, _ = m.body
            if "Value" in changed:
                notes.append((m.path, bytes(changed["Value"].value)))
                print("  NOTIFY", m.path.rsplit("/",1)[-1], bytes(changed["Value"].value).hex(" "))
            else:
                print("  changed", m.path.rsplit("/",1)[-1], {k: v.value for k,v in changed.items()})
    bus.add_message_handler(on_msg)
    await bus.call(Message(destination="org.freedesktop.DBus", path="/org/freedesktop/DBus", interface="org.freedesktop.DBus", member="AddMatch", signature="s",
               body=[f"type='signal',sender='org.bluez',interface='org.freedesktop.DBus.Properties',path_namespace='{DEV}'"]))

    print("Connecting LE bearer...")
    try:
        await call(bus, DEV, "org.bluez.Bearer.LE1", "Connect")
    except RuntimeError as e:
        if "AlreadyConnected" not in str(e): raise
        print("  (already connected)")
    for _ in range(60):
        if await prop(bus, DEV, "org.bluez.Device1", "ServicesResolved"): break
        await asyncio.sleep(0.5)
    print("LE.Connected", await prop(bus, DEV, "org.bluez.Bearer.LE1", "Connected"),
          "BREDR.Connected", await prop(bus, DEV, "org.bluez.Bearer.BREDR1", "Connected"),
          "Paired", await prop(bus, DEV, "org.bluez.Device1", "Paired"))

    objs = (await call(bus, "/", "org.freedesktop.DBus.ObjectManager", "GetManagedObjects"))[0]
    chars = {}
    print("\nGATT table:")
    for path in sorted(p for p in objs if p.startswith(DEV + "/")):
        ifs = objs[path]
        if "org.bluez.GattService1" in ifs:
            print(f"SERVICE {ifs['org.bluez.GattService1']['UUID'].value}  ({path.rsplit('/',1)[-1]})")
        elif "org.bluez.GattCharacteristic1" in ifs:
            c = ifs["org.bluez.GattCharacteristic1"]
            uuid = c["UUID"].value; chars[uuid[4:8]] = path
            print(f"  CHAR {uuid}  {c['Flags'].value}")
        elif "org.bluez.GattDescriptor1" in ifs:
            print(f"    DESC {ifs['org.bluez.GattDescriptor1']['UUID'].value}")

    # safe reads of readable standard chars (device info etc.)
    for short, path in chars.items():
        flags = objs[path]["org.bluez.GattCharacteristic1"]["Flags"].value
        if "read" in flags:
            try:
                v = bytes((await call(bus, path, "org.bluez.GattCharacteristic1", "ReadValue", "a{sv}", [{}]))[0])
                print(f"READ {short}: {v.hex(' ')}  {v!r}")
            except Exception as e:
                print(f"READ {short}: {e}")

    if "ff03" in chars:
        print("\nStartNotify ff03...")
        try:
            await call(bus, chars["ff03"], "org.bluez.GattCharacteristic1", "StartNotify")
            print("  StartNotify OK")
        except Exception as e:
            print("  StartNotify FAILED:", e)
        await asyncio.sleep(1.5)
    if "ff02" in chars:
        print(f"Write {QUERY.hex(' ')} to ff02 (command, no response)...")
        try:
            await call(bus, chars["ff02"], "org.bluez.GattCharacteristic1", "WriteValue", "aya{sv}",
                       [QUERY, {"type": Variant("s", "command")}])
            print("  write OK")
        except Exception as e:
            print("  write FAILED:", e)
        await asyncio.sleep(4)
        print("  notifications received:", len(notes))
        import time, os
        hold = int(os.environ.get("HOLD", "0"))
        if hold:
            t0 = time.time()
            while time.time() - t0 < hold:
                await asyncio.sleep(5)
                c = await prop(bus, DEV, "org.bluez.Bearer.LE1", "Connected")
                print(f"  t+{time.time()-t0:4.0f}s LE.Connected={c}")
                if not c: break
            if c:
                await call(bus, chars["ff02"], "org.bluez.GattCharacteristic1", "WriteValue", "aya{sv}",
                           [QUERY, {"type": Variant("s", "command")}])
                await asyncio.sleep(3)
                print("  after hold, notifications:", len(notes))
    try:
        await call(bus, chars.get("ff03", DEV), "org.bluez.GattCharacteristic1", "StopNotify")
    except Exception: pass
    print("\nDisconnecting LE...")
    await call(bus, DEV, "org.bluez.Bearer.LE1", "Disconnect")
    await asyncio.sleep(1)
    print("LE.Connected", await prop(bus, DEV, "org.bluez.Bearer.LE1", "Connected"))

asyncio.run(main())
