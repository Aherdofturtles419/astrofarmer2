# Systems Map

How the systems connect. Built from the **Consumes / Produces** table in each system doc; when a table changes, update this diagram.

**Last synced with the system docs:** 2026-12-10 (milestone 1 systems, plus `colonies` and its flows; other systems still at *idea* have no flows of their own yet)

```mermaid
flowchart LR
  platform["platform"] -->|"the device clock, through now()"| time_and_simulation["time-and-simulation"]
  platform["platform"] -->|"device storage"| persistence["persistence"]
  platform["platform"] -->|"touch and keyboard input"| ui_mobile["ui-mobile"]
  scale_and_units["scale-and-units"] -->|"sizes, gravity, spin and orbit…"| star_systems["star-systems"]
  galaxy_generation["galaxy-generation"] -->|"real and generated star system…"| star_systems["star-systems"]
  persistence["persistence"] -->|"galaxy seed"| galaxy_generation["galaxy-generation"]
  persistence["persistence"] -->|"saved clock and event queue"| time_and_simulation["time-and-simulation"]
  persistence["persistence"] -->|"saved vessels"| orbits_and_flight["orbits-and-flight"]
  persistence["persistence"] -->|"saved astronaut"| astronaut["astronaut"]
  persistence["persistence"] -->|"design library"| vehicle_assembly["vehicle-assembly"]
  persistence["persistence"] -->|"saved game mode and creative s…"| progression["progression"]
  time_and_simulation["time-and-simulation"] -->|"clock and event queue to save"| persistence["persistence"]
  time_and_simulation["time-and-simulation"] -->|"universe time"| star_systems["star-systems"]
  time_and_simulation["time-and-simulation"] -->|"universe time"| climate_and_weather["climate-and-weather"]
  time_and_simulation["time-and-simulation"] -->|"universe time"| orbits_and_flight["orbits-and-flight"]
  time_and_simulation["time-and-simulation"] -->|"universe time and warp speed"| ui_mobile["ui-mobile"]
  star_systems["star-systems"] -->|"body descriptions"| planets_and_terrain["planets-and-terrain"]
  star_systems["star-systems"] -->|"body positions, gravity"| orbits_and_flight["orbits-and-flight"]
  star_systems["star-systems"] -->|"the Sun's direction and eclipses"| climate_and_weather["climate-and-weather"]
  star_systems["star-systems"] -->|"gravity"| astronaut["astronaut"]
  star_systems["star-systems"] -->|"bodies and their orbits for th…"| ui_mobile["ui-mobile"]
  planets_and_terrain["planets-and-terrain"] -->|"ground height and slope, water…"| orbits_and_flight["orbits-and-flight"]
  planets_and_terrain["planets-and-terrain"] -->|"ground height and slope, water"| astronaut["astronaut"]
  planets_and_terrain["planets-and-terrain"] -->|"atmosphere settings"| climate_and_weather["climate-and-weather"]
  climate_and_weather["climate-and-weather"] -->|"sky and sunlight colours"| planets_and_terrain["planets-and-terrain"]
  climate_and_weather["climate-and-weather"] -->|"sunlight colour for drawing ve…"| orbits_and_flight["orbits-and-flight"]
  climate_and_weather["climate-and-weather"] -->|"sunlight colour for drawing th…"| astronaut["astronaut"]
  rocket_parts["rocket-parts"] -->|"part definitions"| vehicle_assembly["vehicle-assembly"]
  rocket_parts["rocket-parts"] -->|"part numbers"| orbits_and_flight["orbits-and-flight"]
  progression["progression"] -->|"game mode"| vehicle_assembly["vehicle-assembly"]
  progression["progression"] -->|"creative settings"| orbits_and_flight["orbits-and-flight"]
  progression["progression"] -->|"whether pause, warp and skip a…"| time_and_simulation["time-and-simulation"]
  progression["progression"] -->|"game mode and creative setting…"| persistence["persistence"]
  vehicle_assembly["vehicle-assembly"] -.->|"launch"| orbits_and_flight["orbits-and-flight"]
  vehicle_assembly["vehicle-assembly"] -->|"design library to save"| persistence["persistence"]
  vehicle_assembly["vehicle-assembly"] -.->|"astronaut put by the VAB when …"| astronaut["astronaut"]
  astronaut["astronaut"] -.->|"enter the VAB"| vehicle_assembly["vehicle-assembly"]
  vehicle_assembly["vehicle-assembly"] -.->|"launched with the astronaut a…"| astronaut["astronaut"]
  astronaut["astronaut"] -.->|"board a vessel"| orbits_and_flight["orbits-and-flight"]
  astronaut["astronaut"] -->|"astronaut to save"| persistence["persistence"]
  astronaut["astronaut"] -->|"astronaut position"| ui_mobile["ui-mobile"]
  orbits_and_flight["orbits-and-flight"] -.->|"vessel landed"| astronaut["astronaut"]
  orbits_and_flight["orbits-and-flight"] -.->|"scheduled events"| time_and_simulation["time-and-simulation"]
  orbits_and_flight["orbits-and-flight"] -->|"vessels to save"| persistence["persistence"]
  orbits_and_flight["orbits-and-flight"] -->|"vessel readouts, predicted pat…"| ui_mobile["ui-mobile"]
  ui_mobile["ui-mobile"] -->|"flight controls"| orbits_and_flight["orbits-and-flight"]
  ui_mobile["ui-mobile"] -->|"walking controls"| astronaut["astronaut"]
  ui_mobile["ui-mobile"] -->|"editor input"| vehicle_assembly["vehicle-assembly"]
  ui_mobile["ui-mobile"] -.->|"pause, warp, skip"| time_and_simulation["time-and-simulation"]
  ui_mobile["ui-mobile"] -.->|"switch save slot, export, import"| persistence["persistence"]
  ui_mobile["ui-mobile"] -.->|"change mode, creative settings"| progression["progression"]
  progression["progression"] -->|"game mode and creative settin…"| ui_mobile["ui-mobile"]
  persistence["persistence"] -->|"saved colonies"| colonies["colonies"]
  time_and_simulation["time-and-simulation"] -->|"universe time; catch-up (advan…"| colonies["colonies"]
  star_systems["star-systems"] -->|"the place kind of a body (plan…"| colonies["colonies"]
  construction["construction"] -.->|"colony buildings finished (hab…"| colonies["colonies"]
  production["production"] -->|"supply rates from the colony's…"| colonies["colonies"]
  logistics["logistics"] -->|"supplies delivered (food, wate…"| colonies["colonies"]
  colonies["colonies"] -->|"colonies to save"| persistence["persistence"]
  colonies["colonies"] -.->|"scheduled events: a supply run…"| time_and_simulation["time-and-simulation"]
  colonies["colonies"] -.->|"tier reached"| progression["progression"]
  colonies["colonies"] -->|"demand for supplies at each co…"| logistics["logistics"]
  colonies["colonies"] -->|"land used and waste made"| ecosystem["ecosystem"]
  colonies["colonies"] -->|"colony population, needs and s…"| ui_mobile["ui-mobile"]
```

Solid arrows are data; dotted arrows are events.

## Flows

| From | To | What | Kind (resource / data / event) |
|---|---|---|---|
| platform | time-and-simulation | the device clock, through now() | data |
| platform | persistence | device storage (IndexedDB) | data |
| platform | ui-mobile | touch and keyboard input | data |
| scale-and-units | star-systems | sizes, gravity, spin and orbits of the Sun, Earth and Moon (data/bodies.csv) | data |
| galaxy-generation | star-systems | real and generated star systems, in the body format | data |
| persistence | galaxy-generation | galaxy seed | data |
| persistence | time-and-simulation | saved clock and event queue | data |
| persistence | orbits-and-flight | saved vessels | data |
| persistence | astronaut | saved astronaut | data |
| persistence | vehicle-assembly | design library | data |
| persistence | progression | saved game mode and creative settings | data |
| time-and-simulation | persistence | clock and event queue to save | data |
| time-and-simulation | star-systems | universe time | data |
| time-and-simulation | climate-and-weather | universe time | data |
| time-and-simulation | orbits-and-flight | universe time; catch-up (advance from, to) | data |
| time-and-simulation | ui-mobile | universe time and warp speed | data |
| star-systems | planets-and-terrain | body descriptions | data |
| star-systems | orbits-and-flight | body positions, gravity (μ), spheres of influence; sunlight and eclipses | data |
| star-systems | climate-and-weather | the Sun's direction and eclipses | data |
| star-systems | astronaut | gravity; the Sun's direction | data |
| star-systems | ui-mobile | bodies and their orbits for the map | data |
| planets-and-terrain | orbits-and-flight | ground height and slope, water, air density | data |
| planets-and-terrain | astronaut | ground height and slope, water | data |
| planets-and-terrain | climate-and-weather | atmosphere settings | data |
| climate-and-weather | planets-and-terrain | sky and sunlight colours | data |
| climate-and-weather | orbits-and-flight | sunlight colour for drawing vessels | data |
| climate-and-weather | astronaut | sunlight colour for drawing the astronaut | data |
| rocket-parts | vehicle-assembly | part definitions (data/parts.csv) | data |
| rocket-parts | orbits-and-flight | part numbers: mass, thrust, fuel, electricity, crash speed, drawing | data |
| progression | vehicle-assembly | game mode: free parts, editor anywhere | data |
| progression | orbits-and-flight | creative settings: infinite fuel and power, auto-delete debris | data |
| progression | time-and-simulation | whether pause, warp and skip are allowed | data |
| progression | persistence | game mode and creative settings to save | data |
| progression | ui-mobile | game mode and creative settings, to show in the ☰ menu | data |
| vehicle-assembly | orbits-and-flight | launch: a new vessel on the pad; recover a vessel | event |
| vehicle-assembly | persistence | design library to save | data |
| vehicle-assembly | astronaut | astronaut put by the VAB when their vessel is recovered | event |
| astronaut | vehicle-assembly | enter the VAB | event |
| vehicle-assembly | astronaut | launched with the astronaut aboard | event |
| astronaut | orbits-and-flight | board a vessel; get out | event |
| astronaut | persistence | astronaut to save (name, position) | data |
| astronaut | ui-mobile | astronaut position; context buttons | data |
| orbits-and-flight | astronaut | vessel landed (can get out); vessel destroyed with the astronaut inside | event |
| orbits-and-flight | time-and-simulation | scheduled events: background flight results, battery full | event |
| orbits-and-flight | persistence | vessels to save (parts, state, controls, nodes) | data |
| orbits-and-flight | ui-mobile | vessel readouts, predicted paths, ghosts, maneuver nodes | data |
| ui-mobile | orbits-and-flight | flight controls: throttle, turn, stage, SAS, nodes; switch vessel | data |
| ui-mobile | astronaut | walking controls | data |
| ui-mobile | vehicle-assembly | editor input | data |
| ui-mobile | time-and-simulation | pause, warp, skip | event |
| ui-mobile | persistence | switch save slot, export, import | event |
| ui-mobile | progression | change mode, creative settings | event |
| persistence | colonies | saved colonies | data |
| time-and-simulation | colonies | universe time; catch-up (advance from, to) | data |
| star-systems | colonies | the place kind of a body (planet, moon, black hole system, pulsar system…) | data |
| construction | colonies | colony buildings finished (habitats, farms, life support) | event |
| production | colonies | supply rates from the colony's own machines (food, water, air, power) | data |
| logistics | colonies | supplies delivered (food, water, air, materials, colonists) | resource |
| colonies | persistence | colonies to save | data |
| colonies | time-and-simulation | scheduled events: a supply runs out, a colony fills up, a tier is reached | event |
| colonies | progression | tier reached | event |
| colonies | logistics | demand for supplies at each colony | data |
| colonies | ecosystem | land used and waste made | data |
| colonies | ui-mobile | colony population, needs and stage, to show and draw | data |
