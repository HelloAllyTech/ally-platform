# shellcheck shell=bash
# Sourced by prepare.sh and run.sh in a cloud session: puts the toolchain an app's CI job uses
# (.github/workflows/test-ally-<app>.yml) on PATH, so tests behave as they do in CI.
#   ally-be                → Node 24 (the cloud image defaults to 22)
#   ally-web               → Nx without Nx Cloud or the daemon
#   ally-ai, ally-ai-learn → Python 3.12+ for Poetry (fetched with uv only if the image lacks it)
#   ally-mobile            → the Flutter version CI pins, downloaded to /opt/flutter on first use

ally_cloud_toolchain() {
  local app="$1" root="$2"
  case "$app" in
    ally-be)
      if [ -x /opt/node24/bin/node ]; then export PATH="/opt/node24/bin:$PATH"; fi
      ;;
    ally-web)
      export NX_NO_CLOUD=true NX_DAEMON=false
      ;;
    ally-ai|ally-ai-learn)
      if ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 12))' 2>/dev/null; then
        uv python install 3.12 && (cd "$root/$app" && poetry env use "$(uv python find 3.12)") || return 1
      fi
      ;;
    ally-mobile)
      local ver dir tmp
      ver="$(sed -nE 's/^[[:space:]]*flutter-version:[[:space:]]*"?([0-9][0-9.]*)"?.*/\1/p' \
        "$root/.github/workflows/test-ally-mobile.yml" | head -n 1)"
      if [ -z "$ver" ]; then
        echo "toolchain.sh: no flutter-version in .github/workflows/test-ally-mobile.yml" >&2
        return 1
      fi
      dir="/opt/flutter/$ver"
      if [ ! -x "$dir/flutter/bin/flutter" ]; then
        mkdir -p "$dir" && tmp="$(mktemp -d "$dir.XXXX")" || return 1
        curl -fsSL "https://storage.googleapis.com/flutter_infra_release/releases/stable/linux/flutter_linux_${ver}-stable.tar.xz" \
          | tar -xJ --no-same-owner -C "$tmp" || { rm -rf "$tmp"; return 1; }
        rm -rf "$dir/flutter" && mv "$tmp/flutter" "$dir/flutter" && rm -rf "$tmp"
        git config --global --add safe.directory "$dir/flutter"
        # The cloud network blocks Flutter's analytics host; turn it off rather than log failures.
        "$dir/flutter/bin/flutter" --disable-analytics >/dev/null 2>&1 || true
      fi
      export PATH="$dir/flutter/bin:$PATH" CI=true
      ;;
  esac
}
