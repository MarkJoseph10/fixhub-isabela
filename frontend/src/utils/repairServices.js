// Fallback repair service list, used only until /repairs/options loads.
// Keys and labels must stay in sync with REPAIR_SERVICES in
// backend/src/controllers/repairController.js (the backend validates
// estimate service keys against that list).
export const FALLBACK_REPAIR_SERVICES = [
  { key: "computer_parts", label: "Computer parts replacement / service", description: "Replacement or service for any part of a desktop computer." },
  { key: "software", label: "OS installation and software", description: "Operating system installation, reformat, drivers, and software troubleshooting." },
  { key: "pc_build", label: "Custom PC build, part by part", description: "A computer built part by part around the parts you choose." },
  { key: "phone_parts", label: "Phone parts replacement", description: "Any type of replacement part for phones, including LCD, battery, and buttons." },
  { key: "laptop_parts", label: "Laptop parts replacement", description: "Any type of replacement part for laptops, including LCD, battery, buttons, and keyboard." },
  { key: "lcd", label: "LCD / screen replacement", description: "Cracked, black, flickering, or unresponsive phone and laptop screens." },
  { key: "battery", label: "Battery replacement", description: "Swollen, fast-draining, or dead batteries for phones and laptops." },
  { key: "buttons", label: "Buttons and small parts", description: "Power/volume buttons, charging port area parts, and other replaceable small parts." },
  { key: "keyboard", label: "Laptop keyboard replacement", description: "Dead keys, stuck keys, or a full keyboard replacement." },
  { key: "checkup", label: "Check-up / diagnosis", description: "Not sure what is broken? The unit is checked first and the price is confirmed before repair." }
];

export const REPAIR_SCOPE_NOTE =
  "Any type of replacement for phones and laptops, any computer part, OS installation and software, and custom PC builds part by part.";
