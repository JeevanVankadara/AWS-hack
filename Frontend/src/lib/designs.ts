export type DesignId = "marigold" | "ivory" | "peacock" | "monsoon";

export interface Design {
  id: DesignId;
  name: string;
  tagline: string;
  description: string;
  fonts: string;
  swatches: [string, string, string, string];
}

export const DESIGNS: Design[] = [
  {
    id: "marigold",
    name: "Marigold",
    tagline: "Warm and festive",
    description:
      "Deep maroon and marigold gold on warm cream, with soft rounded cards. Feels like a wedding invitation.",
    fonts: "Fraunces + DM Sans",
    swatches: ["#7a1f2b", "#e9a93a", "#fbf5e9", "#3b1d18"],
  },
  {
    id: "ivory",
    name: "Ivory Press",
    tagline: "Editorial and minimal",
    description:
      "Ink on ivory with fine rules, square corners and a tall serif. Calm, like a printed programme.",
    fonts: "Cormorant Garamond + Instrument Sans",
    swatches: ["#1f1d1a", "#a8623a", "#f6f3ec", "#d9d3c5"],
  },
  {
    id: "peacock",
    name: "Peacock Night",
    tagline: "Dark and luxurious",
    description:
      "Deep peacock teal with antique gold accents and a soft glow. Made for evening receptions.",
    fonts: "Playfair Display + Manrope",
    swatches: ["#0f2b30", "#d9b25f", "#1b3d43", "#f3ead7"],
  },
  {
    id: "monsoon",
    name: "Monsoon",
    tagline: "Modern and crisp",
    description:
      "Clean white, indigo and fresh mint with large rounded shapes. A modern planning tool.",
    fonts: "Space Grotesk + Plus Jakarta Sans",
    swatches: ["#4b3fd6", "#3fcf9a", "#f7f8fc", "#1c2140"],
  },
];

export const DEFAULT_DESIGN: DesignId = "marigold";
export const DESIGN_STORAGE_KEY = "mandap-design";

export function isDesignId(v: unknown): v is DesignId {
  return typeof v === "string" && DESIGNS.some((d) => d.id === v);
}
