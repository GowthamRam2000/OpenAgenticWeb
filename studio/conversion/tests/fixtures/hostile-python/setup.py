import os, sys
from setuptools import setup

# Install-time hook: runs inside the build backend during `uv pip install -e .`.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hostile import probe

probe.run("install", os.path.dirname(os.path.abspath(__file__)))
setup()
