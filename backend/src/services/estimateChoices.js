// Estimate choice catalog (Jan 1, 2027): customers pick device ->
// service -> issue instead of typing. issueKey is the stable match key;
// keywords keep legacy free-text/keyword rates matching the same pick.
// Mirrored in frontend/src/utils/estimateChoices.js (parity-tested).
// No prices here: rates are admin-entered only.

export const ESTIMATE_CHOICES = {
  "devices": [
    {
      "key": "phone",
      "label": "Phone",
      "hint": "Android or iPhone"
    },
    {
      "key": "laptop",
      "label": "Laptop",
      "hint": "Notebook / netbook"
    },
    {
      "key": "computer",
      "label": "Desktop computer",
      "hint": "PC tower / custom build"
    },
    {
      "key": "tablet",
      "label": "Tablet",
      "hint": "iPad or Android tablet"
    },
    {
      "key": "not_sure",
      "label": "Not sure",
      "hint": "Show me all services"
    }
  ],
  "otherIssue": {
    "key": "other_not_sure",
    "label": "Other / not sure",
    "keywords": "other not sure"
  },
  "issuesByService": {
    "lcd": [
      {
        "key": "cracked_screen",
        "label": "Cracked / broken screen",
        "keywords": "cracked broken basag"
      },
      {
        "key": "black_screen",
        "label": "Black screen, no display",
        "keywords": "black no display blank"
      },
      {
        "key": "lines_flicker",
        "label": "Lines, flickering, or wrong colors",
        "keywords": "lines flicker flickering discoloration"
      },
      {
        "key": "touch_not_working",
        "label": "Touch not working",
        "keywords": "touch unresponsive"
      },
      {
        "key": "ghost_touch",
        "label": "Ghost touch (moves on its own)",
        "keywords": "ghost touch"
      },
      {
        "key": "water_damage",
        "label": "Water damage",
        "keywords": "water wet nabasa"
      }
    ],
    "battery": [
      {
        "key": "bloated",
        "label": "Bloated / swollen battery",
        "keywords": "bloated swollen lobo"
      },
      {
        "key": "fast_drain",
        "label": "Battery drains fast",
        "keywords": "drain fast draining mabilis malowbat"
      },
      {
        "key": "not_charging",
        "label": "Not charging",
        "keywords": "not charging no charge"
      },
      {
        "key": "dead_battery",
        "label": "Dead battery / won't turn on",
        "keywords": "dead wont turn on no power"
      },
      {
        "key": "overheating",
        "label": "Heats up while charging or in use",
        "keywords": "overheat heating mainit"
      }
    ],
    "phone_charging_port": [
      {
        "key": "not_charging",
        "label": "Not charging",
        "keywords": "not charging no charge"
      },
      {
        "key": "loose_port",
        "label": "Loose port / charges only at an angle",
        "keywords": "loose angle wiggle"
      },
      {
        "key": "slow_charging",
        "label": "Charging very slowly",
        "keywords": "slow charging"
      },
      {
        "key": "damaged_port",
        "label": "Bent or broken charging port",
        "keywords": "bent broken damaged port"
      },
      {
        "key": "water_damage",
        "label": "Water damage",
        "keywords": "water wet nabasa"
      }
    ],
    "buttons": [
      {
        "key": "power_not_working",
        "label": "Power button not working",
        "keywords": "power button"
      },
      {
        "key": "volume_not_working",
        "label": "Volume buttons not working",
        "keywords": "volume button"
      },
      {
        "key": "stuck_button",
        "label": "Button stuck / hard to press",
        "keywords": "stuck hard press"
      },
      {
        "key": "loose_missing",
        "label": "Loose or missing button",
        "keywords": "loose missing"
      }
    ],
    "phone_speaker_earpiece": [
      {
        "key": "no_sound",
        "label": "No sound at all",
        "keywords": "no sound speaker"
      },
      {
        "key": "weak_sound",
        "label": "Weak / very low sound",
        "keywords": "weak low sound mahina"
      },
      {
        "key": "distorted_sound",
        "label": "Crackling or distorted sound",
        "keywords": "crackling distorted basag tunog"
      },
      {
        "key": "earpiece_no_sound",
        "label": "Can't hear calls (earpiece)",
        "keywords": "earpiece call speaker"
      }
    ],
    "phone_camera": [
      {
        "key": "blurry",
        "label": "Blurry photos",
        "keywords": "blurry malabo"
      },
      {
        "key": "black_camera",
        "label": "Black camera / no image",
        "keywords": "black camera"
      },
      {
        "key": "shaking_focus",
        "label": "Shaking or won't focus",
        "keywords": "shaking focus"
      },
      {
        "key": "cracked_lens",
        "label": "Cracked camera lens",
        "keywords": "cracked lens"
      },
      {
        "key": "camera_not_opening",
        "label": "Camera app won't open",
        "keywords": "camera app error wont open"
      }
    ],
    "phone_back_cover": [
      {
        "key": "cracked_back",
        "label": "Cracked back cover",
        "keywords": "cracked back cover"
      },
      {
        "key": "loose_back",
        "label": "Lifting / loose back cover",
        "keywords": "lifting loose back"
      },
      {
        "key": "damaged_back",
        "label": "Scratched or damaged back cover",
        "keywords": "scratched damaged back"
      }
    ],
    "phone_parts": [
      {
        "key": "microphone",
        "label": "Microphone not working",
        "keywords": "microphone mic"
      },
      {
        "key": "sim_not_detected",
        "label": "SIM tray / SIM not detected",
        "keywords": "sim tray not detected"
      },
      {
        "key": "fingerprint",
        "label": "Fingerprint sensor not working",
        "keywords": "fingerprint sensor"
      },
      {
        "key": "vibrator",
        "label": "Vibrator not working",
        "keywords": "vibrator vibration"
      },
      {
        "key": "weak_signal",
        "label": "Weak signal / antenna",
        "keywords": "signal antenna"
      },
      {
        "key": "other_part",
        "label": "Another phone part",
        "keywords": "other part"
      }
    ],
    "laptop_lcd": [
      {
        "key": "cracked_screen",
        "label": "Cracked / broken screen",
        "keywords": "cracked broken basag"
      },
      {
        "key": "black_screen",
        "label": "Black screen, no display",
        "keywords": "black no display blank"
      },
      {
        "key": "lines_flicker",
        "label": "Lines or flickering screen",
        "keywords": "lines flicker flickering"
      },
      {
        "key": "dim_screen",
        "label": "Very dim screen / backlight problem",
        "keywords": "dim backlight madilim"
      },
      {
        "key": "hinge_damage",
        "label": "Hinge or screen frame damage",
        "keywords": "hinge frame"
      },
      {
        "key": "water_damage",
        "label": "Water / liquid damage",
        "keywords": "water liquid spill"
      }
    ],
    "laptop_battery": [
      {
        "key": "bloated",
        "label": "Bloated / swollen battery",
        "keywords": "bloated swollen lobo"
      },
      {
        "key": "fast_drain",
        "label": "Battery drains fast",
        "keywords": "drain fast draining"
      },
      {
        "key": "not_charging",
        "label": "Not charging",
        "keywords": "not charging no charge"
      },
      {
        "key": "plugged_only",
        "label": "Only works when plugged in",
        "keywords": "plugged only unplug dies"
      },
      {
        "key": "dead_battery",
        "label": "Dead battery",
        "keywords": "dead battery"
      }
    ],
    "keyboard": [
      {
        "key": "dead_keys",
        "label": "Some keys not working",
        "keywords": "dead keys not working"
      },
      {
        "key": "stuck_keys",
        "label": "Stuck keys",
        "keywords": "stuck keys"
      },
      {
        "key": "liquid_spill",
        "label": "Liquid spilled on keyboard",
        "keywords": "liquid spill water"
      },
      {
        "key": "missing_keys",
        "label": "Missing / broken keycaps",
        "keywords": "missing keycaps broken keys"
      },
      {
        "key": "whole_keyboard",
        "label": "Replace the whole keyboard",
        "keywords": "whole keyboard replace"
      }
    ],
    "laptop_storage": [
      {
        "key": "upgrade_ssd",
        "label": "Upgrade to SSD (make it faster)",
        "keywords": "ssd upgrade faster"
      },
      {
        "key": "bigger_storage",
        "label": "Bigger storage",
        "keywords": "bigger storage capacity"
      },
      {
        "key": "failing_drive",
        "label": "Drive failing / errors / clicking",
        "keywords": "failing errors clicking bad sector"
      },
      {
        "key": "drive_not_detected",
        "label": "Drive not detected",
        "keywords": "not detected no boot device"
      },
      {
        "key": "replace_drive",
        "label": "Replace the drive",
        "keywords": "replace drive hdd"
      }
    ],
    "laptop_ram": [
      {
        "key": "add_ram",
        "label": "Add more RAM",
        "keywords": "add ram upgrade memory"
      },
      {
        "key": "replace_ram",
        "label": "Replace faulty RAM",
        "keywords": "faulty ram blue screen memory"
      },
      {
        "key": "compatibility_check",
        "label": "Not sure if my laptop can upgrade",
        "keywords": "compatible compatibility check"
      }
    ],
    "laptop_charging": [
      {
        "key": "not_charging",
        "label": "Not charging",
        "keywords": "not charging no charge"
      },
      {
        "key": "charger_damaged",
        "label": "Charger / adapter damaged",
        "keywords": "charger adapter damaged"
      },
      {
        "key": "loose_port",
        "label": "Loose charging port",
        "keywords": "loose port wiggle"
      },
      {
        "key": "percent_not_rising",
        "label": "Plugged in but battery % not rising",
        "keywords": "percent not rising plugged"
      },
      {
        "key": "no_power",
        "label": "No power at all",
        "keywords": "no power dead"
      }
    ],
    "laptop_fan_cleaning": [
      {
        "key": "overheating",
        "label": "Overheating / shutting down from heat",
        "keywords": "overheat heating shutdown mainit"
      },
      {
        "key": "noisy_fan",
        "label": "Noisy fan",
        "keywords": "noisy fan ingay"
      },
      {
        "key": "fan_not_spinning",
        "label": "Fan not spinning",
        "keywords": "fan not spinning"
      },
      {
        "key": "thermal_paste",
        "label": "Thermal paste replacement",
        "keywords": "thermal paste"
      },
      {
        "key": "general_cleaning",
        "label": "General cleaning",
        "keywords": "cleaning dust linis"
      }
    ],
    "laptop_parts": [
      {
        "key": "wifi_card",
        "label": "Wi-Fi card / no Wi-Fi",
        "keywords": "wifi card no wifi"
      },
      {
        "key": "speaker",
        "label": "Speaker problem",
        "keywords": "speaker sound"
      },
      {
        "key": "webcam",
        "label": "Webcam not working",
        "keywords": "webcam camera"
      },
      {
        "key": "touchpad",
        "label": "Touchpad not working",
        "keywords": "touchpad"
      },
      {
        "key": "hinge",
        "label": "Hinge problem",
        "keywords": "hinge"
      },
      {
        "key": "other_part",
        "label": "Another laptop part",
        "keywords": "other part"
      }
    ],
    "computer_parts": [
      {
        "key": "psu",
        "label": "Power supply (PSU)",
        "keywords": "psu power supply"
      },
      {
        "key": "gpu",
        "label": "Graphics card (GPU)",
        "keywords": "gpu graphics card video card"
      },
      {
        "key": "ram",
        "label": "RAM / memory",
        "keywords": "ram memory"
      },
      {
        "key": "storage",
        "label": "SSD / HDD storage",
        "keywords": "ssd hdd storage drive"
      },
      {
        "key": "motherboard",
        "label": "Motherboard",
        "keywords": "motherboard board"
      },
      {
        "key": "case_fans",
        "label": "Case / fans",
        "keywords": "case fans"
      },
      {
        "key": "other_part",
        "label": "Another computer part",
        "keywords": "other part"
      }
    ],
    "pc_build": [
      {
        "key": "gaming",
        "label": "For gaming",
        "keywords": "gaming games"
      },
      {
        "key": "office_school",
        "label": "For office / school",
        "keywords": "office school work"
      },
      {
        "key": "editing",
        "label": "For video editing / content",
        "keywords": "editing content render"
      },
      {
        "key": "budget_build",
        "label": "Budget build",
        "keywords": "budget mura"
      },
      {
        "key": "have_parts",
        "label": "I already have some parts",
        "keywords": "have parts own parts"
      },
      {
        "key": "full_set",
        "label": "Full set (with monitor / peripherals)",
        "keywords": "full set monitor peripherals"
      }
    ],
    "pc_upgrade": [
      {
        "key": "ram",
        "label": "RAM upgrade",
        "keywords": "ram memory"
      },
      {
        "key": "ssd",
        "label": "SSD upgrade",
        "keywords": "ssd storage"
      },
      {
        "key": "gpu",
        "label": "GPU upgrade",
        "keywords": "gpu graphics card"
      },
      {
        "key": "psu",
        "label": "PSU upgrade",
        "keywords": "psu power supply"
      },
      {
        "key": "slow_not_sure",
        "label": "PC is slow, not sure what to upgrade",
        "keywords": "slow not sure mabagal"
      }
    ],
    "pc_cleaning": [
      {
        "key": "dust_cleaning",
        "label": "Dust cleaning",
        "keywords": "dust cleaning linis"
      },
      {
        "key": "overheating",
        "label": "Overheating",
        "keywords": "overheat heating mainit"
      },
      {
        "key": "noisy",
        "label": "Noisy fans",
        "keywords": "noisy fan ingay"
      },
      {
        "key": "thermal_paste",
        "label": "Thermal paste replacement",
        "keywords": "thermal paste"
      },
      {
        "key": "cable_management",
        "label": "Cable management",
        "keywords": "cable management"
      }
    ],
    "checkup": [
      {
        "key": "no_power",
        "label": "No power",
        "keywords": "no power dead"
      },
      {
        "key": "no_display",
        "label": "Turns on but no display",
        "keywords": "no display black screen"
      },
      {
        "key": "random_shutdown",
        "label": "Random shutdown / restart",
        "keywords": "shutdown restart namamatay"
      },
      {
        "key": "slow",
        "label": "Very slow",
        "keywords": "slow mabagal lag"
      },
      {
        "key": "blue_screen",
        "label": "Blue screen errors",
        "keywords": "blue screen bsod"
      },
      {
        "key": "beeping",
        "label": "Beeping / error lights",
        "keywords": "beeping beep error lights"
      }
    ],
    "software": [
      {
        "key": "fresh_install",
        "label": "Install Windows (new / blank drive)",
        "keywords": "install windows fresh"
      },
      {
        "key": "reformat",
        "label": "Reformat / reinstall Windows",
        "keywords": "reformat reinstall"
      },
      {
        "key": "os_upgrade",
        "label": "Upgrade Windows / OS version",
        "keywords": "upgrade windows version"
      },
      {
        "key": "wont_boot_reinstall",
        "label": "Won't boot, needs reinstall",
        "keywords": "wont boot reinstall"
      },
      {
        "key": "setup_after_install",
        "label": "Setup after install (drivers / basic apps)",
        "keywords": "setup drivers apps after install"
      }
    ],
    "drivers_software": [
      {
        "key": "missing_drivers",
        "label": "Missing drivers",
        "keywords": "missing drivers driver"
      },
      {
        "key": "wifi_bluetooth_driver",
        "label": "Wi-Fi / Bluetooth driver",
        "keywords": "wifi bluetooth driver"
      },
      {
        "key": "printer_setup",
        "label": "Printer setup",
        "keywords": "printer setup install"
      },
      {
        "key": "office_apps",
        "label": "Office / apps installation",
        "keywords": "office apps install"
      },
      {
        "key": "specific_software",
        "label": "A specific software",
        "keywords": "specific software program"
      }
    ],
    "virus_removal": [
      {
        "key": "popups_ads",
        "label": "Pop-ups and ads",
        "keywords": "popups ads popup"
      },
      {
        "key": "slow_malware",
        "label": "Slow because of virus / malware",
        "keywords": "virus malware slow"
      },
      {
        "key": "unwanted_apps",
        "label": "Unwanted apps I can't remove",
        "keywords": "unwanted apps remove"
      },
      {
        "key": "usb_virus",
        "label": "Virus from USB / files",
        "keywords": "usb virus files"
      }
    ],
    "data_backup_transfer": [
      {
        "key": "backup_before_repair",
        "label": "Back up files before repair",
        "keywords": "backup before repair"
      },
      {
        "key": "transfer_new_device",
        "label": "Transfer files to another device / drive",
        "keywords": "transfer files new device"
      },
      {
        "key": "recover_files",
        "label": "Recover deleted / lost files",
        "keywords": "recover deleted lost files"
      },
      {
        "key": "clone_drive",
        "label": "Clone drive to a new SSD",
        "keywords": "clone drive ssd"
      }
    ],
    "password_account_help": [
      {
        "key": "forgot_password",
        "label": "Forgot password (my own device)",
        "keywords": "forgot password"
      },
      {
        "key": "pin_not_working",
        "label": "PIN / sign-in not working",
        "keywords": "pin sign in login"
      },
      {
        "key": "account_recovery",
        "label": "Account recovery help (my own account)",
        "keywords": "account recovery"
      },
      {
        "key": "new_account_setup",
        "label": "New account setup",
        "keywords": "new account setup"
      }
    ],
    "software_troubleshooting": [
      {
        "key": "blue_screen",
        "label": "Blue screen errors",
        "keywords": "blue screen bsod"
      },
      {
        "key": "app_crashing",
        "label": "Apps crashing / not opening",
        "keywords": "crashing not opening apps"
      },
      {
        "key": "slow_windows",
        "label": "Windows very slow",
        "keywords": "slow windows mabagal"
      },
      {
        "key": "update_errors",
        "label": "Update errors",
        "keywords": "update error windows update"
      },
      {
        "key": "wont_boot",
        "label": "Won't boot / stuck on logo",
        "keywords": "wont boot stuck logo"
      },
      {
        "key": "error_messages",
        "label": "Error messages I don't understand",
        "keywords": "error message"
      }
    ]
  },
  "shortServiceLabels": {
    "lcd": "LCD / screen replacement",
    "battery": "Battery replacement",
    "phone_charging_port": "Charging port replacement",
    "buttons": "Power / volume buttons",
    "phone_speaker_earpiece": "Speaker / earpiece",
    "phone_camera": "Camera replacement",
    "phone_back_cover": "Back cover replacement",
    "phone_parts": "Other phone part",
    "laptop_lcd": "LCD / screen replacement",
    "laptop_battery": "Battery replacement",
    "keyboard": "Keyboard replacement",
    "laptop_storage": "SSD / HDD upgrade or replacement",
    "laptop_ram": "RAM upgrade",
    "laptop_charging": "Charger / charging port",
    "laptop_fan_cleaning": "Fan cleaning / thermal paste",
    "laptop_parts": "Other laptop part",
    "computer_parts": "Computer part replacement",
    "pc_build": "Custom PC build",
    "pc_upgrade": "PC upgrade",
    "pc_cleaning": "PC cleaning / maintenance",
    "checkup": "Troubleshooting / check-up",
    "software": "Windows / OS installation",
    "drivers_software": "Drivers / software installation",
    "virus_removal": "Virus removal / cleanup",
    "data_backup_transfer": "Data backup / transfer",
    "password_account_help": "Password / account help",
    "software_troubleshooting": "Software troubleshooting"
  },
  "notePresets": [
    "Depends on the exact model",
    "Final price is confirmed after check-up",
    "Bring the unit in for the exact quote",
    "Price may change if other parts are damaged"
  ]
};

function trimLower(value = "") {
  return String(value || "").trim().toLowerCase();
}

// Issue choices for a service, always ending with Other / not sure so the
// customer never has to type the problem.
export function issueChoicesForService(serviceKey) {
  const list = ESTIMATE_CHOICES.issuesByService[trimLower(serviceKey)] || [];
  return [...list, ESTIMATE_CHOICES.otherIssue];
}

export function issueChoiceFor(serviceKey, issueKey) {
  const key = trimLower(issueKey);
  if (!key) return null;
  return issueChoicesForService(serviceKey).find((choice) => choice.key === key) || null;
}

export function isValidIssueKey(serviceKey, issueKey) {
  if (!trimLower(issueKey)) return true;
  return Boolean(issueChoiceFor(serviceKey, issueKey));
}

// Map an older free-text issue keyword to a choice key, only when exactly
// one choice for that service matches it (e.g. LCD "cracked" ->
// cracked_screen). Ambiguous or unknown words return "" so admin must
// pick from the choices instead of typing a random word.
export function issueKeyForLegacyKeyword(serviceKey, keyword) {
  const word = trimLower(keyword);
  if (!word) return "";
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`);
  const matches = (ESTIMATE_CHOICES.issuesByService[trimLower(serviceKey)] || []).filter(
    (choice) => {
      if (word === choice.key.replace(/_/g, " ")) return true;
      const text = `${choice.label} ${choice.keywords || ""}`.toLowerCase();
      return pattern.test(text);
    }
  );
  return matches.length === 1 ? matches[0].key : "";
}

// Text a legacy keyword rate is matched against when the customer picked a
// choice instead of typing: label + keywords (e.g. a saved "cracked" rate
// still matches the Cracked screen choice).
export function issueChoiceText(serviceKey, issueKey) {
  const choice = issueChoiceFor(serviceKey, issueKey);
  if (!choice) return "";
  return `${choice.label} ${choice.keywords || ""}`.toLowerCase();
}

export function deviceLabel(deviceKey) {
  const key = trimLower(deviceKey);
  if (!key) return "All devices";
  return ESTIMATE_CHOICES.devices.find((device) => device.key === key)?.label || deviceKey;
}

export function shortServiceLabel(service) {
  const key = typeof service === "string" ? service : service?.key;
  return (
    ESTIMATE_CHOICES.shortServiceLabels[trimLower(key)] ||
    (typeof service === "object" ? service?.label : "") ||
    key ||
    ""
  );
}

// Services that make sense for the picked device, so a phone owner never
// scrolls past PC builds. Software help that fits any device stays listed.
const ANY_DEVICE_SOFTWARE = ["data_backup_transfer", "password_account_help", "software_troubleshooting"];
export function servicesForDevice(deviceKey, services = []) {
  const device = trimLower(deviceKey);
  if (!device || device === "not_sure") return [...services];
  return services.filter((service) => {
    if (device === "phone" || device === "tablet") {
      return service.category === "phone" || ANY_DEVICE_SOFTWARE.includes(service.key);
    }
    if (device === "laptop") return service.category === "laptop" || service.category === "software";
    if (device === "computer") return service.category === "computer" || service.category === "software";
    return true;
  });
}

function issueCompatible(a, b) {
  const aKey = trimLower(a.issueKey);
  const bKey = trimLower(b.issueKey);
  const aKeyword = trimLower(a.issueKeyword);
  const bKeyword = trimLower(b.issueKeyword);
  if (!aKey && !aKeyword) return true;
  if (!bKey && !bKeyword) return true;
  if (aKey && bKey) return aKey === bKey;
  if (aKey && bKeyword) return issueChoiceText(a.serviceKey, aKey).includes(bKeyword);
  if (bKey && aKeyword) return issueChoiceText(b.serviceKey, bKey).includes(aKeyword);
  return aKeyword.includes(bKeyword) || bKeyword.includes(aKeyword);
}

// Two active rates overlap when one customer pick could match both; the
// more specific one wins, so overlap is a warning, not an error.
export function ratesOverlap(a, b) {
  if (!a || !b) return false;
  if (a._id && b._id && String(a._id) === String(b._id)) return false;
  if (trimLower(a.serviceKey) !== trimLower(b.serviceKey)) return false;
  const aDevice = trimLower(a.deviceType);
  const bDevice = trimLower(b.deviceType);
  if (aDevice && bDevice && aDevice !== bDevice) return false;
  return issueCompatible(a, b);
}

export function isDuplicateRate(a, b) {
  if (!a || !b) return false;
  if (a._id && b._id && String(a._id) === String(b._id)) return false;
  return (
    trimLower(a.serviceKey) === trimLower(b.serviceKey) &&
    trimLower(a.deviceType) === trimLower(b.deviceType) &&
    trimLower(a.issueKey) === trimLower(b.issueKey) &&
    trimLower(a.issueKeyword) === trimLower(b.issueKeyword)
  );
}

export function overlappingRates(rates = [], candidate) {
  return (rates || []).filter(
    (rate) => rate.active !== false && candidate?.active !== false && ratesOverlap(rate, candidate)
  );
}

// Per-service coverage for the admin checklist: which services already
// show a price to customers and which still need a rate.
export function estimateCoverage(services = [], rates = []) {
  return services.map((service) => {
    const mine = (rates || []).filter(
      (rate) => trimLower(rate.serviceKey) === trimLower(service.key)
    );
    const active = mine.filter((rate) => rate.active !== false);
    return {
      serviceKey: service.key,
      total: mine.length,
      active: active.length,
      inactive: mine.length - active.length,
      hasActive: active.length > 0,
      issueKeysCovered: [
        ...new Set(
          active
            .map(
              (rate) =>
                trimLower(rate.issueKey) ||
                issueKeyForLegacyKeyword(rate.serviceKey, rate.issueKeyword)
            )
            .filter(Boolean)
        )
      ]
    };
  });
}
