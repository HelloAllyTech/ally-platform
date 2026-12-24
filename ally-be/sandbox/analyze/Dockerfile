# The analyze sandbox's image (AF3-X, SANDBOX.md). Fixed, read-only, no network at run time.
# The same image runs under Docker (local, CI) and Incus (servers).
FROM python:3.12.8-slim-bookworm

RUN pip install --no-cache-dir \
      pandas==2.2.3 \
      numpy==2.1.3 \
      matplotlib==3.9.2 \
      openpyxl==3.1.5 \
 && rm -rf /root/.cache \
 && mkdir -p /opt/mpl \
 && MPLCONFIGDIR=/opt/mpl python -c "import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt; plt.figure()" \
 && chmod -R a+rX,a-w /opt/mpl \
 && find / -xdev -perm /6000 -type f -exec chmod a-s {} + 2>/dev/null || true

COPY runner.py ally_out.py /opt/runner/
# /work and /tmp are the only places uid 65534 can write. Docker mounts small tmpfs over them;
# under Incus (whose root disk is not read-only) they are these sticky directories on a 256 MiB root.
RUN chmod -R a+rX,a-w /opt/runner && mkdir -p /work && chmod 1777 /work /tmp

LABEL ally.sandbox.image="analyze" ally.sandbox.version="1"
USER 65534:65534
WORKDIR /work
ENV HOME=/tmp PYTHONDONTWRITEBYTECODE=1 MPLBACKEND=Agg
ENTRYPOINT ["python", "-I", "-B", "/opt/runner/runner.py"]
