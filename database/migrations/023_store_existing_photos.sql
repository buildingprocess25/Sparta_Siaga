-- Migration 023: Store existing-photo index
-- Purpose: Index of the company's existing store photos kept in Google Drive
--          (STORE PHOTOS / Regional / Cabang / <KODE>_<NAMA TOKO> / <n>_<Keterangan>.jpg).
--          SIAGA only reads these files; reports show them as general documentation of the store.
-- Safety: Additive only, no data. Rows are written by scripts/index-store-photos.ts.

CREATE TABLE IF NOT EXISTS store_existing_photos (
    drive_file_id VARCHAR(128) PRIMARY KEY,
    store_code VARCHAR(32) NOT NULL,
    store_folder_name VARCHAR(255) NOT NULL,
    regional_folder VARCHAR(128),
    branch_folder VARCHAR(128),
    file_name VARCHAR(255) NOT NULL,
    caption VARCHAR(255) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 999,
    mime_type VARCHAR(128) NOT NULL,
    file_size BIGINT,
    drive_modified_at TIMESTAMPTZ,
    indexed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_existing_photos_store ON store_existing_photos (store_code, sort_order);
