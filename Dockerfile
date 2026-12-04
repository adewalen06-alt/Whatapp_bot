FROM node:20-slim

RUN apt-get update && apt-get install -y \
    ffmpeg \
    libcairo2-dev \
    libpango1.0-dev \
    libjpeg-dev \
    libgif-dev \
    librsvg2-dev \
    libpixman-1-dev \
    pkg-config \
    build-essential \
    python3 \
    wget \
    unzip \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV PUPPETEER_SKIP_DOWNLOAD=true \
    PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_CACHE_DIR=/tmp/puppeteer_disabled \
    NODE_ENV=production \
    PORT=7860

COPY archive/package.json ./
COPY archive/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts=false

COPY archive/ ./
RUN mkdir -p sessions tmp temp public \
    && useradd -m -u 1000 botuser \
    && chown -R botuser:botuser /app

USER botuser

EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
    CMD wget -qO- http://localhost:7860/health || exit 1

CMD ["node", "server.js"]
