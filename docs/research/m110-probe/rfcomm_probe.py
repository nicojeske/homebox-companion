import socket, sys, time, select
ADDR = "E4:BE:43:F6:1B:FA"
queries = [bytes.fromhex(q) for q in sys.argv[1:]] or [bytes.fromhex("1f1108")]
for ch in range(1, 6):
    s = socket.socket(socket.AF_BLUETOOTH, socket.SOCK_STREAM, socket.BTPROTO_RFCOMM)
    s.settimeout(10)
    try:
        s.connect((ADDR, ch))
    except OSError as e:
        print(f"channel {ch}: connect failed: {e}"); s.close(); continue
    print(f"channel {ch}: connected")
    s.setblocking(False)
    def drain(t):
        end = time.time() + t; out = b""
        while time.time() < end:
            r,_,_ = select.select([s], [], [], 0.2)
            if r:
                d = s.recv(256)
                if not d: break
                out += d
        return out
    print("  unsolicited on open:", drain(1.5).hex(" ") or "(none)")
    for q in queries:
        s.send(q)
        print(f"  sent {q.hex(' ')} -> reply:", drain(3).hex(" ") or "(none)")
    s.close(); print("  closed"); break
