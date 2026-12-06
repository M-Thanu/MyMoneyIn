#!/usr/bin/env bash
# Verify that a MyMoneyIn API image is code-only, CPU-only, credential-free and
# starts with data serving disabled. Usage: scripts/verify_image.sh IMAGE [PORT]
# Used by CI and by the GHCR publish workflow before any push.
set -euo pipefail
image="${1:?usage: verify_image.sh IMAGE [PORT]}"
port="${2:-8000}"
name="mymoneyin-verify-$$"
fail() { echo "::error::$*"; exit 1; }

echo "== Filesystem contents"
test "$(docker run --rm --entrypoint id "$image" -u)" = 10001 || fail "default user is not UID 10001"
# Scan as root so no directory is hidden from the search.
docker run --rm --user 0 --entrypoint sh "$image" -c '
  set -e
  for path in /inputs /srv/mymoneyin/data /srv/mymoneyin/artifacts /srv/mymoneyin/ml_research/archive /srv/mymoneyin/ml_research/tests /srv/mymoneyin/.mlops /srv/mymoneyin/mlruns; do
    test ! -e "$path" || { echo "unexpected path: $path"; exit 1; }
  done
  extra="$(find /srv/mymoneyin -type f ! -name "*.py" ! -name config.json ! -name requirements-serving.txt)"
  test -z "$extra" || { echo "non-code files in application directory:"; echo "$extra"; exit 1; }
  # Generic data, model and secret file types anywhere except the interpreter and
  # third-party libraries, which ship their own test pickles and certificates.
  generic="$(find / -xdev \( -path /proc -o -path /sys -o -path /usr/local/lib/python3.12 \) -prune -o -type f \( \
      -name "*.ipynb" -o -name "*.joblib" -o -name "*.pkl" -o -name "*.pickle" \
      -o -name "*.db" -o -name "*.sqlite" -o -name "*.sqlite3" -o -name "*.parquet" -o -name "*.xlsx" \
      -o -name ".env" -o -name ".env.*" -o -name "*.pem" -o -name "*.pfx" -o -name "*.key" -o -name "id_rsa*" \
      \) -print)"
  # MyMoneyIn research names are searched everywhere, libraries included.
  named="$(find / -xdev \( -path /proc -o -path /sys \) -prune -o \( \
      -iname "*.ipynb" -o -iname "mlflow*.db" -o -iname "mlruns" -o -iname ".mlops" \
      -o -iname "mymoneyin_artifacts*" -o -iname "InvestSense*" -o -iname "*MyMoneyIn*Research*" \
      -o -iname "integrated_fund_panel*" -o -iname "macroeconomic_indicators*" -o -iname "market_benchmarks*" \
      -o -iname "training_table*" -o -iname "source_manifest*" -o -iname "background-*.csv" \
      -o -iname "model-20*.joblib" -o -iname "gmm_model*" -o -iname "legacy_nav_downside" \
      \) -print)"
  restricted="$generic
$named"
  restricted="$(printf "%s" "$restricted" | sed "/^$/d")"
  test -z "$restricted" || { echo "restricted file types found:"; echo "$restricted"; exit 1; }
  python - <<PY
import importlib.util, sys
present = [m for m in ("xgboost", "catboost", "nvidia", "mlflow") if importlib.util.find_spec(m)]
sys.exit(f"research-only or GPU packages present: {present}" if present else 0)
PY
' || fail "image filesystem check failed"

echo "== Configuration and history"
env_names="$(docker image inspect "$image" --format '{{range .Config.Env}}{{println .}}{{end}}' | cut -d= -f1)"
secret_like="$(grep -iE 'KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|CONNECTION' <<<"$env_names" | grep -vx 'GPG_KEY' || true)"
test -z "$secret_like" || fail "credential-like environment variables in image: $secret_like"
docker image inspect "$image" --format '{{range .Config.Env}}{{println .}}{{end}}' | grep -qx 'APP_ENV=production' || fail "APP_ENV is not production"
! docker image inspect "$image" --format '{{range .Config.Env}}{{println .}}{{end}}' | grep -q '^SERVING_AUTHORIZED=' || fail "SERVING_AUTHORIZED must not be baked into the image"
test "$(docker image inspect "$image" --format '{{.Config.User}}')" = mymoneyin || fail "image user is not mymoneyin"
! docker history --no-trunc --format '{{.CreatedBy}}' "$image" | grep -iE 'TOKEN=|SECRET=|PASSWORD=|AccountKey=' || fail "credential-like values in image history"

echo "== Runtime safeguard (no inputs, default production settings)"
docker run -d --name "$name" -p "127.0.0.1:$port:8000" "$image" >/dev/null
trap 'status=$?; if [ "$status" -ne 0 ]; then docker logs "$name" 2>&1 | tail -50; fi; docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
curl -fsS --retry 30 --retry-all-errors --retry-delay 2 "http://127.0.0.1:$port/live" >/dev/null || fail "/live did not respond"
test "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/ready")" = 503 || fail "/ready should be 503 with serving disabled"
body="$(curl -s -w ' %{http_code}' "http://127.0.0.1:$port/api/v1/funds")"
[[ "$body" == *'"code":"serving_disabled"'*' 503' ]] || fail "data endpoint did not report serving_disabled: $body"

echo "== Size"
docker image inspect "$image" --format 'Image size: {{.Size}} bytes'
echo "Image verification passed: $image"
