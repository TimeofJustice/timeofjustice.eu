"""
A year, looked back on.

The weekly recap is owed once and then gone. This one is the opposite: it is
there for every year that has ended and holds anything, whenever it is asked
for. It opens by itself once, which `views.owed_year` sees to.
"""

from collections import Counter
from datetime import date, timedelta
from itertools import pairwise

from django.db.models import Max, Min
from django.http.response import JsonResponse
from django.utils import timezone

from games.decorators import wallet_api_required
from games.wallet import get_wallet
from habits.models import Entry, Habit
from habits.views import FIRST_YEAR, attach_goals, entries_between, habit_span, longest_run

# What earns each of the characters a year can end on. The first that fits is
# the one that is given, so the rarer ones are asked about first.
MACHINE_RATE = 0.8
MARATHON_DAYS = 30
COMEBACK_PAUSE = 21
COMEBACK_RETURN = 14
EXPLORER_HABITS = 6
# By how much one half of something has to outdo the other to be worth a name.
LEAN = 1.25
# Below this many goal-days, a rate is luck rather than character.
ENOUGH = 40


def lifetimes(wallet, habits):
    """
    When each habit was there to be kept, as `{habit id: (first, last)}`.

    A habit taken up in September did not miss the spring, and one that was
    archived in June is not missing the autumn. Without this a year would be
    judged by days on which nobody had asked for anything.
    """
    logged = {
        habit_id: (first, last)
        for habit_id, first, last in Entry.objects.filter(habit__wallet=wallet).values_list("habit_id").annotate(first=Min("date"), last=Max("date"))
    }

    spans = {}

    for habit in habits:
        if habit.id not in logged:
            continue

        first, last = logged[habit.id]
        created = timezone.localtime(habit.created_at).date()

        # Created is the earlier of the two unless days were filled in after the fact.
        spans[habit.id] = (min(first, created), last if habit.archived else date.max)

    return spans


def tally(habits, spans, entries, start, end):
    """
    The span counted day by day: what was asked, what was met, and when.

    One walk for everything that has a day in it, because the heatmap, the
    months and the weekdays are the same question asked at different distances.
    """
    goals = [habit for habit in habits if habit.kind == Habit.GOAL]
    done = Counter()
    months = [{"done": 0, "possible": 0, "logged": 0} for _ in range(12)]
    weekdays = [{"done": 0, "possible": 0, "logged": 0} for _ in range(7)]
    asked = Counter()
    levels = []
    active = []
    perfect = 0

    for offset in range((end - start).days + 1):
        day = start + timedelta(days=offset)
        logged = sum(1 for values in entries.values() if values.get(day))
        met = 0
        owed = 0

        for habit in goals:
            first, last = spans[habit.id]
            value = entries.get(habit.id, {}).get(day)
            hit = value is not None and habit.met_by(value, day)

            # Kept on a day off, or on one before it was asked for, still counts
            # as kept. It is only never counted as missed.
            excused = day.weekday() in (habit.rest_days or ()) or not first <= day <= last

            if hit:
                met += 1
                done[habit.id] += 1

            if hit or not excused:
                owed += 1
                asked[habit.id] += 1

        for bucket in (months[day.month - 1], weekdays[day.weekday()]):
            bucket["done"] += met
            bucket["possible"] += owed
            bucket["logged"] += logged

        if logged:
            active.append(day)

        if met and met == owed:
            perfect += 1

        # Anything at all is the faintest square, everything asked is the full
        # one. A day with only a measurement on it had nothing else to give.
        levels.append((1 + 4 * met // owed if owed else 5) if logged else 0)

    return {
        "done": sum(done.values()),
        "possible": sum(asked.values()),
        "perDone": done,
        "perAsked": asked,
        "months": months,
        "weekdays": weekdays,
        "levels": levels,
        "active": active,
        "perfect": perfect,
    }


def habit_year(habit, values, start, end, counted, carried):
    """One habit's share of the year, in the shape the weekly recap uses too."""
    part = habit_span(habit, values, start, end, carried)
    logged = sorted(values.items())

    best = None
    run = None

    if habit.kind == Habit.GOAL:
        # More is not better inside a zone, so its highest day is no record.
        if habit.goal_max is None:
            day, value = max(logged, key=lambda entry: entry[1])
            best = {"date": day.isoformat(), "value": float(value)}

        met = {day for day, value in logged if habit.met_by(value, day)}
        longest = longest_run(met, set(habit.rest_days or ()))

        if longest:
            run = {"days": longest[0], "start": longest[1].isoformat(), "end": longest[2].isoformat()}

    return (
        habit.json()
        | part
        | {
            # The days themselves are only drawn for a measurement, as its line.
            "values": part["values"] if habit.kind == Habit.MEASURE else {},
            "possible": counted["perAsked"][habit.id],
            "best": best,
            "run": run,
            "first": float(carried if carried is not None else logged[0][1]) if habit.kind == Habit.MEASURE else None,
        }
    )


def character_of(counted, habits, longest):
    """
    What kind of year it was, as the key of a name for it.

    Every one of them is a compliment. Somebody who has opened this already knows
    what they did not do.
    """
    done, possible = counted["done"], counted["possible"]
    active = counted["active"]
    weekdays = counted["weekdays"]
    months = [month["done"] for month in counted["months"]]

    def rate(buckets):
        asked = sum(bucket["possible"] for bucket in buckets)

        return sum(bucket["done"] for bucket in buckets) / asked if asked else 0

    pause = max(((after - before).days - 1 for before, after in pairwise(active)), default=0)
    returned = 0

    for index, (before, after) in enumerate(pairwise(active)):
        if (after - before).days - 1 >= COMEBACK_PAUSE:
            returned = len(active) - index - 1

    if done >= ENOUGH and done / possible >= MACHINE_RATE:
        return "machine"

    if longest >= MARATHON_DAYS:
        return "marathon"

    if pause >= COMEBACK_PAUSE and returned >= COMEBACK_RETURN:
        return "comeback"

    if done >= ENOUGH and rate(weekdays[5:]) > rate(weekdays[:5]) * LEAN:
        return "weekend"

    if done >= ENOUGH and sum(months[6:]) > sum(months[:6]) * LEAN and sum(months[:6]):
        return "finisher"

    if len(habits) >= EXPLORER_HABITS:
        return "explorer"

    return "steady"


def year_recap_for(wallet, year, today):
    """
    Everything the year's look back is built from.

    None for a year with nothing in it, and for one that is not over: a year
    still being lived has not said its last word about any of this.
    """
    # Before `date` is asked for it: a year typed into the URL can be anything.
    if not FIRST_YEAR <= year < today.year:
        return None

    start, end = date(year, 1, 1), date(year, 12, 31)
    entries = entries_between(wallet, start, end)

    if not entries:
        return None

    everything = attach_goals(Habit.objects.filter(wallet=wallet))
    spans = lifetimes(wallet, everything)

    # Only what was actually kept this year. One that was archived before it, or
    # thought up and never begun, has no part in it.
    habits = [habit for habit in everything if habit.id in entries]
    counted = tally(habits, spans, entries, start, end)

    carried = dict(
        Entry.objects.filter(habit__in=habits, habit__kind=Habit.MEASURE, date__lt=start).order_by("date").values_list("habit_id", "value"),
    )

    parts = [habit_year(habit, entries[habit.id], start, end, counted, carried.get(habit.id)) for habit in habits]
    longest = max((part["run"]["days"] for part in parts if part["run"]), default=0)

    before_start, before_end = date(year - 1, 1, 1), date(year - 1, 12, 31)
    before = entries_between(wallet, before_start, before_end)
    previous = None

    if before:
        then = tally([habit for habit in everything if habit.id in before], spans, before, before_start, before_end)
        previous = {"done": then["done"], "possible": then["possible"], "activeDays": len(then["active"]), "perfectDays": then["perfect"]}

    return {
        "year": year,
        "days": (end - start).days + 1,
        "levels": counted["levels"],
        "months": counted["months"],
        "weekdays": counted["weekdays"],
        "habits": parts,
        "totals": {
            "done": counted["done"],
            "possible": counted["possible"],
            "activeDays": len(counted["active"]),
            "perfectDays": counted["perfect"],
        },
        "previous": previous,
        "character": character_of(counted, habits, longest),
    }


@wallet_api_required
def year_recap(request, year):
    """A year looked back on. Null for one that is empty or not over yet."""
    return JsonResponse({"recap": year_recap_for(get_wallet(request), int(year), timezone.now().date())})
