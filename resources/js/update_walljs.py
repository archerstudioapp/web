#!/usr/bin/env python3
"""Targeted updater for freedom.js to add the window.FreedomIntent bridge helper."""

from pathlib import Path
import shutil
import subprocess
import sys


FREEDOM_INTENT_BLOCK = """/**
 * Freedom Wall Native Intent & Share Bridge Helper (freedom.js)
 */
window.FreedomIntent = (function () {
  function isAndroidNative() {
    return typeof window.AndroidIntent !== "undefined" && window.AndroidIntent !== null;
  }

  return {
    // Share text, room invite link (#collab=ROOM_ID), or event link (?event=CODE)
    shareText: function (title, text, url) {
      if (isAndroidNative() && window.AndroidIntent.shareText) {
        window.AndroidIntent.shareText(title || "Freedom Wall", text || "", url || "");
        return;
      }
      const fullShareText = [text, url].filter(Boolean).join("\\n\\n");
      if (navigator.share) {
        navigator.share({ title: title || "Freedom Wall", text: text, url: url }).catch(function () {});
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(fullShareText).then(function () {
          if (typeof showToast === "function") showToast("Copied link to clipboard!");
        });
      }
    },

    // Share canvas artwork PNG base64 data URL
    shareImageBase64: function (dataUrl, caption) {
      if (isAndroidNative() && window.AndroidIntent.shareImageBase64) {
        window.AndroidIntent.shareImageBase64(dataUrl, caption || "Check out my drawing on Freedom Wall!");
        return;
      }
      if (navigator.share && window.dataURLtoFile) {
        try {
          const file = window.dataURLtoFile(dataUrl, "artwork.png");
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            navigator.share({ files: [file], title: "Freedom Wall Artwork", text: caption }).catch(function () {});
            return;
          }
        } catch (e) {}
      }
      // Fallback: download PNG file
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = "freedom_wall_drawing.png";
      a.click();
    },

    // Open external link (mailto:, tel:, external websites)
    openExternalUrl: function (url) {
      if (isAndroidNative() && window.AndroidIntent.openExternalUrl) {
        window.AndroidIntent.openExternalUrl(url);
        return;
      }
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };
})();
"""

ANCHOR_CANDIDATES = [
    "window.onFocusModeSwitch",
    "window.copyCollabInvite",
    "window.hook",
    "DOMContentLoaded",
]


def update_file(target: Path) -> None:
    if not target.exists():
        raise FileNotFoundError(f"Target file not found: {target}")

    original = target.read_text(encoding="utf-8")
    if "window.FreedomIntent" in original:
        print("window.FreedomIntent is already present in", target)
        return

    anchor = next((a for a in ANCHOR_CANDIDATES if a in original), None)
    if anchor is None:
        raise RuntimeError(
            "Could not find a known insertion anchor in freedom.js. "
            f"Tried: {ANCHOR_CANDIDATES}"
        )

    backup = target.with_suffix(target.suffix + ".bak")
    shutil.copy2(target, backup)

    idx = original.index(anchor)
    line_end = original.find("\n", idx)
    insert_pos = len(original) if line_end == -1 else line_end + 1

    updated = original[:insert_pos] + "\n" + FREEDOM_INTENT_BLOCK + "\n" + original[insert_pos:]
    target.write_text(updated, encoding="utf-8")

    node_exe = shutil.which("node")
    if node_exe:
        check = subprocess.run([node_exe, "--check", str(target)], capture_output=True, text=True)
        if check.returncode != 0:
            shutil.copy2(backup, target)
            raise RuntimeError(f"Syntax check failed; restored backup.\n{check.stderr}")

    print(f"Updated {target} with window.FreedomIntent (backup saved at {backup})")


def main() -> None:
    arg = sys.argv[1] if len(sys.argv) > 1 else "freedom.js"
    update_file(Path(arg))


if __name__ == "__main__":
    main()