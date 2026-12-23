-- Schema of galaxy.sqlite, version 1.
-- Generated from src/data/schema.ts by `bun run data:build`. Do not edit by hand.

CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) WITHOUT ROWID;

-- Feature films and television films.
CREATE TABLE films (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  format TEXT,
  episode_id INTEGER,
  release_date TEXT,
  director TEXT,
  producer TEXT,
  writer TEXT,
  composer TEXT,
  runtime REAL,
  box_office REAL,
  imdb_url TEXT,
  aliases TEXT,
  wikidata_id TEXT UNIQUE,
  swapi_id INTEGER,
  wikipedia_url TEXT,
  wookieepedia_url TEXT,
  databank_url TEXT,
  notability INTEGER NOT NULL DEFAULT 0,
  sources TEXT NOT NULL
);

-- Television and streaming series.
CREATE TABLE series (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  format TEXT,
  creator TEXT,
  network TEXT,
  first_aired TEXT,
  last_aired TEXT,
  seasons INTEGER,
  episodes INTEGER,
  imdb_url TEXT,
  aliases TEXT,
  wikidata_id TEXT UNIQUE,
  swapi_id INTEGER,
  wikipedia_url TEXT,
  wookieepedia_url TEXT,
  databank_url TEXT,
  notability INTEGER NOT NULL DEFAULT 0,
  sources TEXT NOT NULL
);

-- Characters: people, droids and creatures with a name.
CREATE TABLE people (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  gender TEXT,
  birth_year TEXT,
  height REAL,
  mass REAL,
  hair_color TEXT,
  skin_color TEXT,
  eye_color TEXT,
  occupation TEXT,
  affiliation TEXT,
  performer TEXT,
  homeworld_id INTEGER REFERENCES planets(id),
  aliases TEXT,
  wikidata_id TEXT UNIQUE,
  swapi_id INTEGER,
  wikipedia_url TEXT,
  wookieepedia_url TEXT,
  databank_url TEXT,
  notability INTEGER NOT NULL DEFAULT 0,
  sources TEXT NOT NULL
);

CREATE INDEX people_homeworld_id ON people(homeworld_id);

-- Planets and moons.
CREATE TABLE planets (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  body_type TEXT,
  grid_square TEXT,
  climate TEXT,
  terrain TEXT,
  gravity TEXT,
  surface_water REAL,
  rotation_period REAL,
  orbital_period REAL,
  diameter REAL,
  population REAL,
  aliases TEXT,
  wikidata_id TEXT UNIQUE,
  swapi_id INTEGER,
  wikipedia_url TEXT,
  wookieepedia_url TEXT,
  databank_url TEXT,
  notability INTEGER NOT NULL DEFAULT 0,
  sources TEXT NOT NULL
);

-- Species and kinds of beings.
CREATE TABLE species (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  classification TEXT,
  designation TEXT,
  average_height REAL,
  average_lifespan REAL,
  skin_colors TEXT,
  hair_colors TEXT,
  eye_colors TEXT,
  language TEXT,
  homeworld_id INTEGER REFERENCES planets(id),
  aliases TEXT,
  wikidata_id TEXT UNIQUE,
  swapi_id INTEGER,
  wikipedia_url TEXT,
  wookieepedia_url TEXT,
  databank_url TEXT,
  notability INTEGER NOT NULL DEFAULT 0,
  sources TEXT NOT NULL
);

CREATE INDEX species_homeworld_id ON species(homeworld_id);

-- Spacecraft with a hyperdrive, and space stations.
CREATE TABLE starships (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  model TEXT,
  starship_class TEXT,
  manufacturer TEXT,
  cost_in_credits REAL,
  length REAL,
  max_atmosphering_speed REAL,
  crew TEXT,
  passengers TEXT,
  cargo_capacity REAL,
  consumables TEXT,
  hyperdrive_rating REAL,
  MGLT REAL,
  aliases TEXT,
  wikidata_id TEXT UNIQUE,
  swapi_id INTEGER,
  wikipedia_url TEXT,
  wookieepedia_url TEXT,
  databank_url TEXT,
  notability INTEGER NOT NULL DEFAULT 0,
  sources TEXT NOT NULL
);

-- Craft without a hyperdrive: speeders, walkers, short-range fighters.
CREATE TABLE vehicles (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  model TEXT,
  vehicle_class TEXT,
  manufacturer TEXT,
  cost_in_credits REAL,
  length REAL,
  max_atmosphering_speed REAL,
  crew TEXT,
  passengers TEXT,
  cargo_capacity REAL,
  consumables TEXT,
  aliases TEXT,
  wikidata_id TEXT UNIQUE,
  swapi_id INTEGER,
  wikipedia_url TEXT,
  wookieepedia_url TEXT,
  databank_url TEXT,
  notability INTEGER NOT NULL DEFAULT 0,
  sources TEXT NOT NULL
);

-- Characters appearing in a film.
CREATE TABLE film_characters (
  film_id INTEGER NOT NULL REFERENCES films(id),
  person_id INTEGER NOT NULL REFERENCES people(id),
  PRIMARY KEY (film_id, person_id)
) WITHOUT ROWID;

CREATE INDEX film_characters_reverse ON film_characters(person_id);

-- Planets a film visits.
CREATE TABLE film_planets (
  film_id INTEGER NOT NULL REFERENCES films(id),
  planet_id INTEGER NOT NULL REFERENCES planets(id),
  PRIMARY KEY (film_id, planet_id)
) WITHOUT ROWID;

CREATE INDEX film_planets_reverse ON film_planets(planet_id);

-- Species seen in a film.
CREATE TABLE film_species (
  film_id INTEGER NOT NULL REFERENCES films(id),
  species_id INTEGER NOT NULL REFERENCES species(id),
  PRIMARY KEY (film_id, species_id)
) WITHOUT ROWID;

CREATE INDEX film_species_reverse ON film_species(species_id);

-- Starships seen in a film.
CREATE TABLE film_starships (
  film_id INTEGER NOT NULL REFERENCES films(id),
  starship_id INTEGER NOT NULL REFERENCES starships(id),
  PRIMARY KEY (film_id, starship_id)
) WITHOUT ROWID;

CREATE INDEX film_starships_reverse ON film_starships(starship_id);

-- Vehicles seen in a film.
CREATE TABLE film_vehicles (
  film_id INTEGER NOT NULL REFERENCES films(id),
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id),
  PRIMARY KEY (film_id, vehicle_id)
) WITHOUT ROWID;

CREATE INDEX film_vehicles_reverse ON film_vehicles(vehicle_id);

-- Characters appearing in a series.
CREATE TABLE series_characters (
  series_id INTEGER NOT NULL REFERENCES series(id),
  person_id INTEGER NOT NULL REFERENCES people(id),
  PRIMARY KEY (series_id, person_id)
) WITHOUT ROWID;

CREATE INDEX series_characters_reverse ON series_characters(person_id);

-- Planets a series visits.
CREATE TABLE series_planets (
  series_id INTEGER NOT NULL REFERENCES series(id),
  planet_id INTEGER NOT NULL REFERENCES planets(id),
  PRIMARY KEY (series_id, planet_id)
) WITHOUT ROWID;

CREATE INDEX series_planets_reverse ON series_planets(planet_id);

-- The species a character belongs to.
CREATE TABLE person_species (
  person_id INTEGER NOT NULL REFERENCES people(id),
  species_id INTEGER NOT NULL REFERENCES species(id),
  PRIMARY KEY (person_id, species_id)
) WITHOUT ROWID;

CREATE INDEX person_species_reverse ON person_species(species_id);

-- Characters who have piloted a starship.
CREATE TABLE starship_pilots (
  starship_id INTEGER NOT NULL REFERENCES starships(id),
  person_id INTEGER NOT NULL REFERENCES people(id),
  PRIMARY KEY (starship_id, person_id)
) WITHOUT ROWID;

CREATE INDEX starship_pilots_reverse ON starship_pilots(person_id);

-- Characters who have piloted a vehicle.
CREATE TABLE vehicle_pilots (
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id),
  person_id INTEGER NOT NULL REFERENCES people(id),
  PRIMARY KEY (vehicle_id, person_id)
) WITHOUT ROWID;

CREATE INDEX vehicle_pilots_reverse ON vehicle_pilots(person_id);
