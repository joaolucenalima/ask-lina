import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Teach tailwind-merge the Lina utility names so `text-caption` is not mistaken for a text
// colour (which would drop `text-on-primary`) and `rounded-small`/`shadow-float` merge correctly.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ["small", "medium", "large", "bubble"],
      shadow: ["bubble", "float", "dialog"],
      text: ["caption", "small", "body", "heading", "display"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
