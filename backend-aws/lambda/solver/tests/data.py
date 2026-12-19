"""Small builders for solver input, and the 350-person mock wedding."""

import json
from pathlib import Path


def family(fid, **extra):
    return {"familyId": fid, "name": fid, "side": None, "rsvp": "yes", "close": False, **extra}


def person(pid, fid, elder=False, wheelchair=False):
    return {"personId": pid, "familyId": fid, "name": pid, "elder": elder, "wheelchair": wheelchair}


def crowd(fid, count):
    return [person(f"{fid}-{i:02d}", fid) for i in range(count)]


def relation(a, b, kind):
    return {"a": a, "b": b, "type": kind}


def wedding_350():
    raw = json.loads((Path(__file__).parent / "wedding_350.json").read_text())
    families, people = [], []
    for name, side, coming, close, marks in raw["families"]:
        families.append(family(name, side=side, close=close, rsvp="yes" if coming else "no"))
        for i, mark in enumerate(marks):
            people.append(person(f"{name}-{i:02d}", name, elder=mark in "EB", wheelchair=mark in "WB"))
    return families, people, [relation(*r) for r in raw["relations"]]
