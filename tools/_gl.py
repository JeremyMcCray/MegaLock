"""How the tools' headless Chromium draws.

By default it uses the graphics card. Set MEGALOCK_GL=software to use Chromium's built-in software
renderer instead: it needs no card, but it draws every pixel on the processor and keeps every core
busy for as long as the game is on screen.
"""
import os, sys

SOFTWARE = ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
_ANGLE = {"win32": "d3d11", "darwin": "metal"}.get(sys.platform, "gl")
HARDWARE = [f"--use-angle={_ANGLE}", "--enable-gpu", "--ignore-gpu-blocklist"]

GL_ARGS = SOFTWARE if os.environ.get("MEGALOCK_GL", "").lower() == "software" else HARDWARE
