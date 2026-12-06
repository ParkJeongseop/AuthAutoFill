#!/usr/bin/env python3
"""삼성 인터넷용 확장을 묶는다.

저장소 루트의 확장 파일에 samsung/extension의 파일을 더하고, manifest.json을 삼성용(MV2)으로 바꿔
out/ext 폴더와 서명된 out/src-manifest2.crx를 만든다. 출력 폴더는 그대로 앱의 assets가 된다
(ext는 설정 화면 웹뷰가, .crx는 삼성 인터넷이 쓴다). 확장 ID(서명 키에서 나온다)를 표준 출력으로 낸다.

    pack_extension.py <저장소 루트> <출력 폴더> <서명 키 .pem>
"""
import hashlib
import io
import json
import os
import shutil
import struct
import subprocess
import sys
import zipfile

# publish.sh의 FILES와 같아야 한다.
FILES = ['_locales', 'autofill.js', 'banner.css', 'common.js', 'icon.png', 'popup.html', 'script.js', 'style.css']


def samsung_manifest(root):
    """공용 manifest.json에 manifest.samsung.json을 덮어써 MV2 매니페스트를 만든다."""
    with open(os.path.join(root, 'manifest.json'), encoding='utf-8') as f:
        manifest = json.load(f)
    with open(os.path.join(root, 'samsung', 'extension', 'manifest.samsung.json'), encoding='utf-8') as f:
        overlay = json.load(f)

    # MV3 → MV2: action은 browser_action으로 이름만 바뀐다. Firefox 전용 키는 뺀다.
    manifest['browser_action'] = manifest.pop('action')
    manifest.pop('browser_specific_settings', None)
    manifest.pop('developer', None)
    manifest['permissions'] = manifest.get('permissions', []) + overlay.pop('permissions', [])
    manifest.update(overlay)
    return manifest


def protobuf_field(number, payload):
    def varint(value):
        out = b''
        while True:
            byte = value & 0x7F
            value >>= 7
            out += bytes([byte | (0x80 if value else 0)])
            if not value:
                return out
    return varint(number << 3 | 2) + varint(len(payload)) + payload


def crx3(archive, key):
    """zip을 CRX3로 서명한다. (형식: Cr24, 버전 3, 헤더 길이, CrxFileHeader, zip)"""
    public_key = subprocess.check_output(['openssl', 'rsa', '-in', key, '-pubout', '-outform', 'DER'],
                                         stderr=subprocess.DEVNULL)
    crx_id = hashlib.sha256(public_key).digest()[:16]
    signed_data = protobuf_field(1, crx_id)
    to_sign = b'CRX3 SignedData\x00' + struct.pack('<I', len(signed_data)) + signed_data + archive
    signature = subprocess.run(['openssl', 'dgst', '-sha256', '-sign', key], input=to_sign,
                               stdout=subprocess.PIPE, check=True).stdout
    header = protobuf_field(2, protobuf_field(1, public_key) + protobuf_field(2, signature)) \
        + protobuf_field(10000, signed_data)
    extension_id = ''.join(chr(ord('a') + (b >> 4)) + chr(ord('a') + (b & 15)) for b in crx_id)
    return b'Cr24' + struct.pack('<II', 3, len(header)) + header + archive, extension_id


def main():
    root, out, key = sys.argv[1:4]
    ext = os.path.join(out, 'ext')
    shutil.rmtree(ext, ignore_errors=True)
    os.makedirs(ext)

    for name in FILES:
        source = os.path.join(root, name)
        if os.path.isdir(source):
            shutil.copytree(source, os.path.join(ext, name))
        else:
            shutil.copy(source, ext)
    shutil.copy(os.path.join(root, 'samsung', 'extension', 'background.js'), ext)
    with open(os.path.join(ext, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(samsung_manifest(root), f, ensure_ascii=False, indent=4)

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
        for directory, _, files in sorted(os.walk(ext)):
            for name in sorted(files):
                if name.startswith('.'):
                    continue
                path = os.path.join(directory, name)
                archive.write(path, os.path.relpath(path, ext))

    crx, extension_id = crx3(buffer.getvalue(), key)
    with open(os.path.join(out, 'src-manifest2.crx'), 'wb') as f:
        f.write(crx)
    print(extension_id)


if __name__ == '__main__':
    main()
