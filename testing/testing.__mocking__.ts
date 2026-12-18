import { faker } from "@faker-js/faker";
import { config } from "../dist/mock";
import { Station } from "./testing.annotations";

export const testing = config(Station).defineMock({
  id: "other",
  mock: () => ({
    // a label is at most 64 characters, and a sentence can be longer
    label: faker.lorem.sentence().slice(0, 64),
  }),
});
