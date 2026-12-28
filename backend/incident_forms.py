"""Incident form schemas (lodgement, triage, manager, WHS, close out, coding) and TOOCS 3.1 code lists.

Fields: (key, label, type, required, options). Types: text, textarea, date, time, datetime, select, radio, multi, person, people, files, risks, yesno.
Admins can change these through form configuration; answers are stored by field key so removing a field never deletes data.
"""
YN = ["Yes", "No"]
SEVERITY = ["Insignificant", "Minor", "Moderate", "Major", "Catastrophic"]
TREATMENTS = ["None", "First aid", "Doctor", "Hospital", "Ambulance", "Other"]

TOOCS = {
    "nature": ["Intracranial injuries", "Fractures", "Wounds, lacerations, amputations and internal organ damage", "Burns", "Injury to nerves and spinal cord",
               "Traumatic joint, ligament, muscle and tendon injury", "Other injuries", "Musculoskeletal and connective tissue diseases", "Mental disorders",
               "Digestive system diseases", "Skin and subcutaneous tissue diseases", "Nervous system and sense organ diseases", "Respiratory system diseases",
               "Circulatory system diseases", "Infectious and parasitic diseases", "Neoplasms (cancer)", "Other diseases"],
    "bodily_location": ["Head", "Neck", "Trunk", "Upper limbs", "Lower limbs", "Multiple locations", "Systemic locations", "Non-physical locations", "Unspecified locations"],
    "mechanism": ["Falls, trips and slips of a person", "Hitting objects with a part of the body", "Being hit by moving objects", "Sound and pressure",
                  "Body stressing", "Heat, electricity and other environmental factors", "Chemicals and other substances", "Biological factors",
                  "Mental stress", "Vehicle incidents and other"],
    "agency": ["Machinery and (mainly) fixed plant", "Mobile plant and transport", "Powered equipment, tools and appliances", "Non-powered handtools, appliances and equipment",
               "Chemicals and chemical products", "Materials and substances", "Environmental agencies", "Animal, human and biological agencies", "Other and unspecified agencies"],
}

FORMS = {
    "public_incident": {"label": "Public incident report", "sections": [
        {"key": "you", "label": "About you", "fields": [
            ("reporter_name", "Your name", "text", True, None), ("reporter_email", "Your email", "text", True, None), ("reporter_phone", "Your phone", "text", True, None),
            ("reporter_type", "You are a", "radio", True, ["Member of the public", "Visitor", "Contractor", "Customer", "Other"])]},
        {"key": "what", "label": "What happened", "fields": [
            ("date", "Date of the incident", "date", True, None), ("time", "Time of the incident", "time", True, None),
            ("location", "Where did it happen", "text", True, None), ("description", "Describe what happened", "textarea", True, None),
            ("was_hurt", "Was anyone hurt", "radio", True, YN), ("treatment", "Immediate treatment", "multi", True, TREATMENTS),
            ("witnesses", "Witness names, if any", "text", False, None), ("files", "Photos or files", "files", False, None)]},
    ]},
    "triage": {"label": "Triage", "intro": "Triage sits with the WHS staff or safety supervisor responding to the incident.", "sections": [
        {"key": "details", "label": "Details", "fields": [("description", "Describe what happened, before, during and after", "textarea", True, None)]},
        {"key": "outline", "label": "Incident outline", "fields": [("outline", "Incident outline", "textarea", True, None)]},
        {"key": "notifiable", "label": "Notifiable incident", "fields": [
            ("death", "Did this incident result in a death", "yesno", True, YN), ("sexual_assault", "Was this incident an actual or suspected sexual assault", "yesno", True, YN),
            ("serious_treatment", "Did the incident cause a need for immediate treatment and one or more of these", "select", True,
             ["No, none of these apply", "Admission to hospital as an inpatient", "Immediate treatment for amputation, serious head, eye or burn injury", "Spinal injury", "Loss of a bodily function", "Serious lacerations"]),
            ("dangerous_exposure", "Did the incident directly expose a person to a serious risk from", "select", True,
             ["No, none of these apply", "Uncontrolled escape of a substance", "Uncontrolled implosion, explosion or fire", "Uncontrolled escape of gas or steam", "Electric shock", "Fall or release from height of plant or object", "Collapse of a structure"])]},
        {"key": "type", "label": "Incident type", "fields": [
            ("primary", "The event or situation primarily involved", "radio", True, ["Physical injury", "Psychological injury", "Illness or disease", "No injury or illness", "Hazardous situation"]),
            ("secondary", "Any other secondary impacts", "multi", False, ["Physical injury", "Psychological injury", "Illness or disease"]),
            ("involves", "The incident involves", "multi", True, ["Occupational violence", "Bullying or harassment", "Discrimination", "None of these"])]},
        {"key": "severity", "label": "Severity", "fields": [("severity", "Current severity based on the circumstances", "radio", True, SEVERITY)]},
        {"key": "sensitivity", "label": "Sensitivity", "fields": [("restricted", "Mark this report as confidential (only the reporter and named investigators can open it)", "yesno", True, YN)]},
        {"key": "signoff", "label": "Sign off", "fields": [("completed_by", "Triage completed by", "person", True, None), ("completed_at", "Triage completion date", "datetime", True, None)]},
    ]},
    "manager_response": {"label": "Manager response", "intro": "The manager response reviews the incident to identify causation.", "sections": [
        {"key": "review", "label": "Review the circumstances", "fields": [
            ("review_started", "When did you start to review this incident", "datetime", True, None),
            ("time_off", "Was there any time off work", "radio", True, ["No", "Less than 1 day", "Less than 1 week", "More than 1 week", "Unknown"])]},
        {"key": "factors", "label": "Analyse contributing factors", "fields": [
            ("factors", "What led or contributed to the event", "multi", True, ["Task", "Equipment and materials", "Physical environment", "People factors", "Organisational factors", "Hazardous substances", "Motor vehicle related"]),
            ("factor_details", "Details for each selected factor", "textarea", True, None)]},
        {"key": "followup", "label": "Follow up and long term actions", "fields": [
            ("support_given", "What has been done to support the people affected", "textarea", True, None),
            ("prevent", "Actions taken or changes made to avoid recurrence, or the reasons if none", "textarea", True, None),
            ("actions", "Actions", "actions", False, None), ("files", "Files or reports relevant to your response", "files", False, None)]},
        {"key": "signoff", "label": "Sign off", "fields": [("comments", "Anything else you wish to add", "textarea", False, None),
            ("completed_by", "Manager response completed by", "person", True, None), ("completed_at", "Manager response sign off date", "datetime", True, None)]},
    ]},
    "whs_response": {"label": "WHS response", "intro": "The WHS response verifies that what has been done is sufficient for the organisation's risk appetite.", "sections": [
        {"key": "review", "label": "Review the circumstances", "fields": [("analysis_started", "When did you start analysis", "datetime", True, None)]},
        {"key": "severity", "label": "Severity", "fields": [("severity", "Confirm or update the severity rating", "radio", True, SEVERITY)]},
        {"key": "manager", "label": "Review manager response", "fields": [("manager_adequate", "Are the supports and actions taken by the manager adequate", "radio", True, ["Yes", "No, I have recommended further supports or actions"])]},
        {"key": "factors", "label": "Analyse contributing factors", "fields": [
            ("task_factors", "Contributing task factors", "multi", True, ["Ineffective or incomplete procedure", "Procedure not followed correctly", "Inadequate training", "Task design", "Time pressure", "None"]),
            ("equipment_factors", "Contributing equipment and material factors", "multi", True, ["Inadequate equipment for the task", "Inadequate personal protective equipment", "Equipment faulty", "Poor maintenance", "None"])]},
        {"key": "comments", "label": "Other comments", "fields": [("comments", "Anything else from a WHS perspective", "textarea", False, None)]},
        {"key": "files", "label": "Attach files", "fields": [("files", "Supporting images, files or reports", "files", False, None)]},
        {"key": "risks", "label": "Assess risks and controls", "fields": [("risk_changes", "Based on this incident, have you made changes to your risk register", "yesno", True, YN), ("risks", "Linked risks", "risks", False, None)]},
        {"key": "actions", "label": "Actions taken", "fields": [("actions", "Actions", "actions", False, None)]},
        {"key": "signoff", "label": "Sign off", "fields": [("completed_by", "WHS response completed by", "person", True, None), ("completed_at", "WHS response sign off date", "datetime", True, None)]},
    ]},
    "close_out": {"label": "Close out", "intro": "Review the whole incident before completing the close out.", "sections": [
        {"key": "checklist", "label": "Close out checklist", "fields": [
            ("checklist", "Confirm all of the following have been completed or satisfied", "multi", True,
             ["Incident has been investigated appropriately", "Findings are adequate", "Improvement actions have been created or assigned (if required)", "Controls are adequate",
              "Regulator advised (if notifiable incident)", "Formal investigation report attached for Major or Catastrophic incidents", "Other WHS coordinator actions"]),
            ("lessons", "Lessons learned throughout the response, and any close out comments", "textarea", True, None),
            ("requires_coding", "Does this incident require TOOCS coding", "yesno", True, YN)]},
        {"key": "signoff", "label": "Sign off", "fields": [("completed_at", "Date of close out", "datetime", True, None), ("completed_by", "Close out completed by", "person", True, None)]},
    ]},
    "coding": {"label": "Coding", "intro": "TOOCS 3.1 coding for incidents that need it. Review the overview of every stage first.", "sections": [
        {"key": "toocs", "label": "TOOCS coding", "fields": [
            ("nature", "Nature of injury or disease", "select", True, TOOCS["nature"]), ("bodily_location", "Bodily location", "select", True, TOOCS["bodily_location"]),
            ("mechanism", "Mechanism of incident", "select", True, TOOCS["mechanism"]), ("agency", "Breakdown agency", "select", True, TOOCS["agency"]),
            ("agency_injury", "Agency of injury or disease", "select", True, TOOCS["agency"])]},
        {"key": "signoff", "label": "Sign off", "fields": [("completed_by", "Coded by", "person", True, None), ("completed_at", "Coding date", "datetime", True, None)]},
    ]},
}
STAGE_ORDER = ["lodgement", "triage", "manager_response", "whs_response", "close_out", "coding"]
STAGE_LABEL = {"lodgement": "Lodgement", "triage": "Triage", "manager_response": "Manager response", "whs_response": "WHS response", "close_out": "Close out", "coding": "Coding"}


def to_json(form):
    return {**{k: v for k, v in form.items() if k != "sections"}, "sections": [
        {"key": s["key"], "label": s["label"], "fields": [f if isinstance(f, dict) else {"key": f[0], "label": f[1], "type": f[2], "required": f[3], "options": f[4]} for f in s["fields"]]}
        for s in form["sections"]]}


def missing_required(form_json, data):
    out = []
    for s in form_json["sections"]:
        for f in s["fields"]:
            if f.get("required") and not f.get("hidden"):
                v = data.get(f["key"])
                if v in (None, "", []) or (isinstance(v, str) and not v.strip()):
                    out.append(f["label"])
                elif f["type"] in ("select", "radio") and v == "Other" and not str(data.get(f"{f['key']}_other") or "").strip():
                    out.append(f"{f['label']} (other)")
    return out
