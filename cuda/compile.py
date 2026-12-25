"""Rebuild embedded PTX with NVIDIA NVRTC. Pass the full NVRTC library path."""

import ctypes as c
import sys
from pathlib import Path

root = Path(__file__).resolve().parent
lib = c.CDLL(sys.argv[1])
program = c.c_void_p()


def check(code):
    if code:
        raise RuntimeError(f"NVRTC error {code}")


check(
    lib.nvrtcCreateProgram(
        c.byref(program),
        (root / "inspect.cu").read_bytes(),
        b"inspect.cu",
        0,
        None,
        None,
    )
)
try:
    options = (c.c_char_p * 1)(b"--gpu-architecture=compute_75")
    check(lib.nvrtcCompileProgram(program, len(options), options))
    size = c.c_size_t()
    check(lib.nvrtcGetPTXSize(program, c.byref(size)))
    result = c.create_string_buffer(size.value)
    check(lib.nvrtcGetPTX(program, result))
    (root / "inspect.ptx").write_bytes(result.value.rstrip() + b"\n")
finally:
    check(lib.nvrtcDestroyProgram(c.byref(program)))
