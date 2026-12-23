# จำกัดการ login ผิด กันการเดารหัสผ่าน
# เก็บในหน่วยความจำของแต่ละ worker (restart แล้วเริ่มนับใหม่ / มี n worker = ผิดได้มากสุด n เท่าของค่าที่ตั้ง)
import threading
import time
from collections import deque

from app.core.config import LOGIN_MAX_FAILS_ACCOUNT, LOGIN_MAX_FAILS_IP, LOGIN_WINDOW_SECONDS

_MAX_KEYS = 10_000
_fails: dict[tuple, deque] = {}
_lock = threading.Lock()


def _keys(ip: str, user_id: str):
    # นับบัญชีคู่กับ IP: คนอื่นกดผิดแทนไม่ทำให้เจ้าของบัญชีถูกล็อก
    return (
        ((ip, user_id.strip()[:50]), LOGIN_MAX_FAILS_ACCOUNT),
        ((ip,), LOGIN_MAX_FAILS_IP),
    )


def _drop_old(times: deque, now: float):
    while times and times[0] <= now - LOGIN_WINDOW_SECONDS:
        times.popleft()


def reserve_attempt(ip: str, user_id: str) -> int:
    """นับครั้งนี้เป็นผิดไว้ก่อน (กันยิงพร้อมกันหลายคำขอ) คืนจำนวนวินาทีที่ต้องรอ, 0 = ลองได้"""
    now = time.monotonic()
    with _lock:
        if len(_fails) >= _MAX_KEYS:
            for key in list(_fails):
                _drop_old(_fails[key], now)
                if not _fails[key]:
                    del _fails[key]

        wait = 0
        for key, limit in _keys(ip, user_id):
            times = _fails.get(key)
            if times:
                _drop_old(times, now)
                if len(times) >= limit:
                    wait = max(wait, int(times[0] + LOGIN_WINDOW_SECONDS - now) + 1)
        if wait:
            return wait

        for key, _ in _keys(ip, user_id):
            _fails.setdefault(key, deque()).append(now)
        return 0


def login_succeeded(ip: str, user_id: str):
    """login ผ่าน: ล้างของบัญชีนี้ และคืนครั้งที่นับไว้ของ IP"""
    account, ip_only = (key for key, _ in _keys(ip, user_id))
    with _lock:
        _fails.pop(account, None)
        if _fails.get(ip_only):
            _fails[ip_only].pop()
