# OpenFit

OpenFit tracks fitness activity and supports self-hosted access through email/password and identity providers.

## Language

### Training records

**Personal record**:
The best value an exercise has reached on one record metric, credited to the earliest finished session that reached it. The metrics are heaviest weight, best estimated 1RM and best set volume; only least assistance for an **Assisted exercise**; or heaviest added weight and most reps for a **Bodyweight exercise**. Each record metric has its own holder; a session sets a personal record when it takes any of them.
_Avoid_: Best, max, PR badge

**Qualifying set**:
A completed set in a finished session that is not a warmup set, counts its reps in repetitions, and has a positive number of reps and a positive load or assistance in lb or kg. A **Bodyweight exercise**'s set needs no added weight, except to set the heaviest added weight record. Only qualifying sets can set a personal record; kg and lb are compared as the same load.
_Avoid_: Valid set, counted set

**Warmup set**:
A set logged as preparation rather than as an attempt. It counts toward volume but never toward a personal record.

**Baseline session**:
The first finished session in which a user performs an exercise. It establishes that exercise's personal records without counting as setting any.
_Avoid_: First PR

**Session body weight**:
The user's body weight recorded on one session, used for that session's volume. It starts as a copy of the profile's (an imported session has the file's, or none) and never follows later profile changes.
_Avoid_: Current weight, weigh-in

### Exercises

**Exercise catalog**:
The repository-owned collection of default exercises, reference taxonomies (muscles, equipment, categories), instructions, and illustrations shipped with OpenFit.
_Avoid_: Seed data, default workout data

**Built-in exercise**:
A shared exercise provided by the **Exercise catalog** and available to every user on an OpenFit instance.
_Avoid_: Default exercise, seed exercise, system workout

**Instance exercise**:
A shared exercise created by an administrator on a specific OpenFit instance, available to every user there and managed outside the **Exercise catalog**.
_Avoid_: Admin exercise, global custom exercise

**Archived exercise**:
An exercise an administrator or user removed, or the **Exercise catalog** retired, kept on an OpenFit instance but hidden from browsing and selection so that workout history and routines stay intact. A **Built-in exercise** is always archived rather than deleted; an **Instance exercise** or **Custom exercise** is archived only if a workout set uses it.
_Avoid_: Soft-deleted exercise, hidden exercise

**Custom exercise**:
A private exercise created by an individual user for their own training, separate from the **Exercise catalog**.
_Avoid_: User exercise, personal workout

**Training type**:
A built-in exercise that is a particular way of doing another one, such as Tempo Run for Running. It shares that exercise's illustration unless it has its own.
_Avoid_: Session type, workout type, variation

**Load type**:
What the weight logged for an exercise means: external load being lifted, assistance that makes the movement easier, or weight added to the user's body.
_Avoid_: Weight type, exercise type

**Assisted exercise**:
An exercise whose logged weight is assistance, so less is better. It is a separate exercise from its unassisted version.
_Avoid_: Negative weight, counterweight exercise

**Unassisted version**:
The exercise an **Assisted exercise** works towards, linked from it. Several assisted exercises can share one, and each exercise keeps its own history and personal records.
_Avoid_: Parent exercise, base exercise, variation

**Bodyweight exercise**:
An exercise that lifts the user's whole body, so its logged weight is only what is added to it. Plain and weighted sets belong to the same exercise.
_Avoid_: Weighted exercise, no-equipment exercise

### Access

**First-user bootstrap**:
The initial setup opportunity while no OpenFit user exists, during which the first user can register despite registration restrictions and becomes an administrator.
_Avoid_: Registration bypass

**Registration policy**:
The rules governing creation of new OpenFit users through email/password, social login, or OIDC, including first-user bootstrap. An explicitly opted-in OIDC provider permits account creation even when general registration is disabled; an unrecognized creation origin does not confer permission.
_Avoid_: Sign-in policy

**Provider status**:
The public description of configured sign-in choices and currently available registration opportunities. Unavailable provider status is distinct from disabled registration and does not grant registration permission.
_Avoid_: Provider credentials

**Login flow**:
An OpenFit sign-in or registration attempt, from choosing email/password or an identity provider to obtaining a usable session or beginning an identity-provider redirect.
_Avoid_: Session refresh
