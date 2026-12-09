-- Geräte bekommen eine eigene Reihenfolge innerhalb ihrer Kategorie (Issue #120).
ALTER TABLE "Device" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- Geräte ohne Kategorie gelten überall als KG (`getUserDeviceOptions` legt beide zusammen) — die
-- Reihenfolge zählt aber je Kategorie. Damit „eine Kategorie = eine geordnete Liste" ohne
-- Sonderfall gilt, kommen sie vorher in die eingebaute Kategorie ihres Nutzers; dieselbe Zuordnung,
-- die `20260507175018_add_device_categories` für den damaligen Bestand gemacht hat.
UPDATE "Device" SET "categoryId" = (
  SELECT dc."id" FROM "DeviceCategory" dc WHERE dc."userId" = "Device"."userId" AND dc."isBuiltIn" = 1 LIMIT 1
)
WHERE "categoryId" IS NULL
  AND EXISTS (SELECT 1 FROM "DeviceCategory" dc WHERE dc."userId" = "Device"."userId" AND dc."isBuiltIn" = 1);

-- Bestand: die bisherige Anzeige-Reihenfolge (Anlagedatum) wird zur gespeicherten, je Kategorie
-- lückenlos ab 0. Sonst stünden alle auf 0, und das Umsortieren hätte nichts zu tauschen.
UPDATE "Device" SET "sortOrder" = r."rn"
FROM (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "userId", "categoryId" ORDER BY "createdAt", "id") - 1 AS "rn"
  FROM "Device"
) AS r
WHERE "Device"."id" = r."id";

-- Eigene Kategorien: bisher legte das Formular alle mit 0 an, und das Tauschen zweier gleicher
-- Werte änderte nichts (Issue #119). Einmal nach der sichtbaren Reihenfolge durchnummerieren.
UPDATE "DeviceCategory" SET "sortOrder" = r."rn"
FROM (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "userId" ORDER BY "sortOrder", "createdAt", "id") - 1 AS "rn"
  FROM "DeviceCategory"
  WHERE "isBuiltIn" = 0
) AS r
WHERE "DeviceCategory"."id" = r."id";
