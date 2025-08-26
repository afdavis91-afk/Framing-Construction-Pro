export interface TaskPrompt {
  text: string;
  schema: object;
}

export function promptForHeaderSchedule(sheetId: string): TaskPrompt {
  const schema = {
    type: "object",
    properties: {
      sheet: { type: "string" },
      scheduleTitle: { type: "string" },
      headers: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            size: { type: "string" },   // e.g., "(2) 2x10 DF-L"
            ply: { type: "number" },
            notes: { type: "string" }
          },
          required: ["id", "size"]
        }
      },
      confidence: { type: "number" }
    },
    required: ["sheet", "headers", "confidence"],
    additionalProperties: false
  };

  const text = [
    `Task: Extract the HEADER/BEAM schedule table from sheet ${sheetId}.`,
    `Return JSON that conforms exactly to the provided schema.`,
    `If the image is not a header schedule, return headers: [] and confidence <= 0.4 and include a reason in notes.`,
    `Use the model's own reading of the image; do not rely on external context.`,
    `Extract all visible header/beam entries with their marks, sizes, and specifications.`
  ].join("\n");

  return { text, schema };
}

export function promptForWallLegend(sheetId: string): TaskPrompt {
  const schema = {
    type: "object",
    properties: {
      sheet: { type: "string" },
      legend: {
        type: "array",
        items: {
          type: "object",
          properties: {
            tag: { type: "string" },
            stud: { type: "string" },         // "2x6"
            spacing_in: { type: "number" },   // 16
            sheathing: { type: "string" },    // "7/16\" OSB"
            gyp: { type: "string" },
            plate_ht_ft: { type: "number" },
            notes: { type: "string" }
          },
          required: ["tag", "stud"]
        }
      },
      confidence: { type: "number" }
    },
    required: ["sheet", "legend", "confidence"],
    additionalProperties: false
  };

  const text = [
    `Task: Extract the WALL TYPE LEGEND entries from sheet ${sheetId}.`,
    `Normalize fields as in the schema. If spacing appears as "16\" o.c.", set spacing_in = 16.`,
    `If values are not present, omit them or leave empty string; do not invent.`,
    `Focus on structural wall types with stud sizes, spacing, and sheathing information.`
  ].join("\n");

  return { text, schema };
}

export function promptForDoorWindowSchedule(sheetId: string): TaskPrompt {
  const schema = {
    type: "object",
    properties: {
      sheet: { type: "string" },
      scheduleTitle: { type: "string" },
      openings: {
        type: "array",
        items: {
          type: "object",
          properties: {
            mark: { type: "string" },
            type: { type: "string" },         // "Door" or "Window"
            size: { type: "string" },         // "3-0 x 6-8"
            material: { type: "string" },
            frame: { type: "string" },
            hardware: { type: "string" },
            notes: { type: "string" }
          },
          required: ["mark", "type", "size"]
        }
      },
      confidence: { type: "number" }
    },
    required: ["sheet", "openings", "confidence"],
    additionalProperties: false
  };

  const text = [
    `Task: Extract the DOOR/WINDOW schedule table from sheet ${sheetId}.`,
    `Return JSON that conforms exactly to the provided schema.`,
    `If the image is not a door/window schedule, return openings: [] and confidence <= 0.4.`,
    `Extract all visible door and window entries with their marks, types, sizes, and specifications.`
  ].join("\n");

  return { text, schema };
}

export function promptForCalloutNote(sheetId: string): TaskPrompt {
  const schema = {
    type: "object",
    properties: {
      sheet: { type: "string" },
      callout: { type: "string" },
      target: {
        type: "object",
        properties: {
          detail: { type: "string" },
          sheet: { type: "string" }
        }
      },
      notes: { type: "string" },
      connectors: {
        type: "array",
        items: { type: "string" }
      },
      nailing: {
        type: "object",
        properties: {
          edge_in: { type: "number" },
          field_in: { type: "number" }
        }
      },
      confidence: { type: "number" }
    },
    required: ["sheet", "callout", "confidence"],
    additionalProperties: false
  };

  const text = [
    `Task: Extract the CALLOUT NOTE information from sheet ${sheetId}.`,
    `Look for construction details, notes, or callouts that reference other sheets or details.`,
    `Extract any connector specifications, nailing patterns, or construction notes.`,
    `If no callout information is found, return minimal data with confidence <= 0.4.`
  ].join("\n");

  return { text, schema };
}

export function promptForPlanTile(sheetId: string, focusArea: string): TaskPrompt {
  const schema = {
    type: "object",
    properties: {
      sheet: { type: "string" },
      focusArea: { type: "string" },
      elements: {
        type: "array",
        items: {
          type: "object",
          properties: {
            type: { type: "string" },         // "wall", "opening", "dimension", "symbol"
            location: { type: "string" },     // relative position description
            size: { type: "string" },         // dimensions if visible
            notes: { type: "string" }
          },
          required: ["type", "location"]
        }
      },
      confidence: { type: "number" }
    },
    required: ["sheet", "focusArea", "elements", "confidence"],
    additionalProperties: false
  };

  const text = [
    `Task: Analyze the PLAN TILE from sheet ${sheetId}, focusing on ${focusArea}.`,
    `Identify structural elements, openings, dimensions, and construction symbols.`,
    `Extract quantitative information where possible (lengths, counts, spacing).`,
    `Focus on elements relevant to framing and construction.`
  ].join("\n");

  return { text, schema };
}
