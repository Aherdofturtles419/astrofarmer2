# Scale and Units

> Planet sizes, orbit periods, travel times, and the time-scale factor.

**Status:** draft  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-07

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Produces | sizes, gravity, spin and orbits of the Sun, Earth and Moon (data/bodies.csv) | to `star-systems` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->

## Rules and numbers
Anchor: a Mars-equivalent transfer takes about 6 real hours ([0004](../decisions/0004-mars-trip-six-hours.md)). Derive everything else from that.

### Earth (home planet)
Numbers: [`../data/bodies.csv`](../data/bodies.csv), row `earth`.

The size is set by how the climb to orbit feels: **launch to low orbit should take about one minute.**

- Ascent time is roughly √(radius ÷ gravity) for a rocket with thrust-to-weight around 2, since after gravity and drag losses it gains about 1 g of useful speed. For 60 s, radius ÷ gravity ≈ 3,600.
- With the prototype's gravity of 7 m/s², that gives a 30 km radius. Orbital speed at the surface is √(g·R) ≈ 458 m/s.
- One low orbit takes about 6–7 times as long as the climb: about 8 minutes just above the atmosphere.
- The atmosphere is about 10% of the radius (similar in proportion to KSP's Kerbin), so about half the climb is in air and drag and fins matter.
- Δv to orbit is about 600 m/s. This is an estimate, to be checked in the simulation once the new size is in the code.
- The circumference is about 190 km, so walking around the planet isn't a realistic goal.

Earlier values: the prototype used 2.2 km, 7 m/s² and 380 m (a ~12 s climb and a 2.5 min orbit). The handoff estimated 15–20 minute orbits, which would mean a ~150–200 km planet and a ~2.5 minute climb. 0004 doesn't depend on either one.

Making rockets punchier (higher thrust-to-weight) shortens the climb without changing the planet; that is tuned in rocket parts, not here.

### The Moon
Numbers: [`../data/bodies.csv`](../data/bodies.csv), row `moon`.

- **Size:** the real Moon's ratios to Earth: radius 27.3% (8.2 km) and surface gravity 16.5% (about 1.16 m/s²). This also keeps the real mass ratio of about 1/81.
- **Distance:** set by trip time. **A minimum-energy trip from low Earth orbit to the Moon takes about 30 minutes.** That puts the Moon about 222 km from Earth's centre, about 7.4 Earth radii. The real Moon is at 60 Earth radii, but at that distance the trip would take about 10 hours, longer than the 6-hour Mars trip ([0004](../decisions/0004-mars-trip-six-hours.md)).
- **What follows:** the Moon goes round Earth in about 2.3 hours, so it visibly moves across the sky during a session. In Earth's sky it is about 4.9° wide, roughly ten times the real Moon, which suits the concept art. Its sphere of influence reaches about 38 km from its centre.
- **Low Moon orbit:** about 10 minutes at about 97 m/s. Climbing to it takes about 1.5 minutes at a thrust-to-weight ratio of 2, using the same estimate as Earth.
- Faster trips are possible by spending more Δv; 30 minutes is the cheap route.

### The Sun and Earth's year
Numbers: [`../data/bodies.csv`](../data/bodies.csv), rows `sun` and `earth`.

- **Earth's year: 8.5 hours.** This follows from the 6-hour Mars trip ([0004](../decisions/0004-mars-trip-six-hours.md)), with Mars at its real distance ratio of 1.52× Earth's: a minimum-energy trip takes about 71% of the home year. Check: 6.0 h.
- **Earth–Sun distance: 5,000 km.** This fixes the Sun's gravity (μ ≈ 5.27 × 10¹² m³/s²), about 840 times Earth's mass where the real Sun is about 333,000 times. Nothing on screen shows this; it is part of the cheated scale.
- **Why 5,000 km:** the farther the Sun, the smaller Earth's sphere of influence. At 5,000 km it reaches about 340 km, which leaves room for the Moon (222 km away, with its own ~38 km sphere). Beyond about 20,000 km the Moon would fall outside it.
- **The Sun's size: 213 km radius.** At 5,000 km it looks 4.9° wide from Earth, exactly the Moon's size, so total solar eclipses happen, as in real life. Real ratios can't all hold: at Earth's size ratio the Sun would nearly reach Earth's orbit, and at its real size compared with Earth's orbit it would be smaller than Earth. Its surface gravity comes out at about 116 m/s².
- **Mars launch windows** (for later milestones): Mars's year is about 16 h, so Earth lines up with Mars every **~18.1 hours**. Each window comes about 6 hours earlier on the clock than the one before and repeats about every 3 days. Many fall at night, which later systems (autopilot, notifications) must handle.

### Spheres of influence
Each body's sphere of influence uses the standard formula: radius = orbit distance × (body's μ ÷ parent's μ)^0.4. Inside it, only that body's gravity is used (patched conics, [0003](../decisions/0003-orbits-on-rails.md)).

- Earth: ~340 km from Earth's centre.
- Moon: ~38 km from the Moon's centre. It sits well inside Earth's sphere (the Moon's far edge is at ~260 km).

### Earth's spin
Earth spins once an hour ([0008](../decisions/0008-earth-spins-once-an-hour.md)); the number is `rotation_period_s` in [`../data/bodies.csv`](../data/bodies.csv).

- Visible day (sunrise to sunrise): about 68 minutes, since Earth also goes round the Sun.
- Ground speed: about 52 m/s (188 km/h). In 2D every point on the surface moves at this speed.
- Low orbital speed: about 437 m/s just above the air (33 km), and 458 m/s skimming the surface.
- Launching with the spin needs about 385 m/s on top of the ground's own speed; launching against it, about 490 m/s.
- Stationary orbit: about 127 km from Earth's centre.

### The Moon's spin
The Moon is tidally locked, like the real one: it spins once per orbit (~2.3 h), so the same face always points at Earth. From the near side, Earth stays at one spot in the sky. The visible day on the Moon is about 3.15 h, and its ground moves at about 6 m/s.

### The cheated scale
Only the planets, distances and times are shrunk. **Everything the player builds or walks past is real-sized:** the astronaut (1.8 m), rocket parts, buildings and trees. Sizes go in [`../data/sizes.csv`](../data/sizes.csv), and part sizes in [`../data/parts.csv`](../data/parts.csv).

- The camera zooms in for walking and out for flying, so the astronaut doesn't have to be readable when a whole rocket fills the screen. When zoomed out, a marker shows where they are.
- Earth is about 200× smaller than the real one, while things on it are full size. That is the cheat.
- These are starting values. The developer expects to tune them once they are seen on the phone.
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
