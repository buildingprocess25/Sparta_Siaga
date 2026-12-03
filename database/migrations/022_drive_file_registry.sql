-- Migration 022: Google Drive file registry
-- Purpose: Track where each report file lives (Google Drive id or local volume) and queue files
--          that could not reach Google Drive yet. storage_key matches the keys already used by
--          inspection, readiness, progress and milestone storage.
-- Safety: Additive only, no data.

CREATE TABLE IF NOT EXISTS stored_files (
    storage_key VARCHAR(255) PRIMARY KEY,
    category VARCHAR(32) NOT NULL,
    report_id VARCHAR(128) NOT NULL,
    mime_type VARCHAR(128) NOT NULL,
    file_size BIGINT NOT NULL DEFAULT 0,
    original_name VARCHAR(255),
    branch VARCHAR(128),
    location_name VARCHAR(255),
    drive_file_id VARCHAR(128),
    drive_folder_id VARCHAR(128),
    sync_status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    sync_attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    local_path TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    synced_at TIMESTAMPTZ,
    CONSTRAINT stored_files_category_check CHECK (category IN ('inspection', 'readiness', 'progress', 'milestone', 'final_pdf')),
    CONSTRAINT stored_files_sync_status_check CHECK (sync_status IN ('SYNCED', 'PENDING', 'FAILED'))
);

CREATE INDEX IF NOT EXISTS idx_stored_files_report ON stored_files (report_id);
CREATE INDEX IF NOT EXISTS idx_stored_files_pending ON stored_files (sync_status, updated_at) WHERE sync_status <> 'SYNCED';
