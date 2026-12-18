#!/bin/sh
# Bấm đúp (macOS) hoặc chạy "sh CHAY_WEB_MAC_LINUX.command" (Linux) để mở AI Coach trên máy.
# Cần Python 3 (macOS sẽ tự đề nghị cài nếu chưa có).
cd "$(dirname "$0")" && python3 tools/may_chu.py 8000
