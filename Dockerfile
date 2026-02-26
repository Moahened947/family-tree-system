# ─────────────────────────────────────────────────────
# شجرة العائلة — Dockerfile
# Single-container: Flask serves both API and static files
# ─────────────────────────────────────────────────────

# Base image — slim Python 3.11
FROM python:3.11-slim

# Set working directory
WORKDIR /app

# Install dependencies first (layer caching)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application source
COPY app.py database.py ./
COPY static/ ./static/

# Create data directory for the SQLite database
RUN mkdir -p /data

# Environment variables
ENV FLASK_APP=app.py
ENV FLASK_ENV=production
ENV DB_PATH=/data/family_tree.db
ENV PYTHONUNBUFFERED=1

# Expose port
EXPOSE 5000

# Use Gunicorn for production (4 workers)
CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--workers", "4", "--timeout", "120", "app:app"]
