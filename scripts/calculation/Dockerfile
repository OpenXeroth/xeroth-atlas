# Where Atlas runs submitted calculations, with no network access (run.py). Python with the numerical libraries, and GNU
# Octave with its image, statistics and signal packages, so that published MATLAB code can be run from a Python file with
# subprocess.
FROM python:3.12.16-slim@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76
RUN apt-get update && apt-get install -y --no-install-recommends octave octave-image octave-statistics octave-signal && rm -rf /var/lib/apt/lists/* \
 && pip install --no-cache-dir numpy==2.3.5 scipy==1.16.3 sympy==1.14.0 mpmath==1.3.0 networkx==3.5 && useradd -u 10001 -m calc
USER calc
WORKDIR /work
