"""Turns seats into what the organiser reads: reasons, problems, a confidence score and who moved."""

from solver import CAP, COLD_MAX, DOOR_FAR_METRES, TABLE, neighbours, units

WEIGHTS = {"elder-cold": 4, "wheelchair-far": 5, "apart": 10, "together": 3, "split": 2, "unseated": 6}


def explain(families, people, relations, seats, previous=None, mode="fresh"):
    coming = [f for f in families if f["rsvp"] == "yes"]
    by_id = {f["familyId"]: f for f in coming}
    members = {f["familyId"]: [p for p in people if p["familyId"] == f["familyId"]] for f in coming}
    tables = {fid: sorted({seats[p["personId"]]["table"] for p in ps if p["personId"] in seats}) for fid, ps in members.items()}
    old_tables = {
        fid: {previous[p["personId"]]["table"] for p in ps if previous and p["personId"] in previous}
        for fid, ps in members.items()
    }
    related = {"dislike": {}, "together": {}}
    for r in relations:
        if r["a"] in by_id and r["b"] in by_id:
            related[r["type"]].setdefault(r["a"], []).append(r["b"])
            related[r["type"]].setdefault(r["b"], []).append(r["a"])

    reasons, problems, told = {}, [], set()

    def problem(key, kind, text, table, fid):
        if key not in told:
            told.add(key)
            problems.append({"id": key, "kind": kind, "text": text, "table": table, "familyId": fid})

    for f in coming:
        fid, name, ps, own = f["familyId"], f["name"], members[f["familyId"]], tables[f["familyId"]]
        if not ps:
            continue
        why = []
        seated = [(p, TABLE[seats[p["personId"]]["table"]]) for p in ps if p["personId"] in seats]

        elders = [(p, t) for p, t in seated if p["elder"]]
        cold = [(p, t) for p, t in elders if t["warmth"] <= COLD_MAX]
        if elders and not cold:
            why.append("Elders kept at a warm table" if len(elders) > 1 else "Elder kept at a warm table")
        for p, t in cold:
            problem(f"elder-{p['personId']}", "elder-cold", f"Elder at a cold table ({p['name']}, {name} family)", t["id"], fid)

        for p, t in seated:
            if not p["wheelchair"]:
                continue
            if t["doorDistance"] <= DOOR_FAR_METRES:
                text = f"Near the {t['doorId']} door for wheelchair access"
                if text not in why:
                    why.append(text)
            else:
                text = f"Wheelchair user {t['doorDistance']} m from the nearest door ({p['name']}, {name} family)"
                problem(f"wheel-{p['personId']}", "wheelchair-far", text, t["id"], fid)

        if f["close"] and own and TABLE[own[0]]["rowIndex"] <= 1:
            why.append("Close family, seated near the stage")

        for kind in ("dislike", "together"):
            for other in related[kind].get(fid, []):
                if not own or not tables[other]:
                    continue
                other_name = by_id[other]["name"]
                same = bool(set(own) & set(tables[other]))
                near = any(neighbours(a, b) for a in own for b in tables[other])
                key = "|".join(sorted((fid, other)))
                if kind == "dislike":
                    if not near:
                        why.append(f"Kept away from the {other_name} family")
                    else:
                        where = "share a table" if same else "are at neighbouring tables"
                        problem(f"apart-{key}", "apart", f"{name} and {other_name} families {where} but should be far apart", own[0], fid)
                elif same:
                    why.append(f"Seated at the same table as the {other_name} family")
                elif near:
                    why.append(f"Seated next to the {other_name} family")
                else:
                    text = f"{name} and {other_name} families are not near each other, because other rules came first"
                    problem(f"together-{key}", "together", text, own[0], fid)

        if len(own) > 1:
            places = " and ".join(own)
            if sum(map(units, ps)) > CAP:
                why.append(f"Split over {places}, because the family needs more than one table")
            else:
                why.append(f"Split over {places}, because no single table had enough free seats")
                problem(f"split-{fid}", "split", f"{name} family is split over {places}", own[0], fid)
        if mode == "adjust" and own and set(own) <= old_tables[fid]:
            why.append("Kept at the same table as the previous plan")

        missing = len(ps) - len(seated)
        if missing:
            who = "1 person" if missing == 1 else f"{missing} people"
            problem(f"unseated-{fid}", "unseated", f"{who} from the {name} family could not be seated: not enough free seats", None, fid)
        reasons[fid] = why or ["Seated together as one family where space allowed"]

    penalty = sum(WEIGHTS[p["kind"]] for p in problems)
    moved = [pid for pid, seat in seats.items() if previous and pid in previous and previous[pid] != seat]
    return {
        "seats": seats,
        "reasons": reasons,
        "problems": problems,
        "confidence": max(35, min(98, 98 - penalty)),
        "movedIds": sorted(moved),
    }
