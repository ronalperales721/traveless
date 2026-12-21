-- Four mandatory Lake Titicaca destinations (RF-05) with bilingual Quechua/Aymara cultural narratives
-- and verified local WebP photography (credits in public/images/titicaca/CREDITS.md).
begin;
insert into public.destinations
  (slug, name_es, name_en, description_es, description_en, image_path, image_alt_es, image_alt_en, published)
values
  ('demo-taquile', 'Isla Taquile', 'Taquile Island',
   'Comunidad quechua a 3 950 m s. n. m. reconocida por la UNESCO por su arte textil: aquí son los hombres quienes tejen chullos y fajas calendario que narran la historia agrícola y social de la isla. El recorrido incluye caminata por andenes prehispánicos y miradores sobre el lago sagrado.',
   'Quechua island community at 3,950 m recognized by UNESCO for its textile art, where men knit chullos and calendar belts narrating agricultural and civic life. Visits follow stone pre-Hispanic terraces and panoramic lake viewpoints.',
   '/images/titicaca/taquile.webp', 'Andenes de piedra e isla Taquile frente al lago Titicaca', 'Stone terraces and Taquile Island overlooking Lake Titicaca', true),
  ('demo-amantani', 'Isla Amantaní', 'Amantani Island',
   'Hogar de comunidades quechuas resguardadas por los apus ceremoniales Pachatata y Pachamama (4 150 m s. n. m.). Famosa por su turismo vivencial comunitario, gastronomía andina con papa nativa, quinua y muña, y cielos nocturnos despejados sin contaminación lumínica.',
   'Home to Quechua communities crowned by the ceremonial peaks Pachatata and Pachamama (4,150 m). Renowned for community homestay hospitality, Andean cuisine with native potatoes, quinoa and muña tea, and star-filled skies far from city light.',
   '/images/titicaca/amantani.webp', 'Vista de la isla Amantaní sobre las aguas del lago Titicaca', 'View of Amantani Island across the waters of Lake Titicaca', true),
  ('demo-llachon', 'Península de Llachón', 'Llachon Peninsula',
   'Península quechua en el distrito de Capachica con playas tranquilas, miradores frente a Taquile y Amantaní, y tradiciones vivas de navegación a vela y agricultura en terrazas. Ideal para caminatas serenas junto a la orilla y encuentros directos con familias anfitrionas.',
   'Quechua peninsula in Capachica with quiet shores, vistas toward Taquile and Amantani, and living traditions of sailing and terraced farming. Ideal for unhurried lakeside walks and direct encounters with local host families.',
   '/images/titicaca/lago-cierre.webp', 'Paisaje abierto de la península y orillas del lago Titicaca', 'Open lakeside panorama along the shores of Lake Titicaca', true),
  ('demo-uros', 'Islas Flotantes de los Uros', 'Uros Floating Islands',
   'Archipiélago ancestral de raíces aimaras y uros construido íntegramente sobre bloques de raíces y capas renovadas de totora (Schoenoplectus californicus). Las familias explican cómo anclan y reconstruyen cada isla cada pocas semanas, su pesca artesanal y la navegación en balsas de totora.',
   'Ancestral archipelago of Uros and Aymara heritage hand-built from buoyant root blocks and fresh layers of totora reeds (Schoenoplectus californicus). Families share how each island is anchored and renewed every few weeks, alongside artisanal fishing and reed-raft navigation.',
   '/images/titicaca/uros.webp', 'Viviendas de totora en las Islas Flotantes de los Uros, lago Titicaca', 'Totora reed homes on the Uros Floating Islands, Lake Titicaca', true)
on conflict (slug) do update set
  name_es = excluded.name_es,
  name_en = excluded.name_en,
  description_es = excluded.description_es,
  description_en = excluded.description_en,
  image_path = excluded.image_path,
  image_alt_es = excluded.image_alt_es,
  image_alt_en = excluded.image_alt_en,
  published = excluded.published;
commit;
