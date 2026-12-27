// Standard answer lists for common fields, so people choose rather than type. "Other" stays available through OtherSelect.
const STATES = ["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"];
const LISTS = [
  [/^(state|jurisdiction|state_of_employment|site_state|licence_state)$/, STATES],
  [/mechanism/, ["Falls, trips and slips of a person", "Hitting objects with a part of the body", "Being hit by moving objects", "Sound and pressure", "Body stressing", "Heat, electricity and other environmental factors", "Chemicals and other substances", "Biological factors", "Mental stress", "Vehicle incidents and other"]],
  [/(body_location|bodily_location|body_part)/, ["Head", "Neck", "Trunk", "Upper limbs", "Lower limbs", "Multiple locations", "Systemic locations", "Non-physical locations", "Unspecified locations"]],
  [/(^|_)nature(_of_injury)?$/, ["Fractures", "Wounds, lacerations and amputations", "Burns", "Sprains and strains", "Bruising", "Mental disorders", "Skin conditions", "Respiratory conditions", "Other injuries"]],
  [/(^|_)severity$/, ["Insignificant", "Minor", "Moderate", "Major", "Catastrophic"]],
  [/(^|_)priority$/, ["Low", "Medium", "High", "Critical"]],
  [/(^|_)frequency$/, ["Daily", "Weekly", "Fortnightly", "Monthly", "Quarterly", "Six monthly", "Annually"]],
  [/(^|_)shift$/, ["Day shift", "Afternoon shift", "Night shift", "Split shift", "On call"]],
  [/(^|_)(result|outcome)$/, ["Pass", "Fail", "Pass with actions", "Not applicable"]],
  [/(^|_)(risk_level|rating)$/, ["Low", "Medium", "High", "Extreme"]],
  [/(^|_)treatment$/, ["None", "First aid", "Doctor", "Hospital", "Ambulance"]],
  [/(^|_)weather$/, ["Fine", "Hot", "Rain", "Wind", "Storm", "Fog", "Cold"]],
  [/(^|_)(licence_class|licence_type)$/, ["C (car)", "LR (light rigid)", "MR (medium rigid)", "HR (heavy rigid)", "HC (heavy combination)", "MC (multi combination)", "Forklift (LF)", "Order picker (LO)", "Dogging (DG)", "Rigging (RB)", "Scaffolding (SB)"]],
  [/(^|_)certificate_type$/, ["RSA", "RCG", "Food Safety Supervisor", "Food handler", "First aid", "CPR", "White card"]],
  [/(^|_)cleaning_method$|^method$/, ["Wash, rinse and sanitise", "Commercial dishwasher", "Spray and wipe", "Steam clean", "Mop and sanitise"]],
  [/^area$/, ["Kitchen", "Cool room", "Freezer", "Dry store", "Prep area", "Bar", "Dining area", "Bathrooms", "Loading dock", "Office", "Warehouse", "Shop floor"]],
  [/(^|_)(employment_type|worker_type)$/, ["Full time", "Part time", "Casual", "Contractor", "Labour hire", "Volunteer", "Apprentice"]],
  [/(^|_)vehicle_type$/, ["Car", "Ute", "Van", "Light rigid truck", "Medium rigid truck", "Heavy rigid truck", "Prime mover", "B-double", "Forklift", "Bus"]],
];

export function fieldOptions(key = "", type) {
  if (type && type !== "text") return null;
  const hit = LISTS.find(([re]) => re.test(key));
  return hit ? hit[1] : null;
}
