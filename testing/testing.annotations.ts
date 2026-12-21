import { annotate, type AnnotationId } from "../dist";
import { z } from "zod";

const schema = z.object({
  id: z.string(),
  label: z.string().min(3).max(64),

  wmo: z.object({
    setup: z.enum(["fixed", "mobile", "ship"]),

    altitude: z.object({
      station: z.number().nullable(),
      barometer: z.number().nullable(),
    }),

    locations: z
      .object({
        latitude: z.number(),
        longitude: z.number(),
      })
      .nullable(),

    accuracy: z.enum(["excellent", "good", "fair", "poor"]).nullable(),

    identifiers: z.object({
      legacy: z
        .object({
          block: z.number(),
          number: z.number(),
        })
        .nullable(),

      wigos: z
        .object({
          series: z.number(),
          issuer: z.number(),
          number: z.number(),
          local: z.string(),
        })
        .nullable(),

      icao: z.null(),
    }),
  }),

  military: z
    .object({
      callsign: z.null(),
      meteo11: z.null(),
      milPosition: z.null(),
      convergence: z.null(),
    })
    .nullable(),
});

export type Station = z.infer<typeof schema>;

export const Station = annotate({
  meta: z.object({
    title: z.string(),
    description: z.string(),
    notes: z.array(z.string()).optional(),
    tags: z.array(z.string()).optional(),
  }),
  namespace: "station",
  schema,
  fallback: {
    tags: [],
    notes: [],
  },
});

type Identifier = AnnotationId<typeof Station>;

const TITLES: Record<Identifier, string> = {
  station: "Station",
  "station.id": "ID",
  "station.label": "Station Name",

  "station.wmo": "WMO Metadata",
  "station.wmo.setup": "Setup",
  "station.wmo.setup.fixed": "Fixed",
  "station.wmo.setup.mobile": "Mobile",
  "station.wmo.setup.ship": "Ship",
  "station.wmo.altitude": "Altitude",
  "station.wmo.altitude.station": "Station Altitude",
  "station.wmo.altitude.barometer": "Barometer Altitude",
  "station.wmo.locations": "Location",
  "station.wmo.locations.latitude": "Latitude",
  "station.wmo.locations.longitude": "Longitude",
  "station.wmo.accuracy": "Altitude Accuracy",
  "station.wmo.accuracy.excellent": "Excellent",
  "station.wmo.accuracy.good": "Good",
  "station.wmo.accuracy.fair": "Fair",
  "station.wmo.accuracy.poor": "Poor",
  "station.wmo.identifiers": "Identifiers",
  "station.wmo.identifiers.legacy": "Legacy Identifiers",
  "station.wmo.identifiers.legacy.block": "Block Number",
  "station.wmo.identifiers.legacy.number": "Station Number",
  "station.wmo.identifiers.wigos": "WIGOS Identifiers",
  "station.wmo.identifiers.wigos.series": "Identifier Series",
  "station.wmo.identifiers.wigos.issuer": "Issuer",
  "station.wmo.identifiers.wigos.number": "Issue Number",
  "station.wmo.identifiers.wigos.local": "Local Identifier",
  "station.wmo.identifiers.icao": "ICAO Identifier",

  "station.military": "Military Metadata",
  "station.military.callsign": "Call Sign",
  "station.military.meteo11": "METEO-11 Station Number",
  "station.military.milPosition": "Military Position",
  "station.military.convergence": "UTM Coordinates",
};

const DESCRIPTIONS: Record<Identifier, string> = {
  station:
    "A station, with its name, its WMO details and, for military use, its military details.",

  "station.id": "Unique identifier of the station.",

  "station.label":
    'Name of the station, for example "Cape Town International SAWS". It must be between 3 and 64 characters long.',

  "station.wmo":
    "The World Meteorological Organization (WMO) related details of the station, including its location and identifiers.",

  "station.wmo.setup": "Whether the station is fixed, mobile or on a ship.",
  "station.wmo.setup.fixed": "The station stays in one place.",
  "station.wmo.setup.mobile": "The station can be moved from place to place.",
  "station.wmo.setup.ship": "The station is on a ship.",

  "station.wmo.altitude":
    "The altitude of the station and of its barometer, in metres above MSL (Mean Sea Level).",

  "station.wmo.altitude.station":
    "Altitude of the station, in metres above MSL (Mean Sea Level). It is required for all WMO message formats.",

  "station.wmo.altitude.barometer":
    "How high the barometer itself is, in metres above MSL (Mean Sea Level). If it is not set, it is the same as the launch site.",

  "station.wmo.locations":
    "The geographical location of the station, as a latitude and longitude.",

  "station.wmo.locations.latitude":
    "Latitude of the station in decimal degrees, from -90 (south) to 90 (north).",

  "station.wmo.locations.longitude":
    "Longitude of the station in decimal degrees, from -180 (west) to 180 (east).",

  "station.wmo.accuracy":
    "How accurate the altitude of the station is, as per the BUFR specification.",
  "station.wmo.accuracy.excellent": "< 3m",
  "station.wmo.accuracy.good": "3m - 10m",
  "station.wmo.accuracy.fair": "10m - 20m",
  "station.wmo.accuracy.poor": "> 20m",

  "station.wmo.identifiers":
    "The identifiers assigned to the station, including its legacy and WIGOS identifiers.",

  "station.wmo.identifiers.legacy":
    "The legacy identifiers assigned to the station by the WMO, for example `42681`.",

  "station.wmo.identifiers.legacy.block":
    "The two-digit WMO block number, for example `42` in `42681`.",

  "station.wmo.identifiers.legacy.number":
    "The three-digit station number within the block, for example `681` in `42681`.",

  "station.wmo.identifiers.wigos":
    "The WIGOS identifiers assigned to the station, for example `0-20000-0-68816`.",

  "station.wmo.identifiers.wigos.series":
    "The WIGOS identifier series, for example the first `0` in `0-20000-0-68816`.",

  "station.wmo.identifiers.wigos.issuer":
    "The issuer of the identifier, for example `20000` in `0-20000-0-68816`.",

  "station.wmo.identifiers.wigos.number":
    "The issue number, for example the second `0` in `0-20000-0-68816`.",

  "station.wmo.identifiers.wigos.local":
    "The local identifier, which can be alphanumeric, for example `68816` in `0-20000-0-68816`.",

  "station.wmo.identifiers.icao":
    'The four-letter ICAO code that uniquely identifies an airport or meteorological station, for example "FACT" for Cape Town International Airport in South Africa.',

  "station.military":
    "The military details of the station, including its call sign, METEO-11 station number, military position and UTM coordinates.",

  "station.military.callsign": "Call sign of the mobile military unit.",

  "station.military.meteo11": "Station number used in METEO-11 messages.",

  "station.military.milPosition": "Military position of the station.",

  "station.military.convergence":
    "UTM coordinates of the station, for example `34H 260290E 6238831N` (WGS84) for Table Mountain. Use either these or a latitude and longitude, not both.",
};

const NOTES: Partial<Record<Identifier, string[]>> = {
  "station.id": [
    'The server identifies stations by a numeric `uid`, so a station can only be sent to the server when this is a whole number written as a string, for example `"1024"`.',
  ],

  "station.wmo.setup": [
    "Hidden from the user and always forced to `fixed` for now.",
  ],

  "station.wmo.altitude.barometer": [
    "`null` means it is the same as the launch site. Otherwise it is the altitude of the actual physical barometer.",
  ],

  "station.wmo.accuracy": [
    "Unsure how to communicate this and guide a user to determine it. Which value to enter is left fully to the user's own discretion for now.",
  ],

  "station.wmo.identifiers.icao": [
    "Primarily used for aviation-related purposes, so it is forced to `null` until a clear use case for ICAO identifiers is established.",
  ],

  "station.military.callsign": [
    "Always `null` until Lorenz supports military use.",
  ],

  "station.military.meteo11": [
    "Always `null` until Lorenz supports military use.",
  ],

  "station.military.milPosition": [
    "Always `null` until Lorenz supports military use.",
  ],

  "station.military.convergence": [
    "Almost exclusively used by the military, so always `null` for now.",
    "The server stores `convergenceAngle` as a separate value, but it is redundant since it can be derived from the UTM coordinates themselves.",
  ],
};

const TAGS: Partial<Record<Identifier, string[]>> = {};

Station.defineMeta({
  title: TITLES,
  description: DESCRIPTIONS,
  notes: NOTES,
  tags: TAGS,
});
