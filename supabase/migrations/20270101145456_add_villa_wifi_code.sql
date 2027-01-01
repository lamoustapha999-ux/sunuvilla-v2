-- Code Wi-Fi mémorisé sur le logement, repris automatiquement dans les réservations
ALTER TABLE villas ADD COLUMN IF NOT EXISTS wifi_code text;