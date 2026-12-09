import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** tailwind-merge must know the custom type scale, or `text-lead` would be mistaken for a colour. */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["display", "title", "lead", "body", "small", "micro", "kpi"] }],
      shadow: [{ shadow: ["card", "raised"] }],
      rounded: [{ rounded: ["card", "input"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
