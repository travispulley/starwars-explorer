/**
 * The dataset's schema, as data.
 *
 * This one description drives everything that has to agree about the shape of
 * the data: the SQLite DDL (`toDDL`), the dataset build, the queries behind the
 * REST API and the in-browser database, and the JSON Schema the API publishes.
 * Change a column here and all of them follow.
 */

export const SCHEMA_VERSION = 1;

export const RESOURCE_NAMES = ["films", "series", "people", "planets", "species", "starships", "vehicles"] as const;
export type ResourceName = (typeof RESOURCE_NAMES)[number];

export type ColumnType = "text" | "integer" | "real";

export interface Column {
  name: string;
  type: ColumnType;
  description: string;
  /** Unit of a numeric column, for display and documentation. */
  unit?: string;
  /** Foreign key: this column holds the id of a row of another resource. */
  references?: ResourceName;
  /** Name of the column in the API, when it differs (`homeworld_id` is served as `homeworld`). */
  as?: string;
  /** Included in text search. */
  searchable?: boolean;
}

/** A many-to-many link, stored in its own junction table and visible from both ends. */
export interface Junction {
  table: string;
  description: string;
  left: { resource: ResourceName; column: string; as: string };
  right: { resource: ResourceName; column: string; as: string };
}

/** The other end of a foreign key: `planets.residents` lists the people whose homeworld it is. */
export interface ReverseReference {
  as: string;
  from: ResourceName;
  column: string;
}

export interface Resource {
  name: ResourceName;
  /** Singular label, e.g. "person". */
  singular: string;
  description: string;
  /** The column that names a row: `name`, or `title` for films and series. */
  title: "name" | "title";
  columns: Column[];
  reverse: ReverseReference[];
}

/** Columns every resource ends with: other names, where the row came from and where to read more. */
const PROVENANCE: Column[] = [
  { name: "aliases", type: "text", description: "Other names, comma-separated.", searchable: true },
  { name: "wikidata_id", type: "text", description: "Wikidata item the row was built from, e.g. Q51794." },
  { name: "swapi_id", type: "integer", description: "Id of the matching record in the original SWAPI dataset." },
  { name: "wikipedia_url", type: "text", description: "English Wikipedia article." },
  { name: "wookieepedia_url", type: "text", description: "Wookieepedia article." },
  { name: "databank_url", type: "text", description: "StarWars.com Databank entry." },
  {
    name: "notability",
    type: "integer",
    description: "Number of Wikipedia language editions with an article. A rough measure of how well known the subject is.",
  },
  { name: "sources", type: "text", description: "Comma-separated sources that contributed: wikidata, swapi, curated." },
];

const text = (name: string, description: string, extra: Partial<Column> = {}): Column => ({
  name,
  type: "text",
  description,
  ...extra,
});
const real = (name: string, description: string, unit?: string): Column => ({ name, type: "real", description, unit });
const integer = (name: string, description: string, unit?: string): Column => ({
  name,
  type: "integer",
  description,
  unit,
});

const VESSEL_COLUMNS = (classColumn: string): Column[] => [
  text("name", "Common name.", { searchable: true }),
  text("description", "One-line description.", { searchable: true }),
  text("model", "Official model or type name.", { searchable: true }),
  text(classColumn, "Class of craft, e.g. starfighter."),
  text("manufacturer", "Manufacturer, comma-separated if several.", { searchable: true }),
  real("cost_in_credits", "Cost new.", "credits"),
  real("length", "Length.", "m"),
  real("max_atmosphering_speed", "Maximum speed in atmosphere.", "km/h"),
  text("crew", "Crew needed to operate it. Text, because sources give ranges."),
  text("passengers", "Passengers it can carry. Text, because sources give ranges."),
  real("cargo_capacity", "Cargo capacity.", "kg"),
  text("consumables", "How long it can sustain its crew without resupply."),
];

export const RESOURCES: Record<ResourceName, Resource> = {
  films: {
    name: "films",
    singular: "film",
    description: "Feature films and television films.",
    title: "title",
    columns: [
      text("title", "Title.", { searchable: true }),
      text("description", "One-line description.", { searchable: true }),
      text("format", "live action, animated or television film."),
      integer("episode_id", "Episode number, for the nine saga films."),
      text("release_date", "First release, as an ISO 8601 date."),
      text("director", "Director, comma-separated if several.", { searchable: true }),
      text("producer", "Producers, comma-separated."),
      text("writer", "Screenwriters, comma-separated."),
      text("composer", "Composer of the score."),
      real("runtime", "Running time.", "min"),
      real("box_office", "Worldwide box office.", "USD"),
      text("imdb_url", "IMDb page."),
      ...PROVENANCE,
    ],
    reverse: [],
  },
  series: {
    name: "series",
    singular: "series",
    description: "Television and streaming series.",
    title: "title",
    columns: [
      text("title", "Title.", { searchable: true }),
      text("description", "One-line description.", { searchable: true }),
      text("format", "live action or animated."),
      text("creator", "Creators, comma-separated.", { searchable: true }),
      text("network", "Original network or streaming service."),
      text("first_aired", "Date the first episode aired, as an ISO 8601 date."),
      text("last_aired", "Date the last episode aired, as an ISO 8601 date."),
      integer("seasons", "Number of seasons."),
      integer("episodes", "Number of episodes."),
      text("imdb_url", "IMDb page."),
      ...PROVENANCE,
    ],
    reverse: [],
  },
  people: {
    name: "people",
    singular: "person",
    description: "Characters: people, droids and creatures with a name.",
    title: "name",
    columns: [
      text("name", "Name.", { searchable: true }),
      text("description", "One-line description.", { searchable: true }),
      text("gender", "male, female, non-binary, or none for droids without one."),
      text("birth_year", "Birth year relative to the Battle of Yavin, e.g. 19BBY."),
      real("height", "Height.", "cm"),
      real("mass", "Mass.", "kg"),
      text("hair_color", "Hair colour."),
      text("skin_color", "Skin colour."),
      text("eye_color", "Eye colour."),
      text("occupation", "Occupations, comma-separated.", { searchable: true }),
      text("affiliation", "Organisations the character belongs to, comma-separated.", { searchable: true }),
      text("performer", "Actors and voice actors, comma-separated.", { searchable: true }),
      { name: "homeworld_id", as: "homeworld", type: "integer", references: "planets", description: "Home planet." },
      ...PROVENANCE,
    ],
    reverse: [],
  },
  planets: {
    name: "planets",
    singular: "planet",
    description: "Planets and moons.",
    title: "name",
    columns: [
      text("name", "Name.", { searchable: true }),
      text("description", "One-line description.", { searchable: true }),
      text("body_type", "planet or moon."),
      text("grid_square", "Square on the standard galaxy map, e.g. R-16 for Tatooine."),
      text("climate", "Climates, comma-separated."),
      text("terrain", "Terrains, comma-separated."),
      text("gravity", "Gravity relative to one standard G."),
      real("surface_water", "Share of the surface covered by water.", "%"),
      real("rotation_period", "Length of a day.", "h"),
      real("orbital_period", "Length of a year.", "days"),
      real("diameter", "Diameter.", "km"),
      real("population", "Sentient inhabitants."),
      ...PROVENANCE,
    ],
    reverse: [
      { as: "residents", from: "people", column: "homeworld_id" },
      { as: "species", from: "species", column: "homeworld_id" },
    ],
  },
  species: {
    name: "species",
    singular: "species",
    description: "Species and kinds of beings.",
    title: "name",
    columns: [
      text("name", "Name.", { searchable: true }),
      text("description", "One-line description.", { searchable: true }),
      text("classification", "Biological classification, e.g. mammal."),
      text("designation", "sentient or non-sentient."),
      real("average_height", "Average height.", "cm"),
      real("average_lifespan", "Average lifespan.", "years"),
      text("skin_colors", "Common skin colours, comma-separated."),
      text("hair_colors", "Common hair colours, comma-separated."),
      text("eye_colors", "Common eye colours, comma-separated."),
      text("language", "Language commonly spoken."),
      { name: "homeworld_id", as: "homeworld", type: "integer", references: "planets", description: "Planet of origin." },
      ...PROVENANCE,
    ],
    reverse: [],
  },
  starships: {
    name: "starships",
    singular: "starship",
    description: "Spacecraft with a hyperdrive, and space stations.",
    title: "name",
    columns: [
      ...VESSEL_COLUMNS("starship_class"),
      real("hyperdrive_rating", "Hyperdrive class. Lower is faster."),
      real("MGLT", "Megalights per hour: sublight speed.", "MGLT"),
      ...PROVENANCE,
    ],
    reverse: [],
  },
  vehicles: {
    name: "vehicles",
    singular: "vehicle",
    description: "Craft without a hyperdrive: speeders, walkers, short-range fighters.",
    title: "name",
    columns: [...VESSEL_COLUMNS("vehicle_class"), ...PROVENANCE],
    reverse: [],
  },
};

const junction = (
  table: string,
  description: string,
  left: [ResourceName, string, string],
  right: [ResourceName, string, string],
): Junction => ({
  table,
  description,
  left: { resource: left[0], column: left[1], as: left[2] },
  right: { resource: right[0], column: right[1], as: right[2] },
});

/** `[resource, column in the junction table, name of the list on the *other* resource]`. */
export const JUNCTIONS: Junction[] = [
  junction("film_characters", "Characters appearing in a film.", ["films", "film_id", "films"], ["people", "person_id", "characters"]),
  junction("film_planets", "Planets a film visits.", ["films", "film_id", "films"], ["planets", "planet_id", "planets"]),
  junction("film_species", "Species seen in a film.", ["films", "film_id", "films"], ["species", "species_id", "species"]),
  junction("film_starships", "Starships seen in a film.", ["films", "film_id", "films"], ["starships", "starship_id", "starships"]),
  junction("film_vehicles", "Vehicles seen in a film.", ["films", "film_id", "films"], ["vehicles", "vehicle_id", "vehicles"]),
  junction("series_characters", "Characters appearing in a series.", ["series", "series_id", "series"], ["people", "person_id", "characters"]),
  junction("series_planets", "Planets a series visits.", ["series", "series_id", "series"], ["planets", "planet_id", "planets"]),
  junction("person_species", "The species a character belongs to.", ["people", "person_id", "people"], ["species", "species_id", "species"]),
  junction("starship_pilots", "Characters who have piloted a starship.", ["starships", "starship_id", "starships"], ["people", "person_id", "pilots"]),
  junction("vehicle_pilots", "Characters who have piloted a vehicle.", ["vehicles", "vehicle_id", "vehicles"], ["people", "person_id", "pilots"]),
];

/** A list of related rows as seen from one resource. */
export interface RelationView {
  /** Name of the list in the API, e.g. `characters`. */
  as: string;
  target: ResourceName;
  /** SQL that selects the target ids for the row id bound to `?`. */
  sql: string;
}

/** Every list of related rows a resource exposes: junctions from both ends, then reverse references. */
export function relationsOf(resource: ResourceName): RelationView[] {
  const views: RelationView[] = [];
  for (const j of JUNCTIONS) {
    // The list name lives on the far side: a film lists `characters`, a person lists `films`.
    if (j.left.resource === resource) {
      views.push({
        as: j.right.as,
        target: j.right.resource,
        sql: `SELECT ${j.right.column} AS id FROM ${j.table} WHERE ${j.left.column} = ?`,
      });
    }
    if (j.right.resource === resource) {
      views.push({
        as: j.left.as,
        target: j.left.resource,
        sql: `SELECT ${j.left.column} AS id FROM ${j.table} WHERE ${j.right.column} = ?`,
      });
    }
  }
  for (const r of RESOURCES[resource].reverse) {
    views.push({ as: r.as, target: r.from, sql: `SELECT id FROM ${r.from} WHERE ${r.column} = ?` });
  }
  return views;
}

export const isResourceName = (value: string): value is ResourceName =>
  (RESOURCE_NAMES as readonly string[]).includes(value);

/** The complete DDL of the SQLite file. */
export function toDDL(): string {
  const statements: string[] = [
    `CREATE TABLE meta (\n  key TEXT PRIMARY KEY,\n  value TEXT NOT NULL\n) WITHOUT ROWID;`,
  ];
  for (const name of RESOURCE_NAMES) {
    const resource = RESOURCES[name];
    const lines = ["  id INTEGER PRIMARY KEY"];
    for (const column of resource.columns) {
      const constraints = [
        column.name === resource.title || column.name === "sources" || column.name === "notability" ? " NOT NULL" : "",
        column.name === "notability" ? " DEFAULT 0" : "",
        column.name === "wikidata_id" ? " UNIQUE" : "",
        column.references ? ` REFERENCES ${column.references}(id)` : "",
      ].join("");
      lines.push(`  ${column.name} ${column.type.toUpperCase()}${constraints}`);
    }
    statements.push(`-- ${resource.description}\nCREATE TABLE ${name} (\n${lines.join(",\n")}\n);`);
    for (const column of resource.columns.filter(c => c.references)) {
      statements.push(`CREATE INDEX ${name}_${column.name} ON ${name}(${column.name});`);
    }
  }
  for (const j of JUNCTIONS) {
    statements.push(
      `-- ${j.description}\nCREATE TABLE ${j.table} (\n` +
        `  ${j.left.column} INTEGER NOT NULL REFERENCES ${j.left.resource}(id),\n` +
        `  ${j.right.column} INTEGER NOT NULL REFERENCES ${j.right.resource}(id),\n` +
        `  PRIMARY KEY (${j.left.column}, ${j.right.column})\n) WITHOUT ROWID;`,
      `CREATE INDEX ${j.table}_reverse ON ${j.table}(${j.right.column});`,
    );
  }
  return statements.join("\n\n") + "\n";
}
