"""Inductions: step-by-step sections, quiz with pass mark, acknowledgements, signature, assignment, reminders, refreshers and certificates."""
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException

from data_isolation import account_id_for
from policy import group_of, now_iso

BUILDERS = ("owner", "administrator", "safety_manager", "site_manager", "supervisor")


def builder_check(user):
    if group_of(user) not in BUILDERS:
        raise HTTPException(403, {"error": "ROLE_DENIED", "message": "Inductions are set up by the owner, safety managers and supervisors."})


def clean_program(body):
    for k in ("sections", "quiz", "acknowledgements"):
        if body.get(k) is not None and not isinstance(body.get(k), list):
            raise HTTPException(422, f"{k} must be a list")
    if any(not isinstance(x, dict) for k in ("sections", "quiz") for x in body.get(k) or []):
        raise HTTPException(422, "Each step and question must be an object")
    sections = [{"title": str(s.get("title") or "").strip()[:150], "body": str(s.get("body") or "")[:6000],
                 "image_url": str(s.get("image_url") or "")[:500], "video_url": str(s.get("video_url") or "")[:500], "doc_url": str(s.get("doc_url") or "")[:500]}
                for s in body.get("sections") or [] if str(s.get("title") or "").strip()]
    quiz = []
    for q in body.get("quiz") or []:
        opts = [str(o).strip()[:200] for o in q.get("options") or [] if str(o).strip()]
        if str(q.get("q") or "").strip() and len(opts) >= 2:
            quiz.append({"q": str(q["q"]).strip()[:300], "options": opts, "answer": min(max(int(q.get("answer") or 0), 0), len(opts) - 1)})
    acks = [str(a).strip()[:300] for a in body.get("acknowledgements") or [] if str(a).strip()]
    return {"sections": sections, "quiz": quiz, "acknowledgements": acks,
            "pass_mark": min(max(int(body.get("pass_mark") or 80), 50), 100), "max_attempts": min(max(int(body.get("max_attempts") or 3), 1), 10),
            "refresher_months": min(max(int(body.get("refresher_months") or 12), 0), 60), "due_days": min(max(int(body.get("due_days") or 7), 1), 90)}


def public_view(p):
    return {"program_id": p["program_id"], "title": p.get("title"), "site": p.get("site"), "sections": p.get("sections") or [],
            "quiz": [{"q": q["q"], "options": q["options"]} for q in p.get("quiz") or []], "acknowledgements": p.get("acknowledgements") or [],
            "pass_mark": p.get("pass_mark", 80), "max_attempts": p.get("max_attempts", 3)}


STARTER_GROUPS = ("administrator", "safety_manager", "site_manager", "supervisor", "worker", "billing_manager")


async def assign_starter_inductions(db, acct, user):
    """Assign every induction marked for new starters that matches this person's role and sites."""
    from routes.email_util import send_email
    progs = await db.induction_programs.find({"$or": [{"account_id": acct}, {"user_id": acct}], "deleted_at": None, "starter.enabled": True}, {"_id": 0}).to_list(200)
    made = 0
    for p in progs:
        st = p.get("starter") or {}
        if st.get("groups") and user.get("policy_group") not in st["groups"]:
            continue
        if st.get("site_ids") and not set(st["site_ids"]) & set(user.get("site_ids") or []):
            continue
        if not p.get("sections") and not p.get("quiz"):
            continue
        if await db.induction_assignments.find_one({"program_id": p["program_id"], "user_id": user["user_id"], "superseded": {"$ne": True}}):
            continue
        due = (datetime.now(timezone.utc) + timedelta(days=p.get("due_days", 7))).date().isoformat()
        await db.induction_assignments.insert_one({"assignment_id": f"ia_{uuid.uuid4().hex[:10]}", "account_id": acct, "program_id": p["program_id"], "program_title": p.get("title"),
                                                   "user_id": user["user_id"], "name": user.get("name"), "email": user.get("email"), "due_date": due, "status": "assigned",
                                                   "attempts": [], "assigned_by": "New starter rule", "auto_starter": True, "created_at": now_iso()})
        await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": user["user_id"], "account_id": acct, "type": "induction", "tone": "task",
                                           "title": f"Complete your induction: {p.get('title')}", "body": f"Due {due}.", "link": "/dashboard/my-inductions", "read": False, "created_at": now_iso()})
        if user.get("email"):
            try:
                await send_email(to=user["email"], subject=f"Please complete your induction: {p.get('title')}",
                                 html=f"<p>Hi {user.get('name') or 'there'},</p><p>Welcome to SafeBase. Please complete the <b>{p.get('title')}</b> induction by {due}.</p><p>Open SafeBase and go to My Inductions.</p>",
                                 account_id=acct, kind="induction")
            except Exception:  # noqa: BLE001
                pass
        made += 1
    return made


def register_induction_v2_routes(api_router, *, db, get_current_user_dep):
    from routes.email_util import send_email

    builder = builder_check

    async def program(acct, pid):
        p = await db.induction_programs.find_one({"program_id": pid, "$or": [{"account_id": acct}, {"user_id": acct}]}, {"_id": 0})
        if not p:
            raise HTTPException(404, "Induction not found")
        return p

    async def notify(acct, uid, email, name, title, due):
        await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": uid, "account_id": acct, "type": "induction", "tone": "task",
                                           "title": f"Complete your induction: {title}", "body": f"Due {due}.", "link": "/dashboard/my-inductions", "read": False, "created_at": now_iso()})
        if email:
            try:
                await send_email(to=email, subject=f"Please complete your induction: {title}",
                                 html=f"<p>Hi {name or 'there'},</p><p>You have been asked to complete the <b>{title}</b> induction in SafeBase by {due}.</p><p>Open SafeBase and go to My Inductions. It takes a few minutes: read each step, answer the questions, then sign.</p>",
                                 account_id=acct, kind="induction")
            except Exception:  # noqa: BLE001
                pass

    @api_router.get("/inductions/starter-rules")
    async def starter_rules(current_user=Depends(get_current_user_dep)):
        builder(current_user)
        acct = account_id_for(current_user)
        from routes.people_access import role_label
        progs = await db.induction_programs.find({"$or": [{"account_id": acct}, {"user_id": acct}], "deleted_at": None}, {"_id": 0, "program_id": 1, "title": 1, "site": 1, "sections": 1, "quiz": 1, "starter": 1, "due_days": 1}).sort("title", 1).to_list(200)
        return {"programs": [{"program_id": p["program_id"], "title": p.get("title"), "site": p.get("site"), "due_days": p.get("due_days", 7),
                              "ready": bool(p.get("sections") or p.get("quiz")), "starter": p.get("starter") or {"enabled": False, "groups": [], "site_ids": []}} for p in progs],
                "roles": [{"key": g, "label": role_label(g, current_user)} for g in STARTER_GROUPS]}

    @api_router.put("/inductions/starter-rules/{pid}")
    async def set_starter_rule(pid: str, body: dict, current_user=Depends(get_current_user_dep)):
        builder(current_user)
        acct = account_id_for(current_user)
        p = await program(acct, pid)
        enabled = bool(body.get("enabled"))
        if enabled and not p.get("sections") and not p.get("quiz"):
            raise HTTPException(422, "Add at least one step or question before setting this induction for new starters")
        groups = [g for g in body.get("groups") or [] if g in STARTER_GROUPS]
        site_ids = [str(x) for x in body.get("site_ids") or []][:100]
        starter = {"enabled": enabled, "groups": groups, "site_ids": site_ids, "updated_by": current_user.name, "updated_at": now_iso()}
        await db.induction_programs.update_one({"program_id": pid}, {"$set": {"starter": starter}})
        return {"program_id": pid, "starter": starter}

    @api_router.put("/tradeinduct/programs/{pid}")
    async def update_program(pid: str, body: dict, current_user=Depends(get_current_user_dep)):
        builder(current_user)
        acct = account_id_for(current_user)
        await program(acct, pid)
        upd = clean_program(body)
        for k in ("title", "site", "trade"):
            if k in body:
                upd[k] = str(body.get(k) or "").strip()[:150]
        upd["updated_at"] = now_iso()
        upd["updated_by_name"] = current_user.name
        await db.induction_programs.update_one({"program_id": pid}, {"$set": upd})
        return await program(acct, pid)

    @api_router.post("/tradeinduct/programs/{pid}/assign")
    async def assign(pid: str, body: dict, current_user=Depends(get_current_user_dep)):
        builder(current_user)
        acct = account_id_for(current_user)
        p = await program(acct, pid)
        if not p.get("sections") and not p.get("quiz"):
            raise HTTPException(422, "Add at least one step or question before assigning")
        q = {"$or": [{"account_id": acct}, {"user_id": acct}], "suspended": {"$ne": True}}
        ors = []
        if body.get("user_ids"):
            ors.append({"user_id": {"$in": body["user_ids"]}})
        if body.get("groups"):
            ors.append({"policy_group": {"$in": body["groups"]}})
        if body.get("site_ids"):
            ors.append({"site_ids": {"$in": body["site_ids"]}})
        if not ors:
            raise HTTPException(422, "Choose people, roles or sites")
        people = await db.users.find({"$and": [q, {"$or": ors}]}, {"_id": 0, "user_id": 1, "name": 1, "email": 1}).to_list(1000)
        due = body.get("due_date") or (datetime.now(timezone.utc) + timedelta(days=p.get("due_days", 7))).date().isoformat()
        made = 0
        for u in people:
            if await db.induction_assignments.find_one({"program_id": pid, "user_id": u["user_id"], "status": {"$in": ["assigned", "completed"]}, "superseded": {"$ne": True}}):
                continue
            await db.induction_assignments.insert_one({"assignment_id": f"ia_{uuid.uuid4().hex[:10]}", "account_id": acct, "program_id": pid, "program_title": p.get("title"),
                                                       "user_id": u["user_id"], "name": u.get("name"), "email": u.get("email"), "due_date": due, "status": "assigned",
                                                       "attempts": [], "assigned_by": current_user.name, "created_at": now_iso()})
            await notify(acct, u["user_id"], u.get("email"), u.get("name"), p.get("title"), due)
            made += 1
        return {"assigned": made, "matched": len(people)}

    @api_router.get("/tradeinduct/programs/{pid}/progress")
    async def progress(pid: str, current_user=Depends(get_current_user_dep)):
        builder(current_user)
        acct = account_id_for(current_user)
        await program(acct, pid)
        rows = await db.induction_assignments.find({"program_id": pid, "account_id": acct}, {"_id": 0, "signature": 0}).sort("created_at", -1).to_list(1000)
        today = datetime.now(timezone.utc).date().isoformat()
        for r in rows:
            r["overdue"] = r["status"] == "assigned" and r["due_date"] < today
            r["attempt_count"] = len(r.get("attempts") or [])
            r.pop("attempts", None)
        return rows

    @api_router.get("/inductions/mine")
    async def mine(current_user=Depends(get_current_user_dep)):
        rows = await db.induction_assignments.find({"user_id": current_user.user_id, "superseded": {"$ne": True}}, {"_id": 0, "signature": 0}).sort("due_date", 1).to_list(200)
        for r in rows:
            p = await db.induction_programs.find_one({"program_id": r["program_id"]}, {"_id": 0, "max_attempts": 1})
            r["attempts_left"] = max(0, (p or {}).get("max_attempts", 3) - len(r.get("attempts") or []))
            r.pop("attempts", None)
        return rows

    async def my_assignment(user, aid):
        a = await db.induction_assignments.find_one({"assignment_id": aid, "user_id": user.user_id}, {"_id": 0})
        if not a:
            raise HTTPException(404, "Induction not found")
        return a

    @api_router.get("/inductions/mine/{aid}")
    async def my_one(aid: str, current_user=Depends(get_current_user_dep)):
        a = await my_assignment(current_user, aid)
        p = await db.induction_programs.find_one({"program_id": a["program_id"]}, {"_id": 0})
        a.pop("signature", None)
        return {"assignment": {**a, "attempt_count": len(a.pop("attempts", []) or [])}, "program": public_view(p)}

    @api_router.post("/inductions/mine/{aid}/submit")
    async def my_submit(aid: str, body: dict, current_user=Depends(get_current_user_dep)):
        a = await my_assignment(current_user, aid)
        if a["status"] == "completed":
            raise HTTPException(422, "You have already completed this induction")
        p = await db.induction_programs.find_one({"program_id": a["program_id"]}, {"_id": 0})
        tries = len(a.get("attempts") or [])
        if tries >= p.get("max_attempts", 3):
            raise HTTPException(422, "No attempts left. Ask your supervisor to reset this induction.")
        acks = p.get("acknowledgements") or []
        if len([x for x in body.get("acks") or [] if x]) < len(acks):
            raise HTTPException(422, "Tick every acknowledgement")
        if " ".join(str(body.get("typed_name") or "").split()).lower() != " ".join((current_user.name or "").split()).lower():
            raise HTTPException(422, f"Type your full name exactly as {current_user.name}")
        if not str(body.get("signature") or "").startswith("data:image"):
            raise HTTPException(422, "Draw your signature")
        quiz = p.get("quiz") or []
        answers = body.get("answers") or []
        right = sum(1 for i, q in enumerate(quiz) if i < len(answers) and answers[i] == q["answer"])
        score = round(100 * right / len(quiz)) if quiz else 100
        passed = score >= p.get("pass_mark", 80)
        att = {"at": now_iso(), "score": score, "passed": passed}
        upd = {"$push": {"attempts": att}}
        if passed:
            months = p.get("refresher_months", 12)
            expires = (datetime.now(timezone.utc) + timedelta(days=30 * months)).date().isoformat() if months else None
            upd["$set"] = {"status": "completed", "completed_at": att["at"], "score": score, "signature": body["signature"][:200000], "typed_name": current_user.name,
                           "certificate_id": f"cert_{uuid.uuid4().hex[:10]}", "expires_at": expires}
        await db.induction_assignments.update_one({"assignment_id": aid}, upd)
        wrong = [i for i, q in enumerate(quiz) if not (i < len(answers) and answers[i] == q["answer"])]
        return {"passed": passed, "score": score, "pass_mark": p.get("pass_mark", 80), "attempts_left": p.get("max_attempts", 3) - tries - 1,
                "wrong": wrong if not passed else [], "certificate_id": upd.get("$set", {}).get("certificate_id")}

    @api_router.post("/tradeinduct/assignments/{aid}/reset")
    async def reset(aid: str, current_user=Depends(get_current_user_dep)):
        builder(current_user)
        r = await db.induction_assignments.update_one({"assignment_id": aid, "account_id": account_id_for(current_user), "status": "assigned"}, {"$set": {"attempts": []}})
        if not r.matched_count:
            raise HTTPException(404, "Only open inductions can be reset")
        return {"ok": True}

    @api_router.get("/inductions/certificate/{aid}")
    async def certificate(aid: str, current_user=Depends(get_current_user_dep)):
        a = await db.induction_assignments.find_one({"assignment_id": aid, "status": "completed"}, {"_id": 0, "attempts": 0})
        if not a or (a["user_id"] != current_user.user_id and (a["account_id"] != account_id_for(current_user) or group_of(current_user) not in BUILDERS)):
            raise HTTPException(404, "Certificate not found")
        owner = await db.users.find_one({"user_id": a["account_id"]}, {"_id": 0, "business_name": 1, "company_name": 1})
        return {**a, "business": (owner or {}).get("business_name") or (owner or {}).get("company_name")}


async def inductions_sweep(db):
    """Daily due reminders and refresher re-assignment."""
    from routes.email_util import send_email
    today = datetime.now(timezone.utc).date()
    day_ago = (datetime.now(timezone.utc) - timedelta(hours=23)).isoformat()
    async for a in db.induction_assignments.find({"status": "assigned", "superseded": {"$ne": True}, "due_date": {"$lte": (today + timedelta(days=1)).isoformat()},
                                                  "$or": [{"reminded_at": None}, {"reminded_at": {"$lt": day_ago}}]}, {"_id": 0}):
        late = a["due_date"] < today.isoformat()
        await db.notifications.insert_one({"notification_id": f"ntf_{uuid.uuid4().hex[:10]}", "user_id": a["user_id"], "account_id": a["account_id"], "type": "induction", "tone": "task",
                                           "title": f"{'Overdue' if late else 'Due tomorrow'}: {a['program_title']} induction", "body": "Open My Inductions to finish it.",
                                           "link": "/dashboard/my-inductions", "read": False, "created_at": now_iso()})
        if a.get("email"):
            try:
                await send_email(to=a["email"], subject=f"Reminder: {a['program_title']} induction {'is overdue' if late else 'is due tomorrow'}",
                                 html=f"<p>Hi {a.get('name') or 'there'},</p><p>Your <b>{a['program_title']}</b> induction {'was due' if late else 'is due'} on {a['due_date']}. Open SafeBase and go to My Inductions to finish it.</p>",
                                 account_id=a["account_id"], kind="induction")
            except Exception:  # noqa: BLE001
                pass
        await db.induction_assignments.update_one({"assignment_id": a["assignment_id"]}, {"$set": {"reminded_at": now_iso()}})
    soon = (today + timedelta(days=30)).isoformat()
    async for a in db.induction_assignments.find({"status": "completed", "superseded": {"$ne": True}, "expires_at": {"$ne": None, "$lte": soon}}, {"_id": 0}):
        await db.induction_assignments.update_one({"assignment_id": a["assignment_id"]}, {"$set": {"superseded": True}})
        new = {k: a[k] for k in ("account_id", "program_id", "program_title", "user_id", "name", "email")}
        await db.induction_assignments.insert_one({**new, "assignment_id": f"ia_{uuid.uuid4().hex[:10]}", "due_date": a["expires_at"], "status": "assigned", "attempts": [],
                                                   "assigned_by": "Annual refresher", "refresher_of": a["assignment_id"], "created_at": now_iso()})
