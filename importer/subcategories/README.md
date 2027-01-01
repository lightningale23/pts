# Subcategories: what goes where

The names are in `importer/subcategory_rules.py` (importer) and `SUBCATEGORY_ORDER` in `js/questions.js` (site).
A question goes where its **answer's topic** is, not where a word in its lead-in points ("Scientists at the
Department of Energy are studying..." says nothing about the topic).

## Files

- `checked.csv`: questions read and labeled one by one (by Claude, 2027-01-01). `also` = others that would be just as
  right, ` / ` between them. `sample` = `yes` marks the
  random ones kept apart to measure accuracy; the model never learned from them before the accuracy in CLAUDE.md was measured.
- `resort.py`: sorts whole banks again from `checked.csv`, for when the list itself changes (slow: it runs a small
  language model over every question). New imports don't need it; `importer/tag_subcategories.py` does those.
  `cues.py` has the word cues it adds, and it writes `unsure.txt`, the questions it was least sure of.
- `sort_cc.mjs`: has Claude sort questions (`claude -p`, on the owner's subscription, like the difficulty ratings):
  `--sample` to see how often it's right, `--set "NAME"` for an import, or nothing for `unsure.txt`. Its picks go to `cc/`;
  `python importer/tag_subcategories.py BANK --claude --write` puts them in a bank. Run that again after `resort.py`.

## Mathematics

- **Algebra**: equations, functions, lines and slopes, logs, polynomials, complex numbers, word problems, rates, averages to reach a score.
- **Sequences & Series**: arithmetic and geometric sequences and sums, recursions, telescoping. Convergence tests are Calculus.
- **Geometry**: shapes, areas, conics, distances, coordinate shapes, polar curves.
- **Trigonometry**: identities, trig equations, values, hyperbolic functions.
- **Calculus**: limits, derivatives, integrals, optimization, differential equations, convergence, Taylor series.
- **Counting & Combinatorics**: arrangements, paths, tournaments (how many matches), subsets, pigeonhole, binomial sums, games.
- **Probability & Statistics**: odds, expected values, distributions, mean/median/mode, tests.
- **Number Theory**: primes, divisors, remainders, bases, digits, days of the week, "largest amount you can't make".
- **Linear Algebra & Vectors**: matrices, determinants, vectors, planes in space.
- **Logic & Higher Math**: logic, sets, graph theory, topology, groups, fractals, famous problems.

## Biology

- **Cell Biology**: organelles, membranes, transport, signaling, cell cycle, cancer cells, microscopes.
- **Biochemistry**: enzymes, metabolism, amino acids, proteins, lipids, sugars.
- **Genetics & Molecular Biology**: DNA to protein, inheritance, meiosis, lab methods (PCR, blots), Hardy-Weinberg.
- **Anatomy & Physiology**: organs, hormones, blood, digestion, muscles, vitamins, reproduction and development, diseases.
- **Nervous System & Senses**: neurons, brain, eye, ear, receptors of the senses.
- **Immunology**: antibodies, white blood cells, allergy, autoimmune disease, vaccines, blood typing.
- **Microbiology**: bacteria, viruses, protists, fungi.
- **Botany**: plants, photosynthesis, plant hormones.
- **Zoology**: animals, their body plans and behavior.
- **Ecology**: populations, food webs, biomes, symbiosis, mimicry, r/K selection, pollution.
- **Evolution & Classification**: selection, drift, speciation, phylogeny, taxonomy, origin of life.

## Chemistry

- **Atomic Structure & Periodicity**: electrons, orbitals, spectra, photons, periodic trends.
- **Nuclear Chemistry**: decay, half-life, isotopes, magic numbers.
- **Bonding & Molecular Structure**: shapes, hybridization, MO theory, symmetry, intermolecular forces, crystals, unit cells.
- **Elements & Inorganic Chemistry**: coordination complexes, allotropes, properties and uses of elements, alloys, ion colors, semiconductors, industrial processes.
- **Organic Chemistry**: functional groups, reactions, isomers, polymers.
- **Stoichiometry & Reactions**: moles, limiting reactants, formulas, naming, density, types of reaction.
- **Gases, Solutions & Phases**: gas laws, concentration, colligative properties, colloids, phase diagrams, vapor pressure.
- **Thermochemistry**: enthalpy, entropy, free energy, calorimetry.
- **Kinetics & Equilibrium**: rates, catalysts, Ksp, Le Chatelier.
- **Acids & Bases**: pH, buffers, acid strength.
- **Electrochemistry**: redox, oxidation numbers in redox, cells, electrolysis.
- **Lab & Analytical Chemistry**: equipment, chromatography, IR/NMR, titration technique, significant figures.

## Physics

- **Motion & Forces**: kinematics, Newton's laws, friction, gravity and orbits, elasticity, units and measurement.
- **Energy & Momentum**: work, power, collisions, simple machines, Lagrangian mechanics.
- **Rotation**: torque, moments of inertia, rolling, angular momentum, center of mass.
- **Fluids**, **Thermodynamics**, **Optics** (light, lenses, the electromagnetic spectrum).
- **Waves, Sound & Oscillations**: springs and pendulums swinging, waves, sound, Doppler effect of sound.
- **Electricity & Magnetism**: charges, fields, magnetism, induction, capacitors as geometry.
- **Circuits & Electronics**: resistors, RC and RLC circuits, household electricity, diodes, meters.
- **Quantum & Relativity**: photoelectric effect, Bohr model, blackbodies, superconductors, special and general relativity.
- **Nuclear & Particle Physics**: decay, fusion, quarks, the Standard Model, detectors.

## Earth and Space

- **Stars & Nebulae**: star types and lives, the HR diagram, black holes, the Sun's fusion.
- **Galaxies & Cosmology**: galaxies, quasars, dark matter, the Big Bang.
- **Solar System & Planets**: planets, moons, the Sun's surface, eclipses, meteorites, exoplanets.
- **Observing & Space Exploration**: telescopes, distances, coordinates, constellations, missions, astronomers.
- **Rocks & Minerals**: rock types, minerals, magma, coal.
- **Landforms & Surface Processes**: rivers, glaciers, deserts, soil, groundwater, lakes, karst, weathering.
- **Tectonics, Volcanoes & Earthquakes**: plates, faults, folds, seismic waves, the Earth's interior.
- **Earth History & Fossils**: eras, strata, unconformities, fossils, dating.
- **Weather & Climate**: the atmosphere, storms, climate, El Niño.
- **Oceans**: currents, tides, waves, seawater, seafloor sediments.

## Energy

Every subject turns up here, so it's sorted by topic: **Energy Sources & Grid** (power plants, fuels, policy),
**Nuclear & Particle Physics** (reactors and fusion too), **Materials & Batteries**, **Biology**, **Chemistry**, **Physics**,
**Computing & AI** (quantum computers too), **Earth, Space & Environment**, **Mathematics**.

## Computer Science

**Algorithms & Theory** (sorting, complexity, data structures, automata), **AI & Machine Learning**, **Hardware & Systems**
(chips, memory, number bases, logic gates), **Programming & Software** (languages, operating systems, databases),
**Networks & Security** (protocols, encryption, malware, error checking).

## Ocean Science Bowl

Biology by kind of animal or plant, with **Ecology & Habitats** for zones, food webs, symbiosis, vents, productivity and
conservation; the other subjects' names say what they hold. Geography has none.
