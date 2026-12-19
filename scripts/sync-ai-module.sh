#!/usr/bin/env bash
# 共享 H5 断课模块同步脚本（SPEC §3.2）
# 唯一源 ai-duanke/ → 三目标：www/、public/、原生 assets/。先删后拷，三处哈希必须一致。
set -euo pipefail

HYBRID_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NATIVE_ROOT="/Users/liora/Downloads/jkj-app-native"
SRC="$HYBRID_ROOT/ai-duanke"
T1="$HYBRID_ROOT/www/ai-duanke"
T2="$HYBRID_ROOT/android/app/src/main/assets/public/ai-duanke"
T3="$NATIVE_ROOT/app/src/main/assets/ai-duanke"

FILES=(index.html style.css app.js host-adapter.js duanke-prompt.js vendor/workbuddy-cloud-sdk.js)

echo "== [1/4] 校验唯一源 =="
if [ ! -d "$SRC" ]; then
  echo "FAIL: 源目录不存在：$SRC" >&2
  exit 1
fi
# 缺关键文件即失败并指名（禁止静默跳过）
for f in duanke-prompt.js vendor/workbuddy-cloud-sdk.js index.html style.css app.js host-adapter.js; do
  if [ ! -f "$SRC/$f" ]; then
    echo "FAIL: 源目录缺少关键文件：$SRC/$f" >&2
    exit 1
  fi
done
echo "OK: 源文件齐备（6 项）"

echo "== [2/4] 先删后拷到三目标 =="
for d in "$T1" "$T2" "$T3"; do
  rm -rf "$d"
  mkdir -p "$d"
  cp -R "$SRC/." "$d/"
  echo "OK: $d"
done

echo "== [3/4] 三处 shasum -a 256 清单与一致性 =="
manifest() {
  local dir="$1"
  (cd "$dir" && shasum -a 256 "${FILES[@]}")
}
digest() {
  local dir="$1"
  manifest "$dir" | shasum -a 256 | awk '{print $1}'
}
D1="$(digest "$T1")"; D2="$(digest "$T2")"; D3="$(digest "$T3")"
for pair in "T1:$T1:$D1" "T2:$T2:$D2" "T3:$T3:$D3"; do
  tag="${pair%%:*}"; rest="${pair#*:}"; path="${rest%%:*}"; dg="${rest##*:}"
  echo "--- $tag ($path) manifest digest: $dg ---"
  manifest "$path"
done
if [ "$D1" = "$D2" ] && [ "$D2" = "$D3" ]; then
  echo "OK: 三处 ai-duanke 哈希完全一致"
else
  echo "FAIL: 三处 ai-duanke 哈希不一致（T1=$D1 T2=$D2 T3=$D3）" >&2
  exit 1
fi

echo "== [4/4] 混合版既有四文件双副本哈希 =="
for f in app.js index.html jinkoujue.js style.css; do
  a="$(shasum -a 256 "$HYBRID_ROOT/www/$f" | awk '{print $1}')"
  b="$(shasum -a 256 "$HYBRID_ROOT/android/app/src/main/assets/public/$f" | awk '{print $1}')"
  if [ "$a" = "$b" ]; then
    echo "OK: $f 双副本一致 ${a:0:20}"
  else
    echo "FAIL: $f 双副本不一致（www=$a public=$b）" >&2
    exit 1
  fi
done

echo "ALL PASS: 共享 H5 断课模块已同步到三目标且哈希一致"
