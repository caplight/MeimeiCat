# 让测试能直接 import tools/art 下的模块；临时目录放在 art/work/（已 gitignore），不写 C 盘
import sys
from pathlib import Path

ART = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ART))


def pytest_configure(config):
    if not config.option.basetemp:
        config.option.basetemp = str(ART.parents[1] / "art" / "work" / ".pytest-tmp")
