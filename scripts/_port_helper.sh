#!/usr/bin/env bash
# Shared local port availability checker for CareerGraph startup scripts (macOS / Linux).
# Checks whether a preferred host port is free or already owned by the same Compose project;
# otherwise scans up to +20 ports and returns the first free port.

_cg_get_own_published_port() {
  local service="$1"
  local internal_port="$2"
  shift 2
  local mapped=""
  mapped="$("$@" port "${service}" "${internal_port}" 2>/dev/null | head -n 1 || true)"
  if [[ "${mapped}" =~ :([0-9]+)$ ]]; then
    echo "${BASH_REMATCH[1]}"
  fi
}

_cg_is_port_in_use() {
  local port="$1"
  local bind_host="${2:-127.0.0.1}"

  if command -v python3 >/dev/null 2>&1; then
    python3 - "${port}" "${bind_host}" <<'PY'
import socket
import sys

port = int(sys.argv[1])
bind_host = sys.argv[2]

def can_connect(family: int, host: str) -> bool:
    try:
        with socket.socket(family, socket.SOCK_STREAM) as sock:
            sock.settimeout(0.15)
            return sock.connect_ex((host, port)) == 0
    except OSError:
        return False

if can_connect(socket.AF_INET, "127.0.0.1") or can_connect(socket.AF_INET6, "::1"):
    sys.exit(0)

hosts_to_check = ["127.0.0.1"]
if bind_host and bind_host not in hosts_to_check:
    hosts_to_check.append(bind_host)

for host in hosts_to_check:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.bind((host, port))
    except OSError:
        sys.exit(0)

sys.exit(1)
PY
    return $?
  fi

  if command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"${port}" -sTCP:LISTEN >/dev/null 2>&1
    return $?
  fi

  if command -v ss >/dev/null 2>&1; then
    ss -H -ltn "sport = :${port}" 2>/dev/null | grep -q .
    return $?
  fi

  if command -v nc >/dev/null 2>&1; then
    nc -z 127.0.0.1 "${port}" >/dev/null 2>&1
    return $?
  fi

  return 1
}

# Usage: cg_resolve_port <service> <internal_port> <preferred_port> <bind_host> <max_offset> <exclude_port> <compose_cmd...>
cg_resolve_port() {
  local service="$1"
  local internal_port="$2"
  local preferred_port="$3"
  local bind_host="$4"
  local max_offset="$5"
  local exclude_port="$6"
  shift 6

  local own_port=""
  own_port="$(_cg_get_own_published_port "${service}" "${internal_port}" "$@")"

  local offset=0
  while (( offset <= max_offset )); do
    local candidate=$(( preferred_port + offset ))
    if [[ -n "${exclude_port}" && "${candidate}" == "${exclude_port}" ]]; then
      offset=$(( offset + 1 ))
      continue
    fi

    if [[ -n "${own_port}" && "${candidate}" == "${own_port}" ]]; then
      if (( candidate != preferred_port )); then
        echo "Note: Reusing active CareerGraph ${service} port ${candidate}." >&2
      fi
      echo "${candidate}"
      return 0
    fi

    if ! _cg_is_port_in_use "${candidate}" "${bind_host}"; then
      if (( candidate != preferred_port )); then
        echo "Port ${preferred_port} (${service}) is already in use by another application. Automatically switching to port ${candidate}." >&2
      fi
      echo "${candidate}"
      return 0
    fi

    offset=$(( offset + 1 ))
  done

  echo "Error: Could not find a free port for ${service} between ${preferred_port} and $(( preferred_port + max_offset ))." >&2
  return 1
}
