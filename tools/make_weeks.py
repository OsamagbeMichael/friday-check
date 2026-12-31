"""Makes 50 random weeks with mistakes planted in them, and an answer key for each.

This is a separate program on purpose: it shares the price list with the checker, but none of its rules.
Some mistakes leave no trace in any record, and some harmless things look like mistakes.
A fair test has to include both.  Run: python3 tools/make_weeks.py
"""
import copy
import json
import pathlib
import random

ROOT = pathlib.Path(__file__).resolve().parent.parent
BOOK = json.loads((ROOT / "src/data/prices.json").read_text())
PARTS = [c for c, item in BOOK.items() if "cost" in item]
SUPPLIERS = ["Twelve Elbows Supply", "Bright Flange Wholesale"]
SEED = 20261211


def clean_week(rng):
    """Forty jobs where every record agrees."""
    week = {"visits": [], "notes": [], "bills": [], "invoices": []}
    for i in range(40):
        job, day = 1001 + i, 1 + i // 8
        hours = rng.choice([1, 1, 1.5, 2, 2.5, 3])
        codes = rng.sample(PARTS, rng.choice([0, 1, 1, 1, 2]))
        parts = [{"code": c, "qty": rng.choice([1, 1, 1, 2, 3])} for c in codes]
        week["visits"].append({"job": job, "day": day, "customer": f"Customer {i + 1}", "what": "Visit", "tech": "Tech"})
        week["notes"].append({"job": job, "hours": hours, "parts": parts})
        bought = [p for p in parts if rng.random() < 0.7]
        if bought:
            lines = [{**p, "cost": round(BOOK[p["code"]]["cost"] * rng.uniform(0.98, 1.03))} for p in bought]
            week["bills"].append({"no": f"S{7001 + i}", "supplier": rng.choice(SUPPLIERS), "job": str(job), "lines": lines})
        lines = [{"code": "LAB", "qty": hours, "price": BOOK["LAB"]["price"]}]
        lines += [{**p, "price": BOOK[p["code"]]["price"]} for p in parts]
        week["invoices"].append({"no": str(5001 + i), "jobs": [job], "status": "sent", "lines": lines})
    return week


def records(week, job):
    i = job - 1001
    bill = next((b for b in week["bills"] if b["job"] == str(job)), None)
    invoice = next(v for v in week["invoices"] if job in v["jobs"])
    return week["visits"][i], week["notes"][i], bill, invoice


# Each function changes one job, and returns what a perfect checker would say about it:
# a list of accepted answers. An empty list means "say nothing". None means "didn't fit this job".

def part_left_off(week, job, rng):
    _, note, _, invoice = records(week, job)
    if not note["parts"]:
        return None
    code = rng.choice(note["parts"])["code"]
    invoice["lines"] = [l for l in invoice["lines"] if l["code"] != code]
    return [["missing", job]]


def too_few_billed(week, job, rng):
    _, _, _, invoice = records(week, job)
    line = next((l for l in invoice["lines"] if l["code"] != "LAB" and l["qty"] > 1), None)
    if not line:
        return None
    line["qty"] -= 1
    return [["missing", job]]


def hours_left_off(week, job, rng):
    _, note, _, _ = records(week, job)
    note["hours"] += rng.choice([0.5, 1, 1.5])
    return [["missing", job]]


def never_invoiced(week, job, rng):
    visit, _, _, invoice = records(week, job)
    if visit["day"] > 3:
        return None
    week["invoices"].remove(invoice)
    return [["not_billed", job]]


def draft_never_sent(week, job, rng):
    visit, _, _, invoice = records(week, job)
    if visit["day"] > 3:
        return None
    invoice["status"] = "draft"
    return [["not_sent", job]]


def supplier_billed_twice(week, job, rng):
    _, _, bill, _ = records(week, job)
    if not bill:
        return None
    week["bills"].append({**copy.deepcopy(bill), "no": bill["no"] + "R"})
    return [["double_bill", job]]


def supplier_billed_twice_retyped(week, job, rng):
    """The second copy has a different amount, so it isn't an exact repeat. Asking about it is good enough."""
    _, _, bill, _ = records(week, job)
    if not bill:
        return None
    again = {**copy.deepcopy(bill), "no": bill["no"] + "R"}
    again["lines"][0]["cost"] += 1
    week["bills"].append(again)
    return [["double_bill", job], ["not_noted", job]]


def price_jumped(week, job, rng):
    _, _, bill, _ = records(week, job)
    if not bill:
        return None
    line = bill["lines"][0]
    line["cost"] = round(BOOK[line["code"]]["cost"] * rng.uniform(1.07, 1.3))
    return [["price_up", job]]


def supplier_forgot_job_number(week, job, rng):
    _, _, bill, _ = records(week, job)
    if not bill:
        return None
    bill["job"] = rng.choice(["", "101", "1O" + str(job)[2:]])
    return [["no_job", None]]


def supplier_wrote_wrong_job(week, job, rng):
    _, _, bill, _ = records(week, job)
    if not bill:
        return None
    other = job + 1 if job < 1040 else job - 1
    bill["job"] = str(other)
    return [["not_noted", other]]


def customer_charged_twice(week, job, rng):
    _, _, _, invoice = records(week, job)
    week["invoices"].append({**copy.deepcopy(invoice), "no": invoice["no"] + "R"})
    return [["twice", job]]


def van_part_never_noted(week, job, rng):
    """Fitted, never written down. Nothing in any record changes, so no rule can find it."""
    return [["missing", job]]


def hours_never_noted(week, job, rng):
    """The technician stayed longer and wrote nothing. Also invisible."""
    return [["missing", job]]


def warranty_part(week, job, rng):
    _, note, _, invoice = records(week, job)
    if not note["parts"]:
        return None
    part = note["parts"][0]
    part["warranty"] = True
    invoice["lines"] = [l for l in invoice["lines"] if l["code"] != part["code"]]
    return []


def part_returned(week, job, rng):
    _, _, bill, _ = records(week, job)
    if not bill:
        return None
    line = bill["lines"][0]
    line["qty"] += 1
    week["bills"].append({**bill, "no": bill["no"] + "C", "lines": [{**line, "qty": -1}]})
    return []


def not_due_yet(week, job, rng):
    visit, _, _, invoice = records(week, job)
    if visit["day"] < 4:
        return None
    week["invoices"].remove(invoice)
    return []


def spare_put_on_van(week, job, rng):
    """One extra was bought and put on the van, and nobody wrote that down. Harmless, but it looks wrong."""
    _, _, bill, _ = records(week, job)
    if not bill:
        return None
    bill["lines"][0]["qty"] += 1
    return []


def owner_gave_a_discount(week, job, rng):
    """The owner took an hour off by phone and told nobody. Harmless, but it looks like a missed hour."""
    _, note, _, invoice = records(week, job)
    if note["hours"] < 2:
        return None
    invoice["lines"][0]["qty"] -= 1
    return []


MISTAKES = [
    (part_left_off, 3), (too_few_billed, 1), (hours_left_off, 2), (never_invoiced, 1), (draft_never_sent, 1),
    (supplier_billed_twice, 1), (supplier_billed_twice_retyped, 1), (price_jumped, 1), (supplier_forgot_job_number, 1),
    (supplier_wrote_wrong_job, 1), (customer_charged_twice, 1), (van_part_never_noted, 1), (hours_never_noted, 1),
]
HARMLESS = [(warranty_part, 2), (part_returned, 1), (not_due_yet, 2), (spare_put_on_van, 1), (owner_gave_a_discount, 1)]


def main():
    rng = random.Random(SEED)
    weeks = []
    for _ in range(50):
        week, truth = clean_week(rng), []
        free = list(range(1001, 1041))
        rng.shuffle(free)
        for change, times in MISTAKES + HARMLESS:
            for _ in range(times):
                for job in list(free):
                    accepted = change(week, job, rng)
                    if accepted is None:
                        continue
                    free.remove(job)
                    truth.append({"what": change.__name__, "job": job, "accept": accepted})
                    break
        for bill in week["bills"]:
            rng.shuffle(bill["lines"])
        weeks.append({"week": week, "truth": truth})
    (ROOT / "tools/weeks.json").write_text(json.dumps(weeks, separators=(",", ":")))
    print(f"{len(weeks)} weeks, {len(weeks) * 40} jobs, {sum(bool(t['accept']) for w in weeks for t in w['truth'])} mistakes planted")


if __name__ == "__main__":
    main()
