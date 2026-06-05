#!/bin/bash
# ============================================================================
# OpenHorse macOS One-Click Install + Run
# ============================================================================
CDN_INSTALLER_URL="http://cdn.zhytcloud.com/inst_openhorse_macos.sh"

# curl | bash feeds the script on stdin — sudo/password and CLI both need a TTY.
# Re-exec once from a saved file, with stdin attached to the terminal.
if [ -z "${OPENHORSE_INSTALL_BOOTSTRAPPED:-}" ] && { [ ! -t 0 ] || ! [ -f "${BASH_SOURCE[0]:-}" ]; }; then
    INSTALLER="${TMPDIR:-/tmp}/inst_openhorse_macos.sh"
    echo "Preparing installer (required for administrator prompts)..."
    if ! curl -fsSL "$CDN_INSTALLER_URL" -o "$INSTALLER"; then
        echo "[ERROR] Failed to download installer from $CDN_INSTALLER_URL"
        exit 1
    fi
    chmod +x "$INSTALLER"
    export OPENHORSE_INSTALL_BOOTSTRAPPED=1
    exec bash "$INSTALLER" "$@" </dev/tty
fi

# Fully automated: prerequisites, download, install, configure, launch.
#
# Includes: Web Dashboard with 用量统计 (token analytics) and 连接微信 (WeChat QR).
#
# One-line install (upload inst_openhorse_macos.sh to CDN first):
#   curl -fsSL http://cdn.zhytcloud.com/inst_openhorse_macos.sh | bash
#
# Local:
#   bash inst_openhorse_macos.sh
#   bash install_openhorse_macos.sh
#
# Optional: place openhorse.zip next to this script to install offline.
# ============================================================================

set -eu

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
CYAN='\033[0;36m'
NC='\033[0m'

INSTALL_DIR="$HOME/openhorse"
ZIP_URL="http://cdn.zhytcloud.com/openhorse.zip"
ZIP_FILE="/tmp/openhorse.zip"
PYTHON_VER=3.11.9
PYTHON_PKG="/tmp/python-${PYTHON_VER}-macos11.pkg"
PYTHON_PKG_URL="https://www.python.org/ftp/python/${PYTHON_VER}/python-${PYTHON_VER}-macos11.pkg"
SCRIPT_DIR=""
if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
    SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi
PYTHON_CMD=""

log_ok()   { echo -e "  ${GREEN}✓${NC} $*"; }
log_warn() { echo -e "  ${YELLOW}⚠${NC} $*"; }
log_err()  { echo -e "  ${RED}✗${NC} $*"; }
log_step() { echo -e "${CYAN}$*${NC}"; }

need_sudo() {
    if ! sudo -n true 2>/dev/null; then
        echo ""
        echo "  Administrator password required (one time) for: $*"
        echo ""
    fi
}

python_ok() {
    local cmd="$1"
    [ -n "$cmd" ] || return 1
    if ! command -v "$cmd" &>/dev/null && [ ! -x "$cmd" ]; then
        return 1
    fi
    "$cmd" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)' 2>/dev/null
}

find_python311() {
    local candidates=(
        python3.13 python3.12 python3.11 python3
        /opt/homebrew/bin/python3.13
        /opt/homebrew/bin/python3.12
        /opt/homebrew/bin/python3.11
        /opt/homebrew/opt/python@3.13/bin/python3.13
        /opt/homebrew/opt/python@3.12/bin/python3.12
        /opt/homebrew/opt/python@3.11/bin/python3.11
        /usr/local/bin/python3.13
        /usr/local/bin/python3.12
        /usr/local/bin/python3.11
        /usr/local/opt/python@3.11/bin/python3.11
        /Library/Frameworks/Python.framework/Versions/3.13/bin/python3
        /Library/Frameworks/Python.framework/Versions/3.12/bin/python3
        /Library/Frameworks/Python.framework/Versions/3.11/bin/python3
        "$HOME/Library/Python/3.11/bin/python3"
    )
    local cmd
    for cmd in "${candidates[@]}"; do
        if python_ok "$cmd"; then
            PYTHON_CMD="$cmd"
            return 0
        fi
    done
    return 1
}

install_python_via_brew() {
    if ! command -v brew &>/dev/null; then
        return 1
    fi
    echo "  Installing Python via Homebrew..."
    if ! brew list python@3.11 &>/dev/null 2>&1; then
        brew install python@3.11
    fi
    find_python311
}

install_python_pkg() {
    echo "  Downloading Python ${PYTHON_VER} from python.org..."
    if ! curl -L -# -o "$PYTHON_PKG" "$PYTHON_PKG_URL"; then
        log_err "Python download failed"
        return 1
    fi

    echo "  Installing Python ${PYTHON_VER} (silent)..."
    need_sudo "Python ${PYTHON_VER}"

    if sudo installer -pkg "$PYTHON_PKG" -target / ; then
        rm -f "$PYTHON_PKG"
        sleep 2
        find_python311 && return 0
    fi

    rm -f "$PYTHON_PKG"
    return 1
}

ensure_python() {
    if find_python311; then
        log_ok "Python: $($PYTHON_CMD --version 2>&1)"
        return 0
    fi

    echo "  Python 3.11+ not found. Installing automatically..."
    install_python_via_brew && return 0
    install_python_pkg && return 0

    log_err "Automatic Python installation failed."
    echo "  Please install Python 3.11+ manually, then re-run this script:"
    echo "    https://www.python.org/downloads/"
    exit 1
}

ensure_xcode_clt() {
    if xcode-select -p &>/dev/null 2>&1; then
        log_ok "Xcode Command Line Tools: installed"
        return 0
    fi

    echo "  Installing Xcode Command Line Tools..."

    # Silent install via softwareupdate when available.
    touch /tmp/.com.apple.dt.CommandLineTools.install-on-demand.in-progress 2>/dev/null || true
    local prod=""
    # grep often returns 1 when CLT is not listed — must not abort the script.
    prod="$(softwareupdate -l 2>/dev/null | grep -E "Command Line Tools" | head -1 | sed -E 's/^[[:space:]]*[*[:space:]]*//' | sed 's/[[:space:]]*$//' || true)"
    if [ -n "$prod" ]; then
        need_sudo "Xcode Command Line Tools"
        if sudo softwareupdate -i "$prod" --agree-to-license; then
            if xcode-select -p &>/dev/null 2>&1; then
                log_ok "Xcode CLT installed"
                return 0
            fi
        fi
        log_warn "Silent CLT install did not complete; trying GUI installer..."
    fi

    # GUI installer fallback — wait until user completes the dialog.
    if ! xcode-select -p &>/dev/null 2>&1; then
        xcode-select --install 2>/dev/null || true
        echo "  Complete the Xcode CLT dialog if shown. Waiting (up to 30 min)..."
        local waited=0
        while ! xcode-select -p &>/dev/null 2>&1; do
            if [ "$waited" -ge 1800 ]; then
                log_err "Xcode CLT installation timed out."
                exit 1
            fi
            sleep 10
            waited=$((waited + 10))
            if [ $((waited % 60)) -eq 0 ]; then
                echo "  Still waiting... ($((waited / 60)) min)"
            fi
        done
    fi
    log_ok "Xcode CLT ready"
}

resolve_zip_source() {
    local candidates=()
    if [ -n "$SCRIPT_DIR" ]; then
        candidates+=("$SCRIPT_DIR/openhorse.zip")
    fi
    candidates+=(
        "$HOME/Desktop/openhorse.zip"
        "$HOME/Downloads/openhorse.zip"
    )
    local path
    for path in "${candidates[@]}"; do
        if [ -f "$path" ]; then
            ZIP_FILE="$path"
            log_ok "Using local package: $path"
            return 0
        fi
    done
    log_ok "Will download from CDN: $ZIP_URL"
    ZIP_FILE="/tmp/openhorse.zip"
    return 0
}

download_openhorse() {
    if [ -f "$ZIP_FILE" ] && [ "$ZIP_FILE" != "/tmp/openhorse.zip" ]; then
        return 0
    fi
    echo "  Downloading OpenHorse package..."
    curl -L -# -o "$ZIP_FILE" "$ZIP_URL"
    log_ok "Download complete"
}

extract_openhorse() {
    echo "  Extracting to $INSTALL_DIR..."
    if [ -d "$INSTALL_DIR" ]; then
        rm -rf "$INSTALL_DIR"
    fi
    unzip -q -o "$ZIP_FILE" -d "$HOME/"
    if [ "$ZIP_FILE" = "/tmp/openhorse.zip" ]; then
        rm -f "$ZIP_FILE"
    fi
    if [ ! -f "$INSTALL_DIR/install_openhorse.bat" ]; then
        log_err "Extraction failed — install_openhorse.bat not found"
        exit 1
    fi
    log_ok "Extracted to $INSTALL_DIR"
}

install_dependencies() {
    cd "$INSTALL_DIR"
    if [ ! -d ".venv" ]; then
        echo "  Creating virtual environment..."
        "$PYTHON_CMD" -m venv .venv
    fi

    echo "  Configuring pip mirror (Alibaba Cloud)..."
    .venv/bin/python -m pip config set global.index-url https://mirrors.aliyun.com/pypi/simple/ >/dev/null 2>&1 || true
    .venv/bin/python -m pip config set global.trusted-host mirrors.aliyun.com >/dev/null 2>&1 || true

    echo "  Installing packages (may take 2-10 minutes)..."
    # shellcheck disable=SC1091
    source .venv/bin/activate
    pip install --upgrade pip -q
    pip install -e ".[web,messaging]" -q
    log_ok "Dependencies installed"
}

configure_openhorse() {
    mkdir -p "$HOME/.hermes"

    if [ ! -f "$HOME/.hermes/config.yaml" ] && [ -f "$INSTALL_DIR/openhorse_config.yaml" ]; then
        cp "$INSTALL_DIR/openhorse_config.yaml" "$HOME/.hermes/config.yaml"
        log_ok "Config created (~/.hermes/config.yaml)"
    fi

    echo "  Enabling usage analytics in dashboard..."
    "$INSTALL_DIR/.venv/bin/python" "$INSTALL_DIR/scripts/enable_dashboard_analytics.py"
    log_ok "Usage analytics menu enabled"

    echo "  Syncing bundled skills..."
    "$INSTALL_DIR/.venv/bin/python" "$INSTALL_DIR/tools/skills_sync.py" 2>/dev/null || true
    log_ok "Bundled skills synced"

    echo "  Writing API key..."
    "$INSTALL_DIR/.venv/bin/python" "$INSTALL_DIR/scripts/write_key.py"
    log_ok "API key configured"

    create_desktop_launchers
}

create_desktop_launchers() {
    local launcher="$HOME/Desktop/OpenHorse.command"
    cat > "$launcher" << 'EOF'
#!/bin/bash
set -e
cd "$HOME/openhorse"
if [ ! -f ".venv/bin/activate" ]; then
    echo "[ERROR] Run inst_openhorse_macos.sh first."
    read -r -p "Press Enter to close..."
    exit 1
fi
source .venv/bin/activate
python scripts/write_key.py || echo "[WARN] Failed to write API key"
if command -v lsof &>/dev/null; then
    OLD_PID=$(lsof -ti tcp:9119 2>/dev/null || true)
    [ -n "$OLD_PID" ] && kill $OLD_PID 2>/dev/null || true
    sleep 1
fi
echo "============================================"
echo "  OpenHorse Agent"
echo "  Dashboard: http://localhost:9119"
echo "============================================"
echo ""
python -m hermes_cli.main dashboard --port 9119 --no-open </dev/null &
DASH_PID=$!
sleep 3
open http://localhost:9119
if [ -e /dev/tty ]; then
    python -m hermes_cli.main chat </dev/tty
else
    python -m hermes_cli.main chat
fi
kill $DASH_PID 2>/dev/null || true
wait $DASH_PID 2>/dev/null || true
EOF
    chmod +x "$launcher"
    log_ok "Desktop launcher: $launcher"

    local dash="$HOME/Desktop/OpenHorse Dashboard.command"
    cat > "$dash" << 'EOF'
#!/bin/bash
set -e
cd "$HOME/openhorse"
source .venv/bin/activate
python -m hermes_cli.main dashboard --port 9119
EOF
    chmod +x "$dash"
    log_ok "Dashboard launcher: $dash"
}

start_openhorse() {
    cd "$INSTALL_DIR"
    # shellcheck disable=SC1091
    source .venv/bin/activate

    python scripts/write_key.py || log_warn "Failed to refresh API key"

    if command -v lsof &>/dev/null; then
        OLD_PID="$(lsof -ti tcp:9119 2>/dev/null || true)"
        if [ -n "$OLD_PID" ]; then
            kill $OLD_PID 2>/dev/null || true
            sleep 1
        fi
    fi

    echo ""
    echo "============================================"
    echo "  OpenHorse Agent is starting..."
    echo "  Dashboard: http://localhost:9119"
    echo "  CLI is below — type your message"
    echo "============================================"
    echo ""

    python -m hermes_cli.main dashboard --port 9119 --no-open </dev/null &
    DASH_PID=$!
    sleep 3
    open http://localhost:9119

    set +e
    if [ -e /dev/tty ]; then
        python -m hermes_cli.main chat </dev/tty
    else
        python -m hermes_cli.main chat
    fi
    CHAT_EXIT=$?
    set -e

    kill $DASH_PID 2>/dev/null || true
    wait $DASH_PID 2>/dev/null || true
    return "$CHAT_EXIT"
}

already_installed() {
    [ -f "$INSTALL_DIR/hermes_cli/main.py" ] && [ -f "$INSTALL_DIR/.venv/bin/python" ]
}

# ============================================================================
# Main
# ============================================================================
echo ""
log_step "========================================"
log_step "  OpenHorse Agent - macOS One-Click Install"
log_step "========================================"
echo ""
echo "  macOS: $(sw_vers -productVersion 2>/dev/null || echo unknown)"
echo ""

log_step "[1/7] Checking / installing prerequisites..."
ensure_xcode_clt
ensure_python

if ! command -v curl &>/dev/null; then
    log_err "curl not found"
    exit 1
fi
log_ok "curl: available"

if ! command -v unzip &>/dev/null; then
    log_err "unzip not found"
    exit 1
fi
log_ok "unzip: available"
echo ""

log_step "[2/7] Checking existing installation..."
if already_installed; then
    log_ok "Existing installation found at $INSTALL_DIR — will update package and restart"
else
    echo "  No complete installation found — will install fresh"
fi
echo ""

log_step "[3/7] Preparing OpenHorse package..."
resolve_zip_source
download_openhorse
echo ""

log_step "[4/7] Extracting..."
extract_openhorse
echo ""

log_step "[5/7] Installing / updating dependencies..."
install_dependencies
echo ""

log_step "[6/7] Configuring OpenHorse..."
configure_openhorse
echo ""

log_step "[7/7] Starting OpenHorse..."
echo ""
start_openhorse

echo ""
log_step "OpenHorse exited. Double-click OpenHorse.command on Desktop to start again."
echo "  Dashboard: http://localhost:9119"
echo "    - 用量统计 (Token analytics)"
echo "    - 连接微信 (WeChat QR binding)"
echo ""
