#!/usr/bin/env bash
set -euo pipefail
# Supply only the image archive. The scanner never receives the Docker socket.
archive=$(mktemp)
trap 'rm -f "$archive"' EXIT
docker save -o "$archive" "$1"
docker run --rm -v "$archive:/image.tar:ro" \
  aquasec/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36 \
  image --quiet --input /image.tar --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1
