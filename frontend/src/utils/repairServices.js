// Repair service list, grouped for clear presentation. Keys, categories,
// labels, and descriptions must stay in sync with REPAIR_SERVICES in
// backend/src/controllers/repairController.js (the backend validates
// estimate service keys against that list). Existing keys from the first
// list (lcd, battery, buttons, keyboard, phone_parts, laptop_parts,
// computer_parts, pc_build, software, checkup) are kept, only relabeled
// device-specific, so saved estimate rates keep working.
export const REPAIR_SERVICE_CATEGORIES = [
  { key: "phone", label: "Phone Services", description: "Replacement parts for phones. Send your phone model and the problem so the right part can be checked." },
  { key: "laptop", label: "Laptop Services", description: "Replacement parts and upgrades for laptops, checked against your exact model." },
  { key: "computer", label: "Computer Services", description: "Desktop computer parts, upgrades, custom builds, cleaning, and check-up." },
  { key: "software", label: "Software Services", description: "Windows/OS, drivers, software, cleanup, data, and account help for your own device." }
];

export const FALLBACK_REPAIR_SERVICES = [
  // Phone Services
  { key: "lcd", category: "phone", label: "Phone LCD / screen replacement", description: "Cracked, black, flickering, or unresponsive phone screen." },
  { key: "battery", category: "phone", label: "Phone battery replacement", description: "Swollen, fast-draining, or dead phone battery." },
  { key: "phone_charging_port", category: "phone", label: "Phone charging port replacement", description: "Phone does not charge, charges only at an angle, or has a loose charging port." },
  { key: "buttons", category: "phone", label: "Phone power / volume buttons", description: "Power or volume buttons that are stuck, loose, or not responding." },
  { key: "phone_speaker_earpiece", category: "phone", label: "Phone speaker / earpiece replacement", description: "No sound, weak sound, or distorted sound during calls or media playback." },
  { key: "phone_camera", category: "phone", label: "Phone camera replacement", description: "Blurry, black, shaking, or non-working front or rear camera." },
  { key: "phone_back_cover", category: "phone", label: "Phone back cover replacement", description: "Cracked or damaged phone back cover." },
  { key: "phone_parts", category: "phone", label: "Any other phone part replacement", description: "Any other replaceable phone part. Tell us the model and the problem." },
  // Laptop Services
  { key: "laptop_lcd", category: "laptop", label: "Laptop LCD / screen replacement", description: "Cracked, black, flickering, or unresponsive laptop screen." },
  { key: "laptop_battery", category: "laptop", label: "Laptop battery replacement", description: "Swollen, fast-draining, or dead laptop battery." },
  { key: "keyboard", category: "laptop", label: "Laptop keyboard replacement", description: "Dead keys, stuck keys, or a full laptop keyboard replacement." },
  { key: "laptop_storage", category: "laptop", label: "Laptop SSD / HDD upgrade or replacement", description: "Replace a failing drive, or upgrade your laptop storage." },
  { key: "laptop_ram", category: "laptop", label: "Laptop RAM upgrade", description: "Add or replace laptop RAM. Compatibility is checked for your model first." },
  { key: "laptop_charging", category: "laptop", label: "Laptop charger / charging port", description: "Laptop does not charge, or the charger or charging port is damaged." },
  { key: "laptop_fan_cleaning", category: "laptop", label: "Laptop fan cleaning / thermal paste", description: "Fan cleaning and thermal paste replacement for a noisy or overheating laptop." },
  { key: "laptop_parts", category: "laptop", label: "Any other laptop part replacement", description: "Any other replaceable laptop part. Tell us the model and the problem." },
  // Computer Services
  { key: "computer_parts", category: "computer", label: "Any desktop computer part replacement", description: "Replacement or service for any part of a desktop computer." },
  { key: "pc_build", category: "computer", label: "Custom PC build, part by part", description: "A desktop computer built part by part around the parts you choose." },
  { key: "pc_upgrade", category: "computer", label: "PC upgrade (RAM / SSD / GPU / PSU)", description: "Upgrade your desktop computer RAM, SSD, GPU, or PSU." },
  { key: "pc_cleaning", category: "computer", label: "PC cleaning / maintenance", description: "Dust cleaning and basic maintenance for a desktop computer." },
  { key: "checkup", category: "computer", label: "Computer troubleshooting / check-up", description: "Not sure what is wrong? The computer is checked first and the price is confirmed before repair." },
  // Software Services
  { key: "software", category: "software", label: "Windows / OS installation", description: "Windows or operating system installation, including reformat and basic setup when needed." },
  { key: "drivers_software", category: "software", label: "Drivers / software installation", description: "Driver installation and software setup for your device." },
  { key: "virus_removal", category: "software", label: "Virus removal / cleanup", description: "Virus and unwanted-software removal and cleanup." },
  { key: "data_backup_transfer", category: "software", label: "Data backup / transfer", description: "Back up or transfer your files before repair, or to another device or drive." },
  { key: "password_account_help", category: "software", label: "Password / account help (your own device)", description: "Help with password or account access for a device you own." },
  { key: "software_troubleshooting", category: "software", label: "Software troubleshooting", description: "Help finding and fixing software problems and errors." }
];

export const REPAIR_SCOPE_NOTE =
  "Phone parts, laptop parts and upgrades, desktop computer parts and custom PC builds, plus Windows/OS and software services.";

const CATEGORY_BY_KEY = Object.fromEntries(
  FALLBACK_REPAIR_SERVICES.map((service) => [service.key, service.category])
);

// Group any service list (backend payload or fallback) into the four
// categories, in category order. Services from an older backend payload
// have no category field, so fall back to the key map; anything unknown
// lands in a trailing "Other Services" group instead of disappearing.
export function groupRepairServices(services = []) {
  const groups = REPAIR_SERVICE_CATEGORIES.map((category) => ({ ...category, services: [] }));
  const byKey = Object.fromEntries(groups.map((group) => [group.key, group]));
  for (const service of services) {
    const categoryKey = service.category || CATEGORY_BY_KEY[service.key];
    if (byKey[categoryKey]) {
      byKey[categoryKey].services.push(service);
    } else {
      let other = byKey.other;
      if (!other) {
        other = { key: "other", label: "Other Services", description: "", services: [] };
        byKey.other = other;
        groups.push(other);
      }
      other.services.push(service);
    }
  }
  return groups.filter((group) => group.services.length);
}

export function repairServiceCategoryLabel(serviceOrKey, services = []) {
  const service =
    typeof serviceOrKey === "string"
      ? services.find((item) => item.key === serviceOrKey) ||
        FALLBACK_REPAIR_SERVICES.find((item) => item.key === serviceOrKey)
      : serviceOrKey;
  const categoryKey = service?.category || CATEGORY_BY_KEY[service?.key];
  return REPAIR_SERVICE_CATEGORIES.find((category) => category.key === categoryKey)?.label || "";
}
