import os
import struct
import sys
import zipfile

if len(sys.argv) != 4:
    print(f"Usage: {sys.argv[0]} <apk_path> <web_dir> <dex_path>", file=sys.stderr)
    sys.exit(2)

apk_path, web_dir, dex_path = sys.argv[1], sys.argv[2], sys.argv[3]

STORE_EXTS = {
    ".webp", ".png", ".jpg", ".jpeg", ".gif",
    ".ttf", ".otf", ".woff", ".woff2",
}
SKIP_NAMES = {".ds_store", "thumbs.db"}

with zipfile.ZipFile(apk_path, "a") as zf:
    zf.write(dex_path, "classes.dex", compress_type=zipfile.ZIP_DEFLATED)
    count = 0
    for root, _, files in os.walk(web_dir):
        for fname in sorted(files):
            if fname.lower() in SKIP_NAMES:
                continue
            full = os.path.join(root, fname)
            rel = os.path.relpath(full, web_dir).replace("\\", "/")
            arcname = f"assets/{rel}"
            ext = os.path.splitext(fname)[1].lower()
            comp = zipfile.ZIP_STORED if ext in STORE_EXTS else zipfile.ZIP_DEFLATED
            zf.write(full, arcname, compress_type=comp)
            count += 1

print(f"Packed classes.dex + {count} web asset(s) with POSIX forward slashes.")

# Verify ZERO backslashes in the raw ZIP central directory
file_size = os.path.getsize(apk_path)
with open(apk_path, "rb") as rf:
    tail_size = min(file_size, 65557)
    rf.seek(file_size - tail_size)
    tail = rf.read(tail_size)
    eocd = tail.rfind(b"PK\x05\x06")
    if eocd == -1 or eocd + 22 > len(tail):
        print("ERROR: Could not locate ZIP EOCD record.", file=sys.stderr)
        sys.exit(1)
    cd_size, cd_off = struct.unpack_from("<II", tail, eocd + 12)
    rf.seek(cd_off)
    cd_data = rf.read(cd_size)

pos = 0
bad = []
asset_count = 0
while pos + 46 <= len(cd_data):
    if cd_data[pos:pos + 4] != b"PK\x01\x02":
        break
    nlen, elen, clen = struct.unpack_from("<HHH", cd_data, pos + 28)
    end = pos + 46 + nlen
    if end > len(cd_data):
        break
    name = cd_data[pos + 46:end].decode("utf-8", "replace")
    if name.startswith("assets/"):
        asset_count += 1
    if "\\" in name:
        bad.append(name)
    pos += 46 + nlen + elen + clen

print(f"Raw ZIP check: {asset_count} assets/ entries, {len(bad)} backslash entries.")
if bad:
    print("ERROR: Found backslash entries:", bad[:5], file=sys.stderr)
    sys.exit(1)
