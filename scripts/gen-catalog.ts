// Writes the connector catalogue used by the Sources page (keeps worker-only libraries out of the browser bundle).
import { writeFileSync, mkdirSync } from "node:fs";
import { connectorCatalog } from "../worker/sources";
mkdirSync("src/generated", { recursive: true });
writeFileSync("src/generated/connectors.json", JSON.stringify(connectorCatalog(), null, 2) + "\n");
console.log("wrote src/generated/connectors.json");
