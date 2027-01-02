#!/usr/bin/env python3
"""Fail CI if VYRE requests Android permissions outside its reviewed allowlist."""
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

manifest = Path("android/app/src/main/AndroidManifest.xml")
if not manifest.is_file():
    raise SystemExit(f"Android manifest not found: {manifest}")

android = "{http://schemas.android.com/apk/res/android}"
root = ET.parse(manifest).getroot()
requested = sorted(
    node.attrib.get(android + "name", "")
    for node in root.findall("uses-permission")
)
requested = [name for name in requested if name]
allowed = {"android.permission.INTERNET"}
unexpected = sorted(set(requested) - allowed)
if unexpected:
    print("Unreviewed Android permissions found:", file=sys.stderr)
    for permission in unexpected:
        print(f" - {permission}", file=sys.stderr)
    raise SystemExit(1)

application = root.find("application")
if application is None:
    raise SystemExit("Android application element is missing")
if application.attrib.get(android + "usesCleartextTraffic", "false").lower() == "true":
    raise SystemExit("Cleartext HTTP traffic must remain disabled")

print("Android permission audit passed.")
print("Requested permissions: " + (", ".join(requested) if requested else "none"))
print("No broad storage, location, camera, microphone, contacts, or SMS permissions requested.")
