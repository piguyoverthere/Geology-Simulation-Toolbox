# The geology behind the simulation

> **A toy, not a scientific instrument.** This page explains the ideas the simulation is *inspired
> by*, not what it faithfully computes. Every constant in the code was chosen because it looked
> right on screen; the processes are caricatures of the real ones, run on a coarse grid at a speed
> no real landscape moves at. Read it as the reasoning behind a sandbox, and don't take any of its
> numbers, rates or results as geology.

Erosion is the process of breaking rock down and moving the pieces somewhere else. It has three
parts that this sandbox models:

1. **Weathering** breaks rock into smaller pieces (frost, roots, chemistry, rain impact).
2. **Transport** moves those pieces downhill (gravity, running water, wind, ice).
3. **Deposition** drops them when the transporting agent loses energy.

Every landform you sculpt sits between two opposing forces. Uplift (tectonics, or the Raise
tool) builds relief, and erosion tears it down. Gravity always wins in the end, so a landscape left
alone slowly turns into a low plain (geologists call this a *peneplain*).

---

## 1. Running water: the virtual-pipe model (`src/sim/water.js`)

**Real world.** Rain that doesn't soak in runs off as sheet flow, collects into rills, then
gullies, streams and rivers. Faster water carries more sediment. A river's *transport capacity*
grows roughly with flow speed and slope. Where a river speeds up (on steep ground) it cuts down into
its bed. Where it slows (entering a lake, the sea, or a flat valley) it drops its load. That is
how **deltas**, **alluvial fans** and **floodplains** form.

**Simulation.** Each grid cell is a water column linked to its four neighbours by virtual pipes.
Water accelerates through a pipe in proportion to the difference in water-surface height
(`ground + water`). That one rule makes water flow downhill, fill basins into lakes, spill over
their rims, and gather into channels. From the flow we get a velocity per cell, and then:

```
capacity = Kc · sin(slope) · speed · depthFactor
if sediment < capacity:  erode   Ks · (capacity − sediment) · erodibility
else:                    deposit Kd · (sediment − capacity)
```

Suspended sediment is carried along with the velocity field. When a puddle evaporates completely,
whatever it carried settles out, which is why dried lakes leave flat lake beds.

**Try it.** Drop a **Spring** on a mountain and watch it find a path, pool in a basin, overflow
and cut a notch in the rim. Switch to **Overlays → Erosion / deposition**: the channel shows red
(cut) and the lake bed shows blue (filled).

> Model: Mei, Decaudin & Hu, *Fast Hydraulic Erosion Simulation and Visualization on GPU* (2007).

---

## 2. Long-term rainfall: droplet erosion (`src/sim/droplet.js`)

**Real world.** Over thousands of years, countless rainstorms carve a landscape's drainage
network. Valleys deepen and branch upstream (*headward erosion*), ridges sharpen between them, and
sediment collects in valley floors.

**Simulation.** Instead of simulating water as a fluid, we release thousands of individual
raindrops. Each one rolls downhill with a bit of momentum, picks up sediment while it is moving fast
and going downhill, and drops it when it slows or climbs into a pit. A single droplet stands for
centuries of rain on that spot. This is much faster than the fluid model for big time spans, but it
has no lakes and no visible water.

**Try it.** Press **Erode ×50k drops** on the *Ridged mountains* preset. The smooth noise turns
into branching valleys with sharp ridges and sediment-filled valley floors.

> Model: Hans Theobald Beyer, *Implementation of a method for hydraulic erosion* (2015).

---

## 3. Landslides and scree: thermal erosion (`src/sim/thermal.js`)

**Real world.** Loose material can only pile up so steeply before it slides. That maximum is the
**angle of repose**, about 30–40° for dry rubble (like a sand pile's sides). Frost wedging keeps
prying blocks off cliffs, which tumble down and collect as **talus/scree slopes** at the base.
Solid, hard rock can hold much steeper faces than loose or soft rock.

**Simulation.** For every cell, if the slope to any neighbour is steeper than the repose angle, a
fraction of the excess height moves down to the lower neighbours. Repeat until everything is
stable. With rock types on, harder rock gets a steeper limit.

**Rain and big landslides** (`src/sim/landslides.js`). Water in the ground pushes grains apart
and cancels much of their friction, so saturated slopes fail at far gentler angles: that's why
most landslides strike during or right after heavy rain. The stable angle here drops by up to 45%
(the **Rain weakening** slider) as ground saturates, and the sim keeps scanning for steep, tall,
soaked slopes. When one fails, a spoon-shaped section of hillside detaches and pours downhill as a
debris avalanche that strips plants and soil and spreads into a debris fan. Where relief is large
it can be a **sector collapse** that takes out a whole mountain flank. In a test on the mountains
map, heavy rain set off 57 big slides (2 flank collapses) where dry weather set off one.
**Inspect** shows each spot's saturation and how close its slope is to failing.

**Try it.** Raise a tall spike with a small brush, then use **Crumble** on it, or set the
**Repose angle** to 20° and watch the whole landscape slump.

---

## 4. Rock types: differential erosion (`src/core/rocks.js`)

**Real world.** Bedrock is not one material. Granite and basalt are tough; shale crumbles. Where
soft rock wears away faster than the hard rock beside or above it, the hard rock is left standing
as ridges, ledges, caprock, mesas and hoodoos. This is **differential erosion**, and it's why
the Grand Canyon has stepped walls and why granite so often forms the highest peaks.

**Simulation.** Each map is divided into geological **provinces**, each with its own rocks:

| Province | Rocks | Story |
| --- | --- | --- |
| Sedimentary basin | sandstone, shale, limestone, conglomerate | layers laid down by seas, rivers and deltas |
| Volcanic plateau | basalt (mostly), andesite, rhyolite | stacked lava flows |
| Plutonic core | granite | magma that cooled slowly underground, now exposed under high ground |
| Metamorphic belt | gneiss, schist, marble | rock baked and squeezed around the granite |
| Stratovolcano (volcano preset) | basalt base, andesite flanks, rhyolite summit | lava gets more silica-rich over a volcano's life |

| Rock | Hardness | Soil it weathers into |
| --- | --- | --- |
| Granite | 0.98 | acidic |
| Basalt | 0.90 | fertile, base-rich |
| Gneiss | 0.88 | acidic |
| Andesite | 0.82 | slightly base-rich |
| Rhyolite | 0.72 | acidic |
| Limestone | 0.60 | alkaline |
| Marble | 0.55 | alkaline |
| Sandstone | 0.45 | acidic |
| Schist | 0.40 | slightly acidic |
| Conglomerate | 0.35 | slightly acidic |
| Tuff | 0.18 | near neutral |
| Shale | 0.08 | neutral |

Layered provinces are three-dimensional: which rock is at the surface depends on the current
ground height, so as rivers cut down they expose the layers underneath. The layers dip and
fold, so they wander across the landscape instead of tracing contour lines. Hardness scales how
fast water erodes the rock and how steep it can stand before sliding. **Hardness contrast** sets
how much the rocks differ.

**Try it.** Choose **Overlays → Rock type** to see the geological map, or untick **Show
vegetation** to see the bare rock in the natural view. Run **Erode ×50k drops** with high
hardness contrast and watch granite and basalt stand up as ridges while shale valleys open
between them. Hover with **Inspect** to read the bedrock and province anywhere.

---

## 5. Volcanoes and intrusions (`src/sim/volcanism.js`)

**Real world.** How a volcano behaves depends mostly on how much silica its magma holds:

| Magma | Lava | Eruption style | Landform |
| --- | --- | --- | --- |
| Basaltic (low silica) | hot, runny | gentle fountains and long flows, often from fissures | broad shield volcanoes, lava plateaus |
| Andesitic | sticky | thick flows plus ash explosions | steep, layered stratovolcanoes |
| Rhyolitic (high silica) | very viscous, gas-rich | violent explosions, huge ash clouds | craters and calderas, lava domes, ash plains |

In the most violent eruptions the eruption column collapses under its own weight and sends out
**pyroclastic flows**: avalanches of hot ash, pumice and gas that race down the flanks at highway
speeds, hug the ground and pour into valleys. They bury the land in ash (*ignimbrite*) and set fire
to everything they cross. This is what destroyed Pompeii and the forests around Mount St Helens.

Magma that never reaches the surface cools slowly into **intrusions**. A **pluton** is a big body
of granite. It pushes the ground above into a dome, and only once erosion strips away the cover
does the granite appear at the surface. A **dike** is a vertical sheet of magma that fills a
crack. Basalt dikes are harder than the rock around them, so erosion leaves them as walls.

**Simulation.** Lava is a thick, sticky fluid: it only flows when its surface slope beats a yield
strength (much higher for rhyolite than basalt), it slows down as it cools, and once cold it
solidifies into new rock of its type on top of the old ground. Explosive eruptions first blast a
crater, then drop ash that thins away from the vent and drifts downwind; it settles as soft **tuff**.
A light dusting only weighs plants down; thick ash buries them. Rhyolitic (and, more weakly,
andesitic) eruptions also collapse in pulses that launch rings of pyroclastic flows: heavy parcels
that run downhill under gravity, slow on climbs and through water, lay a trail of tuff, and ignite
the vegetation they cross, so the destruction spreads as wildfire rather than happening all at once. All of it is real rock in the simulation: rivers erode lava flows and ash beds,
and cutting through them exposes what was underneath.

New volcanic ground is sterile: bare rock with no soil. Plants come back only as it weathers,
starting with sparse pioneers and reaching forest much later. Ash beds weather into fertile soil
within a short while; solid lava flows stay bare several times longer (moisture speeds this up).
Hover with **Inspect** to see a spot's "Fresh rock" level.

**Wildfire** (`src/sim/fire.js`). Lava is around 1000 °C, so plants it touches catch fire.
Fire races through forest, where the crowns touch and there's plenty of fuel, but barely crosses
grassland, and bare ground, water and rain stop it. It also runs faster uphill. Burnt land is left
as bare, ash-grey ground that regrows slowly, and until it does it erodes like barren ground, which
is why burn scars after eruptions and wildfires are prone to gullying and mudflows. In testing, a
small basalt eruption beside a forest burned ~93% of that forest but under 1% of the surrounding
grassland. **Wildfires** and **Fire spread** are in the Volcanism & tectonics panel.

**Try it.** From a hilltop, erupt each type at the same size: basalt runs 40–50 cells down the
valleys, andesite about 30, and rhyolite stays as a dome at the vent under a wide ash blanket.
Drop a pluton, run **Erode ×50k drops** a few times, and watch the granite core appear on the
**Rock type** overlay.

---

## 6. Faults and earthquakes (`src/sim/tectonics.js`)

**Real world.** Faults are breaks where blocks of crust move past each other. **Normal**
faults form where the crust is stretched: one block drops, leaving a cliff (a *fault scarp*), and
side-by-side normal faults make rift valleys. **Reverse** and **thrust** faults form under
compression: one block rides up over the other, stacking up mountains. **Strike-slip** faults move
sideways, like the San Andreas, offsetting rivers and ridges. Faults lock, build up stress and then
slip suddenly: each slip is an **earthquake**. Displacement is largest mid-fault and dies out at
its tips.

**Simulation.** A fault slips in a series of earthquakes, each rupturing part of the trace and
shaking the camera. Vertical faults raise or drop a block that tapers with distance from the fault;
strike-slip faults slide the ground (and its rocks, plants and intrusions) sideways. Rock layers
move with the blocks, so different rocks end up side by side across the fault. New scarps steeper
than the angle of repose crumble, and rivers adjust to the new slopes.

---

## 7. Vegetation: biomes that resist erosion (`src/sim/vegetation.js`)

**Real world.** Plants are one of the strongest controls on erosion. Leaves break the impact of
raindrops, leaf litter slows runoff, and roots bind the soil and even hold steep slopes together.
A forested hillside can lose soil hundreds of times more slowly than the same slope stripped bare.
It works in reverse too: once vegetation is lost (drought, fire, overgrazing, logging), the topsoil
washes away, and without soil plants struggle to come back. That feedback is behind badlands,
gullied farmland, and the Dust Bowl.

**Simulation.** Every cell has a plant-cover value from 0 to 1, shown as three biomes:

| Cover | Biome | Colour | Erosion rate |
| --- | --- | --- | --- |
| 0.66 – 1 | Forest | deep green | ≈ 0.15–0.5× |
| 0.33 – 0.66 | Grassland | light green | ≈ 0.6–1× |
| 0 – 0.33 | Barren | brown | ≈ 1–1.4× |

Cover slowly grows toward what each spot can support. That depends on moisture (a wet/dry
pattern across the map, plus extra near water), slope (cliffs stay bare) and height (forests thin
out above the tree line). Ground that is scoured, buried by sediment, or drowned under deep water
loses its plants. Forest also lets slopes stand about 30% steeper before they slide. Forests are judged as whole
stands (neighbourhood-averaged slope and moisture) and spread seed to their neighbours, so they
grow as continuous expanses. "Gentle" is relative: forest can take the gentlest half of the land.

**Water budget.** Every cell has a soil-moisture store. The local climate (some regions are
wetter than others), current rainfall and nearby rivers and lakes fill it, and plants drain it,
forests most of all. A forest needs moist soil to survive. When the supply drops (you remove a
spring, stop the rain, or turn **Climate wetness** down), the soil dries out over the following
seconds and forests **retreat** to grassland, then grassland to bare ground. Trees hang on longest
beside water. Use **Overlays → Wetness** to watch the water supply directly.

**Elevation.** Above the **tree line** it is too cold, windy and short-seasoned for trees, so
forest gives way to alpine grassland (tundra), which thins out to bare rock and scree higher up.
That's the same zonation you see climbing any big mountain. Drag the **Tree line** slider down
to watch forests retreat downhill, as they do in a cooling climate.

Land beside rivers, lakes and springs is the **riparian zone**: its water table is high, so plants
there regrow up to 6× faster and grow denser. That's why rivers in dry country are lined with a
ribbon of trees. Place a **Spring** on bare ground and watch a green belt spread along its channel.

**Try it.** Turn on **Global rain** and switch **Overlays → Erosion / deposition**: barren
patches turn red much faster than forests. Then **Shift-drag with Plant** to clear-cut a
forested hillside and watch gullies open up where the trees were.

---

### Forest types and soil

Forests differ with water, warmth and drainage:

| Forest | Grows where | Fire | Builds soil |
| --- | --- | --- | --- |
| Rainforest | wettest lowland ground | hard to burn | fastest |
| Broadleaf | moderately moist, gentle ground | normal | fast (rich leaf litter) |
| Conifer | cool ground within ~16 units below the tree line | burns hottest (resin) | slow (acidic needles) |
| Dry woodland | the dry edge of where trees survive | fire-prone | slow |
| Swamp forest | flat, waterlogged ground beside rivers and lakes | barely burns | fast (peat) |

**Soil depth** is built by plants: litter, roots and soil life turn rock debris into soil.
Forests build it about six times faster than grassland in practice (three times the base rate,
times their type's rate), so a stripped forest floor recovers most of its soil quickly while
grassland takes far longer. Erosion strips soil, lava and ash bury it, and fire burns part of it.
Deep soil holds water (wetter ground), speeds plant regrowth and slightly reduces erosion. Roots
also break up fresh lava and ash, so new rock next to a forest weathers into soil much faster
than isolated rock.

**Forest age.** Forests mature slowly while left alone, from young regrowth to old growth over
roughly 1,000+ vegetation steps, and lose their age when they thin out, burn or are buried. A
stand thinned only a little (cover just under 0.66, by disease, browsing or a dry spell) keeps its
old trees and loses its age slowly; the loss rises steeply as the cover falls, and is at the full
rate (0.03 a step) once the cover is below 0.36, where the canopy is really gone. Old
growth is darker and far more robust. In tests comparing all-young with all-old forest on the
same map: after a drought, 29% of old forest survived versus none of the young; old forest ground
eroded about a third less under rain; and the same eruption's wildfire burned half as much old
forest. Old stands also build soil up to 40% faster, hold steeper slopes and lose less cover to
disturbance. See it with **Overlays → Forest age**.

See soil with **Overlays → Soil depth**, and where rock shows through (thin
soil, cliffs, fresh lava and ash) with **Overlays → Bare rock**, which colours exposed bedrock by
type and leaves soil-covered ground pale.

---

### Climate: temperature, tree line and snow (`src/sim/climate.js`)

Air cools as it rises, about 0.4 °C per unit of height here (from the **Temperature** slider's
sea-level value). Slopes facing the sun are up to 3 °C warmer and shady ones up to 3 °C colder,
so the tree line and snow line sit lower on shaded faces. Trees need more than ~2.5 °C, so colder
ground becomes tundra and then bare rock. Plants grow more slowly in the cold, and heat dries soil
and evaporates water faster.

**Clouds, precipitation and snow.** Moist air blows across the map with the prevailing wind (the
**Wind direction** slider). Where it is pushed uphill it cools, its water condenses into cloud and
falls: windward slopes get the most rain and snow. Beyond the crest the air is dry, so the lee side
sits in a **rain shadow** (on the volcano, windward slopes get about 6× the lee's precipitation).
Precipitation falls as snow when the *cloud* above a spot is below freezing, not the ground, so
snow can fall where the ground is slightly above zero. It then builds a **snowpack** that melts with
ground warmth (sunny slopes first) and drifts into hollows. Thin snow slides off steep slopes and
piles below them, but once the snowpack around a steep face is deep, the face holds snow too. At
the same height on the volcano, windward snow averaged 1.84 deep and lee snow 0.08. See
**Overlays → Precipitation** and **Overlays → Snow depth**, and hide the clouds with **View → Show
clouds**.

| Forest | Climate |
| --- | --- |
| Tropical jungle | hot (above ~19 °C) and very wet |
| Tropical dry forest | hot with a dry season |
| Temperate rainforest | mild and very wet |
| Broadleaf | mild, moderately moist |
| Conifer (taiga) | cold (below ~9 °C) |
| Dry woodland | the dry edge of forest |
| Swamp forest | waterlogged flats beside water |

On the volcano map, a sea-level temperature of 8 °C gives only taiga and a big snowcap; 22 °C gives
jungle, tropical dry forest, broadleaf, temperate rainforest and dry woodland with a small summit
cap; 30 °C gives only tropical forest and no snow. See it with **Overlays → Temperature**.

---

### Tree species and soil chemistry (`src/sim/species.js`)

Forests are mixes of species, each with its own preferences, so every spot has a percentage of
each species plus open ground between the trees. The mix answers to the climate rather than the
season: it uses the ground's wetness and nearness to water averaged over about a year
(world.soilAvg, world.nearAvg), and the species readouts and graph weigh it by the tree cover
averaged the same way (world.vegAvg; the greater of that and the cover now, so forest that has
just grown back counts at once and isn't shown as open ground), so a wet spring or a flush of
leaves doesn't swing it. The averages are a true running mean from when they start (for about a
year of updates), then a slow moving average, so they settle within weeks instead of carrying the
season they began in (before
this, alder's share of the trees fell from 10.6% to 5.8% in one season; now it held between 10.8%
and 11.0% from late winter into spring):

| Species | Likes |
| --- | --- |
| Pine | very drought-resistant (deep taproot, needles that lose little water): holds woodland on ground far too dry for other trees, down to the edge of the desert; thin soil, steep slopes; pioneer; burns readily |
| Fir (abietoid) | wet, cool climates from mild rainy lowlands to high mountain slopes; steep ground and thin rocky soil; thickens as the forest ages |
| Spruce | cold, acidic soil |
| Larch | the coldest ground near the tree line; pioneer |
| Aspen | every young forest (sprouts first after disturbance), then shaded out |
| Birch | cool; pioneer that fills clearings |
| Oak | warm lowlands with moderately moist soil |
| Beech | moist old growth on deep neutral or lime-rich soil |
| Maple | fertile, base-rich soil (basalt, limestone) |
| Alder & willow | waterlogged riverbanks, lake shores and swamps, in young forest (pioneers) |
| Cedar (wetland) | the same wet ground once the forest is old: it grows up under the alder and willow and takes over |
| Juniper | dry, rocky, limestone slopes |
| Tropical hardwoods | hot, wet old-growth jungle |
| Palm | hot, humid ground near water |
| Acacia | hot, dry savanna |

**Soil chemistry** comes from the rock beneath: granite, rhyolite and sandstone weather into
acidic soil; basalt into fertile base-rich soil; limestone and marble into alkaline soil. On the
hills map, pine and birch are common on acidic ground but almost absent on limestone, where maple,
beech and juniper take over. **Succession**: young forest in cool, high country is full of aspen,
with other pioneers; as it ages, beech and fir move in and aspen is shaded out completely. It fades
past a stand age of about 0.45, is gone by 0.7 (none in old growth), and doesn't grow in warm
lowlands, which are above 14 °C. On a test map, aspen made up 23% of young forest, 3% of middle-aged
forest, 0.1% of forest aged 0.6–0.8 and none of old growth. It made up 2% of the forest on the lowest
quarter of the land and 5–7% higher up; before this change it was 15% on the lowest quarter and 5% of
forest aged 0.6–0.8. On the
mountains map, pine leads on dry ground and fir dominates wet, cool, higher slopes. The mix sets the forest's colour,
flammability and soil-building rate. See **Overlays → Tree species** and **Overlays → Soil
chemistry**, and **Inspect** lists each spot's mix in percent.

**Valleys are wetter**: water drains off ridges and gathers in hollows, so valley floors average
about twice the soil moisture of ridges (0.51 vs 0.27 on the hills map).

**Cloud altitude**: clouds form lower in humid air (about 3 units above the ground) and higher in
drier air (up to ~10), and snow vs rain is decided by the temperature at that cloud base. Valley fog
pools in cool, damp valley bottoms, and a thin high-cloud layer drifts above the peaks.

---

### Seasons, storms and lightning (`src/sim/climate.js`, `phenology.js`, `weather.js`)

**Seasons** (**Water & climate → Seasons**, with **Season speed** in years per minute and
**Season swing**). Temperature swings around its yearly average, warmest a little after midsummer
and coldest a little after midwinter, because land and sea take time to warm and cool. The yearly
average still decides what can live where; today's temperature decides rain vs snow, melting,
evaporation and what the leaves are doing. Plants grow in the warm season and rest in the cold.

**Leaves.** Deciduous trees take their cue from shortening days and cooling nights. Their leaves
stop making chlorophyll and show their other pigments, then drop:

| Tree | Autumn colour | Why |
| --- | --- | --- |
| Birch, aspen, larch | yellow / gold | carotenoids, always present but hidden by green |
| Maple | red to orange | anthocyanins, made fresh in autumn from leftover sugar |
| Oak | russet brown | tannins |
| Beech | copper | carotenoids and tannins |
| Alder & willow | dull yellow-green | they drop their leaves still half green |

The colder a place's climate, the earlier autumn comes (about two days per °C), so the colour starts
on the high slopes and sweeps down the mountains, and spring leaf-out climbs back up. Exposed
ridges (cold wind, clear frosty nights) turn and drop first; sheltered valley floors count as up to
3 °C warmer and turn last. On the mountains map, at mid-height ridges were 51% turned when
valley floors at the same height were 28%. The effect is strongest where the forest is mostly
deciduous (**Overlays → Deciduous trees**). Pine, fir and spruce forests barely change. Where winters stay mild, trees keep their leaves.
New spring leaves and grass are a bright pale green for a few weeks. Grass browns to straw in
winter. Under leafless trees, winter snow shows on the forest floor.

**Storms.** Rain comes in storms rather than evenly everywhere (**Storms** slider). Frontal storms
are big regional systems (often a third of the map across); thunderstorms are smaller cells. Each
storm is a ragged cluster of rain cells drifting with the wind, with heavier and lighter bands moving through
it, and it rains hardest where its air is forced up windward slopes. A storm carries a limited
store of water vapour. Rain uses it up, fastest over mountains, so storms weaken as they cross a
range and die out beyond it: the **rain shadow**. Crossing the sea or a lake recharges them. Storm
rain goes straight into the rivers.

**The ground lags the air.** Soil stores the summer's heat and gives it up over weeks, so in early
winter the ground is still warmer than the air. The first snows melt as they land in the lowlands
and build a snowpack only in the high country. By midwinter the ground has chilled and snow sticks
low down too. On the Cascades map, snow covers the peaks from October and the upper slopes from
November, but reaches the lowland only from mid-December, peaking at the end of January; the
upper-slope pack lasts into June.

**Regional snowstorms.** A mountain snowstorm is a regional system, a third to half of the map
across. It moves slowly and lays an even blanket of heavy snow over a whole stretch of the range
(mostly on the high ground) rather than a patchwork. Only a few are on the map at once, and in the
season the next one builds quickly when none is. On the Cascades map the high ground went from a
patchy 55% cover in early October to 86% by late December and complete cover by early January,
about 3.5 units deep, with the depth far more even than before.

**Waves of snowstorms.** In the snow season the regional snowstorms come in waves: a run of
fronts rolls in off the ocean one after another, slows and stalls as it piles up against the
mountains and unloads its snow, then there's a break of a few days before the next wave (about two
waves a month). Below the snow level the lowlands get rain, except for one or two Arctic outbreaks
a winter, on random dates: cold air pours out over the whole region and a huge, slow storm buries
the lowlands in snow (on the Cascades map, 97% of the low ground white, about 4 units deep). The
Arctic air then sits there for a week or two (a cold snap): snow doesn't melt and every storm snows
right down to the lowest ground. Afterwards the thaw and the next rains clear it. A snowstorm called
in with the Storm tool also snows all the way down and brings a shorter cold snap.
Rain on snow melts it.

**Snowstorms pile it up.** Every storm that's snowing drops heavy snow (the travelling storms
nearly as much as the mountain snowstorms). Snow drifts on the wind rather than being wrung out on
windward slopes, so rain shadows get less but not much less. And while snow is falling on a spot it
hardly melts, because the falling snow chills the air to about freezing; it melts afterwards if
it's warm. A storm called in with the Storm tool covered the ground beneath it within seconds,
building to about 3.7 units deep.

**Spring melt.** Snow only melts above 2 °C, but then fairly quickly, so on the Cascades map the
lower alpine snow goes in April and early May and the high alpine pack melts out by early June.
Melted snow is mostly air, so the spring rise in the rivers is real but no flood. Snowfall and melt
scale with the season speed, so the timing is the same at any speed.

**Overcast fall and winter.** From late September to mid-March a grey cloud deck covers the region,
the light is dim and flat, and the sky is grey; storms darken it further at any time of year.
The default seasonal swing is ±13 °C.

**Rain soaks in.** Not all rain runs off: some soaks into the soil, more on dry ground and under
forest (leaf litter and roots), less on already-saturated ground. Water spread in thin sheets over
flat land (a flooded lowland or floodplain) slowly sinks in, while water on slopes keeps moving
and rivers and lakes barely lose any. So the flat Puget-style lowland of the Cascades map no longer
floods through the wet season (about 500–1,000 units of water on the map instead of 3,400), while
its rivers keep running all winter.

Standing water keeps soaking away even through soil that's already wet, slowly draining on down
into the groundwater, so water doesn't pool over flat land in sheets and lakes. Still ponds soak
away too; only fast-flowing rivers and deep lakes hold on to their water. The water that soaks in
wets the soil, so the plants keep it: unlike turning up evaporation, faster soaking doesn't dry the
forests out. The **Soaking in** slider (Climate tab, next to Evaporation) sets how fast. The
Forested plains preset uses a high setting, for its deep, spongy forest soils.
The **Stagnant water evaporation ×** slider (next to it, up to 1,000×) makes still, shallow standing water on
land evaporate faster: puddles, ponds and swampy sheets on flat ground. Flowing rivers, deep lakes
and the sea aren't affected. Only the standing water itself goes, not the moisture in the soil, so
turning it up stops water pooling without turning the forests into desert, unlike raising
Evaporation itself.

**The wet season.** From late October to mid-March the winter storm track sits over the region and
storms are practically constant: on the Cascades map there was a storm on the map 100% of the time
from mid-October to the end of March (2–4 travelling storms plus up to a dozen mountain snowstorms),
dropping to 40% in early April and 13% by late April. Mountain snowstorms start in mid-September,
before the lowland rains, and last through the wet season; the rest of the year storms are the
ordinary travelling kind, mostly rain. Rivers run high through the winter and again in April
with the snowmelt. Snowstorm clouds are drawn pale and soft, rain clouds
dark grey, thunderheads darker still. In the fall the mountain storms come one after another over the
high ground, each dropping heavy snow when it's cold aloft. Snow sticks to slopes up to the
**Snow slope limit** (47° by default; steeper crags shed it unless the pack around them is deep). On the Cascades map, 41% of the peaks were white by early
October. By late December, 71–76% of the high ground in the north and middle of the range was
snow-covered, about a metre deep on average (1 unit). The south, where much of the high ground is
the lower flanks of the volcanoes, is often warm enough for rain.

**Fir climbs highest.** Where it's moist enough for fir (subalpine fir and mountain hemlock in
reality), closed forest reaches about 2.5 °C colder than the general tree line, about 6 units
higher up the mountain. Fir also grows on fairly dry ground mixed with pine (like Douglas fir with
ponderosa pine on the east side of the Cascades), so the dry slopes carry fir–pine forest that
turns to pure pine toward the desert.

**A ragged tree line.** Real tree lines aren't contour lines. Forest pushes up in tongues and
drops back in bays (good seed years, avalanche paths, old fires, soil), climbs higher in sheltered
gullies and stops lower on wind-blasted ridges. Here the tree line shifts up to about ±2.5 °C from
place to place, valleys lift it and crests lower it, and the forest thins over a band rather than
stopping dead. On the Cascades map, forest fades from 80% to 8% over about 14 units of height,
with fingers reaching higher still.

**Mountain storms come first.** The wet season reaches the high country weeks before the
lowlands. From mid-September, moist air forced up over the ranges breeds storms that cling to the
peaks, and with cold air aloft they fall as snow. All snow comes from storms (unless the Storms
slider is at 0). On the Cascades map the peaks had snow from early October, the upper slopes from
November, and by mid-January 56–60% of the high ground was snow-covered while the lowlands were
still nearly bare.

**Snow lasts.** A snowpack keeps itself cold: it reflects most sunlight, and melting soaks up a lot
of heat. So snow here only melts where it's above 2 °C, and slowly. On the Cascades map, 65% of the
high ground was still white at the end of May, 43% at the end of June and nearly a quarter at the
end of July. The coolest spots keep their snow the longest.

**Snowpack and the spring flood.** In winter, storm after storm drops snow (decided by the
temperature at the cloud base), building the pack up on the mountains. In spring it melts, and
the meltwater runs off into the streams, so the rivers run highest in late winter and spring.

**Thunderstorms and lightning.** Warm weather makes the air near the ground buoyant, so storms grow
into towering, compact thunderstorms: short-lived, with downpours and lightning (**Lightning**
slider). Lightning favours high ground and trees. A strike in forest often smoulders in a snag or
the leaf litter (a *holdover* fire) and breaks out only after the rain has moved on. Dry soil and
pine make that far more likely.

**Snow puts fires out.** Any lying snow smothers a fire completely: a burning spot that gets snowed
on goes out, fire can't spread onto snowy ground, and lightning (or the Wildfire brush) can't light
it. So the winter snowpack is a firebreak, and fire season ends with the first snows.

**Fires are harder to put out where it's dry.** Parched soil and dry litter keep smouldering and
flare up again, and resinous pine burns hot and long. So rain or standing water quenches a fire in
a damp broadleaf forest quickly but barely slows one in a dry pine wood.

**Fire season.** Fuels dry out through the summer (grass cures, litter and fallen wood dry, trees
get drought-stressed), so fire danger peaks in late summer, around mid-to-late August. At the peak,
fire spreads several times faster, is much harder to put out, runs through grass, and throws
embers downwind that start spot fires ahead of the front. From the same five ignitions on the
Cascades map, a late-summer fire burned about 3.5× more ground than a spring one in the same time.

**Dry summers and dry lightning.** With **Dry summers** up (the Cascade Range preset sets it),
storms come mostly from autumn to spring, like the Pacific Northwest, where the winter storm track
brings months of rain and mountain snow and a summer high-pressure ridge shuts it off. Late summer
then becomes fire season: everything burns more readily and is harder to put out. Thunderstorms in
dry, hot weather are often *dry*: their cloud base is so high that the rain evaporates on the way
down (*virga*, the streaks that fade before reaching the ground), but their lightning still strikes.
Fire also creeps slowly through grass and shrubland. In normal conditions such fires usually die
out, but in a dry summer they keep spreading.

**Biomes change gradually.** Snow and rain respond to a new temperature at once, but plants don't.
Grass and pioneers adjust within a few years. Established forest hangs on for decades to
centuries, because long-lived trees survive in a climate where their seedlings no longer could.
So biomes, forest types, species and the tree line follow a lagging "adapted" temperature that
drifts toward the new climate, slowly under forest and about 4× faster elsewhere.

**Regional evaporation.** The **Evaporation** slider is the overall rate. Each spot evaporates
faster in warm air, in direct sun and on bare ground, and slower in shaded valley bottoms and under
forest (canopy shade and damp, still air). Water also evaporates faster the higher it sits (thin,
dry, windy air and strong sun), which more than makes up for the cold: on the Cascades map in late
July, alpine tarns evaporate about 2.6× as fast as lowland water and near the summits about 3.3×,
so high lakes shrink through the summer. (Alpine soil isn't dried by this: snowmelt keeps it moist.) This also dries the soil a little on sunny, bare slopes.
**Inspect** shows each spot's rate.

---

## Cascade Range preset

A simplified Cascade Range of Washington, with the prevailing westerlies blowing in off the
Pacific:

- **West: the Puget lowland.** Low, wet and mild, under fir (Douglas fir and hemlock in reality)
  with broadleaf patches.
- **The range.** North–south across the middle. The far north is a dense cluster of rugged, glaciated
  peaks (the North Cascades, granite and gneiss). A little south of the middle, a low pass crosses
  it, like Snoqualmie Pass, where I-90 crosses at only about 900 m. To the south is a medium-height
  forested range topped by isolated stratovolcanoes standing far above it (Rainier, Adams, St Helens;
  Glacier Peak in the north).
- **East: the rain shadow.** The air has dropped its water on the west slopes, so the east side dries
  out quickly. Pine woodland (ponderosa pine in reality) grows right up to the edge of the
  shrub-steppe, then comes juniper and shrubland, and finally the dry basalt plateau of the
  Columbia flood basalts.

The range rises steeply out of the lowland with only small foothills. Its mountains are long crests
leading up to summits (as in satellite images), with smooth slopes between them rather than
jagged noise. The lowland and the plateau are nearly flat, and only a few big rivers cut them, as
in reality (the Skagit, the Snoqualmie, the Yakima). Broadleaf trees thin out with height and
give way to conifers, gradually and patchily: on the 512 map they are about 47% of the lowland
forest, about 30% at mid-height, and about 10% near the tree line (mostly hardy aspen and birch). On a 512 map, forest covers about 85% of the western lowland and 80% of the western
mid-slopes, with fir leading at every height (58% of the lowland forest, 66% mid-slope, still
first just below the tree line). Pine leads the drier east slopes, and desert or shrub-steppe
covers most of the far east. Forests and biomes count as conifer or temperate rainforest when most
of their trees are conifers.

Forest doesn't need soaking-wet ground: plant cover levels off once the soil is moderately moist,
and trees grow on slopes up to about 45°. So the mountains are forested up to the tree line
without the lowlands having to flood.

## Glaciers (`src/sim/glacier.js`)

A glacier is a river of ice. Where snow survives the summer year after year it compacts into ice
(here: whatever snow is still lying at the end of summer). Thick ice creeps downhill under its
own weight, fastest where it is thickest and steepest, so it flows down valleys as a tongue that
tapers to a snout.

**Carving.** The sliding ice grinds and plucks its bed, and scours the valley walls hardest (it
presses against them as it flows past). The walls are cut back until the floor is broad and flat,
while above the ice they are untouched: the V of a river valley becomes a **U-shaped trough**. In a
test valley, a glacier turned a V that bottomed out at a point into a floor flat across ~10 cells with
steeper walls above. Ice holds the valley walls up, so they don't slump while it fills the valley.

**Moraines.** The rock the glacier erodes rides along in the ice (`iceDebris`) and is dropped where
the ice melts: ridges along its sides and a horseshoe at the snout, left behind when it retreats.

**Melt.** Bare ice melts above freezing, feeding meltwater into the streams; the glacier ends where
flow and melt balance. Nothing grows on ice. Paint ice with the **Glacier** tool (keep painting at
the head of a valley to feed it) and watch it with **Overlays → Glacier ice**; **Inspect** shows its
thickness, flow and the rock it carries.

**Wildfire smoke.** Big fires pour out smoke: dense columns that rise, bend over and stream
downwind, and a brown smog haze that settles over the land and lingers long after. The sky turns
smoky tan and the sun dims and reddens, like a wildfire smoke day.

## Coasts and the ocean (`src/sim/coast.js`)

**Tides.** The sea rises and falls twice a "day" over the Tide range; the intertidal strip floods
and drains every cycle.

**Shores.** Each stretch of coast becomes one of:

| Shore | Where |
| --- | --- |
| Mudflat | sheltered, very gentle bays and estuaries (Willapa Bay, the Skagit and Nisqually deltas) |
| Sand beach | where sand collects: from rivers, eroded soft rock and, in warm seas, coral |
| Shingle beach | exposed shores with little sand: pebbles and cobbles (much of Puget Sound) |
| Rock cliff | steep coasts with height behind them; the waves undercut them and they retreat |
| Basalt boulder beach | where basalt meets the sea (the Olympic coast) |

**Straight beaches.** Waves running along the shore (longshore drift) fill coves with sand and plane
off small bumps, so beaches straighten into long, gently curving stretches between points (like
Three Tree Point), while hard-rock headlands hold out. The Puget Sound preset starts that way and the
waves keep at it as the simulation runs.

Waves erode the shore hardest where it faces open water and the rock is soft; the debris becomes
sand (soft rock) or shingle (hard rock). **Sand depth** builds from that, from river sediment and
from coral, and waves strip it away on exposed shores; a deep beach protects the land behind. Wind
blows sand off sand beaches into **coastal dunes**, where dune grass and **shore pine** grow.
Salt spray and sea fog keep most trees back from the shore: **Sitka spruce** and shore pine are the
coastal specialists.

**Mangroves.** Where the sea is tropical (water above about 20 °C), mangrove forests take over the
sheltered mudflats and quiet sandy shores: salt-tolerant trees standing in the tidal water on
stilt roots. A stand creeps out into the shallows beside it, its roots trap mud so the flat slowly
builds up, and the tangle breaks the waves, so a mangrove shore erodes far less. Cool the sea and
the mangroves die back to bare mud.

**Salt water kills forests.** Land the sea floods, or that the high tide reaches, is salted. Ordinary
trees can't take salt in their roots and die within a season or two, even old forest (the "ghost
forests" left where the coast sinks or the sea rises); the tidal fringe keeps only salt-marsh grass.
Mangroves are the exception, and swamp forest hangs on in the brackish tidal fringe and where it is
only shallowly flooded.

**Water temperature.** Under the sea the temperature (map overlay and inspector) is the water's: the
surface follows the sea temperature with a damped season, and it cools with depth toward the cold
deep water (about 4 °C).

**Seawater quality.** Two things foul the sea. **Silt** (mud and fine particles) comes from rivers
carrying sediment into the sea, from waves eating at the shore (mudflats wash out fastest where
nothing holds them; mangroves and seagrass hold the mud down) and from landslides that run into the
water. It turns the water brown and blocks the light, but settles out within days, and where it
settles in quiet shallows it builds the tidal flats back up. **Pollutants** (sewage, runoff, spills:
the Pollute tool) linger much longer and poison sea life. Silt is stirred about quickly; pollutants
**spread out slowly** from where they come in, a plume that widens and thins over time (Ocean & coast →
**Pollutant spread**). Both are flushed out to the open ocean at the edge of the map. Seagrass meadows, kelp forests, coral reefs and
mangroves clean the water, in proportion to how healthy they are; but where it stays too dirty they
decline. Seagrass and kelp **thin out gradually**: their density falls shoot by shoot over a long
spell of dirty water, bare seabed showing through more and more, and the thinner meadow cleans less.
A **dense meadow resists**: it slows the water so dirt settles before reaching the shoots, its roots
hold the bed and it has reserves to ride out a bad spell, so it tolerates dirtier water and declines
more slowly; a sparse, already weakened meadow goes downhill fast (kelp shields itself less).
Coral is the most sensitive and dies faster. A bed that is gone leaves bare seabed that cleans
nothing, so a badly polluted bay can tip into a dead zone. Once the water is clean they slowly grow
back in. The inspector shows the water quality, silt, pollutants and seagrass or kelp density (or
reef health), and the **Water quality** overlay maps it.

**Ocean biomes** follow the water temperature (the sea lags the air and swings less) and depth:
sea ice, kelp forests on cool rocky shores, seagrass meadows, coral reefs in warm shallows (they
make white coral sand), the open shelf and the deep ocean. The water itself shifts from dark
green-blue in cold seas to tropical turquoise.

The sea beds follow the sea's **long-term** climate, not the seasons: kelp doesn't vanish each summer
or coral each winter (only the sea ice comes and goes with the seasons). They track the year-average
water temperature as they have adapted to it, lagging a few years behind, and each spot's limits
differ a little. When the sea warms or cools, the beds that no longer suit a spot are replaced patch
by patch over several years, the newcomers starting sparse and filling in, so coral spreads and kelp
retreats (or the reverse) over many cycles.

**Coral** is tropical: water colder than about 18 °C (a cold snap or a cooling sea) kills a reef
outright within weeks, however healthy it was. It grows back only in warm water and only slowly,
over many years, spreading from living coral nearby; a reef killed off completely is recolonised
only very slowly. The dead coral's skeletons are left as **rubble**, which piles up in the shallows,
building the reef flat up until it emerges as a wider beach (or a little coral-sand island, a cay),
and which the waves break up into white coral sand much faster than a living reef makes it.

**Shelf reefs and cold-water coral.** The sea floor below the sunlit shallows is reef by default,
wherever the water is full-strength sea. In warm seas (above about 20 °C), coral reefs carry on
down to about 25 deep. Elsewhere, and deeper (down to about 40), reefs of cold-water corals (like
Lophelia) cover almost all of it, with only a few gaps. Only below about 40 is the sea floor bare.
Reefs die back where pollution, silt or low oxygen build up.
They are the most sensitive sea bed of all: silt, pollutants, low oxygen and brackish water damage
them quickly, trawling, dredging and dumping wreck them, and they grow back only very slowly.

**Tidal currents.** As the tide rises (the flood) the sea pours into the bays and channels from the
open ocean, and as it falls (the ebb) it drains back out. The current runs along each channel,
fastest in narrow passages and slowed by friction in the shallows, with a slow drift with the wind
on top. It carries silt, pollutants, plankton and river water back and forth with every tide. You can also
draw permanent currents (the Current path tool): the sea flows along the path for ever, on top of the
tides and wind, like a coastal current or a circling eddy.

**Wind.** The prevailing wind blows hardest over open water, building up over the stretch of sea it
crosses (the fetch), and land blocks it: an island or headland casts a wind shadow behind it, longer
the higher it stands, so its lee is calm. Over land it is strongest on exposed ridges and coasts. The
wind drags the sea's surface along as a **wind-driven current** (turning aside to run along a coast
rather than into it, on top of the tidal currents), raises the waves (surf and wave erosion are
fiercest on windward shores, calm in the lee), stirs oxygen in and chills exposed water. It also wears
down bare **sedimentary rock** (sandstone, shale, limestone, conglomerate) where nothing grows, grain by
grain and extremely slowly, dropping the grains downwind (into the sea as silt). The **Wind speed**
overlay maps it; Climate → **Wind strength** and Erosion → **Wind erosion** set it.

**Water temperature varies from place to place.** The whole sea follows the seasons, but shallow,
exposed water heats up fast in the summer sun and is chilled fast by the wind, so it swings widely,
while deep or sheltered water stays steadier and lags behind; a strong wind also stirs cooler water up
from below. The Temperature overlay shows the sea's own surface temperature, spot by spot.

**Brackish water.** Most sea beds can't stand fresher water: kelp and coral need full-strength
seawater, and even seagrass (eelgrass copes best) dies back where rivers keep the water brackish.

**The shore's edge.** Between the tide lines the sea scours the ground bare twice a day: grass,
shrubs and trees are stripped away (only mangroves, and swamp forest in brackish water, hold on), and
the waves slowly bring sand in and spread it over the bare ground, building it up into beach (except
on sheltered mudflats and at the foot of cliffs). Forest doesn't run down to the high-tide line either: just above it, storm surges and
storm waves wash over the ground every so often, leaving only grass and low scrub. Behind exposed
shores, salt spray and the sea wind thin and stunt the trees, and loose, dry beach and dune sand holds
little; there the coastal specialists take over (shore pine on the sand, Sitka spruce in the spray and
fog), while ordinary trees struggle.

**Estuaries.** Rivers pour fresh water into the sea, and it floats out over the seawater as a plume.
Near a river mouth the water is brackish (part fresh, part salt) and forms an **estuary**, mixing back
to full seawater (about 35 ‰) further out. Coral and kelp need full-strength seawater; eelgrass and
salt marsh don't mind brackish water.

**Plankton blooms and dead zones.** Microscopic algae bloom where the water is warm, sunny (spring and
summer) and rich in nutrients: sewage and farm runoff (the pollutants) and river water. A big bloom
turns the water green (reddish-brown in warm seas: a red tide). When it dies and rots in deep water
that is rarely flushed out (far up a long inlet, like Hood Canal), it uses up the oxygen there:
**hypoxia**, and at worst a dead zone that suffocates the sea beds. Healthy sea beds take up the
nutrients first and keep blooms down; open water and storms stir oxygen back in.

**Sea ice** freezes cell by cell: seawater freezes at about −1.9 °C, fresher water closer to 0 °C, and
sheltered, shallow bays freeze first, open, wavy water last. Thin new ice thickens into white pack
ice through the winter and thaws again in spring.

**Storm surge and storm waves.** A storm over the sea raises it (low pressure lifts the surface and
the wind piles water against the coast), flooding low shores for a while, and its big waves pound
the coast, eroding it several times faster. **Surf** breaks in white bands along exposed shores,
fiercest under a storm.

**Great storms.** Every so many years (on average; Sea → **Great storms every … years**, 0 = never;
mostly from late summer to winter) a great storm, a hurricane or a once-in-a-generation gale, forms
far out at sea and drives onto the coast. Its surge piles the sea up about twice as high as an
ordinary storm's, flooding far inland over the low coast; its giant waves cut back cliffs and
bluffs several times faster and drag the sand off the beaches into deeper water, so the dunes behind
flatten; and the salt water kills the coastal forest and plants it floods. The coast then slowly
recovers: the waves bring the sand back, dunes rebuild and the forest regrows from its edges. The
month bar shows a great storm while it lasts; **Send a great storm now** starts one.

Under **Ocean & coast**, sliders set the strength of the tidal currents, the storm surge and waves,
and how readily plankton blooms. The inspector shows the current (speed, direction, flood or ebb, any
storm surge), salinity, plankton, oxygen and sea ice.

**Maritime climate.** The sea stores heat, so near the coast the seasons swing about half as much
(mild winters, cool summers) and far inland more (continental). On the Puget Sound map the swing was
0.74× normal along the coast and 1.1× inland. **Ocean fog** (the marine layer) drifts over the sea and
coastal lowlands, mostly in summer.

**Mountain-pass cold.** In winter, cold interior air pours west through low passes (gap flow, as at
Snoqualmie Pass on I-90), so a pass is far colder than its height suggests: on the Cascade Range map
the pass averaged −14 °C in midwinter against −9 °C at the same height elsewhere. That is why the
temperate lowland forest gives way so suddenly to deep subarctic snowpack at the pass.

## 8. Biomes

Plant cover, soil water, slope and height together decide what the surface looks like:

| Biome | Where | Look |
| --- | --- | --- |
| Forest (7 types) | moist ground warm enough for trees: jungle, tropical dry, temperate rainforest, broadleaf, conifer, dry woodland, swamp | shades of green |
| Wetland | flat, waterlogged ground beside rivers and lakes | dark olive |
| Grassland | moderately moist ground, or slopes too steep for forest | light green |
| Shrubland | semi-arid: drying soil, sparse cover | olive tan |
| Desert | dry and flat | sand yellow |
| Mesa | a flat top of hard rock over softer layers, in dry country, and its cliffs | orange-red |
| Badlands | soft rock on dry, steep, bare ground, cut into gullies | buff |
| Barren | recently eroded or buried ground, not dry enough for desert | brown |
| Tundra | too cold for trees | grey-green |
| Snow | below freezing, on slopes that can hold it | white |

Biomes follow broad climate regions (wet and dry zones a hundred or more cells across), so
they form large areas rather than patches. Forest never borders desert directly: a closed
canopy can't survive at a dry edge, so it keeps a belt of grassland (and a little scrub) between
itself and arid country, as in the prairie and savanna belts between real forests and deserts.
Whether dry ground is flat desert or steep mesa is judged over the surrounding land, relative to
the map's typical slope, so each forms whole regions.

Bare biomes (desert, mesa, barren) erode fastest, which is why arid landscapes are so sharply
carved: there are no roots to hold the ground when the rare storms come. Turn **Climate wetness**
down and watch forest give way to shrubland and then desert, while mesas emerge on the dry
slopes. **Overlays → Biomes** shows the categories; hover the legend for descriptions. **Overlays → Single
biome** picks out one biome, chosen in the legend, in its own colour, with everything else flat grey
(light grey behind a dark biome, dark grey behind a light one such as snow or desert); the legend
says how much of the land it covers now. The **🌍 Biomes & trees**
window at the top right of the map has three line graphs over time, on tabs: **Biomes**, one line
per biome for its share of the land (counted on every fourth cell, looking through lying snow to the
biome beneath, so the lines don't swing with the winters); **Snow & ice**, the share of the land
under snow and under glacier ice; and **Trees**, one line per tree species for the share of the land
it covers (every ninth cell, weighted by tree cover averaged over about a year; since 1.7.2c of the
land rather than of the trees, so a fire, an eruption's ash or blast or a felling shows as the lines
falling, and a real loss far below the season's dip, or ground under fresh ash, counts at once). A
point is recorded every couple of seconds whether or not the window is open, and saved with the
level (world.biomeHistory, world.snowHistory, world.treeHistory), so the graph runs from when recording began. Long
histories are thinned (every other point dropped past 400) rather than cut. Below the graph each
line is listed, largest first, with its share now; hover a name to pick out its line. Recording
takes about 10 ms every couple of seconds.

---

## 9. Drainage networks

**Real world.** Rivers organise into branching (*dendritic*) networks: small streams join into
bigger ones, which join a single trunk river. The more area drains through a point, the bigger and
deeper the channel. Closed basins with no outlet are rare outside deserts; water fills them until
it spills over and cuts an outlet.

**Simulation.** New terrain gets the same treatment before you start:

1. **Filling and breaching**: a deep closed basin is filled with sediment until a shallow outlet will
   drain it, then the outlet is carved downhill (priority-flood from the edges).
2. **River carving**: each cell drains to its steepest neighbour, and the drainage area through
   each cell is summed. Where more than ~150 cells drain through a point, a channel is cut, deeper
   for larger drainage areas. So tributaries feed into ever-deeper trunk streams instead of each
   spreading out into its own delta.

Sediment capacity also grows faster than linearly with water depth, so deepening channels cut
harder, gather more water and organise runoff into rivers rather than sheets. Water never digs a
cell below its lowest neighbour and only drops sediment into low spots. Pits followed by sediment
lips are what turn a slope into a staircase of pools, so neither is allowed to form. Valley
floors are only lightly smoothed and channels are cut narrow and deep, so the river stays in its
channel instead of spreading across a flat floor.

---

## 10. Base level and the sea

**Real world.** A river can't erode below the level of the water body it flows into. That
lowest level is its **base level**, usually the sea. When the sea rises, rivers slow down and fill
their valleys with sediment. When it falls, they cut down again, leaving river terraces behind.

**Simulation.** With **Sea** on, all ground below sea level is held under water. Rivers that
reach it slow down and drop their load, building deltas. Try raising and lowering the sea level
while a spring runs.

---

## Time scale

The sandbox mixes time scales on purpose. The water model runs in something like minutes to days
per second, so you can watch water move. The droplet and thermal models jump centuries per click.
A future "geological clock" could make this explicit.

## Further reading

- *Geomorphology: The Mechanics and Chemistry of Landscapes*, Anderson & Anderson (2010)
- Musgrave, Kolb & Mace, *The Synthesis and Rendering of Eroded Fractal Terrains* (SIGGRAPH 1989): the original thermal + hydraulic terrain erosion paper
- Sebastian Lague, *Coding Adventure: Hydraulic Erosion* (YouTube), a very approachable intro to the droplet model

## Good years and bad years

With Seasons on, no two years are quite alike. Most are ordinary, but now and then a summer of
**drought and heat waves** comes (a ridge of high pressure parks over the region for weeks): up to
5 °C hotter, the summer rain all but gone, dry thunderstorms throwing lightning with no rain, and
the fuels dried out early, so the fire season starts sooner, burns fiercer and runs further, with
embers spotting far ahead of the fires. Other summers are **mild**: cool and showery, green, with
little fire. A new kind of year is drawn each spring; Seasons → **Year-to-year variation** sets how
often the extremes come (at 1, about one year in six is a drought year and one in five a mild one)
and **This year** shows (or sets) the current one. The month bar names the year and flags drought or
mild summers.

## Forest density and forest health

**Tree density** is how closely the trees stand (canopy closure): it comes from the tree cover, is
thicker in old forest and is opened up by dead trees. **Forest health** is whether young trees are
coming up to replace the old ones as they die. Seedlings need seed trees nearby, a climate and soil
that suit trees, and moisture; browsing animals eat them, and dead wood and fire set them back. A
healthy forest renews itself and fills its gaps quickly; one with too few seedlings slowly thins out
as its old trees die. Both have overlays (Forest density, Forest health) and show in the inspector.

**Forest spreads from its edges.** Trees spread by seed, and seeds fall near the trees that made
them. Open ground next to forest, above all healthy forest full of seed trees and saplings, fills
in with trees quickly; plains far from any forest get only a few stray seeds and turn to woodland
only slowly. So a clearing in a healthy forest closes over within a few years, while a big burn or
an open plain is re-forested from its edges inward.

## Wildlife: an ecosystem of your own animals

You design the animals (Wildlife → Add animal): a name and colour, where it lives, what it eats and
its habits. Each is a population density that grows where there is food, starves where there is
none and moves toward better feeding over its roaming range, and each links to the rest:

The **Remove animal** brush (🚫, under Wildlife) clears the animal chosen in the Wildlife panel from wherever you paint, as if it were hunted out, trapped or driven off. Brush strength sets how fast. Hold Shift to remove every kind of animal there.

- **Food.** An animal can live only where there is something it eats: grass and meadow plants,
  shrubs and young trees, deciduous trees, conifers (all buried by deep snow), plankton, seaweed
  (kelp and seagrass) or other animals. Predators are fed by the prey within their range, thin
  it out, and starve without it, so predator and prey numbers rise and fall together.
- **Effects on the place.** Grazers and browsers hold meadows open and stop cleared or burnt ground
  from growing back into forest; plankton-eaters keep blooms down; seaweed-eaters can strip kelp and
  seagrass into bare barrens.
- **Habits.** *Avoids deep snow* (hard winters kill some); *harmed by pollution*; *killed by hard
  frost* (below about −12 °C, like bark beetles); *builds dams* (on streams, slowly raising ponds and
  wetland, and felling the deciduous trees around them; abandoned dams wash out); *kills the trees it
  eats* (whole stands turn red, then grey, leaving dead wood that burns fiercely); *fertilises the
  ground* (plants grow faster where it lives); *swims up rivers in autumn* (a run like salmon from
  the sea up cool, clean rivers, held back by warm water, mud and dams; the spawners die and
  fertilise the stream banks, and next year's run depends on how many made it).
- Every sea animal suffocates in low-oxygen water.
- **Temperature.** Each animal has a range it's comfortable in (the air on land, the water at
  sea). Inside it the animal thrives and spreads fastest; beyond it the place supports fewer of
  them, they breed slower and suffer heat or cold stress, fading out about 5 °C past the limit. So
  animals with different ranges spread at different rates, sort themselves by climate (cold-lovers
  up the mountains, warm-lovers in the lowlands) and shift with the seasons.
- **Migration.** An animal can stay put, migrate with the seasons to the opposite side of the map
  (north in summer and south in winter, or east in summer and west in winter: in the Showcase map
  that's up into the mountains for the summer and down to the coast for the winter), or wander the
  whole map following the food. Migrants trek over ground they can live on (land animals can't cross
  the sea), slowing as they reach the far side; on the trek they graze less, so a long journey
  through poor country costs them. Seasonal migration needs Seasons on.
- **Starving.** Each animal has a hunger level where it lives: it builds where there is less food
  than the animals there need (too many of them, the plants grazed bare or buried by snow, the prey
  gone) and eases where food is plentiful. Hungry animals stop breeding; starving ones die off fast
  and wander further looking for food. The inspector shows each animal as well fed, hungry or
  starving, and the Wildlife panel warns how many are starving (or that they have died out).

Paint them in with the Animal tool. They show in the map key, the Wildlife overlay (the most common
animal in each place), the inspector and as small dots in their colours; dying forest and river runs
also show in the terrain colours.

## Lakes up high, and snow in the lowlands

Still water evaporates far faster the higher it lies (thin, dry, windy air and strong sun: up to
about twelve times the lowland rate), so high basins hold only small tarns, not big lakes; running
water in streams, fed from upstream, doesn't get that boost. With Seasons on, Water → **Summer
evaporation ×** multiplies how fast lakes and ponds evaporate at the height of summer, easing in
from spring and out in autumn.

Snow in a maritime lowland rarely lasts: near the sea the air stays mild and moist, so snow there
melts at a lower temperature and faster; mild lowland ground melts snow from below all winter; and
rain falling on snow washes it away. Lowland snow is gone within days to a couple of weeks, the
foothills clear in spring, and only the high mountains keep their snowpack into summer.

## Civilization

Towns are founded where people would choose to settle: a comfortable climate (a yearly mean of
roughly 8–20 °C), fresh water or the coast close by, fertile flat land, timber and fish within reach,
safe from floods and lava, and away from other towns. A town clears farmland around it (fields: no
forest grows back there) and grows toward what its fields, and the sea if it's on the coast, can
feed; farmers clear more land than they need, so a town grows until the fertile land around it runs
out. Drought years cut the harvest and mild summers improve it; a town with no river or lake nearby
stays small; dirty drinking water slows it; floods, wildfires, lava and storm surges cost it people.

**Farmland.** Every cell of town needs at least three cells of farmland, so a town builds out only
once its fields allow. Any land can be made into farmland if it can be watered and has a growing
season: it is cleared (forest and all), levelled, or on a slope cut into terraces (level steps), and
irrigated from the nearest river or lake, which it draws down (a dry year or too many fields can run
a stream dry, and then the fields get only the rain). Fertiliser and soil wash off the fields into
the nearest water, polluting it. Farmland is its own biome (as are towns).

As it grows it paves its streets: pavement is flattened, sealed (rain runs straight off), doesn't
erode and grows nothing. It lightly pollutes any water beside it, and every patch of pavement always
sends heavy pollution down the drainage: the rivers below towns run murky, and the pollution pours
into the sea at their mouths (where it spreads with the currents, feeds blooms and harms the sea
beds and sea life).

Roads are laid out over the land as road builders would: along valleys and contours rather than
straight over the hills, avoiding steep slopes, crossing rivers only where they must. They have to be
kept up: weather, frost, floods, fire, landslides and steep ground wear them, and the towns near them
repair them (a bigger town keeps up more road, farther out). A neglected road cracks, then breaks up
and grows over; only a road in working order lets towns grow along it and brings trade.

Roads carry the traffic of the towns they serve (nearer and bigger towns most). A busy road is
widened to two lanes, a very busy one to three, the new lanes graded and paved beside it (and more
road to keep up).

**Worn-out fields.** Cropping wears out a field's soil (faster when irrigated, worked harder): a
freshly cleared field is rich, and over the years its harvest falls. Worn-out fields next to the town
are paved and built on (housing, shops, workshops), so the town grows into its old fields; worn-out
fields farther out are left fallow, and slowly recover. Either way the farmers clear fresh ground
farther out, so a town grows in rings, its core spreading over the fields as the fields move outward,
and when the good land within reach is used up its numbers rise and fall with the soil.

**Industry.** A town past a few hundred people builds an industrial area on the water's edge (a
river, lake or the coast: for transport, cooling and dumping), one solid mass-paved block that grows
with the town. It brings work and trade (the town can support more people), and it pours pollution
on a very large scale straight into the water beside it and down the drainage. Industry counts as
town for the three-fields-per-cell rule.

A young settlement hunts the game around it (your land animals) for much of its food, thinning it
out; as it grows and takes to farming, hunting fades away.

Roads are built by terracing the hills along the route to an even grade and paving it, bridging the
rivers. Towns grow out along their roads; big neighbours build roads to each other; a crowded town
sends people to found a daughter village nearby, linked by road. A town that dwindles away is
abandoned: its fields go back to the wild and its pavement slowly breaks up and grows over.

**Boats and harbours.** A coastal town builds a harbour on the shore, and its fishing fleet grows
with the town (you see the boats working the water around it). The boats catch whatever lives under
the water within their range (your sea animals among it) and land it as food; they trawl the sea bed
(seagrass, kelp and coral are torn up) and foul the water a little. A wrecked, polluted or fished-out
sea yields less, so a big fleet can collapse its own fishery. Boats also carry settlers across the
water: a town with a harbour can found villages on islands and other shores (linked by sea, not road),
and sends boats out to settle islands nobody lives on yet; without boats, towns can't cross the sea.

**Quays.** A coastal town of a few hundred armours its shore, more of it as it grows: the land along
the water is raised above high tide and walled, and the water in front dredged deep, making a steep
drop-off where the tide can't reach in (no tidal flats, no flooding at high tide) and where boats can
tie up, so harbours are easy to build there. Building it destroys the sea bed it dredges, damages
the beds around and clouds the water with silt and pollution; a working quay keeps fouling the
water at its foot and wearing the beds there down. Waves don't wear a quay and no sand gathers on it.

**Earthworks.** A town past a few hundred people reshapes the land around it: hillsides and unwanted
slopes are cut into level terrace platforms (high ground dug away, low ground filled up to the same
level), and knobs rising above the town are cut down. The spoil is dumped into the shallow sea along
its coast, building new flat land out from the shore above high tide (land reclamation), or, with no
sea in reach, tipped into hollows. Dumping smothers the sea bed and clouds and pollutes the water.
The inspector marks cut, terraced and reclaimed ground.

Polluted rivers show clearly: murky ochre-brown water, opaque even in a thin stream, with stained
banks.

**Dams, bridges and fires.** A town past about 700 people walls off a narrow river valley near it with
a concrete dam (its crest about 4 above the river), and a reservoir fills behind it for the town's
water; the dam stops fish swimming upriver, traps the river's sediment, and its works pollute the
river. Where roads cross rivers or the sea they're carried on bridges, which need upkeep like the
road and drip their runoff into the water below. And people start fires: farmers burn forest off to
clear it for fields (slash and burn), and fires get away from towns by accident, far more often in a
dry season; either can escape into a wildfire.

**Flat fields, canals and forest roads.** Only ground gentler than the **Max farm slope**
slider (15° by default) is cleared for fields; steeper hillsides must first be cut into level
terraces by the town's earthworks. A field's own surface is what counts, so a level terrace step
passes even though the riser beside it is steep. A field that later turns too steep (a landslide, a
river cutting into it) is given up. A town of a few hundred whose fields are largely dry digs up to
three **irrigation canals**: stone-lined channels from the nearest river or lake out to the middle
of its dry fields. Sluices keep a working canal running, so the fields along it are irrigated, and
it draws down the river it taps. Roads bridge canals rather than paving
over them, and an abandoned channel silts up. Towns also push **exploratory roads** out into the
deepest forest nearby (one at first, up to four as they grow). Each road fells a strip of trees,
thins the forest either side, and lets the town spread out along it. Towns pollute the sea heavily
from their shores, outfalls and drains. A town can only grow about a third beyond what its streets
house, so it grows as fast as it builds and doesn't boom and crash.

**Sewage.** Every town, however small, pipes what its streets, works and harbours shed straight
out to the nearest open sea, wherever that is on the map, and its fields' runoff goes the same way.
It all pours out at one spot, the outfall, and spreads through the sea from there. No channels are
dug for it; sewer channels from older levels are filled in. A road's runoff stays beside the road,
with no foul stream down the valley. Only towns on a map with no sea still drain into their
streams.

**Kept ground and growth limits.** Ground people keep up doesn't erode: farmland, towns, roads,
industry, harbours, quays, dams, canals, plantations, anything paved, and ground that's been cut,
terraced, quarried or reclaimed. It barely washes away (about 3% of the usual rate), and it doesn't
slump, slide or blow away, because its walls, banks and drains are maintained. At the coast, the
waves don't wear it away either: it's banked and armoured like a quay. Terraces, reclaimed land and
quarry floors are built about 1.6 above high tide, out of the waves' reach, so the sea can't eat
into flattened lowland. Terracing and quarrying lower the streets, works, roads, fields and
plantations in their way along with the ground around them (a road is re-graded, not left on a
ridge); bridges are left as they are. Each step, any spike left standing above the ground around it
is levelled, on kept ground or at the edge of cuttings and quarries, single cells and small clumps
alike, and any hole left in kept ground is filled. A scrap of kept ground left standing out in the
sea, its surroundings long washed away, is washed away too. Harbours, quays, dams and canals are
left as built. A town's growth tails off smoothly as it gets big (a soft limit): what it can support
is scaled by 1 / (1 + support / (25,000 × Expansion speed)), so even huge farmland can't feed a
runaway city. The steady clearing of new fields also slows as a town's farmland grows. Terracing only cuts ground that stands above the town, down to the terrace step below it. Ground below the town is never cut, and ground already on its step stays put, so cuttings can't deepen pass after pass into pits. Fields, plantations and canals that end up under the sea are destroyed: sunk, eroded away, or drowned by a storm surge. The crop or trees die and the land is no longer used, and the salt ruins the soil, so it takes years before the ground can be farmed again.

**Timber plantations.** Each town keeps about twice as much land under timber as under fields.
It picks the land where forest grows best, out to three times its town's reach, preferring an
existing forest. A plantation takes a compact block of that forest, grown out from the site up to
the **Plantation plot size** (120 cells by default; the slider goes from 20 to 2,000). On open
ground that suits trees, it plants a round block of that size instead. Small plots are felled and
regrown faster and rotate more often, and leave wild forest between them. A town-made plot far
bigger than the plot size, from an older level, is cut back to the part nearest its centre, and the
rest returns to the wild. Each town
keeps 2 to 4 plots to rotate among: it always starts a second, and goes on to up to four while its
timber land is less than twice its farmland. With the **Extra plantations** setting on, it keeps
starting more without limit, small villages included, wherever it finds land. Every
village (20 people or more) must have a plantation. A village without one looks twice as far afield
for land to plant. Failing that, it turns a block of its own fields over to timber, the fields that
would grow trees best, the outer ones first. In dry country these become watered, tended woodlots
that still grow. A plantation is only abandoned for worn soil after it has given at least one
crop. Plantations are planted with fast-growing stock and tended. A plantation is only cut once its
trees have grown back almost everywhere (80% of it near full cover). The town fells one plot at a
time, with a pause after each felling. The next plot it fells is always a different one (never the
same plot twice running while it has another): the one that has gone longest since it was last
cut. So it clears one plot, waits, moves on to another, and so on, while the others grow back. Then the whole plot
is clear-felled at once, leaving bare brown ground with slash
and the soil a little thinner. Natural forest joining onto it is felled with it and taken into the plantation, up to the plot size. Then the plot is replanted to grow again. Each crop of timber takes nutrients out of the soil (the
plantation's soil falls by about a fifth with every felling), and trees regrow more slowly on worn
soil. Each clear-fell also strips the soil itself: hauling, ruts and bare ground washing off take
about 30% of its depth. A plantation builds almost none back, since it's a young crop of one kind
whose litter goes with the timber. Trees regrow more slowly on thin soil, too. When a plantation's nutrients are exhausted (below 30%) or its soil is stripped too thin (below 10% depth), it is abandoned to recover. It goes back to
the wild and its soil slowly comes back (about 270 steps from worn out to plantable). The town starts
a new plantation on fresh land elsewhere, and plants only land whose soil has recovered (nutrients to 60% and some depth of soil), so
plantations rotate around the country. A road runs from the town centre out to each plantation. The wood adds to the town's trade (up to
30%). A town's own farms and streets can take over its plantation land, and an abandoned
plantation goes back to the wild. Plantations are monocultures of even-aged
trees, with no understory, no old or dead trees and no food, so they have very low biodiversity and
support no wildlife. Your animals die out or move away from them, and the Animal tool can't put
any there.

**Livestock, harbours and the Destruction slider.** Towns grow in pairs of cells: each cell of housing
needs another of infrastructure (streets, markets, workshops, wells). Once a town has a few hundred
people it can terrace moderately steep ground (up to about 35°) into level fields; terraced fields
count as level on their benches. Farm **livestock** graze the understory of the woods around the
fields (within about 5 cells), eating and trampling seedlings, so forest health falls there. A town
past a thousand people **needs a harbour** for its trade: it looks farther along the coast, then
for a river or lake landing (no fishing fleet there). A town without one can't grow past about a
thousand. The **Destruction** slider (0 careful, 1 normal, 3 ruthless) scales three things:
slash-and-burn clearing, every pollution load from streets, works, farms and sewage, and how often
and how much the towns cut hills into terraces.
The **Harbour** tool (⚓, under Civilization) builds a harbour where you click on the shore of the
sea, a lake or a big river. It goes to the nearest town (within about 40 cells), and a town that
already has one moves it there. A sea harbour gets a fishing fleet; a lake or river one is a trade
landing. Shift-click closes the nearest harbour, though a coastal town will build itself a new one
in time.

**Quarries, breakwaters and reclaimed land.** Towns past about 250 people terrace often and in bulk
(up to 20 platforms at a time). Towns past 500 **quarry** whole hills and mountains, in one
concentrated place: each town works a single pit well out beyond the town and its fields (at least
10 cells past its reach), on the biggest hill it can find there and away from other towns, with a
haul road out to it. The quarry face moves about inside the pit, cutting the highest ground down a
level at a time. The pit widens bit by bit, up to about 12 cells across, until the hill there is
down to the town's level. Only then is a new pit opened somewhere else. A big town works several
faces at once, all in the same pit. The rock
first goes into the harbour's **breakwater**, a causeway three cells wide and faced as quay. It is
tipped from the harbour toward the deepest water nearby and grows longer with the town (up to 40
cells), and the harbour moves out to its tip. What's left builds new land along the shallow coast.
Every tipping smothers the sea bed and clouds and fouls the water; quarrying fouls the streams below
it. Quarry pit walls are cut back in benches to about 50°, never left sheer, and quarried,
terraced and reclaimed ground counts as kept ground, so rain doesn't gully it into spikes. The
**Quarrying** switch turns quarrying off entirely. A pit is never dug deeper than the lowest ground around it, so it always drains rather than becoming a closed basin, and streets and works in its way are re-graded with it, never left standing on pillars. The Destruction slider scales how fast all of this goes. Farmers also keep clearing a little
more land each year even while the town isn't growing.

Towns spread fast and hard, with no caps on their expansion. A town's reach grows with its
population (times the Expansion speed), and its fields reach twice that far. Each step a town builds
at least 6 cells of town and clears at least 14 of fields, or half of what it still needs if that's
more. There is no limit on the number of towns, their quarries' reach, their breakwaters' length,
their quays, industry, canals or forest roads; only the land and its people limit them. Daughter
villages are founded twice as often as before. About 30% of new fields are burnt off first.
Pollution loads are 1.5× what they were, quarries cut 2.2 deep with a wider face, and livestock
graze farther into the woods. The **Expansion speed** slider goes up to 10 and the **Destruction**
slider up to 10. Above 1 they raise both the chances and the amounts: how many cells a town builds
or clears in a step, how far out it reaches, how many terraces it cuts, and how many quarries it
works at once.

**Protected zones.** Any polygon you draw can be made a protected zone (🛡 in the Drawings list): it
is kept wild. No town is founded or built inside it, no farmland is cleared, no industry is built,
and roads between towns go around it (unless there is truly no other way). What was there already
stays.

**Limited-harvest zones.** Any polygon can also be made a limited-harvest zone (🪓 in the Drawings
list), with or without protection. Its land is kept as woodland: towns never clear it for fields. Timber plantations inside are kept small: a quarter of the
Plantation plot size, and a felling can't spread past that into the forest beside it. A plot inside
is cut only when it has grown back fully (95% near full cover), and once cut it's left alone for a
long while (about 90 civilization steps) before it may be cut again, so harvesting goes much
slower there.

**Restrictions.** Each polygon also has its own set of restrictions (⚙ in the Drawings list opens
them under the shape, and the button shows how many are on). Each one is a separate switch:
- **No new towns:** no towns are founded inside, and towns don't spread their streets, industry or harbours into it.
- **No fields:** no land inside is cleared for fields.
- **No timber plantations:** towns don't plant timber inside or fell their plots there. Plantations you paint are still allowed.
- **No roads:** roads between towns, forest tracks and road widening keep out, going round it unless there's truly no other way. Footpaths are still allowed.
- **No earthworks:** no terracing, quarrying, quays, breakwaters, dams, or dumped spoil.
- **No hunting:** towns don't hunt your animals inside.
- **No fishing:** boats don't fish or trawl the sea inside, making it a marine reserve.
- **No fires set:** towns don't burn land inside to clear it, and no fires get away from them there. Lightning still can.

A protected zone (🛡) has the first five on, and a limited-harvest zone (🪓) has No fields on.


**The Land use overlay.** *Land use (clear view)* in the Overlay list shows what every cell is
used for in flat colours: fields (greener where irrigated), timber plantations (outlined, so you can
see where each one ends; brownish where just felled), towns, industry, roads, harbours, quays,
dams, canals, and wild land. Nothing is drawn over it: no pollution stains, no murky or silty
water, no clouds, fog or smoke.

**Painting plantations.** The **Plantation** brush (🌲, under Civilization) paints timber
plantation onto open land, and onto the nearest town's own fields, for the nearest town within
about 80 cells. The ground is planted with saplings, and the town tends it, fells it when grown
(together with any wild forest joining it), and replants it. Painted plantations are never given
up; the town rotates among them instead. When one's soil is worn out (nutrients below 30% or soil
depth below 10%), the town stops working it and lets it rest. A resting plantation is neither
tended nor felled: its trees grow back wild and its soil recovers. While none of a town's painted
plantations is being worked, it takes up the rested one whose soil has come back best (nutrients
60%, some depth of soil). So with two or more painted plantations, the town works one while the
others rest, in turn. Resting plantations show in the inspector and, paler, in the Land use
overlay. Painted cells join a painted plantation of that town nearby, or start a new one. Hold
Shift to clear plantation back to the wild.

**Footpaths.** The **Footpath** tool (🥾, under Civilization) lays a footpath where you drag. Shift-drag across one to cut out just that stretch (the rest stays, as separate footpaths); the ✕ in the **Footpaths** list removes a whole one, and **Remove all footpaths** clears them all. It
follows the lie of the land between the two ends like a road does (around the steepest ground,
along valleys), but it isn't built: no grading, no paving, and no upkeep, so it never wears out or
needs repair. Start the next drag at either end of a footpath (within about 4 cells) to carry the same path on, so a long winding path is laid a stretch at a time as one footpath with one name. It's drawn as a narrow, pale trodden trail. Feet keep plants from closing over it,
though there are no trees on the path itself. Each footpath's name is written small along the path
at its middle, turned to follow it. Name or remove footpaths in the **Footpaths** list (Life tab,
Civilization); hold Shift while dragging to remove the footpaths along a line.

**Bulldozing.** The **Bulldoze** brush (🏗, under Civilization) tears down anything built under it:
town streets and houses, industry, roads and bridges, harbours, quays, dams and canals. A dam's
wall is knocked down to the valley floor, letting its reservoir go, and a canal is filled in. It
leaves bare, broken ground that plants slowly come back to. Fields and plantations are left alone
unless you hold Shift. A town whose streets are all gone is abandoned.

**Towns live on timber.** A town burns and builds with wood all the time: it uses about 1.5 loads a
step for every thousand people. Its stock is filled by felling its plantations (and by the Harvest
tool). A small village gets by gathering fallen wood from the forest around it, but a town of a few
hundred or more can't. When the stock runs out and the wood coming in doesn't cover what the town
uses, it can support far fewer people (down to about a third) and shrinks until timber flows again.
Its label shows 🪵 while it's short. The town list shows its stock, what it uses, and how short it
is.

**Harvesting by hand.** The **Harvest** tool (🪵, under Civilization) clear-fells the plantation you
click, whether or not its trees are grown. It counts as its town's felling: the timber goes to the
town, the soil is worn (fewer nutrients, thinner), and the plot is replanted with saplings at once
and takes its turn in the town's rotation. Felling young trees gives little wood but wears the soil
just the same. The **Wood harvested** graph (Graphs window, Civilization) shows the timber felled between samples, by the towns and with the Harvest tool; each felled cell yields as much as its trees had grown.

**Clearing fields.** The **Clear fields** tool (🚜, under Civilization) takes farmland out of
farming. The fields you paint over are abandoned and left as bare ground with poor, worn-out soil:
little humus, almost no plants and no irrigation. Plants return only slowly, and no town will farm
the ground again until its soil has recovered. Holding Shift wears out the soil of any ground the
same way without clearing anything.

## The world grid

The world goes on past the edges of the map. It is divided into cells, each a full map of its own,
laid out on a grid; you work in one cell at a time and travel between them from **World grid** in
the Map tab (click a square next to yours, or any you've been to). A level from before the grid
becomes the centre cell, (0, 0).

**Frozen cells catch up.** The cell you leave is saved, compressed, to the browser with the date it
was left, and nothing happens there while you're away. When you come back it catches up on the
years it missed: its towns grow, farm, fell timber and spread, and its plants regrow. This is a fast-
forward (up to about 80 civilization steps, at most a few seconds) without the full water and
erosion. The calendar (year and season), every setting, the preset and your animal species are
shared by the whole grid; the map itself (terrain, water, plants, towns, drawings, probes) belongs
to each cell.

**New cells continue the land.** A new cell is generated with the same preset and its own layout (a
seed taken from its position on the grid; the volcano preset carries on as mountains around its
centre cell). Its terrain is then bent, over about 40 cells in from each edge, to meet the edges of
the cells already beside it. Each time you enter a cell, its edges are eased back into line with its
neighbours' over about 10 cells, so the ground stays continuous however each side has eroded.

**Across the borders.**
- *Rivers:* a river running off the edge of one cell comes into the next as a spring at the border,
  in the same place, with about the same flow.
- *Towns and roads:* each cell knows the towns in the cells around it. A town of a few hundred people
  builds a road toward the nearest town in the cell next door (within about 160 cells). The road
  runs to the border where the straight line between the towns crosses it. When you next enter the
  other cell, the road is continued from the same spot on its edge up to the town. The two towns
  are then linked and trade over the road.
- *Animals:* the outer few cells along each border are drawn toward the numbers of your animals
  along the facing edge of the cell next door, as they were when it was left. Animals wander in
  where there are more of them across the border, and out where there are fewer; ordinary
  spreading carries them on inland. A cell's animals along its edges are recorded each time it is
  left.
- *The sea:* pollution, silt and saltiness mix across the border the same way, so a fouled sea next
  door seeps in along the shared coast.
- *Boats:* a town with a fleet of two or more boats and a few hundred people now and then sends 50
  settlers across the sea to a neighbouring cell, sailing out where open sea meets the edge. When
  that cell is next visited, or first made, they found a village on the best coast near where they
  crossed, linked to the town they came from.

Storage: the grid's list of cells (their edges, rivers, towns, road ends, when each was left and a
small picture of each) is kept under `grid-<size>`; each frozen cell under
`cell-<size>-<grid id>-<x>,<z>`; the cell you're in is the ordinary autosave. Generating a new map,
or loading a level from a file, starts a new grid.

## More of civilization: mines, smoke, migration, disease and worn-out land

**Mining.** A town of a few hundred sinks a mine into the hard, ore-bearing rock near it (granite,
basalt, gneiss, schist and the like, just beneath the surface), with a haul road out to the pit's
edge. More mines come as it grows (one more for every 3,000 people). The open pit is deepened year
by year, up to about 14 down, and the waste rock goes onto a spoil heap beside it, downhill. The
heap is raw and poisonous: nothing grows on it, little grows around it, and its acid, metal-laden
drainage fouls the streams down to the sea. Each working mine makes the town richer, so it can
support up to 40% more people. Mines are earthworks, so the No earthworks restriction keeps them
out, and the Destruction slider sets how fast they're dug.

**Air pollution and acid rain.** Smoke from industry (heavily), towns and mines drifts downwind with
the prevailing wind, about 2 cells a step, spreading and thinning as it goes. Where it settles, acid
rain falls: forest health drops, and where the smoke is thick, the trees die back. The soil of
fields turns sour and loses fertility. The *Air pollution* overlay shows it, and so does the
inspector.

**Wildfire smoke.** Every burning cell pours smoke into the air, far more than any town. It is kept
apart from the towns' smoke (world.fireSmoke) because it is soot and ash rather than the sulphur
that makes acid rain, so it doesn't sour the soil or kill trees. It drifts downwind the same way, and a
big fire's plume can cover a large part of the map. It clears faster than the towns' haze, and much
faster while it rains. A town under thick smoke has a few of its people die each step (😷 on its
label). The *Air pollution* overlay draws both kinds of smoke, the inspector shows *Wildfire smoke*
separately, and the *Smoky air* graph tracks how much of the map is under smoke.

**Migration.** People move along the roads and sea routes between linked towns. They leave the
town that is more crowded, nearer to or past what its land can support, for the more prosperous
one, faster the bigger the difference. Booming towns draw people in, and failing ones empty, some to
ghost towns. The town list says when people are moving in or away.

**Epidemics.** Now and then disease breaks out in a crowded town, more readily where its water is
dirty. It spreads through the town, killing some of those it strikes, and along roads and sea routes
to the towns it trades with. Then it burns out within about 40 steps, leaving the survivors immune
for a good while. A town with an outbreak shows 🤒 on its label. The **Epidemics** switch
(Civilization) turns them off.

**Overgrazing and desertification.** In dry country, the farms' livestock strip the grass and scrub
around the fields down to bare soil, which blows and washes away. The land degrades toward desert:
little grows back there, the soil thins, and the bare ground creeps outward where it's dry. Taken off
grazing, it slowly recovers, more slowly the drier it is. Degraded land shows sandy on the map and in
the inspector.

**Replanting.** Every plantation is replanted with saplings straight after it's felled, so it
never lies bare. Plantation land that used to be fields (fields a town turned over to timber, or
fields you painted with the Plantation brush) is planted out with nursery stock: it starts further
along and grows back about three times as fast.

**An invasive pine.** The plantations are planted with a fast-growing exotic pine, and it escapes.
Every plantation is all pine. From the plantations, and from wild forest it has already taken, its
seed spreads slowly into the native forest around: tree by tree, a few cells a decade, and now and
then a long jump on the wind or with birds. Seed also travels along the roads, on boots, wheels and
timber carts. A road that passes a plantation or invaded forest picks it up, carries it along the
road network, and the forest beside the road is invaded too, far from where it started. Where the
pine takes hold, the native trees' seedlings can't establish under it, so forest health falls. It
supports no wildlife: an animal can live in an invaded forest only as far as the native trees
remain. It doesn't grow on open ground, and dies back where the forest is cleared or burnt.

It shows as a darker, bluer green in the forest, in the *Invasive trees* overlay and in the
inspector. The **Invasive trees** brush (🌿, under Wildlife) paints it into forest, and Shift cuts it
out, though it will creep back from invaded forest nearby. The **Invasive plantation pine** switch
(Civilization) plants the plantations with native trees instead. Pine already loose in the wild
keeps spreading, though, into those native plantations too, and wild pine felled with a native
plantation is no use as timber.

**Old fields go back to forest.** Fields that go out of use are remembered as old fields. That
includes fields abandoned with their town, left fallow, given up as too steep, or cleared with the
Clear fields tool. With forest near enough to seed them, they grow back to forest, not grass, and
about twice as fast as other open ground: scrub and then trees, with no grass sward to hold them
back. Where the invasive pine is near, or its seed has come down a road, it's quick to colonise
them as a pioneer on bare, disturbed ground, the one place it grows outside forest. So an old field
can come back as native forest, pine or a mix. Once it's forest again, it's just forest.

**Water that doesn't blink.** A thin sheet of water drags on the ground (more friction the shallower
it is), so sheets creep and settle instead of sloshing to and fro. Soaking in and the extra
evaporation of still water go by how still the water has been over the last few seconds, not at
that instant, and take at most a few percent of it per step. So a pool shrinks steadily instead of
vanishing and refilling. On screen, water fades in and out, appears above 0.1 deep and disappears
only below 0.06, and the damp ground under it darkens gradually.

## Windstorms

Now and then a gale sweeps across the map with the prevailing wind, fast and wide. It throws trees:
patches of forest go down (windthrow), worst on exposed ridges and coasts, in old tall stands, and
on wet ground where the roots don't hold. The fallen trees become dead wood, fuel for later fires,
and their litter goes into the soil. A stand thins out, or in a bad storm it's flattened outright,
one tree taking the next down with it. The gaps grow back to forest: the seedlings and saplings already growing under the old trees come up in the light, even on ground where new forest couldn't start from scratch. Dead wood rots away over the years, feeding the soil as it goes, and only mildly slows the seedlings. In autumn the gale strips the broadleaf trees' leaves early,
and they stay off until spring. About one year in ten (with Seasons on) is a **windstorm year**
(💨 on the calendar bar), with gales far more often and fierce enough to clear whole forests. The
**Windstorms** slider (Climate tab) sets how often they come; 0 = none.

## Fire resiliency

The **Fire resiliency** setting (Wildfires) makes big fires harder for rain to put out. Once a fire
is large (more than about 80 cells burning, fully by about 500), its heat and the updraft over it
dry the air and drive the rain off, so rain puts it out far more slowly: about three times as
slowly at 0.5, five times at 1, and nine times at 2, where a big fire burns on through the rain.
Small fires, standing water and snow put fires out as before. 0 = rain puts out any fire alike.

**Towns clearing the pine.** A town clears the invasive pine only where it must: where it presses on
its own fields, streets and works, or where it has got into the town's plantations (when they're
native). Work gangs cut it out there, the worst first. The work costs the town people, about one for
every 0.4 of a cell's worth of pine cleared, and the cut pine is worthless as timber, so it isn't
added to the town's wood. The **Towns clear invasive pine** switch (Civilization) turns it off.

## Climate change (`src/sim/climateChange.js`)

A Civilization setting (**Climate change**, with an **Emissions** slider). Greenhouse gas in the air
(world.carbonPPM) starts at 280 ppm. The towns add to it: burning (1.5 × 10⁻⁶ ppm a person a town
step), industry (4 × 10⁻⁴ a cell) and wildfire (2 × 10⁻⁴ a burning cell); the sea and the land take
0.02% of the excess back up each step. The climate warms towards 3 °C for every doubling of the gas,
but slowly (0.3% of the way each step). Since 1.6.0b the warming moves the climate settings
themselves rather than a hidden offset: each step's warming is added to the **Temperature** slider
(climateParams.seaTemp), **Evaporation** rises 7% and **Global rain** 3% (where there is any) a
degree, and world.warmed keeps the total. So snow lines and tree lines climb, glaciers shrink,
species move uphill and the sea warms, and you can see it on the sliders (and move them back
yourself). While it's warmer the sea rises (0.00025 a step for each degree), applied to the sea level
setting a little at a time. Switched off, it stops moving them: they stay where it left them. A save
from before carries its old warming over onto the Temperature slider when it's opened. In a test
with the gas held at 560 ppm, 400 steps moved the Temperature slider from 22.0 to 27.1 °C and
Evaporation from 0.020 to 0.029. The *Greenhouse
gas* and *Warming* graphs (Climate) track it, and the menu bar shows the warming. In a test, a city
of 8,000 with 200 cells of industry raised the gas from 280 to 401 ppm and the climate 1.28 °C in
three years (at about 500 town steps a year); with its emissions then stopped, the warming went on
rising to 1.43 °C a year later before slowly easing (1.27 °C two years on), and the sea had risen
0.73.

## Forest carbon (`src/sim/forestCarbon.js`)

Every cell holds carbon: in its trees (up to 4.5 t, more the denser and older the stand: young
regrowth holds a quarter of what old growth does), its grass (0.3 t) and its soil's organic matter
(up to 1.5 t, built up under long-standing forest). The map's store (world.carbonTotal) is recounted
every town step; what it loses to felling, clearing and fire goes into the air as greenhouse gas
(0.004 ppm a tonne) and what regrowing forest gains is taken out, so the land's carbon feeds climate
change. **Overlays → Forest carbon** maps it, the inspector shows it, and the *Carbon in the land*
graph tracks it. In a test the map held about 107,000 t, old growth 5.5 t a cell and bare ground
0.04; burning a 40×40 block of forest released 1,552 t, which became 6.2 ppm of greenhouse gas.

## Predators, livestock and trophic cascades (`src/sim/ecology.js`, `src/sim/civilization.js`)

Grazers already browse young trees (world.browse holds the forest back from regrowing). Now they
also fear their predators: where the animals that hunt them are about, they keep moving and browse
up to 65% less, so the young trees there get a chance (the landscape of fear). Towns' livestock
graze the land around their farms, and predators there take some of it (food lost, up to 30% of
the town's); towns cull the predators around them, hardest near their herds (**Predator control**,
Civilization), and guard their herds (**Herding & fencing**): fewer losses, and so less culling.
Cull the predators away and the grazers they kept in check boom and browse out the young trees, and
the forest stops regenerating: a trophic cascade. **+ Deer & wolves** (Life → Wildlife) and the New
simulation dialog's *Deer & wolves* add a starter food web: deer (meadows and young trees, avoiding
deep snow) and wolves hunting them. In a test over 260 steps, deer on their own rose to 0.65 (as a
share of what the land can hold) and browsed the land to 0.58, while with the wolves they stayed at
0.066 and browsing at 0.055, and land that was regrowing kept more cover (0.56 against 0.51 and
falling). Around a town of 1,500, culling cut the wolves nearby from 0.041 to 0.009 and the
livestock lost by half; good herding cut the losses to a sixth and left more wolves (0.015).

## Pollinators (`src/sim/pollinators.js`)

Bees, hoverflies and butterflies (world.pollinators, 0…1) live where there are flowers and nest
sites: meadows, scrub and old fields best, open woods and forest edges well, deep closed forest
poorly, towns, bare ground and plantations hardly at all, and the farmland itself only a little.
They forage about three cells out, and fewer are about in winter. The farms' **Pesticides**
(Civilization, 0–1) kill them on the fields and, drifting, around them, but save some crop from
pests (up to 10% more). A field's harvest depends on how many pollinators reach it: 70% with none,
100% with plenty. **Overlays → Pollinators** maps them (farmland hatched), and the inspector shows a
field's pollination. In a test on a farming town's 248 fields, its crops yielded 86% unsprayed (0.23
pollinators on the fields), 82% at the usual spraying (0.11) and 78% sprayed heavily (0.01), while
the meadows away from the fields kept 0.85.

## Fire followers (`src/sim/fireFollowers.js`)

Some plants and animals live only on freshly burnt ground, and only in the **smaller burns**. Each
connected stretch of burnt ground is measured once its fire is out; a burn up to **Small burn size**
cells (Wildlife, default 400) counts fully, fading to nothing at two and a half times that. The heart
of a big burn is out of reach of wind-blown seed and of animals moving in from the edges for years,
and its hot fire cooks the seeds waiting in the soil. Fire-follower ground (world.burnSuit) is
remembered for a few years after the ash has gone and fades as the burn greens over.

- **Fireweed** (world.fireweed) arrives on the wind from fireweed nearby (a little from far off),
  carpets small burns in magenta for a few years and is shaded out as shrubs and trees return.
- **Fire poppies** (world.firePoppy) sprout from a seed bank in the soil (world.poppySeeds, under
  scrub and open ground) only after a fire: a summer or two of flowers, which refill the seed bank.
  A big fire reduces the seed bank to a third.
- Fire flowers are rich in nectar, so pollinators thrive on small burns.
- Animals: a new habitat, **Recent small burns**, and two new foods, **fire-following flowers** and
  **burnt and dead trees**. Animals of that habitat hang on thinly in the forest between fires and
  are drawn from far off to a fresh small burn (as fire beetles home in on smoke). **+ Fire
  followers** adds fire beetles, black-backed woodpeckers that eat them, and fireweed moths.

**Overlays → Fire followers** shows fireweed, fire poppies, small burns, burns too big for them and
fires burning. In a test, an 8×8 burn was 69% fireweed with fire beetles at 0.54 and woodpeckers at
0.04 after 1,200 frames, while a 34×34 burn (1,156 cells) next to it had none of them. A 6×6 burn
over a seed bank of 0.33 flowered at 0.68 fire poppies, and the seed bank grew to 0.59.

## Towns and parks washed away by the sea (`washAway`, `src/sim/civilization.js`)

Wherever the land goes under the sea for good (a rising sea, sinking ground, the coast eroding
back), the sea washes away what the towns built there: streets, roads, industry, harbours, quays,
dams and mines, and the footpaths. A bridge stands until the water is a cell's depth over it. A
town whose centre goes under is lost, its people gone. A park more than 60% under the sea is gone,
its polygon and its record. Fields, plantations and canals were already destroyed by the sea and
by storm surges. This runs with the towns' step, whether or not Civilization is on, and the status
line names what was washed away. In a test, the sea was raised step by step over a town 3.3 above it and a beach park beside it:
the town was lost when the sea rose 3.5, everything it had built was gone at
7.5, and the park went then too, while a national forest inland stayed.

## Land the sea covers becomes beach (`drownedGrassStep`, `src/sim/coast.js`)

A strict rule: any land the sea covers, below high tide or under a storm surge, becomes beach. That
includes grassland, forest, scrub, desert, bare rock, fields and plantations; built-over ground is
washed away instead. The waves strip its plants and turf and leave beach of the kind that suits the
spot (world.beachSand, world.beachType):
- **Mudflat** on flat, soft ground.
- **Shingle** on steeper or hard, rocky ground (black **basalt boulders** where the rock is basalt).
- **Sand** everywhere else.

Where the waves have already made a shore of it, that's the kind it takes. Out of the water again it
stays that kind of beach on the map, in the biomes and in the inspector ("Drowned land"). Plants
there can't grow past what the beach allows: bare at first, then dune grass or salt marsh, and only
slowly the land it was. At this map's average rain (0.39, 3,600 frames a year) it looks like
grassland again after about 55 years and has fully recovered after about 90.

**Reclaimed only as the rain washes the salt out** (world.beachSalt). Ground the sea covers is soaked
with salt (1 each time it's under water). Above high tide the rain leaches it out, and only the
freshened beach is taken back; both go by simulated years (since 1.7.0-beta.6), whatever the speed of
the seasons: salt −0.3 × rain a year and beach −0.12 × rain × (1 − salt) a year, where rain is the
place's rain (up to 1.2) × the season's (none in a dry spell). Its plants are held back by the salt
as well as the sand. In a test (stepping the calendar), at moderate rain (0.4–0.6) the salt was gone
by about year 7 and the beach by about year 22; in wet country (0.9+) the salt by year 3 and the
beach by year 10; then the forest grows back as usual. (Before, the rates went per step and a
drowned shore could stay beach for 60 years and more.)

**Storm surges don't reset it** (1.7.1b): ground above high tide that a storm surge washes over is
soaked and battered, not drowned: its salt goes up to at most 0.4 and its beach to at most 0.4 (any
recovery below that is kept), and its plants are knocked back to 0.3 (fields only rarely lost). Only
ground below high tide is turned back into fresh, fully salty beach. Before, every surge reset the
low ground behind a shore to brand-new beach, so a beach the big storms reach never greened over. In
a test with a surge every 3 years over ground 0.6–2.5 above high tide, it stopped showing as beach
by about year 8 and held grass and scrub between the storms.

In a test, the sea was raised 3 over 3,603 cells of land and then lowered again. All 3,603 became
beach: 2,317 of grass and scrub, 977 of bare ground and 309 of forest. On that map's hard rock most
became shingle, with basalt boulders, sand and a few mudflats.

## Fungi and root rot (`src/sim/fungi.js`)

**Fungal diversity** (world.fungi, 0–1) is the fungal life in the soil: mycorrhizal fungi partnering
with the trees' roots, and decomposers breaking down litter and dead wood.
- **Where it's richest:** under old forest of many kinds of trees, and most of all under trees whose
  roots partner closely with many fungi: pine, fir, spruce, larch, birch, aspen, oak, beech, alder,
  shore pine, Sitka spruce and cork oak. A mod species can say which it is with `ecto: true`.
- **Where it's poor:** under young or single-kind stands, in plantations (35%), on fields (30%) and
  built-over ground (10%).
- **What sets it back:** fire and smoky, polluted air. It builds back over decades and is lost fast.
- **What it does:** where it's rich, forest grows back faster (up to 1.3 times), dead wood rots
  sooner (up to 1.6 times), and soil builds faster from the decaying matter (up to 1.4 times).

**Honey mushroom** (Armillaria, world.rootRot, 0–1) is a root and butt rot, switched on by **Root rot
(honey mushroom)** under Wildlife, with a **Root rot strength** slider.
- **How it starts:** an outbreak starts now and then in old forest where there's none.
- **How it spreads:** slowly underground from stand to stand along bootlace-like strands, and now and
  then by spores to a stand up to half the map away.
- **Where it takes best:** old trees, trees stressed by dry soil, and plantations. It takes poorly
  where the soil's fungal life is rich.
- **What it does:** it thins the stand from a light infection up. Infected trees lose roots and crown,
  so tree density falls (by up to about two thirds). Some rot at the base and fall, more the heavier
  the infection, the old trees first. While a stand is infected it can't close up again (its cover is
  held down by up to a third). A heavy infection (over 0.55) kills trees fast, and some of the stand
  stops being forest.
- **What stops it:** with its hosts gone, it dies out and the forest grows back.

In a test on three patches of old forest (density 0.90, cover 0.95) after ten steps:

| Patch | Tree density | Forest cover | Still forest |
|---|---|---|---|
| Healthy | 0.90 | 0.95 | 64 of 64 |
| Light infection (grew to 0.44) | 0.49 | 0.83 | 64 of 64 |
| Heavy infection (0.83) | 0.19 | 0.74 | 54 of 64 |

**Tools** (Life group of the tool bar, Shift reverses each):
- **🍄 Fungi** brings fungi into the soil, as foresters and gardeners inoculate it. Fungal diversity
  rises where you paint, and the added fungi (world.inoculum) hold it up for some years where plants
  grow to host them, fading over about five. **Shift** strips the fungi out (fungicide, or sterilised
  or scraped soil).
- **🟤 Root rot** introduces honey mushroom into forest (it takes only where trees are), and it spreads
  from there. **Shift** cures it. It needs Root rot switched on.

In tests on a grassland patch, painting raised fungal diversity from 0.28 to 0.69. It was 0.46 a year
later and back to 0.30 after five years, and Shift took it to 0.08. Root rot painted into old forest
at 0.25 built up to 0.95 and spread to 192 cells in a year; Shift cured it to 0.03.

The **Fungi & root rot** overlay shows fungal diversity (pale to green to violet) with the rot over it
(orange, red where it's killing the trees). The inspector shows both, and the graphs add
**Fungal diversity** and **Root rot**. In a test seeded with three outbreaks and run without regrowth
for 600 steps (about five years), the rot reached 1,745 cells and killed 5.8% of the forest, still
spreading. In the full simulation the killed stands grow back once the rot has died out of them.

## Spotlight (`src/ui/spotlight.js`)

Hover over something and the map shows just that: its cells keep their colours and everything else
fades to white, until the pointer moves off. It works for:
- **Towns**: their row in Civilization, or their name on the map. Everything the town owns lights up
  (streets, fields, industry, roads, harbour), with its centre.
- **Parks and drawings**: their row in Drawings, or their name on the map. The area inside them (or
  along them, for a line) lights up.
- **Footpaths**: their row in the footpath list.
- **Animals**: their row in Wildlife. Brighter where there are more of them.
- **Tree species**: in the Tree species map key, or the Trees tab of Biomes & trees. Where each species
  grows, brighter the bigger its share.
- **Biomes**: in the Biomes map key, or the Biomes tab of Biomes & trees.
- **Snow and ice**: in the Snow & ice tab.
- **Land uses**: in the Land use map key.

Working out a mask takes a few milliseconds: 33 ms for a species and 11 ms for a biome on a 256×256
map.

## Fire-resistant and giant trees (`src/sim/species.js`, `src/sim/fire.js`)

Three new tree species have thick, fire-resistant bark (`fireproof`):
- **Giant sequoia**: cool, fairly dry mountain slopes with deep soil, up to about 90 m.
- **Coast redwood**: in the summer fog a little way in from a cool coast, out of the salt spray, over
  100 m.
- **Cork oak**: warm, dry country, about 20 m.

Every species now has a typical grown height. The inspector shows the stand's **Tree height** (now,
and when grown, growing with the stand's age), its share of **giant trees**, and its **Fire
resistance**. Giant stands hold up to three times the carbon of an ordinary old stand.

- **They live through smaller fires.** Where fire-resistant trees make up enough of the stand
  (world.fireproof over 0.15), a crown fire burns there as a surface fire: the undergrowth goes,
  most of the canopy stays, and the stand keeps its age.
- **A megafire still kills most of them.** Once a fire has burnt more than 2% of the map in all, or
  1.2% is alight at once, only about a third of even the thickest-barked stands it reaches survive.
- **They gain ground where fire comes back.** Without fire they grow slowly and lose out to faster
  neighbours (rare on a map that never burns); where fire has been through in the last few decades
  (fading over about 30 years) they're up to three times as competitive.

Tests with dense forest of fire-resistant trees (0.9) and heavy fuel:

| Fire | Fire-resistant forest left | Ordinary forest left |
|---|---|---|
| 100 cells | 100 of 100 | 0 of 100 |
| 400 cells | 400 of 400 | (not run) |
| 2,025 cells (a megafire) | 1,219 of 2,025 | 0 of 2,025 |

On a map with no recent fire, sequoia led 10 cells, redwood 7 and cork oak 93. Surface fires now go
out as soon as the undergrowth is burnt up; before, they could smoulder on without end.

## Farmland cap (`farmCapStep`, Civilization: Farmland cap %)

The most of the map's land that may be farmland, all the towns together (1–100%, default 100 = no
cap). Once the fields reach it, towns clear no more and grow only on the food they already have
(and the sea's). Lowered below what's farmed now, the fields farthest from their towns are given up
a few at a time (a tenth of the excess a step, at least 20 cells) and go back to the wild as old
fields. In a test with towns held at 4,000 people, farmland at 1.44% of the land fell to a 1% cap
over nine town steps and stayed there.

## Trails need walkers (1.7.1b)

Footpaths stay trodden while there are people to walk them. With no civilization (Civilization off,
or every town gone), the trails the towns made aren't walked any more: they're no longer kept bare,
so plants close over them, and after 240 town steps (about two years at the usual speed) they're
gone from the map and the Footpaths list. Footpaths you drew with the Footpath tool are yours and
stay. (Before, every footpath was re-trodden every step, civilization or not.)

## Buried trails and roads (1.7.2c)

Footpaths and roads buried by the land itself are gone: a stretch under lava, thick fresh ash (over
0.45) or a unit or more of new ground (pyroclastic deposits, a lahar or landslide fan, new rock), or
under the sea. Each footpath remembers the ground height along it (fp.h) and each road cell its own
(world.roadH, taken afresh whenever a road is laid or relaid, following the ground down as it wears
but not up). What's left of a footpath either side carries on as trails of its own if 4 points or
more; a road's buried stretch stops being road (bridges included; interstates are closed and rebuilt instead, 1.7.4), and towns may lay
a new one. In a test an eruption across a trail cut its 84 points into two pieces of 14 and 13, and
took 220 of an interstate's 508 cells.

## Keeping trails from getting too dense

Towns' trails (park trails, old-growth trails, wilderness trails) used to pile up: each one was
walked out from the town centre along its own route, and a town laid a new old-growth trail every
time a park took one of its trails over. Now:
- A new trail **keeps to the paths already trodden** where it can (path routing costs a fifth as much
  along an existing footpath), and **branches off the nearest footpath** when that's much nearer than
  the town.
- No new old-growth trail, and no new park trail loop, where footpaths already cover more than 7% of
  the ground around. A town's old-growth trails all count towards its limit, including those a park
  has taken over.
- **Thinning**: wherever footpaths cover more than about a sixth of the ground around, the newest
  town-made trails there are taken up and grow over, until it's thin enough. Paths you drew are never
  touched, and every park keeps at least one trail. This also clears trail mazes already on a map.

In a test, a lattice of 26 town trails over a 60×60 block (37% of the ground footpath) was thinned
to 4 (8%), keeping a path drawn by hand, and a second trail out to a spot near the first one's end
shared 47% of its route with it.

## Bare ground in reach of the waves is shore

Bare ground (plant cover 25% or less) below the reach of the waves (high tide plus 1.2, plus any storm
surge running) is never classed as Barren, Desert or Mesa. It is shore, of whatever kind the waves
have made of it (sim/coast.js): **Mudflat** on flat, sheltered shores, **Sand beach** where sand
gathers, **Shingle beach** on steeper or exposed shores with little sand (and basalt boulder
beaches), or **Sea cliff** on steep faces. The shore zone reaches as high as a storm surge does.
Ground flooded farther inland than the shore zone (water standing on it) becomes mudflat if it's
flat and shingle if not. This sets the biome the inspector, the Biomes overlay and the biome graphs
show. On the natural map each kind of coast has its own colour, strongly enough to tell them apart:
warm gold sand, cool blue-grey shingle, dark olive mudflat, dark rock for sea cliffs and near-black
basalt boulders. The wet lower shore below high tide is darker, so the tide line shows. In a test on a rocky island,
all 1,467 bare cells in reach of the waves (1,369 with a surge of 2) came out as shingle or sand
beach, apart from a little dune sand just above the waves' reach; none came out Barren.

## Performance (1.6)

*1.6.1: the coast step.* With the sea on it took ~86 ms (every tenth frame) on a 256 map; now ~41 ms
(median). The blurs of the sea (wave exposure, nearness to the sea, the maritime climate) are worked
out again only when the coastline has changed, at most every third step, and the breakwaters' shelter
only when they change; the dunes' and sandy ground's blurs every third step; each sea spot's fixed
quirks (temperature jitter, cold-water coral patches) once per map instead of with sin/cos every step;
the rock under the sea only where kelp could grow; and the cliff pass uses a precomputed sea mask.


Measured on a 256×256 map with a town, every feature on:

| | Before | After |
|---|---|---|
| Whole frame | 73 ms on average | 49 ms (median 46) |
| Water, one substep | 5.9 ms | 4.5 ms |
| Map recolouring | 26.4 ms | 9.4 ms |
| Water substeps a frame | about 4–5 of 6 (cut by the time limit) | all 6 |

- **Map colours:** a share of the rows is recoloured each frame, not the whole map: half at 192×192,
  a third at 256×256, a quarter from 384×384 up. Before, 256×256 recoloured everything every frame.
  Colours change slowly, so it looks the same.
- **Water:** for cells away from the map's edge, the step skips the edge checks on all 8 neighbours
  and uses precomputed offsets. Its scratch values are a typed array, and a check that ran once per
  cell now runs once per step. It calculates the same flows.
- **Spread out:** the vegetation, seasonal leaves and glacier, and coast steps (each run every ten
  frames) now each have a frame of their own instead of all landing on one.

No feature was removed or changed.

## Rivers fed by their catchments (`src/sim/rivers.js`)

*1.6.1: rivers form more easily, without carving anything by hand.* The network is laid out by the
area draining through each cell, counting at least a modest rain (0.45) everywhere, so dry country
gets its washes too (they run only when it rains: the water they carry is still the real rain), and
streams start from catchments half the size (threshold 60 ÷ River density instead of 120). Water on
the network evaporates at 0.35× the rate (shaded by its banks and kept moving) and soaks into its
bed at 0.08× instead of 0.15×, and the rain feeding it is 0.008 a second instead of 0.006. So small
streams hold on long enough to join up, and the water's own erosion cuts their channels. On a dry,
rolling map the network grew from 470 cells to about 1,100, and flowing river water from 466 cells
(at frame 494) to about 1,000 (at frame 910).


Rain on the hills runs downhill and gathers, so rivers form wherever enough land drains: a network
of small streams high up that join as tributaries into bigger rivers below. (Before, rivers came
only from rain you turned on, storms and springs you placed, so most land had none.)
- **The drainage:** every so often the land's drainage is worked out. Its hollows are filled to their
  spill points first (a priority flood in from the sea and the map's edges), so water routes through
  lakes and on downhill. Then each cell passes the rain falling on it (world.precip), and everything
  draining through it, to its lowest neighbour, highest ground first. world.drainArea is how much
  rain drains through each cell.
- **The river network:** cells with more than about 120 cells' worth of rain draining through them
  (**River density** 1; higher, and streams start from smaller catchments).
- **The flow:** each river cell is fed the rain of the land that drains straight into it from off
  the network (world.riverInflow), so the flow builds downstream as tributaries join. It's scaled by
  **River flow** and by the season's rain, less in a dry summer.
- **Carving:** the water simulation carries this water, and where it runs steadily it carves its
  channel. On flat ground the meanders setting makes the river wind. River beds soak away only a
  sixth as fast as other ground, because they're saturated.

Settings: **Catchment rivers** (on), **River density** and **River flow**, at the top of Land events.
In a test on a dry mountain map with no springs and no rain set, 1,145 cells formed the network,
the largest catchment held 3,035 cells' worth of rain, and about 300 frames in, 3,771 cells carried
flowing water where there had been none. With longer running the streams joined into a winding
river, with lakes filling the valley hollows along it. The drainage takes about 40 ms to work out,
every 20 steps.

## World dynamics (`src/sim/dynamics.js`)

Sixteen processes that make the world change and surprise, each a setting. They run every 30 frames,
and big events are announced in the status line.

**Land events** (Land tab):
- **River floods** (and *Flood frequency*): in storms and wet spells a flood now and then comes down
  the rivers for some days, swelling them over their banks onto the low ground beside them.
- **Town levees:** towns of 600 or more raise their river banks where their streets meet the river,
  keeping ordinary floods out. A flood that overtops a levee can breach it, and the town loses people.
- **Meandering rivers:** on flat ground the current cuts into the outside of each bend and builds up
  the inside, so the bends grow and walk across the valley floor.
- **Debris flows:** heavy rain on a fresh burn scar sends mud, ash and rock down the slope and along
  the gully, burying the ground and blocking the stream where it stops.
- **Starved beaches:** a dam traps its river's sand, so the beaches near that river's mouth get none;
  sea walls and docks starve the beaches beside them too. Starved beaches lose their sand, then the
  shore wears back.

**Climate events** (Climate tab):
- **Drought cycles:** dry and wet runs of years over a 6–12 year cycle (like El Niño), with drought
  years several running and then a run of mild ones. Needs Seasons.
- **Earthquakes** (and *Earthquake frequency*): a quake of magnitude 5 to 8 (big ones rare) sets off
  landslides on the steep slopes in reach, damages towns and lifts the ground along the rupture. An
  undersea quake over magnitude 6.3 sends a tsunami: it floods the low coast nearby, strips it to
  beach and hits the towns there hard.
- **Permafrost:** ground frozen all year where the mean is below about −3 °C. As it warms it thaws:
  the ground slumps, ponds form, and its rotting peat gives off greenhouse gas (with Climate change
  on).
  **Overlays → Permafrost** shows frozen ground (deep blue, colder and icier), ground still frozen
  but within about 1.5 °C of thawing (pale cyan), ground thawing now (red), thawed ground (brown) and
  ground never frozen (grey). Its key counts the frozen and thawed cells. In a test, a map cooled by
  15 °C froze 11,656 cells; warmed back, they all thawed within about 20 steps, a sudden jump.
- **Bark beetle outbreaks:** native beetles erupt in drought years or after mild winters, spread
  through stressed conifer stands and kill them, the forest going red then grey. Hard winters and
  the end of a drought knock them back.

**Ecosystem changes** (Life tab):
- **Wetland drainage:** towns ditch the wetlands near them; the ground dries out, its peat rots and
  sinks, and dry peat that catches fire smoulders underground and creeps on. **Rewet wetlands** lets
  them fill back up.
- **Seed dispersal:** each tree species grows only where its seeds have reached (world.speciesHere).
  Wind-blown pioneers spread fast, heavy-seeded trees slowly, with a few long flights by birds, so
  forest comes back from its edges after a big fire or clearing.
- **Invasive animals:** feral pigs escape from farming towns (rooting up soil and seedlings), feral
  goats are let loose by the harbours (stripping young trees), and ship rats come ashore and prey on
  the small animals.
- **Crop pests** (and **Crop rotation**): pests and blights break out in big blocks of fields and
  spread field to field. An infested field yields up to 60% less. Hedgerows and wild ground among
  the fields slow them, and so does rotation.

**Town life** (Life tab):
- **Trade:** towns joined by working roads, or both with harbours and boats, trade. Each specialises
  in what its land is best for (farming, timber, mining, fishing or industry). Food a town can spare
  is sold to its partners, more to those that make something else, so a trading town can grow past
  what its own land feeds. The town's tooltip shows its specialty and partners.
- **Urban heat & smog:** towns are up to 2.5 °C warmer than the country around them, and on still
  days their smoke builds up as smog, sickening people and plants.
- **Salt in irrigated fields:** in dry, hot country irrigation leaves salt behind (world.soilSalt). The
  harvest falls, and a field too salty to farm is abandoned under a white crust.
- **Ruins:** abandoned towns' streets and buildings stand as ruins, crumbling over the decades as
  forest grows up through them. Old roads stay visible as tracks.

**Overlays** for these layers:

| Overlay | What it shows |
|---|---|
| Bark beetles | the beetles, over the conifer forest they could reach |
| Crop pests | every field, by its pests |
| Soil salt | salt in the soil, over the irrigated fields |
| Ruins | ruins of abandoned towns and old roads |
| Drained wetlands | drained wetlands, darker over deep peat, and the wetlands still wet |
| Urban heat | how much warmer the towns are |
| Starved beaches & levees | beaches losing sand, healthy sand beaches, and town levees |
| Seed dispersal | how many tree species have seeded in at each place |

The Pollinators overlay is now called **Pollinators (bees)**, and both overlay menus are sorted
alphabetically, with None first.

Tests, on a 256×256 map:

| Feature | Result |
|---|---|
| Speed | 82 ms a frame with these off, 79 ms with all of them on |
| River flood | land water rose to about 800 units and drained away again |
| Earthquake | magnitude 5.0, one landslide |
| Tsunami | an undersea magnitude 6.8 quake set off three landslides and a tsunami |
| Bark beetles | conifer forest around an outbreak fell 34% in 12 steps (an untouched area 10%), the outbreak growing from 49 to 75 cells |
| Seed dispersal | seeds reached 78 of 400 cells of an emptied patch in 20 steps |
| Feral pigs, ship rats | arrived, with news |
| Wetland drainage | towns drained 8 wetland cells |
| Crop pests | 53 of 201 fields infested and the harvest at 90% without rotation; 35 and 97% with it |
| Trade | two harbour towns traded by boat; one bought in food for about 650 people |
| Urban heat | up to 2.5 °C over the town centres |
| Ruins | an abandoned town left 66 cells of ruins |
| Debris flows | 26 ran off a burnt, rained-on slope |
| Starved beaches | 253 beach cells near sea walls and docks |
| Drought cycles | 40 years ran `w....ww.........DD...D.w.wwDDD.D.wDww..D` (D drought, w wet): runs, not scattered years |

Levees, meanders, salt and permafrost run without errors but weren't measured: the test map has no
river through a big town, no dry irrigated country and no frozen ground.

## Town centres (`townCoreStep`, `src/sim/civilization.js`)

Every town grows a downtown out from its centre (Civilization: **Town centres**, on by default).
- **What's in it:** it's entirely paved: solid streets, squares and buildings, with no gaps of grass
  or trees.
- **How it grows:** a cheapest-path flood from the town's centre takes the gentlest ground first and
  flows round steep slopes, water, other towns and protected areas. It grows a few cells a step, to
  about one cell for every 80 people.
- **What it replaces:** fields, plantations and open ground in its way are built over. Roads,
  industry, harbours and the rest stay as they are, and a centre cell turned into one of those stops
  being centre.
- **On the map:** dense grey blocks and streets, the **Town centre** biome, and dark red on the Land
  use overlay.

In a test, a town held at 5,000 people grew a centre of 61 cells (its target 62) in 15 town steps,
every cell of it fully paved.

## Cliffs, sea stacks and wave-cut islands (`cliffStep`, `src/sim/coast.js`)

*1.7.1: no needles.* Earlier versions left one-cell rock needles along cliff coasts and in craters
and calderas below the sea: the tough-rock pattern was only 1–2 cells across, lone pillars were held
up, and rock slumping from the slope above landed on the held cliff cells, which could never shed it,
so they grew. Now the knots of tough rock are several cells across; a cell with the sea on three
sides, or on opposite sides (a fin), isn't held and falls fast; when a cell falls, any neighbour it
leaves standing alone falls with it; and rock slumping onto a held cliff goes over the edge into the
sea. Needles already in a saved map (standing more than 3.5 above their second-highest side) are
smoothed down once. In a test with the sea on and Cliff cutting at 3, needles went from growing
(102 → 251 in ~370 frames) to shrinking (133 → 104).

*1.7.1d: open sea only, and no spires.* Waves only work the open sea, joined to the map's edge
(world.openSea, a flood in from the edges): a hollow inland that dips below sea level (a steam-blast
crater, a caldera, a low basin) is a lake or a dry basin and gets no cliffs, stacks, surf or wave
erosion. Before, such hollows were cut into fields of rock spires. Stacks of tough rock aren't held
sheer, so they weather into rounded rocky islets. A stronger one-time clean-up also wears down
clusters of spires: a cell standing more than 2.5 above five or more of its eight neighbours is
brought down toward them, pass after pass; a straight cliff edge (about three lower neighbours) and
ordinary hills are left alone. In a test a 3×3 block of spires 10 high came down to a low mound
(4.8), a cliff step and a hill were untouched, and a basin dug below sea level got no cliffs.

Waves don't grade every coast into a sloping beach. Where the land rises from the sea they cut a
notch along its foot at the waterline (world.notch) until the rock above, undercut, falls: the cell
is cut down to a wave-cut platform just under low tide and the coast steps back a cell. A rising
coast cut back like this becomes a sheer cliff as tall as the land behind it, the way the red
sandstone of the Bay of Fundy or the chalk of Dover stands.

- **Which stretches go to cliff**: land beside open water with high ground within two cells (1.5
  above high tide) and little sand at its foot; then the coast's character, a smooth pattern ~22
  cells across (75%), the rock's hardness (25%) and the height (up to +0.25) must pass 0.42. So
  cliffs and beaches alternate along a coast, and low, sandy shores stay beaches.
- **How fast**: 0.006 × Cliff cutting × the wave-erosion setting (÷ its default) × exposure × (1.25 −
  0.6 × hardness) × (1 + 3 × storm waves) × (1 + 0.35 for each extra side open to the sea) per coast
  step; a cell falls when its notch reaches 1.
- **Hard rock stands as cliffs** (1.6.1): on igneous and metamorphic rock (basalt, andesite,
  rhyolite, granite, gneiss, schist, marble, tuff) the character gets +0.35 and a rise of 0.8 is
  enough, and sand only stops it at 2 deep; a new coast on such rock starts without beach sand. So
  crystalline coasts are mostly cliffs, sedimentary ones a mix of cliffs and beaches.
- **Necks** with the sea on both sides are cut 3× as fast, so headlands break off into islands.
- **Sea stacks**: knots of tougher, less jointed rock (a fixed small-scale pattern, threshold 0.74 −
  0.08 × Sea stacks & islands) are cut 20× slower, so the cliff retreats past them and leaves them in
  the sea as stacks and little islands, trees and all, until they're undercut too.
- **Standing sheer**: cells on the cliff face (world.seaCliff) are left alone by thermal creep and
  landslides; the waves clear their foot. They show as the *Sea cliff* biome where bare.
- Fallen rock leaves boulders and shingle at the foot and clouds the water; big falls (over 22) show
  on the seismograph.

In a test on a rolling-hills map (Cliff cutting 3): 813 cliff cells marked, 675 falls in about
1,300 frames, the bays' shores turned to dark sheer faces under green tops, and 20-odd 1–2-cell
stacks standing 2–3 above the sea. At the default (1) the first falls came after ~500 frames.

## Breakwaters (`buildBreakwater`, `src/sim/civilization.js`)

A coastal town of 500+ with a built-up waterfront (4+ quays) piles long mounds of boulders (land use
14) out at sea to shelter its harbour: up to 1 + pop/2,500 of them (× **Breakwaters**, at most 6),
8% of town steps × the setting. Each lies 6–16 cells out from the town's quays and docks, parallel
to the shore (the direction of open sea is the mean of the sea cells around the town), detached (no
land within 3 cells), in 1.2–14 deep water; a second and third are set off to either side. The crest
is two cells wide, 18–48 long, a little above high tide (sea + half the tide range + 1.1), with a gap
every 13 for the tide; under it a skirt of boulders slopes down under the water. The waves break on
it: the water up to a dozen cells round it is sheltered (exposure × up to 0.25), so the shore behind
erodes less and sand settles there, building the beach out. Breakwaters are kept ground: they don't
erode, slump or get cleared as stray spikes, and their boulders stay after their town is gone.

In a test, three were built off a bay's shore (33 cells); the wave exposure at the shore behind fell
from 0.68 to 0.32.

## Daily wind (`dailyWind`, `src/sim/wind.js`)

Every couple of days (a new spell of weather) the wind is drawn afresh: it veers off the prevailing
direction by a random ±22° × **Wind variability** (one spell in ten it comes from anywhere), and its
strength is the prevailing one × e^(±0.35 × variability), between 0.15 and 2.2, 15% windier in
midwinter. It turns to the new wind over a few steps. The wind field (fetch and wind shadows) is
traced again when the direction has moved 15°, on every other cell on big maps (about 10 ms on a 256
map); strength just scales it. Waves, surf and sea currents, spray, wind erosion, and the clouds, fog
and smoke on screen follow it; the rain still comes mostly on the prevailing wind.

## Peat bogs (`bogStep`, `src/sim/dynamics.js`)

A World dynamics setting (**Peat bogs**). world.peat is the depth of peat. Where the ground is cool
(annual mean −4 to 15 °C, best 0–11), flat (slope under 0.22; up to 0.52 where the rain is heavy, for
blanket bog) and waterlogged (soil moisture over 0.62, with rain), the moss grows faster than it rots
and peat builds up 0.0005 × the conditions a step (every 30 frames), up to 5, the ground doming up a
little. A bog spreads onto the wet ground beside it (+0.15 to the wetness next to peat over 1), and
peat over 0.6 keeps its own ground wet (soil moisture at least 0.7 + 0.06 × the depth): once formed
it holds on through dry spells. Peat over 0.8 is the *Peat bog* biome; vegetation there is held to
0.6 (dwarf shrubs, stunted trees, never forest). It holds 6 t of carbon a unit of depth
(sim/forestCarbon.js), several times an old forest's ~6. Drained (towns' Wetland drainage now ditches
bogs too), farmed or built on, it rots away 0.0015 a step (0.02 while burning), the ground sinking
and the carbon going into the air (climate change); a drained bog is heath shrubland until its peat is
gone. A map that has never had bogs gets the ones its land would have built up over the ages at once.
Overlay *Peat bogs*; the inspector shows the depth and carbon.

In a test on a flattened, wet, cool patch: seeded at 1.36 deep, 1.91 after 1,500 steps (the *Peat bog*
biome, 15.7 t of carbon a cell); drained, it was down to 1.53 after 300 steps and showed as shrubland.

## Importing a heightmap (File → Import heightmap…, or the Map section)

Any image can be the land: brighter is higher (a coloured one is read by its luminance). It's
resampled to the map's size whatever its own, its greys spread between **Heightmap lowest** and
**Heightmap highest** (Map section; one of the app's own exports carries its range in its file name and
uses that), and smoothed a little so an 8-bit image's 256 levels don't come out as terraces. Water,
geology, plants and the sea start afresh on the new land; Undo takes it back. In a test a 512×512
radial gradient imported with Highest 80 became a 256×256 dome 78.9 high, smooth all the way down.

## Crust age (`src/sim/crustAge.js`)

How long ago the rock at the surface formed (overlay *Crust age*, log colour scale; the inspector
gives it in words). Rock made during the simulation is dated from the year it formed: every new
surface deposit (lava, ash, blast and pyroclastic deposits) and every pluton or dike records its year
(world.rockBorn, world.intrusionBorn), so a fresh flow shows red and ages from there. The original
bedrock is dated by its province, varying a little from region to region: gneiss 1.1–1.5 billion
years, schist 0.6–0.8 billion, marble 0.35–0.45 billion; granite cores 200–400 million; sedimentary
layers 15–25 million at the top of the pile to a few hundred million at the bottom (so erosion
cutting down exposes older rock); volcanic plateau lavas 10–25 million; a stratovolcano tens of
thousands of years near its summit to ~1 million at its base. In a test on a 256 map the medians
were: metamorphic 1.15 billion, granite 312 million, sedimentary 207 million, volcanic plateau 18
million; a basalt flow cooled into rock that read "formed this year".

## Volcanic heat at probes (`volcanicHeatAt`, src/sim/volcanism.js)

A probe's Temperature includes the heat of any volcanism at its spot (and the inspector shows it as
Volcanic heat): lava there (up to ~1,150 °C, cooling), right by an erupting vent (~1,000 °C), a
pyroclastic flow passing within a few cells (300–800 °C), the blast front sweeping over it (a few
hundred degrees, less far from the vent), a wildfire burning there. Probes check every 3 frames and
keep the hottest since their last reading, so a passing flow or blast shows on the graph. In a test
(VEI 5 rhyolitic), a probe 9 cells from the vent went 11 → 705 → 806 °C and back; one 60 cells out
read 306 °C as the blast passed.

## Giant eruptions, sideways blasts and lahars (1.7.2, `src/sim/volcanism.js`)

**Giant eruptions** (VEI 7–8, any explosive type, from the Erupt tool or a zone) are in another league
from the rest: an M 7.5–8 quake; an ash cloud 1.8× as tall (about 290 cells for a VEI 7 on a 256 map)
with a much wider umbrella, longer-lived, and constant lightning; two (VEI 7) or three (VEI 8) times
the pyroclastic flows, heavier and faster; the blast front reaching past the map's edges at full
strength and burying the land in thicker ash; ash falling over twice the radius; the mountain always
collapsing into a caldera; and the climate cooled by 2–3.5 °C (VEI 7) or 4–6 °C (VEI 8) for 1–4
years, under a near-black ash sky (with clouds on). In a test, VEI 5 against VEI 7: quake M 6.5 vs
7.8, cloud top 122 vs 292, dense forest left 14% vs none, cooling none vs 2.2 °C for 2.2 years.

**Sideways blasts** (Mount St Helens, 1980): a whole sector of the volcano (about 100°, or 150° at
VEI 6) gives way down to its base in a giant landslide, leaving a horseshoe crater open on one side;
the debris avalanche pours down that way, fast flows race out after it, and the blast front, aimed
through the gap, is at full force that way and far beyond (reaching 0.5–1.2 of the map's width) but
weak elsewhere. At VEI 6 the rest of the mountain is stripped down too, so the volcano is all but
flattened. It happens in 8% of VEI 4, 25% of VEI 5 and 40% of VEI 6 explosive eruptions, and always
when a big landslide sets a zone off (the blast goes out the side the slide took away). A
"Flank collapse & sideways blast" quake shows on the seismograph. Settings (Volcanism & tectonics, Erupt tool, 1.7.2b):
**Sideways blast** (Sometimes by chance / Always / Never, for eruptions you start), **Blast direction**
(down the steepest flank, or towards a bearing in degrees as Wind direction), and **Sideways blast
chance** (× the natural odds, 0–3, for the Erupt tool on Sometimes and every zone's eruptions; at 0 a
landslide doesn't set one off either). In a test over 40 VEI 4 eruptions each: Always 40, Never 0,
Sometimes ×1 1, ×3 9, chance 0 none; aimed at 90° it went to 90°. Each volcanic zone's card has its own (1.7.2d): **Next
sideways blast** (By chance / Yes / No, for the next eruption only, back to By chance after) and
**Blast direction** (down the steepest flank, or a bearing); the card's last-eruption line says when
one blasted sideways. In a test a VEI 5 sideways blast
tore 4,247 units of rock off the east flank (M 6.7).

**Lahars**: every explosive eruption of VEI 3+ sends torrents of mud (fresh ash with rain and
snowmelt) off the mountain, 8 + 5 × (VEI − 2) of them (twice that for a giant), heading down the
steepest flanks. Runny, they travel far down the valleys; while fast on steep ground they scour a
narrow, deep ravine (more in soft ash) and carry the spoil, then spread it in fans where they slow.
In a test, ravines up to 18 deep.

**Snowmelt** (1.7.3): through the first part of a VEI 4+ eruption its heat melts the snow and glacier
ice off the mountain and far around it (12 + 10 per VEI above 3 cells, twice that for a giant), near
all of it close in; the meltwater floods down and feeds the lahars: once enough has melted, extra
lahars set off early, more and up to four times as heavy. In a test (VEI 5 on a snow-covered
mountain) all the snow went; 47 lahars at once, the biggest three times the old size.

**Volcanic bombs** (1.7.3): about two thirds of explosive eruptions (VEI 2+) throw blocks of rock out
of the vent on high arcs while they blast, up to 5 + 5 × VEI cells away (farther for a giant), seen
as glowing blocks in flight. Where one lands it punches a small crater with a raised rim, flattens the
plants and may set them alight.

**Bigger ash clouds and visible ash**: every explosive eruption's ash cloud is taller, puffier and
spreads wider than before, and ash falls thicker and lies pale grey over the ground (plants or bare
rock alike), fading into volcanic soil over a few years.

## Interstates (`buildInterstate`, src/sim/civilization.js; the 🛣 Interstate tool)

Drag across the map to set a direction: an interstate is built straight along that line from one edge
of the map to the other. Two lanes wide, dark asphalt with a dashed pale centre line. It doesn't wind:
the hills are cut down and the hollows filled to a smoothed grade no steeper than 0.12 a cell, never
below the sea (across low ground it rides an embankment just above it), with bridges over rivers,
lakes and the sea; the slopes either side are blended in. The state keeps it up: it never wears out,
towns or none, isn't washed away by the sea, and towns grow along it like any road. Shift-drag across
it to remove it. In a test across a 256 map: 651 cells, 285 of them bridges over flooded lowland, all
still road and in full repair after 250 frames, no step between neighbouring road cells over 0.18.

*Retaining walls*: slopes no longer slump onto kept ground (roads, towns, fields, terraces): a road cut
into a hillside or a town's streets aren't slowly buried by the slope above.

## Explosive rhyolite (`src/sim/volcanism.js`)

Rhyolitic eruptions (the Erupt tool's Rhyolitic type, or a zone's) are the explosive ones:
- **More explosive**: a VEI of 2 + 2 × size (a step above the others), and a zone's rhyolitic
  eruptions come out 35% bigger than its average.
- **A large earthquake** as they blast open: M 4.5 + 1.3 × size (M 5.8 at size 1), shaking the view hard.
- **Pyroclastic flows as hot avalanches**: 48 parcels a pulse, 4 pulses, starting at ~40 cells a
  second, heavy (mass 5), slowed far less (drag 0.2) and lasting up to 16 seconds. They hold on to
  their load while they're fast, pour down the valleys and spread it wide and thick where they slow
  (lobes 6–14 across, slumped into fans of ignimbrite), knocking down the forest in their path and
  setting what's left alight. In a test a VEI 5 eruption buried 21,441 cells (a third of a 256 map)
  about 1.1 deep, out to 216 cells from the vent.
- **The blast at VEI 4 and up**: a front of hot ash racing out from the vent at 12 cells a (sim)
  second, flattening the forest (downed trees: dead wood), wrecking towns and laying a skin of ash,
  strongest near the vent: out to 30% of the map's width at VEI 4, 55% at VEI 5, the whole map at
  VEI 6 and up (high ground well above the vent shelters a little). With it come fresh waves of fast
  flows. In tests: VEI 4 flattened all 1,227 dense-forest cells near the vent and barely touched the
  forest beyond; VEI 6 took the map's dense forest from 13,851 cells to 374.

**Ash clouds** (`makeAshCloud`, src/render/effects.js): an explosive eruption (andesitic or
rhyolitic) raises a column of billowing ash (two layers of lumpy puffs, up to ~2,300 at VEI 6),
dark near the vent and paler aloft, widening and churning as it rises to its height, (22 + 20 × VEI)
cells on a 256 map, then spreading out sideways into an umbrella that drifts downwind for half a
minute or more. It opens with a ring of ash bursting out along the ground, and at VEI 4+ volcanic
lightning flickers in the column.

**Mountain collapse into a caldera** (`collapseMountain`, src/sim/volcanism.js): the biggest explosive
eruptions can empty the chamber so fast the whole volcano falls in (80% of VEI 7+, 50% of VEI 6, 16%
of VEI 5), a third of the way through the eruption. The mountain out to where its slopes level off
drops into a wide, flat-floored caldera only 3 + 1.6 × size below its lowest rim, with sloping walls,
relaxed afterwards so no spires are left, and kept above the sea unless the rim itself is that low.
Nothing fills it by hand (since 1.7.1): the rain and the streams running in fill it into a crater
lake over time. Only a trickle of lava comes up on the caldera floor after. A caldera-collapse quake
of M 6.2 + 0.6 × size shows on the seismograph.

**Cone islands**: a small eruption (VEI 3 or less) whose vent is under a lake builds a cinder cone
(sides at ~35°, a little summit crater) up to 1.5 + 1.2 × size above the water: a conical island, as
Wizard Island rose in Crater Lake. Only a little lava comes out. In a test a VEI 2 basaltic eruption
in a 3-deep lake made a 25-cell island with its top 1.5 above the water.

**Ash on bare ground**: every ash fall, pyroclastic deposit and blast also lays grey ash
(world.ashFall) over the ground, bare rock and desert as well as plants, fading over a few years into
volcanic soil (sim/vzones.js).

## Volcanic zones (`src/sim/vzones.js`, the 🌋 tool)

Outline an area with the Volcanic zone tool, the way you draw a polygon (click points, close it;
shift-click removes one). Like a park it's a drawn polygon (world.vzones keeps the zone; its outline,
thinner than a park's and orange, is in the Drawings list, where ✕ removes both), and its heat and
chamber show in the *Volcanic zones* and *Underground* overlays. Each
zone (world.vzones, saved) is set up under Volcanism & tectonics and runs every 30 frames, on top of
any eruptions you start by hand. Every part below is a setting (vzParams), all on to begin with.

- **The magma chamber**: under the zone's middle, R = √area × 0.38 (3–34) wide and 7 + 5 × strength
  + R/4 below the zone's mean ground; shown in the Cross-section tool (glowing from the bottom up to
  how full it is) and the Underground overlay. It fills at Eruptions per decade ÷ 10 × (1.25 − 0.6 ×
  Stability) a year; full, it erupts.
- **The next eruption** is rolled as it starts filling: size Average strength × (0.55–1.45) × (0.75 +
  0.6 × Stability), 0.3–2.5 (the Erupt tool's sizes), a VEI of 1 + 2 × size. With Giant eruptions,
  3.5% × (0.5 + Stability) × (0.6 + 0.4 × strength) of them are gigantic (VEI 7). Its type is the
  zone's Eruption type unless Next eruption overrides it (once). The vent is the hottest spot near the
  middle (a fissure for basalt). The panel shows the chamber's depth, width and fill, the swelling,
  the SO₂, the expected VEI and roughly when; −10% / +10% magma buttons drain or fill the chamber by
  hand, and Erupt now fills it. **Next eruption VEI** sets how big the next one will be (VEI 1–8, for
  that eruption only; Rolled lets the zone decide): its size is worked back from the VEI for the type,
  VEI 7–8 are giant eruptions, and the swelling before it follows the choice.
- **Warning signs**: the ground over the chamber swells by fill × (0.6 + 1.1 × size) (×1.8 for a
  giant) and sinks back after; swarms of M 1.8–3.8 quakes over the chamber once it's over 72% full;
  the vents' gas (SO₂ t/day) surges × (1 + 6 × fill³); the groundwater and springs heat up by up to
  14 °C × fill².
- **Heat and steam**: the ground's heat (world.geoHeat) is strongest over the chamber and more the
  fuller it is; groundwater temperature (world.gwTemp) is 12 + 80 × heat °C. Where hot groundwater
  seeps into thin cracks it flashes to steam: steam quakes (M 1–3) more often the hotter and wetter
  the ground; now and then a steam explosion blows out a small crater (M 2.4–3.6, no lava).
- **Hot springs** in the hollows where the heat is over 0.38 and the groundwater over 0.42, with
  archaea in the hottest (over 80 °C) acid ones; **sulfur vents** on the hotter, drier ground,
  puffing more often the hotter the groundwater; **geysers**: half the springs over 62 °C, erupting
  every 8–180 "geyser seconds", shorter the hotter and fuller the groundwater; **sinter** laid down
  round the springs, building low terraces; **microbial mats** down the run-off, banded by its
  temperature (pale over 75 °C, yellow, orange, green, brown). Steam rises off them all on the map.
- **Crater lakes form by themselves** (1.7.1): no water is poured or topped up by code; the zone's
  craters and calderas are shallow basins kept above the sea that the rain fills.
- **Hydrothermal fields** (1.7.0-beta.3): springs and vents don't dot the whole hot area. They
  gather where a smooth pattern of fields (about 5–6 cells across) passes 0.82–0.9 with the heat:
  springs on the field's low ground (or on their own sinter mound, once built), vents on its hot,
  high ground near the chamber or the summit. Geysers are 18% of the springs over 62 °C. In a test
  the springs came to 28 cells in 4 groups (the main one 20) and the vents 24 cells in 5, where before
  some 130 vent cells were scattered over the zone.
- **Sinter terraces as steps**: each spring's run-off (downhill, and across level treads on away
  from the spring, to 14 cells and 6 below it) and the cells beside it are built up toward the level
  of the step above them, steps 0.55 high counted down from the spring, 0.0025 × heat a step. So over
  time the slope below a spring becomes a staircase of level pools, each with a rim dropping to the
  next. In a test, 600 zone steps turned the run-off into a tread 7 cells long, level to within 0.04.
- **Only hardy trees near the vents**: on hot ground (heat over 0.3) every tree but the tolerant ones
  fades out (pine 1, shore/lodgepole pine 0.9, juniper 0.55, birch 0.25 of their usual share), the
  cover thins on very hot ground, and nothing grows in a pool or on a vent.
- **Wildlife** won't live in a pool or on a vent; steaming ground and fresh ash are poor habitat.
- **Big landslides set off eruptions** (Landslides trigger eruptions): a big slide (a giant one, or
  one 24+ cells across, radius 12+) within 1.8 chamber widths of the chamber unloads it; with the
  chamber over a third full, it erupts early (marked "set off by landslides"), with only the magma it
  has (below). Small slides don't.
- **Unloading sets off eruptions** (Unloading triggers eruptions, 1.7.9): rock taken off the ground
  over a filling chamber by any means (erosion, landslides, digging, a neighbour's blast) lowers the
  pressure holding the gas in the magma. See the 1.7.9 notes at the end.
- **Eruption hazards**: **lahars** (snow melted and crater lakes emptied pour down as mudflows, as
  debris flows that bury plants, flood the ground and hurt towns), **ashfall** downwind (crops
  smothered by up to 85% for a season or so; plants thinned), weathering into **volcanic soil**
  (humus and farm soil built up, crops up to +25%), **calderas** after giant eruptions or ones of size
  2.2+ (a flat floor 5–9 down inside a steep ring), **crater lakes** (the hollows in a zone fill).
- **Giant eruptions**: the sulfur veil cools every temperature by 0.8–2.5 °C (climateParams.aerosol),
  fading over 0.1–2 years, and the ash darkens the sky and dims the sun (shown with clouds on).
- **Tourism**: towns within 26 cells of hot springs and geysers get food and trade from visitors.

In a test on a 256 map: a zone of 1,370 cells over the highest hill got a chamber 28 wide and 23
deep, 11–21 hot spring cells, about 130 vent cells, 40 cells of microbial mats and a geyser within a
few hundred frames, with steam quakes on the seismograph. Its first eruption happened to be giant:
VEI 7 (M 7.2), a caldera about 10 deep, the climate 1.1 °C cooler for about 1.4 years, the sky full of
ash and ash over much of the map.

**Zone craters, aftermath and chain reactions** (1.7.3):
- *Craters by size*: a zone's VEI 6+ eruption makes a crater of the whole zone: the land inside the
  outline drops to a floor 3 + 1.2 × (VEI − 5) + 0.6 × strength below the lowest point of its rim (kept
  above the sea unless the rim is lower), the walls sloping up over the six cells inside the outline
  (instead of the mountain's own collapse); a VEI 5 makes a crater 1.25× the chamber's width. The rain
  fills them. In a test (VEI 6), the floor fell to 18.1 on average (15.7 lowest) inside a rim of 21.
- *Aftermath*: when a zone's eruption ends, only what stands out from all round it is trimmed: a cell
  more than 0.6 above all eight neighbours, or below all of them, is brought back to that, then the
  needles are cleared as after any eruption. Ridges, valleys, flows and cones stay (1.7.9; before, the
  whole zone was blurred, which wore the land round a long basaltic eruption flat). A zone doesn't
  erupt again while its last eruption is still running.
- *Chain reactions*: a VEI 4+ eruption stirs up the zones round about (out to 60 + 25 × VEI cells):
  their chambers fill by (VEI − 3) × 0.25, less the farther away. One pushed full erupts early, its
  card saying which zone set it off. In the test a 60%-full zone next door erupted (VEI 3).

## Water minerals & pH (`waterMinerals`, `src/sim/vzones.js`)

world.waterMineral (0–1) and world.waterPH, every 30 frames: from the rock under the water
(limestone and marble 0.4 and pH 8.1, granite, rhyolite and gneiss pH 6.4, otherwise 0.12 and 7.1),
peat bogs (pH 4.4), hot springs (0.9; sulfuric pH 2.4 in half the very hot ones, otherwise alkaline
8.6), sulfur vents (pH 2.6), sinter (alkaline) and the sea (0.55, pH 8.1); then carried down the
drainage (sim/rivers.js), mixing 70% into the cell below and fading 7% a cell. Overlay *Water
minerals & pH*; the inspector shows the water's pH.

## Climate timeline (Climate)

Month by month, how overcast the sky is (climateParams.monthCloud, 0–1) and how much rain falls
(monthRain, × the year's average, 0–2), smoothly between mid-months. Until you drag a bar they're
null and follow the automatic pattern (grey skies from autumn into spring; the wet and dry seasons
from Dry summers). The rain timeline also sets the fire season: fuels are driest a few weeks into the
dry months. The overcast dims the sun and greys the sky.

## Canopy height (`canopyHeightAt`, `src/sim/species.js`)

How tall the canopy stands: the grown height of the species there (world.canopyHeight) × (0.3 + 0.7
× the stand's age) × the wind (down to 45% on the windiest, most exposed ground: wind-shorn trees),
fading in where the cover thins. Overlay *Canopy height*; the inspector shows it.

## Seismograph (`src/sim/seismo.js`, `src/ui/seismograph.js`)

A window at the bottom right of the map. Every shock is logged with a magnitude (world.quakeLog,
saved, the last 200): earthquakes (Land events, M 5–8, tsunamis marked), fault slips (5 + log of the
slip), eruptions (3 + 1.5 × the blast × √size) and their explosions, landslides (by volume, up to
5.5) and big cliff falls. The trace scrolls like a drum recorder: a faint background hum, a steady
volcanic tremor while anything erupts, the slow microseism of storm waves on the coast, and each
shock as a burst ten times bigger a magnitude (squashed to fit). The latest eight shocks are listed;
click one to turn the camera to it.

## Built-up waterfronts (`buildQuay`, `buildDock`, `waterfrontSprawl`)

Coastal towns build up their waterfronts, as hard as the **Waterfronts** setting says (Civilization,
0–2, default 1):
- **Quays** go up sooner and far more of them (up to about three times as many at 1), out to a wider
  reach, and they take the **beaches first**: the sand and shingle are paved over for raised decks
  with a sharp drop-off into dredged deep water.
- **Docks**: paved piers built straight out from the quays over the water, standing above the tide,
  with deep water dredged along both sides and off the end. They are spaced along the waterfront,
  about one for every six quay cells.
- **Dredged berths** (world.berth) beside quays and docks are kept deep: spoil from the town's
  earthworks is never dumped there, so reclaimed land doesn't swallow the docks.
- **Dense streets** fill the open ground behind the quays and docks, nearest first.
At 0 a town only walls the odd stretch of shore, as before. In a test, a town of 3,000 built 42 quay
cells, 4 dock cells and 70 town cells in 10 town steps, against 52 town cells without the sprawl,
and every dock cell had deep water beside it.

## Keeping your simulations

*Deleted simulations stay deleted:* their ids are remembered (deletedSims). A save of one that lands
after the delete (the last autosave of a simulation you'd just left) is cleared, never recovered
into the list, and autosave won't write to a deleted simulation.


The app asks the browser to keep its storage persistent (navigator.storage.persist), so that a
browser short of disk space doesn't clear the site's data. If the browser declines, the home screen
says so and suggests exporting the simulations you want to keep. If the list of simulations is lost
but their saves are still there, the home screen rebuilds the list from them.

## Tools for fuel, fire flowers, groundwater, fish, crossings and fish ladders

Brushes for the newer parts of the simulation. Hold Shift to reverse each one.
- **🍂 Fire fuel** (Life): piles up fuel on the forest floor where there's vegetation. Shift clears
  it, like thinning or clearing brush.
- **🌸 Fire flowers** (Life): sows fire poppy seed into the soil, and on fire-follower ground (a
  recent small burn) brings up fireweed, plus fire poppies if it's freshly burnt. Shift clears the
  flowers and their seed.
- **💧 Groundwater** (Water): raises the water table. Shift draws it down, as heavy pumping would.
  Left alone it drifts back to its natural level.
- **🐟 Fish** (Ocean): restocks the sea. Shift fishes it out, and below about a fifth a stock
  collapses.
- **🌉 Wildlife crossing** (Civilization): builds crossings on the road cells painted over. Shift
  removes them.
- **🪜 Fish ladder** (Civilization): gives the dams painted over a fish ladder. Shift removes them.

Pollinators, forest carbon and the greenhouse gas have no brush: they are worked out from the land
each step, so you change them through what they depend on.

## More wildlife settings

Wildlife has new settings alongside Population speed:
- **Food abundance** (0.3–2): how many animals each place supports.
- **Predation** (0–2): how hard predators hit their prey.
- **Roaming** (0.3–3): how far animals range and how fast they spread.
- **Hard winters** (0–2.5): how much cold, heat and deep snow kill (at 0, never).
- **Roadkill** (on): roads kill animals and split their ranges. Off, roads don't affect them.
- **Wildlife disease** (off): an outbreak now and then sweeps a crowded population for a while, worst
  where it's densest.
- **Fire followers** (on) and **Small burn size**.

## Roads, wildlife crossings, dams and fish ladders

**Roads split habitat.** Land animals crossing a road are killed by the traffic (4% plus a share for
every 3,000 people a day, up to 60% of those on the road each step), and they shun the noisy band
about three cells either side of a busy road (its carrying capacity there falls up to 97%), so a
busy road slows them spreading across and splits their range. With **Wildlife crossings**
(Civilization) towns of 500 or more build over- or underpasses (world.crossing) on busy stretches
of their roads where animals live thickly on both sides, at least 12 cells apart; animals cross
there safely and don't shun the ground around them. The inspector shows a road's traffic and what it
kills. In a test, deer filling the land north of a road 1,500 people a day used took about three
times as long to start colonising the empty land south of it (0.005 against 0.016 after 150 steps)
and were 16% fewer there after 600 steps; with crossings every 25 cells they did a little better
(0.007, then 11% fewer). (Animals still trickle across: the effect is a strong slowing, not a wall.)

**Dams block fish runs.** A town's dam (towns over about 700 people dam a river valley) now stops a
run like salmon reaching its spawning grounds upstream, all but 2% of it. With **Fish ladders**
(Civilization) towns give their dams fish ladders (world.fishLadder) and most of the run (60% of the
usual passage) gets past. The inspector says whether a dam has one. (Not yet tested in a running
simulation: the test map's rivers didn't reach the sea, so no run started.)

## Fish stocks, quotas and restoration (`src/sim/civilization.js`)

**Fish stocks.** The sea holds fish (world.fishStock) up to what it can feed (world.fishK: healthy
beds, oxygen, clean water). They breed back (3% a step at most, fastest half full) and drift through
the sea, so a marine reserve (an area drawn with *No fishing*) restocks the water around it. Fished
below about a fifth of full, they can't spawn well and recover only very slowly: a collapse. Boats
take their catch from the stock, fishing hardest near their harbour, and a town's catch is only what
its grounds hold. With **Fishing quotas** (Civilization) a town cuts its catch back once its grounds
(weighted by where it fishes hardest) fall under half full, and stops near a collapse. **Overlays →
Fish stocks** maps them (reserves hatched green); the *Fish stocks* graph tracks the sea's. In a
test over 600 steps on one harbour's grounds, 8 boats left them at 58% of full; 40 boats fished them
down to 3% without quotas but held them at 22% with quotas; 120 boats crashed them even with quotas
(they bit too late), and a crashed stock left alone had only recovered to 9% after 400 steps.

**Restoration** (Civilization, a setting): towns of 400 or more replant native trees on the
worn-out, burnt and grazed-out land around them, more when they're bigger and wild land near them is
scarce (the cover rises, the land stops degrading, world.replanted marks it for the inspector), and
take down a dam that blocks a fish run. In a test a town of 2,500 replanted 72 of the 876 worn-out
cells around it in 30 town steps.

## Groundwater (`src/sim/groundwater.js`)

Beneath the soil every cell holds groundwater (world.groundwater, 0 dry … 1 full). Left alone it
settles at a natural level (world.gwNatural) set by the rain, the soil and the lie of the land
(valley floors and hollows fill highest). Rain recharges it (less under pavement), water standing
on the ground leaks down into it, it seeps slowly towards its neighbours, and where it's full in a
valley bottom it seeps out into the stream as base flow, which keeps rivers running through dry
spells. Towns pump it from wells in a cone around them: their people (0.00004 a person a step) and
their farmland. Pumped faster than the rain refills it, the water table falls; where it's pumped
nearly dry the ground settles (subsidence, world.subsided, up to 1.5) and the town runs short of
water (its carrying capacity falls 30%). Stop pumping and it slowly refills. **Overlays →
Groundwater** shows how full the ground is, **Groundwater drawdown** how far the wells have drawn it
below its natural level (and where the ground has sunk); the inspector shows it and the *Groundwater*
graph tracks the map's total. Settings (Land → Water): *Groundwater* on/off, *Well pumping*. In a test
over 400 steps on ground whose natural level was 0.58, a village of 400 drew its wells down to 0.43,
a town of 3,000 to 0.23, a city of 8,000 to 0.09 (wells dry, ground sunk 0.2) and the same city
pumping three times as hard to 0 (sunk 0.52); left alone, the drawn-down city's wells refilled to
0.43. The step takes about 1 ms.

## Tree diseases (`src/sim/disease.js`)

Introduced pathogens, each attacking only certain native trees. None is present until you introduce
one: pick it under **Life → Wildlife → Tree diseases** (Introduce) and paint it in with the **🦠 Tree
disease** brush (Shift cures; *Cure* wipes one off the map).

| Disease | Hosts |
|---|---|
| Pine blister rust | pine, shore pine |
| Sudden oak death | oak, beech, maple, larch |
| Alder root rot | alder & willow |
| Needle blight | spruce, fir, Sitka spruce |
| Birch & aspen canker | birch, aspen |
| Cedar leaf blight | wetland cedar |

Each cell holds at most one disease (world.treeDisease) and how heavily it is infected
(world.diseaseLoad). The infection builds up in proportion to the hosts' share of the trees, and it
is worst on young trees: saplings are killed (cover thins, dead wood builds up), forest health
collapses because no young trees come through, and young stands are stunted (they stop maturing).
Now and then a whole clump of host trees dies at once, old ones too (cover and
tree density drop, dead wood piles up, and the gap fills with young trees). It spreads to
neighbouring cells where its hosts grow (more readily downwind) and jumps on spores, animals, boots
and timber: mostly 4–45 cells, mostly downwind, and one jump in ten lands 30 cells to over half the
map away. Roads carry it too: a road passing a heavily infected stand picks it up on wheels, boots
and logs (world.roadDisease, world.roadSpores, fading about 4% a cell along the road), and the host
trees beside a road carrying it catch it now and then, far from where it started. The *Tree disease*
overlay tints those roads in the disease's colour and the inspector shows *Carrying disease*. In a
test with a road through birch forest, a canker reached 227 cells in 40 steps (17 without the road),
43 of them beside the road more than 30 cells from where it began (none without it). Outbreaks burn out: the trees that survive are resistant (world.diseaseResist builds up
while a cell is infected and slows both the infection and its spread into that cell), so the load
collapses behind the spreading front, and an infected patch sometimes clears up on its own in a good
year. Resistance fades again over the years, so the disease comes back in waves. In a test, a canker
introduced in one spot reached across the map within 200 steps, infected 8,500 cells at its peak,
fell to about 850 by step 1,000 as the stands became resistant, then rose and fell in smaller waves
(1,000–2,200 cells). It dies out where its hosts are gone. The invasive pine is host to none of them. In a test, needle blight
dropped forest health by 0.55 in young stands and by 0.05 in old ones. The *Tree disease* overlay
colours each disease, the inspector names it, and the *Diseased forest* graph tracks its share of
the forest. Under an old canopy (age above 0.6) the steady thinning stops at cover 0.68, and whole
clumps die far less often, so an outbreak no longer strips the age off old forest: in a test,
needle blight spreading to 11,600 cells took 0.6% of the old growth (it took 18% before this).

With **Invasive plantation pine** off, every plantation is replanted with native trees at once and
kept weeded of pine; the pine already loose in the wild keeps spreading through wild forest.

**Population overlay.** *Overlays → Population* is a heatmap of where the towns' people live, in
people per cell: each town's people spread over the land it owns (most in its streets and houses,
by how built up they are; some in its works, harbour and quays; a few out on its farms, plantations
and mines), blurred a little, on a log scale (deep purple → red → orange → pale yellow at 60 or more
a cell) so a village shows as well as a city; land with nobody on it is grey. The inspector shows
*People here*. world.popDensity is rebuilt every town step and not saved. In a test, a town of 2,577
peaked at 28 people a cell and a village of 203 at 9, and the map summed to the 2,783 people of
both.

**Town labels.** *Show town labels* (View) hides every town's name label over the map. *Show park names* (View) shows
each park's and National Forest's name over it (the name alone, without the measurements your own
drawings show), and *Show trail names* shows the names written along the footpaths and park
trails: small, curving along the trail as it winds (smoothed, always the right way up), and repeated
along a long trail, one every couple of hundred pixels of it on screen. Turning either off hides
just those names. All three are saved with the level.

## Town parks (`parkStep` in `src/sim/civilization.js`)

A town of 400 people or more sets aside parks near it, each 10–18 cells across (times the **Park
size** slider, 0.3–3, under Life → Civilization; Wilderness Areas aren't affected). In a test, new
parks covered 21–53 cells at 0.5, 117–148 at 1 and 306–662 at 2. The **Park frequency** slider (0–5) sets how
often towns make parks and how many a town keeps (about one per 1,500 people, plus one, times the
slider); 0 stops new parks and Wilderness Areas. In a test, a town of 3,000 made 0, 2.3 and 7.7
parks in 150 steps at 0, 1 and 3. A park's outline is
an irregular blob, often drawn out longer one way than the other (up to about twice as long as it
is wide), with bays and lobes. It stops short where the wild land ends: at fields, streets, roads,
the sea, lakes and big rivers (a Commons only at streets, works and water). Most
parks go in wild land within 10–50 cells of the town, with nothing built, farmed or planted there. The town lays a trail out to each park and round it in a loop for people to walk. The kind
of park depends on what the forest holds, and each kind has its own restrictions. Every park bans
timber, fields, new towns and roads (footpaths are still allowed).

Parks protect only what is hard to find; where nothing rare is near a town, it makes no park.

**Out in the wild country.** A town looks for park sites up to 90 cells away, and a site counts for
much less the more of the land within 12 cells is developed (fields, streets, roads, plantations,
works); distance from the town counts only a little. So parks go to wild country rather than among
the town's own land. Old growth is always worth keeping: where old forest is common on the map it
still keeps at least 90% of its score, an old stand with nothing developed within 12 cells scores
higher, and each Old Growth Reserve already made lowers the next only a little (×0.88; other kinds
×0.55). Plantations beside old growth don't count against it. In a test where a town of 4,000 had
farmed and planted the land round it, its parks went an average of 63 cells out with about 4% of the
land around them developed; 3 of 11 were Old Growth Reserves, where before none were.

| Park | Chosen for | Also restricted |
|---|---|---|
| Old Growth Reserve | the oldest stands (age above 0.8), worth less where old forest is common on the map; at the edge of a timber plantation (within 6 cells) age above 0.72 will do and it scores higher, so old growth beside plantations is kept from the next felling (plantations nearby don't count against a site, other development does) | no fires, no hunting, no earthworks |
| Grove (*Fir Grove*, *Cedar Grove*…) | a tree under 8% of the map's forest that makes up at least 40% of the trees there | no hunting (no earthworks for towns over 2,000) |
| Preserve (*Wetland Preserve*, *Tundra Preserve*…) | a wild biome under 6% of the map's land (forest types, wetland, grassland, shrubland, tundra, mangrove, dunes, mesa, desert) covering most of the ground | no earthworks; hunting allowed |
| Refuge (*Deer Refuge*…) | an animal living several times more thickly than its average over the land | no hunting, no earthworks |
| Last Woods | forest where less than 30% of the land within 20 cells is still wild forest | no fires, no earthworks; hunting allowed |
| Beach (*Beach*, *Pebble Beach*, *Black Beach*) | an unbuilt stretch of sand, shingle or basalt beach within 55 cells (at least six beach cells together), its middle set a few cells inland so it takes in the beach and the land behind; each beach park already on the map makes another count for less | no earthworks (no quays, breakwaters or dumped spoil); hunting allowed |
| Commons | a block of the town's own fields, only for a town over 10 years old with less than 15% wild forest left within 20 cells | no fires, no hunting |
| Wilderness | see below | no fires, no earthworks; hunting allowed |

Woods and Game Woods (ordinary forest) are no longer made; any already on a map stay. In a test with
eight plantation blocks in a stand of 0.76-old forest, a town made 2.3 Old Growth Reserves (2 of
them at a plantation's edge) against 1 without the plantations, out of 9 parks either way.

**Old Growth Reserves on their own.** Old growth isn't left to compete with the other parks: each
town also reserves old growth separately, with an allowance of its own (about one reserve for every
1,200 people, plus one, times **Park frequency**). It looks up to 120 cells out for old growth
(older than 0.78 over the stand) in wild country (less than a fifth of the land within 12 cells
developed; plantations beside it don't count), preferring the biggest old stands and ones on its
Old Forest Trails. These reserves are larger (12–26 cells across, times **Park size**), and the
outline follows the old growth out to where the forest gets younger (below 0.7, letting a few
younger cells through), the sea, or anything built; next to an existing park the reserve joins it.
In the same test as above, 10 of 22 parks were Old Growth Reserves (89–566 cells each), reserving
about 960 of the map's 3,778 cells of old growth per run.

**Old-growth trails.** Outside the parks, a town of 300 or more now and then lays a trail out to a
stand of old growth near it (older than 0.75, wild, 10–45 cells away, outside any park), ending in a
short loop through the stand: the *Old Forest Trail* (numbered if a town has several). A town keeps
about one for every 2,000 people, plus one, times **Park frequency**. A stand people walk to is
more likely to become a park: within 8 cells of one, an Old Growth Reserve needs only age 0.72 and
scores higher, and when a park forms there it takes the trail in as its own (renamed after the park).
In a test in a stand of 0.78-old forest, a town laid three Old Forest Trails, and one of their stands
became an Old Growth Reserve in each run, taking in its trail; without the trails, none did.

**National Forests.** Every map gets one or two (chosen once, world.nationalTarget) large National
Forests, set aside for the whole map rather than by a town, but only once the map has a civilization
(at least one town, with civilization on): a map with no towns gets no parks of any kind.
Each covers the most heavily forested stretch of the map not already in one (over 45% forest within
about 45 cells), 60–90 cells across. Its outline follows the forest out to where it gives out (the
sea, or more than five cells of open ground) and is smoothed a little. No timber is cut inside (no
plantations planted or felled), and that is its only restriction: towns, farms and roads can still
go there, and towns can make their own parks inside. A trail runs through it the long way. It is
named after the nearest town within 60 cells, or else given a name of its own (*Stillwater*, *Eagle
Ridge*…). A young map waits until it has enough forest. Turn them off with **National Forests**
(Life → Civilization). In a test, the two National Forests covered 4,135 and 3,149 cells (80×79 and
78×67), 95% of it forest.

**Wilderness Areas.** A town of 1,500 people or more now and then sets aside a very large tract,
36–70 cells across, of the remotest wild land it can find 40–130 cells away. It picks the point
farthest from any town, field, road, works or park centre, with mostly living land around it.
Its outline stops at the sea, lakes and anything built, and a long trail leads out to it from
the town, ending in a loop through its heart. Each town makes one; it doesn't merge with other
parks and doesn't count toward the town's other parks. In a test, a town's Wilderness covered
3,666 cells, 127 cells away, and finding it took 125 ms (once).


A Commons lets a town hemmed in by its own development still make parks: the fields inside are taken
out of farming and marked as old fields, so they go back to the wild (and the restriction keeps them
from being farmed again). Parks go anywhere outside other parks: polygons you've drawn yourself, whatever they restrict, never
keep a park out (in a test, a polygon over the whole map with every restriction on still got seven
parks). Something the map's parks already protect counts for less, so each new park tends to protect
something different. A town may have about one park piece for every 1,500 people, plus one.

**Merging.** A new park whose centre is within a few cells of an existing park's edge joins it,
and ground next to a park scores a little higher, so parks tend to grow together. The merged park's
outline follows both parks' edges (keeping their bays, bridging the gap between them), it keeps the restrictions of both, and its name becomes *… Park*
(for example *Tordale Beech Grove Park*). The new ground's trail loop is linked from the middle of
the park it joins, and the park's trails are numbered. In a test, 11 park pieces formed 6 parks:
three merged parks of 2–3 pieces, 15–28 cells across, and three single ones. With the larger outlines, single parks covered 140–210 cells (for example 10×20 and 23×14 cells) and a park merged from three pieces about 400. In other tests, a town ringed by its own fields made Commons
(some of which merged), and a herd of deer packed into one patch got a *Deer Refuge* 3 cells from its
centre. A town whose district was farmed all round but for one wood made that wood its *Last
Woods*, and a big town found a *Tundra Preserve* and a *Coastal Dunes Preserve*. A coastal town made *Glenfield Beach*, taking in 21 cells of sand beach and the land behind, with no sea inside. A beach park's trail doesn't loop inland: it comes out from the town to the nearer end
of the beach and runs along the beach itself to the other end, a single narrow track over the sand,
shingle or boulders (the longest connected stretch of beach in and just outside the park). In tests,
beach trails ran 11–16 cells along the beach, many of them right at the water's edge.

The parks appear in the **Drawings** list as green polygons, where you can change their
restrictions or delete them; world.parkSites remembers each park. Turn them off with **Town parks**
(Life → Civilization).

**Trails spread disease and pine.** With **Trails spread disease & pine** on, footpaths (park trails
and your own) carry tree diseases and invasive pine seed on hikers' boots, the same way roads do.
They fade sooner along a trail than along a road (5% a cell rather than 3–4%). The host trees
beside a trail catch the disease far from where it started. In a test, spores fell from 0.83 to
0.05 over about 45 cells of trail.

## Fire fuel, megafires and firefighting (`src/sim/fire.js`)

Dead wood, litter and undergrowth build up on the forest floor (world.fuel, 0…1) where nothing
burns: faster under dense, old forest and where trees have died, gone where fire has passed. A fire
through light fuel (under 0.35) is a **surface fire**: it clears the undergrowth, but the canopy
stays and the trees keep their age. Through heavier fuel it climbs into the crowns: it spreads up to
2.5 times as readily, throws embers further ahead, and kills the stand. So a forest that burns a
little every few years stays safe, and one where every fire is put out builds up fuel until a fire
gets away as a megafire. In a test, the same fire through the same forest reached about 1,400
forest cells either way; with light fuel it killed no stands and no old growth, with heavy fuel it
killed 1,059 stands, 663 of them old growth.

**Fire suppression** (Civilization, 0–1, default 0.5): around each town (15 cells plus more for a
bigger town; world.fireGuard) firefighters put fires out, strongly near the town and less further
out; a big fire (300+ cells burning) overwhelms them. In a test a fire started beside a town was out
in 6 steps with full suppression and killed 1,063 stands with none. **Prescribed burns** (a
setting): in the cool, damp part of the year towns burn off heavy fuel in their parks and the forest
around them, a patch (9 cells across) at a time; in a test this took the fuel around a town from 0.8
to 0.62 over 300 steps. **Overlays → Fire fuel** maps the fuel (with the firefighters' ground
hatched in blue) and the inspector shows it.

## Wildfire history (`src/sim/fireHistory.js`)

Every wildfire is tracked as one event and numbered in order (#1, #2, …). After each fire step,
newly burning cells are grouped: a patch that catches next to a fire still going joins that fire,
and so does a spot fire started by embers within 10 cells of one; any other spark starts a new fire.
A fire is out once nothing of it has burnt for 40 fire steps. Fires burning at the same time (within a few dozen fire steps
of each other) whose burnt ground comes within **Merge fires within** cells (Climate → Wildfire →
Fire history; 4 by default, 0 = never) are merged into one: the smaller joins the bigger, keeping the
bigger one's number and name (and is named if together they pass the size for a name). Fires at
different times are never merged, however close. A spark within 10 cells of a fire still burning
joins it straight away (embers blown ahead). On the overlay, a smaller fire's label is hidden where it would overlap a bigger one's. Small fires are only numbered. Once a
fire has burnt 150 cells it is given a name, as real wildfires are: after a town within 40 cells
("Redwick Fire"), else after the land where it started ("Bear Ridge Fire", "Lost Creek Fire",
"Cedar Flats Fire"), never reusing a name.

world.fireScar remembers the number of the last fire to burn each cell, and world.fireLog the fires
themselves: year started and ended, cells burnt, and where. Named fires are kept for good; only the
last 300 small ones are kept. The **Historic wildfires** overlay colours the ground by the last fire to
burn it: each named fire its own colour with its name, number, year and size written over it, small
fires a dull brown, and fires still burning orange. **Climate → Wildfire → Fire history** counts the
fires and lists the named ones, newest first, and the inspector shows the last fire at each spot.

## Submarine volcanoes, ash on beaches and interstates, smoother aftermath (1.7.4)

**Submarine eruptions** (`startEruption`, `src/sim/volcanism.js`). A vent more than 1.5 under the sea
erupts as a submarine volcano. Deep (over 6 under): the water's weight holds the gas in, so there is
no ash column, blast, pyroclastic flows, crater, collapse, sideways blast, bombs, snowmelt or lahars.
Only lava comes out, 1.4× as fast, and white steam boils up at the surface over the vent. Shallow
(1.5–6 under) is Surtseyan: weaker steam-and-ash blasts (ash ×0.6, no flows), and the cone builds
until it breaks the surface. The lake cone islands of small eruptions are only for lakes now, not
the sea. A volcanic zone drawn over the sea behaves the same way: no lahars, and ash only from
shallow water. Its sea-floor vents bubble steam up to the surface where it's under 8 deep, and its
card says how deep it is and which kind it will be.

**Lava meeting water** (`lavaStep`). Under the sea or a lake (water over 0.3, or ground 0.3 under the
sea), lava no longer pushes the water aside. It is quenched where it lies into pillow lava. A cell
keeps no more than its neighbours' average +1.2, and the rest tumbles to the lowest neighbour, so a
vent builds a broad mound rather than a column. The water closes over it, with steam rising from the
surface. In a test a deep vent (19 under) built a seamount about 8 cells across that rose 25 and
broke the surface as a small island. It left no holes in the sea.

**Ash on beaches** (`ashBeaches`, `src/sim/coast.js`). Ash on a beach, dune or shore cell is worked
into the sand by the surf as grey-black volcanic sand (world.ashSand). This is fast below high tide
and slower above it, and the sand fades over about 50 years. The waves wash the ash off the wet
beach within a season or two (over high tide, slowly). Thick ash smothers the beach's plants.

**Interstates** (`buildInterstate`, `interstateRoute`, `src/sim/civilization.js`):
- **Route.** Drag across the map to set a direction as before. The road now runs from where that
  line meets one edge to where it meets the other, by a least-cost path over a coarse grid (about
  128 across). Each step costs its length, with heavy extra cost on a steep grade, so it follows the
  contours and climbs gently. Water adds 5× (bridges are dear).
- **What pulls it in.** Steps cost up to 55% less near towns, footpath junctions (three or more
  trail neighbours), lake shores and the coast, and parks.
- **Shape.** A slow wobble in the costs stops it running ruler-straight over plains. A penalty grows
  with distance from the line drawn and near the map's edge. The path is smoothed into long curves,
  and the grade profile then evens it out (at most 0.12 a cell). In a test the road swung up to 35
  cells off the line drawn, with steps no bigger than 0.24.
- **Interchanges.** Where a new interstate crosses another, an interchange is recorded
  (world.interchanges). Ground within 14 cells scores up to 2.8× in `siteScore`. With civilization
  on, an interchange with no town within 18 cells now and then gets one founded on the best ground
  nearby, linked by road to the nearest town.
- **Towns build interstates.** With *Towns build interstates* on, once there are six towns and 4,000
  people, now and then an interstate is laid through a big town (600+) that none passes within 20
  cells of. It runs via another big town 50+ cells away and on to the edges.
- **Density rule.** The first *Interstates before the limit* (3) are free. After that a new one is
  only built while interstates cover less than *Interstate land share %* (1.5) of the land. It must
  go through a town at least *Interstate spacing* (40) cells from every interstate, and new ones
  come more rarely the more there are. In a forced test the towns built 3 and stopped; 5
  interchanges and 3 interchange towns came of them.
- **Ash and lava.** Ash (over 0.12), lava or slide debris on an interstate no longer deletes it. The
  stretch is closed (world.istDamage, shown grey with the odd cone) and rebuilt by the state, towns
  or none. Each civilization step, each closed cell has a 5% chance of being cleared and dug back to
  its graded height (world.istH) and repaved, once any lava has cooled. In a test ash closed 126 of
  738 cells, and 74 were rebuilt in about 20 civilization steps.

**Landslides clear snow.** A slide strips the snowpack off its scar (all of it where more than 0.3 is
cut). The avalanche scours the snow from its path, and the debris fan buries it (6 units of snow per
unit of debris; thick debris also wears glacier ice down by 30%). In a test one slide cleared about
2,500 cells.

**Hot springs beyond the zone.** Hot water spreads out through the ground up to 14 cells past a
zone's outline. In porous rock (sandstone, conglomerate, tuff, limestone, basalt) full of groundwater
(over 0.5) it carries the heat much farther, with a square-root falloff. Springs, geysers, sinter and
microbial mats can rise out there (springs from heat 0.3), but sulfur vents only inside. In a test,
64 spring cells and 8 geysers formed outside a zone, up to 11 cells past its edge.

**Imperfect rims.** Calderas (a mountain's collapse, a zone's caldera) and blast edges now follow a
radius that wobbles with direction (`rimWobble`, harmonics 2–7, ±28% at most). In a test a caldera's
radius ran from 19 to 27 around it.

**Needles after eruptions** (`despikeArea`, `src/sim/landslides.js`). When an eruption ends, and
again when its lahars have stopped, clusters of spires within reach are smoothed. These are cells
more than 2.5 above five of their eight neighbours, or 3.5 above their second-highest side, as in
the once-per-world clean-up. Cliffs and anything built are left alone.

## Calderas without chasms, interstates without walls (1.7.4b)

**Caldera walls fall in** (`collapseWalls`, `src/sim/landslides.js`). After a caldera, a zone's
crater or a mountain's collapse, wherever a wall is steeper than the slope a landslide starts at, rock
slides off it onto the floor. That slope is `stableSlope`'s threshold, with hardness counting for
less in shattered rock and with no hold for built ground. This repeats for up to 24 passes until no
wall is steeper than that. The result is a wide bowl with rubble slopes round a filled-in floor,
never a shaft, and a later collapse in the same place fills the old one in. Fields, roads and
buildings on a wall go with it.

**Zone calderas** (`caldera`, `src/sim/vzones.js`):
- **Depth limit.** The floor goes no deeper than 6 (10 for a giant) below the land around it, scaled
  by the zone's strength. Repeated collapses widen and settle the floor instead of digging deeper.
  A basaltic caldera is 0.6× as deep.
- **Shape.** Each zone keeps its own rim (a seeded `rimWobble`, at 1.4× the usual irregularity), so
  collapses one after another follow the same ring faults instead of adding up to a circle.
- **Walls.** They slope over 0.7–1.3 of the radius.
- In a test, three VEI 5 collapses on one zone left the floor no lower than the land 32 cells out,
  and no walls steeper than the landslide slope.

**Built ground goes down with it** (`wreckGround`, `src/sim/volcanism.js`). Ground that a caldera or
crater drops by more than 0.3 loses what was built on it: fields, roads, buildings and terraces. An
interstate there is closed for rebuilding instead. Built ground otherwise never slumps, so it used to
stand as pillars and sheer faces over the collapsed land. A world saved before this gets a one-time
clean-up when it's opened (despike 4): any cell more than 3 above all eight neighbours is brought
down onto them, and anything built on it is cleared (interstates are left to the next rule).

**Interstates don't stand on walls** (`interstateSettle`, `istGround`, `src/sim/civilization.js`). A
closed stretch is rebuilt on the ground as it is now: the mean of the land beside it within 2 cells,
kept 1.2 above the sea. Before, it went back to its old grade, which left it standing on a jagged
wall wherever a blast or crater had taken the land down. Every civilization step, a stretch standing
more than 1.5 above the land on both sides is also regraded down onto it, and the road is evened out
along its length. In a test where the land under a stretch dropped by 6 under ash, it ended no more
than 1.59 above the ground beside it, where before it would have stood on a 6-high wall.

## Lava only quenches in real water; shallower craters; new worlds start clean (1.7.4c)

**Quenching only in real water** (`underWater`, `waterDepth`, `src/sim/volcanism.js`). Lava now
counts as under water only in the open sea (joined to the map's edge: world.openSea) or in water
standing on the ground. Before, any ground below sea level counted, including a dry crater cut off
from the sea. There lava never flowed: it piled up at the vent as steep columns, the slopes slumped
them down, and the next pour built them again, so spikes pulsed up and down through a basaltic
eruption. The same test decides whether an eruption is submarine. Quenched pillow lava now piles at
most 0.7 above its neighbours' average (was 1.2), near its angle of repose. In a test, a basaltic
fissure eruption into a crater whose floor was 6 below sea level left no spikes.

**Shallower craters that don't deepen:**
- **Zone craters** (VEI 6+). The rim is now taken from the land just outside the zone's outline (2–6
  cells out, its lowest quarter), not the zone's own edge. That edge was lowered by each collapse,
  so every later crater was dug deeper than the last. The depth is 2 + 0.8 per VEI over 5 + 0.4 ×
  strength: 3.2 at VEI 6, 4.8 at VEI 8. A low-lying zone sinks no more than 2.
- **Zone calderas.** At most 4 below the land round them (7 for a giant), scaled by strength.
- **A mountain's collapse.** 2.5 + 1.1 × size deep (was 3 + 1.6 × size).
- **Basaltic zones** erupt at VEI 4 at most unless you choose bigger (Next eruption VEI), and are
  never giant on their own: runny basalt lets its gas go in fountains and flows.

**New simulations start clean** (`startNewSim`, `src/main.js`). Starting a new simulation reused the
open world and reset only its grid arrays and a fixed list of others. Everything it had picked up
since stayed: its volcanic zones, interstates and interchanges, geysers, clock, carbon and warming,
fire and beetle counters and more. A new world could carry much of the last one into it. Now
everything a brand-new World doesn't have is dropped, and everything it does have is put back as new.

## Nothing carried between worlds; no pillars of built ground (1.7.4d)

**Opening a save starts from a blank world** (`blankWorld`, `src/core/worldGrid.js`; `openSimNow`
and `loadLevelFile`, `src/main.js`). A save used to be written over whatever world was open, and only
what the save held was replaced. A field it didn't mention stayed from the world open before, and so
did any setting changed there, since saves keep only settings that differ from the defaults. For
example, a save from before volcanic zones existed would open with the last world's volcanic zones,
ash, black sand, interchanges, carbon and town growth setting. Now the settings go back to their
defaults (resetParams) and the world is made blank before the save goes in. A test that loaded a
plain save over a world with all of those found none of them left.

**Travelling to another cell** of a world grid (`freshen`) now drops everything else the last cell
picked up as well: its volcanic zones, geysers, interstates, parks, fire record and more. Only what
the whole grid shares (GRID_SHARED) is kept: the switches, the calendar, the climate (carbon and
warming), the animal species and the sea level.

**Saved now:** `interchanges` and `geysers`, which used to be lost on reload.

**Each loaded world gets a new id** (world._loadId). The coast's wave-exposure cache and the
seismograph use it to notice a new world in the same World object.

**Built ground goes down with the land everywhere.** Anywhere the ground is cut away by more than 0.3,
fields, roads, buildings and terraces there are cleared (an interstate is closed for rebuilding).
This now covers an eruption's vent crater, the flank a sideways blast tears off, volcanic bomb
craters, a zone's steam-blast craters, a landslide's scar and a lahar's ravine. Calderas, zone
craters and collapses already did. Built ground never slumps, so in these places it used to stand
as pillars.

**Pillar check** (`clearPillars`, `src/main.js`). Every 300 frames, any cell more than 3 above all
eight of its neighbours is brought down onto them, and whatever was built on it is cleared
(interstates regrade themselves). It also runs for 12 passes once on opening an old world. In a
test, a sideways-blasting VEI 5 eruption over a peak covered in fields left no pillars and no fields
near the vent.

**No perfect circles of ash** (`ashFall`, `ashShape`, `launchFlows`, `meltSnow`, `src/sim/volcanism.js`):
- **Where the circle came from.** Each fall was cut off where it got thinner than 0.002 per step.
  The many falls of one eruption added up to a full grey cover inside that line and nothing outside
  it, leaving a sharp-edged disc.
- **Ash grey.** It now builds up wherever the fall reaches. It is capped by distance (thick near the
  vent, a dusting farther out) and fades to nothing over the outer half of the fall. The rock
  deposit still needs the minimum thickness.
- **The fall's outline** wanders with direction (an irregular shape at 1.6× the usual wobble, kept
  for the whole eruption) and lies in patches.
- **Pyroclastic flows** go out unevenly round the vent instead of in an even ring. About a quarter
  are 1.5–2.1× strong and the rest 0.35–1.25×, each with its own drag, so on open ground they don't
  all stop at the same distance. Each flow's lobe of ash thins out to its edge.
- **Snowmelt** around the vent has an irregular edge and fades out towards it.
- **A zone's ash plume** downwind is patchy and fades at its edges.
- In a test on flat ground, an andesitic VEI 5 eruption's ash reached 30–69 cells depending on
  direction, and nowhere changed by more than 0.2 from one cell to the next. Before, it changed by
  up to 0.96 at the edge of a disc.

**Zones sink in natural shapes, not their outlines (1.7.4e)** (`zoneShape`, `src/sim/vzones.js`). A
VEI 6+ zone crater used to drop the land inside the drawn outline, walls sloping up over 6 cells to
it, so it sank in the outline's exact shape, straight sides and corners included. The smoothing after
an eruption also stopped at the outline, leaving a seam along it.
- **The new shape.** Both now use the zone's natural shape: as big as the zone, centred on its
  chamber, its edge wandering in and out with direction (the zone's own seeded rim, at 1.6× the usual
  wobble) and ragged in detail.
- **The crater** drops to its floor over the inner half of that shape, and its walls rise over the
  outer half and a little beyond.
- **The smoothing** fades out over a band past the edge.
- **Test.** A VEI 6 eruption in a pentagon-shaped zone sank the land out to 18–43 cells depending on
  direction. The floor sank 2.9, the steepest step was 0.95, and no steep step lay along the drawn
  outline.

**Pausing stops everything (1.7.4f).** While the simulation is paused, the visual systems are now
given no time to advance (`simDt`, `src/main.js`). Before, they kept moving on their own: the
eruption's particles, ash clouds, lightning and bombs, the steam, the clouds and storms, the animals,
the ocean-current dashes, the boats and the earthquake shake. Now all of them stand still and carry
on where they were when you press Play. Only the camera and your own drawing still move.

## Ash falling out of the cloud, and low-hanging ash clouds (1.7.5-beta.1)

(`updateAshFall`, `src/render/effects.js`). An explosive eruption's ash now comes down in two stages
after the column and its spreading umbrella:
- **First, the fall.** Fine dark grains drop out from under wherever the umbrella has spread to: up
  to about 900 a second in the explosive phase, less later. They fall at 5–12 a second, drift with
  the wind, and disappear where they reach the ground (where the ash layer lies). A little keeps
  falling for a few seconds after the eruption ends.
- **Then, low-hanging ash clouds.** Once the explosive phase is past, or the eruption is over, big
  soft dark puffs of ash gather 4–14 above the land downwind of the vent. They spread out over about
  as far as the ash fell, drift slowly with the wind, and thin away over half a minute or so.
- In a test VEI 5 eruption about 2,000 grains were falling at once early on, before any haze. The
  haze then built up to about 190 puffs after the eruption ended. Both stand still while the
  simulation is paused.

## Mushroom clouds, stopping eruptions, eruptions on the clock (1.7.5-beta.2)

**Mushroom cloud** (`updateMushroom`, `mushLayer`, `src/render/effects.js`):
- **When.** VEI 4+ eruptions.
- **Shape.** A stem of ash rises from the vent into a broad cap. The cap is a ring of billows rolling
  over on itself, with more billows heaped unevenly on top.
- **Uneven on purpose.** The cap bulges out in some directions and in at others, rides higher on one
  side, leans off to one side of the vent and sits farther downwind than the stem's foot. The stem
  wanders and bends. No two are alike.
- **Life.** It grows as the blast goes up, over the first third of the eruption. Afterwards it slowly
  comes apart over about a minute: the stem goes first from the bottom up, while the cap spreads
  wider and flatter, drifts off downwind and thins away.

**Stop eruption** (`stopEruption`, `src/sim/volcanism.js`):
- **Where.** On each volcanic zone's card, as Stop all eruptions under Volcanism & tectonics, and in
  the Simulation menu.
- **What it does.** Ends the eruption where it is, as if it had run its course. No more lava, ash,
  blasts or bombs come out. What is already out finishes its run, and the cloud drifts off.

**Eruptions take the same time at any frame rate** (`src/main.js`):
- **Before.** Eruptions, intrusions, lava, flows, debris and fire advanced a fixed amount per frame,
  so a heavy eruption that slowed the frame rate dragged on for minutes.
- **Now.** They advance by the clock: 20 steps a second at standard speed (2 seconds of eruption per
  real second), more at higher speeds, whatever the frame rate. Up to 6 steps can run in one frame,
  so only below a few frames a second does it slow after all, rather than stall.
- **Shorter giant eruptions.** A big eruption's length grows with its size only up to 1.5, and a
  giant one lasts 1.25× (was 1.6×).
- **Test.** A VEI 8 lasts about 17 seconds, and it advanced at 1.95, 2.0 and 2.05 seconds of eruption
  per real second at 60, 20 and 5 fps.

## Seed banks (`src/sim/seedBank.js`, 1.7.5-beta.3)

Every place has a seed bank: the seed lying dormant in its soil (world.seedBank, 0–1). It also has a
diversity (world.seedDiv, 0–1), and which tree species are in it is the seed-dispersal memory
(world.speciesHere). That memory isn't wiped when the trees go, so cleared ground grows back as what
grew there before. Runs with the dynamics, every 30 frames (Life → Seed banks; Seed carriers 0–3).

**What fills and empties it:**
- **Forest** fills it toward 0.35 + 0.65 × forest age. Its diversity rises toward 0.25 + 0.45 × tree
  richness + 0.3 × age, so old growth is fullest and most varied, and keeps that for decades after
  it's cleared or burnt.
- **Open ground** loses about 2% of its bank a year (grass and shrubs keep a little).
- **Farmland** wears it down by 5% a year, its diversity by 6%.
- **Pavement** seals it off: 40% a year.
- **Burial kills it.** Lava empties it at once. Fresh rock and thick ash cap it at
  1 − 0.95 × fresh rock (or 1 − 0.8 × ash), so a pyroclastic or ash blanket leaves it starved.
- **A starved bank loses species.** Below 0.3 on open ground, kinds of tree drop out of the memory,
  the faster the emptier it is. Diversity can't exceed what the remaining kinds allow.

**What brings seed in:**
- **Blown and dropped from forest nearby,** weighted by that forest's own bank and diversity.
- **Traffic.** Along roads, interstates and paved ground, the bank and its diversity grow, and kinds
  of tree that grow beside roads anywhere on the map arrive. Where the invasive pine has got loose,
  its seed comes too (world.seedInv), and it seeds itself into regrowing ground.
- **Plant-eating animals** bring seed out into starved ground (below 0.5), along with kinds of tree
  from forest up to a dozen cells away.

**What it does:**
- Bare ground is colonised only as fast as there is seed for it:
  0.15 + 0.85 × min(1, 1.6 × bank + cover) of the usual rate.
- What grows back is limited to the species the bank holds.
- Fungi grow at 0.35 + 0.65 × its diversity, since they live with the plants.

**Overlays:** Seed bank (pink where invasive pine seed lies in the soil) and Seed bank diversity. The
inspector shows the bank at a cell.

**Tests:**
- **Cleared old growth** kept a bank of 0.81 with 4.2 species per cell. **Buried ground** with little
  forest left nearby fell to 0.28 with 2.3. About 420 frames later the cleared old growth had
  regrown to 0.44 cover with fungi at 0.33; the buried ground only to 0.27 with fungi at 0.13.
- **A road** through starved ground raised the bank at its edges from 0.29 to 0.36 and the species
  from 3.35 to 3.65, while ground away from it stayed at 0.25 and 2.1.

## Hydrothermal areas: prismatic springs, geyser mounds, sulfur steps and rifts (1.7.5-beta.4)

(`hotFields`, `fieldDist`, `riftDist`, `src/sim/vzones.js`.) A volcanic zone no longer scatters many
small springs over its hot ground. Each zone has **one to three large hydrothermal areas** (zone.fields):
- **Where.** Chosen once over the zone near its chamber, well apart from each other.
- **Size and shape.** Each is 4–11 cells in radius, set by the zone's size, with a ragged edge.
- **Rifts.** Each has one or two cracks opening out from it.

All of a zone's springs, pools, geysers, microbial mats and vents gather in these areas and along
their rifts. A few sulfur vents also stand on the hot ground just round them. There are two kinds:
- **Prismatic spring.** A deep blue pool over the inner third, ringed by bands of microbial mats in
  the colours of the water's heat as it spills and cools: white, yellow, orange, green, brown (like
  Grand Prismatic Spring). There is a sheet of sinter under it all.
- **Geyser mound.**
  - **The mound** is a low dome of sinter built up by the geyser's spills (up to about a sixth of
    the area's radius high, rising slowly).
  - **The geyser** sits in a little pool on top, erupting on its cycle and laying down terraces.
  - **The sides** step down in bands, sulfur crust and mats in turn: the sulfur steps.
- **Rifts.** Shallow, ragged cracks cut into the ground when the area forms, wandering as they go,
  1.6–3.2 times the area's radius long. They steam and are crusted with sulfur along their length.

**Open country round them** (world.vzOpen). Out to nearly three times each area's size, the hot,
acid, mineral-crusted ground holds only open country. Plant cover is capped at 1 − 0.55 × openness,
so it is grassland and shrubland. The tall forest trees give way (by up to 75% for the tallest). Cork
oak is up to five times as favoured there and stands scattered over the grass, along with the
heat-tolerant pines, juniper and birch.

In a test, one zone made a prismatic spring of 8 cells' radius, giving one pool, 194 cells of mats
and a sulfur-crusted rift, with about 1,000 cells of open country round it. Another made a geyser
mound, a prismatic spring and a second geyser mound: 2 geysers, 345 cells of sulfur and the mound
0.65 high.

**On the flats, and wearing them flatter (1.7.5-beta.5).** Hydrothermal areas now form on flat ground:
- **Choosing the spot** (`hotFields`). Of 400 candidate spots in the zone, the ones with the least
  relief across their radius are kept. A second or third area is only made if there is flat enough
  ground for it (relief under 0.45 a cell). Areas chosen before this version are chosen again.
- **Flattening** (`flattenField`). Each step the hot, acid water eats down and spreads out over the
  ground round each area, out to about 1.8 times its size. It pulls the ground 2% of the way toward
  the area's own level (the median of its ground), so the land wears slowly into a basin. A geyser's
  mound stands up from that flat.
- **Not geometric.** The basin's edge wanders in and out with noise, fading unevenly. Its floor
  undulates a little and tilts gently the way the land falls.
- **Test.** On a rugged map, the spot chosen had a relief of 1.19 a cell against 2.82 for the zone in
  general. After 150 zone steps it was worn down to 0.25. Measured from the area's centre, the
  ground changed out to 13–39 cells depending on direction (the far end includes the zone's
  swelling), not a circle.

**Removed zones fade away (1.7.5-beta.6)** (`noteRemovedZones`, `relicStep`, `src/sim/vzones.js`):
- **Before.** Removing a volcanic zone made its springs, geysers, mats and vents vanish at once. If
  it was the last zone, they froze as they were instead.
- **Now.** A removed zone's hydrothermal areas live on as relics (world.vzRelics, saved with the
  world). Each has a life that runs from 1 down to 0 over about four years.
- **Fading.** The pools and their rings of mats shrink in toward their hearts and cool. The geyser
  goes off more and more rarely (its period stretching to 40 ÷ life) until it stops at life 0.3. The
  sulfur steps and mats thin out. The rifts steam along less of their length, then fall quiet.
- **Regrowth.** The open country round them loosens its hold, so the forest can come back.
- **Test.** A geyser mound zone had 6 spring cells, 141 mat cells, 209 sulfur cells and 1 geyser.
  Just after removal it still had 6, 113, 190 and 1. At half life it was down to 1, 16, 35 and the
  geyser, and at the end nothing was left.

**Highlight cleared on delete.** Hovering a zone's, park's or path's row (or its label on the map)
lights it up on the map. If it was deleted while lit, no "mouse left" ever came, and the map stayed
lit for something that no longer existed. The spotlight now remembers what lit it and clears itself
each frame once that is gone from the page (`checkSpotlight`, `src/ui/spotlight.js`).

## Hydrothermal settings, sulfur in the soil, hot ground on the temperature map (1.7.5-beta.7)

**Hydrothermal features** (Volcanism & tectonics, 0–3, default 1; vzParams.hydroFreq):
- **Count.** Each zone keeps its own base of one to three hydrothermal areas. The setting multiplies
  it (rounded, up to 8). It also scales how many sulfur vents stand round them and how far out.
- **Existing zones follow it.** Turned up, a zone opens new areas on its flattest free ground. If
  there isn't room for as many as wanted, it doesn't keep trying. Turned down, the extra areas die
  away over a few years as relics.
- **Test.** A zone with a base of 2, on flat ground, had 2 areas at 1, 5 at 2.5, 1 at 0.5 and none
  at 0, and 2 again at 1. The 4 it gave up faded as relics.

**Sulfur stays in the soil** (world.soilSulfur, 0–1):
- **Where.** Sulfur crusts, vents and rifts leave it behind, and acid hot springs and their mats
  less.
- **How long.** It weathers out over about 40 years, so it outlasts the springs, even after the zone
  is removed.
- **Effect.** It turns the soil acid: soil chemistry drops by 1.6 × sulfur (sim/species.js), so only
  trees that take sour ground do well there.
- **Display.** Overlay: Soil sulfur. The inspector shows it.
- **Test.** Where sulfur stood at 0.6 the soil's chemistry averaged −0.79, against −0.03 elsewhere.
  548 cells that had gathered sulfur round a zone's areas still held it 60 steps after the zone was
  removed.

**Hot ground on the Temperature overlay.** The colour scale now runs on past 35 °C, through magenta
at 60 to near white at 95. Volcanic zones show on it:
- the hot ground, 30 × heat^1.5 warmer than the air;
- the springs and their mats at their water's heat;
- the vents and rifts at 70–95 °C.

**The Volcanic cone preset starts with a volcanic zone** (`placePresetZone`, `src/main.js`). A new
Volcanic cone simulation has a zone already drawn round the summit: an irregular outline about 0.15
of the map across, with its chamber under the cone, ready to fill and erupt. It is listed under
Drawings like one you drew.

## Steam eruptions round an eruption, the flank bulge, and two helpers (1.7.5-beta.8)

**Steam (phreatic) eruptions** (`steamBlast` with big, `src/sim/vzones.js`):
- **When.** In the 3 years before a zone erupts, as the rising magma heats the groundwater over it,
  and the 3 years after, while the fresh rock cools under it. Strongest right before and right
  after: the window is (1 − years away ÷ 3)², weighed by how hot and wet the ground is. It applies
  to every zone eruption (VEI 1+).
- **What happens.** Bursts of flashing water and no magma: a crater of 3–5.5 cells' radius, ringed by
  a rough rim of the blocks it threw out. A white column of steam roars up for 5–9 seconds
  (world.steamColumns, drawn by the effects), with a magnitude 2.8–3.8 quake and a status message.
  No ash.
- **Small steam explosions** still happen now and then at any time, as before.

**The flank bulges before a sideways blast** (`flankBulge`):
- **The plan.** Once a zone's chamber is half full, it decides whether its next eruption will burst
  out sideways. That's when the eruption will be VEI 4–6 and explosive, and the card's Next sideways
  blast says Yes, or by chance as for any sideways blast. The flank is the zone's Blast direction,
  else its lowest, steepest side.
- **The bulge.** That flank swells into a dome, as magma pushes into it, as at Mount St Helens in
  1980. It's centred halfway out on that side, a little longer down the slope than across. It
  grows to 1.5 + 1.4 per VEI over 4 as the chamber fills from half to full.
- **The eruption** bursts out sideways that way and tears it off. If the card is set to No
  meanwhile, it sinks back.
- **Test.** A VEI 5 zone's flank had bulged 0.36 at 61% full, 1.26 at 78% and 2.37 at 93%, then blew
  out sideways at 300°, the bulge's direction.

**Running slowly** (`src/ui/perfWarning.js`):
- **When.** The frame rate stays under 18 a second for 6 seconds while the simulation runs.
- **The banner** says so and offers Turn off clouds, Lower resolution (25% less, not below 25%) and
  Both, showing only what's left to turn down.
- **It hides** by itself once the frame rate stays over 30 for 5 seconds. Closing it keeps it away for
  the session.
- **Test.** It showed after 6 seconds at 10 fps. Both turned the clouds off and the resolution to 75%,
  and it hid itself when the frame rate recovered.

**Version label.** The version (and "prerelease") shows faintly in the top-left corner of the map,
just under the menu bar.

## 1.7.6

**The running-slowly message can be put away:**
- **Collapse (▾).** Shrinks it to a small "⚠ Slow · N fps" tag in the corner. It stays collapsed: if
  things run slowly again later, only the tag comes back. Clicking the tag opens it again.
- **✕** hides it for the session.
- **Don't show again** turns it off on this device. View → Running-slowly warning turns it back on.

**Seismograph in the Biomes & trees window.** The seismograph is now that window's fourth tab, with
its trace and its list of shocks, instead of a box of its own. The window is wider (340 px), and so
are its graphs.

**No people, no climate change.** With no towns (a population of 0), climate change stands still as
if switched off: the wildfires and forest losses of a wild world no longer raise the carbon or warm
the climate. Warming already done stays where it is. In a test, with no towns and 500 cells
burning, carbon and warming didn't move. With a town of 5,000 people, carbon rose 20 ppm over the
same time.

1.7.6 also brings out of prerelease everything from 1.7.5-beta.1 to beta.8:
- **Eruptions:** ash falling from the cloud and low-hanging ash clouds; mushroom clouds; Stop
  eruption buttons; eruptions that take the same time at any frame rate; steam eruptions round an
  eruption; the flank bulge before a sideways blast.
- **Land and life:** seed banks; and pausing freezes everything.
- **Volcanic zones:** hydrothermal areas (prismatic springs, geyser mounds, rifts) on flat ground,
  wearing a basin round them; the Hydrothermal features setting; removed zones fading away; sulfur
  in the soil; heat on the temperature overlay; the Volcanic cone preset's zone.
- **The app:** the running-slowly message and the version label.

**No spikes along steep river banks (1.7.6b)** (`src/render/terrainRenderer.js`). Water too thin to
show is hidden by putting its vertex just under its own ground. On the bank of a steep or narrow
channel, such as a lahar's ravine or a cut through fresh rock, that ground stands far above the
water beside it. The water's edge triangles then climbed the bank in a row of blue (or muddy tan)
spikes. A hidden vertex next to visible water is now put at that water's level instead, still under
the bank, so the edge lies flat and the ground cuts it off cleanly. In a test channel 5 deep, 507
hidden vertices beside the water would have stood above it by up to 8.7; now none do.

**Ash fouls the water, and river pollution washes downstream (1.7.6c):**
- **Ash into water** (`ashIntoWater`, `src/sim/volcanism.js`). Ash falling on water now pollutes it:
  an eruption's ash fall, the ash pyroclastic flows lay down, and a volcanic zone's ash plume.
  - **The open sea** gets silt (25 × the ash's thickness: brown water that cuts off the light its sea
    beds need) and pollution (3 ×: poisoning sea life), spreading with the currents
    (sim/waterQuality.js).
  - **Rivers, lakes and ponds** get river pollution (8 ×), fouling their banks and the animals that
    need clean water.
- **Washed downstream** (`riverPollutionFlow`, `src/sim/vzones.js`). River pollution no longer stays
  where it is put: ash, spills, mine spoil, dams, and a town's runoff (which was already traced
  down the drainage once when added).
  - **Streams.** Each step (every 30 frames), along the drainage, every stretch passes 60% of what's
    in it to the next one down, so a slug of it travels down the river and thins out as it goes.
  - **Lakes** pass on only 15%, so it lingers in them.
  - **The sea.** Where the river reaches it, the load goes into the sea's pollution.
  - **Test.** Ash in a stream put 0.8 of river pollution there. A step later the top stretch held
    0.32, with 0.025 five cells down; three steps later the most, 0.084, was five cells down, a trace
    had reached ten, and the start was down to 0.05.

**No grid of pools after a big eruption (1.7.6d).** After a VEI 8 the ash blanket could fill with
water in a regular pattern of pools and in rows. There were three causes:
- **The ash's patchiness** (`ashShape`) was made of crossed sine waves, a regular grid, and it also
  set the ash layer's depth, so the land came out as an egg-crate of bumps and hollows. The patches
  now come from fractal noise in no pattern, and only in how grey the ash lies. The layer itself is
  laid nearly even (±8%), as a fall of ash settles like snow.
- **Pyroclastic flows, debris avalanches and lahars** dropped their load in one round heap where
  they were at each step. A fast one left a string of beads with a hollow between each pair, and
  rows of pools. Each step's load is now spread evenly along the way it went that step.
- **Volcanic bombs.** A giant eruption threw hundreds, each punching a crater with a raised rim that
  held water. Now at most 20 + 5 per VEI are thrown (60 at VEI 8), and one landing in thick fresh
  ash sinks in, leaving a shallow, rimless dent.
- **Test.** On smooth ground, a VEI 8 left 243 closed hollows in the ash blanket 40–100 cells out
  (26,404 cells) by 83% of the way through. With the fixes it left 61 by the same point, in no
  pattern.

**Eruptions pollute their whole reach** (`eruptionPollution`, `src/sim/volcanism.js`). Through the
first half of an eruption, every half second of it, pollution is laid over everything it reaches,
not only where its ash happens to land:
- **Air.** Its gas (sulfur dioxide) fouls the air (world.airPollution), which drifts downwind and
  falls as acid rain (sim/civilization.js).
- **Soil.** Its acid fallout sours the soil (world.soilSulfur, weathering out over about 40 years,
  zones or none).
- **Water.** The ash, acid and debris washed in foul every river, lake and pond (river pollution,
  carried on downstream) and the sea (silt and pollution).

**How far and how much.** Its reach is as far as its ash falls, or as far as a blast reaches if
that's farther, irregular in outline and leaning downwind. For a basaltic eruption, with no ash, it's
the haze of its fumes (vog): 10 + 8 × its size, at half strength. It's strongest at the vent, fading
out as (1 − distance)². The amount grows with the VEI (and 1.6× for a giant).

**Test.** Halfway through a VEI 5 andesitic eruption the air and soil were fouled out to 64 cells
(about 4,900 cells each) and the rivers out to 49. 101 of the 288 water cells within 60 cells were
clearly polluted (over 0.1), the rest less, out toward the edge.

**No columns of water (1.7.6e).** A cell's water could stand as a spike far above everything round it,
where something poured water into one spot faster than the flow spread it: a lahar's mud, a geyser,
meltwater into a crater. Two guards now stop this:
- **In the simulation** (`levelWaterSpikes`, `src/main.js`). Every 30 frames, a cell whose water
  stands more than 1.2 above the highest surface beside it is brought down to 0.3 over it. The
  excess is shared among its four neighbours, all of it kept.
- **In the drawing** (`terrainRenderer.update`). The water surface is never drawn more than 0.6 above
  the highest surface beside it (it's put 0.3 over it instead), whatever left it there.
- **Test.** A column of 10 extra water in one cell was drawn just 0.3 above its neighbours, and 40
  frames later it had levelled out.

## 1.7.7

**A more formal interface.**
- **Emoji.** Decorative emoji are gone from the panels, windows and messages:
  - **Panels and windows:** the settings tabs, the Home button, the Graphs and Biomes & trees
    headings, the Drawings buttons (now Protect, Limit and Rules), the town, footpath and probe
    lists, the prerelease notices on the home screen, and the Random seed button.
  - **Labels and messages:** the town labels (now "· illness", "· timber shortage", "· smog"), the
    fire labels ("(burning)"), the year banner, the save and performance warnings, the Play/Pause
    button and the Tools menu.
  - **Kept.** The tool bar keeps its icons, since there is no room for text in those buttons. The
    functional marks (✕ to close, ▸/▾ to open and close, ✓, ★, ⌘) stay too.
- **Wording.** Contractions are written out in the interface's text, and the status messages are
  worded more formally (for example "No eruption is in progress", "phreatic (steam) eruption,
  without ash", "Interstate closed: buried sections are under reconstruction").

**Interstate eraser** (Civilization tools, `eraseInterstateAt`, `src/sim/civilization.js`). Paint over
an interstate to remove just that stretch: its road, bridges and record for rebuilding go, and the
graded ground is left open. The sections either side stay as they are. (Shift with the Interstate
tool still removes a whole interstate.) In a test a brush of radius 5 took 29 cells out of the
middle of a 727-cell interstate, leaving sections of 325 and 354 cells.

**No columns of water** (1.7.6e, released with this). See above.

**Lava fountains (1.7.7b).** A basaltic (effusive) eruption throws part of its lava up into the air:
- **The fountain** (`makePlume`, `spawn`, `src/render/effects.js`). Its strength is 0.6 + 0.5 per VEI
  over 1, times the square root of the eruption's size.
  - **Height and width.** Particles leave the vents at (9–18) × that strength and spread 3.6 ×
    that strength across, each living until it is back down. More of them come the stronger it is,
    and the more vents along the fissure, so a fissure becomes a curtain of fire.
  - **Colour.** They are yellow-white as they leave the vent, orange at the top of their arc, and
    deep red as they fall and cool. The glow at the vent grows with it.
  - **Test.** A VEI 1 fountain stood about 4 above its vent with about 100 particles in the air. A
    VEI 4 fissure's stood about 52 above it with about 800.
- **Spatter** (`eruptionUpdate`, `src/sim/volcanism.js`). The lava really falls back around the vent:
  - **How much.** 12% + 7% per VEI of each vent's lava (up to 45%).
  - **Where.** It rains down at random out to 2 + 1.3 × VEI × √size cells, a little cooled from its
    time in the air, and piles up into a spatter cone round the vent.
  - **The rest** pours out at the vent as before.
  - **Test.** A VEI 4's lava reached 15 cells from its vent within a few seconds.

**Longer basaltic eruptions and lava rivers (1.7.7c)** (`startEruption`, `lavaStep`, `src/sim/volcanism.js`):
- **Longer.** A basaltic eruption now lasts 2.5 times as long, pouring out its lava more steadily
  (70% of the rate), so it puts out about 1.75 times as much lava in all. At the standard speed a
  VEI 3 runs for about 38 seconds.
- **Lava rivers.** Runny basalt now gathers into channels instead of spreading as sheets:
  - **Channelling.** The lava flowing out of a cell is shared among the lower neighbours by the drop
    squared, not the drop, so most goes the steepest way.
  - **Hot core.** Lava that is deep (over 0.2) and moving cools at only 35% of the usual rate,
    roofed and banked by its own crust, so its core stays hot and runs on far.
  - **Levees.** Thin lava (under 0.25) at the open edges, with two or more sides open, cools 2.6
    times as fast and freezes into raised banks that hold the stream in.
- **Test.** On an even slope, halfway through a VEI 3 basaltic eruption, the lava had run 223 cells
  downhill, to the map's edge, in a stream 9–27 cells wide.

## 1.7.8: the surge, and more explosive eruptions

**Every explosive eruption sends out a surge** (`blastR`, `blastRing`, `src/sim/volcanism.js`):
- **Reach.** A ground-hugging cloud of hot ash races out from the vent: 6 + 7 per VEI cells for an
  ordinary one, half that from shallow water. A rhyolitic VEI 4+ or giant eruption's blast still
  sweeps much of the map, all of it at VEI 6 and up. A sideways blast's goes out its side.
- **What it destroys.** Everywhere it reaches:
  - **Fire and plants.** Plants are set alight and flattened, left as charred dead wood, and the
    ground is burnt.
  - **Built land.** Fields, roads and buildings are destroyed, towns left as ruins and their people
    killed in proportion.
  - **Ash and water.** The ground is buried in ash. Standing water boils off, and snow and ice melt.
  - **Heat.** The ground is scorched (world.surgeHeat), a heat fading over a minute or two of play.
    Probes read up to about 450 °C there, and the Temperature overlay shows it.
- **VEI 6 and up raise the ground.** The surge lays a thick ignimbrite blanket: up to 2.5 per VEI
  over 5 (7.5 at VEI 8) near the vent, thinning out to nothing at half the map's width.
- **Tests.**
  - **VEI 3.** Almost all of the 1,861 cells within a VEI 3's 27-cell surge were burnt, buried in ash,
    scorched and laid bare. A town of 800 beside the vent fell to 140, and a probe 60% of the way out
    read 245 °C.
  - **VEI 6.** A VEI 6 raised the ground by about 4.9 at 20 cells, 1.8 at 50, 0.8 at 90 and 0.3 at
    120, together with its other ash and flows.

**More explosive to watch** (`updateAshCloud`, `src/render/effects.js`):
- **Thicker cloud.** The ash cloud is thicker: more, larger and more opaque billows in the column and
  the umbrella.
- **Surge wall.** A billowing wall of dark ash runs along the ground at the surge's front, exactly
  where it is doing its damage.
- **The opening.** A blinding flash at the vent, then a shockwave: a white ring racing out over the
  land ahead of everything (two for a giant).
- **Volcanic lightning** now comes from VEI 2 up and more often, each flash with a visible jagged
  bolt down through the column.

**The surge clears, spreads further; ash melts snow (1.7.8b):**
- **No standing wall.** The surge's ash was still being added at its edge after the surge had reached
  its full reach, so it stood there as a wall. Now it's only added while the surge is still racing
  out. After that, its billows keep rolling outward, then lift off as the hot ash rises and drift
  away on the wind, clearing within a few seconds.
- **Further.** An ordinary explosive eruption's surge now reaches 10 + 12 per VEI cells (46 at VEI
  3, 58 at VEI 4, 70 at VEI 5).
- **Ash melts snow.** Ash falling on snow melts it, by 4% plus 30 times the ash's thickness at each
  fall: the dark ash soaks up the sun and fresh ash is warm. The meltwater runs off, and a volcanic
  zone's ash plume does the same. The eruption's heat melting the snow off the mountain now acts
  from VEI 2 up, not just VEI 4 and up, over at least 8 cells.
- **Tests.**
  - **Surge.** A VEI 4's surge cloud had about 1,800 billows near the ground 2 seconds in, and by
    7 seconds 400 left, risen to an average height of 72.
  - **Snow.** With the surge left out, a VEI 3's ash and heat alone took snow 2 deep down to nothing
    within 10 cells, 0.11 at 10–25, 0.59 at 25–45 and 1.78 at 45–70, against 2 far away.

**Ash clouds keep spreading (1.7.8c).** The ash clouds kept settling in one place and hanging there:
- **The umbrella** braked to a near stop (35% of its speed lost each second).
- **The low-hanging clouds** were laid down almost still and lasted 14–26 seconds.

Now:
- **The umbrella** keeps spreading out from the column, losing only 8% of its speed each second, and
  is carried on by the wind.
- **The low clouds** roll on outward from the vent as well as downwind, rising a little, and last 8–14
  seconds.
- **Test.** In a VEI 5 the umbrella's billows were on average 133 out from the vent at 7.5 seconds,
  189 at 10 and 246 at 12.5, spreading past the map's edge. The low clouds went from 58 to 86 out
  over the same time.

**Lava fountains in front of ash clouds.** The ash clouds don't record their depth when drawn (so
their soft billows blend), and a lava fountain was drawn before them, so any ash cloud behind a
fountain was painted over it and hid it. The fountain is now drawn after the ash clouds. Glowing lava
shows through a thin cloud anyway.

**No grid of dimples round hydrothermal areas (1.7.8d)** (`flattenField`, `src/sim/vzones.js`). The
ground worn flat round a hydrothermal area was given its gentle undulation with value noise on a
5-cell grid: a bump or a dip at every grid point. The flattening pulls the ground toward that floor a
little every step, so over time it took on the grid, a regular pattern of dimples that filled with
water. The floor's undulation, and the wandering of its edge, now come from smooth gradient noise:
broad swells about 16 cells across, ±0.2 high, with no grid. Dimples already worn in even out as the
flattening goes on.

**Test.** On flat ground, five hydrothermal areas flattened for 200 steps left 59 tiny closed hollows
over 15,373 cells, their median depth 0.015, none next to each other and in no pattern (a few along a
rift's crack).

## Basaltic eruptions keep the land's shape; unloading sets off early eruptions (1.7.9)

**The land round a basaltic eruption is no longer worn flat** (`zoneAftermath`, `src/sim/vzones.js`).
When a zone's eruption ended, the whole zone and its surroundings were blurred, three passes toward
each cell's neighbours, to clear the rough debris. Basaltic eruptions last long and cover a wide area,
so this levelled the hills and valleys round them. Now only cells that stand out from all round them
are trimmed: more than 0.6 above all eight neighbours, or below all of them. Then the needles are
cleared as after any eruption (`despikeArea`). The lava itself drapes the slopes and fills the valley
floors, as real flows do.

**Test.** A VEI 4 basaltic zone eruption on mountains, the small-scale roughness (mean |Laplacian|)
within 30 cells of the vent:

| | Roughness | Share left |
|---|---|---|
| Before the eruption | 1.62 | |
| Old aftermath | 0.44 | 27% |
| New | 0.99 | 61% (what's lost is the valley floors the lava filled) |

The lowered cells fell from 1,234 to 54.

**Unloading sets off an early eruption** (Unloading triggers eruptions, on by default). Each zone tracks
the weight over its chamber: the mean height of the ground, and any lava on it, over the chamber.
- **What counts.** Only changes made from outside between zone steps: erosion, landslides, digging
  with the tools, a neighbour's blast or collapse. The zone's own swelling, flank bulge and hydrothermal
  flattening don't count.
- **When it builds up.** Only while the chamber is a quarter full or more and not erupting. It fades
  over about 8 years (the pressure settling), so slow wearing down over the decades never adds up.
- **When it goes.** As a share of the rock over the chamber (from the surface down to its roof), the
  chamber erupts once the removed share passes 0.05 + 0.25 × (1 − fill). That is about 24% when a
  quarter full, 17.5% when half full and 5% when nearly full.
- **How big.** The eruption is only as big as the magma so far: its size is the full size × the fill
  (at least 0.3), with its VEI worked out from that (not the VEI chosen for the next eruption). It is
  never giant unless the chamber is 90%+ full. The same goes for an eruption set off by a big
  landslide.
- **Shown.** The zone's card shows how close it is ("Rock taken off the chamber: N% of what would set
  it off early"). The last eruption reads "set off early by unloading, N% full".

**Test.** An andesitic zone, half full, chamber 17 wide and 19 under the surface:
- 20 ordinary steps added nothing.
- Digging out about 0.75 on average over the chamber brought it to 22% of the trigger.
- Digging about 3 more set it off at once: a VEI 3 at 51% full, where full it would have been VEI 4.


**The surge's edge fades out instead of stopping at a line (1.7.9b)** (`blastRing`,
`src/sim/volcanism.js`). Everywhere the surge of hot ash reached was obliterated in full (plants down
to 3%, ash at least 0.7, burnt, scorched), and nothing past its reach was touched. Its reach wobbled
only gently with direction, so it ended at a clean, curved line. Now:
- **Farther.** The ground effects reach half as far again as the surge's nominal reach (1.5 × blastR).
- **Fading.** Out to half of that, everything is caught in full. Beyond, how fully a cell is caught
  falls to nothing at the edge. Plants are only partly killed, the ash lies thinner, fewer cells catch
  fire, fewer buildings are wrecked, and less heat and new rock are left.
- **Ragged.** The distance is pushed in and out by smooth noise at several scales (±28%), giving lobes
  and fingers. The fade itself is patchy at a scale of a few cells, so patches are spared inside it and
  caught outside it.

**Test.** A VEI 5 rhyolitic eruption on the forest preset: plants were killed in full to about 0.75 of
the surge's reach, then thinned out patchily to about 1.5 of it, with no clean line anywhere.

**New terrain no longer keeps the old map's ash** (`generate`, `src/main.js`). Generate and Random
in the Terrain panel (and Simulation → Generate new terrain) replaced the ground but left the old
map's ash cover, the surge's heat and the soil sulfur. These are now cleared, along with any eruption,
flows and lava still running.

**Low ash clouds lift off instead of lying in a bank (1.7.9c)** (`updateAshCloud`, `updateAshFall`,
`src/render/effects.js`). Two parts of an explosive eruption's cloud stayed on the ground:
- **The opening burst.** A ring of ash bursting out along the ground at the start. It raced out
  fast, kept low, slowed only a little and lasted 6–11 seconds, so much of it rolled off the map and
  lay there as a bank of cloud past the edge.
- **The low haze.** It hardly rose (under 1.3 a second).

Now:
- **The burst** slows as it rolls out, and its hot ash lifts off the ground, climbing up to 16 a
  second, and is carried on by the wind.
- **The haze** rises slowly as it drifts, up to 7 a second.
- **Past the map's edge.** Any of the burst, the surge's ash or the haze that drifts past the map's
  edge thins away three times as fast.
- **The ash fall** no longer comes from the burst's particles, only from the umbrella.

**Test.** A VEI 5 rhyolitic eruption. The surge's ash, the burst and the haze within 15 of the ground
went from about 2,100 particles at the height of the blast to 760 by 17 seconds and under 100 after
the eruption ended; those were new haze, which then rose. Almost none lay past the map's edge.

## Park trails that branch from dead ends; logging roads (1.8.0, `src/sim/civilization.js`)

**Park trails grow from the dead ends of other trails.** A park's trail used to be a triangle: three
points round the park, joined up and walked out to from the town. Now (`parkTrail`):
- **Where it starts.** From a dead end of the trails in the park or at its edge, carrying that trail
  on (`trailEnds`: a path end with no other path within 2 cells, and not where the path runs back into
  itself). The end nearest the park's middle is taken 70% of the time. With no dead end, a trail is
  walked in from the nearest trail or the town to the park's edge, then on inside.
- **How it goes** (`wander`). Two to six stretches of 6–13 cells, each turning a little either way.
  If that finds nowhere (at the park's edge, say), it can turn any way. It stays inside the park and
  off the water, and keeps away from the other trails. It is drawn toward the park's sights
  (`parkSights`): high points with a view, the water's edge, old trees, and the parts no trail reaches
  yet. Each stretch bends at a midpoint pushed off to one side.
- **Its shape.** Trails meander more on the land than roads do, and differently each time. The routed
  cells are rounded off (`smoothPath`: each point averaged with three either side) into easy curves,
  without square corners or stair-steps. Where rounding a corner would put it in the water, it keeps
  to the routed way.
- **Forks.** From a dead end, 55% of the time a second trail forks off the same point the other way,
  a dead end of its own. 30% of the time a trail comes back round to join the trails (a loop).
  Otherwise it ends at its sight, a dead end for the next.
- **Growth.** Every so often (scaled by Park frequency) a park's trails grow by a new trail from one of
  their dead ends inside it, while trails cover less than about 11% of the park (`parkTrailGrowth`).
  Each new trail is named after the park, numbered.

**Test.** A park 52 cells across, trails grown for 30,000 steps: two trails branching from the way in
into each of the park's three lobes, in curves, ending in dead ends.

**Logging roads** (`loggingRoads`, `dirtRoadStep`; world.dirtRoad, 0…1).
- **Access.** Every timber plantation gets a dirt track, one a step, from the nearest road or track
  within 50 cells, or from the town.
- **Sprawl.** Then, now and then, a spur branches off a track near one of the town's plantations:
  5–15 cells into the trees (plantation, or forest with cover over 0.45), not where tracks are already
  thick (no more than 4 track cells within 4). Spurs branch from spurs, so the tracks spread into a
  sprawling network, up to 80 + 80 cells per plantation.
- **Routing.** Tracks keep to the tracks and roads already there (×0.3 and ×0.5 the cost), keep off
  fields and towns, mind the grade more than roads do (18 × grade² against 14), and wind a little.
- **Not roads.** They are a layer of their own, over whatever the land is. They are never widened or
  paved, and towns don't grow along them. The ground along them is kept clear (cover at most 0.12).
- **Abandoned.** A track with no plantation within 45 cells loses upkeep and grows over within a few
  years. Lava, fresh rock and thick ash bury them; a real road built over one replaces it.
- **Drawn** as a rutted brown dirt track.

**Test.** A town with three plantations 30–40 cells out: tracks from the town reached all three,
then spurs spread through them and the forest between to 321 cells of track.

**New terrain** (Generate) clears the old map's logging roads too.

## Larger, irregular National Forests; Add National Forest (1.8.1, `nationalForestStep`)

**Size.** A National Forest's reach is now about 0.28 of the map (75 cells at most) where it was
0.17 (45 at most), so they are about 80–150 cells across rather than 60–90. The outline goes out to
the forest's edge as before, now allowing gaps of up to 8 cells of open ground (5 before).

**Shape.** The outline was a slightly jittered circle cut back where the forest ended. Now:
- **Lobes and bays.** The reach in each direction swells and shrinks round the compass, from 0.35 to
  1.6 of the usual. The swells are five waves of 2, 3, 5, 7 and 11 to the circle, each with its own
  phase and strength, so each forest is its own shape.
- **More detail.** The outline is traced along 96 rays where there were 40, with ±10% raggedness on
  each.

**Add National Forest** (Settings → Life, under National Forests). Makes one at once, over the most
heavily forested stretch not already in one. It needs no towns and ignores the one-or-two limit.
Where no stretch has 45% forest cover, it settles for 30%, then 15%. It also keeps a new forest's
middle away from the others'.

**Test.** On the forest preset, the button made two forests reaching 113 and 115 cells from their
middles (where the map's edge cut them off), with deep bays and lobes.

## Fiercer wildfires and deep burn scars; the rain shadow forms itself (1.9.0)

**More fires take the whole stand** (`fireStep`, `src/sim/fire.js`). A fire through light fuel used
to stay on the ground, and thick-barked stands lived through anything short of a megafire, so old
forest came through most fires untouched. Now a fire that is *running hard* crowns whatever it meets:
- **Running hard** (`hard`, 0…1) is how dry the season is (× 1.2) plus how much is alight at once
  (up to 0.55 for a fire covering more than about 1% of the map).
- **A crown fire** takes a stand when `hard` passes 0.4 + 0.45 × the cell's own number (a fixed
  0…1 per cell), or where standing dead wood is over 0.25. Light fuel no longer saves it, nor does
  thick bark: only about 16% of the thickest-barked stands come through (less the harder the fire
  runs), leaving the unburnt islands a big burn is dotted with.
- **Old growth** is still slower to catch, but only in a normal year: its damp, shaded floor counts
  for less and less as the season dries out, and in a drought it catches like anything else.

**Deep burn scars** (`world.burnDepth`, 0…1). A hot fire burns the litter and the organic soil away,
not just the trees. Its depth is the fire's intensity × how hard it is running × the fuel and dead
wood under it. Where the stand burns to the ground, that depth decides what is left:
- humus × (0.62 − 0.52 × depth), soil × (1 − 0.3 × depth);
- the seed bank × (1 − 0.85 × depth) and its diversity × (1 − 0.7 × depth): the seed in the ground is
  cooked, so what grows back comes from outside;
- the mycorrhizal fungi × (1 − 0.8 × depth), and above 0.55 the stand's species memory is gone;
- plant cover is capped at 1 − 0.75 × depth and grows back up to 70% more slowly, the ash and char
  stay bare up to five times as long, and the scar shows as blackened ground.
A scar heals over years (0.0006 a step, faster where plants return). A fire that went out before it
took the stand leaves a quarter of the scar: a scorch, not a scar.

**Test.** A forest map at a mild drought (0.4) with the ground dried out, lit at one cell: the fire
took 63,100 cells, killed 100% of both the oldest stands (age > 0.8) and the youngest, and left scars
averaging 0.77 deep. The same map, before this change, left the canopy standing over most of what it
burnt (mean cover 0.72 inside the burn).

**A rain shadow that forms itself** (`updatePrecip`, `src/sim/climate.js`, and `driftMoisture`,
`src/sim/vegetation.js`).
- **Sinking air stays dry.** Air climbing a slope still wrings out (0.0024 + 0.055 × the climb of its
  moisture); air sinking beyond the crest now divides what falls by 1 + 1.6 × the drop, so the drizzle
  stops dead on the lee side. No more can fall than the air carries, so a high wall of rock wrings it
  out completely.
- **Spent air stays spent.** Moisture coming back off the land is down from 0.0015 to 0.0004 × cover
  (over water it is unchanged), so the dry belt reaches far downwind of the range.
- **Spread by rank, not ratio.** What falls on a windward slope is many times what falls in a rain
  shadow, so the map is scaled by where each place ranks (the 8th and 92nd percentiles of the log of
  what fell, read off a 512-bin histogram in one pass) and the middle ground pushed to one side or
  the other. The contrast between the two sides of a range is then sharp on any map, however high.
- **It weighs more.** Precipitation moves soil moisture by ±0.28 where it moved it by ±0.15.
- **The climate follows the land.** Each place's own wetness (`world.moisture`) now drifts, 2% a
  step, toward its underlying wetness (`world.moistureBase`) plus 1.25 × how much the weather brings
  it. So a rain shadow is no longer painted on by a preset: it forms wherever a range stands across
  the wind, and if the land changes the climate behind it follows within a few decades.

**Test.** On the Cascades preset the mean precipitation runs 0.80, 0.87, 0.86, 0.93 across the
windward side, then 0.29, 0.30, 0.18, 0.14 beyond the crest. On ridged mountains, the driest tenth of
the map reads 0.008 and the wettest tenth 0.99. On a map with no painted bias, 300 steps brought the
climate's own moisture map to a 0.87 correlation with what the weather actually brings (0.16 before).

**Naming a drawing (1.9.0).** Every path and polygon's name in the Drawings list is now a box you can
type in; the name shows on the map. Clearing it puts the automatic name back. A name you give is kept
if the shape is later closed or opened (`rename`, `src/render/drawings.js`), and is saved with the level.

**New terrain** (Generate) clears the burn scars and re-bases the climate's wet and dry country.

## Cold hardiness by species, and deciduous trees thinning out with height (1.9.1, `src/sim/species.js`)

**Every species has its own cold hardiness** (`cold`: the mean annual temperature it holds at, fading
out over the 5 °C below that). Before, one blanket rule pushed all broadleaf trees back above about
1.5 °C (−2.5 °C for birch and aspen) and the conifers had no cold limit of their own beyond their
comfortable range. Now, from hardiest to tenderest: larch −16, spruce −12, fir −9, aspen −9, birch
−8, pine −5, shorepine and cedar −4, alder −3, juniper −1, sitka 0, maple 1, beech and sequoia 2,
oak and redwood 5, cork oak 9, acacia and mangrove 15, tropical hardwoods 16, palm 18. The limit is
shifted by the same patchy ±1.5 °C as the rest of the forest, so no species ends at a line on the
slope. (A species added by a mod with no `cold` of its own keeps the old broadleaf rule.)

**Deciduous trees need a long enough summer.** A new canopy costs a deciduous tree a whole summer's
growth, and it has to pay it back before the leaves fall; an evergreen keeps the same needles for
years and grows on any mild day. So each deciduous species now needs a minimum **growing season**
(`season`): the share of the year the place stands above 5 °C, worked out from its mean temperature
and how far the seasons swing there (`growingSeason`, from `seasonParams.swing` × `world.seasonScale`,
so maritime climates count as longer than continental ones at the same mean). Larch manages on 26%
of the year, aspen and birch 34%, alder 38%, maple 45%, beech 47%, oak 50%. Below that the species
fades out over a ±7% band and evergreens take the ground. Since the mean temperature falls with
height, the growing season shortens up every mountain, and the deciduous trees thin out with it.

**Test.** On the Cascades preset, the deciduous share of the ground by temperature band:

| Mean temperature | ≈ height | Deciduous share |
|---|---|---|
| 12 °C | 3 | 0.23 |
| 9 °C | 8 | 0.19 |
| 3 °C | 19 | 0.18 |
| 0 °C | 28 | 0.15 |
| −3 °C | 35 | 0.09 |
| −6 °C | 39 | 0.03 |

The mix at −5 °C is fir 0.50, spruce 0.34, larch 0.16 — evergreens with the one deciduous conifer
hardy enough for it. Before the change the same band held aspen at 0.20 and larch at 0.31.

**Shown.** Hovering a species in the Tree species legend, or a row in the Trees chart, now says how
much cold it takes and (for a deciduous species) how long a season it needs.

## Swamp forest only where the ground is waterlogged the year round (1.9.1b)

Swamp forest was spreading far beyond the rivers and lakes it belongs to. Three causes, all fixed.

**A film of rain counted as open water** (`updateNearWater`, `src/sim/vegetation.js`). `world.nearWater`
— how close a cell is to water, which the swamp test and the riparian trees read — was built from
`water > 0.05`, a five-centimetre sheet. After rain, or anywhere runoff lay on flat ground, the whole
map read as waterside. A cell now counts as water only if it is deep enough to stand in (over 0.3),
or carries any depth on the drainage network (`world.riverInflow`, so a shallow stream still counts),
or is sea floor.

**The forest type followed the weather, not the climate** (`forestTypeAt`, `forestColor`,
`src/sim/forests.js`). Which forest grows somewhere was decided from the wetness *at that instant*,
so a wet spring turned hillsides to swamp forest and a dry month turned them back. Both now read the
year's averages, `world.soilAvg` and `world.nearAvg`, exactly as the species mix has (`sim/species.js`).

**The thresholds were loose.** Swamp forest asks for all three of its conditions at once, and each is
tighter: nearness to water 0.6 → 0.75, soil moisture 0.72 → 0.82, and slope under half the map's
typical stand slope rather than 0.7 of it. The colour blend was raised to match, so the dark swamp
green no longer tints ground the classifier does not call swamp.

**Test.** A flat map under a 0.25-deep sheet of standing water, the case that prompted this: swamp
forest went from **40.7% of the forest to 0%**. Beside a real lake on flat, wet ground it still forms,
as a fringe: 30% of the first four cells from the shore and nothing past them. The four presets
classify at generation exactly as they did before (forest: 73.6% rainforest, 12.3% broadleaf, 10.5%
conifer, 3.7% woodland, no swamp).

**A leak found while testing.** `world.soilAvg`, `nearAvg` and `vegAvg` survived Generate, so a new
map was classified partly by the wetness of the map before it — which showed up as 3.2% swamp on a
freshly generated forest preset. Generate now clears them and resets `siteAvgCount`, as it already
cleared the ash and burn scars. Grid travel was never affected: `freshen` drops them already.

## Water stops pooling over the land, and forests take a little more drought (1.9.1b)

**The real cause was two hidden caps** (`src/sim/water.js`). However high the Stagnant water
evaporation and Soaking in settings were turned, a pool could lose at most **6% of its depth a step**
to evaporation and **8% a step** to soaking. Both caps exist so a pond shrinks steadily instead of
blinking out and refilling, but they were so tight that water arriving from rain and runoff outran
them, and sheets and ponds built up everywhere. Both are now **35% a step**, which still rules out a
pool vanishing in one step but lets standing water actually drain away.

**Defaults, and more room on the sliders.** Stagnant water evaporation now starts at 8 rather than 1
(which switched it off), and Soaking in at 0.25 rather than 0.12. The Soaking in slider reaches 3
where it stopped at 0.5, for anyone who wants the ground drier still.

**What is protected, as before.** A stream on the drainage network loses a third of the evaporation
and almost none of the soaking, so rivers keep their water; deep water (over 1.5) is exempt from the
stagnant-water boost and soaks away in proportion to its depth, so real lakes hold; and what soaks in
wets the soil rather than disappearing, so the plants still drink it.

**Test.** Lakes counted as connected standing water of 25 cells or more on land, scaled to a 512×512
map. Before: **272 per 512×512** on the hills preset after 35 seconds. After: hills 4, and forest,
plateau, mountains and flat 0 — against a target of 1 to 5. Small ponds in hollows survive where the
rain keeps filling them, which is as it should be. Rivers are unaffected (1,298 river cells on hills
once the network establishes, against 1,001 before), and a basin dug 7 deep still holds a lake 9.2
deep after half a minute.

**Forests take a little more drought** (`src/sim/vegetation.js`). Trees root deeper than grass and
shade their own ground, so a stand should thin in a dry spell rather than give way to grassland at the
first dry year. The moisture a forest needs is 0.26 where it was 0.3, cover holds up slightly further
down the dry end (the curve starts at 0.08 rather than 0.1 and saturates at 0.46 rather than 0.5), and
the open dry woodland that pine and juniper hold is a little denser and starts a little drier.
In the test this moved forest cover by a few per cent: hills 22,269 cells to 23,464, mountains 21,288
to 21,970.

## An eruption's clouds clear in real time (1.9.1c, `src/render/effects.js`)

Ash clouds were outliving their eruptions, worst of all after the big ones. Two causes.

**The clouds' clocks ran on frame time, not real time.** Every lifetime in the effects — the ash
grains, the column, the umbrella, the low haze, the mushroom cap — counted down by the frame delta,
which `src/main.js` clamps to 0.1 s so that a slow frame cannot throw a particle across the map. When
the frame rate is healthy the two agree. When it drops they do not, and *a big eruption is exactly
what drops it*: its own particles cost the frame rate, so its ash then expired in slow motion. Measured
at about 2 frames a second, the cloud's clock ran at a tenth of real time — the mushroom cap faded
0.037 of the way in 22 seconds where it should have gone 0.37 of the way.

`Effects.update` now takes the real elapsed time as well (`rdt`, capped at 0.5 s) and works out
`lifeK`, how much faster a lifetime should run than the motion (1 when the frame rate is fine, up to
8). Particles still *move* on the clamped delta, so nothing jumps; they *age* on the clock.

**The falling ash never expired in the air.** A grain of ash died when it reached the ground, or after
40 seconds. Grains blown out over the sea, or past the edge of the map, never reach any ground, so
they sat out the full 40 seconds and held the whole plume alive with them — long after the column,
umbrella and surge had gone. A grain now gives up at 18 seconds, and one carried past the map's edge
is gone at once. The tail it keeps coming down for after the eruption is 3 seconds, not 6.

**The tails were also simply long**, so each is trimmed: a column particle lives 15–32 s (was 22–48,
and ×1.5 for a giant rather than ×1.8), the low haze is laid for 13 + 4 × size seconds (was 25 + 8)
with each puff lasting 6–11 s (was 8–14), and the mushroom cap comes apart over 22 s (was 60).

**Test.** A VEI 4 rhyolitic eruption, watched from the moment its event ended until the plume was
disposed of. Before: still there after 22 s with the cap only 4% faded, on course for roughly ten
minutes. After: **cleared 44 s after the eruption ended**, every layer disposed and the plume removed.
That test ran at about 2 frames a second, where the compensation is at its 8× limit; at a healthy
frame rate the tail is shorter still.

## Your own brush strokes show at once, paused as well (1.9.1d)

The view is only redrawn when something has marked it as changed (`world.dirty`): on a big map
rebuilding the terrain's heights, normals and colours is the expensive part of a frame, so it is not
done for nothing. While the simulation runs, its own steps mark the view every frame, and everything
shows. **Paused, nothing marked it** — and the sculpting brushes (Raise, Lower, Smooth, Flatten,
Roughen) never marked it themselves, relying on the simulation to do it. So with the simulation
paused you could sculpt the ground and see nothing happen: the heights really were changing
underneath, and the whole stroke appeared in one jump when you pressed Play.

Measured before the fix, with a 0.5 s Raise stroke paused: the cell's height went 26.09 → 30.28
while the drawn vertex stayed at 23.76, not moving at all.

`src/main.js` now marks the view at every point where a brush is applied — the first dab of a stroke,
each frame of a drag, a click tool, and a drag tool placed on release — rather than leaving it to each
brush. Every tool is covered by that, mods' tools included, and a brush that already marked the view
itself loses nothing by it.

**Water needed a second fix.** The water as drawn eases toward its real depth over a few frames
(`dispD` in `src/render/terrainRenderer.js`), so that shallow water which soaks in and gathers again
does not flicker on and off. Paused, the easing stopped wherever the last redraw left it: water you
poured on rose about a quarter of the way and stuck there. The renderer now marks the view as changed
while the drawn depth is still more than 0.004 from the real one, so it keeps redrawing until it has
caught up and then stops. Checked paused: 2.445 deep of rain painted on, drawn depth 2.441 — and with
nothing being painted the view settles and stops redrawing, so an idle paused map still costs nothing.

## Clear fire history (1.9.1d)

Climate → Wildfire → Fire history has a **Clear fire history** button. It forgets every fire on
record: the numbered and named fires in the list, and the scars in `world.fireScar` that the *Historic
wildfires* overlay draws them on. The numbering starts again at #1.

A fire still burning is left alone — its number, its name and its scar all stay — so that clearing the
record in the middle of a fire does not make the fire in front of you come apart into pieces as it
spreads (`trackFires` finds which fire a newly burning cell belongs to by the scar on the ground next
to it). The burnt ground itself, the ash, the fuel and the trees are untouched: this clears the
*record*, not the burn.

## The topographic map is contour lines on the real ground (1.9.1d)

The *Topographic map* overlay used to paint the land in hypsometric bands: every cell inside a
contour interval took one flat colour from a green-to-white ramp, so the whole map was a wash of
colour with the terrain itself hidden under it. There was no telling forest from bare rock, a river
from a dry valley, or a town from a field.

It now draws **only the lines**. The ground is coloured exactly as it is in the natural view —
`naturalColor`, the same call that view makes, with nothing laid over it — and the contour lines are
drawn on top: one at every interval, every fifth one bold, as before. Between the lines you are
looking at the real map.

The lines are inked for contrast rather than in a fixed colour: dark brown where the ground under
them is pale (bare rock, sand, snow, dry grass) and pale cream where it is dark (deep forest, wet
ground, basalt), decided per cell from the colour's luminance. A line drawn in one colour disappeared
into one or the other.

**Every contour is labelled with its altitude** (`src/render/topoLabels.js`), on a cell that actually
lies on it, the way a paper map labels its contours. The spots are found by the same test the
renderer draws the lines with, kept at least 16 cells apart so they do not crowd, and capped at four
labels for a bold contour and two for the ones between. Bold contours are placed first, so where two
labels fight for the same patch of screen the index contour's is the one that stays. A label whose
cell has drifted a whole interval off its contour — erosion, a brush, a new map — stands down until
the next scan rather than lying about it; the scan runs every 90 frames, not every frame, so the
numbers sit still on the map instead of jumping about.

## The contour numbers are written on the ground (1.9.1e)

The altitude labels first went on as little boxed pills, upright against the screen. They read as
interface rather than as map, and a dozen of them hovering over the land looked clunky.

They are now written the way the trail names are (`render/pathLabels.js`): SVG text laid on the
ground, in cream with a dark outline round it rather than a box behind it, so it reads over snow,
rock, forest and water alike without covering any of them. 8 px for a contour between, 9.5 px for a
bold one.

Each number is also **turned to run along its contour**. The direction comes from the ground itself:
the contour crosses the slope at right angles, so from the fall of the land at that cell
(`H[i+1] − H[i−1]`, `H[i+N] − H[i−N]`) the line's own direction is the perpendicular. A step of three
cells along it is projected to the screen as well as the cell itself, and the angle between the two
points on screen is the angle the number is written at — so it follows the line in the perspective
view, as the trail names follow their trails, rather than lying flat against the camera. Numbers past
vertical are flipped back so they are always the right way up.

## Contour numbers over the whole map, not just one edge (1.9.1f)

The first cut at the labels capped them per contour level — four to a bold contour, two to each one
between — and took them in the order the scan found them. The scan goes row by row from z = 2, which
is one edge of the map, so every level filled its quota within the first few rows that held it and
the rest of the map got nothing. On screen that looked like the numbers only rendering in the
distance: they were all on the far edge, because that is the edge the scan starts from.

The map is now divided into a grid of about nine blocks each way and **each block gets at most one
label**, whatever contour happens to run through it. Inside a block a bold contour wins over one
between, and among equals the cell nearest the middle of the block wins. Numbers are spread evenly
over the whole map by construction, and the screen-space overlap test still thins them where the
view crowds them together. Counted on a 256 × 256 Cascades map: 53 spots, 26 on the near half and 27
on the far, where before they were all on the far one.

## Contours thin out on steep ground instead of closing into hatch (1.9.1g)

Reported as the contours not rendering above about 50. They were being drawn; there were simply too
many of them to see. The contour interval is picked from the relief of the map as a whole
(`niceStep((hi − lo) / 20)`), and a line is drawn on any cell whose lowest neighbour is in a lower
interval. On gentle ground that marks one cell in twenty or thirty and the lines read cleanly. On
steep ground — the high ground, as a rule — the lines come within a cell or two of each other, every
other cell is marked, and what you see is hatching, or on the steepest faces a solid wash of ink.

Measured on a 256 × 256 ridged-mountains map, the share of cells carrying a line: **33% below 20,
53% from 20 to 40, and 86% above 40**. Nearly every cell up there was a contour line, which is the
same as having none.

Where the lines crowd, the ones between are now dropped and only the bold (every fifth) contours
kept — what a paper map does on a steep face. The test is the rise per cell against the interval:
`tan / interval` is lines per cell, and past 0.34 of a line per cell (lines closer than about three
cells) the intermediate contours go. On the same map that takes those shares to **14%, 18% and 8%**.
Every bold contour is always drawn, at every altitude, however steep the ground.

The altitude labels follow the same rule, so a number is never written on a line that isn't drawn;
and each block of the map now labels whichever contour runs nearest its middle, a bold one given a
head start, rather than always the bold one, so the numbers vary across the map.

## Shaping the year yourself: temperature and snowfall (1.9.2)

The Climate timeline had two rows, overcast and rain. It now has four.

**Temperature** is the shape of the year in °C from the annual mean, drawn from a zero line with the
cold months hanging below it. Until you touch it, it follows the Summer/winter swing as a sine wave
peaking a few weeks after the solstice (`autoTemp`). Drag it and you can give a place a long mild
autumn, a short vicious winter, two warm seasons, or no seasons at all in the middle of a swinging
year. Whatever shape you draw is what `seasonOffset()` returns, so everything downstream — snow or
rain at the cloud base, melt, the growing season, leaf-out and leaf-fall, the fire season — follows
it. This year's own anomaly (a drought year, a mild one) is still added on top.

**Snowfall** scales how much of an average month's snow falls, month by month. It does not decide
*whether* precipitation falls as snow — the cold at the cloud base still does that — only how much
comes down when it does.

### Snow with height

Air forced up over a range cools as it rises, and cold air holds much less water, so it drops far
more of its load on the high ground than on the flats upwind. That is why a range can be white to
the ridgeline with brown valleys a few kilometres away, and why the mountains build a snowpack in
months the lowlands see nothing at all.

`snowLift` (Climate → Snow with height) puts that in: snowfall is multiplied by a factor that is 1
at the lowest ground of the map and climbs with the square of relative height, up to about 2.5× at
the summits at the default setting of 1. It applies to storm snow and to the background snowfall
alike. At 0 the same snow falls everywhere and only the cold decides where it lies.

## Tree hardiness, and the crooked wood at the tree line (1.9.2)

### One setting for all the trees

Every species already had its own cold limit — larch and spruce taking the bitterest cold, pine and
birch the middle, the tropical hardwoods dying at the first frost. **Tree hardiness** (Climate)
shifts the whole table at once, in °C, and moves the tree line with it (`treeLineTemp()`, which
everything that asks where trees stop now goes through). Raise it and forest climbs the mountains
and reaches further into the cold; lower it and the trees fall back down the slopes, leaving tundra
and rock. The species keep their order relative to each other either way.

### Krummholz

*Krummholz* — crooked wood — is what trees become in the last belt below the tree line. They are not
a different species: they are spruce and fir and pine, growing where every shoot that climbs above
the depth of the winter snow is killed by frost, wind and blown ice crystals. So they grow outward
instead of upward: knee-high thickets, flagged downwind, bent flat over the rock, often centuries
old and a metre tall.

What decides where the belt starts is exposure, not altitude alone. In a sheltered gully forest runs
straight up through it; on a bare crest in the teeth of the gales it starts hundreds of metres
lower. `exposure()` combines the wind field, the convexity of the ground (crest or hollow) and the
valley-shelter map; the krummholz belt reaches up to 4.5 °C below the tree line on the most exposed
ground and much less where it is sheltered. Inside it, cover is capped below the closed-forest
threshold and the stand never ages into tall old growth.

### Alpine meadow on the glacier's leavings

Ground a glacier has recently left is not soil. It is moraine and outwash: stones, gravel and rock
flour, free-draining, with no organic matter and nothing to hold water. Grasses, sedges, cushion
plants and dwarf willow live on it perfectly well; trees cannot root in it for a very long time.

`world.till` records it. Ground under ice is scoured to it, melting ice drops its debris as it, and
meltwater spreads it over the flats just below the snout. On till, cover is capped below forest and
the cell reads as **Alpine meadow** where it is cold enough. It weathers down into soil only slowly,
faster where there are plants and some soil already.

## Succession: what grows back, and in what order (1.9.2)

Ground stripped bare does not come back as forest. It climbs a ladder, and each rung builds the
soil and the shelter the next one needs:

| from | what grows | cover ceiling |
| --- | --- | --- |
| the first season | annual weeds — up in weeks, seeding and dying by autumn | 0.34 |
| 1.5 years | perennial herbs and grasses, a sward of shallow roots | 0.50 |
| 5 years | heather and the other dwarf shrubs: woody, low, slow | 0.56 |
| 12 years | brush in the lowlands (willow, bramble, hazel, gorse); mats of dwarf willow, crowberry and prostrate juniper up high | 0.62 |
| 22 years | pioneer woodland: birch, aspen, alder and pine come up through the brush as an open young wood (near the tree line, subalpine parkland: clumps of trees in meadow) | 0.70 |
| 35 years | young forest, the pole stage: a dense, dark, even-aged thicket of young trees all one height, thinning itself as it grows | 0.84 |
| 60 years | mature forest, where the site can hold one at all | — |

The two young-woodland rungs are closed canopies, so unlike the lower rungs they are told apart
from forest by their age, not by their cover. Ground already grown when a map is first loaded starts
partway up the ladder (scrub on the brush rung, thicker cover at 80 years, forest at 400).

Each rung holds its ceiling for most of its span and gives way over the last third of it, so the
stages read as stages rather than as one long ramp. The clock is the calendar: with Seasons on it
counts the years you watch going past, at whatever speed you run them.

The ceiling is a ceiling, not a floor. A dry, steep or cold site still stops wherever its own limits
stop it, and `world.capped` records whether the ladder or the site is what holds a cell back — so
semi-arid scrub that will never be anything else is not labelled "heather on its way to forest".
Ground that was already grown when the ladder was added starts partway up it, so standing forest on
an older map stays standing.

### Soil needs roots

Soil on a hillside stays there because something is holding it. Tree roots bind it metres down and
the canopy breaks the rain before it lands; grass holds the top few centimetres; annual weeds and
bare ground hold nothing. Strip the trees off a steep slope and the soil goes with the first heavy
rains, and keeps going until something gets its roots back into it.

Soil loss now carries an anchoring term: `anchor × soilDecay × soil × steepness × (1 − rooted)`,
where `rooted` comes from the plant cover, the tree density and the age of the stand, and the rate
rises with the local rainfall. Measured on 600 matched steep cells, bare ground lost 0.04 of its
soil in the time forested ground beside it lost none. It is why clearing a hillside is not something
the hillside forgets.

## The graphs no longer reset themselves (1.9.2)

The Biomes and Trees graphs keep their history against the date, and threw the whole record away if
the date ever went backwards — which it did. The year ticked over by watching the season phase wrap
round (`phase < before − 0.5`), and a long frame or a high Season speed can carry the clock through
half a year or more in one step. When it did, the wrap went unseen, the year failed to tick over,
the date jumped back to spring, and the graphs started again from nothing.

The year is now counted from the years actually crossed, not from a wrap test, so no step can lose
one however long the frame or however fast the seasons run. The graphs also only clear on a real
jump back in time — a different simulation loaded — and otherwise carry on from where they were.

## Faster frames (2.0)

Measured in the browser, the graphics card was never the problem: drawing the whole scene takes
well under a millisecond. Every millisecond of lag was JavaScript — the simulation and the
recolouring of the map — so that is where the work went:

- **Field look-ups.** A world carries about 170 grids, added over the life of a simulation, and
  reading one off it cost several times what reading a field of a small, settled object does. The
  colouring and the vegetation and species passes read dozens per cell, so they now gather the grids
  they need onto one small object once a pass and read from that. Recolouring the map went from
  11.4 to 6.2 ms a frame (a full recolour from 28.5 to 10.5), the vegetation step from 52 to 33 ms.
- **Landslides** check the slope first and only work out rock hardness, roots, soaking and kept
  ground where the slope could possibly fail — which is not most of the map. 14.3 → 7.5 ms.
- **Dry ground** is skipped in the water's depth pass when nothing around it is wet.
- **The species mix** is refreshed an eighth of the map at a time rather than a quarter.
- **Smoothness** (Display) is the time a frame may spend on the water before it draws. The water is
  the dearest thing in a frame, so this is what sets the frame rate on a big map; frames now stop
  *before* a step that would run past it rather than after, so they keep to it.

On a 256 × 256 test map with the simulation running that took the frame rate from about 17 to about
21 fps at the old budget, and to 25–31 fps with Smoothness turned down.

## Deserts that look like deserts (2.0)

Every patch of dry, flat, bare ground used to be painted as yellow dune sand, so "desert" came out as
the commonest thing on many maps. Real dry country is mostly not like that:

- **Rocky desert** (hamada and reg) is the ordinary desert: bare rock, and pavements of wind-polished
  gravel left once the fine dust blew away. It is now what dry, flat, bare ground is, coloured
  grey-brown with a fine speckle of stones.
- **Sand seas** (ergs) are rare — about a fifth of the hot deserts — and only where the wind has
  gathered the sand: a few big patches (`ergAt`, a fixed low-frequency field, so they stay put)
  over the flattest ground for that map and the driest soil. Only there is it dune sand.
- **Sagebrush steppe** is cold desert: dry country with cold winters (yearly mean below about
  8–14 °C) carries grey-green sagebrush and saltbush rather than hot-country scrub, both as a biome
  and in the natural colours.

(Mesas and badlands now have rules of their own: see *Towns, coasts, mesas, snow and rivers* below.)

## Finding your way round the settings (2.0)

The settings panel has a **Search** tab: type a setting's name, or what you want to change ("snow",
"tree line", "lakes"), and each match comes up as a tile naming the setting and where it lives.
Clicking a tile opens that tab, scrolls to the setting and flashes it. Names match first, then
sections, then descriptions. The controls themselves are packed tighter, and the map keys and notes
say what they need to and no more (hover a control for its full description, as before).

One bad frame no longer stops the app: an error thrown in the main loop is logged once and the
next frame runs, where before it froze the simulation until the page was reloaded.

## Invasive weedland (Civilization: Invasive weeds)

Off by default. When it is on, exotic weeds and grasses (cheatgrass, knapweed, thistles) get out of
the fields, roadsides, towns and abandoned farms onto ground that has just been stripped bare next
to them. From there they spread to the bare ground beside it, but only in the first years after the
ground was cleared, before anything else has taken hold.

Invaded ground does not climb the succession ladder the way native weeds do:

- **With no trees near**, it stays on the bottom rung as weedland. Ground that had already reached
  the perennial meadow is pushed back down. It can stay weedland for good.
- **When tree seed is arriving**, from a forest nearby or invasive pine seed carried along a road,
  the ladder climbs again but at under a third of the usual pace.
- **When the trees close over it**, they shade the weeds out.

Switch it off and the weeds die back within a couple of years. It shows as the **Invasive weedland**
biome (dun brown in the natural view) and has its own line in Graphs, **Invasive weeds**.

On a test plot cleared next to an abandoned field, with this off the whole plot had climbed to brush
and grassland by year 28. With it on, about a third of the plot was still invasive weedland at year
28, while the rest, nearer the forest, climbed slowly behind it.

## Water: darker, glacial flour, and storms at the scale of the map

**Darker water.** Lakes, rivers and the sea are a deeper, darker blue by default, closer to how
water looks from above, where little light comes back out of it. Tropical shallows are still
turquoise, cold seas still dark green-blue.

**Glacial flour** (`sim/flour.js`). A glacier grinds the rock under it to a powder so fine it
stays suspended in the meltwater for days. The meltwater running out from under the ice is
loaded with it (`world.flour`), and the current carries it downstream, a few cells every few
frames. In still water it spreads slowly and settles only a little at a time. A river carrying it
runs **milky grey-green**, not brown, because its load is rock flour rather than soil. A lake it
hangs in glows **bright turquoise**: the light scattered off the suspended powder is what gives
lakes below glaciers their colour. Out at sea it is soon lost in the silt plume.

**Storm rain mostly soaks in.** A storm used to put most of its rain on the surface as running
water, so a rainstorm sent visible sheets of water down every hillside. That reads wrong at the
scale of a map cell, and more so on a 512 or 1024 map. Now:

- Rain runs off the surface only from ground that is saturated, bare rock or paved, and even then
  only part of it. The rest goes into the soil and on down to the water table, which feeds the
  streams from below in the days after (sim/groundwater.js).
- A thin sheet of water on land off the stream network has to be deeper to be drawn at all, and
  deeper the bigger the map (about 1.5× the old depth at 256, 2.1× at 512, 3× at 1024). Streams,
  rivers and real lakes draw as before.
- Still, shallow standing water dries out faster (Stagnant water evaporation 8 → 14 for new
  simulations), so storm pools don't linger as small lakes.

On a test map hit by six large storms at once, the share of land showing water off the stream
network went from 7.5% to 4.5%. With only the usual weather on the same map it is about 3.5%.

## Things that form on their own (2.0)

None of these is placed on the map. Each comes out of conditions the simulation already tracks, and
each has a setting to turn it up, down or off.

### Beavers and beaver meadows
**Beavers** are a preset animal, like Deer & wolves: **+ Beavers** in Life › Wildlife, and ticked by
default for a new simulation. Damming is the **Builds dams** habit, which any animal you design can
have. Beavers live on streams and ponds in wooded country and eat broadleaf trees. Even thinly
spread, they put a dam on a stream every so often. The still water held up behind a dam
(`world.beaverPond`) drowns the trees and traps silt and rotting leaves. When the beavers leave,
the dam washes out and the pond drains to a **Beaver meadow**: flat, wet and rich, holding grasses
and sedges for decades while the forest creeps back from the edges.

### Avalanche chutes (Climate events › Avalanches, Avalanche frequency)
`sim/avalanche.js` samples slopes. Where the snow is deep (over 1.2) on a steep slope and a thick
forest is not anchoring it, the snow may let go. It runs down the fall line, picking up snow,
snapping the trees and piling up where the slope eases. A track that has run (`world.avalanche`)
has lost its trees, so it lets go more easily next time, and the gullies the snow funnels into run
most often. Tracks fade over decades if nothing comes down. While a track lasts it grows back only
as shrubs (alder, willow), the **Avalanche chute** biome.

### Meanders and oxbow lakes (Land events › Meandering rivers, Meander rate)
River bends on flat ground already grew. The new **Meander rate** setting speeds them up or slows
them down. The map now remembers where a river has run (`world.oldChannel`). When a growing bend
cuts through the neck of a loop and the river takes the short way, the old loop is left holding
still water in a former channel: an **Oxbow lake**. It silts up and grows over, and the mark fades
with it.

### Snags and nurse logs
Dead trees (`world.deadWood`, from fire, beetles, drowning or avalanches) now stand for some years
as snags (the **Snag forest** biome), then come down as logs (`world.logs`). The logs rot far more
slowly, over decades, into the soil. In wet, cool forest seedlings come up on the rotting logs, so a
stand regrows up to three times faster where logs lie.

### Riparian corridors (Life › Ecosystem changes › Riparian growth)
A running stream keeps the ground beside it wet whatever the climate. Along streams warm enough for
trees, the cover holds at woodland (`world.riparian`), and the alder and willow already favoured
beside water grow there. Through dry country that shows as **Riparian woodland**: green strips
following the water through grassland and desert.

### Fire-adapted trees (Life › Ecosystem changes)
Pines and shore pine keep their seed sealed in their cones until a fire opens them. Each cell's
share of such trees is `world.fireAdapted`. When a fire takes the stand, the seed falls on the ash
(`world.fireSeed`), and the burn regrows fast, thick and even-aged. They also do better where fire
has been through recently, so where fires come often they take over the forest. Long without fire,
shade-tolerant trees overtake them.

### Ponds filling in to fen and bog (Ecosystem changes › Pond infill rate)
In cool, wet climates a mat of sedge and bog moss creeps out over still ponds from the shore. Its
peat fills the pond, first as a **Fen (filling pond)**, then, once the peat is thick, a **Peat
bog**: dwarf shrubs and stunted spruce, as before.

### Dead and dying forest burns hardest

Standing dead wood (snags), fallen logs, and the dry needles that trees killed by bark beetles, disease or root rot drop onto the floor all count as fuel on top of the living cover. A stand like this catches easily even when little of it is still alive. It burns hotter, carries the fire into the crowns, and throws embers further. Under dying trees the litter on the floor builds up fast. The fire burns the dead wood away as it passes, so a burnt beetle-kill stand doesn't feed a second fire. **Dead forest fuel** (Fire settings, 0–3) sets how strong this is; 0 makes dead wood burn like living forest.

The Climate timeline's month-by-month bars (temperature, overcast, rain, snowfall) are saved with the level.

### Fire history: recent fires, highlighting and intensity

Fires that have been out for more than 30 years are dropped from the fire list and the Historic wildfires map, so the map shows the recent burns rather than piling up. **Forget fires after** (Wildfire → Fire history, 0–200 years, 0 = keep all) sets how long. Hovering a named fire in the list lights up the ground it burnt, in any map view.

Every fire also gets an **intensity index** from 0 to 10, shown in the list. Half of it is how hot its flames ran on average. The other half is the share of it that burnt as a crown fire. It is labelled low (under 3), moderate (under 5.5), high (under 8) or extreme. Surface fires through light fuel stay low. Crown fires through heavy fuel, dead wood or beetle-killed stands rate high to extreme.

### Water on hillsides, seeps, tree parasites, and sculpting while paused

**Water you can't see.** Water running down a slope, whether a headwater brook, a seep or storm runoff, is far too narrow to see at the scale of the map. It is no longer drawn on steep ground. On the default map, visible water on land dropped from about 116 cells to about 21. Only real rivers, with a large catchment behind them (more on bigger maps), and still water such as lakes, ponds and pools still show on slopes. The water is still simulated; it is only not drawn.

**Hillside seeps.** Where a slope's soil is saturated and water runs down through it, a line of ground stays wet. Trees that like wet ground (alder, willow) follow it down the hill as they would a stream (`world.seep`, counted with the riparian corridors).

**Tree parasites.** The **Tree parasites** map shows the following:
- bark beetles in orange-red
- tree disease in yellow
- honey-fungus root rot in purple
- the stands they've killed in grey

A bark beetle outbreak in a stand lasts about a year (**Outbreak length**, 0.25–5 years). After that, the stand stays clear of beetles for about four times as long. The outbreak as a whole also stops spreading after that time and collapses everywhere. It stops sooner where it has thinned the trees, because once the stand is too open the beetles can't reach the next trees and die out there.

**Sculpting while paused.** Raising, lowering, smoothing, flattening and roughening while the simulation is paused counts as shaping the map rather than something happening in it. The plants move with the ground and aren't killed as buried or eroded when the simulation runs again. Steep new slopes can still slump once it runs.

**Broad smooth** (Sculpt) smooths away whole hills and hollows about a third of the brush across. It keeps the lie of the land: a slope stays a slope at the same grade, and nothing is levelled.

### Rocky coasts: sheer cliffs, sloping ledges and rocky points

Not every rocky coast stands as a wall. Along much of it the rock is too broken, or dips seaward, so the waves wear it back a ledge at a time into a sloping, stepped rocky shore. **Sheer cliffs** (0–1, default 0.5) sets how much of the rocky coast is cut sheer; it varies along the coast in long stretches. A stretch also needs more height and tougher character than before to become cliff at all.

**Rocky points** are ribs of harder rock, such as dykes and tough beds, a couple of cells wide. They run across the map in one direction (the strike of the rock, set per map) and are broken into lengths. As the coast wears back on either side, a rib is left standing as a low, narrow point reaching out into the water, like a natural jetty. Waves wear it down only to just above the water, and slowly, and don't cut through it as they would an ordinary neck of land. **Rocky points** sets how wide the ribs are (0 = none).

### New lava: basalt flow, lichens, then grassland

Cooled lava is no longer plain barren ground. It is a **Basalt lava flow**: black, rough rock with no soil, where nothing can root. Lichens and mosses are the specialists that need no soil, only rock and some moisture. Within a few years they start crusting the flow grey-green, and it becomes a **Lichen lava field**. Their acids, the moisture they hold, and the dust and dead moss they trap rot the rock's surface into the first soil in its cracks. Their cover also speeds the weathering of the rock. As the basalt weathers (`world.freshRock` falls), ferns and grasses root in the cracks. The usual succession ladder then carries it on to ordinary grassland, and in time forest.

In a test, a moist patch of new lava was about two-thirds lichen-crusted after 20 years and its rock about a quarter weathered, so grassland follows in roughly 60–80 sim-years. Dry or very cold flows stay black basalt far longer. **Lava colonisers** (Life, 0–2) sets how readily the lichens and mosses come in; 0 leaves the rock to weather on its own, far more slowly.

### Interstates that follow the land

An interstate is graded to follow the land within limits. A cut is never dug deeper than **Interstate cut depth** (default 3) below the ground, even at the edge of the roadway. Where a hill is bigger than that, the road climbs over it on a steeper grade instead. The route also weighs steep grades more heavily than before, so it keeps to the contours more, and its profile is smoothed over a shorter distance.

**Split carriageways.** Where the road runs up a long, narrow valley with steep sides, the two carriageways can part, one on each side of the valley, each graded on its own slope at its own height. They come back together below it, as I-90 does over Snoqualmie Pass. This happens only now and then: **Split carriageways** (default 0.3) is the chance for each such valley. In a test valley the two ran about six cells apart, three units of height apart.

**Drawing your own route.** Pause, choose the Interstate tool and drag a curve, with as many bends as you like. It is shown on the map and built along your curve as soon as you unpause, carried on from each end to the map's edge the way it was heading. Dragging while the simulation runs works as before: a direction, with the route found for you.

### Volcanic zone heat has no hard edge

The heat in a volcanic zone's ground used to stop sharply at its outline, so the temperature map showed a hot shape with a hard rim. Heat spreads through rock, so the heat map is now blurred over about four cells either side of the outline: it fades out across the edge. The ground's own warming is gentler too, `+18·heat²` °C, down from `+30·heat^1.5`. The springs, mats and vents keep their own water temperatures.

### No more lumps after an eruption

Ground left after an eruption used to be pocked with small knobs and pits. There were three causes:

- **Lava froze cell by cell**, each at its own moment and thickness, leaving a field of knobs. Fresh lava rock that stands more than a little (0.06) above its four neighbours now settles some of the excess onto them, twice over, as it freezes. The rock is kept, only moved, so flows keep their thickness, edges and levees.
- **Volcanic bombs dug a pit with a raised rim** wherever they landed, about 160 of them round the vent. A cell is far wider than a bomb, so only the biggest bombs now leave a shallow, rimless dent.
- **Pyroclastic flows that stopped dropped their load in a tight heap.** It now spreads into a wider fan and slumps to its angle of repose.

In a test andesitic eruption, the bumps more than 0.25 high on its flanks went from 6 to 0. What is left is the gentle edge of the new ash blanket.


### Above the tree line

Ground too cold for trees used to be all one "Tundra". It is now the plant community that fits each
spot, by how much colder than the tree line it is, how steep and windswept it is, how wet, and
whether snow drifts into it (`alpineCommunity` in src/render/biomes.js):

| community | where | what grows |
| --- | --- | --- |
| Fellfield | steep (over 2.2× the map's gentle slope), sparse, or more than 5 °C colder than the tree line with thin cover | cushion plants and lichens on frost-shattered rock |
| Snowbed | hollows (valley > 0.45) on moist ground, where snow lies into summer | mosses, creeping dwarf willow, a few quick flowers |
| Sedge tundra | flat (under 0.25× the gentle slope), waterlogged ground | cottongrass and sedge tussocks over cold, wet soil |
| Alpine sedge turf | windswept ridges (exposure > 0.62), blown clear of snow | short wind-clipped sedges, rushes and lichens |
| Alpine wildflower meadow | moist ground within 3 °C of the tree line | lupine, paintbrush, lilies, gentians in grass |
| Alpine heath | everywhere else above the tree line | mountain heather, crowberry, bilberry, mountain avens |

Steep and flat are measured against the map's own gentle slope, because maps differ a lot in relief.
The natural colours use each community's colour, so the high country reads as grey fellfield, brown
heath and green meadow rather than one tint. Just below the tree line, open ground with trees in it
on fairly gentle slopes is **subalpine parkland**: islands of fir, high pine and larch in meadow.
Krummholz and the meadows on glacial till are unchanged.

**High pine (five-needle)** is a new tree species: the whitebark, limber, bristlecone and stone pines
of the high mountains. It is slow and long-lived (comfortable from −8 to 6 °C, hardy to −15 °C), wins
on thin rocky soil and steep ground, and takes blister rust. On the Cascade Range map it makes up
16–18% of the trees right at the tree line and is gone 5 °C below it.

### Fast-forward

The season bar has a **⏩ fast-forward** slider, 1× to 10×. It runs the whole simulation that many
times for each frame drawn: every staggered process, including water, weather, plants, fires, towns,
eruptions, glaciers and the calendar. The view is drawn once. Each process keeps its usual schedule,
because the staggering counts simulation ticks (`simFrame`), not frames drawn, so nothing is skipped
or run out of turn.

- **Calendar:** each tick gets the frame's whole real time, up to 0.25 s, instead of the usual
  0.1 s cap, so the calendar keeps pace with everything else.
- **Clouds, animals and boats** move that much faster too.
- **Frame time limit:** a frame stops adding ticks once it has taken a quarter of a second, so a big
  map slows down rather than freezing. The bar then shows the speed asked for and the speed reached,
  for example `4× (3.5×)`.
- **Slow-map warning:** fast-forwarding lowers the frame rate on purpose, so it does not set off the
  "map is running slowly" warning.

In a test at 5×, the calendar ran 4.94 years per minute against 0.99 at 1×, with all processes
ticking 5 times per frame. The setting is not saved with a map.

### No wave patterns from lahars

The flanks round an eruption could be left ridged with rows of small parallel waves. Running an
eruption with each part left out in turn showed where they came from. Lava, pyroclastic flows,
water, landslides, slope relaxation and the volcanic zone's own step barely added to them; the
lahars made all of it.

**The cause.** Each step, a lahar stamped a little cross-shaped cut at its position rounded to the
nearest cell: the full cut in one cell, 30% beside it, none on the diagonals. Moving about half a
cell a step, those stamps fell on a jagged staircase of whole cells. Fifteen to seventy lahars down
a flank left it covered in zigzag trenches.

**The fix.** A lahar now carves along the path it actually took each step (`carveRavine` in
src/sim/landslides.js). It samples every half cell and cuts a smooth, rounded profile about four
cells across, deepest down the middle. The total cut and the spoil it picks up are the same as
before.

The test measured places where the ground's curvature flips sign from one cell to the next, the
mark of a zigzag, over 90 cells round the vent. An andesitic eruption on a Cascade Range flank
raised it from 55 to 148–166 with the old carving; it now raises it to 62–65. The same eruption
with no lahars at all gives 58.

### A tab left open can't overwrite newer saves

A simulation left open in an old tab (even one running an older version) kept autosaving its old
copy every 30 seconds. Opening the same simulation in a new tab, adding beavers and leaving, then
coming back, showed the old copy again: the old tab had saved over the new one.

Each tab now signs its saves. Before autosaving, a tab checks whether another tab has saved the
simulation since this one opened it or last saved it. If so, it stops saving, pauses, and says so:
close it, or go Home and open the simulation again to carry on from the newest save. (A tab already
open on a version older than 2.0.5 doesn't have this check yet, so close any such tab.)

### Save fixes: animals, rivers and rollbacks

**Rivers drained on every load.** Opening a simulation with the sea turned off ran the "drain the
old ocean" step meant for switching the sea off. It emptied every river, pond and lake lower than
the sea-level setting: in one test, 5,228 wet cells became 964. Beavers live on streams, so most of
them died the moment the simulation reopened (1,255 cells of beavers became 725), and fish and
anything else on the water suffered the same. Loading now leaves the water exactly as it was saved.

**Beavers on a new map had no population.** The Beavers option on a new simulation seeded them where
there was water, but a new map's rivers haven't run yet, so there was none: Beaver was on the list
with no beavers anywhere. They now wait until the rivers have run for a while (about 15 seconds),
then settle on the streams that flow.

**Other save fixes:**
- Restoring an earlier save of the simulation you just left on the home screen was undone by the
  next autosave. Nothing is saved while the home screen is up (the simulation was saved on the way
  there).
- If a simulation didn't open properly, what was left in memory was autosaved over its save. Now it
  isn't saved at all, and a warning says so.
- Going back to a world-grid cell rolled back what the cells share (the calendar, carbon, warming,
  the erosion switches) to that cell's old copies, and could count the warming twice. Those now stay.
- When several lahars ran before the debris settled, only the last one's area was tidied; and a
  reload during lahars skipped tidying altogether. The areas are now merged and saved.
- The Sea view toggle is saved with the level.

### One fire at a time, by how hot it burnt

On the **Historic wildfires** overlay, hovering a fire in the list (Climate → Wildfire) now shows
that fire alone. Every other fire's ground, and every other fire's label, goes plain grey. The
hovered fire's ground is coloured by how hot it burnt each place: pale yellow where a light surface
fire crept through, then orange and red, to near-black red where it ran as a crown fire. Each cell
keeps the strongest flame the last fire to burn it reached (`world.fireHeat`, saved with the level).
Fires from before this version have no such record and show in plain yellow.

(The whole map is recoloured at once on hover. On bigger maps a frame recolours only a share of the
rows, which while paused left the hover half drawn, in stripes.)

### Firestorms

Most big fires burn patchily, leaving islands of unburnt forest in damp hollows, on rocky ground and
in stands of thick-barked trees. A share of them (`fireParams.sweep`, 20%, more in a dry season,
decided when a fire grows big enough to be named) instead turn into **firestorms**: driven by a
wind of their own making, they run through grass, brush and forest alike at full heat, climb into
every crown and spare almost nothing. A firestorm runs for a spell, a few hundred fire steps, until
its wind drops or turns. Then it burns on as an ordinary fire, patchy at its edges. The fire list
marks them "firestorm".

Tested by lighting the same fire in the same forest both ways. An ordinary fire left about 25% of
the ground inside its burn with fuel on it unburnt. A firestorm left 1.5–2%. (Bare rock and water
inside a burn stay unburnt either way: there is nothing there to burn.)

## Towns that last, and the population log

### Disasters reach a town by how much of it they cover

A town used to lose a share of its people for every one of its streets under fire or flood, added
up cell by cell, so a wildfire across a small village's twenty streets could kill most of it in one
step. In one test run, one town in four died out within 26 years that way. Now a disaster is
weighed by the share of the town it covers. Most people get out of its way and come home once it's
over. A few are killed:

| on the town | killed a step (whole town covered) | fled |
|---|---|---|
| wildfire | 3% | 30% |
| flood | 0.8% | 12% |
| the sea coming in | 2% | 25% |
| lava | 12% | 40% |

Those who fled (`t.displaced`) come back once the danger is gone, about 12% of them a step. A town
is abandoned only when there are fewer than 8 people left with nobody due back. A burnt field is
sown again the next season and yields 65% of a good one, not 20%. A lahar costs a town 3% of its
people once a step, however many parcels of mud reach it.

Tested on a 94-cell wildfire over a 90-person town, which kept growing. Then a town's streets were
held under water for 25 steps: about 30 people fled each year, 1–2 were killed, and all came back
within a year of the water going down.

### Population log

**Life → Civilization → Population log** (expandable) lists, year by year with the newest first,
what changed each town's population and by how much:

- births and newcomers, and people leaving when there are more than the land feeds;
- moving between towns, and settlers sent out to found villages;
- wildfire, flood, the sea, lava, eruptions, lahars, earthquakes, tsunamis, levee breaches;
- epidemics, smoke, smog, clearing the invasive pine;
- people who fled a disaster, and those who came back.

Events such as a town's founding, its abandonment, an outbreak or a disaster that cost it a fifth
of its people are listed with them. The log (`world.popLog`, from `sim/popLog.js`) keeps 40 years
and is saved with the level.

## Pollution unseen on land

Pollution washing off fields, streets and works no longer stains the river banks or shows thin
runoff over the land as brown sheets. It runs unseen through the ground and the runoff to the
rivers and the sea. It shows only in their water: rivers and lakes deep enough to be drawn at all,
and plumes at sea. The pollution overlays still show all of it.

## Grassland seeded by the wind

Open grassland that could carry forest turned to forest only within about 4 cells of a forest edge,
because tree seed reached no farther. Beyond that it regrew at 15% of the normal rate and could stay
grassland for many decades. The light seed of the pioneer trees (birch, aspen, willow, pine) now
reaches about 14 cells on the wind, more thinly. Any forest sheds seed, with a healthy one shedding
more, and the slowest regrowth far from forest is 30% of normal, not 15%. On a test map, 76% of
grassland that could carry forest had been held below half rate; 38% now is.

## Smoother running

The vegetation step, about 45 ms on a 256 map, ran all at once every tenth tick, together with
other steps on that tick, which made a regular hitch. Its two halves now run on ticks of their own:
the climate the plants feel (temperature, rain, snow, moisture), then three ticks later the growing.
With four towns on the map, the slowest ticks went from about 85 ms to about 55 ms, against a
median of about 33 ms.

## Towns and roads on the topographic map

The topographic overlay draws the ground as it looks in the natural view, with contour lines on it.
But towns, fields, roads, interstates, plantations, quays and logging roads were drawn only in the
natural view's own code, after the shared ground colour, so on the topographic map they dropped
out. Built-up land then showed as the bare, cleared ground under it: towns looked barren and
interstates like dirt strips. That drawing is now one shared function (`drawBuilt` in
`render/terrainRenderer.js`) that both views call, and footpaths show on the topographic map too.

## Interstates around water, along the shore

An interstate's route is the cheapest way across a coarse grid. Water there cost only 5 times a
step on land, so roads ran straight over lakes on long bridges, and the pull of the shore was
blurred so wide it hardly bent them. A line you drew yourself was followed exactly, water or not.

- **Water is dear:** a step over a lake, river or the sea costs about 30 times one on land. A road
  goes round a lake or bay unless the detour is very long. Where it can't go round, as with a river
  or a strait, it bridges it at the narrowest place.
- **Shores are cheap:** dry ground within a few cells of water is up to 40% cheaper, so the road
  runs along lake shores, river banks and the coast.
- **Drawn interstates:** where a stretch of the line you drew crosses water, that stretch, with a
  little dry ground either side, is routed again close by: round the water along its shore, or
  across at its narrowest. The rest of the road keeps to your line.

Tested with an interstate drawn straight across a lake 40 cells wide. Before, it would have bridged
the whole lake, about 160 bridge cells. Now it follows the north shore around it, with about 125
cells within 5 of the shoreline and 6 bridge cells (a river crossing elsewhere on its way).

## Volcanic zone controls kept in step

A volcanic zone's "Next eruption", "Next eruption VEI" and "Next sideways blast" go back to
automatic after each eruption. But the menus were built once and kept showing the old choice. They
then disagreed with what the zone would do. Picking the option a menu already showed didn't count
as a change, so you couldn't set it again. Now:

- **Menus and sliders follow the zone:** each time the zone's readout refreshes, its menus and
  sliders show what the zone is set to now. A slider you are dragging is left alone.
- **Type changes show at once:** changing "Eruption type" or "Next eruption" updates the readout's
  "Next" line straight away, as the VEI menu already did.
- **Strength and stability re-roll the next size:** the next eruption's size is rolled when the
  chamber starts filling. Changing "Average strength" or "Stability" now rolls it again, so the next
  eruption follows what you set.

## Clouds no longer pile up at the map's edges

The weather clouds are placed every 2 seconds where clouds are forming and drift with the wind in
between. Each placement reset a drift timer but not the drift itself (`c.ox`, `c.oz` in
`render/effects.js`). So the offset grew for as long as the simulation ran, and every puff was drawn
farther and farther downwind of the cloud it belonged to. After a few minutes on a 256 map it was
about 107 cells. In a world left running a long time the clouds, such as the big ones that form
over an erupting volcano, hung off the map's edges and stayed there. They looked like eruption
clouds that never cleared.

The drift now starts again with each placement. Tested over 30 seconds at 4× speed, the offset
stayed under 4 cells.

(Checked at the same time: after a VEI 6 rhyolitic eruption near the map's edge, the pyroclastic
flows, lahars, surge heat, fires and every layer of the eruption's own ash cloud all cleared.)

## What keeps peat bogs from forming everywhere

Cool, flat, damp ground is not enough for a bog. In real life peat builds up only where dead sphagnum moss stays waterlogged all year, so it can't rot. Most land fails one of these conditions, and the simulation now checks all of them (`bogStep` in `src/sim/dynamics.js`):

- **Flat ground only.** On any slope the water runs off and no peat builds up. There is no blanket bog on hillsides.
- **The water has to be held.** Peat needs wide flat ground the water can't drain off (a plain or basin floor), or a hollow lower than the ground around it. Ground that drains freely stays mineral soil under grass or forest, even in a wet climate.
- **It has to be fed.** The water table must stand at the surface (groundwater), or enough rain must fall to keep the moss wet.
- **A water surplus.** More rain must fall than the warmth dries off in evaporation and through plants. Warm or dry climates have no surplus, so the moss dries in summer and rots.
- **Still water.** A stream carries oxygen and silt through the ground, so moss can't take hold there.

Peat already lying on ground that can't hold a bog (a slope, freely drained ground, or a stream bed) dries out and rots away over about a decade, and the ground sinks a little as it goes. Maps where bogs had spread too far shrink back to the wet hollows and flats. A new map seeds its starting bogs only once the water table is known.

Fixed along the way: groundwater filled up on ridges instead of in hollows, and spring water seeped out of ridges instead of valley floors. The valley sign was the wrong way round. Older maps have their natural groundwater level worked out again.

## Paved lots and the Pave tool

Paved lots are parking lots, works yards and plazas (land use 15). They are paved: nothing grows on them, and rain runs straight off.

- **Pave tool** (Civilization): paint open ground or fields to pave them. The nearest town within reach keeps the paving up. With no town near, no one does. Hold Shift to tear paving up.
- **Towns pave lots too.** Once a town passes about 250 people, it paves parking lots beside its downtown and busy streets, and yards beside its industry, adding more as it grows. The **Paved lots** slider in the Civilization settings sets how much (0 = none).
- **Upkeep.** Frost, water, fire and steep ground wear a lot down, much as they wear roads, and the owning town patches it. A lot that no one keeps up, because its town is gone or none is near, cracks within years and grows weeds in the cracks. In the end it breaks up.
- **Slow recovery.** Paving that breaks up, or is bulldozed or torn up, leaves bare, packed ground with the topsoil scraped off (`world.paveScar`). Plants grow back there far more slowly and sparsely, and the ground takes about sixty years to recover fully. The Inspector shows it as "Old pavement".

## Bogs gather into a few mires instead of splotches

A bog is one wide, waterlogged basin, a mire hundreds of metres across that holds its water together. A damp spot on its own in a drained plain dries out every summer and never builds peat. So each spot is now judged by how well the whole area around it could hold a bog: the lie of the land, the water table, the climate and running water, but not its own soil, which a bog keeps wet itself. `bogStep` blurs this out to about 8 cells around each spot.

- A new bog starts only in the heart of such a basin, or creeps out from a bog beside it. Under closed forest it needs an even wetter basin to start, because the trees draw the ground drier.
- A bog keeps growing only while it sits in a waterlogged basin. A lone patch outside one dries out and rots away, so old splotches on forested plains disappear.
- New maps start with whole mires that follow their basins, not scattered specks.

Test results: a wet Cascades map has a handful of mires (the biggest 187, 105 and 83 cells, 0.76% of the land); flat forested plains have about 0.07%. Peat scattered over flat forest dried out and rotted away, burnt or not.

## Clear… (pick what to take off the map)

Under Life → Civilization, the **Clear…** panel lists what can be cleared off the whole map at once. Tick what you want and press **Clear ticked**; the panel asks before clearing anything. **All** and **None** tick or untick every item. Nothing is ticked to start with.

| Item | What clearing it does |
|---|---|
| Towns | Every town and its people, with its streets, downtown, industry and paved lots |
| Farmland | Fields go back to the wild (old-field succession) |
| Timber plantations | Left standing as wild forest |
| Roads & bridges | Town roads and their bridges (not interstates) |
| Interstates | The interstate highways, their bridges and interchanges |
| Logging roads | Dirt tracks out to the plantations and the forest |
| Harbours & waterfronts | Harbours and their fleets, quays, docks, breakwaters |
| Mines & spoil heaps | Open pits (the pits stay dug) and waste-rock heaps |
| Dams | Walls knocked down to the valley floor; the reservoirs drain |
| Canals & sewers | Filled in |
| Town trails | Park and old trails the towns made |
| My footpaths | The footpaths you drew |
| Invasive trees | Pine cut out of the wild forest, its seed in the soil killed (pine plantations stay pine while *Invasive plantation pine* is on) |
| Invasive weeds | Weeds pulled, and their seed in abandoned fields and along roads killed (while *Invasive weeds* is on, they escape again from what remains) |
| Pollution | Smoke in the air and pollution in the rivers cleared |

Paved ground that is cleared is left bare and packed, and is slow to grow back. Terraces and cuttings stay in the land. Afterwards the info box reports how much of each item was cleared. This replaces the earlier Clear all civilization and Clear all invasive trees buttons. The code is `clearCivilization(world, what)` and `CLEAR_ITEMS` in `src/sim/civilization.js`.

## Bark beetle epidemics (rare, landscape-wide)

Most bark beetle outbreaks stay local: a few stands go red and grey, and the outbreak collapses within a year or so. Rarely, an outbreak becomes an epidemic that sweeps most of the conifer forest, as the mountain pine beetle did in British Columbia (1999–2015) and the spruce beetle in Alaska in the 1990s. That needs several real-world conditions at once (`beetleStep` in `src/sim/dynamics.js`):

- **Warm winters:** two or more winters running with no hard cold snap, the deep cold that kills the larvae under the bark. A cold snap can come only in an ordinary year, and is rarer where the climate is milder or has warmed (`world.beetleWarmRun`).
- **A trigger in the last two years:** a drought (trees too dry to pitch the beetles out) or a windstorm (blown-down trees to breed in).
- **Old forest:** more than 35% of the forest is big, old conifer (`matureConiferShare`).
- **Recovery time:** no epidemic in the last 25 years.

When all of these line up, an epidemic starts with a chance of about 25% a year (more with three or more warm winters). Over a century that works out to a few at most. While it lasts (6–10 years):

- the beetles attack healthy and younger trees in thinner stands too;
- they spread from stand to stand three times as fast, ride the wind across ridges into the next valley's conifers, and kill faster.

It ends when a hard winter knocks the beetles back, when the big conifers are mostly dead, or when its years run out. The news reports it starting and ending. The **Beetle epidemics** slider (Land → dynamics, beside Outbreak length) sets how readily one starts; 0 = never.

Test: with the conditions forced on a Cascades map, an epidemic broke out the next year and killed a quarter of the conifer forest within six years, and was still spreading. The spread and kill rates were then raised further.

## Road names

Every road gets a name when it is laid (`world.roadNames`):

- The towns' roads get ordinary street and road names (Maple Street, River Avenue, Juniper Lane…). A road between towns is named for the town it goes to, and haul roads for their quarry or mine.
- Forest service roads (the logging tracks out to the plantations and the forest) get only a number, **FS-####**.
- Interstates get I-numbers: odd ones run north–south, even ones east–west.

**Show road names** (in the View menu and beside Show trail names) writes the names along the roads. Click a name to rename that road. The Inspector shows the name of the road under the cursor. A road whose ground is gone is dropped from the list. On an older map, the roads already there are traced and named the first time the civilization steps.

## Farmland: fields, field edges and farm roads through the year

Farmland is drawn the way it looks from the air (`drawField` in `src/render/terrainRenderer.js`):

- **The survey grid:** the land is cut into square sections (16 cells across). A dirt farm road runs along each section line wherever there are fields on both sides.
- **Fields:** each section is split into two to four long rectangular fields, running one way or the other, and sometimes cut across as well. A darker field edge (a hedge, fence or grass verge) runs between them. Faint plough rows run the length of each field.
- **Crops:** each field grows one crop, and every crop has its own year:

| Crop | Spring | Summer | Autumn and winter |
|---|---|---|---|
| Winter wheat | Green | Golden by July | Pale stubble after harvest, then ploughed and resown green |
| Corn | Bare until May | Tall and dark green | Tan, then stubble |
| Soybeans | Bare until June | Bright green | Yellow in September |
| Hay and pasture | Green | Cut paler in June and August | Dull |
| Fallow | Weedy green | Weedy green | Brown |

So in spring the farmland is a patchwork of green and bare brown, gold and green in high summer, and brown and stubble in autumn. Irrigated fields stay greener in a dry summer. With seasons off, the fields are drawn as at the height of summer.

## National Forests: survey lines and natural boundaries

Real National Forests have mostly straight-edged outlines. They were drawn on the land survey, so their edges run along section lines and step in and out a section at a time. In places the edge follows a natural line instead: a river, a lake shore or the coast, or a ridgeline. The outline is now made the same way (`nfOutline` in `src/sim/civilization.js`):

1. The map is divided into square survey sections (`N/32` cells across). The forest takes in the mostly-forested sections joined to its middle, within its reach. A single section notched into its side is taken in too, so the edge isn't ragged.
2. Along the edge, each section is filled from the inside. Where a stream, the sea or a lake, or a ridge crest crosses that section, the fill stops there and the boundary follows it. A forested section just outside the line is taken in as far as a river or ridge that crosses it.
3. The outline is traced along the cell edges, with straight runs merged. A map's second National Forest doesn't overlap the first: where they meet, they share a line.

If the forest is too broken up to make survey sections from, it falls back to the old outline, which follows the forest's edge in lobes.

## Perennial meadow and outwash meadow

**Perennial meadow.** Young grassland is dominated by fast, short-lived grasses. Left alone for a few decades, it fills in with deep-rooted perennial bunchgrasses and wildflowers (clover, yarrow, scabious, orchids) that regrow from the same roots every year. Each cell counts the years it has been left as open grassland (`world.meadowAge`, in `src/sim/vegetation.js`):

- It doesn't count farmland, towns, or roads, and resets to zero when the ground is stripped bare, turns to forest, is ploughed or is degraded.
- Heavy grazing (more than 0.4) wears it back down at twice the rate it builds.
- A recent fire slows it to a third of the normal rate, since meadows regrow from their roots.

After 30 years the grassland becomes **Perennial meadow**. It is drawn a deeper green, flecked with yellow, white, purple, blue and pink flowers from late spring to midsummer. The short early stage after bare ground, which was called "Perennial meadow" before, is now **Perennial herbs**.

**Outwash meadow.** Loose, freshly laid ground grows a thin, stony meadow rather than forest: grasses, fireweed, lupine, mountain avens and dwarf willow, with gravel showing between. Examples are river bars and outwash plains, alluvial fans, landslide runouts, glacial till and volcanic ash. Such ground drains at once and has no humus, so trees find little to hold onto. `world.looseSoil` (0–1) records it:

- **Deposits:** the thickness of fresh material above a floor height, `world.sedBase`.
  - The floor drops at once to wherever the ground is scoured down to.
  - It moves with broad uplift and subsidence: the blurred average of each step's change of height.
  - It rises only slowly under new deposits, by about 0.8% of the gap a year, as they settle and weather into soil.
  - So sediment churning back and forth in a stream bed adds nothing. A fan, bar or runout counts from 25 cm thick and fully from a metre.
  - Only ground gentler than a slope of about 0.15–0.4 counts. On steeper slopes what piles up is scree, not an outwash flat.
- **Glacial till** counts at 90% of its own value, and **volcanic ash** at 60% (up to 0.8).

Where loose ground is above 0.25, vegetation can't climb past grassland. Grassland, perennial herbs or heather on ground looser than 0.35 is **Outwash meadow**. On dry soil it stays sagebrush or scrub. Over a century or two the floor catches up, the loose ground weathers into soil, and the forest comes in.

On a fresh Cascades map, about 0.6% of the land was loose ground after 3 years, nearly all on valley floors and flats. A 2 m sediment fan dropped on grassland mostly washed off its slope within 3 years. The part left about 0.7 m thick became outwash meadow. Grassland aged past 30 years became perennial meadow, shown in flower in early summer.

The **Loose ground & meadows** overlay shows loose ground from pale to dark gravel, and perennial meadow in green. The Inspector shows "Loose ground" and "Left as grassland" (years, with perennial meadow at 30).

## Logging road tool

**Logging road** (Civilization tools) lays a forest service road where you drag, from one point to another (`layLoggingRoad` in `src/sim/civilization.js`):

- It is routed the way the towns' own logging tracks are. It winds round the steepest ground, keeps to the tracks and roads already there, and stays off fields and towns.
- It is laid as a dirt track. It isn't graded or paved like the Road tool's roads.
- Trees are cleared along it, nothing tall grows back on it, and it gets an FS-#### number, which shows with Show road names.

The towns' own tracks grow over within a few years once their plantations are gone. The ones you lay are marked as kept up by the Forest Service (`world.dirtKeep`) and stay open with or without towns or plantations. Only lava, fresh rock or thick ash burying them, or a real road built over them, ends them.

Hold Shift and drag across a logging road to tear up that stretch (a cell either side of the line). The ground grows back over it, and a road with nothing left loses its name. The Clear panel's Logging roads box clears these too.

Test: on a forest map with no towns, a road dragged across the map laid 187 cells as FS-6100. All 187 were still open after 3 years. Shift-dragging across it tore up the 5 cells it crossed.

## What's affecting it (biomes, trees and animals)

In the **Biomes & trees** window, click any biome or tree species in the list to see what has been
gaining and losing it ground, and open the new **Animals** tab to see each animal's numbers and
click one for what's driving them. **‹ All** goes back to the list.

**Biomes and trees.** Each time the graphs take a reading, a fixed sample of the land (every ninth
cell) is compared with the reading before:

- A cell whose biome changed (and stayed changed for two readings, so flicker isn't counted) is
  booked as a loss to the old biome and a gain to the new one.
- A tree species' cover that rose or fell by 5% or more is booked to that species.

Each change is put down to what is going on at that cell, checked in this order:

| Cause | Where it is put down |
|---|---|
| Eruptions | lava, fresh rock or ash fall |
| Wildfire | fire, or burnt ground |
| Glaciers & snow | ice |
| The sea | at or below sea level, or beach sand |
| Logging & plantations | plantation land |
| Farms, towns & roads | any other land use |
| Landslides & erosion | the ground rose or fell more than 0.8 m against its slow-moving height |
| Floods, ponds & lakes | deep water, beaver ponds, dams |
| Bark beetles, tree disease & root rot, invasive species | where each is active |
| Grazing & overgrazing | degraded or heavily grazed ground |
| Animals | browsing and tree-killing |
| High wind | fresh dead wood (trees just blown down) |
| Avalanches | an avalanche path |
| Waterlogging | shallow water standing over the roots, or soil much wetter than its slow-moving average |
| Drought | soil much drier than its slow-moving average, or a hot year with dry soil |
| Too hot / Too cold | temperature well above or below its slow-moving average |
| Growth & succession | anything else |

For the weather causes, when a spot has shifted both ways at once (say warmer and drier), the
bigger shift counts.

Things that kill trees (bark beetles, tree disease and root rot, high wind, avalanches, browsing and
grazing) are blamed only where plant cover actually fell since the last reading, and only while they
are active enough to kill. Before this, a trace of root rot left in the soil after its trees died
got the blame for grassland turning to woodland there. Weather follows the direction of the change
too: lost cover goes to drought, waterlogging, too hot or too cold, and gained cover to **wetter
years**, **drier ground** (wet ground drying out), **warmer years** or **cooler years**. Ledgers
saved before this fix are started afresh, since their blame was wrong.

The ledger (`world.changeLedger`, saved with the map) is kept year by year for the last 100 years.
A **Last N years** slider above each panel sets how far back the gains and losses (and an animal's
births, deaths and limits) are added up. It is one setting for every panel, and it is remembered
between visits. If the map hasn't been running that long, the panel says how many years are
recorded so far.

Years are counted by a simulated-years clock (`world.simYears`) that the plants' step advances. It
follows the calendar with Seasons on and keeps counting with Seasons off. A newly opened map gets
its first year to settle before anything is booked. The ledger is read every couple of seconds with the graphs. When the
simulation runs fast (or with Seasons off, where one reading can span several years), the change
since the last reading is spread evenly over the years it covers, not put all in the latest one. A
map still being built (no climate or soil yet) isn't read at all.

A tree species' panel also shows, across the land, the share that suits it and the shares too cold,
warm, dry or wet for it (from its temperature, moisture and cold-hardiness ranges).

**Animals.** Each ecology round splits an animal's change in numbers into births and deaths by cause:

- predators;
- starvation;
- crowding (above what the land can carry);
- heat stress;
- cold stress;
- deep snow;
- hard frost;
- disease outbreaks;
- pollution;
- low oxygen in the water;
- roadkill.

It also records, wherever the animal lives, which limit is shortest: food, habitat, too hot, too
cold, or roads. These are kept year by year on the animal (`a.whyYears`). The panel shows the trend and
whether births or deaths are winning, then what kills them and what holds their numbers down.

## Hardier, faster-spreading forests

Forests now hold their ground better and take back open ground faster:

- **Spread.** Seed from a forest reaches further: heavy seed falls about 5 cells out, light seed
  carried by wind and birds up to about 20. It is also stronger at a distance. Open ground that can
  hold forest fills in faster next to a forest. Cover is pulled harder toward its neighbours', so
  groves merge sooner. Ground beside a forest climbs the succession ladder (weeds → brush → pioneer
  woodland → forest) up to 2.5× faster, because seedlings come up under the seed trees instead of
  waiting for pioneers to arrive.
- **Resilience.**
  - Established forest dies back only about half as fast in bad years, and old growth hardly at all.
  - Old trees' roots reach deeper, so mature forest holds on through drier soil.
  - Bark beetles, root rot and browsing deer thin a stand less.
  - A stand short of young trees thins later and more gently.
  - Burnt ground takes trees back sooner.

On a Cascades test map over 8 years, forest cover held at about 41% of the land (before this it fell
from 43% to about 35%). A cleared patch in the middle of a forest was 43% forest again and still
filling in (before, 27% and falling).

The Biomes & trees list now has a faint › at the end of each name that brightens on hover, as a hint
that clicking a name shows what's affecting it.

## Road and trail names don't overlap

Names along roads and footpaths are placed so they never write over each other or over a town's name
tag:

- **A shared map of where names are on screen.** Each frame the road names go down first, then the
  footpath names, and they share one map of where names have already been written. The town tags
  are reserved first.
- **Names move to a clear spot.** A name that would land within about 10 px of another slides along
  its own road (up to about half its spacing either way) to a clear spot. If no spot is clear, that
  copy of the name is left out; the road usually shows its name again further along.
- **Main roads first.** The longest roads are named first, so interstates and main roads keep their
  names where side streets crowd in.
- **No names round sharp bends.** A name isn't written around a bend sharper than about 50°.

In a stress test of 20 roads packed into a small area (crossings, eight roads side by side and a
hairpin), 54–57 names were on screen with none overlapping and none over a town tag.

## Less grassland: honey mushroom and the desert margin

Two things turned forest into grassland over long runs:

- **Honey mushroom (Armillaria root rot) cleared whole stands.** An infected stand was thinned all
  the way down to grass-level cover, and young regrowth next to it hosted the rot straight away, so
  an outbreak could creep on for centuries. Now an infected stand thins to open woodland at worst
  (cover no lower than 0.6) and the gaps grow back. The rot mostly lives on old trees: young
  regrowth barely hosts it, so it dies back once the old trees in a patch are gone.
- **The desert margin counted ordinary forest soil as desert.** Forest keeps a strip of grassland
  between itself and desert, but "desert" meant any soil drier than 0.32 within about 20 cells.
  That is about as dry as normal forest soil, and the rule started thinning forest once only 6% of
  the surroundings were that dry. Now only real desert or steppe counts (soil below 0.2, the new
  `aridEdge` setting), and the margin starts thinning forest at 5% desert nearby, fully at 30%.

On a forest test map run for 70 years with Seasons off, forest held at about 99% for 30 years and
ended at 87%, against 76% before. The rest of the drop follows the map drying out. With root rot on,
the numbers are about the same as with it off. On a dry plateau map, forest stays mostly back from
real desert, apart from the drought-hardy pine woodland allowed to reach the steppe.
`debugPotential(world, i)` (in `sim/vegetation.js`) reports what limits the cover a spot can carry,
for tracking down problems like this.

## Towns, coasts, mesas, snow and rivers (2.2.0-beta.5)

### Rivers only as deep as they need to be

Rivers sat in deep, jagged slots on most presets, even with erosion off, because the slots were cut
when the map was made. Every closed hollow was drained by cutting a channel down to its floor
through whatever high ground was in the way, and rivers were then carved up to 9 deeper.

- **Making a map.** A deep hollow is first filled with sediment, as real basins are, until a shallow
  outlet will drain it (`fillBasins`), and the outlet's sides are laid back into a valley
  (`gradeCuts`). Rivers are carved at most 2.6 deep. The deepest narrow slot on a 192 map went from
  7.7 to 3.5 on Forested plains and from 17.7 to 3.3 on Mountains (seed 4).
- **While it runs.** Each river has a bed floor (`sim/channels.js`): 0.7 to 2.6 below its banks,
  deeper the more land drains through it, always falling downstream. Erosion never cuts below it, and
  beds that erosion has cut deeper slowly silt up. **River channel depth ×** (Land → Erosion) changes it.
- **Winding rivers** no longer cut a bank lower than the bed, and stop when erosion is off.
- **Maps you already have** keep their slots until you press **Fill in deep river slots** (Land →
  Erosion). Undo brings them back.

### Roads, farms, timber and estates

- Roads form irregular blocks and cost a town people to keep up, so they no longer cover the map.
  A town looks after its needed roads first: to its neighbours and from each estate to its centre.
- Each town farms one district of flat, fertile ground beyond the suburbs, which moves when the
  soil wears out. Plantations gather in one large wood beyond the suburbs.
- Beachfront estates are small lots of similar size on short unnamed driveways. Jetties are
  commonest on flat, open coasts.
- Interstates have a greatest slope, and split their carriageways where one road won't fit. In
  mountains the limit can still be exceeded. Flooded interstates are damaged and then repaired.

### Parks and conserved land

- Parks and forests can be protected, opened up, sold or enlarged, and a slider caps the share of
  conserved land. The coast has short separate reserves instead of one long belt.
- Park outlines have few points and follow rivers, roads and the shore. National forests, being much
  larger, have more points.

### Earthworks, harbours and ship canals

- Digging and filling take people away from the town (**Earthworks cost**), more than roads do. Towns
  level unwanted hills near crowded centres first. A mine closes when it is dug out.
- Each group of towns builds a harbour if it can reach the sea. An inland town with enough people can
  dig a straight-sided **ship canal** to an inland port; roads cross it on bridges.

### Settlement patterns

Towns take on a character (mining town, crossroads, forest town, city, bust…) from what is around
them, shown in the inspector, and it changes how many people they can hold. Towns remember floods
and build away from ground that has flooded.

### Mesas

A mesa needs hard, level rock over softer rock, in dry country. Other dry, steep ground is badlands
where the rock is soft, or rock desert. The plateau preset is built from level layers; the mountains
preset (seed 3) has no mesas at all.

### Snow

Air forced up mountains drops more snow, passes gather more still (**Mountain pass effect**), and
high ground gets some snow even in milder storms. **Cloud temperature °C** shifts how cold the clouds
are: low enough, all rain falls as snow.

### Coastal biomes

Seven biomes the sea makes (`sim/coastBiomes.js`): **salt marsh**, **maritime heath**, **coastal
prairie**, **coastal scrub**, **maritime forest**, **coastal fog forest** and **fog desert**. They
depend on salt spray, how much the sea evens out the seasons, ocean fog, warmth and soil. The fog
biomes need Ocean fog turned on.

### Seawater

The sea only floods ground it can reach. A basin inland that dips below sea level fills with its own
rain and rivers instead.
