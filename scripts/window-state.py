"""Read-only Win32 metadata for this application's window. No input or OS settings changes."""
import ctypes
from ctypes import wintypes
import json
import sys

user32 = ctypes.WinDLL("user32", use_last_error=True)
user32.IsWindowVisible.argtypes = [wintypes.HWND]
user32.IsWindowVisible.restype = wintypes.BOOL
user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
read_style = getattr(user32, "GetWindowLongPtrW", user32.GetWindowLongW)
read_style.argtypes = [wintypes.HWND, ctypes.c_int]
read_style.restype = ctypes.c_ssize_t

def inspect(handle):
    owner = wintypes.DWORD()
    user32.GetWindowThreadProcessId(handle, ctypes.byref(owner))
    style = read_style(handle, -20)
    return {"handle": str(handle), "pid": owner.value, "visible": bool(user32.IsWindowVisible(handle)),
            "toolWindow": bool(style & 0x80), "appWindow": bool(style & 0x40000)}

if sys.argv[1] == "--pid":
    target = int(sys.argv[2])
    matches = []
    user32.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    callback_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    @callback_type
    def visit(handle, _):
        owner = wintypes.DWORD()
        user32.GetWindowThreadProcessId(handle, ctypes.byref(owner))
        if owner.value == target:
            title = ctypes.create_unicode_buffer(256)
            user32.GetWindowTextW(handle, title, 256)
            if title.value in ("Interview Assistant", "Interview Copilot"):
                matches.append(inspect(handle))
        return True
    user32.EnumWindows(visit, 0)
    print(json.dumps(matches))
else:
    print(json.dumps(inspect(int(sys.argv[1]))))
