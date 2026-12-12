INSERT INTO drivers VALUES ('asha','driver'),('ravi','driver'),('ops','operator') ON CONFLICT DO NOTHING;
INSERT INTO chargers(id,station,connector,kw,paise,km,drive_s,onward_km,onward_s) VALUES
 ('A60','River','CCS2',60,2000,60,2700,100,4500),
 ('A120','River','CCS2',120,2200,60,2700,100,4500),
 ('B22','Hill','Type 2',22,1600,90,4200,70,3150),
 ('B60','Hill','CCS2',60,1900,90,4200,70,3150),
 ('C60','Lake','CCS2',60,1800,140,6300,20,900)
 ON CONFLICT DO NOTHING;
INSERT INTO restaurants VALUES
 ('Garden','River','{veg,indian}',25000,240,480,240,true),
 ('Dosa','River','{veg,indian}',15000,180,180,180,true),
 ('Grill','River','{grill}',35000,300,900,300,true),
 ('Hill Cafe','Hill','{veg}',17000,120,360,180,true)
 ON CONFLICT DO NOTHING;

-- Migration 003 runs before restaurants exist on a fresh installation.
-- Backfill the demo menu after its parents, preserving existing items.
INSERT INTO menu_items(id, restaurant, name, paise, prep)
SELECT r.id || item.suffix, r.id, item.name, item.paise, item.prep
FROM restaurants AS r
CROSS JOIN LATERAL (VALUES
  ('-meal', CASE r.id WHEN 'Garden' THEN 'Garden thali'
                      WHEN 'Dosa' THEN 'Masala dosa'
                      WHEN 'Grill' THEN 'Grilled platter'
                      ELSE 'Hill sandwich' END, r.price, r.prep),
  ('-tea', 'Masala chai', 4000, 120)
) AS item(suffix, name, paise, prep)
WHERE r.id IN ('Garden', 'Dosa', 'Grill', 'Hill Cafe')
ON CONFLICT (id) DO NOTHING;
