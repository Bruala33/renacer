#!/usr/bin/env python3
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import time

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(ROOT_DIR, "app", "static")
ANDROID_WWW_DIR = os.path.join(ROOT_DIR, "app", "src", "main", "assets", "www")
LEGACY_DUP_WWW_DIR = os.path.join(ROOT_DIR, "android", "app", "src", "main", "assets", "www")

EXCLUDE_NAMES = {"PianoCommunity.apk", "apk_meta.json", "downloads", "__pycache__", "game.html", "trailer.html"}
# Heavy AI model/runtime directories (~64MB) are loaded on-demand from jsDelivr/HuggingFace CDN + CacheStorage
# so the official APK stays compact (~25MB, well below GitHub/AI Studio 50MB sync limits) with 0 Render traffic.
EXCLUDE_ASSETS_SUBPATHS = {
    os.path.normpath("assets/models"),
    os.path.normpath("assets/vendor/transformers"),
}


def _copy_dir_filtered(src_root: str, dst_root: str, rel_prefix: str = ""):
    os.makedirs(dst_root, exist_ok=True)
    for entry in os.listdir(src_root):
        rel_path = os.path.normpath(os.path.join(rel_prefix, entry)) if rel_prefix else os.path.normpath(entry)
        if rel_path in EXCLUDE_ASSETS_SUBPATHS:
            continue
        src_path = os.path.join(src_root, entry)
        dst_path = os.path.join(dst_root, entry)
        if os.path.isdir(src_path):
            _copy_dir_filtered(src_path, dst_path, rel_path)
        else:
            shutil.copy2(src_path, dst_path)


def sync_web_to_android_assets():
    # Preserve root leaderboard.json into app/static/leaderboard.json if present
    root_lb = os.path.join(ROOT_DIR, "leaderboard.json")
    static_lb = os.path.join(STATIC_DIR, "leaderboard.json")
    if os.path.exists(root_lb):
        shutil.copy2(root_lb, static_lb)

    # Ensure game.html and index.html in app/static are identical for the web server
    idx_html = os.path.join(STATIC_DIR, "index.html")
    game_html = os.path.join(STATIC_DIR, "game.html")
    if os.path.exists(idx_html):
        shutil.copy2(idx_html, game_html)

    # Remove legacy duplicate android/app/src/main/assets/www directory to keep repo lightweight
    if os.path.exists(LEGACY_DUP_WWW_DIR):
        shutil.rmtree(LEGACY_DUP_WWW_DIR, ignore_errors=True)

    os.makedirs(ANDROID_WWW_DIR, exist_ok=True)
    # Remove any stale game.html or excluded heavy AI bundles inside ANDROID_WWW_DIR
    stale_paths = [
        os.path.join(ANDROID_WWW_DIR, "game.html"),
        os.path.join(ANDROID_WWW_DIR, "assets", "models"),
        os.path.join(ANDROID_WWW_DIR, "assets", "vendor", "transformers"),
    ]
    for stale in stale_paths:
        if os.path.isdir(stale):
            shutil.rmtree(stale, ignore_errors=True)
        elif os.path.exists(stale):
            os.remove(stale)

    for item in os.listdir(STATIC_DIR):
        if item in EXCLUDE_NAMES:
            continue
        src_path = os.path.join(STATIC_DIR, item)
        dst_path = os.path.join(ANDROID_WWW_DIR, item)
        if os.path.isdir(src_path):
            if os.path.exists(dst_path):
                shutil.rmtree(dst_path)
            _copy_dir_filtered(src_path, dst_path, item)
        else:
            shutil.copy2(src_path, dst_path)
    print(f"Synced app/static -> {os.path.relpath(ANDROID_WWW_DIR, ROOT_DIR)} (compact APK assets)")


def _find_build_tool(tool_name: str):
    sdk_roots = [
        os.environ.get("ANDROID_HOME", ""),
        os.environ.get("ANDROID_SDK_ROOT", ""),
        os.path.expandvars(r"%LOCALAPPDATA%\Android\Sdk"),
        "/opt/android/sdk",
        "/usr/lib/android-sdk",
    ]
    for sdk in sdk_roots:
        if not sdk or not os.path.isdir(sdk):
            continue
        for pat in [f"build-tools/*/{tool_name}.bat", f"build-tools/*/{tool_name}"]:
            matches = sorted(glob.glob(os.path.join(sdk, pat)), reverse=True)
            if matches:
                return matches[0]
    return shutil.which(f"{tool_name}.bat") or shutil.which(tool_name)


def _ensure_signed_with_shared_key(apk_path: str):
    shared_ks = os.path.join(ROOT_DIR, "app-signing.keystore")
    apksigner = _find_build_tool("apksigner")
    if not os.path.exists(shared_ks) or not apksigner:
        return
    try:
        subprocess.run([
            apksigner, "sign",
            "--ks", shared_ks,
            "--ks-pass", "pass:android",
            "--key-pass", "pass:android",
            "--ks-key-alias", "androiddebugkey",
            "--v2-signing-enabled", "true",
            "--v3-signing-enabled", "true",
            apk_path,
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        print(f"Signed {os.path.relpath(apk_path, ROOT_DIR)} with unified app-signing.keystore")
    except Exception as exc:
        print(f"Note: apksigner step skipped ({exc})")


def _inspect_apk_metadata(apk_path: str) -> dict:
    meta = {
        "version_code": 0,
        "version_name": "",
        "size_bytes": os.path.getsize(apk_path),
        "sha256": "",
        "cert_sha256": "",
        "updated_at": int(time.time()),
    }
    try:
        h = hashlib.sha256()
        with open(apk_path, "rb") as f:
            for chunk in iter(lambda: f.read(1024 * 1024), b""):
                h.update(chunk)
        meta["sha256"] = h.hexdigest()
    except Exception:
        pass

    aapt2 = _find_build_tool("aapt2")
    if aapt2:
        try:
            out = subprocess.check_output([aapt2, "dump", "badging", apk_path], text=True, stderr=subprocess.DEVNULL)
            m_vc = re.search(r"versionCode='(\d+)'", out)
            m_vn = re.search(r"versionName='([^']+)'", out)
            if m_vc:
                meta["version_code"] = int(m_vc.group(1))
            if m_vn:
                meta["version_name"] = m_vn.group(1)
        except Exception:
            pass

    apksigner = _find_build_tool("apksigner")
    if apksigner:
        try:
            out = subprocess.check_output([apksigner, "verify", "--print-certs", apk_path], text=True, stderr=subprocess.DEVNULL)
            m_cert = re.search(r"SHA-256 digest:\s*([0-9a-fA-F]+)", out)
            if m_cert:
                meta["cert_sha256"] = m_cert.group(1).lower()
        except Exception:
            pass
    return meta


def sync_built_apk():
    release_apk = os.path.join(ROOT_DIR, "app", "build", "outputs", "apk", "release", "app-release.apk")
    debug_apk = os.path.join(ROOT_DIR, "app", "build", "outputs", "apk", "debug", "app-debug.apk")
    candidates = [release_apk, debug_apk]
    existing = [c for c in candidates if os.path.exists(c)]
    if not existing:
        print("No built APK found yet")
        return False

    # Prefer release APK when both exist and are within 300 seconds of each other (smaller, compressed DEX, release-signed)
    if os.path.exists(release_apk) and os.path.exists(debug_apk):
        if abs(os.path.getmtime(release_apk) - os.path.getmtime(debug_apk)) <= 300:
            built_apk = release_apk
        else:
            existing.sort(key=lambda p: os.path.getmtime(p), reverse=True)
            built_apk = existing[0]
    else:
        existing.sort(key=lambda p: os.path.getmtime(p), reverse=True)
        built_apk = existing[0]

    # Keep ONLY ONE canonical APK at app/static/PianoCommunity.apk so GitHub exports never exceed payload limits
    # IMPORTANT: Never modify built_apk in-place because AI Studio Emulator requires app-debug.apk to keep debug.keystore signature
    canonical_dst = os.path.join(STATIC_DIR, "PianoCommunity.apk")
    os.makedirs(os.path.dirname(canonical_dst), exist_ok=True)
    shutil.copy2(built_apk, canonical_dst)
    _ensure_signed_with_shared_key(canonical_dst)

    duplicate_apks = [
        os.path.join(ROOT_DIR, "PianoCommunity.apk"),
        os.path.join(STATIC_DIR, "downloads", "PianoCommunity.apk"),
        os.path.join(ROOT_DIR, "downloads", "PianoCommunity.apk"),
    ]
    for dup in duplicate_apks:
        if os.path.exists(dup):
            try:
                os.remove(dup)
            except OSError:
                pass

    meta = _inspect_apk_metadata(canonical_dst)
    meta_path = os.path.join(STATIC_DIR, "apk_meta.json")
    with open(meta_path, "w", encoding="utf-8") as mf:
        json.dump(meta, mf, indent=2)

    size_mb = meta["size_bytes"] / (1024 * 1024)
    print(
        f"Synced newest built APK ({os.path.relpath(built_apk, ROOT_DIR)}, "
        f"{meta['size_bytes']} bytes / {size_mb:.2f} MB, v{meta['version_name']} code {meta['version_code']}) "
        f"-> app/static/PianoCommunity.apk"
    )
    return True


if __name__ == "__main__":
    sync_web_to_android_assets()
    sync_built_apk()
