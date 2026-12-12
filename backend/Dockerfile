FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
RUN apt-get update && apt-get upgrade -y --no-install-recommends && apt-get clean && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir --upgrade pip==26.3.1
WORKDIR /app
COPY requirements.txt requirements.lock ./
RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.txt -c requirements.lock && pip check && install -d -m 700 -o 65534 /run/voltstop
# Runtime and tests use the checked dependencies. Remove the package
# installer, its vendored libraries and the unused bootstrap wheel.
RUN pip uninstall -y pip && rm -r /usr/local/lib/python3.12/ensurepip
COPY *.py *.sql ./
USER 65534
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
