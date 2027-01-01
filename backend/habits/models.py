from decimal import Decimal

from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models

# The most a single entry, or a goal, may hold. High enough for step counts
# and millilitres, low enough that the year grid never has to render a novel.
MAX_VALUE = Decimal(1_000_000_000)

# Two decimals, because half an hour of sleep and a quarter of a litre are
# ordinary things to track. `MAX_DIGITS` has to hold `MAX_VALUE` plus them.
DECIMAL_PLACES = 2
MAX_DIGITS = 12

# The smallest thing that is still worth storing, and therefore the floor for a
# goal and for a quick-add step.
SMALLEST = Decimal("0.01")

# One wallet cannot track an unbounded number of habits: the year page loads
# every entry of every habit at once.
MAX_HABITS_PER_WALLET = 20

HEX_COLOR = RegexValidator(r"^#[0-9a-fA-F]{6}$", "Colors are six-digit hex, e.g. #198754.")


class Habit(models.Model):
    """
    Something the owner tracks a day at a time. Two flavours, one model:

    - `GOAL` is a daily target, met or not. "6000 steps." A year of squares.
    - `MEASURE` is a reading whose *course* is the point. "Weight." A line,
      where `goal` is a target to move towards.

    Logging, the day editor and the quick-add are shared, which is why they are
    one model and not two.
    """

    GOAL = "goal"
    MEASURE = "measure"

    KINDS = (
        (GOAL, "Daily goal"),
        (MEASURE, "Measurement over time"),
    )

    id = models.AutoField(primary_key=True)
    kind = models.CharField(max_length=8, choices=KINDS, default=GOAL)
    wallet = models.ForeignKey("games.Wallet", on_delete=models.CASCADE, related_name="habits")
    name = models.CharField(max_length=40)
    # Free text shown next to the numbers ("steps", "min", "pages"). Optional,
    # because "10 pushups" reads fine without one.
    unit = models.CharField(max_length=16, blank=True)
    goal = models.DecimalField(
        max_digits=MAX_DIGITS,
        decimal_places=DECIMAL_PLACES,
        default=Decimal(1),
        validators=[MinValueValidator(SMALLEST), MaxValueValidator(MAX_VALUE)],
    )
    # The top of the goal zone, where there is one. With it, `goal` stops being
    # a bar to clear and becomes the bottom of a band: 120 to 140 grams of
    # protein, where 200 misses the day exactly as 100 does. Null for the
    # ordinary "as much as you can" goal, which is most of them.
    goal_max = models.DecimalField(
        max_digits=MAX_DIGITS,
        decimal_places=DECIMAL_PLACES,
        null=True,
        blank=True,
        validators=[MinValueValidator(SMALLEST), MaxValueValidator(MAX_VALUE)],
    )
    # What one tap on the quick-add button adds: 1000 for steps, 1 for glasses
    # of water, 0.5 for half an hour.
    step = models.DecimalField(
        max_digits=MAX_DIGITS,
        decimal_places=DECIMAL_PLACES,
        default=Decimal(1),
        validators=[MinValueValidator(SMALLEST), MaxValueValidator(MAX_VALUE)],
    )
    color = models.CharField(max_length=7, default="#198754", validators=[HEX_COLOR])
    order = models.IntegerField(default=0)
    # The weekdays the goal is not asked on, Monday as 0, e.g. [5, 6] for a
    # habit that rests at the weekend. A schedule rather than a list of dates:
    # a rest day is usually a standing arrangement ("no running on Sundays"),
    # and one kept as a rule needs no upkeep as the weeks go by.
    #
    # It is worth knowing that this reaches backwards as well as forwards:
    # marking Sundays off excuses every Sunday there has ever been, because the
    # grid and the streaks are all read through the rule as it stands now.
    rest_days = models.JSONField(default=list, blank=True)
    # Whether the panel takes a whole row rather than sharing one. A year of
    # squares reads better wide; a habit with little history does not need it.
    wide = models.BooleanField(default=False)
    archived = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("order", "id")
        verbose_name = "Habit"
        verbose_name_plural = "Habits"

    def __str__(self):
        return f"{self.name} ({self.wallet_id})"

    # Filled in by `attach_goals` so a page of habits costs one query instead of
    # one each. `None` means "not loaded"; an empty list means "never changed".
    _timeline = None

    def set_goal_timeline(self, periods):
        self._timeline = None if periods is None else list(periods)

    def goal_timeline(self):
        """Every goal this habit has had, as `(since, goal, goal_max)`, oldest first."""
        if self._timeline is None:
            self.set_goal_timeline(self.goals.values_list("since", "goal", "goal_max"))

        return self._timeline

    def goal_on(self, day):
        """
        The goal as it stood on one day, as `(goal, goal_max)`.

        A habit that has never had its goal moved has no timeline at all, and
        the one it carries now is the one it has always had. Once the goal does
        move, the periods say which was in force when: raising the bar today
        leaves yesterday judged by yesterday's bar, which is the whole point of
        keeping them.
        """
        timeline = self.goal_timeline()

        if not timeline:
            return self.goal, self.goal_max

        chosen = None

        for since, goal, goal_max in timeline:
            if since > day:
                break

            chosen = (goal, goal_max)

        # Older than the first period on record. That period is the earliest
        # goal there is any word of, so it is the best answer for the days
        # before it as well.
        return chosen if chosen is not None else timeline[0][1:]

    def met_by(self, value, day):
        """
        Whether a day's value counts as the goal reached.

        The one place the rule lives, so a zone cannot mean one thing to the
        streaks and another to the grid. The day is part of the question: the
        goal it is measured against is the one that was set at the time.
        """
        goal, goal_max = self.goal_on(day)

        return value >= goal and (goal_max is None or value <= goal_max)

    def json(self):
        return {
            "id": self.id,
            "kind": self.kind,
            "name": self.name,
            "unit": self.unit,
            # Floats on the wire: JSON has no decimal, and two places survive
            # a double intact.
            "goal": float(self.goal),
            "goalMax": float(self.goal_max) if self.goal_max is not None else None,
            "step": float(self.step),
            "color": self.color,
            "restDays": list(self.rest_days or ()),
            # Empty for the great majority of habits, which have only ever had
            # the one goal. The frontend paints each square against the goal of
            # its own day, so it needs the same timeline the streaks are counted
            # from.
            "goals": [
                {"since": since.isoformat(), "goal": float(goal), "goalMax": float(goal_max) if goal_max is not None else None}
                for since, goal, goal_max in self.goal_timeline()
            ],
            "order": self.order,
            "wide": self.wide,
            "archived": self.archived,
            "createdAt": self.created_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
        }


class Entry(models.Model):
    """
    How much of a habit happened on one day. Absent means "nothing logged",
    which the grid paints the same as a zero, so a zero is never stored.
    """

    id = models.AutoField(primary_key=True)
    habit = models.ForeignKey(Habit, on_delete=models.CASCADE, related_name="entries")
    date = models.DateField()
    value = models.DecimalField(
        max_digits=MAX_DIGITS,
        decimal_places=DECIMAL_PLACES,
        default=Decimal(0),
        validators=[MinValueValidator(Decimal(0)), MaxValueValidator(MAX_VALUE)],
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-date",)
        verbose_name = "  Entry"
        verbose_name_plural = "  Entries"
        constraints = (models.UniqueConstraint(fields=("habit", "date"), name="unique_entry_per_habit_and_day"),)

    def __str__(self):
        return f"{self.habit.name}: {self.value} on {self.date}"


class GoalPeriod(models.Model):
    """
    What a habit's goal was, from one day on.

    A goal that is raised should not wipe out the run that was built under the
    old one: six thousand steps was a full day in March, and deciding in June
    that a full day is eight thousand does not unmake March. So a change writes
    a period instead of quietly re-judging every day there has ever been, and
    `Habit.goal_on` reads the answer back.

    Rows exist only for habits whose goal has actually moved, and only for
    daily goals: a measurement's `goal` is a target to steer towards rather
    than a bar a day either clears or does not.
    """

    habit = models.ForeignKey(Habit, on_delete=models.CASCADE, related_name="goals")
    # The first day this goal applied. It runs until the next period begins.
    since = models.DateField()
    goal = models.DecimalField(
        max_digits=MAX_DIGITS,
        decimal_places=DECIMAL_PLACES,
        validators=[MinValueValidator(SMALLEST), MaxValueValidator(MAX_VALUE)],
    )
    goal_max = models.DecimalField(
        max_digits=MAX_DIGITS,
        decimal_places=DECIMAL_PLACES,
        null=True,
        blank=True,
        validators=[MinValueValidator(SMALLEST), MaxValueValidator(MAX_VALUE)],
    )

    class Meta:
        # Oldest first, which is the order `goal_on` walks them in.
        ordering = ("since",)
        verbose_name = " Goal period"
        verbose_name_plural = " Goal periods"
        constraints = (models.UniqueConstraint(fields=("habit", "since"), name="unique_goal_per_habit_and_day"),)

    def __str__(self):
        return f"{self.habit.name}: {self.goal} from {self.since}"


class Recap(models.Model):
    """
    How far a wallet's looks back have got.

    `last_week` is the Monday of the most recent week the owner has been shown.
    A week that has ended and is still ahead of this is one they have not seen,
    which is what makes the recap open by itself exactly once per week, and what
    turns a long absence into a single span rather than a queue of dialogs.

    `last_year` is the same for the years. Null for a wallet that has never been
    asked about one, whose last year is then still waiting to be shown.
    """

    wallet = models.OneToOneField("games.Wallet", on_delete=models.CASCADE, related_name="habit_recap")
    last_week = models.DateField()
    last_year = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        verbose_name = " Recap"
        verbose_name_plural = " Recaps"

    def __str__(self):
        return f"{self.wallet_id} through {self.last_week}"
