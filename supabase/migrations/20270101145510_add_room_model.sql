-- Assistant de configuration : chaque logement est une CHAMBRE avec son type
-- (climatisée / ventilée) et son tarif par défaut en FCFA.
-- "etablissement" = propriété parente (nom de l'établissement), affichée dans Réservations.

ALTER TABLE villas ADD COLUMN IF NOT EXISTS room_kind text NOT NULL DEFAULT 'clim'
  CHECK (room_kind IN ('clim', 'ventilo'));
ALTER TABLE villas ADD COLUMN IF NOT EXISTS default_price integer NOT NULL DEFAULT 0;
ALTER TABLE villas ADD COLUMN IF NOT EXISTS etablissement text;

GRANT SELECT, INSERT, UPDATE ON villas TO authenticated;