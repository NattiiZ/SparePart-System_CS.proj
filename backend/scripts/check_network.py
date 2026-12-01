"""เช็คว่าติด FortiGate/FortiGuard หรือไม่ — รันจากโฟลเดอร์ backend"""
import os
import socket
import ssl
import sys
import urllib.error
import urllib.request

sys.path.insert(0, os.getcwd())
HOST = "sp-tracking.natt-server.online"

print("1) HTTPS cert ...", end=" ", flush=True)
try:
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    with ctx.wrap_socket(socket.create_connection((HOST, 443), timeout=15), server_hostname=HOST) as s:
        cert = s.getpeercert(True)
    print("FORTINET ดัก HTTPS อยู่" if b"Fortinet" in cert else "OK ไม่โดนดัก")
except Exception as err:
    print("ERROR:", err)

print("2) Web Filter ...", end=" ", flush=True)
try:
    req = urllib.request.Request(f"https://{HOST}/api", headers={"User-Agent": "network-check"})
    body = urllib.request.urlopen(req, context=ssl._create_unverified_context(), timeout=15).read()
    print("OK ผ่าน ->", body[:60].decode(errors="ignore"))
except urllib.error.HTTPError as err:
    print("BLOCKED โดน FortiGuard บล็อก" if b"Web Filter" in err.read() else f"HTTP {err.code}")
except Exception as err:
    print("ERROR:", err)

print("3) Database ...", end=" ", flush=True)
try:
    from app.database.connection import engine

    with engine.connect():
        pass
    print("OK ต่อได้")
except Exception as err:
    print("FAIL:", str(err).splitlines()[0][:150])
