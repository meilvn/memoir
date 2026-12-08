#!/usr/bin/env python3
"""
pyimgtag 单文件适配脚本（被后端 TaggingService 以子进程调用）。

协议：
  argv[1] = 媒体本机绝对路径
  argv[2] = PHOTO | VIDEO
  stdout 最后一行输出后端契约 JSON；失败时退出码非 0，错误写 stderr。

隐私：pyimgtag 默认走本地 Ollama，图片不出本机；仅当 EXIF GPS 存在时，
经纬度才会发往 Nominatim 反查城市（pyimgtag 内置缓存）。后端可在配置层关闭。

依赖：本机已安装 pyimgtag（pip install pyimgtag）并运行本地 Ollama。
未安装时退出码 2，后端会把媒体标记为 FAILED，不影响上传与浏览。
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def fail(code: int, message: str) -> None:
    print(message, file=sys.stderr)
    sys.exit(code)


def main() -> None:
    if len(sys.argv) < 3:
        fail(2, "用法: tag_media.py <file_path> <PHOTO|VIDEO>")

    file_path = os.path.abspath(sys.argv[1])
    media_type = sys.argv[2].upper()

    if not os.path.isfile(file_path):
        fail(2, f"文件不存在: {file_path}")

    pyimgtag_bin = shutil.which("pyimgtag")
    if not pyimgtag_bin:
        fail(2, "未安装 pyimgtag（pip install pyimgtag），跳过本地打标")

    input_dir = str(Path(file_path).parent)
    with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tmp:
        output_json = tmp.name

    try:
        cmd = [pyimgtag_bin, "run", "--input-dir", input_dir, "--output-json", output_json]
        if media_type == "VIDEO":
            # 抽帧数量由 pyimgtag 默认策略控制（10%/50%/90%），这里不显式覆盖
            pass

        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=120,
        )
        if result.returncode != 0:
            fail(3, f"pyimgtag 退出码 {result.returncode}: {result.stderr.strip()}")

        with open(output_json, "r", encoding="utf-8") as f:
            payload = json.load(f)

        # 导出结构可能是 { results: [...] } 或直接数组；按 file_path 匹配当前文件
        rows = payload.get("results") if isinstance(payload, dict) else payload
        if not isinstance(rows, list):
            fail(3, "pyimgtag 输出结构无法识别")

        row = next(
            (r for r in rows if os.path.abspath(r.get("file_path", "")) == file_path),
            None,
        )
        if row is None:
            fail(3, "pyimgtag 结果中未找到当前文件")

        location = None
        city = row.get("nearest_city") or row.get("city")
        country = row.get("nearest_country") or row.get("country")
        if city or country:
            location = {"city": city, "country": country, "lat": None, "lon": None}

        contract = {
            "aiTags": row.get("tags") or [],
            "sceneSummary": row.get("scene_summary"),
            "sceneCategory": row.get("scene_category"),
            "emotionalTone": row.get("emotional_tone"),
            "location": location,
            "significance": row.get("significance"),
        }
        print(json.dumps(contract, ensure_ascii=False))
    finally:
        try:
            os.unlink(output_json)
        except OSError:
            pass


if __name__ == "__main__":
    main()
