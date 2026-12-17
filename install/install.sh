#!/usr/bin/env bash
set -euo pipefail

# Menentukan direktori skrip dan root proyek AGY Visual Office secara portabel.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

ENV_FILE="$PROJECT_ROOT/.env"
NO_START=false
DRY_RUN=false

DOCKER_SCRYPT_SCRIPT="const fs=require('fs'),c=require('crypto');const p=fs.readFileSync(0,'utf8').replace(/\\r?\\n$/,'');if(!p)process.exit(1);const s=c.randomBytes(16).toString('hex');c.scrypt(p,s,64,{N:65536,r:8,p:1,maxmem:134217728},(e,k)=>{if(e)process.exit(1);console.log('scrypt\$'+s+'\$'+k.toString('hex'));});"
DOCKER_SECRET_SCRIPT="console.log(require('crypto').randomBytes(32).toString('hex'));"

# Menampilkan panduan penggunaan skrip instalasi untuk Linux dan macOS.
show_help() {
  cat <<EOF
Penggunaan: $(basename "$0") [opsi]

Opsi:
  --env-file <path>   Menentukan lokasi file .env tujuan (default: $PROJECT_ROOT/.env)
  --no-start          Menulis file .env tanpa menjalankan build, instalasi dependensi, atau server
  --dry-run           Menampilkan ringkasan konfigurasi tanpa menulis file atau menjalankan runtime
  --help              Menampilkan bantuan ini
EOF
}

# Memproses argumen baris perintah yang diberikan oleh pengguna.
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
      --no-start)
        NO_START=true
        shift
        ;;
      --dry-run)
        DRY_RUN=true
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

# Memvalidasi apakah path bebas dari karakter kontrol, kutip, dan karakter shell berbahaya.
is_safe_path_value() {
  local value="$1"
  [[ -n "$value" ]] || return 1
  if [[ "$value" == *$'\n'* || "$value" == *$'\r'* || "$value" =~ [[:cntrl:]] ]]; then
    return 1
  fi
  if [[ "$value" == *"'"* || "$value" == *'"'* || "$value" == *'$'* || "$value" == *'`'* || "$value" == *';'* || "$value" == *'&'* || "$value" == *'|'* || "$value" == *'#'* ]]; then
    return 1
  fi
  return 0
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

# Menghapus spasi awal serta akhir teks dan mengubah huruf menjadi huruf kecil secara portabel.
normalize_text() {
  local value="$1"
  value="${value#"${value%%[![:space:]]*}"}"
  value="${value%"${value##*[![:space:]]}"}"
  printf '%s' "$value" | tr '[:upper:]' '[:lower:]'
}

# Memeriksa apakah alamat bind termasuk kategori localhost.
is_localhost_bind() {
  local addr=""
  addr="$(normalize_text "$1")"
  [[ "$addr" == "127.0.0.1" || "$addr" == "localhost" || "$addr" == "::1" ]]
}

# Meminta input teks dari pengguna dengan nilai default opsional.
prompt_with_default() {
  local label="$1"
  local default_value="${2:-}"
  local input=""

  if [[ -n "$default_value" ]]; then
    read -r -p "$label [$default_value]: " input
    printf '%s' "${input:-$default_value}"
  else
    read -r -p "$label: " input
    printf '%s' "$input"
  fi
}

# Meminta konfirmasi ya atau tidak dari pengguna dengan nilai default.
prompt_yes_no() {
  local label="$1"
  local default_ans=""
  default_ans="$(normalize_text "${2:-n}")"
  local suffix="[y/N]"
  local input=""

  if [[ "$default_ans" == "y" || "$default_ans" == "yes" ]]; then
    suffix="[Y/n]"
  fi

  while true; do
    read -r -p "$label $suffix: " input
    input="$(normalize_text "$input")"
    input="${input:-$default_ans}"
    case "$input" in
      y|yes)
        return 0
        ;;
      n|no)
        return 1
        ;;
      *)
        echo "Masukkan y atau n." >&2
        ;;
    esac
  done
}

# Meminta pengguna memilih mode runtime antara Docker Compose atau Node.js lokal.
prompt_runtime_mode() {
  local input=""
  while true; do
    read -r -p "Pilih mode runtime (docker/node) [docker]: " input
    input="${input:-docker}"
    case "$input" in
      docker|node)
        printf '%s' "$input"
        return 0
        ;;
      *)
        echo "Pilihan tidak valid. Masukkan 'docker' atau 'node'." >&2
        ;;
    esac
  done
}

# Memvalidasi prasyarat runtime sesuai mode yang dipilih pengguna.
validate_runtime_prerequisites() {
  local mode="$1"

  if [[ "$DRY_RUN" == true ]]; then
    return 0
  fi

  if [[ "$mode" == "docker" ]]; then
    if ! has_command docker || ! docker compose version >/dev/null 2>&1; then
      echo "Kesalahan: Docker dan plugin 'docker compose' diperlukan untuk mode docker." >&2
      exit 1
    fi
  else
    if ! has_command node || ! has_command npm; then
      echo "Kesalahan: Node.js dan npm diperlukan untuk mode node lokal." >&2
      exit 1
    fi
  fi
}

# Meminta path direktori workspace host dan memvalidasi keberadaan serta keamanannya.
prompt_workspace_path() {
  local parent_dir="$(dirname "$PROJECT_ROOT")"
  local default_dir="${parent_dir%/}/dashboard"
  local input=""
  local resolved=""

  while true; do
    input="$(prompt_with_default "Path direktori workspace host (HOST_WORKSPACE_PATH)" "$default_dir")"
    if ! is_safe_path_value "$input"; then
      echo "Path mengandung karakter terlarang (kontrol, kutip, $, backtick, ;, &, |, atau #)." >&2
      continue
    fi
    if [[ -d "$input" ]]; then
      resolved="$(cd "$input" && pwd)"
      if ! is_safe_path_value "$resolved"; then
        echo "Path teresolusi mengandung karakter terlarang." >&2
        continue
      fi
      printf '%s' "$resolved"
      return 0
    fi
    echo "Direktori tidak ditemukan: $input. Masukkan path direktori yang valid." >&2
  done
}

# Mendeteksi dan memvalidasi direktori runtime Antigravity CLI pada sistem host.
prompt_runtime_path() {
  local detected_dir="$HOME/.gemini/antigravity-cli"
  local default_dir=""
  local input=""
  local resolved=""

  if [[ -d "$detected_dir" ]]; then
    echo "Direktori runtime terdeteksi otomatis: $detected_dir" >&2
    default_dir="$detected_dir"
  else
    echo "Direktori default $detected_dir tidak ditemukan. Masukkan path secara manual." >&2
  fi

  while true; do
    input="$(prompt_with_default "Path direktori runtime Antigravity CLI (HOST_RUNTIME_PATH)" "$default_dir")"
    if [[ -z "$input" ]]; then
      echo "Path direktori runtime tidak boleh kosong." >&2
      continue
    fi
    if ! is_safe_path_value "$input"; then
      echo "Path mengandung karakter terlarang (kontrol, kutip, $, backtick, ;, &, |, atau #)." >&2
      continue
    fi
    if [[ -d "$input" ]]; then
      resolved="$(cd "$input" && pwd)"
      if ! is_safe_path_value "$resolved"; then
        echo "Path teresolusi mengandung karakter terlarang." >&2
        continue
      fi
      printf '%s' "$resolved"
      return 0
    fi
    echo "Peringatan: Direktori '$input' belum ada." >&2
    if prompt_yes_no "Tetap gunakan path tersebut?" "n"; then
      printf '%s' "$input"
      return 0
    fi
  done
}

# Meminta dan memvalidasi nomor port TCP dalam rentang 1 sampai 65535.
prompt_port() {
  local input=""
  while true; do
    input="$(prompt_with_default "Port layanan (PORT)" "8888")"
    if [[ "$input" =~ ^[0-9]+$ ]] && (( input >= 1 && input <= 65535 )); then
      printf '%s' "$input"
      return 0
    fi
    echo "Port tidak valid. Masukkan angka bulat antara 1 hingga 65535." >&2
  done
}

# Meminta dan memvalidasi alamat IP bind layanan sesuai pola karakter yang diizinkan.
prompt_bind_address() {
  local input=""
  while true; do
    input="$(prompt_with_default "Alamat IP bind layanan (BIND_ADDRESS)" "127.0.0.1")"
    if [[ "$input" =~ ^[A-Za-z0-9.:-]+$ ]]; then
      printf '%s' "$input"
      return 0
    fi
    echo "Alamat bind tidak valid. Gunakan hanya huruf, angka, titik, titik dua, atau tanda hubung." >&2
  done
}

# Meminta zona waktu IANA opsional dan memvalidasi format karakternya apabila diisi.
prompt_timezone() {
  local input=""
  while true; do
    input="$(prompt_with_default "Zona waktu IANA opsional (APP_TIMEZONE, kosongkan untuk default)" "")"
    if [[ -z "$input" || "$input" =~ ^[A-Za-z0-9_+/.-]+$ ]]; then
      printf '%s' "$input"
      return 0
    fi
    echo "Zona waktu tidak valid. Gunakan format IANA yang hanya berisi [A-Za-z0-9_+/.-]." >&2
  done
}

# Meminta status aktivasi autentikasi dan memverifikasi konfirmasi keamanan untuk bind non-localhost.
prompt_auth_enabled() {
  local bind_addr="$1"
  local input=""

  while true; do
    input="$(prompt_with_default "Aktifkan autentikasi login (AUTH_ENABLED: true/false)" "true")"
    input="$(normalize_text "$input")"
    case "$input" in
      true|1|y|yes)
        printf '%s' "true"
        return 0
        ;;
      false|0|n|no)
        if ! is_localhost_bind "$bind_addr"; then
          echo "Peringatan keamanan: Menonaktifkan autentikasi pada alamat non-localhost ($bind_addr) berisiko mengekspos layanan tanpa proteksi login." >&2
          if ! prompt_yes_no "Tetap nonaktifkan autentikasi login pada alamat bind '$bind_addr'?" "n"; then
            continue
          fi
        fi
        printf '%s' "false"
        return 0
        ;;
      *)
        echo "Masukkan 'true' atau 'false'." >&2
        ;;
    esac
  done
}

# Meminta username autentikasi yang memenuhi pola karakter ketat.
prompt_auth_username() {
  local input=""
  while true; do
    input="$(prompt_with_default "Username login (AUTH_USERNAME)" "admin")"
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
    read -rs -p "Kata sandi login (tidak ditampilkan): " pass1
    echo >&2
    if [[ -z "$pass1" ]]; then
      echo "Kata sandi tidak boleh kosong." >&2
      continue
    fi
    read -rs -p "Konfirmasi kata sandi login: " pass2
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

# Menghasilkan hash scrypt kata sandi melalui stdin tanpa mengekspos kata sandi di argumen.
generate_password_hash() {
  local password="$1"
  local mode="$2"
  local hash_script="$PROJECT_ROOT/scripts/hash-password.mjs"

  if has_command node && [[ -f "$hash_script" ]]; then
    printf '%s\n' "$password" | node "$hash_script" --stdin --hash-only
    return 0
  fi

  if [[ "$mode" == "docker" ]] && has_command docker; then
    printf '%s\n' "$password" | docker run --rm -i node:20-alpine node -e "$DOCKER_SCRYPT_SCRIPT"
    return 0
  fi

  echo "Kesalahan: Node.js tidak tersedia untuk membangkitkan hash kata sandi." >&2
  return 1
}

# Menghasilkan kunci rahasia AUTH_SECRET acak sepanjang 64 karakter heksadesimal.
generate_auth_secret() {
  local mode="$1"
  local hash_script="$PROJECT_ROOT/scripts/hash-password.mjs"

  if has_command node && [[ -f "$hash_script" ]]; then
    node "$hash_script" --secret-only
    return 0
  fi

  if [[ "$mode" == "docker" ]] && has_command docker; then
    docker run --rm -i node:20-alpine node -e "$DOCKER_SECRET_SCRIPT"
    return 0
  fi

  echo "Kesalahan: Node.js tidak tersedia untuk membangkitkan AUTH_SECRET." >&2
  return 1
}

# Menulis file konfigurasi .env secara atomik menggunakan mktemp eksklusif dan izin 600.
write_env_file() {
  local target_file="$1"
  local bind_addr="$2"
  local port="$3"
  local app_uid="$4"
  local app_gid="$5"
  local host_ws="$6"
  local host_rt="$7"
  local mount_ws="$8"
  local mount_rt="$9"
  local timezone="${10}"
  local auth_enabled="${11}"
  local auth_user="${12}"
  local auth_hash="${13}"
  local auth_secret="${14}"

  assert_safe_env_target "$target_file"

  local target_dir
  target_dir="$(dirname "$target_file")"
  mkdir -p "$target_dir"

  local temp_file
  temp_file="$(umask 077 && mktemp "${target_dir}/.env.tmp.XXXXXX")"

  (
    umask 077
    cat >"$temp_file" <<EOF
# Konfigurasi lingkungan AGY Visual Office hasil generator instalasi
BIND_ADDRESS=$bind_addr
PORT=$port
APP_UID=$app_uid
APP_GID=$app_gid

HOST_WORKSPACE_PATH='$host_ws'
HOST_RUNTIME_PATH='$host_rt'
WORKSPACE_MOUNT_PATH='$mount_ws'
RUNTIME_MOUNT_PATH='$mount_rt'

APP_TIMEZONE=$timezone

AUTH_ENABLED=$auth_enabled
AUTH_USERNAME=$auth_user
AUTH_PASSWORD_HASH='$auth_hash'
AUTH_SECRET=$auth_secret
TRUST_PROXY=false
EOF
  )

  chmod 600 "$temp_file"
  mv -f "$temp_file" "$target_file"
  chmod 600 "$target_file"
}

# Menampilkan ringkasan konfigurasi yang akan atau telah diterapkan.
print_summary() {
  local mode="$1"
  local env_path="$2"
  local bind_addr="$3"
  local port="$4"
  local app_uid="$5"
  local app_gid="$6"
  local host_ws="$7"
  local host_rt="$8"
  local mount_ws="$9"
  local mount_rt="${10}"
  local timezone="${11}"
  local auth_enabled="${12}"
  local auth_user="${13}"

  cat <<EOF

Ringkasan Konfigurasi AGY Visual Office:
- Mode runtime          : $mode
- File konfigurasi      : $env_path
- BIND_ADDRESS          : $bind_addr
- PORT                  : $port
- APP_UID / APP_GID     : $app_uid / $app_gid
- HOST_WORKSPACE_PATH   : $host_ws
- HOST_RUNTIME_PATH     : $host_rt
- WORKSPACE_MOUNT_PATH  : $mount_ws
- RUNTIME_MOUNT_PATH    : $mount_rt
- APP_TIMEZONE          : ${timezone:-<kosong>}
- AUTH_ENABLED          : $auth_enabled
- AUTH_USERNAME         : $auth_user
EOF
}

# Menjalankan deployment container menggunakan Docker Compose.
run_docker_runtime() {
  local env_path="$1"
  echo "Menjalankan Docker Compose di $PROJECT_ROOT..."
  (
    cd "$PROJECT_ROOT"
    docker compose --env-file "$env_path" up -d --build
  )
  echo "Layanan Docker Compose berhasil dijalankan."
}

# Mempersiapkan dependensi serta build Node.js lokal dan menawarkan eksekusi server.
run_node_runtime() {
  local env_path="$1"
  local bind_addr="$2"
  local port="$3"

  echo "Memasang dependensi dan membangun aplikasi Node.js..."
  (
    cd "$PROJECT_ROOT"
    npm install
    npm run build
  )

  echo "Build selesai. Perintah untuk menjalankan server menggunakan konfigurasi .env:"
  echo "  cd \"$PROJECT_ROOT\" && node --env-file=\"$env_path\" ./node_modules/next/dist/bin/next start -H \"$bind_addr\" -p \"$port\""

  if prompt_yes_no "Jalankan server Node.js sekarang di latar depan?" "n"; then
    (
      cd "$PROJECT_ROOT"
      exec node --env-file="$env_path" ./node_modules/next/dist/bin/next start -H "$bind_addr" -p "$port"
    )
  fi
}

# Mengorkestrasi alur instalasi interaktif dari validasi hingga eksekusi runtime.
main() {
  parse_args "$@"
  assert_safe_env_target "$ENV_FILE"

  local runtime_mode
  runtime_mode="$(prompt_runtime_mode)"
  validate_runtime_prerequisites "$runtime_mode"

  local app_uid
  local app_gid
  app_uid="$(id -u)"
  app_gid="$(id -g)"

  local host_workspace_path
  local host_runtime_path
  host_workspace_path="$(prompt_workspace_path)"
  host_runtime_path="$(prompt_runtime_path)"

  local workspace_mount_path
  local runtime_mount_path
  if [[ "$runtime_mode" == "docker" ]]; then
    workspace_mount_path="/host/workspace"
    runtime_mount_path="/host/antigravity-cli"
  else
    workspace_mount_path="$host_workspace_path"
    runtime_mount_path="$host_runtime_path"
  fi

  local port
  local bind_address
  local app_timezone
  port="$(prompt_port)"
  bind_address="$(prompt_bind_address)"
  app_timezone="$(prompt_timezone)"

  local auth_enabled
  local auth_username="admin"
  local auth_password_hash=""
  local auth_secret=""
  auth_enabled="$(prompt_auth_enabled "$bind_address")"

  if [[ "$auth_enabled" == "true" ]]; then
    auth_username="$(prompt_auth_username)"
    local plain_password
    plain_password="$(prompt_password_confirmed)"
    if [[ "$DRY_RUN" == true ]]; then
      auth_password_hash="(dihasilkan-saat-eksekusi)"
      auth_secret="(dihasilkan-saat-eksekusi)"
    else
      auth_password_hash="$(generate_password_hash "$plain_password" "$runtime_mode")"
      auth_secret="$(generate_auth_secret "$runtime_mode")"
    fi
    plain_password=""
  fi

  print_summary \
    "$runtime_mode" \
    "$ENV_FILE" \
    "$bind_address" \
    "$port" \
    "$app_uid" \
    "$app_gid" \
    "$host_workspace_path" \
    "$host_runtime_path" \
    "$workspace_mount_path" \
    "$runtime_mount_path" \
    "$app_timezone" \
    "$auth_enabled" \
    "$auth_username"

  if [[ "$DRY_RUN" == true ]]; then
    echo ""
    echo "Mode dry-run aktif: tidak ada file yang ditulis dan runtime tidak dijalankan."
    exit 0
  fi

  write_env_file \
    "$ENV_FILE" \
    "$bind_address" \
    "$port" \
    "$app_uid" \
    "$app_gid" \
    "$host_workspace_path" \
    "$host_runtime_path" \
    "$workspace_mount_path" \
    "$runtime_mount_path" \
    "$app_timezone" \
    "$auth_enabled" \
    "$auth_username" \
    "$auth_password_hash" \
    "$auth_secret"

  echo "File konfigurasi berhasil disimpan ke: $ENV_FILE (mode 600)."

  if [[ "$NO_START" == true ]]; then
    echo "Mode --no-start aktif: persiapan selesai tanpa menjalankan build atau layanan."
    if [[ "$runtime_mode" == "docker" ]]; then
      echo "Langkah selanjutnya: cd \"$PROJECT_ROOT\" && docker compose --env-file \"$ENV_FILE\" up -d --build"
    else
      echo "Langkah selanjutnya: cd \"$PROJECT_ROOT\" && npm install && npm run build && node --env-file=\"$ENV_FILE\" ./node_modules/next/dist/bin/next start -H \"$bind_address\" -p \"$port\""
    fi
    exit 0
  fi

  if [[ "$runtime_mode" == "docker" ]]; then
    run_docker_runtime "$ENV_FILE"
  else
    run_node_runtime "$ENV_FILE" "$bind_address" "$port"
  fi
}

main "$@"
