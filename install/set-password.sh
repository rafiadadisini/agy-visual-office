#!/usr/bin/env bash
set -euo pipefail

# Menentukan direktori skrip dan root proyek AGY Visual Office secara portabel.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

ENV_FILE="$PROJECT_ROOT/.env"
ENV_EXAMPLE="$PROJECT_ROOT/.env.example"

DOCKER_SCRYPT_SCRIPT="const fs=require('fs'),c=require('crypto');const p=fs.readFileSync(0,'utf8').replace(/\\r?\\n$/,'');if(!p)process.exit(1);const s=c.randomBytes(16).toString('hex');c.scrypt(p,s,64,{N:65536,r:8,p:1,maxmem:134217728},(e,k)=>{if(e)process.exit(1);console.log('scrypt\$'+s+'\$'+k.toString('hex'));});"
DOCKER_SECRET_SCRIPT="console.log(require('crypto').randomBytes(32).toString('hex'));"

# Menampilkan panduan penggunaan skrip pembaruan kredensial.
show_help() {
  cat <<EOF
Penggunaan: $(basename "$0") [opsi]

Opsi:
  --env-file <path>   Menentukan lokasi file .env target (default: $PROJECT_ROOT/.env)
  --help              Menampilkan bantuan ini
EOF
}

# Memproses argumen baris perintah untuk lokasi file .env dan opsi bantuan.
parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --env-file)
        if [[ $# -lt 2 || -z "${2:-}" ]]; then
          echo "Kesalahan: --env-file memerlukan argumen path." >&2
          exit 1
        fi
        ENV_FILE="$2"
        shift 2
        ;;
      --env-file=*)
        ENV_FILE="${1#*=}"
        if [[ -z "$ENV_FILE" ]]; then
          echo "Kesalahan: --env-file memerlukan argumen path." >&2
          exit 1
        fi
        shift
        ;;
      --help|-h)
        show_help
        exit 0
        ;;
      *)
        echo "Kesalahan: Opsi tidak dikenal: $1" >&2
        show_help >&2
        exit 1
        ;;
    esac
  done
}

# Memeriksa ketersediaan perintah di PATH tanpa hak administrator.
has_command() {
  command -v "$1" >/dev/null 2>&1
}

# Memastikan file target .env bukan symlink dan bukan direktori sebelum dibaca atau ditulis.
assert_safe_env_target() {
  local target_file="$1"
  if [[ -L "$target_file" ]]; then
    echo "Kesalahan keamanan: Target '$target_file' merupakan symlink dan ditolak." >&2
    exit 1
  fi
  if [[ -d "$target_file" ]]; then
    echo "Kesalahan: Target '$target_file' merupakan direktori, bukan file." >&2
    exit 1
  fi
}

# Membaca nilai variabel dari file konfigurasi lingkungan tanpa mengevaluasi shell.
read_env_value() {
  local file_path="$1"
  local key="$2"

  awk -v target_key="$key" '
    {
      sub(/\r$/, "", $0)
      if (index($0, target_key "=") == 1) {
        val = substr($0, length(target_key) + 2)
        gsub(/^[[:space:]]+|[[:space:]]+$/, "", val)
        if ((substr(val, 1, 1) == "'"'"'" && substr(val, length(val), 1) == "'"'"'") ||
            (substr(val, 1, 1) == "\"" && substr(val, length(val), 1) == "\"")) {
          if (length(val) >= 2) {
            val = substr(val, 2, length(val) - 2)
          }
        }
        result = val
      }
    }
    END { print result }
  ' "$file_path"
}

# Meminta username login dengan validasi pola karakter ketat dan nilai default aman.
prompt_username() {
  local default_user="$1"
  local input=""

  if [[ ! "$default_user" =~ ^[A-Za-z0-9._@-]+$ ]]; then
    default_user="admin"
  fi

  while true; do
    read -r -p "Username login (AUTH_USERNAME) [$default_user]: " input
    input="${input:-$default_user}"
    if [[ "$input" =~ ^[A-Za-z0-9._@-]+$ ]]; then
      printf '%s' "$input"
      return 0
    fi
    echo "Username tidak valid. Gunakan hanya karakter [A-Za-z0-9._@-] tanpa spasi." >&2
  done
}

# Meminta kata sandi tersembunyi beserta konfirmasi dan memastikan keduanya cocok.
prompt_password_confirmed() {
  local pass1=""
  local pass2=""

  while true; do
    read -rs -p "Kata sandi login baru (tidak ditampilkan): " pass1
    echo >&2
    if [[ -z "$pass1" ]]; then
      echo "Kata sandi tidak boleh kosong." >&2
      continue
    fi
    read -rs -p "Konfirmasi kata sandi login baru: " pass2
    echo >&2
    if [[ "$pass1" != "$pass2" ]]; then
      echo "Konfirmasi kata sandi tidak cocok. Silakan ulangi." >&2
      pass1=""
      pass2=""
      continue
    fi
    printf '%s' "$pass1"
    pass1=""
    pass2=""
    return 0
  done
}

# Menghasilkan hash scrypt kata sandi melalui stdin tanpa argumen kata sandi.
generate_password_hash() {
  local password="$1"
  local hash_script="$PROJECT_ROOT/scripts/hash-password.mjs"

  if has_command node && [[ -f "$hash_script" ]]; then
    printf '%s\n' "$password" | node "$hash_script" --stdin --hash-only
    return 0
  fi

  if has_command docker; then
    printf '%s\n' "$password" | docker run --rm -i node:20-alpine node -e "$DOCKER_SCRYPT_SCRIPT"
    return 0
  fi

  echo "Kesalahan: Node.js maupun Docker tidak tersedia untuk membangkitkan hash kata sandi." >&2
  return 1
}

# Menghasilkan kunci rahasia AUTH_SECRET acak sepanjang 64 karakter heksadesimal.
generate_auth_secret() {
  local hash_script="$PROJECT_ROOT/scripts/hash-password.mjs"

  if has_command node && [[ -f "$hash_script" ]]; then
    node "$hash_script" --secret-only
    return 0
  fi

  if has_command docker; then
    docker run --rm -i node:20-alpine node -e "$DOCKER_SECRET_SCRIPT"
    return 0
  fi

  echo "Kesalahan: Node.js maupun Docker tidak tersedia untuk membangkitkan AUTH_SECRET." >&2
  return 1
}

# Memperbarui kredensial autentikasi di file .env secara atomik dengan mktemp eksklusif dan izin 600.
update_env_credentials() {
  local source_file="$1"
  local target_file="$2"
  local new_user="$3"
  local new_hash="$4"
  local new_secret="$5"

  assert_safe_env_target "$target_file"

  local target_dir
  target_dir="$(dirname "$target_file")"
  mkdir -p "$target_dir"

  local temp_file
  temp_file="$(umask 077 && mktemp "${target_dir}/.env.tmp.XXXXXX")"

  (
    umask 077
    TARGET_USER="$new_user" TARGET_HASH="$new_hash" TARGET_SECRET="$new_secret" awk '
      BEGIN {
        u = ENVIRON["TARGET_USER"]
        h = ENVIRON["TARGET_HASH"]
        s = ENVIRON["TARGET_SECRET"]
        seen_u = 0
        seen_h = 0
        seen_s = 0
      }
      {
        sub(/\r$/, "", $0)
      }
      /^AUTH_USERNAME=/ {
        print "AUTH_USERNAME=" u
        seen_u = 1
        next
      }
      /^AUTH_PASSWORD_HASH=/ {
        print "AUTH_PASSWORD_HASH='\''" h "'\''"
        seen_h = 1
        next
      }
      /^AUTH_SECRET=/ {
        if (s != "") {
          print "AUTH_SECRET=" s
        } else {
          print $0
        }
        seen_s = 1
        next
      }
      {
        print $0
      }
      END {
        if (!seen_u) print "AUTH_USERNAME=" u
        if (!seen_h) print "AUTH_PASSWORD_HASH='\''" h "'\''"
        if (!seen_s && s != "") print "AUTH_SECRET=" s
      }
    ' "$source_file" >"$temp_file"
  )

  chmod 600 "$temp_file"
  mv -f "$temp_file" "$target_file"
  chmod 600 "$target_file"
}

# Mengorkestrasi pembaruan username, hash kata sandi, dan AUTH_SECRET opsional pada .env.
main() {
  parse_args "$@"
  assert_safe_env_target "$ENV_FILE"

  local source_file="$ENV_FILE"
  if [[ ! -f "$source_file" ]]; then
    if [[ ! -f "$ENV_EXAMPLE" ]]; then
      echo "Kesalahan: File $ENV_FILE dan template $ENV_EXAMPLE tidak ditemukan." >&2
      exit 1
    fi
    echo "File $ENV_FILE belum ada; struktur awal disalin dari $ENV_EXAMPLE."
    source_file="$ENV_EXAMPLE"
  fi

  local existing_user
  local existing_secret
  existing_user="$(read_env_value "$source_file" "AUTH_USERNAME")"
  existing_secret="$(read_env_value "$source_file" "AUTH_SECRET")"

  local default_user="${existing_user:-admin}"
  local new_user
  local plain_password
  new_user="$(prompt_username "$default_user")"
  plain_password="$(prompt_password_confirmed)"

  local new_hash
  new_hash="$(generate_password_hash "$plain_password")"
  plain_password=""

  local new_secret=""
  if [[ -z "$existing_secret" ]]; then
    new_secret="$(generate_auth_secret)"
  fi

  update_env_credentials "$source_file" "$ENV_FILE" "$new_user" "$new_hash" "$new_secret"

  echo "Kredensial autentikasi berhasil diperbarui pada: $ENV_FILE (mode 600)."
  if [[ -n "$new_secret" ]]; then
    echo "AUTH_SECRET baru telah dibangkitkan karena sebelumnya kosong."
  else
    echo "AUTH_SECRET yang sudah ada dipertahankan."
  fi
}

main "$@"
