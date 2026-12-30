#!/usr/bin/env python3
"""Check actual runtime-visible DEX class annotations, not just string presence."""
import re
import struct
import sys
import zipfile

ANNOTATIONS = {
    "Lcom/getcapacitor/annotation/CapacitorPlugin;",
    "Lcom/getcapacitor/annotation/Permission;",
    "Lcom/getcapacitor/annotation/PermissionCallback;",
    "Lcom/getcapacitor/annotation/ActivityCallback;",
    "Lcom/getcapacitor/PluginMethod;",
    "Lcom/getcapacitor/NativePlugin;",
}
PLUGINS = {
    "Lcom/capacitorjs/plugins/camera/CameraPlugin;": "android.permission.CAMERA",
    "Lcom/capacitorjs/plugins/geolocation/GeolocationPlugin;": "android.permission.ACCESS_FINE_LOCATION",
}
PLUGIN_ANNOTATION = "Lcom/getcapacitor/annotation/CapacitorPlugin;"
classes = {}
with zipfile.ZipFile(sys.argv[1]) as archive:
    dexes = [n for n in archive.namelist() if re.fullmatch(r"classes\d*\.dex|base/dex/classes\d*\.dex", n)]
    assert dexes, "No DEX files"
    for filename in dexes:
        data = archive.read(filename)
        def u4(off):
            return struct.unpack_from("<I", data, off)[0]
        def uleb(off):
            result = shift = 0
            while True:
                b = data[off]
                off += 1
                result |= (b & 127) << shift
                if not b & 128:
                    return result, off
                shift += 7
        def string(idx):
            offset = u4(u4(60) + 4 * idx)
            _, offset = uleb(offset)
            return data[offset:data.index(0, offset)].decode("utf-8", errors="replace")
        def typ(idx):
            return string(u4(u4(68) + 4 * idx))
        def value(offset):
            head = data[offset]
            offset += 1
            kind, width = head & 31, (head >> 5) + 1
            if kind == 0x1c:  # encoded array
                n, offset = uleb(offset)
                vals = []
                for _ in range(n):
                    v, offset = value(offset)
                    vals.append(v)
                return vals, offset
            if kind == 0x1d:  # nested annotation
                return annotation(offset)
            if kind in (0x1e, 0x1f):
                return None, offset
            v = int.from_bytes(data[offset:offset + width], "little")
            return (string(v) if kind == 0x17 else v), offset + width
        def annotation(offset):
            idx, offset = uleb(offset)
            count, offset = uleb(offset)
            values = {}
            for _ in range(count):
                name, offset = uleb(offset)
                v, offset = value(offset)
                values[string(name)] = v
            return (typ(idx), values), offset
        for idx in range(u4(96)):
            off = u4(100) + 32 * idx
            descriptor = typ(u4(off))
            directory = u4(off + 20)
            annotations = {}
            if directory:
                aset = u4(directory)
                if aset:
                    for i in range(u4(aset)):
                        a = u4(aset + 4 + i * 4)
                        if data[a] == 1:  # VISIBILITY_RUNTIME
                            (name, values), _ = annotation(a + 1)
                            annotations[name] = values
            classes[descriptor] = annotations

missing = ANNOTATIONS - classes.keys()
assert not missing, "Missing named annotation classes: " + str(sorted(missing))
for desc, permission in PLUGINS.items():
    assert desc in classes, "Missing plugin class " + desc
    assert PLUGIN_ANNOTATION in classes[desc], "Missing runtime plugin annotation " + desc
    ann = classes[desc][PLUGIN_ANNOTATION]
    assert "permissions" in ann and permission in repr(ann["permissions"]), (desc, ann)
    print("Verified runtime permission annotation:", desc, permission)
print("All Capacitor runtime annotation types retained:", len(ANNOTATIONS))
